# TATO 从 SQLite 迁到 Postgres：方案

2026-12-15 · 运营·底座会话起草，Codex（gpt-6.3-astra medium）审查后修订 · 状态：**方案，未动代码、未动生产**

Kevin 12-15：「TATO 迁 Postgres：可以」「开始规划」。车管家接入的顺序是：迁 Postgres → 车牌唯一改成 (workspaceId, plateNumber) → 接车管家 JWT 登录 → 车辆映射到统一的 vehicle_id。本文只规划第一步，并评估第二步能不能一起做。

## 结论

- **能迁，改动不大。** 92 个模型里没有自增 id，没有 `@db.*` 和 `Unsupported` 类型，原生 SQL 只有 4 处（2 处要重写）。真正要逐个过一遍的是 52 处 `contains:` 查询：Postgres 默认区分大小写，SQLite 对英文字母不区分。
- **上传的文件不用动。** 照片、合同 PDF、缩略图这些留在 Railway volume 上，应用服务继续挂着它。迁走的只有数据库文件。
- **部署方式改用 `prisma migrate deploy`，不再用 `db push`。** `schema-predeploy.sh`、`check-schema-push.sh` 和入口里的数据库快照，都是为了绕开 SQLite 上 `db push` 的毛病才有的，换成 migrate 后可以退役。
- **数据用一个 Prisma 脚本搬**（旧库读、新库写、逐表校验），不用 pgloader。原因：SQLite 里的 DateTime 和布尔值是 Prisma 自己的存法，经 Prisma 读出来再写进去，类型不会出错。同一个脚本反过来跑，就是回滚。
- **停机窗口目标 60 分钟，预留 90 分钟**，安排在温哥华深夜。之前先在 Railway 的 staging 环境用生产数据的副本完整演练一次，**正向迁移、反向回滚、再正向都要通过**，才能切换生产。
- **车牌唯一不和迁移一起做，放到之后单独的版本 C**：迁移后 48 小时内还可能要回滚到 SQLite，而 SQLite 那边仍是全局唯一。如果这期间 Postgres 里出现了两个工作区同车牌，就回不去了。
- **工作量按 7–9 个工作日预留**（5–6 天是理想情况），其中运营·底座占大头，其余几个领域会话各半天以内。

## 1. 现状盘点

### 1.1 数据库本身

| 项目 | 现状 | 迁移时怎么办 |
| --- | --- | --- |
| provider | `sqlite`，Prisma 6.7 | 改成 `postgresql` |
| 模型 / enum | 92 个模型，23 个 enum | Postgres 用原生 enum，Prisma 自动处理 |
| 主键 | 全是 `cuid()` 字符串，没有 `autoincrement()` | 不用重置序列 |
| 金额 | `Float` | Postgres 里是 `double precision`，精度和现在一样。这次不改成 Decimal，否则牵动太大 |
| DateTime | Prisma 在 SQLite 里存成毫秒数（`lib/agent-marketing-gate.ts` 的原生 SQL 就是按这个写的） | Postgres 里是 `timestamp(3)`，存 UTC。Prisma 读写不受影响；原生 SQL 要改 |
| Json 列 | 7 列可空的 `Json?`（合同模板 pageSizes/choices、合同字段快照、cc 邮件、通知 metadata 等），3 列必填的 `Json`（验车的 evidenceGaps、reportedIssues、acceptedDespite，`schema.prisma:2010、2024、2026`）；代码里没有 JSON path 过滤 | 直接变成 `jsonb`。搬数据时要区分「数据库 NULL」和「JSON 的 null」：读出 `null` 的可空列写入时用 `Prisma.DbNull` |
| 「JSON 放在字符串里」的列 | `Order.sourceMetadata` 等是 `String`，代码自己 `JSON.parse` | 保持 `text`，不改类型 |
| WAL、busy_timeout 等 pragma | `lib/prisma.ts` 每次启动执行 | 删掉；遇到非 `file:` 的地址本来就会跳过 |
| `prisma/migrations/` | 10 个旧的 SQLite 迁移，生产不执行；`migration_lock.toml` 写的是 sqlite | 移到 `prisma/migrations-sqlite-archive/`，重新生成 Postgres 的基线迁移 |

### 1.2 原生 SQL（4 处）

| 文件 | 写法 | 要怎么改 | 归谁 |
| --- | --- | --- | --- |
| `app/api/health/route.ts` | `SELECT 1` | 不用改 | 运营·底座 |
| `lib/prisma.ts` | `PRAGMA ...` | 删掉 | 运营·底座 |
| `lib/agent-marketing-gate.ts` | `INSERT … ON CONFLICT … RETURNING`，时间按**毫秒数**比较 | 参数换成 `Date`；Postgres 上 `ON CONFLICT` 和 `RETURNING` 都能用 | 运营·底座（`agent-*`） |
| `lib/agent-marketing.ts` | `json_valid()` / `json_extract()` 从 `sourceMetadata` 只取 `financials` 和 `Trip days` | 改成 Postgres 写法：`CASE WHEN "sourceMetadata" IS JSON THEN ("sourceMetadata"::jsonb) -> 'financials' END`。`IS JSON` 要 PG16 以上；Railway 的 Postgres 是 18（staging 和生产都是 `postgres-ssl:18`）。隐私规则不变：整行原始数据仍然不出数据库 | 运营·底座（`agent-*`） |

