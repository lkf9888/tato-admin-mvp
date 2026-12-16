/**
 * Maintenance mode for the move to Postgres (docs/postgres-迁移方案.md, 2.3).
 *
 * `TATO_MAINTENANCE` is unset in normal running, and takes one of two
 * values on the cutover night:
 *
 *   migrating -- every request but /api/health gets a 503: pages a
 *                "back soon" page, the API (webhooks, the staff and
 *                inspection apps, the Turo reader) a JSON error with
 *                Retry-After, so the callers that retry do. Nothing
 *                writes to the database.
 *   verifying -- the same 503 for everyone except a browser that has
 *                unlocked with `TATO_MAINTENANCE_KEY` at
 *                /maintenance-unlock; that browser uses TATO normally,
 *                to check the new database before it is opened.
 *
 * No imports: middleware.ts runs where Prisma and Node APIs cannot.
 */

export type MaintenanceState = "migrating" | "verifying";

export const MAINTENANCE_COOKIE = "tato-maintenance";
export const MAINTENANCE_UNLOCK_PATH = "/maintenance-unlock";
/** Seconds a caller is told to wait; the window is planned at under 90 minutes. */
export const MAINTENANCE_RETRY_AFTER_SECONDS = 1800;

export function maintenanceState(): MaintenanceState | null {
  const value = process.env.TATO_MAINTENANCE?.trim();
  return value === "migrating" || value === "verifying" ? value : null;
}

/** The unlock key, or null when none is set: then nobody can unlock. */
export function maintenanceKey(): string | null {
  const key = process.env.TATO_MAINTENANCE_KEY?.trim();
  return key && key.length >= 16 ? key : null;
}

/** Equal-length comparison that does not stop at the first difference. */
export function sameKey(given: string | undefined | null, expected: string | null) {
  if (!given || !expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) diff |= given.charCodeAt(index) ^ expected.charCodeAt(index);
  return diff === 0;
}

export function maintenancePage(state: MaintenanceState, unlockForm: boolean, failed = false) {
  const form = unlockForm
    ? `<form method="post" action="${MAINTENANCE_UNLOCK_PATH}">
        <input type="password" name="key" autocomplete="off" placeholder="Key" required>
        <button type="submit">Unlock</button>
        ${failed ? '<p class="err">Wrong key.</p>' : ""}
      </form>`
    : "";
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TATO 维护中 · Maintenance</title>
<style>body{font:15px/1.6 -apple-system,system-ui,sans-serif;color:#1f2933;background:#f7f7f5;display:grid;place-items:center;min-height:100vh;margin:0}
main{max-width:420px;padding:32px;text-align:center}h1{font-size:20px;margin:0 0 8px}p{margin:4px 0;color:#52606d}
form{margin-top:20px;display:flex;gap:8px;justify-content:center}input{padding:8px;border:1px solid #cbd2d9;border-radius:6px}
button{padding:8px 14px;border:0;border-radius:6px;background:#1f2933;color:#fff}.err{color:#b42318}</style></head>
<body><main><h1>系统维护中 · Down for maintenance</h1>
<p>TATO 正在升级数据库，预计一小时内恢复。</p>
<p>We are upgrading the database and will be back within the hour.</p>
${state === "verifying" ? form : ""}</main></body></html>`;
}
