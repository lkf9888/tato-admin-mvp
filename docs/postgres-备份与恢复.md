# 数据库异地备份与恢复

每天温哥华 03:30（`30 10 * * *` UTC），Railway 定时服务 `pg-backup-prod` 把生产 Postgres 导出一份，存到 Cloudflare R2 的
`tato-pg-backups/production/tato-<UTC 时间>.dump`，30 天后由桶规则自动删除。代码在 `backup/`，和应用镜像无关。

每次运行做三件事，任何一步不对就标成失败：

1. `pg_dump` 导出，记下大小、表数、sha256，上传，核对 R2 上的大小。
2. 从 R2 重新下载这一份，核对 sha256。
3. 在容器里临时起一个 Postgres，把它完整恢复一遍，核对表数，打印订单数和最新一笔的时间。用完即删，客人数据不出 Railway 和 R2。

日志最后一行是 `[pg-backup] done` 才算成功。

## 备份里没有的东西

- **上传的文件**（照片、合同、证件，在 volume `/app/data`，约 1.6 GB）：只有 Railway 每日备份，没有异地副本。
- **Railway 上的环境变量**：恢复到新项目时要重新填。`SESSION_SECRET` 之类换掉会让所有人重新登录。

## 看备份还在不在跑

```bash
railway cron list -p 0a1f682d-9b43-4937-90f0-059bdbd08962 -e production -s pg-backup-prod
```

## 先用哪一份

| 情况 | 用哪份 |
| --- | --- |
| 数据被误删、写坏，6 天以内 | Railway 自带备份：Postgres 服务 → Backups → 选日期 → Restore into new service（不动原库） |
| 超过 6 天、volume 或 Railway 项目没了 | R2 |

Railway 自带备份只能恢复到同一个项目、同一个环境；volume 被清空时备份一起没。

## 从 R2 恢复

动生产之前先问 Kevin。备份只到最近一次**成功**的那次运行，先用上面的命令确认是哪天；之后写入的数据备份里没有，旧库还活着的话要从旧库补回来。R2 令牌由 Kevin 本人建、本人填（恢复用 Object Read only 就够）。

1. 打开维护开关，停定时任务（做法见 [`postgres-切换当晚.md`](postgres-切换当晚.md) 第 1、2 步；定时任务名单以 `.github/workflows/` 现有的为准），不要让人继续写旧库。
2. 新建一个**空的** Postgres 服务（版本 18）。不要往旧库里恢复；脚本遇到已有表的库会拒绝，也从不删任何东西。
3. 新建临时服务 `pg-restore`：
   - 变量：`R2_ACCOUNT_ID`、`R2_BUCKET=tato-pg-backups`、`R2_PREFIX=production/`、`RESTORE_DATABASE_URL=${{<新 Postgres>.DATABASE_URL}}`，加 Kevin 填的 `AWS_ACCESS_KEY_ID`、`AWS_SECRET_ACCESS_KEY`
   - 启动命令 `/pg-restore.sh`（默认取最新一份；要指定就写 `/pg-restore.sh production/tato-….dump`），重启策略 Never
   - 部署：`railway up backup --path-as-root -p 0a1f682d-9b43-4937-90f0-059bdbd08962 -e production --service pg-restore`
4. 日志出现 `restored into the target database`，订单数和最新时间合理。报 `did not restore` 就指定前一天那份再跑（目标库仍是空的）。
5. 应用的 `DATABASE_URL` 改成 `${{<新 Postgres>.DATABASE_URL}}`，部署。启动时会自动补上备份之后的迁移。
6. 抽查登录、日历、一笔最近的订单，再关维护开关、恢复定时任务。
7. 把 `pg-backup-prod` 的 `DATABASE_URL` 也指到新库，手动跑一次备份。删掉 `pg-restore`；旧库先留着：对过两边、把备份之后的订单和付款补齐，再问 Kevin 能不能删。

Railway 整个不可用时：在任何装了 Postgres 18 客户端和 aws-cli 的机器上，设好同样的变量直接跑 `backup/pg-restore.sh`。
库里有客人信息，不要恢复到个人电脑上长期留着。
