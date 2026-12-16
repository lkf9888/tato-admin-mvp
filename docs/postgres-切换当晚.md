# TATO 切换 Postgres：12-18 当晚执行清单

**时间**：2026-12-18（**周五**）温哥华 23:00 = **12-19 06:00 UTC**。BC 自 2026-11 起全年 UTC−7，本文所有 UTC 换算都按 −7。
目标 23:30 开放写入。**00:30 是「服务必须恢复」的截止点**；R1 回滚实测要 15 分钟左右，所以**最晚决策点是 00:10**：到 00:10 还没走到第 9 步，就执行 R1。
**依据**：[`postgres-迁移方案.md`](postgres-迁移方案.md)；12-16 在 staging 上用生产副本完整演练通过（114,117 行，搬运 30 秒，校验 16 秒，孤立记录 0，重复 0，回滚读回通过）。

## 角色

| 谁 | 做什么 |
| --- | --- |
| **Kevin** | 白天四项批准；当晚两个关口（「开始」「开放」）；第 8 步用自己的账号登录冒烟；第 10 步核对 Stripe |
| **总控** | 转 Kevin 原话；提前通知员工和其他会话；**12-18 22:00 到验收结束（约 01:00）任何人不推 main、不改 Railway**；记时间线 |
| **运营·底座** | 执行下面所有命令、做校验、判断中止；每一步做完在总控窗口回报一行（步骤号、结果、时间） |

命令都在本机 worktree `/Users/kefei/Documents/Claude/Projects/tato-postgres-cutover` 里执行。`railway` 每条都写明 `-e production -s tato-admin-mvp`，不依赖默认 link。
**每一步都要读回再往下走**：读回的是部署 ID、代码 SHA、`DATABASE_URL` 指向的库（只看 host 和库名）、维护状态。`/api/health` 只做 `SELECT 1`，空库也能过，所以不能单凭它判断。

## 白天（12-18）——每项要 Kevin 一句原话

| # | 事 | 做法 | 校验 |
| --- | --- | --- | --- |
| D1 | 生产环境加 Postgres ✅ 12-16 | 已建：服务 `Postgres-SN6x`（`postgres-ssl:18`），区域 `europe-west4`，和 app 同区 | 0 张表，磁盘 46 GB |
| D2 | 生产加备份定时服务，先不部署 ✅ 12-16 | 已建：服务 `pg-backup-prod`，没有代码来源、没有部署。变量：`DATABASE_URL=${{Postgres-SN6x.DATABASE_URL}}`、`R2_ACCOUNT_ID`、`R2_BUCKET=tato-pg-backups`、`R2_PREFIX=production/`；R2 两个密钥由 Kevin 自己填；cron `30 10 * * *`（温哥华 03:30），失败不重启 | 第 11 步部署并手动跑第一次 |
| D3 | 准备合并提交，推分支、开 PR **跑 CI，不合并** | `git fetch`；从 `origin/main` 新建 `cutover-merge`，`git merge --no-ff postgres-cutover`，再加一个提交：版本号（以 `origin/main` 为准升一个次版本，例如 1.99.0）+ CHANGELOG；推 `cutover-merge`，对 main 开 PR | PR 上 CI 全绿（含迁移检查）。**生产部署不等 CI**（Railway `checkSuites=false`），所以 CI 必须在当晚之前就绿 |
| D4 | 维护密钥 | `openssl rand -hex 24`，当晚第 2 步写进 Railway；Kevin 从 Railway 后台看 | — |
| D5 | 预检 | 生产变量里**没有** `TATO_FRESH_DATABASE`；本机 `railway whoami`、`gh auth status` 都正常；有直接推 main 的权限 | — |

**21:30 前**：总控通知员工 23:00–00:30 不用员工 App、小程序、验车 App。维护期间的上传会失败，不会自动补交，照片留在手机上，恢复后再交。Kevin 这段时间不运行 Turo 书签读取器（agent API）。Turo 本身不用管。