### 1.3 大小写和文本匹配

SQLite 的 `LIKE`（也就是 Prisma 的 `contains`）对英文字母不区分大小写，Postgres 区分。代码里有好几处注释写着「SQLite 不区分大小写，所以不用 `mode: "insensitive"`」，迁移后这些都会**悄悄变严格**：搜 `abc` 不再匹配 `ABC123`。

52 处 `contains:` 分布如下（大多是搜索框和筛选）：

| 文件 | 处数 | 归谁 |
| --- | --- | --- |
| `app/(admin)/owners/page.tsx` | 12 | 运营 |
| `lib/attachment-list.ts` | 9 | 运营（uploads） |
| `lib/direct-booking-deposits.ts` | 7 | 网站 |
| `lib/turo-updates-data.ts` | 6 | 同步 |
| `app/api/agent/vehicles/route.ts` | 6 | 运营（api agent） |
| `app/api/agent/orders/route.ts` | 5 | 运营（api agent） |
| `lib/assistant-alerts.ts` | 2 | 同步 |
| `lib/turo-email-apply.ts`、`lib/gmail-inbox.ts` | 各 1 | 同步 |
| `app/api/calendar/search/route.ts`、`app/(admin)/activity/page.tsx`、`app/api/vehicles/payables/reminders/route.ts` | 各 1 | 运营 |

做法：每处判断一下。用户输入的搜索词加 `mode: "insensitive"`；匹配机器写的固定标记（比如 `pushPlusMessage.content` 里的日期）保持区分大小写。`startsWith:` 只有 2 处，同样过一遍。

另外几处为了「SQLite 做不了不区分大小写」改在 JS 里过滤的（`app/(admin)/orders/page.tsx`、`lib/orders-list.ts`、`app/(admin)/dashboard/page.tsx`），行为不会变，可以以后再挪进数据库，这次不动。

**排序也会变**：Postgres 按数据库的 collation（Railway 默认 `en_US.utf8`）排字符串，SQLite 按字节排。车名、车主名列表的顺序会有些变化（比如大小写混排），不算错，验收时看一眼即可。

### 1.4 事务和并发

- SQLite 同一时刻只有一个写入者，所有写操作天然排队。Postgres 允许并发写入，默认隔离级别 READ COMMITTED。
- **已经有防护的**：发票号用 `@@unique([workspaceId, number])` 冲突后重试（`lib/invoices.ts`）；账单提醒用唯一键认领（`payableId_dueOn`）；限流用 `ON CONFLICT`。这些在 Postgres 上照样成立。
- **要复查的**：14 处交互式事务（`$transaction(async …)`），分布在 `app/actions.ts`、合同签署和定稿、车主分成同步（单笔和批量）、`lib/staff-payout.ts`、`lib/billing.ts`、`lib/team.ts`、`lib/invoices.ts` 等。还有事务**之外**的「先查再写」：重复付款、Turo 和 CSV 的重复导入、车主账本同步。看有没有依赖写入排队才正确的地方。
- `lib/rate-limit.ts` 两步更新：最坏情况窗口多重置一次，可以接受，不改。
- `lib/offline-order-dedupe.ts` 用进程内队列，前提是**只有一个容器**。`railway.json` 里是 `numReplicas: 1`，迁移后要继续保持 1。这一点写进 CLAUDE.md。
- 连接数：Prisma 默认连接池是 CPU 数 × 2 + 1，Railway Postgres 默认 `max_connections` 是 100，够用。

### 1.5 性能

SQLite 在进程内，一次查询是微秒级。Postgres 走 Railway 内网，每次往返约 0.5–1 ms。一个页面如果顺序发几百条查询（N+1），会慢得明显。演练时要对比日历、订单列表、仪表盘、车辆毛利、Turo 同步、CSV 导入这几处的耗时，变慢的当场改成批量查询。

### 1.6 部署和 CI 里依赖 SQLite 的部分

