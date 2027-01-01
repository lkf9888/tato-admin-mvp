# Daily pg_dump of the TATO Postgres to Cloudflare R2 (docs/postgres-迁移方案.md,
# backups). Its own Railway service, run on a cron schedule; deployed from
# this folder alone (`railway up backup --path-as-root`), so it shares
# nothing with the app image.
FROM postgres:18-alpine
RUN apk add --no-cache aws-cli
COPY pg-backup.sh pg-restore.sh /
RUN chmod +x /pg-backup.sh /pg-restore.sh
CMD ["/pg-backup.sh"]