## 当晚

### 0. 开工前检查（22:30–22:55）

```bash
git fetch && git log --oneline cutover-merge..origin/main   # 必须为空；不为空就重做 D3，CI 重新跑绿，或者改期
curl -s https://tatocar.co/api/health                        # 200，版本是 A 的（1.98.x）
railway deployment list -e production -s tato-admin-mvp | head -3   # 记下当前 SUCCESS 的部署 ID（A）
```
- 生产 volume 剩余 ≥ 1 GB：`railway ssh -e production -s tato-admin-mvp "df -h /app/data"`
- **手动做一次 Railway volume 备份**：API `volumeInstanceBackupCreate`，名字写 `pre-cutover-1218`；然后 `volumeInstanceBackupList` 确认已生成。每日自动备份在 06:15 UTC，正好是当晚 23:15，落在窗口中间，不能当作切换前的备份
- 生产 Postgres 在线，库是空的
- **中止**：任何一项不过 → 不开工，改期。

**关口 1**：总控转 Kevin「开始」的原话，才进第 1 步。

### 1. 停定时任务，清空正在跑的（23:00，3 分钟）

```bash
R=lkf9888/tato-admin-mvp
for w in gmail-sync.yml gmail-enrich.yml alert-scan.yml booking-reminders.yml staff-order-tasks.yml owner-recurring-expenses.yml vehicle-payable-reminders.yml; do gh workflow disable $w -R $R; done
gh run list -R $R --status in_progress --json databaseId,name; gh run list -R $R --status queued --json databaseId,name
# 有的话逐个 gh run cancel <id> -R $R，然后等到上面两条都为空
```
**校验**：7 个都是 disabled_manually，没有 queued 或 in_progress 的 run。

### 2. 开维护（migrating），确认写入已停（5 分钟）

```bash
railway variables -e production -s tato-admin-mvp --set TATO_MAINTENANCE=migrating --set TATO_MAINTENANCE_KEY=<D4>
```
**校验**，全部满足才往下走：
1. `railway deployment list` 里新部署是 SUCCESS；第 0 步记下的旧部署变成 REMOVED。等**它变成 REMOVED 之后再等 60 秒**：旧进程里的 Gmail IDLE 和正在处理的请求要靠旧进程退出才会停
2. 在新实例里读回：`railway ssh … 'echo $TATO_MAINTENANCE; echo $DATABASE_URL'` → `migrating`、`file:/app/data/tato-prod.db`
3. 外部：`/login`、`/api/agent/vehicles`、`/s/speedx` 都返回 503；`/api/health` 返回 200
4. **写入已停**：从本机把 `scripts/db-watermark.ts` 管道进 A 容器跑两次，间隔 2 分钟，两次的哈希相同：
   ```bash
   railway ssh -e production -s tato-admin-mvp "cat > /app/scripts/zz-wm.ts && cd /app && npx tsx scripts/zz-wm.ts | tail -1; rm -f scripts/zz-wm.ts" < scripts/db-watermark.ts
   ```

**中止**：10 分钟内哈希还在变 → 找出写入方；找不到就 R0。
**从这一刻到第 4 步，不能有任何会重新部署 A 的操作**（不改不带 `--skip-deploys` 的变量，不点 Redeploy）：A 每次启动都会对 SQLite 跑 schema 同步。

### 3. 最终快照（1 分钟）

```bash
railway ssh -e production -s tato-admin-mvp "cd /app && npx tsx scripts/sqlite-snapshot.ts /app/data/tato-prod-final.db"
```
**校验**：最后一行是 `integrity ok, no orphans, no duplicate Turo reservations`；把各表行数存下来。然后再跑一次 watermark，**哈希要和第 2 步一样**，证明快照前后源库没被写。
**中止**：有 FAILED，或者哈希变了 → R0。从这一刻起，`tato-prod.db` 就是回滚的保底。

### 4. 部署 B（5 分钟）