| 文件 | 现在做什么 | 迁移后 |
| --- | --- | --- |
| `scripts/docker-entrypoint.sh` | 要求 `DATABASE_URL=file:/app/data/…`；部署前用 `cp` 把 .db 快照到 `/app/data/backups`；跑 `schema-predeploy.sh`；再跑 `prisma db push`；每次启动跑两个 bootstrap 脚本（`prisma/bootstrap-workspaces.ts` 会改车辆归属） | 改成：要求 `DATABASE_URL` 以 `postgresql://` 开头；删掉快照（由 Postgres 备份代替）；跑 `prisma migrate deploy`。**保留**对 volume 挂载点和 `TATO_UPLOAD_DIR` 的检查（上传文件还在 volume 上）。bootstrap 脚本照旧，但要注意它们在**每次启动**时都会写库（见 2.3） |
| `scripts/schema-predeploy.sh` | 3 条 SQLite DDL 补丁和一条 `isArchived = 1` 的数据修正 | 退役。新库从头建表，这些都已包含在基线里 |
| `scripts/check-schema-push.sh` | 用部署中的那版 schema 建一个临时 SQLite 库，再 `db push` 当前 schema | 换成新的 CI 检查（见第 3 节） |
| `.github/workflows/ci.yml` | 构建时 `DATABASE_URL: file:./ci-build.db` | 加一个 Postgres service container；构建只需要一个格式正确的地址 |
| `package.json` | `db:push`、`db:reset`（`migrate reset`） | `db:migrate` = `prisma migrate dev`，`db:deploy` = `prisma migrate deploy`；`db:reset` 保留原来的保护 |
| `Dockerfile`、`railway.json` | 不依赖 SQLite | 不改；健康检查照旧用 `/api/health` |
| `scripts/draft-eval.ts` | 读 `DATABASE_URL` | 确认是本地工具，指向本地库即可 |

### 1.7 Railway volume 上除了数据库还有什么

`/app/data`（5 GB，2026-10-19 扩的容）：

- `tato-prod.db`，以及 WAL/SHM 文件 —— 要迁走
- `backups/*.db`，入口脚本做的部署前快照，最多 3 个 —— 回滚期过后删掉
- `uploads/`（`lib/uploads.ts`，`TATO_UPLOAD_DIR`）：订单、车辆、车主收据、员工任务、合同、直订交车、验车等的附件 —— **留在原地**
- `uploads/.thumbs/`，缩略图缓存 —— 留着
- `insights/guest-intents-<workspace>.json`（`lib/message-insights.ts`）—— 留着

所以应用服务**继续挂这个 volume**，迁移只改 `DATABASE_URL`。以后要把文件搬到 Cloudflare R2、让容器不再依赖 volume（才能开多副本），是另一件事，和车管家无关，不放进这次。

## 2. 迁移步骤

### 2.1 建库

- 在同一个 Railway 项目（cheerful-enchantment）里加一个 **Railway Postgres** 服务（符合托管规则）。
- 应用用**内网地址** `postgres.railway.internal:5432`，在应用服务的变量里引用 `${{Postgres.DATABASE_URL}}`，不手抄密码。公网地址不开，或者只在迁移当晚临时打开。
- 另开一个 **staging 环境**（同一项目里的第二个 environment），放演练用的 Postgres 和一份生产库副本。演练完删除。生产数据有客户个人信息，所以演练放在 Railway 里做，**不下载到本机**，也不给 Codex 或其他外部服务看。
- 备份分两份：
  - Railway 自带的 volume 备份。Postgres 服务和应用的 volume（上传文件）都开，每天一次。Railway 文档写的每日备份保留 6 天；要确认现在的套餐支持。
  - 独立的 `pg_dump` 到 Cloudflare R2：在 Railway 里加一个定时服务（cron），走内网连 Postgres，不用开公网地址，也不用把数据库地址放进 GitHub。
  - 演练时要从备份恢复一次「数据库 + 上传文件」，确认两者对得上。
- staging 里用的是生产副本，**所有对外副作用都要关掉**：Stripe 用测试密钥，Gmail 同步、短信、微信、PushPlus、浏览器推送、邮件发送的密钥都不配，定时任务不指向 staging。

### 2.2 搬数据的脚本 `scripts/migrate-sqlite-to-postgres.ts`（新文件）

1. 用两份 schema 各生成一个 Prisma client：现在的 SQLite schema 输出到 `node_modules/.prisma/sqlite-client`，新的 Postgres schema 是默认那个。两份 schema 只差 provider 和 Json 列。
0. 源数据不是线上那个 .db 文件本身，而是一份**一致性快照**。生产开着 WAL，已经提交的写入可能还在 `-wal` 文件里，直接 `cp` 主文件会丢数据（入口脚本里现有的 `cp` 快照也有这个问题，不能拿来当迁移源）。做法：停写之后用 `VACUUM INTO '/app/data/tato-prod-final.db'` 生成快照，再对快照跑 `PRAGMA integrity_check` 和 `PRAGMA foreign_key_check`，都干净才继续。
1. 用两份 schema 各生成一个 Prisma client：现在的 SQLite schema 输出到 `node_modules/.prisma/sqlite-client`，新的 Postgres schema 是默认那个。两份 schema 只差 provider。
2. 目标库先 `prisma migrate deploy`，建好空表。
3. **外键检查保持开启**。脚本从 Prisma 的 DMMF 读出表之间的依赖，按拓扑顺序导入。自引用和环形依赖分两遍处理：第一遍写入时把那一列置空，全部写完后再逐行补回。不用 `session_replication_role`：它只对当前那条连接生效，Prisma 连接池里的其他连接不受影响，而且恢复之后也不会回头检查已经写进去的孤立记录。
4. 每批 1,000 行 `createMany` 写入，字段原样照抄（id、createdAt、updatedAt 都保留；第二遍补回自引用时也带上原 `updatedAt`）。**整次搬运是目标库上的一个事务**：任何一步失败，目标库仍是空的，同一条命令可以直接重跑。
   Json 列另外按原文读一遍：区分 JSON 的 `null`（写 `Prisma.JsonNull`）和 SQL 的 NULL（写 `Prisma.DbNull`），Prisma 读出来两者都是 `null`；遇到超过 2^53 的整数直接报错，因为 JavaScript 会把它舍入。
