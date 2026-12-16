/**
 * Read-only check of the running app, from inside its own container, while
 * it is in `verifying` (docs/postgres-切换当晚.md, step 8).
 *
 *   npx tsx scripts/cutover-smoke.ts
 *
 * Unlocks the maintenance gate with TATO_MAINTENANCE_KEY, signs a session
 * for the oldest user of the workspace with the most orders (the cookie
 * never leaves the container), and GETs every main admin page plus a few
 * searches and the public site. Only GET requests, but not free of
 * writes: opening /owners posts recurring owner charges that have come due
 * (as any visit would), and the session check may touch the user row.
 * Exits non-zero if any page is not 200 or renders an error page.
 */
import { createHmac } from "node:crypto";

import { ADMIN_COOKIE } from "../lib/session-cookie";
import { prisma } from "../lib/prisma";

const PAGES = [
  "/dashboard", "/calendar", "/orders", "/vehicles", "/owners", "/owner-statements", "/staff-schedule",
  "/activity", "/trash", "/photos", "/documents", "/messages", "/imports", "/updates", "/assistant",
  "/booking-requests", "/rental-site", "/payouts", "/contracts", "/vehicle-roi", "/inspections",
  "/account-settings", "/billing", "/share-links", "/help", "/orders?q=a", "/calendar?q=a", "/messages?q=a",
];

async function main() {
  if (process.env.TATO_MAINTENANCE !== "verifying") throw new Error("Run this only while TATO_MAINTENANCE=verifying.");
  const base = `http://127.0.0.1:${process.env.PORT || 3000}`;
  const [top] = await prisma.order.groupBy({
    by: ["workspaceId"],
    _count: true,
    orderBy: { _count: { workspaceId: "desc" } },
    take: 1,
  });
  const user = await prisma.user.findFirst({ where: { workspaceId: top.workspaceId }, orderBy: { createdAt: "asc" } });
  if (!user) throw new Error("No user in the busiest workspace");
  const order = await prisma.order.findFirst({
    where: { workspaceId: top.workspaceId, isArchived: false },
    orderBy: { pickupDatetime: "desc" },
  });
  const site = await prisma.rentalSite.findFirst({ select: { slug: true } });

  const unlock = await fetch(`${base}/maintenance-unlock`, {
    method: "POST",
    redirect: "manual",
    body: new URLSearchParams({ key: process.env.TATO_MAINTENANCE_KEY ?? "" }),
  });
  const gate = (unlock.headers.get("set-cookie") ?? "").split(";")[0];
  if (unlock.status !== 303 || !gate) throw new Error(`Unlock failed: ${unlock.status}`);
  const session = `${ADMIN_COOKIE}=${user.id}.${createHmac("sha256", process.env.SESSION_SECRET ?? "").update(user.id).digest("hex")}`;

  const pages = [...PAGES, ...(order ? [`/orders/${order.id}`] : []), ...(site ? [`/s/${site.slug}`] : [])];
  let failed = 0;
  for (const page of pages) {
    const started = Date.now();
    const response = await fetch(base + page, { redirect: "manual", headers: { cookie: `${gate}; ${session}` } });
    const body = response.status === 200 ? await response.text() : "";
    // A page may forward to another admin page (/rental-site does); a
    // forward to the login or the maintenance page means it did not load.
    const location = response.headers.get("location") ?? "";
    const forwarded = response.status >= 300 && response.status < 400 && !/login|maintenance/.test(location);
    const broken = !(response.status === 200 || forwarded) || /Application error|Internal Server Error/i.test(body);
    if (broken) failed += 1;
    const shown = page.replace(/[a-z0-9]{20,}/, ":id");
    console.log(`${broken ? "FAIL" : "ok  "} ${response.status} ${shown}${forwarded ? ` -> ${location}` : ""} ${Date.now() - started}ms`);
  }
  console.log(failed ? `[smoke] ${failed} of ${pages.length} pages failed` : `[smoke] all ${pages.length} pages ok`);
  if (failed) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(`[smoke] ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