```bash
railway variables -e production -s tato-admin-mvp --skip-deploys --set 'DATABASE_URL=${{Postgres-SN6x.DATABASE_URL}}'
railway variables -e production -s tato-admin-mvp --kv | grep -c '^DATABASE_URL=postgres'   # 必须是 1
railway deployment list -e production -s tato-admin-mvp | head -2                          # 没有排队或新的部署，仍是第 2 步那个
git push origin cutover-merge:main                                                         # Kevin 白天批的那个 SHA；推 main 就是部署
git ls-remote origin refs/heads/main                                                       # 等于 cutover-merge 的 SHA
```
**校验**：
- 新部署的提交是那个 SHA，状态 SUCCESS
- 日志里有 3 个迁移 applied，有 `Maintenance (migrating): skipping the bootstrap scripts`
- 实例里 `$DATABASE_URL` 的 host 是生产 Postgres
- `/api/health` 显示新版本；`/login` 仍返回 503

**中止，按实际状态分支走**：
- **改变量失败**，或读回不是 postgres → 不推送；把 `DATABASE_URL` 改回 `file:/app/data/tato-prod.db`（`--skip-deploys`），再按 R0 走。
- **推送被拒或结果不明** → 先 `git ls-remote` 看远端 main：
  - 不是 B：同上（不推送那条）；
  - 是 B：按「B 部署失败」处理。
- **B 构建失败、迁移失败、启动失败** → R1。如果迁移只做了一半：Postgres 迁移不带事务，要把生产 Postgres 的 `public` schema 删掉重建，才能重试。重试这一步要 Kevin 同意，否则直接 R1。

### 5. 搬数据（1 分钟）

```bash
railway ssh -e production -s tato-admin-mvp 'cd /app && npx tsx scripts/migrate-db.ts copy --from file:/app/data/tato-prod-final.db --to "$DATABASE_URL" --log /app/data/cutover-orphans.json'
```
**校验**：输出 `committed; 0 orphan rows`，各表行数和第 3 步一样。
**中止**：
- 报错 → 目标库仍是空的（单个事务），可以直接重跑一次。
- **SSH 断开或结果不明** → 先别重跑。在容器里看有没有 `migrate-db` 进程，看几张大表在 Postgres 里的行数，看 `cutover-orphans.json` 在不在：
  - 已提交，就直接做第 6 步；
  - 是空的，就重跑。
- 报孤立记录 → 不应该出现，因为第 3 步已经查过外键。停下来查清原因，不要随手加 `--orphans=drop`；查不清就 R1。

### 6. 校验并标记（30 秒）

```bash
railway ssh -e production -s tato-admin-mvp 'cd /app && npx tsx scripts/migrate-db.ts verify --from file:/app/data/tato-prod-final.db --to "$DATABASE_URL" --log /app/data/cutover-orphans.json --mark'
```
**校验**：输出 `every table matches row for row` 和 `marked: N rows`，N 等于第 3 步各表行数之和。
**中止**：有 FAILED → R1。结果不明 → 去 `DataMigration` 表看有没有 `sqlite-to-postgres` 那一行，再决定。

### 7. 切到 verifying（1 分钟）

```bash
railway variables -e production -s tato-admin-mvp --set TATO_MAINTENANCE=verifying
```
**校验**：
- 新部署 SUCCESS；
- 日志里有 `[entrypoint] data verified … (N rows …)`，bootstrap 没有报错；
- 外部访问仍是 503。
**中止**：启动保护拒绝，或 bootstrap 失败 → R1。

### 8. 冒烟（10 分钟）

运营·底座：
```bash
railway ssh -e production -s tato-admin-mvp "cd /app && npx tsx scripts/cutover-smoke.ts"
```
**校验**：输出 `all 30 pages ok`。
注意，这一步不是完全不写库：打开车主页会入账当天到期的周期费用，正常访问也会这样。