5. **校验**，任何一项不一致就退出非零，并打出差异：
   - 92 张表全部比对行数和**主键集合**
   - 全量逐行比对：每行按列名排序、DateTime 转成毫秒数、Json 规范化后算哈希，源库和目标库逐表比较
   - 金额合计按**工作区分别**比较（保留两位小数），防止不同工作区的差额互相抵消：`Order.totalPrice`、`Order.depositAmount`、`Order.earningBeforeCancel`、`OrderPayment.amount`、`OwnerLedgerItem.amount`、`Invoice` 各合计列、`InvoiceItem.amount`、`VehiclePayable.amount`、`VehiclePayablePayment.amount`、员工工资和报销金额
   - 有 `updatedAt` 的 63 个模型，`max(updatedAt)` 相等；没有 `updatedAt` 的 29 个靠上面的逐行比对兜底
   - 孤立记录：默认遇到就停。`--orphans=drop` 时，必填外键的行删掉，可空外键置空，每一条写进日志；日志记着这次的源和目标，`verify` 按日志算出目标「应该」长什么样，再逐行比对，多删、少删、多改一列都会报错
   - 校验通过后 `verify --mark` 在 `DataMigration` 表里记一行。**入口脚本在没有这行的库上拒绝启动**（`scripts/check-data-migration.ts`），所以漏跑或者半途而废的搬运，不会以一个空库、健康检查却是绿的状态上线。全新的空库要显式设 `TATO_FRESH_DATABASE=1`
   - 另外抽 200 笔订单和 50 台车，做业务上的人工比对
6. 支持反向跑（Postgres → SQLite），作为回滚用。演练时要走完「正向 → 反向 → 再正向」，三次都校验通过。

**快照脚本随版本 A 上线，搬数据脚本随版本 B 上线**（2026-12-15 修订）。原因：搬数据要往**已经建好表**的 Postgres 里写，而建表的迁移文件只在 B 里有。所以顺序改成：先在维护状态下部署 B，B 启动时 `migrate deploy` 建好空表，但**不跑 bootstrap**；然后在 B 的容器里搬数据。B 里的主 client 是 Postgres 的，读快照用的 SQLite client 从同一份 schema 派生。两个脚本都在应用容器里执行（`railway ssh`，或者一次性命令），这样能直接读 volume 上的快照、走内网连 Postgres，数据不出 Railway。

- A 里的快照脚本是 `scripts/sqlite-snapshot.ts`：`VACUUM INTO`、`integrity_check`、`foreign_key_check`、Turo 订单号查重，再打出每张表的行数。
- **本地 dev.db 上实测，`foreign_key_check` 查出了 13 行孤立记录**（`ContractFieldValue` 指向已经不存在的 `ContractEnvelope`）。说明 SQLite 上外键并不是一直生效的，生产库里也可能有。Postgres 开着外键，这种行写不进去。所以演练时要先在生产副本上跑快照脚本，按表定处理规则（删掉，或者把外键置空），写进搬数据脚本，每条都打日志。

### 2.3 当晚流程

提前一天：

1. 发版 **A**（行为不变）：维护开关，加上搬数据脚本和两个 Prisma client。维护开关 `TATO_MAINTENANCE` 有三个状态：

   | 状态 | 外部用户（租客、员工 App、webhook） | 迁移人员 | 后台任务 |
   | --- | --- | --- | --- |
   | 关（正常） | 正常 | 正常 | 开 |
   | `migrating` | 503「维护中」 | 只用迁移脚本 | 全停 |
   | `verifying` | 503「维护中」 | 白名单里的管理员账号可以登录、操作 | 全停 |

   `/api/health` 在任何状态下都返回 200。
2. 通知用户和员工维护时间。Turo 那边不用管：TATO 不往 Turo 写东西。

当晚（预计 30–60 分钟）：

