-- One order per Turo reservation per workspace (docs/postgres-迁移方案.md, 4b).
-- On SQLite every write queued behind the last, so the importers' check-then-
-- create rarely raced; on Postgres they run in parallel. The schema cannot
-- express a partial index, so it lives only here: see the note on `Order`.
CREATE UNIQUE INDEX "Order_workspaceId_externalOrderId_turo_key"
  ON "Order" ("workspaceId", "externalOrderId")
  WHERE "externalOrderId" IS NOT NULL AND "source" = 'turo';