Kevin 在浏览器里：先打开 `https://tatocar.co/maintenance-unlock` 输入维护密钥，再用自己的账号登录。检查这几项：
- 日历；
- 订单详情（时间线、付款）；
- 车辆毛利；
- 车主报表；
- 公开订车页 `/s/speedx` 报价。
- （可选，由 Kevin 决定）新建一笔测试线下订单再删除。会留下一条已归档的记录和账本同步，所以只在必要时做。
- 不做：真实收款、退款、发邮件、发短信，也不导入 Turo CSV（它会写入真实订单）。
**中止**：任何一页出错，或数据对不上 → R1。这时还没开放写入，数据零损失。

**关口 2**：总控转 Kevin「开放」的原话，才进第 9 步。

### 9. 开放写入（目标 23:30）

```bash
railway variables -e production -s tato-admin-mvp --set TATO_MAINTENANCE=
```
**先校验，再恢复任务**：
- 新部署 SUCCESS，旧部署 REMOVED；
- 实例里 `$TATO_MAINTENANCE` 是空的，`$DATABASE_URL` 指向生产 Postgres；
- 不带解锁 cookie 访问 `https://tatocar.co/login` 返回 200；`/api/health` 显示新版本。

全部满足后：
```bash
for w in gmail-sync.yml gmail-enrich.yml alert-scan.yml booking-reminders.yml staff-order-tasks.yml owner-recurring-expenses.yml vehicle-payable-reminders.yml; do gh workflow enable $w -R lkf9888/tato-admin-mvp; done
gh workflow run gmail-sync.yml -R lkf9888/tato-admin-mvp
```
**规则**：只要开放命令已经发出，不管结果是否明确，**都当作已经可能有业务写入**。之后再出问题，一律按 R2 处理，不能再用 R1。第一笔写入可能来自 Stripe 或 Gmail IDLE，比人看到登录页还早。

### 10. 开放后验收（15 分钟）

- **Gmail**：看 `/api/assistant/diagnose` 里 mailWatcher 的状态，和同步结果的错误字段。手动同步显示 `imported=0` 可能是正常的，因为 IDLE 重连后已经补采过。拿维护期间收到的一封 Turo 邮件，确认它在 TATO 里能找到。
- **Stripe**（Kevin）：在后台把 23:00–23:30 的事件逐笔核对，看 webhook 是否已重投成功，再看对应的订单、付款、押金有没有落库。Stripe 会重试，但不保证顺序。失败的由 Kevin 手动重投。
- **员工 App、小程序、验车 App**：各登录一次，再补交维护期间没交成的东西。
- **iCal 订阅**：用原来的订阅链接访问一次，检查返回 200，类型是 `text/calendar`，里面有近期订单。
- **跳过的定时任务**：booking-reminders、staff-order-tasks、alert-scan 会在下一轮自动补上；owner-recurring-expenses 下一次是 01:20，照常跑。如果有某次提醒必须补发，逐项决定。
- 总控在看板上记：开始时间、开放时间、实际停机时长。
- Railway 日志 15 分钟内没有 Prisma 报错 → 回报总控「完成」。推送冻结到这一步才解除。

### 11. 次日

- **部署生产的 `pg-backup-prod`**（D2 已建好）：`railway up backup --path-as-root --service pg-backup-prod -e production`。部署完立刻会跑一次，日志里要出现 `uploaded s3://tato-pg-backups/production/…`，R2 里也要能看到这个文件。之后每天 03:30 自动跑。
- 48 小时观察期内，schema 继续冻结（见方案 2.4）。
- 14 天后删掉 `tato-prod.db`、`tato-prod-final.db` 和 `backups/`，删之前再问一次 Kevin。

## 回滚