| 步骤 | 内容 | 预计耗时 |
| --- | --- | --- |
| 1 | 暂停 GitHub Actions 里会写库的定时任务（gmail-sync、alert-scan、owner 周期费用、vehicle-payable-reminders 等），`gh workflow disable` | 2 分钟 |
| 2 | 设 `TATO_MAINTENANCE=migrating`，重启生效。A 的入口在 migrating 状态下不跑 bootstrap，健康检查也不启动 Gmail 监听，所以这次启动之后不会再有写入。之后 Stripe webhook 收到 503 会自动重试（最多 3 天），手机 App 会重试 | 3 分钟 |
| 3 | 确认没有写入（`max(updatedAt)` 停住，`-wal` 文件不再变化），跑 `npx tsx scripts/sqlite-snapshot.ts /app/data/tato-prod-final.db`：`VACUUM INTO`，加 integrity、外键和 Turo 查重；有任何一项不过就停 | 3 分钟 |
| 4 | 部署版本 **B**，`DATABASE_URL` 指向 Postgres，维护开关仍是 `migrating`：`migrate deploy` 建好空表（含 4b 的索引），不跑 bootstrap，所有请求照旧 503。车牌仍保持全局唯一 | 5–8 分钟 |
| 5 | 在 B 的容器里跑搬数据脚本：从 `final` 读，写进 Postgres，校验。然后维护开关切到 `verifying` 并重启，这次启动会跑 bootstrap（数据已在，幂等） | 视库大小 5–20 分钟（当晚之前先在 staging 量出实际值） |
| 6 | 冒烟测试（白名单管理员）：登录、日历、订单详情（时间线、付款）、新建并删除一笔测试线下订单、车辆毛利、车主报表、Turo CSV 导入一个小文件、`/s/speedx` 报价页能打开。**生产上不做真实收款、退款、发邮件、发短信**，这些在 staging 用测试密钥验证过。员工 App 和验车 App 的登录放到第 7 步之后马上测 | 10 分钟 |
| 7 | 关掉维护开关，恢复定时任务，手动跑一次 gmail-sync，看 `/api/health` 的版本号、Railway 日志，以及 Stripe 后台维护期间失败的 webhook 是否已重投成功 | 5 分钟 |

### 2.4 回滚

- **当晚、开放写入之前**（第 3–6 步出问题）：`DATABASE_URL` 改回 `file:/app/data/tato-prod.db`，重新部署 B 之前的版本。SQLite 文件在维护期间没有被写过，零数据损失。
- **开放写入后 48 小时内**（发现严重问题）：重新开维护模式，在 B 的容器里用反向脚本把 Postgres 的数据写进 `/app/data/tato-rollback.db`（先用 `prisma/sqlite/schema.prisma` `db push` 建表），`verify` 通过后，部署 A（v1.98.5），**`DATABASE_URL` 显式设成 `file:/app/data/tato-rollback.db`**，维护开关先保持 `migrating`，确认后再关。
  - **不要用 Railway 的 Rollback 按钮**：它把旧镜像和旧变量一起恢复，旧变量指向 `tato-prod.db`，也就是切换前的库。健康检查照样 200，切换后新建的订单和付款却全不在。
  - 演练要从运行中的应用里读回一条**只在切换后才创建的**记录，才算回滚走通。
  - 这 48 小时里 schema 不能改（冻结继续），因为反向用的 SQLite client 是从当时的 Postgres schema 派生的，A 启动时又会按 A 的 schema `db push`，两边必须一致。
- **超过 48 小时**：只修问题，不回滚。车牌唯一（版本 C）要等过了这个期限再上，否则反向回滚会撞上 SQLite 的全局唯一约束。
- `tato-prod.db`、`tato-prod-final.db` 和 `backups/` 保留 14 天，之后删掉，腾出 volume 空间。

## 3. schema 和部署机制

### 3.1 用 `prisma migrate`，不再用 `db push`

Postgres 上 `db push` 也能跑，但现有的保护机制（不带 `--accept-data-loss`、predeploy 补丁、CI 推演）都是为了在「没有迁移记录」的前提下不出事。换成 migrate 后：

- 每次改 schema 都会生成一个 SQL 迁移文件，跟代码一起审查、一起提交。破坏性改动在文件里一目了然。
- 生产只跑 `prisma migrate deploy`：只执行还没执行过的迁移，不会自己去算差异。
- 基线：`prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/0_init/migration.sql`。

**多会话共用一个目录时的规矩**（要写进 CLAUDE.md，CLAUDE.md 归总控）：

- 改 schema 的会话用 `prisma migrate dev --name <说明> --create-only` 生成迁移，看过 SQL 再应用到本地库。
- 迁移目录名带时间戳，两个会话各自生成也不会撞名；但它们必须按 `origin/main` 的顺序提交。提交前 `git fetch`，在最新的迁移之后再生成。
- 不许改已经提交的迁移文件；要改就再加一个新的迁移。
- `prisma format` 和 `migrate dev` 会动整个 schema 文件，会和别人没提交的改动打架，沿用「只暂存自己的 hunk」规则。

### 3.2 本地开发

- 每台机器装一个 Postgres（Postgres.app 或 `brew install postgresql@18`），建库 `tato_dev`。`.env.local` 和给 Prisma CLI 的变量里写 `DATABASE_URL="postgresql://localhost:5432/tato_dev"`。
- 第一次：`npx prisma migrate deploy`，然后用同一个搬数据脚本把现在的 `prisma/dev.db` 搬进来，演示数据和截图要用的数据都保留。
- 帮助截图脚本、`.claude/launch.json` 的 dev server 照旧，只是读 Postgres。
- 单元测试不连数据库（`tests/*.test.ts` 都是纯函数），不受影响。

### 3.3 CI

- 给 `ci.yml` 加 `services: postgres:18`，和 Railway 同版本（备份镜像也是 18：`pg_dump` 不能导出比自己新的服务器）。
- 新的「schema 能上线」检查，替代 `check-schema-push.sh`：
  1. 在 Postgres 里应用 **main 上已部署的** 迁移
  2. 再应用本次提交新增的迁移（`migrate deploy`），失败就红
  3. `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --exit-code`：schema 改了却没生成迁移，就红
  4. 新迁移里出现 `DROP COLUMN`、`DROP TABLE`、`ALTER COLUMN … TYPE`、`SET NOT NULL` 时，给出警告并要求提交说明里写清理由（沿用「破坏性改动手写迁移」的原则）
- `migrate diff --from-migrations` 需要一个 shadow database：在同一个 Postgres service 里另建一个库，配到 `SHADOW_DATABASE_URL`。
- 构建阶段的 `DATABASE_URL` 换成 service 的地址。

## 4. 车牌唯一能不能一起做

现在：`Vehicle.plateNumber String @unique`，全库唯一；`workspaceId String?` 可以为空。目标：`@@unique([workspaceId, plateNumber])`。

| 调用点 | 现在 | 改成 |
| --- | --- | --- |
| `lib/orders.ts:617` `findAvailablePlateNumber` | 按车牌全局找；被别的工作区占用时，就在车牌后加上工作区后缀 | 只在本工作区找。加后缀的兜底不再需要，但旧数据里已经带后缀的车牌保持原样 |
| `lib/orders.ts:631` | 查后缀车牌有没有被占用 | 随上一条删掉 |
| `lib/orders.ts:861` `shouldRepairPlate` | 全局查改正后的车牌有没有被占用 | 加上 `workspaceId` |
| `app/actions.ts:1478` 存车冲突 | `findUnique({ plateNumber })` 全局查，用来区分「本车队已有」和「别的工作区已有」 | 改成复合键 `workspaceId_plateNumber`；「别的工作区已有」这种报错不再出现，可以删掉 |
| `app/actions.ts:122` `isUniquePlateError` | 看 P2002 的 `meta.target` 里有没有 `plateNumber` | Postgres 上 target 会是 `["workspaceId","plateNumber"]`，现在的写法依然成立；演练时实际触发一次确认 |

**建议不和迁移一起做，作为版本 C 单独上线**，排在迁移后的回滚观察期（48 小时）之后。

一起做的好处是确实有的：新库从头建表，放宽约束不需要迁移数据；只有一个公司在用，现在也没有跨工作区同车牌的数据。但它会破坏回滚：迁移后的观察期里，Postgres 一旦允许了两个工作区同车牌，反向搬回 SQLite（全局唯一）就会失败。另外，停机窗口里那个版本的改动也应该越少越好。

版本 C 要一起解决：`Vehicle.workspaceId` 可以为空，删除工作区时是 `onDelete: SetNull`（`schema.prisma:316、372`）。Postgres 里 NULL 互不相等，`workspaceId` 为空的车在复合唯一下完全不受约束，以后还会不断产生这种车。所以 C 里要么把 `workspaceId` 改成必填、删除工作区时改成级联或禁止删除，要么另加一个部分唯一索引兜底。这一步要单独决定。

C 的测试：同一工作区重复车牌会报错；不同工作区同车牌能存；Turo 匹配、CSV 导入、存车冲突的提示都正常。

## 4b. Turo 订单号唯一（同步会话 12-15 提出）

**问题**：`Order` 在 (workspaceId, externalOrderId) 上没有唯一约束，只有 `@@index([source, externalOrderId])`。CSV 导入（`lib/orders.ts` importTuroOrders）、Gmail 邮件同步（`lib/turo-email-apply.ts` applyTuroOrderFacts）和读取器 `/api/agent/trips` 三条路都是先查、再 create。SQLite 上写入排队，撞上的机会很小；到了 Postgres，连接池真正并行，同一个 Turo 预订号可能建出两笔订单。

**做法**：在 Postgres 上手写一条部分唯一索引，只管 Turo 订单。直订的 externalOrderId 是 Stripe session id，线下单可能是手填的，都不受影响：

```sql
CREATE UNIQUE INDEX "Order_workspaceId_externalOrderId_turo_key"
  ON "Order" ("workspaceId", "externalOrderId")
  WHERE "externalOrderId" IS NOT NULL AND "source" = 'turo';
```