| 编号 | 适用情形 | 做法 | 数据 |
| --- | --- | --- | --- |
| **R0** | 第 2–3 步出问题，main 上还是 A | 1. `railway variables … --set TATO_MAINTENANCE=`<br>2. 确认新部署 SUCCESS、外部访问 200<br>3. 再 enable 7 个定时任务 | 无损 |
| **R1** | B 已经进了 main，或者第 4–8 步出问题，但还没开放写入 | 1. `railway variables … --skip-deploys --set DATABASE_URL=file:/app/data/tato-prod.db --set TATO_MAINTENANCE=migrating`，读回确认<br>2. 从当时的 `origin/main` 起：`git revert --no-commit -m 1 <合并提交>`，再加版本号 +1 和 CHANGELOG，一起提交后推 main<br>3. 确认新部署是 revert 那个 SHA；实例里 `$DATABASE_URL` 是 `tato-prod.db`；日志里 A 的 schema 同步通过；watermark 的哈希和第 3 步一样<br>4. 关掉维护开关，确认外部访问 200，再 enable 定时任务 | **零损失**：`tato-prod.db` 自第 3 步起没被写过 |
| **R2** | 已经开放写入（含开放结果不明），48 小时之内 | 1. 重做第 1、2 步：停定时任务，开 migrating，等旧部署 REMOVED 再等 60 秒，watermark 两次哈希一致<br>2. 在 B 容器里：<br>`SQLITE_URL=file:/app/data/tato-rollback-<时间>.db npx prisma db push --schema prisma/sqlite/schema.prisma --skip-generate`<br>再用同一个 `--log` 跑 `migrate-db.ts copy --from "$DATABASE_URL" --to file:/app/data/tato-rollback-<时间>.db` 和 `verify`。动手前先确认 volume 空间够<br>3. 按 R1 的 2 和 3 做，但 `DATABASE_URL=file:/app/data/tato-rollback-<时间>.db`<br>4. 仍在 migrating 状态下，从运行中的 A 读回至少一笔切换后才产生的真实订单或付款，再抽查一个附件能不能打开<br>5. 关掉维护开关 | 无损，切换后的新数据也带回来；staging 演练过 |
| — | 超过 48 小时 | 只修问题，不回滚 | — |

- **绝不用 Railway 的 Rollback 按钮**（风险 15）：它会把旧变量一起恢复。在 R2 的情况下，会回到切换前的 `tato-prod.db`，切换后的订单和付款就不见了，表面却一切正常。
- **B 完全起不来、也 SSH 不进去时**：
  - SQLite 文件在 volume 上，A 能直接读；
  - Postgres 的数据要走 Railway 的 Postgres 服务：用它的 TCP 代理，或者用 Railway 自带的备份，再跑一次 `pg_dump`。这条路还没演练过，所以开放写入之后的 48 小时里，每天的 `pg_dump` 一定要成功。
- **回滚之后要再切一次**：
  - 先 `git revert` 掉那个 revert 提交。直接再 merge 原分支，不会把已经 revert 掉的改动带回来。
  - 从**当时正在承接写入的 SQLite** 重新做快照。
  - 生产 Postgres 要先清空：删掉旧数据和 `DataMigration` 标记，否则搬运会因为「目标不是空的」被拒绝。

## 时间预算（以 staging 实测为基础）

| 步骤 | 预计 | 到点就退出 |
| --- | --- | --- |
| 0 预检和手动备份 | 25 分钟（22:30 开始） | 22:55 还没做完 → 改期 |
| 1 停任务 | 3 分钟 | — |
| 2 migrating，确认写入已停 | 5–10 分钟 | 23:15 哈希还没稳定 → R0 |
| 3 快照 | 1 分钟 | — |
| 4 部署 B | 5 分钟 | 23:30 还没 SUCCESS → R1 |
| 5–6 搬运、校验 | 1–2 分钟 | — |
| 7 verifying | 1–2 分钟 | — |
| 8 冒烟 | 10 分钟 | **00:10 还没过关口 2 → R1** |
| 9–10 开放、验收 | 20 分钟 | — |
| **对外停机（第 2 步到第 9 步）** | **约 30 分钟，最长到 00:30** | |