**放在哪**：**放进版本 B**，作为紧跟 `0_init` 的第二个迁移（`1_order_turo_external_unique`），不单独再上一次。理由：竞态从切到 Postgres 的那一刻就开始了，往后推等于留一段没有保护的时间。前提有三个：

1. 演练时在生产副本上跑同步笔记里的查重 SQL，结果要是空的。不空就先由同步会话定合并规则、清理重复，清不干净就把这条索引挪到 B 之后单独上。
2. 切换当晚，在 `tato-prod-final.db` 快照上再跑一次同一条查重（SQLite 语法相同），作为搬数据之前的硬性检查；不为空就停，不部署 B。否则 `migrate deploy` 会在停机窗口里失败。
3. 同步会话在三处 create 上捕获 P2002，改成「再读一次，然后更新」。这段代码在 SQLite 上永远不会触发，可以**在切换之前**随普通版本上线；不必等切换以后再改。不然切换后一旦撞上，抛出的错误可能让一整批 CSV 导入失败。

**对回滚的影响：没有。** 这是在 Postgres 上**加严**约束，SQLite 本来就没有这条约束。所以 Postgres 里的数据搬回 SQLite 一定放得下，和车牌唯一（放宽约束，所以会破坏回滚）正好相反。回滚后 SQLite 上的竞态回到今天的水平。

**Prisma 的坑**：`schema.prisma` 写不出部分索引。迁移记录里有这条索引、schema 里没有，`prisma migrate dev` 和 `migrate diff` 会把它当成差异，生成一句 `DROP INDEX`。防法：

- 在 `Order` 模型上写注释，指向这条迁移；
- CI 的迁移检查加一条：任何新迁移里出现 `DROP INDEX "Order_workspaceId_externalOrderId_turo_key"` 就红；
- `migrate diff --exit-code` 那一步把这一句当作已知差异放过。

具体做法在 B 的本地 Postgres 上实测后定。

## 5. 风险清单和各会话要做的事

### 风险

| # | 风险 | 后果 | 防法 |
| --- | --- | --- | --- |
| 1 | 搜索和筛选变得区分大小写 | 搜不到东西，看起来像丢数据 | 52 处逐个过；冒烟测试里用小写搜车牌和车名 |
| 2 | 原生 SQL 没改完 | 营销接口 500 | 只有 2 处，演练时直接调用接口验证 |
| 3 | 搬数据丢行，或值走样（时间、布尔、Json） | 账不对 | 行数、金额合计、整行比对，任一不符就不切换 |
| 4 | N+1 查询变慢 | 页面卡 | 演练时对比 6 个重点页面的耗时 |
| 5 | 并发写入暴露竞态 | 偶发的重复行或计数错 | 复查 14 处交互式事务；保持单副本 |
| 6 | 迁移文件在多个会话之间冲突 | CI 红，或者顺序错乱 | 3.1 的规矩；迁移那一周冻结其他会话的 schema 改动 |
| 7 | 维护期间的外部回调（Stripe webhook、手机 App） | 丢事件 | 返回 503 让它们重试；切换后看 Stripe 后台的失败事件数是否归零 |
| 8 | 回滚时 Postgres 上已有新写入 | 数据分叉 | 48 小时内用反向脚本；之后只修不退；车牌唯一在这之后才放宽 |
| 11 | 快照没包含 WAL 里的写入 | 静默丢数据 | 用 `VACUUM INTO` 加 integrity 和外键检查，不用 `cp` |
| 12 | staging 用生产副本时误触对外动作 | 给真实客户发邮件、短信，或者扣款 | staging 不配任何对外的密钥，Stripe 只用测试密钥 |
| 13 | 同一个 Turo 预订号在并发导入时建出两笔订单 | 车主账本重复、日历重叠 | 4b 的部分唯一索引随 B 上线；同步在切换前先加上 P2002 的处理；搬数据前在快照上查重 |
| 14 | 中间件读不到运行时的 `TATO_MAINTENANCE` | 维护开关不生效 | staging 上实测：改变量、重启、看 503；不行就把 middleware 换成 Node 运行时（Next 15.5 已支持） |
| 9 | volume 空间：切换当晚 .db、final 副本、备份同时存在 | 磁盘满（10-19 那次就是这样） | 当晚先看剩余空间，至少要有 3 倍 .db 大小；14 天后清理 |
| 10 | 只备份了数据库，没备份上传文件；或者 Railway 备份只保留 6 天 | 出事恢复不全 | 数据库和 volume 都开备份，另外 `pg_dump` 到 R2；演练一次联合恢复 |
| 15 | 回滚时用了 Railway Rollback 按钮 | 回到切换前的旧库，切换后的数据「消失」，表面一切正常 | 2.4 写明手动部署 A 并显式指定 `tato-rollback.db`；演练读回一条切换后才有的记录 |
| 16 | 搬运或迁移中途失败 | 目标库半满，重跑被拒；`migrate deploy` 失败后每次启动都 P3009 | 搬运是单个事务；入口提示 `migrate resolve --rolled-back`；没有 `DataMigration` 标记不启动 |

### 各会话要配合改什么、验什么

| 会话 | 要改 | 要验 |
| --- | --- | --- |
| **运营·底座**（主责） | schema provider、基线迁移、`lib/prisma.ts`、入口脚本、`check-schema-push` 换掉、`ci.yml`、`package.json` 脚本、维护开关（`middleware.ts` 登录保护那部分）、搬数据和校验脚本、备份定时服务、`agent-marketing*` 两处原生 SQL、本领域的 `contains`（车主、附件、agent API、日历搜索、活动、账单提醒）、14 处事务里属于自己的那几个；版本 C 的车牌唯一 4 处 | 演练全流程；冒烟测试清单；6 个重点页面的耗时；营销接口 |
| **租车网站** | `lib/direct-booking-deposits.ts` 的 7 处 `contains`；合同签署和定稿的事务复查；维护期间 Stripe webhook 被拒后能补上 | `/s/speedx` 报价、直订 checkout（测试模式）、合同签署、退押金 |
| **Turo 同步 · 消息 · 通知** | `turo-updates-data`、`assistant-alerts`、`turo-email-apply`、`gmail-inbox` 的 `contains`；`gmail-idle` 注释里关于 SQLite 写入争用的说法 | CSV 导入、Gmail 同步一轮、待匹配订单、消息收件箱搜索 |
| **Walkaround** | 没有 `contains`；验车 Json 列确认 | 验车 App 上传一组照片，证据报告正常 |
| **估值** | 没有直接改动（模型是 json 文件，不在库里） | 车辆投资回报页能打开 |
| **SpeedX 月租** | 新表如果在迁移前合并，就进基线；迁移那一周不改 schema | 月租页面能打开 |
| **总控** | CLAUDE.md 第三节「schema 与部署」改写（db push 和 predeploy 的条目换成 migrate 的规矩，加上「保持单副本」）；排冻结期和上线时间 | 线上 `/api/health` 版本号 |

## 6. 工作量和排期

| 阶段 | 内容 | 谁 | 估计 |
| --- | --- | --- | --- |
| 0 | Kevin 拍板下面要定的几件事；Railway 上建 staging 环境和 Postgres，读出实际的版本（要 16 以上：营销接口用了 `IS JSON`）、collation、`max_connections`、数据库时区（要是 UTC：Prisma 的 DateTime 列是不带时区的 `timestamp(3)`） | 总控 / Kevin | 半天 |
| 1 | 版本 A：维护开关（三个状态）、快照脚本；上线 | 运营·底座 | 1 天 |
| 2 | 版本 B 的代码（在 `postgres-cutover` worktree 里，不合并）：provider、基线、入口、CI（含 shadow 库）、搬数据和校验脚本（含孤立记录处理）、本地开发说明、备份定时服务 | 运营·底座 | 2.5 天 |
| 3 | 各领域的 `contains`、事务和「先查再写」复查 | 各会话并行 | 各半天以内 |
| 4 | staging 演练：生产副本走「正向 → 反向 → 再正向」，测耗时和页面性能，从备份做一次联合恢复；Codex 审查 B 的实际 diff 和演练报告 | 运营·底座，加各会话的冒烟测试 | 1.5–2 天 |
| 5 | 切换当晚 | 运营·底座、总控 | 目标 1 小时，预留 1.5 小时 |
| 6 | 观察 48 小时，过后清理旧文件 | 运营·底座 | 零碎时间 |
| 7 | 版本 C：车牌按工作区唯一，以及 `workspaceId` 可空的问题 | 运营·底座 | 1 天 |

**合计按 7–9 个工作日预留**。切换安排在演练通过后的第一个工作日深夜。冻结期从阶段 2 开始到切换完成，其他会话这段时间不改 `prisma/schema.prisma`，不涉及 schema 的开发照常。之后的顺序：C（车牌唯一）→ 车管家 JWT 登录 → 统一 vehicle_id。

## 需要 Kevin 定的事

1. **停机窗口**：能接受深夜约 1 小时（最多 1.5 小时）的维护（503 页面）吗？哪天合适？
2. **车牌唯一**：同意拆成迁移之后单独的版本 C 吗？（建议：拆开，理由见第 4 节）。C 里 `workspaceId` 改成必填，也一并定
3. **改用 `prisma migrate`**：同意吗？（建议：同意。多会话写 schema 时要多守一条规矩）
4. **staging 环境**：在 Railway 上开一个临时环境做演练，用完删掉，会有少量费用。同意吗？
5. **备份**：Railway 自带备份（数据库和上传文件的 volume 都开），加上每天 `pg_dump` 到 R2，两份都要。同意吗？（R2 有少量存储费）
6. **冻结期**：迁移期间（约一周），其他会话暂停改 schema、其他开发照常，可以吗？
