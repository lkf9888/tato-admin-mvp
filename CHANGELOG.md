# Changelog

## v1.106.1 - 2027-01-02

### Moving a trip to another car clears the old car's stall and key

Where the car is parked, how to get in and the lockbox code belong to one car, but they stayed on the trip when it moved to another. A scheduled message then gave the guest the old stall with nothing marked missing, and a pickup text that names no car was still "ready" for the phone assistant to send.
- When a trip's car changes, its pickup spot, return spot and handover note are emptied, and its pickup information goes back to a draft with a note saying why. The lockbox code stays for staff to check; nothing sends it until they mark the trip ready again.
- If the information had already gone out, the trip says to tell the guest yourself.
- A page left open from before the change cannot put the old spot back or approve the old code: saving says the car changed.
- The old spots are kept in the activity log. The code never is.
- Applies to the order page, offline orders and the CSV import. Turo mail does not change a known trip's car. A new pickup time on the same car changes nothing.

## v1.106.0 - 2026-12-31

### Memory and AI drafts, both still switched off

Kevin, 12-31: 「批准第 1 段」 (this deploy only). Replies keep coming from the message library, and nothing is drafted or sent, until a workspace is moved over and drafts are turned on; each is a separate step with its own approval.

**Memory** will replace the message library, the assistant's notes and each car's notes with one list. An entry says which cars, addresses, trip stages and dates it is true of, whether it is wording for guests or a rule for the AI, and where it came from; it keeps every version. Agents only suggest, unless the owner's words come with the request. An entry that tells a door code or a guest's phone number is refused.
- `scripts/memory-migrate.ts` moves one workspace: `plan`, `apply`, `compare`, `switch`, `rollback`. The switch compares both stores over every car, stage and recent address, and does nothing if they differ. Edits made on Memory are copied to the old tables, so going back loses none the old library can hold.
- Two migrations, new tables only. A workspace registered from now on starts on Memory.

**AI drafts**: once on, opening a conversation that waits for an answer shows a draft in the reply box, for staff to read, change and send in Turo. TATO sends nothing, and the database refuses any mode but off and draft. Money, changes to a trip, trouble with the car, complaints, access codes and anybody trying to steer the AI go to a person, with the reason shown. Codes and phone numbers are taken out before the model reads anything. A workflow writes drafts every 15 minutes for workspaces that have them on, so until then it does nothing.

**What changes with this version**
- A scheduled message whose trip has its own lockbox code that nobody has confirmed is shown as missing the code, instead of using the car's standing one.
- Door codes are left out of the record of sent messages and of the activity log's old wording.
- A template whose stored car or address list cannot be read applies to nothing, not to everything.
- Guest messages from co-hosted cars no longer start with a line of Turo's own header (sync).

Reviewed by Codex once: 25 of its 30 findings fixed, 5 answered. Tests write to the throwaway database in CI (`MEMORY_TEST_DB`).

## v1.105.4 - 2026-12-27

Coming in from chebot works again. After chebot sent people back, TATO redirected them to `https://0.0.0.0:8080/...` and Chrome refused the page: the exchange route built its redirects from `request.url`, which behind Railway's proxy is the container's own address. The three redirects now send a relative `Location`, which the browser resolves against the address it actually used; cookies are set as before. The middleware redirects already came out relative and are unchanged. Kevin: 「提交上线」.

## v1.105.3 - 2026-12-27

The chebot bar shows the platform's new module names: 修车助手 is now Fixdesk, 拍照屋 is 自动拍照屋, 车辆定位 is GPS 定位. Labels only; the links and module keys are unchanged. Kevin: 「提交上线」.

## v1.105.2 - 2026-12-25

Car Manager is now called chebot. Visible text only: the bind page's heading and messages (Chinese and English) and the top bar shown to people who came in from chebot. Routes, `CAR_MANAGER_*` settings, code names and tables keep the old name, and TATO's own sign-in is unchanged. Kevin: 「提交上线」.

## v1.105.1 - 2026-12-24

CI only; nothing changes on screen. v1.105.0 named the activity log, the trash and API tokens on the phone's top bar by adding them to the shell's nav items, and `check:help` reads every nav item in `app-shell.tsx` as a sidebar page that needs a help guide, so CI went red (the regression, type-check and build steps after it were skipped). The same titles are now written as pairs the check does not read. Kevin, 12-24: 「可以，提交推送」.

## v1.105.0 - 2026-12-24

### Phones, batch 4: settings, records and the shared pages

The last batch of the phone redesign's web pages. Kevin, 12-24: 「批准第 4 批」. Phone widths only; desktop layouts are unchanged, and no sign-in, access or billing logic changed.

**Settings and system pages** (operations):
- **Settings**: a grouped list with the current value on the right (account / money / data), sign out and the version at the foot. A row opens its own section alone (`?s=profile` and so on), or the page it stands for: billing, invoices, API tokens, activity, trash.
- **Activity log**: one sentence an entry (what, then who and when); entity types, internal ids and raw metadata stay on the desktop.
- Trash, activity and API tokens name themselves on the phone's top bar (they read "TATO", and /agent read 客人消息).
- 404 and no-access: 15px text and a full-width 44px button.
- Sign-in, sign-up and password reset: inputs and buttons share the 10px corner.

**Records** (operations, condition photos):
- Condition photos, photos and contract files share one segment row and one entry in More (车况与照片).
- Photos: the filters are two short rows and the photos sit two a row. Contract files: one file a row.
- Condition photos: the trips still waiting come first, and the ones whose window has closed fold into one row. A record's photos sit two a row on a phone, with the details folded.

**Money and the pages others open** (operations):
- **Invoices and receipts**: one document a row (who, number and date, amount and status); a tap opens its actions; ＋ makes an invoice or a receipt.
- **Owner share page**: the balance on top, three segments, one line an entry with the amount always on screen; the date range folds away, and an automatic entry no longer repeats itself in its note.
- **Staff page**: the header is one line; each job has two big buttons (photos, done), with edit and give-back behind ⋯; the pinned note and the calendar link move into the page.

**Imports** (sync): one batch a row instead of a five-column table.

## v1.104.0 - 2026-12-24

### Phones, batch 3: the rental site, contracts and payouts

Batch 3 of the phone redesign. Kevin, 12-24: 「批准第 3 批」. Phone widths only; desktop layouts are unchanged, and nothing about prices, deposits, refunds, Stripe or contract signing changed.

- **Direct booking home**: a red 「Stripe 收款未接通」 row on top when payouts are not connected (home page only), then a 车辆 · 押金 · 租车网站 segment row. One car per row (plate, model · daily rate, listed or not); the whole row opens the editor. The other tools fold into 设置 and 更多 groups; the ten tabs are hidden on a phone.
- **Deposits**: grouped into overdue, due this week, later and returned; each deposit is one row that opens to its details and actions. 20 per page with prev/next (`?page=`).
- **Dynamic pricing**: the two switches first; limits and rules folded by default.
- **Ad copy**: one collapsible row per platform.
- **Turo photo import**: the steps plus "do this step on a computer"; the bookmarklet is hidden.
- **Site settings**: the launch check comes first; the five form sections fold into rows (folded fields still submit), and 去处理 opens the matching one.
- **Contracts**: 已发 / 模板 segments; 发送合同 opens its own view with the existing numbered steps. The envelopes table stacks into cards.
- **Payouts**: just the status card and full-width buttons.
- **Change requests**: larger text and 44px buttons.

## v1.103.0 - 2026-12-24

### Phones, batch 2: the fleet and the money

Batch 2 of the phone redesign. Kevin, 12-24: 「批准第 2 批」. Phone widths only; desktop layouts are unchanged.

**Vehicles, owners, staff pay** (operations):
- **Vehicles**: the whole row opens the car (plate, then model · owner, its status on the right); adding a car is the top bar's ＋. The edit dialog's text is at least 13px on a phone, with 44px save and close pinned to its foot.
- **Owners**: one line each (name, cars, balance) in place of the stacked plate tags; a new owner is the ＋.
- **Owner page**: the balance on top, then 流水 (latest eight lines, with the full ledger a tap away), 月对账单 (statements and the share link) and 资料 (profile, commission, fee sharing, cars). 记一笔 / 记录付款 are fixed at the bottom and open the ledger's form straight away (`?add=expense|payment`).
- **Staff pay**: one row per person; on a person's page the three views are a full-width segment row, and 保存 no longer wraps.
- New owner: the top bar carries the title; buttons are 44px.
- Phone text floor: 9, 10 and 10.5px text now render at 12px (it was 11 and 11.5), as does the small-caps label.

**Investment and valuation** (valuation):
- Fleet ROI and monthly margin: one car per row instead of a table wider than the screen.
- Buy ranking: the filters fold away so the ranking is the first screen; one car per row.
- Rental estimate: once a car is picked the pickers fold into one line, so the result comes first.
- The four ROI pages switch with a segment row.

## v1.102.0 - 2026-12-24

### Phones, batch 1: today, calendar, orders and messages

Batch 1 of the phone redesign (the canvas approved 12-23). Kevin, 12-24: 「批准第 1 批」. Phone widths only, apart from the two order-page items marked below; desktop layouts are unchanged. The Android app is a web shell, so it gets this with no new APK.

**Today, calendar, orders** (operations):
- **Today** (`/dashboard`): the top bar says 今天. Four big numbers (pickups, returns, in use, conflicts), then 要处理: conflicts grouped by car, the assistant's alerts and the open Turo to-dos, five at most with 全部 for the rest. Then the day's handovers and this month's net. Onboarding lists only the steps still to do; the quick CSV import moves off the phone screen (CSV import stays in 更多).
- **Orders list**: two lines a row (renter · plate, then dates · days), the amount on the right, and a word only when it needs a look (conflict red, pickup/return today amber, cancelled grey). Filter chips are 36px.
- **Order panel**: no tabs on a phone. The order is one page, with 收款与费用明细, 车主分成 and 合同与照片 as rows at its foot and a back row inside each; the bottom bar is 发消息 (the Turo chat for a Turo trip, a text otherwise) and 更多.
- **Order page** (`/orders/[id]`): 发消息 / 打电话 fixed above the tab bar. On every width, status and source show in words instead of `booked` / `turo`, and 在 Turo 上查看 is an outlined button instead of a filled orange one.
- **Calendar**: bars are 36px with the guest's name, in three colours only (Turo navy, offline or direct green, conflict red); plate, weekday and 空闲 are at least 12px. Desktop keeps its colours.
- **New offline order**: car, pickup, return, renter and phone first; price, deposit, places and notes fold under one row and can be filled in later.
- Shared: the calendar's ＋ and the orders filter button are ink, not orange; admin small-caps labels are 12px on a phone; a string page title in the phone's top bar gets the bar's own type; the segment switch (日历 | 订单, 客人 | 动态 | 待办) is 36px to the eye and 44px to the thumb.

**Messages, updates, to-dos** (sync):
- Guest messages: the top bar says 消息, 模板 is a text button, 44px search, 36px filter chips with 44px tap areas; on a phone it opens on 待回复 when anyone is waiting.
- Turo updates: pill filters, day groups as list cards with 52px rows, 44px back and load-more.
- Turo to-dos: groups named above white cards (overdue in red), 查看订单 and 打开 Turo as two 44px buttons instead of small links.
- AI message templates: the duplicate tabs are hidden on a phone, the explanation shortened, and the buttons are 44px.

## v1.101.0 - 2026-12-24

### Sign in from Car Manager (single sign-on), next to the normal login

Kevin, 12-23: TATO needs two ways in — one from Car Manager (app.speedxauto.co), one straight from outside. Approved for release 12-24: 「批准上线」. The contract is the one agreed with Car Manager on 12-23.

- **Off until configured.** Everything is behind `CAR_MANAGER_AUTH=on` plus `CAR_MANAGER_APP_URL`, `CAR_MANAGER_SERVICE_KEY`, `CAR_MANAGER_TENANT_ID` and `CAR_MANAGER_WORKSPACE_ID` (optional `CAR_MANAGER_SERVICE_URL`). Missing any of them, `/auth/car-manager/*` returns 404 and TATO behaves exactly as before. `/login` is unchanged.
- **Flow.** `/auth/car-manager/start` sends the browser to Car Manager with a hashed one-time state; `/auth/car-manager/exchange` trades the code server-to-server (`/v1/service/exchange`) and checks tenant, account, session, module and expiry.
- **Binding once, by password.** The first time, the person types their own TATO password on `/auth/car-manager/bind`; the TATO user must be in the configured workspace. Accounts are never matched by email, so a Car Manager admin cannot invite someone's email and become them. Rate-limited like the login page; a wrong password and a wrong workspace give the same message.
- **Sessions follow Car Manager.** An SSO session lasts at most 12 hours and is rechecked with Car Manager (`/v1/service/membership`) at most once a minute; a removed member, a moved user or a logout revokes it. Password sessions are untouched.
- **Car Manager bar.** Signed in from Car Manager, the admin pages show Car Manager's dark top bar with links to the other modules.
- **Database.** Migration `20261224053914_car_manager_sso` only adds two tables, `CarManagerLink` and `CarManagerSession`.

## v1.100.0 - 2026-12-23

### A simpler phone layout: four tabs, a grouped More, one list style

Batch 0 of the phone redesign (the canvas Kevin approved on 12-23: 「按这个方向定」). Kevin, 12-23: 「批准第 0 批」. The Android app is a web shell, so it gets this with no new APK.

- **Bottom tabs** are 今天 · 日历 · 消息 · 更多. Orders now sit under 日历, and Turo updates and to-dos under 消息, with a segmented switch under the top bar on those pages; every page is still where it was. Badge counts add up per tab, and 更多 counts the pages without a tab.
- **更多** is grouped: 车队, 接单与钱, 资料, 设置. Pages not yet placed in a group (助理, 照片和视频, 购买额度, 收款账户) are listed under 其他页面, so nothing loses its way in on a phone.
- **One list row** (`components/list-row.tsx`): 52px rows, a 15px title, a 13px subtitle, an icon and a chevron. 更多 uses it first; later batches move pages onto it.
- **Colours and buttons, admin only**: text and primary buttons in ink, the purple accent replaced by the brand orange, bright orange only on the selected tab and badges; cards 12px and buttons 10px. The public rental site keeps its own colours.

## v1.99.0 - 2026-12-18

### TATO runs on Postgres

Version B of the Postgres move (docs/postgres-迁移方案.md; the night's steps in docs/postgres-切换当晚.md). Kevin, 12-15: approved the plan; the push to main is the cutover itself, on the night of 12-18.

- **Database**: Prisma's provider is `postgresql`. The schema is created by migrations (`prisma/migrations/0_init`, `1_order_turo_external_unique`, `2_data_migration`) run by `prisma migrate deploy` at every boot; `db push` and `scripts/schema-predeploy.sh` are gone, and the SQLite migrations are kept in `prisma/migrations-sqlite-archive`.
- **Turo reservations are unique per workspace** in the database: a partial unique index on `Order(workspaceId, externalOrderId) WHERE source = 'turo' AND externalOrderId IS NOT NULL`. Prisma cannot express it, so CI reads it back from Postgres and fails if it is missing or different.
- **Boot guard** (`scripts/check-data-migration.ts`): the app refuses to start on a database the copier has not verified and marked, so an empty or half-copied database never goes live (`TATO_FRESH_DATABASE=1` for a brand-new install).
- **Copier** (`scripts/migrate-db.ts`): copies SQLite to Postgres, or back for a rollback, in one transaction, keeping JSON `null` apart from SQL `NULL`, deferring self-references and keeping `updatedAt`; `verify` compares every row's hash and every workspace's money totals, and `--mark` records the result.
- **Backups**: `backup/` is a cron service that `pg_dump`s the database every night to Cloudflare R2 and checks the upload.
- **Cutover tools**: `scripts/cutover-smoke.ts` checks the admin pages from inside the container before the site opens; `scripts/db-watermark.ts` proves writes have stopped.
- CI runs a Postgres 18 service, the version Railway runs, and checks that the migrations apply on top of the deployed ones and match the schema.

## v1.98.6 - 2026-12-16

### Plate search in Turo updates finds lowercase plates on Postgres too

- The plate part of the Turo updates search used `contains` with the query uppercased. That only worked because SQLite's LIKE ignores case; plates are saved as typed (trimmed, look-alike letters folded, not uppercased), so on Postgres a plate stored in lowercase would not be found. It now uses `textContains`, like the rest of that search. Nothing changes on SQLite.

## v1.98.5 - 2026-12-15

### A maintenance switch and a checked database snapshot, for the move to Postgres

Version A of the Postgres move (docs/postgres-迁移方案.md). Kevin, 12-15: 「提交推送」. Nothing changes until `TATO_MAINTENANCE` is set.

- **Maintenance switch** (`lib/maintenance.ts`, `middleware.ts`). `TATO_MAINTENANCE=migrating`: every request except `/api/health` gets a 503, pages a bilingual "back soon" page, the API a JSON error with `Retry-After`, so Stripe webhooks and the apps retry. `verifying`: the same, except a browser unlocked at `/maintenance-unlock` with `TATO_MAINTENANCE_KEY`, for checking the new database before it opens. While it is on, the health check does not start the Gmail watcher, and in `migrating` the entrypoint skips the bootstrap scripts, so nothing writes.
- **Snapshot** (`scripts/sqlite-snapshot.ts`): `VACUUM INTO` (not `cp`, which can miss writes still in the WAL file) to a temporary name, then `integrity_check`, `foreign_key_check` and the Turo reservation duplicate check the Postgres unique index needs, counted as the boot's workspace backfill will leave them; renamed into place only if all pass, with every table's row count.
- **Marketing report on Postgres**: a JSON `\u0000` escape anywhere in a trip row would fail the whole query; real escapes are dropped first and any row still unreadable counts as having no financials. Checked on Postgres 17.
- **Plan**: Turo reservation uniqueness (4b), the copy moved into version B after its migrations create the tables, and orphaned rows found by the snapshot check to be resolved in the rehearsal.

## v1.98.4 - 2026-12-15

### Turo imports, mail sync and inbox search are ready for Postgres; nothing changes on SQLite

Part of the Postgres move (docs/postgres-迁移方案.md); Kevin: 「按顺序提交推送」.

- **Search.** The Turo updates search (subject, guest name, body) and the guest-name lookup that matches a message to an order use `textContains`, so they stay case-insensitive on Postgres.
- **One order per Turo reservation.** On cutover night a partial unique index on the reservation goes live. Ahead of it, the three paths that create Turo orders handle losing a race to it: the CSV import updates the order another writer just created (keeping its notes, and its phone, places and price where the row has none, and rechecking conflicts on the car it may leave) instead of failing the row; the mail sync and the Turo reader leave it to the next sync. SQLite has no such index, so this code is not reached there.
- **Reader messages.** Two overlapping scrapes no longer fail with a 500 on the conversation's unique key; the later one updates the text if it changed. This applies on SQLite too.
- **Gmail.** Only a duplicate is counted as a duplicate. Any other database error is logged, counted as `storeFailed` in the sync summary and left for a later run, instead of being swallowed as "duplicate"; a history run counts it as still to import.

## v1.98.3 - 2026-12-15

### Deposit search and contract template saves are ready for Postgres

The deposits page's search box uses `textContains` (`lib/db-text.ts`), so it keeps ignoring case after the move; on SQLite nothing changes.

Saving a contract template now takes the template's row lock first. Under Postgres's default READ COMMITTED, two windows saving one template at once would each delete the recipients they could see and both insert theirs, leaving two sets; SQLite only ever had one writer. A save that rewrote the PDF (a Word template regenerated, a document appended) also checks the template still holds the document it started from, and answers 409 if a page was deleted or moved meanwhile rather than undoing that edit. Page delete and move get the same 60-second transaction limit as the save, because waiting for its lock counts against the limit.

## v1.98.2 - 2026-12-15

### Searches and the marketing report are ready for Postgres; nothing changes on SQLite

First preparation step for the move to Postgres (docs/postgres-迁移方案.md). Kevin, 12-15: 「都按建议」.

- **Search boxes** on owners, attachments, the agent vehicles and orders API, calendar search and the activity log go through `textContains` (`lib/db-text.ts`). On SQLite it is the same `contains` as before, which already ignores case for ASCII; on Postgres it adds `mode: "insensitive"` and escapes backslashes, so search keeps ignoring case after the move. Matches on markers the code itself wrote stay exact.
- **Marketing report** (`lib/agent-marketing.ts`, `lib/agent-marketing-gate.ts`): the two raw SQL statements are written once per database and picked at run time. The SQLite statements are unchanged. The Postgres ones read the trip row as `json` (a stray `\u0000` in a CSV cell would break `jsonb`) and write rate-limit times as UTC text, so the session time zone cannot shift them.

## v1.98.1 - 2026-12-14

### The purchase ranking earns what the rent estimate says, in any of the twelve cities

Kevin, 12-14, on whether the ranking should follow v1.98.0's Turo/TATO rule: 「换」.

- **Same revenue as /vehicle-roi/estimate.** `analyseVehicle()` (`lib/rental-estimate/roi.ts`) now takes its annual revenue from `estimateForMarket()`: in Vancouver a model with 10+ vehicle-months of our own history keeps it; everything else, and every other city, is Turo's earnings per booked day × the days Turo measured that body type booked in the city × 12 × 1.17. No second copy of the rule.
- **City picker** on /vehicle-roi/ranking, Vancouver by default. Rows priced from Turo carry a "Turo" tag, and each row's detail says which figure it used.
- **Distance on Turo rows** uses Turo's measured booked days, not the days divided out of revenue.
- **Only catalogued models are ranked**: price, depreciation and running costs come from our catalogue, so Turo-only models (shown on the estimate page with income only) have nothing to divide by and are left out; the page says so. A catalogued model Turo has no figure for drops out of other cities' lists.
- Help guide and screenshot updated for the city step. The rental site's prices are unchanged (`estimateVehicle`, `model.json`, `daily-rate` untouched).

## v1.98.0 - 2026-12-14

### The rent estimate covers twelve Canadian cities, from Turo's own figures where we have no history

Kevin, 12-14: update the estimate from Turo's Carculator (<https://turo.com/ca/en/car-rental/canada/carculator>); our own history wins where we have it, Turo's figures for unverified models and other cities; add a city picker; add Turo-only models; raise Turo figures ×1.17 and say so on the page. 「改完后提交推送」.

- **City picker** on /vehicle-roi/estimate: Vancouver (default), Calgary, Edmonton, Toronto, Mississauga, Markham, Ottawa, Montréal, Laval, Quebec City, Halifax, St. John's.
- **Which source.** In Vancouver, a model we have run for at least 10 vehicle-months keeps our own model. Everything else, and every other city, uses Turo: the model's host earnings per booked day in that city (median of its rows within two model years) × the days a car of its body type is actually booked there per month × 12 — not the 21 days Turo's own slider starts at. With no row for the model, Turo's average for the body type and year. Where Turo has nothing, Vancouver falls back on our own model and other cities say there is no data.
- **×1.17 TATO uplift** on every Turo-sourced figure (`TATO_UPLIFT` in `lib/rental-estimate/market.ts`): on the models we have run for 10+ vehicle-months, our earnings sit a median 17% above Turo's city average for the same car. The page and PDF say so; our own history is not multiplied. A 2022 Corolla in Vancouver now reads $5,905 a year (was $9,759 from our generic curve).
- **Turo's "earnings" are host earnings**, the same quantity our model is fitted on (Turo's trip-earnings "Total earnings"). Months follow our Vancouver seasonal curve; other cities are told their season may differ.
- **About 240 models Turo lists that our catalogue lacks** are pickable, shown with income only and no car value.
- **Data:** Turo's public data file is kept as fetched in `lib/rental-estimate/turo/carculator-ca-2026-12-14.json`; `scripts/build-turo-market.ts` builds `turo-market.json` and the comparison `docs/rental-estimate-turo-2026-12-14.csv` / `.md` (3,322 Vancouver model-years: 416 on our history, 2,906 on Turo).
- **The rental site's prices do not move**: `estimateVehicle`, `model.json` and `daily-rate` are unchanged. The purchase ranking still uses our model alone.

## v1.97.3 - 2026-12-12

### What a cancelled booking kept, and what an order still owes, leave the deposit out

Follows v1.97.2, where a new direct booking's `totalPrice` became rent only. Kevin, 12-12: 「按这个顺序提交推送」.

- **Kept after a cancel** (order timeline, and the monthly margin that uses it) is worked in rent terms. The part of a refund that returned the deposit (`cancelRefund.depositPart`) is not rent given back, and a deposit not yet returned is not kept: rent 400, deposit 300, refund 600 keeps 100; refund 100 keeps 400. Older orders are unchanged.
- **Only an instalment plan's payment rows are everything paid.** On any other booking the rows are extra charges (a date change), already in `totalPrice`; they were taken as the whole amount, so the original checkout dropped out of what was kept.
- **Still owed** on the order panel adds back the deposit kept out of `totalPrice` (`depositOutsideTotal`, sent with the order), since paid instalments include it: rent 2,000, deposit 500, first payment 1,500 owes 1,000, not 500.

## v1.97.2 - 2026-12-12

### A direct booking's refundable deposit no longer counts as revenue

The site's checkout charges rent and the refundable deposit together, and the whole charge was saved as the order's `totalPrice`. That is the number the dashboard, vehicle earnings and the owner ledger read, so every direct booking with a deposit overstated revenue by the deposit, and the rental agreement printed the deposit inside the rental price. From now on `totalPrice` is rent only: the deposit line comes off a single charge, and off an instalment plan's contract total. The order is flagged `totalExcludesDeposit`, and the deposit the card took is frozen as `chargedDeposit`, because the deposit column can be edited later and the charge cannot.

What the renter paid still includes the deposit. The renter's page, the cancellation quote and the refund cap read `bookingChargeTotal` (`lib/direct-booking-deposit.ts`), so a free cancellation still refunds rent and deposit, and a late one keeps rent but never the deposit. The confirmation email and the operator's new-booking email say what left the card, which on an instalment plan is only the first period. A cancellation refund now records how much of it was the deposit (`cancelRefund.depositPart`, which goes back first).

Orders made before this version keep their whole charge in `totalPrice` and are read exactly as before, so nothing counts the deposit twice. Production had no direct booking with a deposit when this shipped (checked read-only on 2026-12-12: one direct booking, cancelled, no deposit), so nothing needs backfilling.

## v1.97.1 - 2026-12-10

### The rent estimate takes off a monthly parking fee charged to the owner

Kevin, 12-10: 「车辆投资回报-租金预估, 除了管理分成这一个费用之外，再增加一个向车主收取的停车费/月设置」.

- Under the management-share slider on Vehicle returns → Rent estimate there is now a monthly parking fee, default 0. What the owner keeps (the yearly figure, the dark part of each month's bar, the tooltip, the monthly average and the PDF report) is the gross less the share, less the fee for every month.
- One calculation, `lib/rental-estimate/owner-net.ts`, read by both the page and the PDF, so they cannot disagree. Like the share, the fee is a setting on the page, not stored.
- A slow month where the fee outweighs the owner's share shows the honest negative figure; the bar just loses its dark part.
- Whole dollars, up to $5,000: the page and the PDF print whole dollars, so a $25.50 fee shown as "$26/mo" would not add up, and the cap keeps a stray keystroke from pushing the PDF's figure off the page.
- The PDF's terms line reads "management share 30% · parking $150/mo", wrapping to two lines when it does not fit the box.
- The assumptions now say what "you keep" does and does not take off; they used to say parking was not deducted.
- The rental site's prices are untouched (they come from daily-rate and rate-seasonality). At a fee of 0 every figure is what it was.

## v1.97.0 - 2026-12-08

### What each car leaves you each month, and reminders for the bills you pay for it

Ported from HostHub be392727; Kevin, 12-08: page under Vehicle returns, bills spread by month, then 「批准，按顺序提交推送」.

- **Monthly margin** (`/vehicle-roi/margin`, a fourth tab under Vehicle returns, 6 or 12 months). Per car and month: trip revenue as the statements show it (`correctedNetEarning`), less the owner's share, less your own bills for the car. The owner's share is read from the owner ledger; a trip not yet synced to its owner is previewed with `planOrderOwnerShare` and the page says how many were estimated. A cancelled direct or offline booking counts only what it kept, with a settlement behind it (the order timeline's rule); a cancelled Turo trip counts nothing. Bills not tied to a car are a "whole fleet" row. One place does the arithmetic: `lib/vehicle-margin.ts`, with tests.
- **Bills** (new `VehiclePayable` and `VehiclePayablePayment` tables, additive). Loan or lease payments, insurance, parking: monthly, quarterly, yearly or once. A yearly bill counts a twelfth a month from the month it is due, a quarterly one a third, a one-off in its month; a payment recorded with its own amount replaces the planned one. Add, mark paid, stop, delete, for members who see the whole fleet; members limited to some cars see only their cars' margin. A bill entered with a first due date in the past counts in past months, but only occurrences from 30 days before it was entered are shown as owed.
- **Reminders.** A daily GitHub Actions run (`vehicle-payable-reminders.yml`) calls `/api/vehicles/payables/reminders`, which sends each occurrence due within its lead time once, through the alerts notification category (browser push and the PushPlus WeChat group). The message names no bill, amount or car, since that category reaches members who cannot open the margin page. An occurrence is marked reminded only once a browser accepted it or the WeChat message is in its queue; otherwise the next run tries again.
- **Order timeline.** Instalments already paid on a cancelled order no longer count as a settlement on their own (a refund may be pending); they stay the base the kept amount is worked from.
- `occurrenceOn` moved to `lib/recurring-dates.ts` so a browser component can use it; owner recurring charges are unchanged.

## v1.96.2 - 2026-12-08

### Turo requests are pinned at the top of the inbox, AI drafts learn from the host's own past answers, and Turo mail fills the order timeline

Ported from HostHub (T8 ④⑤); Kevin, 12-08: 「第二批开工」, then 「批准，按顺序提交推送」.

- **Pinned requests.** A Turo booking request ("X wants to book your …") or trip-change request sits above the inbox until Turo answers it, with a countdown to the deadline Turo states in the mail ("You have until … to respond", read per request, never assumed; three days when a mail gives none), the trip dates (old ones struck through on a change), the earnings and the guest's note, a link to approve or decline on Turo, and a Handled button. It comes down when Turo's follow-up mail arrives (booked, declined, expired, withdrawn, trip changed or cancelled) or when the operator presses Handled, and says so: replying to the guest does not clear it, because TATO cannot see what is done on Turo. Copies of one request (two inboxes) are one card and are handled together. Requests count in the inbox badge, deduplicated against the guest's thread. The list refreshes on return to the tab and every minute; a failed refresh keeps what is shown. Nothing writes to Turo.
- **Drafts learn manner from past answers.** A fresh draft now looks up up to three of the host's past answers on the same topic (20 topics, English and Chinese), this car first, and shows them as examples of manner only: the prompt says facts come only from the trip data, and numbers, codes, addresses, emails and links in examples are hidden. Any answer about getting into the car (codes, keys, locks, doors) is never used, since a password can be a plain word. Rewrites and translations do not use examples. Host replies exist only where the Turo reader recorded conversations; `scripts/draft-eval.ts` (read-only) reports how many there are and how retrieval compares, and `--draft` has Kimi write each reply with and without examples.
- **Order timeline from Turo.** The first "is booked" mail sets `bookedAt` and `confirmedAt`; a cancellation mail sets `cancelledAt`, and backfills or corrects an earlier stamp. A page read never supplies a time. The CSV records a known trip turning cancelled (expected earning, no invented time) and no longer lets an older export clear that record.
- **Fixed:** a guest withdrawing a *change request* no longer marks the whole trip cancelled.

## v1.96.1 - 2026-12-08

### A direct booking's timeline shows when it was confirmed, when it was cancelled and what was refunded

The order timeline (v1.96.0) now has dates for direct bookings too. A paid booking is created with `confirmedAt` set to the moment of payment: a direct booking has no separate approval step. Cancelling one, whether the operator does it or approves the renter's request, stamps `cancelledAt` and `earningBeforeCancel` through `cancellationFields`. When a Stripe refund went back, the order's metadata keeps `cancelRefund` (amount, refund id, time), so the timeline can subtract it from what was kept. `totalPrice` stays what was charged, because revenue and owner shares read it. Change requests (`booking-requests`) only reschedule or cancel an existing order, so they write no confirmation.

## v1.96.0 - 2026-12-08

### The order panel is split into tabs, and an order shows when it was booked, confirmed and cancelled

Ported from HostHub (b38a35a7, 0bc385fe, d41c1d89, a2832558); Kevin, 12-08: 「第二批开工」, then 「批准，按顺序提交推送」.

- **Tabs.** Below the summary the order panel is now Order, Payment, Owner share and Files, with Duplicate and Delete under a More menu at the bottom. Layout only: every field still saves on its own as before. Payment shows the statement without the commission line or share ticks and badges an outstanding instalment balance; Owner share keeps the full statement. A tab stays mounted once opened, so a half-typed handover note survives a look at another tab.
- **Turo stay card.** A Turo trip's times and renter come from Turo, so they show as a read-only card marked as coming from Turo; Edit anyway opens the same editors (Kevin chose to keep the button).
- **Timeline.** `Order` gains `bookedAt`, `confirmedAt`, `cancelledAt` and `earningBeforeCancel` (nullable; no predeploy step). Every path that cancels or deletes an order here stamps the cancel time and the expected earning once (`cancellationFields` in `lib/order-timeline.ts`); restoring clears them. The Turo email/CSV import and the direct-booking cancel fill them in their own commits. Old orders are not backfilled: when a field is empty the panel reads the order's Turo booking or cancellation email, or the cancel in the activity log, and shows nothing rather than a guessed date (a Turo trip's creation time is never shown as its booking time).
- **What a cancelled trip kept.** Shown only with a settlement behind it: a refund recorded on cancelling, instalments actually paid, or an amount that changed after the cancel. A cancelled Turo trip shows "not settled yet": its CSV "Total earnings" is still the planned payout (trip price × the owner plan), not the cancellation fee.

## v1.95.5 - 2026-12-08

### Photo grids load thumbnails and page past 240 files; calendar search remembers; offline orders stop doubling; a public account-deletion page

Five small changes ported from HostHub (Kevin, 12-08: 「先派第一批」, then 「按建议提交推送」).

- **Thumbnails.** The photos grid showed every original and mounted a `<video controls>` per clip, which on a phone pulled megabytes per screen. Photos now load a 384 px WebP made once with sharp (`?size=thumb` on the two attachment file routes, cached under the upload volume's `.thumbs/`); anything sharp cannot read (HEIC, PDF) still gets the original, and a thumbnail that fails falls back to it in the browser. Video cells are a dark tile with a play badge and download nothing until opened. Video poster frames, which HostHub takes from Cloudflare, are not done: they would need ffmpeg in the container (about 300 MB), and Kevin chose to leave them. `sharp` (already an optional dependency of next, same version) is now a direct dependency.
- **Paging.** The photos and documents pages stopped at 240 files. They now load 48 at a time, newest first, by a cursor of upload time and id (a file uploaded mid-scroll neither repeats nor hides a row), with the next page fetched as the end nears the screen or by a button. `/api/attachments/photo` and `/api/attachments/document` sit under their own page's section, check it again in the handler (an encoded path segment would otherwise miss the prefix), and filter car-limited members to their cars.
- **Documents ZIP and files for members without the orders page.** The documents ZIP list sat under the photos section, and every file link under `/api/orders` or `/api/vehicles`, so a member given only the documents page could not zip or open a single file. The documents list is now `/api/exports/attachments/document` under the documents section; the file routes also open for members with the photos or documents page, each only for its own kind of file and still only on their cars.
- **Calendar search remembers.** Focusing the search box lists the last five searches, kept in this browser per workspace and member (they can be guest names or phone numbers), each a click to search again or × to forget; a search is kept on Enter or on leaving the box. On a phone the list sits inside the search sheet instead of floating below the screen.
- **Offline orders stop doubling on a double click.** The form's disabled state lands a render late, so a second click in the same frame created a second trip. Both create paths now hold a click lock, and the server returns the trip it just made when the same workspace sends the same trip, every field equal, within 30 seconds; creates for one workspace run one at a time so two requests sent together cannot both pass. A trip typed with any difference is saved as usual, since overlapping trips are allowed. A repeat still re-runs the idempotent conflict, ledger and staff-task syncs, so it finishes a first attempt that failed partway. `ActionSubmitButton` also holds a click for a second.
- **Account deletion without the app.** Google Play and the App Store require it. `/legal/delete-account` (public, platform host only) takes an email and, if it has an account, mails a one-hour link signed for that account and address; the link's page deletes nothing, only its button files the request. Filing emails the operator (`FEEDBACK_RECIPIENT_EMAIL`, else `LEGAL_CONTACT_EMAIL`) with what to delete, logs it in the workspace, and sends the person a receipt; the operator deletes within 30 days as the privacy policy says. There is no automatic workspace wipe (Kevin chose to keep it manual). The page answers the same whether or not an address has an account, and the link always points at the app's own URL, never the request's Host header.

## v1.95.4 - 2026-12-08

### Contract pages render on older Safari

pdf.js's default build calls `Promise.withResolvers` (Safari 17.4+) without a polyfill, so on an iPhone that has not updated, the signing page, the sender's fill-in view and the template editor showed fields with no contract under them. All three places that load pdf.js in the browser (the page canvas, field detection, DocuSign import) now go through `lib/pdfjs-client.ts`, which loads the legacy build and its worker, ported from HostHub 4f71c57a. Checked by removing `Promise.withResolvers` in the browser before opening a template: the legacy build supplies it again and every page renders. A failed PDF load is no longer cached and frees the worker it started, so remounting the page tries again without piling up workers. The floor is now Safari 16.4 (iOS 16.4, March 2023): the legacy build itself still uses class `static {}` blocks, which older Safari cannot parse, the same as on HostHub; going lower would mean transpiling pdf.js and its worker. A test fails if browser code imports pdf.js's default build again. HostHub's retry without range requests was not ported: TATO serves contract PDFs from its own origin, so there is no CORS preflight to fail.

## v1.95.3 - 2026-12-03

### The marketing API stops giving a car's daily rate or owner take outright

Taking `earnings_plan` out (v1.95.2) was not enough: other figures could still be put together to rebuild what it said (Kevin, 12-03).

- **Earnings plan.** A car's `avg_daily_rate` × `rental_days` is its rent, and rent beside `gross_earnings` gives the plan. `avg_daily_rate` is gone from `/vehicles` rows and from `/monthly` (a period narrowed to one trip makes the fleet one trip). It now exists only by model, as `daily_rates_by_model` on `/vehicles`: it counts cars rented in the period, pools a model with fewer than 3 of them into `other`, and withholds `other` when it is under 3, the same rule as `/owner-earnings`.
- **Commission.** `/vehicles/{id}` gave each month's gross beside the owner's net and charges, which gives the commission rate. Its `owner_net`, `owner_net_estimated` and `owner_unestimated_trips` are gone, monthly and yearly; `owner_costs` stays. What owners take is on `/owner-earnings`, by model, as quartiles.
- **Not closed yet.** Exact group figures can still be combined: two queries that differ by one car (`fleet=managed` vs `all`, or a shifted `to`) subtract down to that car, a 3-car group's total rent beside each car's gross can pin each plan, and `/summary` and `/monthly` have no car-count floor, so a period holding one trip shows that trip's gross and owner net. These are reported for a decision, not fixed here.
- **Tests.** A one-car, one-trip fixture checks that no per-car response holds that car's daily rate, rent or owner take under any key, that a narrowed `/monthly` has no daily rate, and that the lone car is pooled and withheld by model. No route file may type a rate, owner-take or plan field itself.

## v1.95.2 - 2026-12-03

### The marketing API no longer returns the earnings plan

`earnings_plan` (`plan_percent`) is gone from `/vehicles` and `/vehicles/{id}`, and `plan_history` from `/vehicles/{id}`: an earnings plan lets anyone work back the commission, and that stays private (Kevin, 12-03). The index no longer documents it, and the privacy test now fails if any of the three keys comes back. Owner figures are unchanged: the plan was never part of their estimate. The index's `avg_daily_rate` note now says discounts are subtracted by amount, which is what the code already did.

## v1.95.1 - 2026-12-03

### The marketing API no longer guesses an owner's share when there is nothing to guess from

A managed car with no commission rate and no owner commission rule used to have its unwritten trips estimated at 0% commission, crediting the owner the whole trip. Now those trips are not estimated (Kevin, 12-03): they count in neither `owner_earnings_total` nor `owner_earnings_estimated`, and the cars are counted instead — `owner_earnings_unestimated_vehicles` on `/summary`, `owner_unestimated_vehicles` per month and year on `/monthly`, `owner_unestimated_trips` on `/vehicles/{id}`. `/owner-earnings` leaves such cars out of every group and reports `excluded_unestimated_vehicles`. Trips already in the owner ledger are unaffected.

## v1.95.0 - 2026-12-03

### A marketing assistant can read fleet aggregates, and nothing that identifies anyone

Phase one of the 2026-12-03 read-only data plan, for the Xiaohongshu marketing assistant: six GET endpoints under `/api/agent/marketing`, behind a new token scope `marketing:read`.

- **Endpoints:** `/summary` (cars, rental days, trips, cancellations, gross and owner earnings), `/vehicles` (per car, `sort=earnings|utilization|trips`, `limit` ≤ 200, `cursor`), `/vehicles/{id}` (monthly and yearly, with owner costs), `/monthly` (the fleet by month and year), `/owner-earnings` (owners' monthly net by model: p25, median, p75), `/ratings` (placeholder). Common `from`/`to` by trip start date and `fleet=managed|all`, managed by default. `GET /api/agent/marketing` describes them all, since this token cannot reach the main catalogue.
- **The scope opens these paths and nothing else.** No valid token is 401; a valid token without `marketing:read` is 403; any method but GET is 403; 60 calls a minute per token, then 429 with `Retry-After`. Not `read`, which reaches orders and so guests' names and phones. Issued from its own button on the API page ("签发营销只读令牌"), never combined with another scope.
- **Privacy at the query.** Every query names its columns, and none is a guest's details, a plate, a VIN, a location or anything about the owner but an id. Turo's raw CSV row, which holds the guest's name, is never read: SQLite extracts only its `financials` and `Trip days`. Cars come back as internal id, make, model and year. Owner income by model pools models under three cars into "other", withheld when that is itself under three; no commission rate is returned. A test checks both that no response key names such a field and that the loader selects none.
- **Definitions:** gross is Turo's Total earnings via `getOrderNetEarning`; add-ons come from `getOrderFeeLines`; deleted trips (archived and cancelled) are excluded, cancelled ones counted; listed from the first trip, until today or an archived car's last return; utilisation is rental days over listed days, capped at 1. Owner net is read from the owner ledger where it has been written, and otherwise estimated from the commission terms and the cleaning fee, reported separately as `*_estimated`. Owner costs the operator does not see (insurance, depreciation, maintenance, repairs) are estimates from the valuation model's `costs.ts`, marked `estimated: true`; the rest are null until recorded. The earnings plan is inferred per trip from its own figures by the ledger's existing `inferTripPlanPercent` (Turo exports no plan column) and returned as `{ plan_percent, estimated: true }`; `plan_history` lists each inferred change, a single misread trip between two runs of the same plan folded in. No commission rate is returned.

## v1.94.1 - 2026-11-27

### Agents can read contracts and, with their own permission, send one

The agent API half of v1.94.0's contracts batch: routes over `lib/contract-agent.ts`.

- **Read** (any token): `GET /api/agent/contract-templates` (roles, send-time choices, the sender's fields), `GET /api/agent/contracts` (`?status=&orderId=&limit=`, newest first, up to 100) and `GET /api/agent/contracts/{id}`, with each signer's progress. Signing links never come out; `signedPdfUrl` is the admin download, which opens only in a signed-in browser.
- **Send** (new scope `contracts:send`): `POST /api/agent/contracts/preview` runs every check the send makes and writes nothing; `POST /api/agent/contracts` sends by the contracts page's own code and is recorded in the activity log under the token's name.
- **Why its own scope:** a sent contract emails its first signer at once and cannot be recalled, only voided. So, like editing the AI message library, it is a separate tick when issuing a token ("允许发送电子合同") and never part of a preset. The API catalogue lists the send endpoints only to tokens that hold it.
- The send body is shape-checked with the send code's own limits (a sender field up to 5,000 characters, at most 10 copy addresses), so the API never refuses a send the page would make. More than 10 copy addresses is refused rather than silently cut.
- The help guide's API token section explains both ticks.

## v1.94.0 - 2026-11-27

### Contracts: pages can be moved and deleted, fields lassoed and detected, one template sent in versions, DocuSign templates imported

Third and last batch bringing HostHub's e-signature updates into TATO.

**Template editor:**
- Each page has a header: drag it onto another page, or step it with ↑ ↓, or delete the page (when there is more than one). Every field travels with its page, fields on a deleted page go with it, and the send-time choices that name pages follow too (HostHub's left those pointing at the old numbers). The PDF is rewritten to a new file and switched in one transaction; contracts already sent keep the file they were frozen on. Refused while a contract sent before v1.92.0 is still out for signature, since those read the template live.
- A palette type is armed by a click, and the next click on the page places the field there.
- Fields can be lassoed on bare page, added with Shift/⌘-click, moved as a block, copied and pasted (⌘C/⌘V, onto another page keeping their layout) and deleted together; there are buttons for each as well.
- "自动识别字段" reads the PDF's text and places a field after each short label ending in ":" with clear space behind it (`lib/contract-field-detect.ts`).

**One template, several versions:** a template can have send-time choices (`lib/contract-choices.ts`): each option brings its own pages, ticks the boxes it names, and carries fields that go out only with it. They are edited in a new section of the editor; the send form shows one selector per choice, how many pages will go out, and the sender's blanks for exactly those pages. The envelope gets its own PDF of the kept pages.

**DocuSign import** (on the new-template page): one or more DocuSign template exports (.json) are read in the browser, their documents merged, their tabs mapped to TATO fields (signature, initials, date signed, name, text, date, checkbox, radio), the role with a fixed email becoming the sender's fields, and DocuSign's envelope-ID stamp blanked. Uploaded through the normal template upload; the half-made template is removed if saving its fields fails.

**Agent API:** `lib/contract-agent.ts` lists templates (roles, choices, sender fields) and contracts and previews or sends one through the page's own send code. The routes and the `contracts:send` token scope are added by the agent API in a separate release.

Tests ported from HostHub: page edits, field selection, envelope snapshots and roles, DocuSign import, plus choice pages following a page change. No schema change.

## v1.93.0 - 2026-11-27

### Contracts: a signing page that works on a phone, blanks filled on the contract, decline and reminders

Second of three batches bringing HostHub's e-signature updates into TATO.

**Signing page** (`/sign/[token]`, rebuilt from HostHub's):
- Signatures and initials are drawn in a full-width sheet -- a box on the page is a few millimetres tall on a phone -- and on a phone text boxes open there too. "Next" walks through what is still required, one sheet after another; the bar counts what is left.
- A drawn signature (or initials) can be put into every other empty box of its kind in one tap.
- New field types: initials, date signed and full name (filled in by the server when the signer submits, so the date cannot be backdated from the browser), and single-choice options (one per group).
- What the sender filled in, and what earlier signers gave, is shown where it will print, not editable -- a renter sees the terms they sign.
- A signer can decline, with an optional reason: the contract is voided and the workspace's admins are emailed.
- The last signer's submit gives up after two minutes with a message that the signature may already be saved, and says so when the document is still being prepared.
- The signed PDF ends with a Certificate of Completion: each signer's email, role, when they opened and signed, their IP, and a SHA-256 of the signed pages.
- The shared signature pad (also on the booking page) no longer saves a tap as a signature, encodes once per stroke instead of on every move, and keeps the drawing's proportions.

**Sending** (contracts page):
- Fields can belong to the sender ("发件人 · 发送时填写"). Their blanks are filled on the contract itself in the send form, with the other parties' boxes shown where they sign, and can be copied from an earlier contract of the same template.
- Every problem with the form is reported at once, with the empty blanks outlined; the title defaults to template + renter.
- Copies (CC), a deadline and a reminder interval can be set. The contract list shows statuses in words, a "复制签署链接" button for whoever it is waiting on (for WeChat/WhatsApp), and "现在签" when it is waiting on you.
- A new template starts with two roles, 车主 (your email) and 租客.
- The field editor offers the new types, a sender role for text/date/checkbox/choice fields, choice groups, and required checkboxes.
- The contracts pages read in English, 简体 and 繁體 (`lib/i18n/messages/contracts.ts`).

**Reminders and expiry** run with the direct-booking scan every 15 minutes (`runContractReminderScan`): a contract past its deadline becomes 已过期 (the status existed but nothing set it), and whoever a contract waits on is reminded every N days. Each reminder is claimed before it is sent, so overlapping runs cannot double it.

**Emails** are rebuilt on HostHub's table layout (Gmail, Outlook and dark mode), still English first and Chinese below since TATO keeps no language for a renter, under the operator's brand: invitation, reminder, completion, and the new decline notice.

No schema change; the columns came with v1.92.0.

## v1.92.0 - 2026-11-27

### Contracts: a signature can no longer be stranded, and a sent contract keeps its own document

First of three batches bringing HostHub's e-signature updates (Jul-Oct 2026) into TATO, at Kevin's request. This one is the groundwork; the signing page and the template editor follow in the next two.

- **Signing and finishing are separate.** The last signer's submit used to stamp the PDF, file it and send the mail in one request; any failure there left every signer SIGNED, the contract stuck at 部分签署 with no document, and "You already signed this document" for anyone who tried again. The signature is now claimed in its own transaction, and `lib/contract-finalize.ts` makes the document afterwards -- idempotent, claimed with a status-guarded update so two callers cannot both publish, and a void that lands meanwhile wins. A failure is logged as `PDF_FAILED` and retried the next time the signing link or the contracts page is opened. Completion mail runs after the response.
- **A sent contract is signed on its own copy.** It used to read its template's PDF and fields live until it completed, so moving a box after a renter signed moved it under their signature, and a renter could be shown a document edited since it was sent. Each envelope now freezes its field list and document when sent (`fieldsSnapshot`, `pdfPathname`), served to signers by `/api/contracts/envelopes/[id]/document` with their token. The direct-booking agreement does the same. Contracts sent before this release keep reading their template, and only those still out for signature block template edits.
- **`ContractFieldValue` no longer has a foreign key to the template field**, so deleting or retyping a template field can never reach a signature already given. (No data-loss warning on `db push`; verified on a copy of the local database.)
- **Template signers are roles.** A template row is 「车主」「租客」, not a person: its email is an optional default, and a role can be marked 可不签 (left out at send time, its fields with it). The send form now puts the order first, numbers the steps, labels each row with its role, and puts the order's renter on the role with no preset email instead of on signer 1. The field editor can assign a whole page, its left or right half, or every page to one role.
- The signing endpoint bounds what it accepts and checks a signature is a real PNG/JPEG before storing it (bytes pdf-lib cannot decode used to fail every retry), records the consent the page always asked for (`CONSENTED`), and returns the signer's download link with their token on it (it 404'd without one).
- The stamped PDF: fillable forms are flattened first, an answer too long for its box shrinks to fit instead of being cut after four lines, no extra frame is drawn over the document's own boxes, and a signer's blank date is today in Vancouver.
- Fixed in passing: the booking-page signature (v1.26.0) only went onto a signature box with no role, but the template editor saves "no role" as role 1 -- so once an operator saved the agreement template, renters who signed at checkout were emailed a link to sign again.

Schema (all additive): new enum values for field types and audit events; `ContractTemplate.choices`, `ContractTemplateRecipient.optional`, `ContractTemplateField.groupName/optionValue`, envelope snapshot, reminder and copy columns, `ContractRecipient.roleIndex/declinedAt/declineReason`. Ported from HostHub as libraries: `contract-envelope`, `contract-choices`, `contract-recipients`, `contract-send`, `contract-send-envelope`, adapted to workspaces, orders and the upload volume.

## v1.91.1 - 2026-11-14

### The estimate report carries the new logo's colours

The one-page PDF from 租金预估 was drawn in the old purple (#593CFB), the colour v1.91.0 dropped from the logo because it was all but Turo's. The report goes to owners, so it now uses the logo's own colours, read from `lib/brand-mark.ts` rather than copied: ink #15171C for type, orange #FF5A3C for the owner's-share bars and box. Orange is only 3.1:1 on white, so the figures set in the accent (the owner's share, the peak month) use a darker step, #D93A1C (4.6:1), and the small label on the tinted box is set in ink.

- The header shows the logo's one-letter "t" tile beside "TATO", drawn by the browser from the same `brandMarkSvg` the sidebar uses. Loading that image made `drawReport` async; its one caller awaits it.

## v1.91.0 - 2026-11-14

### TATO has a new logo: a lowercase "tato"

The purple "T" is replaced by a lowercase "tato" whose two t's share one crossbar, with the final "o" in signal orange (#FF5A3C) on ink (#15171C). Kevin picked it from three original designs. Turo's own logo was not copied: TATO is a tool for Turo hosts, and a mark that reads as Turo's invites being taken for Turo. The old purple (#593CFB) was all but Turo's, so the mark no longer uses it.

- Two forms by size. App icons -- iOS home screen, the PWA install, the Android launcher, the staff app -- show the whole word. At 32px and below -- the sidebar, the browser tab, the push-notification badge -- the word blurs, so those show one lowercase t with an orange crossbar.
- One drawing: `lib/brand-mark.ts` returns the mark as SVG markup, which the sidebar renders, `ImageResponse` draws (as an `<img>` data URI that resvg renders whole, replacing the div-built T) and `scripts/generate-brand-icons.ts` turns into the committed PNGs.
- The manifest now points installs at a new `/app-icon.png` (the word, 512px, any + maskable); `/icon` stays the one-letter favicon. Theme colour #15171C.
- The sign-in, sign-up and password-reset pages show the wordmark where they used to set "TATO" in type.
- Android: launcher icons and `colors.xml` redrawn. Installed phones get the new icon only with a new APK (`scripts/build-android-apk.sh`), which is not part of this release.
- Staff app (Expo): its assets were still Expo's default template icons; now the mark, adaptive background ink.

The app's own purple (`--brand`, links, active nav, focus rings) is unchanged in this release.

## v1.90.1 - 2026-11-14

### A trip's own lockbox code fills {{pickup_code}}, and no code reaches the AI

`{{pickup_code}}` in message templates now takes the trip's own lockbox code from its pickup-info card (v1.90.0) before the car's standing one, since the code changes every trip. Scheduled message rules, which can send by themselves, use the card's code only while the card is ready -- the text staff confirmed, unchanged since; a draft or since-edited code falls back to the car's.

Access codes are kept from Kimi on every path that sends it guest-conversation text: drafting, 改写, 翻译 and thread translation. The page turns the trip's code back into `{{pickup_code}}` before asking, and the server swaps the trip's and the car's known codes, plus anything typed after "lockbox code", "PIN" or 密码, for numbered placeholders and puts each original back in the result -- so a code the host typed by hand comes back as that code, not the trip's. Codes in a shape the pattern cannot recognise (letters only, symbols) are still caught when they are the trip's or car's own.

## v1.90.0 - 2026-11-14

### A trip's pickup information can be prepared for a guest to collect the car alone

Early pickups had nobody awake to send the guest where the car is and the lockbox code. Now staff prepare that message on the trip and the phone assistant (the WeChat assistant project) sends it from Turo once the guest has uploaded their licence; staff check the licence later, a risk Kevin accepted.

- The order panel of a Turo trip has a Pickup information card under Handover: choose a reply template, enter this trip's lockbox code (it changes every trip), check the preview, mark it ready. The spot and the way in are the handover fields (`{{pickup_spot}}`, `{{handover_note}}`); `{{pickup_code}}` is this trip's code.
- Ready means one exact text. The click carries the hash of the preview on screen and the server refuses if the text it would send now is different -- another template, a code not yet previewed, someone else's edit. Afterwards any change to what would be sent (time, spot, place, guest, template, code) makes it a draft again until someone looks. Text still holding `{{...}}` -- an unknown placeholder, or braces typed into a field -- is never ready.
- `GET /api/agent/pickup-info?reservationIds=` (orders:write, since the text holds the code) gives each live trip's text and its `hash` only when ready; cancelled and deleted trips never answer. `POST /api/agent/pickup-info/sent` records the send once per trip even when reports race, with the license state and the hash of what went out; the card says when it was sent, flags a licence nobody had checked, and warns when what went out differs from the trip's text now.
- New table `OrderPickupInfo`. The code is never written to the activity log or a notification.
- Reviewed by Codex before release; its seven findings (unpreviewed text could be marked ready, a stale version could be reported sent, cancelled and archived trips still answered, leftover braces passed, racing reports, refresh gaps, lost input on refresh) are fixed.

Also in this release: `CLAUDE.md` and `docs/看板.md` set up TATO's sessions as a coordinator plus the five domain sessions.

## v1.89.1 - 2026-11-14

### An ad title always names the car and its price

A title took its parts in order and skipped any that did not fit. On VanPeople's 30 characters a long name such as "2014 Chrysler Town & Country 出租" did not fit at all, so the title came out as "$66/天起 含保险（BC驾照）" with no car in it (3 of the 45 cars on the SPEEDX site), and six more, Equinox and Outlander among them, kept the name but lost the price.

- The car's name is now the longest of "year make model", "make model" and "model" that leaves room for the price after it (or that fits on its own, for a car with no price), so "2017 Chevrolet Equinox" becomes "Chevrolet Equinox 出租 $73/天起" and Town & Country becomes "Town & Country 出租 $66/天起". Year and make are still in the body. A shortened name raises the existing "title cut" note.
- The same rule applies to Facebook and Craigslist; none of today's cars needed it there.
- Titles only: bodies, prices and form fields are unchanged.

## v1.89.0 - 2026-11-13

### The rental site's daily price is one a renter can actually pay (TT-20)

The fleet cards, a car's page, the booking panel's first line, the structured data and the ad drafts all showed the car's flat rate plus BC-licence insurance. Checkout charges each day at its calendar price (hand-set day, then season, then the flat rate), so a Fiesta listed at $71 cost up to $100 a day in July, and a renter with an out-of-province licence only learned of their extra $10 a day inside the form. Canada's Competition Bureau treats a headline price that the real one sits above as drip pricing.

- **No dates chosen:** "From $X / day", where X is the cheapest trip a renter could book that starts within the next 90 days (Vancouver days): a trip charged exactly the car's minimum stay (any half-hour pick-up, the shortest return that is charged that many days), clear of existing trips by the turnaround buffer (including a trip already back whose buffer has not run out), respecting the notice, priced day by day exactly as the quote prices it. The weekly rate counts only when the minimum stay is itself a week. "Lowest price, next 90 days" sits beside it; with nothing bookable in that window the card says so and shows no price. Pages are rendered per request, so the figure moves day by day.
- **Dates chosen** (on the fleet search, or by changing dates, times or licence on a car's page): the trip's own average, the panel's vehicle price (rent after the weekly rate, plus insurance; no coupon, extras, tax or deposit) over its charged days. The page's starting dates are a suggestion and leave the "from" price in place. The panel's first line now shows the same average instead of the flat rate.
- **Licence:** where another licence costs more, "BC licence · other licences +$Y/day" sits next to the price, Y worked out from the two insurance fees. Choosing "not a BC licence" switches the price to that licence's and drops the note.
- **Structured data:** a car's `Offer.price` and the home page's `AutoRental.priceRange` use the same "from" prices (to the cent); a car with nothing bookable has no `Offer`.
- **Ads:** `dailyFrom` is the same "from" price; the drafts read "insurance included (BC licence)", "lowest price in the next 90 days" and what other licences add. A car with a price but no bookable trip gets its own warning (`no_dates`). **Ads already copied and posted elsewhere are not updated:** repost them from the ad page to carry the new wording and price.
- **Charging is unchanged.** `lib/site-display-price.ts` only calls `getDirectBookingQuote`; checkout, Stripe line items, instalments, contracts and emails are untouched, and a regression test pins the quote and Stripe amounts of a fixed booking. The owner share page, confirmation emails and contracts still show the order's own amounts.

## v1.88.5 - 2026-11-13

### A framed visit reports its page_view at once again

v1.88.4 held the page_view of a framed first load without ad parameters for up to 3 seconds, because the company site loaded the booking site twice (first without the parameters, then with them). The company site now sets the frame's final address once (speedx_auto 44bbc37), so the hold only had a cost: a visitor without parameters who left within 3 seconds went uncounted, and bounce rate read low. `buildSiteAnalyticsScript` drops the hold and its `window.name` marker; ignoring stripe.com as the referrer and carrying the ad source to the thank-you page are unchanged.

## v1.88.4 - 2026-11-13

### A booking from an ad is credited to the ad, not to Stripe

The rental site reports a paid booking to GA4 (`purchase`) and Google Ads (`conversion`) from the thank-you page, but which ad brought the renter was lost on the way: `gclid` and `utm_*` are only on the landing address (speedxrental.com/en/rent now passes them into the framed site's `src`), every click after that drops them, and the renter comes back from checkout.stripe.com with Stripe as the referrer.

- The landing page keeps `gclid`, `gbraid`, `wbraid` and `utm_*` in localStorage (`lib/site-attribution.ts`), one store per site so sites sharing the platform host stay apart, for 30 days, a newer click replacing the whole set. Pages Stripe sends renters back to (`?checkout=`) are not taken for a new click. With storage blocked, an in-memory copy still reaches the same visit's checkout.
- Checkout posts them with the booking, and the server appends them to Stripe's `success_url` (string work, so `{CHECKOUT_SESSION_ID}` survives). The thank-you page then has the source in its own address, where gtag reads it before the purchase is reported. Values are whitelisted, length-limited, and lone surrogates dropped so a malformed value cannot fail checkout after a coupon is reserved.
- Back from Stripe, the site's gtag config sets `ignore_referrer`, so a booking without carried parameters keeps the visit's own source instead of becoming a stripe.com referral.
- The company site renders its frame without the parameters and swaps them in once hydrated, so the booking site loads twice. The first page of a framed visit that arrives without ad parameters holds its `config` (which sends the page_view) until the visitor acts or 3 seconds pass, so the swapped-out load does not record a sourceless page_view or start the visit as direct. The frame marks itself on `window.name`, which survives the swap and is fresh in a new frame. A parent slower than 3 seconds still records one.
- The analytics bootstrap moved into `buildSiteAnalyticsScript` (`lib/site-conversion.ts`). The conversion value is unchanged: contract total less deposit and tax.

## v1.88.3 - 2026-10-31

### Each account brings its own PushPlus token, set in Settings

The PushPlus token and group code are no longer environment variables: each workspace enters its own in Settings → Notifications → WeChat (PushPlus), so another operator who wants WeChat notifications registers their own PushPlus account instead of sending through the first operator's quota and group. The token is stored with the workspace and never returned to the browser whole -- the page shows its last four characters, and it can be replaced or removed. The section only appears when the interface is in Simplified Chinese, since PushPlus is a mainland-China service. `PushPlusSetting` gains two nullable columns, `token` and `topic`.

## v1.88.2 - 2026-10-31

### Notifications reach WeChat through PushPlus

Every category notification -- guest messages, bookings, alerts, Turo support, earnings, ratings, staff tasks -- can now also go to WeChat through PushPlus, to the operator and to staff who scanned into the PushPlus group, without an account of their own. Mini-program subscribe messages cost one authorisation per send; PushPlus does not. Settings → Notifications has a WeChat (PushPlus) section: one switch and one set of categories for the workspace, a test button, and when it last delivered.

Notifications are written to an outbox and sent in the background, spaced under PushPlus's five-per-ten-seconds limit; a failure is retried by the scheduled alert scan at 2, 4, 8, 16 and 32 minutes and dropped after six tries or a day, and nothing here can fail the step that raised the notification. The same text twice within an hour is dropped (PushPlus refuses repeats and counts them). Only the summaries already in the notifications go out, with phone numbers and email addresses stripped, since messages pass through PushPlus's servers in mainland China. Environment: `PUSHPLUS_TOKEN` (a message token made for TATO) and `PUSHPLUS_TOPIC` (the group code; without it only the token's owner receives).

## v1.88.1 - 2026-10-31

### The Turo to-do page shows the phone assistant's open list

`/turo-tasks` reads what the phone assistant last pushed (v1.88.0): overdue tasks first in red whatever their stage, then the rest by where they fall in the trip -- before pickup, pickup, on trip, the 24 hours after return, closing, tickets, fleet, other. Each shows its short code, title, urgency, time left or overdue (refreshed each minute), the assistant's one line, plate, how often it reminded, and links to the TATO order and to Turo. The top line says when the assistant last synced; past an hour it turns amber and says the phone may be offline, and before the first push it explains what will appear. `/api/messages/counts` returns `turoTasksOpen` for the nav badge.

## v1.88.0 - 2026-10-26

### What the phone assistant finds undone on Turo has a place in TATO

The phone assistant (the WeChat assistant project) reads the Turo app every 15 minutes and keeps a list of what is still undone on each trip: the guest's licence and the check-in before pickup, check-in photos, a late return, a car whose last trip has not come back, check-out, and within 24 hours of a return the claim decision and the fees to invoice. Staff close items in WeChat with "完成 F23". TATO cannot see any of it -- Turo has no API and the emails do not say -- so it now keeps the assistant's list rather than rules of its own.

- `POST /api/agent/turo-tasks` (orders:write) takes the whole open list each sync: new codes open, known ones update, codes missing from the push close, and an empty list closes everything. Reservations are matched to TATO trips. `GET` reads it back. Listed in the agent catalogue.
- New tables `TuroTask` (one row per assistant code) and `TuroTaskFeed` (when the list was last pushed). A list not pushed for an hour is marked stale, since a phone off its charger would otherwise read as "nothing to do".
- "Turo to-dos" (Turo 待办) sits in the sidebar under Assistant with its count; members who can open the Assistant can open it. The page itself is the sync session's, released alongside.
- The navigation badges also show how many updates need action (`updatesOpen`, served since v1.87.1).
- Help: a Turo to-dos chapter with its picture.

## v1.87.2 - 2026-10-30

### The rental site can be a page of the operator's own company site

speedxrental.com now has a "Rent a Car" page (`/en/rent`, `/zh-CN/rent`, `/zh-TW/rent`) that frames rent.speedxrental.com, so a guest books without leaving the company site. Two things change when a site page is framed:

- Its own header is hidden. The company site's nav sits right above it, and two SPEEDX headers read as a broken page. `SiteShell` runs a small inline script before paint that adds a style hiding `.site-embed-hide` only when `window.self !== window.top`; opened directly, the site is unchanged.
- Stripe Checkout refuses to load in a frame, so the checkout redirect goes through `openWholePage` (`lib/site-embed.ts`): framed, it asks the parent page by `postMessage` to navigate the whole window -- sent only to a parent on the same domain family, never `*`, since the message carries a checkout address -- and also tries `window.top` itself as a fallback. The company site accepts the message only from the rental site's origin and only toward the rental site or checkout.stripe.com.

## v1.87.1 - 2026-10-22

### The nav can show how many updates need action

`/api/messages/counts` also returns `updatesOpen`: Turo mail that needs action, the same number as the updates page's "Needs action" tab and from the same rule (action mail, not marked handled, under three days old), for the bottom bar's Updates button. (Shipped in d9aeccb, whose subject says v1.86.14; it landed after v1.87.0, so the version is this one.)

## v1.87.0 - 2026-10-22

### Updates has its own button in the phone's bottom bar

- The bottom bar puts Updates (动态, /updates) between Messages and Orders: what Turo sent besides guest messages, a tap away on a phone. Seven slots now -- Dashboard, Calendar, Messages, Updates, Orders, Schedule, More -- and a team member without the Updates page does not get the button.
- The button carries the page's unread count once the navigation badges report one for /updates.
- In English the dashboard's bottom-bar label is "Home": "Dashboard" filled its whole 54px slot at 375px. Chinese stays 仪表盘; the help tip says which button it is.

## v1.86.13 - 2026-10-22

### Opening a conversation or an update marks it read

Neither page had a read state: the red count on a conversation and the red dot on an update meant "not marked handled", so opening one changed nothing and they looked stuck. Inbound mail has a `readAt` now, set when the operator opens it (`POST /api/messages/read`). On the messages page the red count is unread messages and clears on opening; a conversation read but not answered shows a quiet "needs reply", which the filter still finds, and "mark handled" works as before. The nav badge counts conversations with unread messages. On the updates page the dot and bold mean unopened and clear on opening, every folded mail included; needs action and its deadline still wait for "mark handled". Only mail from the last three days can show unread there, so the imported history does not light up.

## v1.86.12 - 2026-10-22

### Invoice mail whose subject names nobody gets its guest from the body

"Reimbursement invoice" and similar subjects name no guest, so on the updates page those rows had a bare title and SpeedX's and Kevin's copies of one invoice stayed two rows. The guest is now read from the body when the subject does not say ("…has been sent to Bogdan, who has until…", "Your guest, Zhengze, has accepted…", "…from Jader's trip with your…"), which names the row and lets the two copies fold into one.

## v1.86.11 - 2026-10-21

### Needs action counts what is still waiting, and updates name their guest

On real data the new updates page said 323 things needed action: every change request, licence reminder and unanswered invoice ever imported, none of them marked. An action mail is open for three days unless marked handled; older ones stay under All without the red dot or the mark-handled button. Mail the model never read now takes its guest's name from the subject ("Jader has not responded…"), so titles name them and the SpeedX and Kevin copies of one event fold into one row. The guest-message text extractor is no longer shown on other mail, where it picked up an invoice's line items, and an invoice's amount is read from its total rather than the first figure after "invoice".

## v1.86.10 - 2026-10-21

### Kevin's copy of a guest message leaves his inbox as soon as SpeedX's is stored

Kevin's cars are co-hosted under SpeedX, so every guest message reaches both inboxes and TATO stores SpeedX's. Kevin's copy waited two days before going to Trash, so his inbox was always full of unread guest mail that looked like messages TATO had missed. A copy is now cleared as soon as it is recognised, which only happens once SpeedX's row exists; Trash still keeps it thirty days. Booking mail from Kevin's inbox still waits two days, since SpeedX's copy may not be stored yet.

## v1.86.9 - 2026-10-21

### A conversation's Turo link can be copied, for the browser signed in to Turo

When "Turo reply" will not land on the chat -- this browser signed out of Turo, or the Turo app taking the link -- the operator had no way to carry the link elsewhere. A copy button now sits left of it in the conversation header: "Copy Turo link" on a wide screen, an icon on a phone where the header is full, turning to a tick for a moment once copied. It copies the same link "Turo reply" opens. Where the Clipboard API is refused, a hidden field and the copy command stand in.

## v1.86.8 - 2026-10-21

### Updates reads like a mailbox, sorted by what each Turo email needs

The updates page was every inbound email in one stream: guest messages crowding out the rest, the model's coarse kinds, two lines of English per row, no way to read the mail itself, and only the newest 300. It now leaves guest messages to their own page and sorts the rest by the mail rules' groups -- needs action, bookings, earnings, support and claims, ratings, trips and reminders -- the same groups the phone notifications are chosen by; needs action opens first when anything is waiting. Each row is one Chinese line naming the guest and what happened, the car and plate, the summary, and for a request the reply-by time; two mails about one trip and event within fifteen minutes fold into one row. Opening one shows the facts read off the mail (`lib/turo-email-facts`: reservation, trip start and end with before and after for a change, earnings, location, guest phone, distance, the guest's note on a change), the buttons to act on Turo, view the order or mark it handled, the rest of that trip's mail as a timeline, and the original text. Search covers guest, plate, reservation number and the body; older pages load on request. On a phone the open update takes the screen. Reimbursement, payout, pickup, return and upcoming-trip mail have their own rule names now, which the phone notifications use too.

## v1.86.7 - 2026-10-21

### Kevin's inbox is read message by message, because Yahoo's search misses mail

After the bulk clear-out, Yahoo's IMAP search for turo.com found 116 messages in Kevin's inbox while its web search showed over a thousand from the past two weeks -- bookings, changes, invoices, guest messages -- that the sync and cleanup had never seen. An inbox other than the primary is now read envelope by envelope from the newest end and filtered by sender in TATO: the newest 2,000 for a normal sync, the whole inbox for the history, cleanup and purge runs. Gmail keeps its search. The re-search loop added in v1.86.5 to page past Yahoo's 1,000-result cap is gone, as reading the inbox directly has no cap. `/api/gmail-sync/census?mailbox=mailbox2&folders=1` counts Turo mail in every folder the same way, read-only, for checking nothing is left elsewhere.

## v1.86.6 - 2026-10-20

### Copies in Kevin's inbox are recognised from the envelope, without downloading them

A guest message in Kevin's Yahoo inbox that SpeedX's inbox already stored was only recognised as a copy after its whole source was downloaded, so the history run fetched a thousand full messages each time just to leave them unstored, and Yahoo began failing commands under the load. The copy test (same subject without the co-host prefix, different raw subject, within two minutes) now runs on the envelope against the stored guest messages, before any download. The cleanup and purge runs apply the same test, so they clear these copies too instead of keeping them as "not yet imported".

## v1.86.5 - 2026-10-20

### Kevin's Yahoo inbox clears several thousand messages a run, not five hundred

Yahoo answers an IMAP search with its newest 1,000 matches only, and acted on 100 of every 200 messages in a MOVE: each history or cleanup run cleared about 500. Moves now go 100 at a time, and the history and cleanup runs search again after a pass that cleared mail out of a full answer, within the same time budget, so one run works down through the next thousands. Gmail, which has neither limit, behaves as before. The history run's `trashed` and `scanned` now add up across inboxes instead of showing the last one's.

## v1.86.4 - 2026-10-20

### A final sweep clears unread Turo mail no rule places

`?mode=purge` (a `purge` choice on the Gmail sync workflow) runs the cleanup across both inboxes and also moves to Trash the unread Turo mail no rule places, as the operator asked for a mailbox with nothing left over. Read mail stays, as does a guest message TATO has not stored and anything under two days old that TATO does not have yet. Trash keeps it thirty days.

## v1.86.3 - 2026-10-20

### Copies across inboxes are told apart from a guest's next message

v1.86.2 treated any message from the same guest within fifteen minutes as the primary's copy, which would also drop a guest's real second message in Kevin's inbox. A copy is now: same guest, within two minutes, the same subject once the co-host prefix is removed, and a different raw subject -- one copy carries "(SPEEDX's vehicle) - ..." or "(kevin's vehicles) - ...", the other not. A guest's next message has the identical subject and is kept.

## v1.86.2 - 2026-10-20

### A guest message from Kevin's inbox is recognised as SpeedX's copy by guest and time

The second inbox stored a guest message only when the primary had none from that guest with the same words within fifteen minutes. The words never matched: the copy's "(SPEEDX's vehicle) - ..." subject changes what the extractor reads, so the history import stored 8,284 messages SpeedX already had. The check is now one guest within fifteen minutes, whatever the text. The duplicates were removed from the database by hand.

## v1.86.1 - 2026-10-20

### SpeedX's mail in Kevin's inbox is filed to the main account

Kevin co-hosts SpeedX's account, so his Yahoo inbox also receives SpeedX's mail as "(SPEEDX's vehicle) - ...". Read as an account called "speedx", no car matched it. In the second inbox a prefix naming an account no car is filed under now means the main account. Also: "complete your safety inspection" pushes as 需处理 like the other inspection notices.

## v1.86.0 - 2026-10-20

### Kevin's Yahoo inbox is read and kept tidy too

A second inbox can now be synced alongside the primary Gmail: `MAILBOX2_IMAP_USER`, `MAILBOX2_IMAP_PASSWORD` (an app password), `MAILBOX2_IMAP_HOST` (default imap.mail.yahoo.com) and `MAILBOX2_TURO_ACCOUNT` -- set for tungstenrental@yahoo.com, Kevin's own Turo account. His support, claim, invoice, payout and to-do mail reaches nobody else, so it is stored, attributed to his cars (a subject with no "(kevin's vehicles)" prefix now takes the inbox's account, here and when stored rows are re-attributed), pushed by kind and cleared or filed under the inbox's own "Turo客服" folder by the same rules. What the primary already gets as the co-host's copy is not doubled: bookings and trip mail from his inbox are not stored (the booking fold places trips by the subject's account, and these name none) and are cleared after two days; a guest message is stored only when the primary has no message from that guest with the same words within fifteen minutes. A failing second inbox is reported in the sync result and never stops the primary. The census takes `?mailbox=mailbox2`, and cleanup goes through every inbox.

## v1.85.1 - 2026-10-20

### The reply box fits a phone, and the last Turo mail kinds have rules

- On a phone the copy button is smaller (28px, 11.5px type, "复制去 Turo" / "Copy") and the four tools tighter, so 模板 起草 改写 翻译 and the button fit one row at 375px in Chinese; the desktop keeps the full wording.
- The 451 Turo emails no rule knew get rules: escalated or disputed invoices, "Regarding your vehicle / current trip", additional info needed, relisting evidence, roadside and cleaning issues are filed with support and pushed; insurance documents are filed without a push; annual inspections, listing updates, additional-usage charges and co-host invitations push as 需处理; phone, password, email and team-permission notices clear after a day like codes; community, survey and marketing mail clears; a withdrawn change request clears with bookings.

## v1.85.0 - 2026-10-20

### On a phone, the dashboard's days are tabs and the dashboard has a button of its own

- Below `lg`, yesterday's, today's and tomorrow's handovers and the recently viewed trips are four tabs, each with its count, instead of four lists stacked down the page; it opens on Today, and the folded activity log stays under whichever is open. The panels are still rendered by the page; `DashboardDayTabs` only holds which one shows, through `data-active` on a `group/days` wrapper. From `lg` up the three columns are unchanged and the tabs are gone.
- The bottom bar has six buttons: Dashboard (仪表盘) first, left of Calendar, then Messages, Orders, Schedule and More. The columns follow how many tabs a team member can open.
- Help: the dashboard chapter says how it reads on a phone.

## v1.84.2 - 2026-10-20

### Mail moves are batched and counted by what Gmail moved

A cleanup run reported 1,505 emails moved to Trash in one IMAP MOVE, and a census straight after found only 100 gone: the command's OK said nothing about each message. Moves now go 200 UIDs at a time, and `trashed` / `archived` count the server's own map of moved UIDs rather than how many were asked for.

## v1.84.1 - 2026-10-20

### The mail rules know the subjects the first cleanup left behind

The backlog cleanup cleared 24,674 Turo emails and filed 2,739, leaving 2,578 no rule matched. Most were spellings the rules missed: a co-host account's "has returned Kevin's …", "You've confirmed …'s change request", "Reminder: … starts soon", "You've cancelled / Turo has canceled …'s trip", reimbursement status and cleaning or smoking reports, earnings-plan and demand-surge mail, new-device and confirmation codes. Added, along with two kinds that need the host -- "wants to book" (a booking request) and "your guest may need to cancel" -- and compliance and follow-up notices, filed with support.

## v1.84.0 - 2026-10-20

### Every kind of Turo email is notified, filed or cleared

A census of the SpeedX inbox found 29,483 Turo emails besides guest messages: bookings, change requests, reimbursement invoices, payouts, ratings, trip reminders, support threads and claims, security codes. `lib/turo-mail-rules.ts` now says what happens to each kind once TATO has it:

- Bookings, changes and added drivers: cleared (TATO holds them); changes and added drivers push under 预订变动, new and cancelled ones keep coming from the orders they create.
- Things only the host can do on Turo -- a guest's change request, an unconfirmed licence, an unanswered reimbursement invoice, inspections due: cleared, and pushed under 运营提醒 as 需处理.
- Earnings and reimbursements, guest ratings: cleared, pushed under the new 收入与报销 and 客人评分 kinds.
- Support threads, claims, relisting and account notices: pushed under the new Turo 客服与理赔 kind and moved under the "Turo客服" Gmail label rather than deleted -- they are evidence in disputes.
- Trip reminders, returns, protection-plan updates, surveys: cleared, no push. Security codes: cleared after a day, never pushed. Anything no rule knows stays in the inbox.

Each sync applies this to new mail after storing it, with one notification per kind per run, and to stored mail still in the inbox. `?mode=cleanup` (a `cleanup` choice on the Gmail sync workflow) applies it to the backlog: moves only, nothing imported or pushed, mail under two days old that TATO lacks left for the sync. The subject classifier also learns "has changed their trip", "has requested a change" (needs action) and the reimbursement subjects. Staff task actions and mini-program photo uploads now push under 员工任务.

## v1.83.0 - 2026-10-20

### Notifications have their place on the settings page, and staff photos notify you

Follows v1.82.0, which moved the notification settings out of the messages page's bell and let each device choose what it receives.

- Settings shows the Notifications section above Team members. The bell on the messages page links to `/account-settings#notifications` and now lands on that section: on a client-side navigation Next writes the hash only after the page's effects, so a small `ScrollToHash` reads it a frame later.
- Staff tasks notify: when staff upload photos to a task from their staff link or the iOS staff app, devices that take "Staff tasks" get "<name> 上传了 N 张照片 · <task>", with the plate and renter, opening the staff schedule. The wording lives once in `lib/staff-activity-push.ts` (`pushStaffActivity`), which also takes completed, updated, handed back and cancelled for the task routes to call through the admin notifier. Notifications for one task replace each other; two tasks stay two. Nothing an admin does in TATO is announced.
- Help: Account Settings has a Notifications section -- turning a device on, iPhone's home-screen requirement, choosing kinds per device, the WeChat and SMS fallback.

## v1.82.0 - 2026-10-20

### Notifications are set on the settings page, per device and per kind

- The push controls moved from the messages page's bell (now a link) to a 通知 section on the settings page (`components/notification-settings.tsx`, mounted by the settings page): turn this device on, then for each subscribed device choose which kinds it receives -- 新客人消息, 预订变动, 运营提醒, 员工任务 (`lib/notifications.ts`). The choice is per device (`WebPushSubscription.categories`, new, nullable; null means every kind, later ones included), so a phone can take guest messages while the office computer takes everything. The WeChat / SMS fallback for guest messages sits below as before.
- `notifyCategory(workspaceId, category, payload)` in `lib/web-push` sends to the devices that chose a kind. Wired now: guest messages; new and cancelled Turo bookings found by the Gmail sync (one notification per run, linking to the calendar); and the scheduled alert scan's warning and critical alerts, alongside the email digest. Staff-task events are the operations side's to call.
- A read-only `/api/gmail-sync/census` (admin) groups the Turo mail still in the inbox by kind and subject shape, with how much of each TATO already has: the survey before deciding which of it to fold into notifications and clear.

## v1.81.0 - 2026-10-20

### New guest messages arrive as phone notifications, iPhone included

Builds on v1.80.0's service worker (`public/push-sw.js`). In the guest-message push panel (the bell on the messages page), "在这台设备上接收通知" asks for permission, subscribes this browser and switches pushing on; the panel lists every subscribed device with when it last received a push, each removable. On iPhone it needs iOS 16.4+ and TATO opened from the home screen, and the panel says how when it is not.

- `WebPushSubscription` (new table, one row per endpoint) and `lib/web-push.ts` (the `web-push` library, VAPID keys from `WEB_PUSH_PUBLIC_KEY` / `WEB_PUSH_PRIVATE_KEY` / `WEB_PUSH_SUBJECT`). A subscription the push service answers 404/410 for is deleted on the spot. POST/DELETE `/api/messages/push/subscribe`.
- Guest-message pushes go to subscribed browsers first: free, no quota, and a tap opens guest messages. Only when no browser takes it does the push fall back to WeChat, then SMS, as before. The panel's test send follows the same order.

## v1.80.0 - 2026-10-20

### The groundwork for push notifications on phones

The first half of web push, for guest messages reaching a phone -- an iPhone included, from TATO added to the home screen (iOS 16.4+). Nothing registers it yet: the "receive on this device" switch on the messages page comes with the sending side.

- `/push-sw.js`, a service worker at scope "/" that only shows pushes and opens what was tapped. It intercepts no request and caches nothing, so it cannot serve stale pages the way the HostHub worker on localhost does. A push it cannot read still shows "TATO 有新通知": iOS withdraws push from a site that receives one and shows nothing. A tap focuses an open TATO window and goes to the push's link (the messages page by default), or opens one. When the browser replaces the subscription, the new one is posted to `/api/messages/push/subscribe`.
- `/push-badge.png`, the small mark Android shows in the status bar: the brand's T in white on transparent, since Android draws only the shape and the full icon there would be a white square.

## v1.79.0 - 2026-10-19

### A Turo account can be given a name to show

On /imports, step 2 ("这份文件属于哪个 Turo 账户？") offers 改名 under the selected account, the main one included; the dashboard's quick import shows the same names. Only the displayed name changes. The account string on the cars (`Vehicle.turoAccount`) is Turo's own co-host wording -- mail arrives as "(kevin's vehicles) - ..." and matches on "kevin" -- so renaming it would stop every later email from that account finding its car. The names live in `TuroSyncConfig.accountLabels` (new, nullable, JSON of key → name, "" for the main account) and are set through PUT `/api/imports/accounts`; clearing a name shows the key again.

## v1.78.0 - 2026-10-19

### The dashboard shows yesterday's handovers in a column of their own

- "Yesterday · Pickup & return orders" is the left-hand column, in the
  same form as today's and tomorrow's: every pickup and return by time,
  the return or pickup tag, the place, the offline and conflict marks,
  a click to open the trip. It is for checking that yesterday's cars went
  out and came back.
- The three days now read left to right: yesterday; recently viewed and
  today; tomorrow with the activity log folded under it.
- Help: the dashboard section mentions the new column and its picture is
  retaken; the help screenshot script can use the installed Google
  Chrome (PW_CHANNEL=chrome) where Playwright's own Chromium is missing.

## v1.77.0 - 2026-10-19

### The AI answers "where is the car?" from the trip's recorded spot

Follows v1.76.0, which records per trip where the car is handed over (`pickupSpot`, `returnSpot`, `handoverNote`). Pickup location, pickup process and return were together the largest share of guest questions in the message history (about 23%, 35% with time changes and late arrivals), and the library can only hold the general answer -- P3, the office -- not which stall this trip's car is in.

- Drafts and rewrites get the three fields in their trip facts, with a rule to use them exactly, for their own direction, over a generic location entry; with none recorded the AI gives the confirmed address and says the exact spot will follow. The note never carries the code (the existing redaction still runs over the prompt).
- Templates gain `{{pickup_spot}}`, `{{return_spot}}` and `{{handover_note}}`; the library editor lists them, and the knowledge block, the composer and the outside agent's endpoint fill them.
- The guest-messages trip details show them when set.

## v1.76.0 - 2026-10-19

### Each trip records exactly where the car is handed over

A third of guests' messages ask where the car is, where the lockbox is
or where to return it, and nothing in TATO held this trip's answer.

- Three fields on an order: `pickupSpot` (where the car is, exact enough
  to walk to), `returnSpot` (the agreed spot until the car is back, then
  where it was actually left) and `handoverNote` (where the lockbox is,
  landmarks). Never the lockbox code, which keeps its own field and stays
  out of anything the AI reads; the forms say so.
- One save (lib/order-handover.ts) behind two doors: the order panel's
  new Handover box, and the staff task page, where pickup and return
  jobs show and record the spot. Finishing a delivery with no spot asks
  for it first, and can be skipped. Every change is in the activity log.
- The calendar's phone card and list show the spots; a return job shows
  where the car was left at pickup.
- The AI reading these fields comes with the sync session's next release.

## v1.75.0 - 2026-10-19

### What guests ask about, measured from the message history

Step 0 of using the ~53,000 imported guest messages for AI replies: find out which questions come up and how many the AI message library can already answer, before building anything. `/api/messages/insights` (admin session only): POST `{"step":"classify"}` labels a fixed random sample of 3,000 substantive messages with one of 24 intents and a short Chinese "ask" (no names or numbers), 30 a call, four calls at a time, within one request's time -- call again until `remaining` is 0. POST `{"step":"coverage"}` then asks the model, for each intent over 1%, whether the library holds what is needed to answer it, and what is missing. GET returns the report: trivial share ("thanks", "ok", counted over the whole history without a model), each intent's share and estimated total, trip stage, top asks and coverage.

A one-off analysis, so its state is a JSON file under the data directory rather than a table.

## v1.74.3 - 2026-10-19

### The history import looks past mail it cannot import or clear

The second run after the outage imported nothing with 51,200 left: the newest 1,500 matches were all mail the run neither imports nor moves to Trash -- no Message-ID, stored earlier as another kind, or a subject the classifier does not take -- and each run looked only at the newest 1,500. It now reads envelopes a window at a time from the newest end and keeps going to older windows (up to 30,000 envelopes or half its time budget) until it has a full batch. `historySkipped` counts what it passed over and why, and `historyRemaining` counts only mail not yet looked at plus new mail not yet downloaded.

A stored message whose subject is a guest message's now also counts as one when deciding what to clear from the inbox, so rows filed as OTHER while the model was failing no longer keep their emails there.

## v1.74.2 - 2026-10-19

### The history import stands down before the volume fills

Each history run now checks the volume first (`getDiskUsage`) and imports nothing at 70% or more, returning `historyPaused: "disk"` and the figure in `diskUsedPercent`. On 2026-10-19 the 500 MB volume filled during the import and deploy snapshots, SQLite could not write, and the site was down about nine hours; the volume is now 5 GB, and this keeps the import from being the thing that fills it again. Regular syncs of new mail are not gated.

## v1.74.1 - 2026-10-19

### A deploy's database snapshot can no longer be what fills the volume

On 2026-10-19 the Railway volume filled and the site was down for about
nine hours (now 5 GB). The entrypoint's pre-deploy snapshot tolerated a
failed `cp`, but left the half-written copy behind, using the last of
the space SQLite needs to write.

- Snapshots are pruned to two before the copy, so three in all after it
  (it was three plus the new one).
- A snapshot is taken only with more than twice the database's size free
  on /app/data; otherwise the deploy says so in its log and starts
  without one.
- A copy that fails anyway is deleted rather than left on the volume.

## v1.74.0 - 2026-10-19

### Older guest conversations load a page at a time

The history import is putting tens of thousands of old guest messages into `InboundEmail`, and the messages page only ever showed the newest 400 emails. A "加载更早的对话" button at the foot of the list now loads the next 200 emails' worth of conversations from `/api/messages/threads?cursor=<last email id>`; at the end it says so. Only on request, not on scroll, so a page nobody pages back through costs what it did before.

- `loadGuestThreads` takes a cursor (`receivedAt desc, id desc`, exact when timestamps tie) and returns `nextCursor`. The first page is still 400 emails, the set the nav badge counts.
- The page's data assembly (threads, matched trips, recorded Turo messages, why a thread has no trip) moved into `lib/guest-messages-data.ts`, so the page and the API return one shape.
- The view joins pages by thread key: a conversation spanning a boundary becomes one, the newest page's copy wins and older pages only add messages. A refresh after "mark handled" keeps the replaced first page as an older one, so nothing already loaded drops out.
- Search covers loaded conversations, and says so while older ones remain.

## v1.73.2 - 2026-10-19

### The history import takes a full batch per run

With the subject filter in place the history search returns guest messages only, and each run's filed mail leaves the inbox, so the newest 1,500 matches are always the next batch. Reading all 55,000 matching envelopes first, as v1.73.1 did, used most of the time budget and left room for 400 downloads a run.

## v1.73.1 - 2026-10-19

### The history import fits the real mailbox, and booking sync stops reading guest messages

The first history run found 92,630 Turo emails and 55,851 guest messages still to import, and took 170 seconds of the 300-second gateway reading every envelope.

- The history run asks IMAP for guest-message subjects only ("has sent you a message about your"), downloads up to 1,500 a run in batches of 200, and stops starting batches after 170 seconds; whatever it filed is cleared from the inbox and the rest waits for the next run.
- The booking fold (`loadObservations`, run on every five-minute sync and after each CSV import) read every `InboundEmail` body. Guest messages never state a booking and are now most of the table, so it, the reservation re-read and the assistant's email-orders view skip `GUEST_MESSAGE` rows.

## v1.73.0 - 2026-10-19

### Guest-message emails leave Gmail once TATO has them, and old conversations come in

Turo emails a notification for every guest message, and the operator's inbox was buried in them. Everything TATO reads from one -- the text, guest, car, trip and the link back to Turo -- is copied into its `InboundEmail` row at ingest, and nothing later goes back to Gmail for it. So each sync now moves the guest-message emails it has filed (new, or stored on an earlier run) to Gmail's Trash, found by its special-use flag so the account's language does not matter. Only after the row exists; a failed move leaves the mail for the next run. Booking and other Turo mail stays put. Trash rather than deletion: Gmail keeps it thirty days. `GMAIL_TRASH_GUEST_MESSAGES=false` turns it off.

`?mode=history` (and a `history` choice on the Gmail sync workflow's manual run) brings in old conversations: guest messages from the last ten years, 400 whole messages a run, newest first. It reads every Turo envelope (small) and downloads only guest messages it does not have, so booking mail left in the inbox cannot block it; the response's `historyRemaining` says how many are left. Old booking mail is not imported, so years-old changes cannot be replayed onto orders. Guest messages older than the normal seven-day window are filed as read, so history does not flood "needs reply".

Along the way:
- The IMAP search asks for Turo's senders only. Searching all mail let the rest of the inbox use up the per-run cap.
- Stored messages are recognised from their envelope; their full source is no longer downloaded just to be skipped.
- The guest's avatar, read from each email since it was added, is now actually stored.
- The IDLE listener ignores the mailbox count dropping (mail moved to Trash) and wakes only for new mail.

## v1.72.0 - 2026-10-13

### Each staff member can see their tasks in Google Calendar

- A subscribable calendar per staff member at
  /api/staff-share/<token>/calendar, authorised by the same token as
  their task page, so revoking one revokes both. Their own task page has
  "Add to my calendar": Add to Google Calendar opens Google's add screen
  with the address filled in, and Copy subscription link is for Apple
  Calendar and Outlook. On the schedule, "Copy calendar link" beside
  each person's page link.
- Pickups and returns sit at the trip's own time and place for an hour;
  other tasks at the time their window names on their due date (in
  Vancouver time), or all day when it names none. Done tasks stay,
  ticked; cancelled and reassigned ones leave the calendar. The pickup
  code is stripped: a calendar is copied to every device and kept.
- Google refreshes a subscribed calendar every few hours, on its own
  schedule, and both places say so: this shows the week, the texts and
  the mini program still notify.
- iCal output gains all-day events (DTEND the day after) and URL.

## v1.71.3 — Show the same conversation the draft reads

- Load recorded host replies through matched orders, including notifications with no parsed reservation id. Inbox context and answered status now use the same reservation as guest drafts.
- Add a regression for the real missing-host-reply case.

## v1.71.2 — Keep other trips out of guest drafts

- Remove other-trip reply examples from guest prompts: a tone-only label is insufficient isolation for addresses and access codes.
- Redact labelled access codes from current-trip prompt text into the existing host-filled placeholder.
- Add regressions for cross-trip context isolation and current-trip code redaction.

## v1.71.1 — Guest reply context and directional locations

- Merge recorded host replies with incoming guest messages in both the inbox and AI prompts; preserve the selected question and its preceding context.
- Match template locations against explicit pickup or return addresses, with separate preview inputs and conservative handling of legacy scopes.
- Keep the matched trip vehicle authoritative and avoid turning confirmed options into unsupported exclusive policies.
- Add regression tests for missing context, mixed locations, deduplication and vehicle scope.

## v1.71.0 - 2026-10-12

### An outside agent can add, change and delete AI message library entries

`/api/agent/message-templates` gains POST and DELETE, behind the `templates:write` scope added in v1.70.0. POST without `id` adds an entry, with `id` replaces it whole -- a field left out is cleared, not kept, since an agent that edits sends back what it read. Both go through `saveKnowledge` / `deleteKnowledge`, so the checks are the library page's: this workspace's cars only, the three kinds, the size limits, 500 entries. Errors are the same codes (`LABEL_REQUIRED`, `VEHICLE_NOT_FOUND`, `NOT_FOUND` as 404, ...).

Every change is written to the activity log as `message_template_created` / `_updated` / `_deleted` with the actor `agent:<token name>` and the previous label and wording, so a bad edit can be traced to its token and put back by hand. `deleteKnowledge` now says whether there was an entry to delete.

## v1.70.0 - 2026-10-12

### An API token can be allowed to edit the AI message library

- A new token scope, `templates:write`, for agents that keep the AI
  message library up to date. On the API tokens page it is its own tick,
  off by default and in no preset -- "允许修改 AI 消息模板" -- because
  what is in the library is what TATO's AI, and every agent reading it,
  says to guests. Ticked, it is added to whichever token is issued, and
  the token's name says so.
- `GET /api/agent` lists the two library write endpoints (POST to add or
  replace an entry, DELETE to remove one) to a token holding the scope,
  with their body, returns and errors, and its notes say such a token
  deletes nothing but library entries. The endpoints themselves ship
  with the sync session's next release.
- Agent CORS allows DELETE, so a browser-side agent's delete is not
  stopped at the preflight.

## v1.69.0 - 2026-10-11

### On a phone, the library and alert settings sit in the top bar

The Messages page puts its two icon buttons -- the AI message templates (its tab is hidden on a phone) and the alert settings -- in the phone's top bar through `MobilePageHeader` from v1.68.0, instead of beside the search box. The search box gets the whole row. The desktop keeps the bell beside the search box and the tabs above the list.

## v1.68.0 - 2026-10-11

### On a phone, the calendar, orders and schedule are built for a phone

From the mobile demo the user approved ("都可以，开始改吧"); the
messages page went out separately in v1.67.0.

- **Shell.** The top bar is 44px, the page's name at 17px with no brand
  line, and on the right the page's own icon buttons. A page puts them
  there with `<MobilePageHeader>` (components/mobile-chrome.tsx), backed
  by a small store rather than portals: a portal held the bar it found
  at mount, and a bar re-created by hydration lost the buttons. The tab
  bar is 52px: Calendar, Messages (with its unread count), Orders,
  Schedule, More; Home moved into More. On phones Contact is a row in
  the More sheet, not a floating button over the bar. The same file has
  the shared pieces: a 36px icon button with a 40px hit area
  (`.hit-area`), the ⋯ action sheet, the round ＋ and the bottom card.
- **Calendar.** Two rows of toolbar become one 40px row (‹ Today ›, the
  count, Calendar | List); the month is the top bar's title; search and
  filters are its icons; prices, sync, bulk, subscribe, export, add car
  and the colour key are behind ⋯; new order and service record are ＋.
  The vehicle column is 62px (plate and model), rows 40px, eight 41px
  days, bars 22px with the name only. Prices start hidden on a phone.
  Tapping a trip opens a card: guest, status, source, car, plate and
  number, each handover's time, place and staff, the earnings
  (`totalPrice`, already getOrderNetEarning), and Message
  (/messages?order=), Assign pickup/return (opens the schedule's assign
  card) and Open order. The list view is a week strip with handover
  counts, the day's pickups and returns as 58px rows saying who is
  assigned, and the trips running through the day folded into one row.
  A new read-only /api/orders/[id]/handover gives the card its staff.
- **Orders.** Four desktop cards above the first order become a search
  field, a filter button and a row of filter chips; ＋ creates an
  offline order and ⋯ exports or starts selecting (checkboxes are hidden
  until then). Each order is three lines. Orders now sort by the next
  handover by default -- trips under way or about to start first,
  finished ones after -- on desktop too, with a toggle back to newest
  pickup; sorting by pickup put bookings a year out on the first screen.
- **Schedule.** Dragging does not work under a thumb, so each job to
  assign has an Assign button opening the staff list, each person with
  their count for that day and a warning when another of their jobs is
  within 90 minutes, and a switch to notify them. The task API takes an
  optional `notify: false` for that switch. A strip moves between
  overdue, today and the next days; each person's jobs are rows with a
  circle to tick done and ⋯ for subtask, edit and delete. The desktop
  board is unchanged.

## v1.67.0 - 2026-10-11

### On a phone, a guest conversation fills the screen and the list fits more

Part of the phone redesign agreed from the demo canvas; the calendar, orders, schedule and the bars around every page are the operations session's half.

- The list runs edge to edge with shorter rows (38px avatars, 14/13/11px type), so about nine conversations show instead of six. The "AI 消息模板" tab is hidden on a phone; a book button beside the search box leads there instead.
- A new "今天交接" filter lists the conversations whose trip is picked up or returned today.
- An open conversation covers the whole phone screen, bottom tabs included, as a chat app does; the page under it stops scrolling. Header and reply box stay put and only the messages scroll, on a desktop too, so the reply box is always at the bottom of the pane.
- The header is one row. "Turo 回复" is a smaller outlined button, and a "⋯" menu holds the word-for-word / summary switch and "标记已处理", which used to take a row each.
- The reply box is about 140px instead of 200: two-line box, quick templates as small chips, the four tools as icon and label on one line, a smaller "复制去 Turo".
- Small controls opt out of the global 44px touch floor with `tap-compact` and keep a 40px hit area with `hit-area`.
- `/messages?order=<order id>` opens that trip's conversation, for the calendar's order card.

## v1.66.0 - 2026-10-11

### Library entries can be limited to a pickup place

Some answers depend on where the trip starts rather than on the car: every pickup at YVR is in parkade P3, and keys wait at the office only for self-pickup there. `MessageTemplate.locations` (new, nullable) holds words the trip's pickup or return address must contain, any one and case-insensitive, such as "YVR" and "Grant McConachie". Entries are scoped the same way as by car and stage: a trip at another address, or with no address yet, never gets the entry.

The rule is applied in one place, `appliesTo` in `lib/message-knowledge.ts`. It drives the AI's library section, the composer's quick template chips (which used to offer "YVR 机场取车：停 P3" on non-airport trips) and the outside agent endpoint (`location` comes from the booking, or from a `location` parameter alongside `stage`). The library editor has a field for it, cards show it, and the "AI 会读到什么" preview takes a pickup address.

## v1.65.1 - 2026-10-11

### The help manual covers replying to guests and the AI message templates

- Follows the Messages redesign in v1.65.0. The Messages guide grows
  from one section to four: finding what needs a reply; replying (the
  box, Templates, Draft, Rewrite, Translate, and Copy & open Turo);
  the AI message templates page (new entry, suggestions from past
  replies, limiting an entry to cars, stages and dates, and the "what
  the AI reads" preview); and the new-entry form (the three kinds, how
  guests ask, placeholders, the pickup code never reaching the AI).
- The old picture's third mark pointed at a link the redesign removed;
  all four pictures are new, taken from local demo data. The library
  pictures need a few demo entries in the local database, and the AI
  tools only show when an AI key is set, so they were taken with a
  placeholder key and no AI call.

## v1.65.0 - 2026-10-11

### Replies are written as HostHub writes them, and the AI reads one message library

**The reply box.** One composer per conversation, as in HostHub: 模板 / 起草 / 改写 / 翻译 under the text, and 复制并去 Turo 发送, which copies the text and opens that trip's Turo conversation (TATO cannot send a Turo message). Draft writes a reply to the guest's latest message, and anything already typed steers it. Rewrite turns the host's shorthand (Chinese is fine) into a message. Translate puts what is typed into the guest's language. Up to four templates that fit the conversation (its car, its trip stage, not yet sent) sit above the box. Replies now follow the guest's language instead of always being English. The AI never sees the pickup code: the operator's browser fills `{{pickup_code}}` into whatever it writes, and placeholders still unfilled are named under the box.

**The AI message library (AI消息模板 tab, /messages/ai-templates).** A single library holds saved replies, facts and internal rules. Drafting, rewriting, the assistant and outside agents all read it. It extends `MessageTemplate`, so existing templates carry over, with new nullable or defaulted columns: `kind` (reply | fact | rule), `triggers` (how guests ask), `vehicleIds`, `stages` (before_pickup | during | after_return), `validUntil` and `aiEnabled`. The rules for what the AI may read are in `lib/message-knowledge.ts`, shared by the page and the server:
- Entries limited to some cars never reach another car's conversation, nor one whose car is unknown.
- Stage-limited entries need a trip at that stage.
- Expired or disabled entries are withheld.
- Rules are labelled as never to be repeated to a guest.
- Placeholders are filled from the trip, and what cannot be filled is marked as unknown.

Guests write English and entries are mostly Chinese, so retrieval does not depend on keyword overlap. Everything that applies is sent with its scope spelled out, and ranking only trims a library past the budget. The page shows exactly that text for any car and stage ("AI 会读到什么"). "从历史回复整理" proposes entries from past exchanges, taking answers only from the host's own replies. `GET /api/agent/message-templates` returns the structured fields and, given `reservationId` (or `vehicleId` and `stage`), the entries TATO's own AI would be given, filled from the trip, plus `promptBlock` and usage rules.

**Fixes.**
- Templates rendered on the server (the scheduled queue) printed times in UTC. They now use Vancouver time.
- Rewriting the draft route onto the shared context (`lib/guest-reply-prompt.ts`) also gave it the library.

## v1.64.1 - 2026-10-11

### The summary backlog shrinks instead of redoing the newest twelve

Enrichment picks rows with no `parsedAt` or no `summaryZh` column, but on success it wrote the Chinese summary only inside the `parsed` JSON, never into the column. Every run therefore re-extracted the same newest twelve messages, the backlog stayed at 400, and older messages never got a summary, with an AI call spent every fifteen minutes on work already done. This went unseen while extraction was failing outright. A successful extraction now writes the column too, falling back to the English summary so that no row stays pending forever.

## v1.64.0 - 2026-10-11

### The AI runs on OpenRouter, configured as HostHub is

TATO's AI calls go to OpenRouter when `OPENAI_API_KEY` is set. They default to DeepSeek V4.1 Flash with reasoning off, served only by DeepInfra or Together, no fallback to other hosts, and `data_collection: deny`, since guest messages carry names and dates. That covers translation, summaries, reply drafts, the assistant, order-note parsing and site ad copy. The settings are HostHub's, so both deployments read the same: `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_REASONING`, `OPENROUTER_PROVIDERS`, each optional with those defaults.

HostHub compared the two on twelve real tasks. DeepSeek V4.1 Flash came out equal or better than Kimi at about a thirteenth of the cost, and answered in about a second. On today's OpenRouter prices it is $0.14 / $0.42 per million tokens against Kimi k2.6's $0.65 / $3.41.

Without `OPENAI_API_KEY` the Moonshot settings work as before. When a reply wraps its JSON in a sentence, which DeepSeek does now and then with reasoning off, `kimiExtractJson` now takes the outermost object. `/api/assistant/diagnose` reports the provider and gives OpenRouter-specific hints.

## v1.63.4 - 2026-10-11

### Translation and summaries skip Kimi's reasoning pass

After v1.63.3 a long guest message still failed to translate with `timeout_60s`, and about one summary in six hit its 90s timeout. `kimi-k2.6` reasons before it answers by default, and translating a line or filling a JSON shape needs none of that. `kimiChat` takes `thinking: false`, sent as `thinking: {type: "disabled"}` only to the k2.5/k2.6 models that accept it, with temperature left to the server. If a model refuses with a 400, the call is retried once with reasoning on, as before. Translation and email extraction use it; assistant chat and reply drafts keep reasoning.

`kimi-k2.5`, which extraction used until v1.63.3, was retired from the Kimi platform on 2026-08-31.

## v1.63.3 - 2026-10-11

### Guest messages translate and summarise again

- **Summaries.** Email extraction ran on `kimi-k2.5`, which the Kimi account can no longer call ("Not found the model kimi-k2.5 or Permission denied"). Every enrichment run failed all 12 of its messages, and 400 guest messages were left without a summary or a Chinese summary, so the 摘要 view was empty. Extraction now defaults to `kimi-k2.6`, the chat model the assistant and translation already use. If the extraction model is unavailable again (retired, or a stale `KIMI_EXTRACTION_MODEL`), `kimiExtractJson` retries once on the chat model. The backlog fills newest first, 12 messages per enrichment run.
- **Word-for-word translation.** The messages page asked for a translation only when a message had a summary, although what it translates is the guest's own text. With extraction failing, no conversation was ever sent for translation. The guest's text alone now triggers it.

## v1.63.2 - 2026-10-10

### The /agent page is called API tokens, and the help manual describes it as it now is

- With the Turo reader gone (v1.63.1), /agent holds only API tokens, so
  its title follows: "API 令牌" / "API tokens" instead of "Turo reader".
- The help manual's API-token section no longer points at the removed
  "issue a token" button: it marks the read-only and read-write buttons
  and "copy curl", and says where tokens are revoked. Pictures retaken.

## v1.63.1 - 2026-10-10

### The Turo reader bookmark is gone

Removed at the user's request. The /agent page no longer offers the bookmark, its own token or the "read back" counts. It opens on the API section, where the list of every token, with its revoke button, now lives (it used to sit in the bookmark's token section). `lib/turo-bookmarklet.ts` is deleted.

Tokens issued for the bookmark carry only `messages:write`, a scope nothing else is issued alone with. `POST /api/agent/messages` and `GET /api/agent/reservations` now refuse such tokens (401 `BOOKMARK_RETIRED`), so a bookmark already in someone's browser stops working without each token being revoked by hand. Read-write API tokens also carry `read` and are unaffected; an AI agent records host replies through the same endpoint as before.

## v1.63.0 - 2026-10-10

### Settings regroup around what people come for; changing the login email takes a code sent to the new address

- The activity log and the trash left the sidebar for a Records card in
  settings: they are opened when something has gone wrong, not daily.
  Their URLs are unchanged; while on them the sidebar marks Settings,
  and each has a way back.
- Language and appearance are two small buttons at the foot of the
  sidebar beside Contact, and at the foot of More on a phone, each
  opening a short menu. The settings cards for them are gone, as are the
  "other account-controlled settings" list and the Turo reader entry.
  (The reader's own page, /agent, belongs to the sync session.)
- Login email and password share one Sign-in and security card. A new
  email now changes in two steps: the current password and the new
  address send a 6-digit code there, and only that code changes it. The
  code is bound to the account that asked (purpose
  `email_change:<userId>`), lasts 10 minutes, and takes 5 tries.
  Locally, with no mail service, the code is printed to the server log.
- iPhone home screen and the Android app are one Install the app card.
  The three iPhone steps each have a drawing of the screen they happen
  on, the thing to tap ringed in blue; the drawings are markup, so they
  follow the interface language.
- The Android shell (APK 1.63.0, code 74, same signing key) hands an
  APK link to the phone's default browser instead of downloading it in
  the app. Not a plain VIEW intent: the app claims tatocar.co links, so
  it would get the URL back; it asks which browser opens other sites and
  addresses that one. Tried on an emulator: the app passed the APK URL to
  Chrome. Shells already installed keep downloading in-app until updated.
- The workspace's revenue-split defaults moved from settings to the
  owner page, under that owner's fee sharing, as "Default revenue split"
  (account owner only). Saving returns to that owner's page.
- Help: the activity log and trash guides are sections of Account
  Settings now; the owner guide covers the default split.

## v1.62.0 - 2026-10-10

### A trip's statement takes charges added by hand and its own commission, and every total counts the corrections

- A + beside Money in, Taken off and Other charges adds a charge to the
  trip: a name and an amount, signed by the heading it sits under. It
  edits and deletes like any line and carries the owner tick (ticked by
  default). Income and deductions added this way are part of the trip's
  earnings, so they move the net, the owner's revenue and the dashboard;
  other charges come off the net like the cleaning fee and, when ticked,
  reach the owner's ledger as one "Expense reimbursement" line named
  after them. They are stored in `OrderLedgerAdjustment` under
  `__custom:<section>:<id>` with a new nullable `label` column.
- Other charges list the owner's commission, on cars with an owner. The
  percentage and the amount both edit, for this trip only, and either
  replaces the other; an amount reads back as the rate it comes to.
  The commission comes out of the owner's share, not off the trip's net:
  it is the company's income from the owner, and taking it off the net
  would count it as a cost. The ledger's commission line follows.
- The grey note under the owner's share is gone.
- The dashboard's monthly net earnings and the owner page's net-earning
  calculator now count each trip as its statement shows it: amounts
  typed over the CSV, charges added by hand, and lines ticked in or out
  of the owner's share on a single trip. One function,
  `correctedNetEarning`, gives a trip's earnings to the dashboard, the
  owner page, the order panel and the ledger sync.
- Amount and rate fields select their contents when opened, so typing
  replaces the old figure.

## v1.61.0 - 2026-10-10

### Every amount on a trip's statement edits in place, and ticks say what counts toward the owner's share

- A pencil left of each amount changes it. A CSV line typed over is kept
  in a new table, `OrderLedgerAdjustment`, not on the order: the Turo CSV
  is re-imported daily and rewrites the order's amounts, and these must
  survive it. The trip's earnings become Turo's figure plus the
  corrections' difference (Turo's `Total earnings` is the sum of the
  columns). A changed amount is underlined, with the CSV's on hover, and
  can go back to it. The sign is the line's, so a discount typed as 3.31
  stays a deduction.
- On a trip whose car has an owner, a tick right of each amount says
  whether that line counts toward the owner's share. The default is the
  owner's own fee rules; a tick changed on the trip applies to that trip
  only and is stored only where it differs, so a later rule change still
  reaches every trip nobody ticked. Unticking the cleaning fee leaves it
  off the owner on that trip; unticking a trip with no CSV row keeps all
  of it with the company. Rent can be unticked too.
- Below the net income, "Owner's share": the ticked amounts less
  commission and the cleaning fee, which is what the trip puts on the
  owner's statement. It comes from `planOrderOwnerShare`, split out of
  `syncOrderOwnerLedger` -- the sync now writes what that function plans
  -- so the panel cannot show a figure the statement would not. Saving a
  change on a trip already shared resyncs its ledger rows; the owner
  ledger's breakdown applies the same corrections.
- Kept fees are now read over every CSV column, Trip price included; the
  owner-level rules never reach it, so only a trip's own tick moves it.
  Resyncing every shared trip on the local data reproduced all existing
  ledger rows exactly.
- The dashboard's monthly figures still use Turo's reported earnings.

## v1.60.1 - 2026-10-10

### A trip's statement takes the cleaning fee off, under "Other charges", with one total

- The cleaning fee now comes off the net income, in its own section below
  the deductions, "Other charges": charges that do not come from Turo.
  It edits on its own line (with the date it takes effect, as before).
- Money in and Taken off lost their subtotals. Two more totals beside the
  net read as rival answers to what the trip made; the net is the one.
- The net is now worked out from the lines, so its row no longer edits.
  An offline order's price, or a Turo trip's earnings before its CSV
  arrives, is the one income line and edits there. With no known amount
  the net shows a dash rather than the cleaning fee alone as a loss.

## v1.60.0 - 2026-10-10

### The help manual shows every dialog and sub-page, with numbered marks on what to press

The first manual had one screenshot per sidebar page and described only
the page itself; the dialogs, menus and sub-pages most of the work happens
in -- an owner's terms and ledger, the eleven direct-booking tabs, the
calendar's trip panel, staff pay -- were not in it. It now has 67
sections across the 22 pages, each with its own picture, in both
languages.

- Each picture has red numbered boxes on what its steps say to press, and
  the steps carry the same numbers. The boxes are drawn by the page over
  the picture, not burnt in, so they stay sharp in the enlarged view.
- The pictures and their marks come from one list,
  `app/(admin)/help/shots/`: the page to open, what to click first, and
  the elements to mark. `scripts/capture-help-screenshots.ts` opens each
  in both languages against local demo data, measures the marked elements
  and writes their boxes to `marks.json`, so a retake after a redesign
  moves the marks with the buttons. Pictures are trimmed to what the page
  draws.
- `check:help` also checks that every section's picture exists in both
  languages, that no mark points past its section's last step, and that
  the two languages have the same sections and step counts.
- The calendar's new-order, month-view, recurring-order and feed dialogs,
  the vehicle editor, the staff-schedule dialogs and quick reimbursement
  now say `role="dialog"`, which screen readers needed and the capture
  script finds dialogs by.

### A trip's accounting reads as a statement

The accounting box showed the earnings, the cleaning fee and a two-column
grid of the CSV's charges with mixed signs, so checking a trip against
Turo's receipt meant adding across columns. It now reads top to bottom:
money in (rent, boost, delivery…), money taken off (discounts, sales
tax…), each with a subtotal, and the net income on its own line at the
bottom, editable in place. Charge names read in the viewer's language,
with Turo's column name on hover.

- Sales tax is withheld by Turo and stored negative in the export; the old
  grid printed it without its minus, as if it were income. Each line now
  keeps its real sign, so the column adds up to the net.
- Whatever the listed charges do not explain of the net (an edited net, a
  Turo adjustment) shows as one "Other Turo adjustments" line.
- The cleaning fee sits apart, marked as charged to the owner and outside
  the net income.

## v1.59.2 - 2026-10-09

### Pickup-prep alerts say each gap once; overdue tasks read in English

- A pickup-prep alert listed what was missing in its title and again in its body, so a one-gap alert read the same line twice. The title now says whose pickup is not ready, and only the body lists the gaps. The title wording changed, so prep alerts already acknowledged surface once more; they only cover the next three days.
- On an English screen, overdue staff tasks began with the Chinese kind TATO writes into return-task titles ("还车 · SD101B · …"). That leading word now reads Return (or Pickup). Titles a person typed are shown as typed.

## v1.59.1 - 2026-10-09

### Assistant alerts follow the viewer's language

Alerts were written in Chinese when the scan raised them and stored that way, so on an English screen the cards had English labels around Chinese text. Each detector now writes the alert in English too (`AssistantAlert.titleEn` / `bodyEn`, new nullable columns), and the assistant page and alerts API show the viewer's language: English, Simplified, or Traditional converted from the Simplified. Existing alerts get their English on the next scan without losing "Got it", because only a change to the Chinese text re-surfaces an alert. The email digest and the assistant's own context stay in Chinese.

## v1.59.0 - 2026-10-09

### A help manual, one guide per page

New hosts asked the same "how do I…" questions, and the answers lived
nowhere in the product. /help (last in the sidebar, under the settings)
has a guide for each of the 22 sidebar pages: what the page is for, a
screenshot of it, numbered steps quoting the page's own button labels,
and the rules the screen does not say (a Turo trip has no amount until
its CSV is imported, overlapping trips save and turn red, the cleaning
fee has a start date). The open guide is in the address
(`/help?page=calendar`), a member sees guides only for pages they can
open, and questions go through the Contact button the app already has.

- The guides live in `app/(admin)/help/guides/{zh,en}.ts`, not in the
  app-wide messages: those ship to every page's browser bundle, and the
  guides are only read on /help, which the server renders. zh-Hant is
  converted from the Simplified text on the server with the same
  converter the generated messages use.
- Screenshots (`public/help/pages/{zh,en}/<page>.jpg`, both Chinese
  locales share the Chinese set) are of local demo data, never
  production, whose pages show renters' names and phones. The sidebar
  is cropped off, and notices only a server without production keys
  shows are hidden. `scripts/capture-help-screenshots.cjs` retakes them.
- E-sign Contracts is Chinese-only for now, so its English guide quotes
  the Chinese button labels.
- CI checks every sidebar page has a guide in both languages and both
  screenshots (`npm run check:help`).

## v1.58.0 - 2026-10-08

### The calendar and the order panel say where things stand at a glance

**Order panel.** The header is one line of chips: source, where the trip
stands against the clock ("pick-up tomorrow 19:00", "on trip, 3 days
left", "ended 2 days ago", amber when a handover is today), an overlap
chip, and the owner with their sync state -- replacing a status word, an
owner line reading "-" and a bold sentence that read like an error on
every trip of a car with no owner. The trip is one card: pick-up, length,
return, with the times as the largest type, and one place line when the
car comes back where it left (editing it moves both). A note sits under
the trip in amber, where a handover instruction is seen. Empty optional
fields -- phone, deposit, payment method, contract number, cleaning fee,
notes -- are a row of Add chips instead of blank boxes; a Turo trip's
earnings say "shows after the CSV import" instead of standing empty; an
order with no files shows one line instead of two empty boxes. The
panel's copy moved into `messages/order-detail.ts`, so zh-Hant gets
Traditional Chinese -- it was reading the panel in English.

**Calendar.** A line marks now, to the minute, and today's column says
so in words; both move with the clock, where today used to stay frozen
at whatever day the tab was opened. Trips that are over are faded. Two
trips on one car less than six hours apart get a turnaround marker at
the junction. A legend says what the colours mean, and the row under the
pointer lights its plate.

**Fixed:**
- The owner share link's calendar showed no trips. Without
  `loadedChunkIndexes` it fell through to a default `[]`, new every
  render: every order was dropped as outside a covered chunk, and the
  memo, the reset effect and the render looped on failing fetches.
- Bars sat an hour off after a clock change: positions divided elapsed
  milliseconds by 24h, but columns are local days. From 1 November every
  bar was an hour right and a handover after 23:00 drew in the next
  day. `columnPosition` (lib/calendar-window) counts local days; the
  month view uses it too.
- Escape while editing a field closed the whole order panel.
- Changing the column width -- the zoom slider, turning a phone, or
  crossing the phone breakpoint -- kept the scroll pixel and moved the
  date (1440px to 375px jumped from October to January).
- The month view's Earlier/Later always failed: it fetched a year of the
  whole fleet and the next step passed the 420-day cap. It now asks the
  orders route for one car (`vehicleId`), which allows a wider window.
  Clicking a trip months away there did nothing; it opens now.
- A chunk response from before a refresh could overwrite the fresh one,
  and every scroll re-requested chunks already in flight.
- Saving a field flashed the panel back to the pre-save values.
- Cancelled, note and service strips ran across the day prices.
- Escape closing a menu or dialog in bulk mode also dropped bulk mode.
- The search summary counted every trip on the remaining rows, and ten
  off-screen days either side; it counts the matches on screen.
- Viewers get a read-only calendar instead of buttons whose saves are
  refused; members limited to some cars no longer see search across all
  history, notes, recurring orders, feeds, bulk sync or Add vehicle,
  each of which the server refuses them.
- zh-Hant weekday names and month titles in the calendar were English.

## v1.57.4 - 2026-10-08

### A Turo trip's receipt is one tap from its detail panel

The order detail panel gains a "View Turo receipt" button, left of "View on
Turo", that opens the reservation's receipt page on turo.com -- the fee
breakdown an operator checks when an owner's net looks off. It appears only
on Turo trips with a numeric reservation id, like the trip link. The receipt
uses the `/ca/en/.../receipt` form copied from Turo, the one known to open on
this account; the trip and messages links keep `/us/en`.

## v1.57.3 - 2026-10-08

### Turo-sync and message screens read in dark mode; search boxes stay empty; push without pulling

- **Dark mode.** The import, template, rules and alert-settings dialogs dim the page with a fixed black instead of `var(--ink)`, which turns light in dark mode. The assistant's alert cards use the theme's warning and danger colours, not translucent Tailwind tints the dark overrides did not reach, so their text is readable. The Gmail inbox's "needs reply" badge gets the same fix.
- **Search boxes.** The messages page and template search boxes use `SEARCH_FIELD_PROPS`, so password managers stop filling them with the sign-in email.
- **CLAUDE.md: push without pulling when not behind.** In the shared working tree, `pull --rebase --autostash` stashes every session's uncommitted work. On 2026-10-07 one aborted halfway and left `.git/rebase-merge` blocking everyone. Sessions now `git fetch` and pull only when `HEAD..origin/main` is non-empty.

## v1.57.2 - 2026-10-08

### Translucent tints read in dark mode

Dark mode remaps the light amber, emerald, rose and sky tints by exact
class name (`.bg-amber-50`), so the translucent forms -- `bg-rose-50/70`,
`bg-amber-50/50`, `border-amber-200/70` -- kept their cream backgrounds
behind text that dark mode had already turned light, and were nearly
unreadable. They now map to the same dark warn/ok/bad surfaces and
borders, in both the explicit dark theme and the system one. The rules
match a class only at the start of the attribute or after a space, so
variant forms such as `hover:bg-amber-50/50` are left alone rather than
painted permanently.

## v1.57.1 - 2026-10-08

### The booking and contracts admin reads in dark mode

Dark mode (v1.57.0) recolours through CSS variables and a few class
overrides, but twenty of this area's primary buttons set their colours in
an inline style -- `backgroundColor: var(--ink)` with white text -- which
no stylesheet rule can override: in dark mode `--ink` turns near-white and
the buttons became white on white. Their text now uses `var(--surface)`,
white in light mode as before and dark on the light button in dark mode.
Fixed light warning and error boxes (payouts, contracts, coupon chips, the
save bar's unsaved state) and the contracts page's blue links now use the
theme's variables, and dynamic prices on the calendar are drawn in the
brand colour instead of sky-700 (the price toggle's hint says purple now).
The deposits and fleet-table search boxes take `SEARCH_FIELD_PROPS`, so
password managers stop filling them. Checked with a contrast pass on nine
pages in dark mode: nothing under 3:1.

## v1.57.0 - 2026-10-08

### Bulk actions, first-run checklist, English error pages, quieter search boxes, and an optional dark mode

- **Bulk actions on orders.** Every row in the order list can be ticked, and "select all on this page" sits above the list. A bar fixed to the bottom of the screen, above the phone's tab bar, offers several actions. Sync to owners runs the same sync as the calendar's. Mark paid and mark unpaid show only when hand-entered orders are picked, the only ones settled here. Delete runs each order through the panel's own delete, so a paid site booking is refused and counted rather than cancelled.
- **Bulk restore in the trash.** The trash gets the same selection and bar, with Restore.
- **First-run checklist.** The account owner's dashboard lists six steps, each read from the account's own data and linked to where it is done: cars, Turo trips, owners, terms, a shared statement, team. It disappears when all six are done and can be hidden sooner on a browser.
- **iPhone home-screen guide.** Account settings explains how to add TATO to the iPhone home screen in three steps, with the share-sheet icons. It notices when TATO is already running from the home screen, or open in a browser that cannot add it.
- **Error and 404 pages in three languages.** The error, crash and 404 pages follow the admin's language (Simplified, Traditional or English). They were Chinese only.
- **Search boxes are left alone by password managers.** `SEARCH_FIELD_PROPS` (`lib/search-field-props.ts`) opts a field out of 1Password, LastPass, Bitwarden and the browser's own autofill. It is applied to the order, vehicle, owner, calendar, photo, document, staff and team searches.
- **Top bar colours on phones.** The browser's bar is now white like the top bar under it, and the iPhone status bar uses dark icons, which used to be white icons on a white bar. The shell sizes to `dvh`, so it does not jump as Safari's toolbar shows and hides.
- **Dark mode, opt-in.** Account settings → Appearance offers Light (the default, unchanged), Dark, or Match phone. The choice is kept in a cookie and read by the root layout, so the first paint is right, and it never applies to the public rental site.
  - Colour tokens carry most of it. `globals.css` also maps colour written straight into components: white cards, the calendar's warm whites and weekend stripes, ink chips with white text, and pale amber, green, red and blue notices.
  - The calendar's weekend colour is now a variable.
  - A few panels may still show light patches, which the setting says.

## v1.56.2 - 2026-10-08

### A kept fee is grossed up at the plan its own trip ran on

A car's Turo plan can change, and the export has no plan column. Reservation 61569129 shows the problem. XD361J ran it on the 65% plan in September and is on 75% now, so its $3.67 boost payout was grossed up at 75% to $4.89 instead of the $5.65 the guest paid. The owner was left with $60.03 instead of $59.27.

- **How the plan is read.** Each trip's plan now comes from its own export row (`inferTripPlanPercent`). "Sales tax" is the 12% GST+PST on Turo's fee, so the fee is the tax ÷ 0.12. Delivery and extras account for a flat 10% of the fee. The rest is the plan's cut of the trip-priced charges, which gives plan = payout ÷ (payout + fee).
- **Snapping.** The result is snapped to Turo's plans (60–90) and only trusted within two points of one. Otherwise the car's own setting is used, then 75%.
- **Checked against both receipts.** 61326853 and 61569129 both read back as 65%, and the owner comes to $46.98 and $59.27, matching the split sheets.

## v1.56.1 - 2026-10-08

### The new-car list says the Turo plan % is still blank

Neither the Turo CSV nor its mail says which plan a car is on, so a car created by import has no `turoPlanPercent`, and owner payouts that convert Boost, discounts or extra distance back to the guest's price assume 75% until someone fills it in. The CSV import's new-car confirmation now says so, and where to set it (车辆编辑 → Turo 计划比例 %).

## v1.56.0 - 2026-10-08

### Kept fees can come off an owner's revenue at the price the guest paid

Turo's export records each charge after Turo's cut. An $80 delivery fee on reservation 61326853 arrived as $72, so a company keeping it took $72 off the owner, and the owner's revenue came to $54.98. The owner split sheets take the $80 the guest paid, and come to $46.98. In that version Turo's cut on the delivery stays with the trip's revenue, the owner's, rather than the company absorbing it.

- **A choice per owner.** "公司留下的费用怎么扣" on the owner's fee-sharing panel offers two options. 按客人付的价格 turns each kept fee back into what the guest paid: Delivery and Extras ÷0.9, which is Turo's flat 10%. Boost, every discount, Excess distance, Additional usage and the Late fee are divided by the car's plan. Reimbursements, airport fees, other penalties and sales tax pass through unchanged. 按 Turo 到账金额 keeps the previous behaviour. An owner with nothing set stays on the payout amount, so no workspace changes until it chooses.
- **Use this for every owner** sets the same basis on all owners at once and recalculates their statements. It asks for confirmation on the page first.
- **The car's Turo plan.** Vehicles gain "Turo 计划比例 %", the share of the trip the host keeps (65, 75, 90…). It is used only to gross up plan-priced fees, and a blank reads as 75. A form that does not carry the field leaves a plan already set alone.
- **Checking the numbers.** The owner page's net-earning calculator follows the basis chosen. The admin ledger's breakdown shows "到账 72.00，按客人价扣" beside each fee deducted at the guest's price.

## v1.55.0 - 2026-10-07

### Dashboard: recently viewed orders, a folded activity list, return locations

- **Recently viewed.** A panel above Today lists the last three orders you opened, from the dashboard, the calendar or an order's page. It is kept per person on the server (`OrderView`, `lib/recent-orders.ts`), so it follows you from laptop to phone. Clicks are sent with `navigator.sendBeacon` and never hold the click up. A member limited to some cars only ever sees theirs.
- **Recent actions** is folded by default, with the latest action shown on the closed row.
- **Return locations.** A return without its own location shows the pickup's, since a Turo trip ends where it started unless arranged otherwise. Orders made from Turo's booking email only ever recorded the pickup spot. The parsing itself is the Turo-sync session's to fix.

### Calendar: a tighter order panel, a Turo link, service records, a fixed car calendar

- **The order panel is about half as tall on a phone.** The summary cards that repeated fields shown again below are gone. The owner and sharing state moved into the header. Fields sit two to a row on the narrowest phone, and take the full row only when long or being edited. Spacing, notes and the fee breakdown were tightened.
- **查看Turo订单** sits left of the owner-share button on Turo trips and opens the reservation on turo.com.
- **Service records.** 新建维修记录, next to the New menu and in the day-selection bar, records a repair, service, odometer reading or other work: a car, a run of days, mileage, cost and a description. It is drawn as a yellow label at the foot of the car's row, over a pale yellow wash across those days. The trips are drawn on top of the wash, so a car in the shop during a booking shows both. Tap the label to edit or delete it. Records are whole days, like calendar notes, and are archived rather than deleted (`VehicleServiceRecord`, `/api/calendar/service-records`). A member limited to some cars gets only theirs.
- **A car's own calendar draws trips as continuous bars.** Each trip was a chip in every day it touched, so it looked cut at each date. Bars now run from the pickup hour to the return hour, break only at the end of a week or month, take lanes when they overlap, and use the main calendar's colours.

### The order page shows the trip's whole Turo CSV row

The order page now shows, below the trip's facts, every column Turo's CSV had for the trip. The component (`components/turo-csv-fields.tsx`) and the choice of which columns to hide are the Turo-sync session's; this page only places it.

### Waiting is visible everywhere

- **Server waits.** On every admin page, any wait on the server — an API call, a save (server actions included), an import or an export — shows a bar along the top after 300ms. A change still going after 5 seconds adds "还在处理，请稍候，不要刷新页面…". Reloading or closing the page while a change is in flight asks first. This works by watching `fetch` in `components/activity-indicator.tsx`, so pages from every session are covered without changes. Background polling is ignored.
- **Page changes.** Navigation keeps its own single bar, which now waits 300ms before showing. Every main page has a placeholder shaped like the page instead of one shared dashboard shape.

### Interface polish

- **Stay signed in while in use.** The session's seven days now restart when it is used, at most every six hours. The app's own minute-by-minute session check counts, so an app left open stays signed in. Signing out is never renewed.
- **The mobile top bar names the page** you are on. A sub-page shows its section's name.
- **"More" is a bottom sheet** with a drag handle, grouped as in the sidebar, in two columns of tiles. Pull it down, tap outside or press Escape to close it.
- **One back link and one close button** replace three hand-typed "←" styles.
- **"?" hints** draw above the page, so a card no longer clips them, and stay on screen.
- **Searchable dropdowns** work from the keyboard: arrows, Home/End and Enter, which picks the highlighted row and never submits the form. Their search box is ignored by password managers.

## v1.54.0 - 2026-10-07

### CSV import asks for the account and confirms new cars; long waits show progress

- **No column mapping.** The imports page no longer asks which column is which. Turo's export has the same columns every time and the header guess has read every real one; a file it cannot read is refused with the column it lacks ("not a Turo earnings export"). Nothing is lost by not choosing: every column of every row is already kept on its order (`sourceMetadata.rawRow`).
- **Every CSV column on the order.** A new Turo CSV panel (`components/turo-csv-fields.tsx`) shows an order's whole CSV row, empty fields left out. 选择字段 hides columns for every order in the workspace (`TuroCsvDisplaySetting`, a new table). Members who are view-only or limited to some cars see the fields but cannot change the choice. 运营 mounts it on the order page.
- **File, account, import.** After the file, the page asks which Turo account it came from, every time and with no default, because defaulting to the main account is how a co-hosted car ends up filed under the wrong account. 开始导入 first asks the server which cars are new and lists them with their trip counts, all ticked, capped at the plan's free slots. Only the ticked cars are created; "don't add cars" imports the rest. The 自动创建缺失车辆 checkbox is gone. The dashboard's quick import asks for the account too, instead of reusing the last one.
- **The new-car list matches what import can create.** A row with no plate candidate was counted as a new car (and in the billing projection) and then failed to create. Such rows are no longer counted.
- **Progress on long waits.** CSV import, quick import and Gmail sync show their steps, a moving bar and seconds elapsed, and ask before the page is left mid-import. The assistant's reply and message drafts show typing dots with a clock, and buttons spin while busy (`components/turo-task-progress.tsx`).
- **Pickup and return locations from mail.** The booking mail names the place in one sentence ("…with your Lexus NX at 8888 No. 3 Rd., Richmond is booked from…"). The parser stopped at the first full stop, so addresses with "No.", "St." or "Ave." were lost. It now reads to "is booked". Mail-created orders and pending orders assigned by hand now also get a return location (the same place, which the CSV's own column replaces). Orders missing either location are filled from mail on the next Gmail sync, never overwritten.

## v1.53.3 - 2026-10-07

### Waits on the booking pages show they are waits

A wait with nothing moving reads as a page that has stopped, and gets
reloaded or tapped again. A small spinner (`components/booking-spinner.tsx`)
now goes with the "working" word on every long action of the site and its
admin pages. On the renter's side, which has no admin shell: the pay
button stays disabled through the redirect to Stripe ("Opening secure
payment…") -- it used to come back to life during the second or two
Stripe takes to load -- and a network failure there now says so; links
between a site's pages show a thin bar in the site's colour until the next
page arrives (`site-route-progress`, listening in the capture phase since
Next's Link cancels the click); the signing page spins while it loads and
while each PDF page paints; change requests and check-in photo uploads
spin on the button pressed. In the admin: approve/decline say which and
stay disabled through the reload that follows; deposit, cancellation,
extra-day and mileage charges spin only the button pressed; Stripe
Connect, dynamic pricing, ad rewrites and the contracts page spin too.

## v1.53.2 - 2026-10-07

### The rental site's actions check their own section

Server actions are addressed by a global id, and the page-access check
looks at the request path -- so a member given only the orders page could
post the site's or the pricing rules' action to /orders and have it run.
Each of the site's actions now names its section with
`requireSectionContext` (v1.52.0): the site, email template, booking rules,
locations, a car's booking settings, agreement clauses, coupons and extras
under "/direct-booking", and the six Stripe Connect actions under
"/payouts" (owner only). Members limited to some cars cannot reach them.
Checked locally: the owner still saves; a member with only "/orders"
posting the booking-rules action to /orders is refused with ACCESS_DENIED
and nothing changes.

## v1.53.1 - 2026-10-06

### Turo-sync and message actions check their own section

Follows v1.53.0, which moved the operations actions over: a server action is reachable from any page, so checking the page it was posted from let a member allowed only some pages run actions from others with a hand-made request.

- Saving the Turo sync settings needs 导入. Assigning or dismissing a pending Turo order needs 订单, where that panel lives; members limited to some cars are refused, because pending orders belong to the whole fleet.
- Saving or deleting a message template needs 消息.
- The sync, message and assistant API routes already checked the route's own path, so they are unchanged.

## v1.53.0 - 2026-10-06

### A team member can be limited to some cars

The team form has a new choice, 能看哪些车: the whole fleet, or only the cars ticked. It is for a partner who co-owns a few cars, or staff who run a few, and should see nothing else.

- **What a car-limited member sees.** Only the per-car pages: calendar, orders, vehicles, photos and documents. Each page shows only their cars, as do its filters, the order export, the photo ZIP and the order reader's car matching. Pages that add up the whole fleet (dashboard, owners, messages, the site, staff schedule, invoices and the rest) stay closed even if ticked, because filtering each of them by car was not worth the risk of one leaking. Their sidebar shows only what they can open.
- **What they can change.** An admin limited to some cars can create, edit, cancel and delete orders on their cars, edit their cars, and record payments on their cars' orders. They cannot add or delete a car, or move an order onto a car that is not theirs. Calendar notes and calendar search are not open to them yet. A view-only member limited to some cars only looks.
- **Enforcement.** A path naming one order or car (`/orders/<id>`, `/api/orders/<id>/…`, `/api/vehicles/<id>/…`) is checked against the member's cars where the signed-in user is looked up (`lib/auth.ts`). Inside their pages, an API is open to them only if it is on a short list of routes that filter by car (`lib/access.ts`), so an endpoint added later starts closed to them. A server action is open to them only if it says it checks their cars (`requireSectionContext(section, { scopeAware: true })`).
- **Server actions name their own section.** The operations actions (owners, vehicles, orders, share links) now check the section they belong to, rather than the page they were posted from, since a hand-made request can choose the page. This also closes that gap for admins limited to some pages. The site and Turo-sync actions will follow in their own sessions.
- Invitations carry the cars, and so does an account made from one. A list naming none of the workspace's cars is refused rather than widened to the whole fleet. Nothing changes for existing accounts.

## v1.52.0 - 2026-10-06

### Team members sign in with their own accounts

Account settings has a new Team card, which only the account's owner can see. The owner can add partners and staff with their own sign-in.

- **Adding someone.** Enter a name and email, choose a role, and tick the pages they can open. Then either email an invitation, so they set their own password through a link valid for 7 days, or set a password now and pass it on. An invitation whose email cannot be sent shows its link to copy. Members can be changed or removed, and invitations withdrawn. The owner can never be changed or removed from here.
- **Roles.** Admin sees and changes everything on the pages ticked. View only sees the pages ticked and changes nothing, apart from their own account settings. The team, buying quota, payouts, the Stripe payout binding and the owner revenue-split policy stay with the owner.
- **Pages.** Pages are the sidebar's own entries, and each covers its sub-pages and the APIs it calls (`lib/access.ts`). A page that is not ticked is missing from the sidebar and the bottom tabs. Opening it directly lands on a "no access" page, and its APIs answer 401.
- **Enforcement.** Access is checked once, where the signed-in user is looked up (`lib/auth.ts`), so every route and form follows it. Middleware stamps each request with its path and method, replacing any client-supplied value. Members inherit the inviter's billing exemption. Every existing account is an owner, and nothing changes for them.

## v1.51.0 - 2026-10-06

### An offline order can be filled from a pasted message

The create-offline-order form has a "从消息填写" box. Paste a guest's WeChat or text message and press Read. The AI (`lib/kimi.ts`) reads out the guest, phone, car, pick-up and return times, total, deposit, payment method, places and notes. The results are listed first. "Fill the form" puts them into the fields, and nothing is saved until Create is pressed.

- **The car is never guessed.** A plate in the message decides the car. A model alone selects a car only when exactly one car in the fleet fits it, and a year can narrow that down. Otherwise the candidates are flagged and the car is left for you to choose.
- **Dates are read against today in Vancouver**, so "tomorrow", "next Friday" and "10/12" resolve. A daily rate times the number of days gives the total.
- The form became a client component so it can be refilled. Its fields and the action it submits to are unchanged.

## v1.50.0 - 2026-10-06

### Invoices and receipts

A new page under 账务, 发票和收据, is for billing anything outside Turo and the rental site: an offline rental, a damage charge, a deposit kept.

- **Writing one.** An invoice or receipt has a recipient (name, email, phone, address), an issue date, and a due date or a paid date. Lines have a description, quantity, unit price and tax rate. A discount, amount paid, notes and terms are optional. Totals update as you type, and the server recomputes them on save with the same function (`lib/invoice-math.ts`), so the preview and the saved figures match. The discount applies after tax and cannot take the total below zero.
- **Numbers.** Numbers run per type and year, for example INV-2026-0001 and REC-2026-0001. A collision between two simultaneous saves takes the next number.
- **Status.** The statuses are Draft, Sent, Paid and Void. A receipt, or an invoice marked paid, counts as paid in full unless an amount is given. A sent invoice past its due date shows as overdue, and the page totals what is outstanding. Void keeps the record and its number.
- **Print and email.** Print opens the document alone on a page, ready for the browser's Save as PDF. Email sends the same document in the message body, with an optional note, in Chinese or English. Replies go to the admin who sent it, and a draft becomes Sent. User text is escaped everywhere it is rendered.

## v1.49.0 - 2026-10-06

### Photos and documents download as one ZIP

"打包下载 ZIP" on the photos and documents pages downloads everything the current car filter and search show.

- **Folders.** Files are grouped by plate, then by trip (pick-up date on the fleet's clock, plus the guest's name). A car's own files go in a vehicle-files folder. Files with the same name in one folder are numbered.
- **Built in the browser.** The server only lists the files (`/api/exports/attachments`). The browser fetches each one through the route the page already links to, so the same access check applies, and zips them without recompressing; photos and videos are already compressed. The button shows progress. Archives over 1.5 GB ask before starting. A file that fails to download is listed in `_failed.txt` and does not sink the archive.
- **Fix.** The photos and documents pages built their filter with two `OR` keys, so choosing a car dropped the "attached to a trip or a car" condition. Both pages and the ZIP now share one filter (`lib/attachment-list.ts`).

## v1.48.0 - 2026-10-06

### All of a trip's photos behind one link

"分享全部照片" in an order's attachments creates one link, `/trip-photos/…`, that opens every photo and video of that trip without signing in. It is meant for an adjuster, the renter or the car's owner. The page shows the car, the trip dates and the pictures, and nothing about the renter or the money. It reads the photos live, so pictures added later appear on it and deleted ones disappear.

- Asking again returns the same link, so links already sent keep working. "取消分享全部照片" revokes it, and every copy stops working at once.
- The 256-bit token is the only authorisation. A wrong token, a revoked token and a deleted order all return the same 404. A photo is served only if it belongs to that trip. The page is marked noindex.
- Sharing a single file works as before.

## v1.47.0 - 2026-10-06

### The orders list totals what a filter selects, exports it, and marks hand-entered orders paid in bulk

- **Totals.** With a date range set, a box above the list totals every matching order, not only the page on screen, and leaves out cancelled orders. It shows the number of orders, earnings, each tax by name (GST and PST from site bookings, and Turo's sales tax), and what has been received and is still to collect on hand-entered orders.
- **Export to Excel.** Exports every order that matches the current filters and search, with dates, car, owner, guest, source, status, earnings, tax, received, to-collect, payment method, contract and reservation number. Money columns are number cells. The page and the export share one filter implementation (`lib/orders-list.ts`), and both exports share one workbook writer (`lib/spreadsheet-xml.ts`).
- **Paid / unpaid in bulk.** Hand-entered orders have a checkbox and a "paid in full" or "to collect" pill. Selected orders can be marked paid: open instalments are marked received today, and any remaining shortfall is recorded as one more payment. They can also be marked unpaid: payments go back to expected and the rows are kept. Turo trips and rental-site bookings are skipped, because Turo and Stripe settle those.

## v1.46.0 - 2026-10-06

### Owner ledgers take recurring charges, and the owner can be told their statement is ready

- **Recurring charges.** A reimbursement added to an owner's ledger can repeat every month or every week. Common examples are insurance, parking, GPS, a loan or lease, and plates, and these are offered as one-tap notes. The charge entered is the first occurrence, and one more is written each period until the rule is stopped. A start date in the past fills in the missed periods straight away; a future start date waits for its day. A monthly charge that starts on the 31st falls on the last day of shorter months and returns to the 31st afterwards.
- **When charges are written.** A daily run writes them (`.github/workflows/owner-recurring-expenses.yml`). Opening the owners list, an owner's ledger or the owner's share link also writes anything due. Each row's id is fixed per rule and day, so overlapping runs never write a period twice, and this needs no new unique index.
- **Stopping.** The ledger lists its recurring charges with the next date and a Stop button. Rows written by a rule are tagged as recurring. Deleting any one of them also stops the rule, and the delete confirmation says so.
- **Statement email.** "通知车主对账单已出" on the owner's ledger emails the owner a link to their read-only ledger, with an optional note, in Chinese or English. The email contains no amounts. A share link is created if the owner has none, an existing one is kept, and expired or revoked links are not reused. Replies go to the admin who sent it.

## v1.45.0 - 2026-10-06

### Same-day turnarounds are flagged, and a job can carry a guest complaint

- **Out again the same day.** A return task, or any open task on a car, whose car is picked up by another guest later that day now shows a red "当天 15:00 再取车" badge. Hovering it shows the next guest's name. The badge appears on the staff schedule and on the staff member's own link. The rule is written once (`lib/staff-same-day.ts`). The schedule applies it to the orders already on the page, using local dates; the staff link applies it on the server, using the fleet's clock.
- **Guest complaint.** A task can be marked as complained about. This is a checkbox in the task editor. Finished tasks, where complaints usually arrive, also have a 客人投诉 toggle in the history list. A marked task shows a red 客人投诉 tag on the schedule and on the staff link.
- Return tasks created by the order sync now read "Return" on the staff link in English, as they already did on the schedule.

## v1.44.0 - 2026-10-06

### The navigation shows what is waiting

Messages and Orders now show a count in the navigation, in the sidebar, on the bottom tabs and in the More sheet.

- **Messages** shows conversations waiting for a reply plus scheduled messages due to go out. **Orders** shows Turo bookings that are not yet on a car. Both come from `/api/messages/counts`.
- **The More tab** shows the total of everything inside it that has no tab of its own, so an unanswered guest is visible from the bar on a phone.
- **When it updates.** Every minute while the app is open and visible, and again when the app comes back to the foreground, but not more than once in 15 seconds. Moving between pages does not reload or clear the counts, because they belong to the shell that stays mounted.

## v1.43.0 - 2026-10-06

### Staff see their own pay on their task link

A staff member's task link (/staff-share/…) now has two tabs, Tasks and My income. My income shows the same figures as their page under 员工结算, from the same calculation: what they have earned, what has been paid, what is still owed, the pay for each task, their payments and their reimbursements.

- **Read-only.** Nothing on it can be edited.
- **Kept back.** The link does not show the operator's notes on payments, the owners of the cars that reimbursements were charged to, or the receipt files, which can only be opened by a signed-in admin. It shows how many receipts each reimbursement has.

## v1.42.2 - 2026-10-06

### The signing page carries the operator's name, and can be filled in on a phone

`/sign/<token>` said "TATO eSignature" and its tab fell back to the root
layout's title; it now shows the site's brand (else the workspace name),
in the header and the tab, and is kept out of search results. On a phone
the document is about 300px wide and its boxes with it -- an address box
11px tall, a signature box 117×31 -- so below `sm` a "Fill in here"
section repeats the recipient's fields at full size, sharing their state
with the boxes on the document. Those boxes now opt out of the touch
minimum (`tap-compact`) so they stay inside the lines drawn for them, and
the consent checkbox is no longer squeezed. Desktop is unchanged.

## v1.42.1 - 2026-10-06

### The renter's pages are easier to tap on a phone

Checked the site home, a car page with the booking panel, the renter's
booking page and a legal page at 375px: nothing scrolls sideways. In the
booking panel the licence radios and the agreement checkbox were squeezed
by their labels, and the Terms/Privacy links were 15px tall; in the site
footer the phone, email and Terms/Privacy links were 17-20px tall (and
"条款" 24px wide). All now keep their size or have a larger tap area,
without moving anything.

## v1.42.0 - 2026-10-06

### Staff pay: per-task rates, what each person is owed, and reimbursements that reach the owner

The schedule now records what work is worth and what has been paid for it. The new 员工结算 button on the staff schedule opens it.

- **Rates.** Each staff member has a default pay per task, and any single task can carry its own amount, edited in that person's task list. Only top-level tasks are paid; subtasks are a checklist inside one.
- **Earned when the day arrives.** A task counts as earned once its date has come, whether or not anyone ticked it done. A task that did not happen should be cancelled, which is how an absence is recorded. Tasks still ahead are shown separately and are not counted as owed. An undated task counts on the day it was completed.
- **What is owed.** The overview lists every staff member with tasks due, earned, paid and owed. A person's page shows that summary with three tabs: tasks (with the pay box), payments, and reimbursements. All three can be filtered by date.
- **Payments.** A payment records the amount, date, method and reference, and whether it covers task pay or reimbursements. The two balances are kept apart.
- **Reimbursements.** A reimbursement has an amount, date, purpose and receipts. When it is tied to a car with an owner, it is also written to that owner's ledger as an expense with the same receipts. Editing, moving or deleting it updates that ledger line too.

## v1.41.1 - 2026-10-06

### Dynamic pricing and deposits read properly on a phone

Checked at 375px. Dynamic pricing's suggestions were a 544px table in a
329px card, so the reasons for each price sat off the right edge behind a
sideways scroll; on a phone each day is now two lines (the day with
now → suggested, then why), and the four-column table stays from `sm` up.
Its on/off checkboxes were squeezed to 12px by their labels. On the
deposits page the Held/Returned toggle (25px) and the Order link (17px)
were too small to tap; both are taller now.

## v1.41.0 - 2026-10-06

### One call for the navigation's badge counts

`GET /api/messages/counts` returns three numbers, for the navigation to poll and show as badges:

- `needsReply`: guest conversations waiting for an answer.
- `pendingOrders`: Turo bookings not yet on a car.
- `scheduledDue`: scheduled guest messages due now and not yet sent.

`needsReply` is the same number as the messages page's "Needs reply". The page's thread loading moved into `lib/guest-thread-state.ts`, and both the page and the endpoint call it, so the badge and the page cannot disagree. Nothing changes on the page itself.


## v1.40.1 - 2026-10-06

### An approved cancellation or date change says what to do on Turo

The Turo block a person made for a site booking has to be released or
moved by a person too. While the trip is still ahead, an approved
request on the requests page now says so: release the blocked dates for
a cancellation, move the block from the old dates to the new ones for a
date change. The old dates are recorded on approval
(`BookingChangeRequest.previousPickupDate` / `previousReturnDate`),
since the order itself then only holds the new ones; requests approved
before this show the new dates on both sides.

## v1.40.0 - 2026-10-06

### The operator hears about every site booking, with a reminder to block it on Turo

A paid site booking emailed only the renter; nothing told the operator,
and nothing reminded them that the same car is still open on Turo for
those days. Turo cannot be written to (no API, no calendar import), so
the one safeguard against a double booking is a person blocking the
dates. Now, right after the renter's confirmation, the site's contact
address and every workspace user get a bilingual email: car, trip,
amount paid, the renter's contact, a link to the order, and above all
"block these dates on Turo" with the car's Turo listing name. The
recipient list is shared with the change-request notice
(`loadOperatorRecipients`).

## v1.39.1 - 2026-10-06

### Scheduled-message emails claim their send through the rules module

The site-renter emails (v1.38.0) wrote and released their MessageRuleSend
row directly. They now use `claimRuleSend` / `releaseRuleSend` from
lib/message-rules.ts (v1.39.0), so the table has one writer and a change
to it cannot quietly break the emails. Behaviour is unchanged: claimed
before sending, released back to the manual queue if the email fails.

## v1.39.0 - 2026-10-06

### A scheduled message rule can email site renters directly

Each scheduled-message rule now has an "email site renters automatically" switch. With it on, a due message for a direct-booking order is emailed to the renter by the rental site, in the site's brand. It is not put on the manual queue. Turo trips still go to the queue, because Turo cannot be written to.

The switch is off by default. A rule written for Turo guests therefore never starts mailing site renters on its own. It is not offered on a rule limited to Turo trips. A message with a placeholder that could not be filled is never emailed, and stays on the queue for a person to finish.

Automatic senders claim a message before sending it (`claimRuleSend`), using the rule-and-order unique key, so two overlapping scans cannot both send it. A failed send releases the claim (`releaseRuleSend`), which puts the message back on the queue.


## v1.38.2 - 2026-10-06

### The calendar shows which day prices dynamic pricing set

With prices on, a day dynamic pricing priced is drawn in blue, a day
priced by hand stays bold, and a day on the car's own rate stays grey;
the Prices toggle's hint says so. A price set in the calendar's price
panel turns its days bold at once, as the backend already treats it: a
hand price takes the day over from dynamic pricing for good.

## v1.38.1 - 2026-10-06

### Word contracts keep their clause numbers, tables and bold text

An uploaded .docx was turned into a PDF from its plain text, which drops
everything a contract is built from: Word keeps list numbers in
numbering.xml, never in the text, so every numbered clause lost its
number (and "subject to clause 4.2" pointed at nothing); party tables came
out as loose lines; headings and bold read like body text. The document is
now read as structure (`lib/contract-docx-blocks.ts`, from HostHub):
headings, numbered and indented paragraphs with their markers, tables
with their column widths, bold runs and page breaks, drawn with the
Chinese-capable text from v1.29.1. A file that cannot be read that way
falls back to the plain-text render. Editing a Word template's text in
the editor still re-renders it as plain text.

## v1.38.0 - 2026-10-06

### Dynamic pricing for the rental site, and scheduled messages reach site renters by email

**Dynamic pricing** (`/direct-booking/pricing`, off by default). For every
unbooked day of the cars on the site, a suggested price: the car's rate ×
season × weekday (the fleet's own trip history, the indices that already
price model-rated cars) × lead time (last-minute discount, far-ahead
premium) × fleet occupancy versus what is normal that far out (within 45
days, ×0.9–1.2) × short gaps between trips × BC holidays and long weekends
or the operator's own events; then a floor and ceiling as shares of the
rate and a cap on how far one run moves a day. Every suggestion keeps its
factor breakdown. The operator applies per car or all at once, or turns on
a daily auto-apply (run from the 15-minute scan, isolated from the
reminders). Applied prices are ordinary per-day prices with
`createdBy = "dynamic-pricing"`: days priced by hand are skipped, a later
hand price takes a day over for good, and switching the feature off takes
the dynamic prices back off. New tables `DynamicPricingSettings` and
`DynamicPriceSuggestion`, no relations. Engine ported in shape from HostHub.

**Scheduled messages by email.** The message rules' queue (v1.36.0) now
emails a site renter the messages whose rule has `autoEmail` on, once due,
with every placeholder filled, in the site's brand with the booking link.
The send is claimed on the (rule, trip) row first so overlapping scans
cannot both send; a failed send releases the claim and the message stays
in the manual queue. Turo and in-person trips always stay in the queue.

## v1.37.0 - 2026-10-05

### Every return becomes a staff task, and order tasks follow their trip

Washing and readying the car happens after every trip, and until now it only existed on the schedule once someone dragged a return onto a person. A task made that way also stayed where it was when the trip moved.

- **Made for you.** Each return due today or in the next three days becomes a task, "还车 · plate · guest", unassigned and linked to the order. This is the same window as the schedule's upcoming panel, so that panel now lists pick-ups and the returns appear as tasks. Returns further out become tasks as they come within three days. A workspace with no active staff gets none.
- **Follows the trip.** When an order moves to another day, time or car, every open pick-up or return task tied to it moves too. The person it is assigned to and its notes stay, and that person is told it changed. A title someone rewrote is left alone.
- **Cancelled with the trip.** Cancelling or deleting the order cancels its open tasks. Restoring it from the trash, or setting it back from cancelled, reopens them. A task cancelled by hand is not reopened by a later edit, and a task already done is never touched.
- **Deleted stays deleted.** A return task deleted by hand is not made again for that trip (`StaffTaskSuppression`).
- **When it runs.** Orders saved in the admin sync immediately. Orders from the CSV, booking mail and the rental site are picked up every 15 minutes (`.github/workflows/staff-order-tasks.yml`, `POST /api/staff-schedule/order-tasks`) and whenever the schedule page opens.
- **Past trips** get no tasks. Only returns from today on do, so the board does not fill with overdue to-dos and pay calculations are not affected.

## v1.36.0 - 2026-10-05

### Scheduled guest messages: rules decide what is due, and a queue holds it ready to send

The same messages go to every guest at the same points in a trip: pickup instructions the day before, a return reminder, a thank-you. TATO cannot write to Turo, so a scheduled message is not sent automatically. When it falls due it is put on a queue, already filled in for that trip, for a person to copy across.

- **Rules.** The messages page has a Scheduled tab with a Rules button. A rule names a template and a point in the trip: after booking, before or after pickup, or before or after return, plus a number of hours. It can be limited to Turo trips, to offline and direct trips, or to one car. Rules can be switched off without deleting them.
- **The queue.** Scheduled lists every message due now, or within the hour, with the template's placeholders filled from the trip. Each has Copy, a Turo button that opens the reservation's messages page, Sent, and Skip. Sent or skipped takes it off the list, and the text that was copied is kept as the record.
- **What drops out.** Cancelled and deleted trips. A before-pickup message once the car has been picked up, and a before-return message once it is back. Anything missed by more than three days.
- **An alert.** The assistant raises one alert while messages are waiting. It becomes a WARNING, and so reaches the email digest, once any message is two hours late.

Sending direct-booking messages by email, rather than queueing them, comes next with the rental-site side.


## v1.35.0 - 2026-10-05

### The AI remembers standing instructions, and drafts guest replies the way this host answers

- **What the AI remembers.** The assistant page has a list of standing instructions, such as "keep guest replies to two sentences" or "pickup is in lot B2". Each is said once and then added to every assistant answer and every guest-reply draft. The list holds up to 30, of up to 300 characters each.
- **Past answers as examples.** A draft is now shown the host's own replies to similar questions. These come from recorded conversations as pairs of guest message and the reply that followed, ranked by shared words, with the same car first, three at most. The model is told to match their tone, and never to copy a code, address, time or price from them: only the trip facts and car notes are current.
- **Car notes.** Opening a trip's details in a conversation shows "这台车给 AI 的说明": what a guest may be told about this car, such as where it parks or how charging works. Drafts use these notes. The pickup code is never given to the AI.
- **Both sides of the thread.** When the conversation has been recorded, the draft reads it instead of the guest's emails alone, so it sees what was already said and does not repeat an answer from an hour ago.


## v1.34.0 - 2026-10-05

### Message templates fill themselves in for the guest you are answering

A template used to be copied exactly as it was saved, so the guest's name, the pickup time and the lockbox code were all typed in by hand on every trip.

- **Placeholders.** Templates can now contain `{{guest_first_name}}`, `{{guest}}`, `{{car}}`, `{{plate}}`, `{{pickup}}`, `{{return}}`, `{{pickup_location}}`, `{{return_location}}`, `{{reservation}}` and `{{pickup_code}}`. A row of buttons under the content field inserts them at the cursor. Copied from inside a conversation, the template comes out filled from that trip. Dates follow the template's own language: an English template reads "Tue, Oct 6, 10:00 AM", a Chinese one "10月6日 周二 10:00".
- **Nothing blanked.** A placeholder that cannot be filled, such as a car with no code or a name TATO does not know, stays in the text exactly as written, and the template shows which ones need finishing after pasting.
- **The right templates first.** Opened from a conversation, the car's own templates come first, then the general ones. Templates already sent in this conversation sink to the bottom with an "Already sent" tag. This is detected from the host's recorded replies by matching the template's longest fixed passage, ignoring spacing and punctuation. The editor starts folded there, so the list is the first thing on screen.
- **Reachable on a phone.** A Templates button sits in the conversation's reply bar too. On a phone the list, and the button above it, are hidden while a conversation is open.


## v1.33.0 - 2026-10-05

### The assistant points out idle cars, pickups missing something, and money nobody is collecting

Five new alerts, all in the assistant's alert list. The WARNING ones also go out in the daily email.

- **Idle cars** (INFO). One alert lists every available car with five or more days free that start within the next two weeks, for example "IDLE1：10/02 还车后，之后暂无订单". The fix happens on Turo's price or the direct site, so the alert only points. Every line is written in dates that do not move, so the alert is not raised again each morning just because a day has passed.
- **Short gaps** (INFO). Gaps of one to two days between two trips on the same car, which Turo's minimum trip length and turnaround tend to leave unrented.
- **Pickups missing something** (one alert per trip, WARNING inside 24 hours). Checks pickups in the next three days for two things: the car has no pickup code, and no wash, clean or inspection task falls between its previous return and this pickup. Each check runs only where the operator evidently relies on it: codes when at least half the fleet has one, prep tasks when any were created in the last 30 days. A fleet that uses neither is not nagged.
- **Overdue instalments** (WARNING, one per order). Unpaid instalments more than a day past their due date. They already had due dates in TATO, but nothing read them.
- **Long rentals ending** (INFO). A repeating booking whose last booked period ends within seven days, with nothing booked after it.

Free time is measured from the later of two overlapping trips, so a long rental with a short one inside it does not make its car look idle.


## v1.32.0 - 2026-10-05

### Every held deposit on one page, and classified ads for a car in one click

**Deposits** (`/direct-booking/deposits`). Every deposit held, from site
bookings and from rentals taken in person: the amount, how and when it
was collected, when it is due back (14 days after the return, as the
default agreement says), and where it goes back to. Site bookings refund
to the card through the existing deposit endpoint; deposits taken in
person are marked returned, with nothing sent. Keeping any part needs a
reason. Returned deposits move to a history view; search by name, phone,
email, plate or note, and filter by car. Three nullable `Order` columns
record in-person deposits: `depositCollectedVia`, `depositCollectedAt`,
`depositRefundTo`.

**Ads** (`/direct-booking/ads`). VanPeople (Chinese), Facebook and
Craigslist drafts for a car, built by a pure function (`lib/site-ad-copy.ts`)
from what the booking page shows -- price with insurance, discounts,
kilometres, deposit, pick-up place, features -- each within the site's
title limit and linking to the car's page. Missing price, site listing or
photos are flagged as blocking. An optional AI rewrite (Kimi) is kept
only if every number and the link are exactly the draft's; otherwise the
draft stays. Ported in shape from HostHub's listing adapters.

## v1.31.0 - 2026-10-05

### New guest messages reach the operator's phone

Turo measures how quickly a host replies, and nobody watches the mailbox. Now, as soon as the Gmail sync files a guest message, TATO pushes one line to the operator: who wrote, about which car, and how the message starts, in Chinese when a translation is already available.

- **WeChat first, SMS as the fallback.** Pushes go to a "TATO 客人消息" channel in the mini program, joined with a bind code. A WeChat subscribe message costs one authorisation per send, and authorisations are only topped up when the mini program is opened. So when nobody is bound, or the balance has hit zero, the same line is sent by SMS to the number in the settings.
- **Batched, never replayed.** Pushes are at least fifteen minutes apart, and everything that arrives in between goes out as one ("2 条新客人消息：Cy、Ben", plus the newest message). Nothing received before pushing was switched on, more than 24 hours ago, or already marked handled is pushed. A message that could not be delivered is still marked as pushed, so a channel that is down does not build a backlog that floods out once it is fixed.
- **Set up from the messages page.** A bell next to Templates opens the settings: the on/off switch, the bind code with how many accounts are bound and how many pushes are left, the SMS number, and a test send.

WeChat delivery needs the mini program's `alert` template registered, and SMS needs Twilio configured on the server. The panel says which of the two is missing.


## v1.30.0 - 2026-10-05

### The operator chooses a cancellation policy; renters and operators get a privacy policy and terms

**Cancellation policy.** A fleet setting with four named tiers
(`CANCELLATION_POLICIES`, lib/booking-changes.ts): flexible (free until
24 hours before pick-up, then a day's rent kept), moderate (48 hours,
a day's rent -- the default, and what every booking ran under before),
firm (7 days, then half the rent), strict (14 days, then no rent back).
The deposit is always returned. One definition drives the refund quote,
whether a shortened reschedule is refunded, and the line now shown above
the pay button and on the renter's booking page. Copy that said "48
hours" says "the free-cancellation deadline". New column
`BookingPricingPolicy.cancellationPolicy` (default "moderate").

**Legal pages.** `/legal/privacy` and `/legal/terms`. On a rental site
(its domain or `/s/<slug>`, three languages) they are the renter's
privacy policy and booking terms, filled from the site's brand, contact
and address and its current booking rules; linked from the footer and
from the booking panel ("By booking you agree to…"). On the platform
host they are TATO's own, for operators, including Google's Limited Use
statement for mailbox access; the entity, address, email, jurisdiction
and effective date come from `LEGAL_*` environment variables, and the
page says it is an unpublished draft until they are set. Every service
named is one the code uses. Not reviewed by a lawyer.

## v1.29.1 - 2026-10-05

### Editing a contract template keeps the signatures already collected; contracts with Chinese in them finish

**Template edits.** Saving the field editor deleted every field and
recreated it with a new id, and `ContractFieldValue` cascades off its
field -- so moving one box on a template deleted every signature and
answer collected on envelopes still out for signature. Fields are now
updated in place by id (`planFieldEdit`, `lib/contract-template-edit.ts`):
move, resize, rename and add freely; deleting a field that holds a
value, or changing its type, is refused with a 409 and a message. And
replacing the document itself (Word text edit, appending a file) waits
while any envelope from the template is SENT or PARTIALLY_SIGNED, since
those render onto the template's PDF when they complete.

**Chinese in PDFs.** pdf-lib's Helvetica cannot encode Chinese and
throws, so a renter named in Chinese, a Chinese address, or a ticked
checkbox ("✓") stopped the signed PDF from being made; Word contracts
and agreement clauses in Chinese printed as "?", and a Chinese brand
name would have stopped the rental agreement template being built.
Text is now drawn per run (`lib/contract-pdf-text.ts`): Latin in
Helvetica, Chinese in an embedded, subsetted Noto Sans SC
(`server/fonts/`, through fontkit v2), loaded only when needed. English
still wraps between words; Chinese between characters. The tick is
drawn as two strokes. An unfilled date field uses the fleet's date, not
UTC's. Both fixes come from HostHub, which hit them first.

## v1.29.0 - 2026-10-01

### The renter books with the operator, not TATO; lead time and turnaround; date changes settle their price

**Branding.** `/reserve/[id]` now redirects to the operator's own
published site page for the car (their name, logo and colours, the
same booking panel, the visitor's language, Stripe's return
parameters passed on). Without a site, the page is headed with the
operator's name instead of "TATO". Contract emails are bilingual
(English first; renters here read either), and the operator's copy of
a completed contract carries their brand too.

**Lead time and buffer.** Two fleet settings in pricing rules:
`bookingNoticeHours` (a pick-up must be at least this far away) and
`turnaroundBufferHours` (kept free before and after every trip). The
date picker, the time check, checkout and renter reschedules all
enforce them, from the shared `earliestPickupAt` / `padTripWindow`.

**Date changes settle their price.** A reschedule is priced as the
difference between the trip as booked and as asked for, both at
today's prices (`priceTrip`), and shown to the renter before they ask.
Dearer: charged on approval (saved card, else a payment link). Cheaper:
refunded on approval if asked at least 48 hours before the original
pick-up, kept otherwise, mirroring cancellation. The quote is stored
on the request (`quotedPriceDifference`) and shown on the requests
page. The paid length only moves to the new trip once the difference
is settled, so a failed charge stays billable from the extra-days
panel, and the operator is told.

**Later charges share one path.** `chargeOrder` now does what the
extra-days bill did (card or link, commission, record, receipt) for
extra days, date changes and excess distance alike; the bill email
explains each.

**Excess distance is billable.** With both odometer readings, the
handover panel offers to charge the km over the allowance (counting
extra days billed) at the car's rate plus tax, once.

**The 15-minute scan** (`runDirectBookingScan`) also reminds renter and
operator an hour before return, reminds the operator a week after
return while a deposit is still held (returns within the last 60 days),
and deletes licence photos and signatures left by checkouts never paid
after 7 days.

**Renter-facing fixes from walking the whole journey.** The check-in
paragraph sits under the booking link in the confirmation, not after
the sign-off; the booking page shows pick-up and return places, the
extras bought and a link to the signed agreement; the licence upload
and payment-success wording speak to the renter.

## v1.28.1 - 2026-10-01

### Handover photos and the odometer appear on the order

v1.28.0 added pick-up and return photos and odometer readings for direct bookings. They now show where an operator works: on the order's own page, full width under the trip and its side panels -- the two photo grids do not fit the sidebar -- and in the calendar's order popup, after Cancel and refund. Each side shows the renter's photos and yours, with an upload button, and the odometer, fuel and a note; with both readings in, the kilometres driven and any excess are worked out underneath. Direct bookings only.


## v1.28.0 - 2026-09-30

### Check-in photos at pick-up and return, the odometer on the order, and a reminder an hour before

Like Turo's check-in: both sides photograph the car when it changes
hands, so damage found later can be placed before or after the trip.

**The renter**, on their booking page (the link in the confirmation
email), gets "Check-in photos": a set at pick-up and a set at return
(open from an hour before pick-up), taken with the phone or picked
from the library, with the shots to take listed. Photos are uploaded
one at a time and kept exactly as uploaded (no recompression, so EXIF
survives), with the capture time and location stored when the file
carries them; Walkaround's `verifyUpload` reads them, but nothing is
refused for lacking them, because browsers often strip location. A
renter sees only their own photos.

**The operator** gets `DirectBookingHandoverPanel` for the order:
pick-up and return side by side, the renter's photos next to the
operator's own, plus odometer, fuel and a note per handover. With both
odometer readings it states the distance driven against the allowance
(daily km x booked days) and the excess at the car's rate. Mounting it
in the order views is 运营's, as with the other direct-booking panels.

Stored in two new tables, `TripHandover` (per order, stage, party) and
`TripHandoverPhoto`, keyed by order id without a relation; `Order` is
unchanged.

**Emails.** The confirmation email now ends with a fixed paragraph,
outside the operator's template so an edit cannot drop it: photograph
the car at pick-up and at return, and a reminder will come an hour
ahead. `POST /api/direct-booking/reminders` (shared scan secret),
called every 15 minutes by `.github/workflows/booking-reminders.yml`,
emails each direct booking picking up within the hour once: the renter
with their booking link, and every TATO account in the workspace with
the order link, to photograph the car and record the odometer.

## v1.27.0 - 2026-09-30

### The renter signs the rental agreement on the booking page

The booking panel now asks for a drawn signature under the agreement
terms, and checkout refuses a request without one. The signature is
saved with the licence photos (`DirectBookingDocument`, kind
`renter_signature`), and when and from where it was given travel in the
Stripe metadata (`agreementSignedAt`, `signerIp`, `signerUserAgent`).

After payment the webhook applies that signature to the agreement
instead of emailing a link to sign: `createRentalAgreementEnvelope`
takes `presigned`, and the envelope is completed on the spot. The
signed PDF is rendered, filed on the order and emailed to the renter
and the workspace, and the audit log records the signer's IP and
browser from checkout. Sessions without a signature (older pages)
still get the signing email.

Signing now goes through one function, `completeRecipientSigning`
(`lib/contract-completion.ts`), which the `/sign/[token]` route also
calls: recording the values, marking the signer, and on the last
signature rendering, filing and emailing the PDF. The signature pad is
one shared component (`components/signature-pad.tsx`), used by the
signing page and the booking panel.

## v1.26.1 - 2026-09-30

### 停用 is now 归档

A car out of service was either deactivated (停用) or archived (归档), two states that meant nearly the same thing and behaved differently. They are one now: **archived**. An archived car takes no new trips and comes off the rental site; the trips it already ran stay where they are. The vehicles list's 停用 button is now **归档**, the edit form no longer offers an "inactive" status, and archived cars sort last with an 已归档 tag. Every car still marked inactive is moved over when the server starts. The matching side shipped in v1.26.0.

### The calendar reads at a glance

- **Bars** show the pickup time top-left, the return time top-right and the guest's name in the middle. A trip running past either edge of the screen keeps its name and times at the visible edge.
- **Prices** carry the currency symbol ("$124") -- the rental-site session's change, shipped here because it lives in the same file.
- **Cars on the rental site** have a small ticket mark next to the plate; archived cars are dimmed and tagged, below the rest.
- **The toolbar** is one row of menus instead of eleven buttons, a filter row and a slider row: New (order, recurring order, vehicle), Prices (show, adjust), Sync (Turo, refresh), Filters (vehicle, owner, source -- and search, on a phone) and Tools (select, subscribe, download, day width). Today and the arrows stay outside; the duplicate TODAY tag and the permanent day-picking hint are gone.


## v1.26.0 - 2026-09-30

### An archived car keeps its trips: sync and CSV treat archived the way they treated 停用

Archiving and 停用 are now one thing. An archived car takes no new trips but keeps its history. The Turo sync and the CSV import now follow that rule.

- **Booking mail and agent reads still see archived cars.** Leaving them out entirely meant a trip an archived car really ran could match its twin instead. Archived cars are now treated the way 停用 cars were: never chosen for a trip that starts after their last booking, still a candidate for trips from while they were taking bookings (those wait in the unassigned basket rather than being guessed), and always reachable by a plate. Cars still marked 停用 from before the merge are treated the same way until the migration archives them.
- **Guest messages about an archived car's trips still find the trip.** Previously the car was missing from the fleet that messages are matched against.
- **A CSV row for an archived car is imported.** The plate names the car, so the trip happened on it, and the row updates the order and the owner ledger. The export is no longer written back onto the archived car's own listing fields, and identifiers are not reclaimed from it.

The imports page's "skipped rows for archived vehicles" note is gone. The CSV result's `archivedRows` is now always 0 and will be removed once the agent API stops returning it.


## v1.25.1 - 2026-09-30

### The calendar works on a phone

Fourteen display faults found by opening the calendar at phone width and going through it.

- **Grid.** It opens on today reliably, and no longer flashes the desktop layout before the phone one. Weekdays read MO/TU/WE (一/二/三 in Chinese) instead of a clipped "M…". The plate is no longer squeezed to "DJ…" -- its badges drop to a second line -- and the vehicles caption no longer collides with the sort button. A trip that began before the visible days keeps its name on screen at the left edge instead of showing as a bare strip. A trip too short to hold a time shows as a plain block rather than a lone "1". The "Available" watermark no longer runs across the prices. Switching to the list and back no longer moves the calendar two months.
- **Controls.** The toolbar is one sideways-scrolling row until opened, and when opened its actions wrap onto the screen. The toggle that opens them is called **Actions / 更多操作** -- it opens mostly actions, and "More" was already the tab bar's. The day-width slider, which a phone ignores, is hidden there. The bar that appears when days are picked sits above the tab bar instead of over it, with the note field on its own row.
- **Order popup.** The decorative title and caption are gone, the four summary figures sit two by two, and the edit pencils no longer make every field 70px tall.


## v1.25.0 - 2026-09-30

### Renters see one daily price with insurance in it, and a tidier booking form

**Insurance folded into the price.** The operator does not want
insurance presented as an extra: a renter should read one daily price
that already includes cover. `renterDailyPrice` (rent + the BC
insurance rate) is now what the site's car cards, the car page, the
`/reserve` page and the structured data (`offers.price`) show. The
licence question no longer prints a fee under each answer; choosing
"another licence" simply raises the daily price shown. The quote drops
its insurance line: "vehicle price" is rent plus insurance, with any
coupon taken off below it. The Stripe checkout and the extra-days bill
merge rent and insurance into one line too.

Nothing charged changes: a coupon still comes off the rent only (never
insurance), tax is still on the rent only, and the commission base is
as before; order metadata still records insurance separately. The
signed rental agreement still itemises insurance, because its
insurance clause refers to that line.

**The form.** Pick-up date and time share a row, and so do return date
and time. The renter's name is two fields, "Driver first name" and
"Driver last name" (joined for the order, contract and emails), and
email and phone share a row. The `/reserve` page loses its "Managed
by" tile and its fallback intro ("no need to go back to Turo"); a car's
own intro still shows when set. Unused insurance, owner and intro
strings are removed.

## v1.24.3 - 2026-09-30

### Condition photos loses its title card

As on the other admin pages: the title and caption at the top of 车况存证 are gone, with an `sr-only` h1 left for screen readers, and the page opens on the trips still waiting for photos. What mattered in the caption still shows where it applies: each waiting trip carries its hours left or hours past the deadline, and a closed window says a photo taken now cannot be used for a claim. The general rule it spelled out -- both ends of the trip, inside 24 hours -- is no longer written on the page. The per-session page keeps its heading, because that one names a specific car and a handover or return. The unused `inspections.subtitle` string is removed.

## v1.24.2 - 2026-09-30

### On a phone, the calendar opens as the calendar

The calendar page on a phone opened on a list, with the full group calendar behind a second tab labelled "Timeline" -- which read as "a phone only gets a list". It now opens on the calendar, the same grid a desktop shows, with the switch reading **Calendar | List**. A phone that had saved the list starts on the calendar once more and can still choose the list. Actions the phone folds away (Turo sync, new order, feeds, recurring orders, add vehicle, search) stay one tap away under **More**.

### Title cards removed from nine more pages

Account settings, activity, documents, photos, owners, billing, staff schedule, trash and the phone's calendar list lose the kicker, title and caption at the top; the sidebar already names the page. What those cards said that nothing else does stays: the workspace and email on account settings, the match count on the activity log, and the pricing rule on billing. Each page keeps a screen-reader heading.


## v1.24.1 - 2026-09-30

### Direct booking, payouts and contracts lose their hero cards

As on the other admin pages: the kicker, big title and description
card at the top of 在线预订 (and its 网站 / 变更申请 sub-pages), 收款
and 电子合同 are gone, with an `sr-only` h1 left for screen readers.
The direct-booking tab bar now sits at the top; its three header stats
are gone too, except that a one-line warning linking to payouts
appears when Stripe is not connected (renters cannot pay then). The
payouts page keeps its platform-fee line, which is a fact about money.
The contract pages keep their create / back buttons. Unused
direct-booking header strings are removed; the payouts title and copy
strings live in `billing.ts` (底座's) and are left for them.

## v1.24.0 - 2026-09-30

### Guest messages read like a messaging app on a phone

On a phone the messages page opened straight into the first guest's conversation, so the list only appeared after finding the back link. The trip then filled half the screen as a nine-cell grid before any message showed.

- **The list comes first.** Each row has the guest, when they last wrote (a time for today, "yesterday", a weekday within the week, a date beyond that), a preview of the last message, and the car. Threads waiting for a reply are bold, with a red count. A trip close to pickup or return carries a small tag. A toggle above the list switches between all threads and only those needing a reply.
- **A conversation opens full screen.** A pinned bar holds back, the guest and car, and a Turo button. Where the trip is known, the button opens the reservation's messages on turo.com, which a phone with the Turo app opens in the app. The trip folds into one line of status, dates and amount; tap it for the rest, with a tappable phone number. Messages are chat bubbles, the guest's on the left and ours on the right, with the Chinese underneath and dividers between days. The thread opens at the newest message.
- **The reply sits at the bottom.** An AI draft is edited in place and copied, and "mark handled" is next to it. TATO still cannot send a Turo message.
- **The system back gesture returns to the list** instead of leaving the page.

On a desktop the list and the conversation stay side by side, fit one screen, and the first thread opens by itself.

### Five pages lose their title card

Assistant, CSV imports, messages, updates and the Turo reader opened with a card holding a label, a title and a paragraph that said what the navigation already said. They start with their content now; each keeps a heading for screen readers. The CSV imports page keeps its Turo auto sync section, which is a settings panel, and its how-to-import steps, folded as before.


## v1.23.2 - 2026-09-30

### Vehicle returns opens on its tabs, not on a title

`/vehicle-roi` no longer starts with a kicker and a large "车辆投资回报" above the tabs, and its three views drop the one-line description each carried beneath them. The sidebar already says where you are and the tabs say which view; on a phone the header was a screen of text before the first number. The fleet's figures and table now start directly under the tabs.

The estimate's data badge -- trips, cars, date range -- goes with it; the same basis is spelled out in the estimator's method section. The page name stays in a screen-reader-only `h1`, and the tab bar is labelled with the page's name rather than, as it was, its first tab's.


## v1.23.1 - 2026-09-30

### The dashboard fits on one screen, and a pickup opens the guest's Turo chat

The nine numbers that were two sections of cards are one strip -- a single row on a laptop -- with their explanations on hover. Today, tomorrow and recent activity sit side by side, one line per pickup or return, so the whole page fits a 1440x900 screen without scrolling.

Tapping a pickup or return on a Turo trip opens that reservation's conversation on turo.com; on a phone with the Turo app installed, the phone opens it in the app. Other orders open their own page here, where every row used to lead to the whole orders list. v1.23.0's **Quick CSV import** sits under the numbers.

### An AI agent can record the host's side of Turo conversations

Turo emails TATO when a guest writes and never when the host answers, so a conversation's host side existed only where the browser reader had been. A read-write API token now also holds `messages:write`: `POST /api/agent/messages` records a conversation as it appears on Turo, both sides, and `GET /api/agent/reservations` says which to read first. Both are listed in `GET /api/agent`, with their formats. Tokens issued before this keep their old scopes; issue a new one.

Message times are taken as the page shows them -- `2026-10-15T08:45:00`, read as Vancouver time -- by the same parser the trips endpoint uses. `GET /api/agent/threads` now gives each thread its Turo `reservationId`, the recorded `conversation` in both directions, and `lastHostReplyAt`.


## v1.23.0 - 2026-09-30

### A Turo CSV imports in one click, with the last import's settings

The CSV imports page asks the same questions every time: which column is which, which Turo account, which new cars to create. For the routine case, the same export downloaded again, the answers do not change. **快速导入 CSV** picks a file and imports it immediately.

It reuses the last import's column mapping and Turo account. The mapping is reused only if every column it names is still in the file, with the reservation id, pickup and return among them. Turo does rename export columns, and a mapping that points at a column that is gone would fail every row. If the mapping does not fit, the columns are matched by their headers and the result says so.

A quick import never creates a vehicle, because each car is a billing slot and nobody reviews the ones it would add. Plates the fleet does not have are listed with a link to the imports page. The vehicle limit is still checked, and the importing user's billing exemption applies. The button reports how many rows went in and how many failed, then refreshes the page. The import itself, including picking up newer mail for unfinished trips, is the same one every other CSV path runs.

The button is `components/csv-quick-import-button.tsx`, backed by `POST /api/imports/quick`. It goes on the dashboard, next to the last sync.


## v1.22.4 - 2026-09-30

### A trip cancelled before it reached a car stays out of the unassigned basket

Some Turo trips could not be matched to a car because several cars of the same model were in the fleet, or none was. The unassigned basket held on to such a trip even after Turo cancelled it, and kept asking someone to pick a car for it. Two cancelled Lexus trips sat there for this reason, and a car was added to the fleet to place them. Placing one only puts a cancelled strip on the calendar.

A trip that has been cancelled and is not yet an order is now neither created nor parked. One that was parked before the cancellation arrived is taken out of the basket at the next sync. The sync's result counts these trips as `cancelledUnplaced`, including on a dry run.

Cancelled trips that are matched to exactly one car, or whose plate is known, still become cancelled orders shown as a strip, as before.


## v1.22.3 - 2026-09-30

### Account settings describe both kinds of API token

The API section of account settings still said the token is read-only. Since v1.16.0 the Turo reader page also issues read-write tokens, which import Turo's CSV export and trips read off Turo's trip pages. It now says so: a read-only token changes nothing; a read-write token imports, updating orders and owner ledgers as an import on the Imports page does; neither can change a price, a commission rule or a ledger line directly, or delete anything.

### The imports page no longer receives the billing record

Checking a CSV against the plan's vehicle slots returned, along with the slot numbers, the workspace's whole billing record -- Stripe customer and subscription ids included. It only ever reached the signed-in operator, but nothing on the page reads it. The check and its over-the-limit error now return the slot numbers only.


## v1.22.2 - 2026-09-30

### Change-request notices reach every TATO account too

A renter's cancel or reschedule request was emailed to the rental
site's contact address only. It now also goes to every account in the
workspace (the addresses people signed up to TATO with), each address
once and each as its own message, so one bad address cannot stop the
rest and nobody's inbox is shown in another's To line.

## v1.22.1 - 2026-09-30

### A paid online booking is cancelled through its refund

v1.22.0 added **Cancel and refund** for direct bookings. It now sits in the calendar's order popup, under the extra-days bill, and on the order's own page -- and it is the only way to cancel a booking the renter paid for online.

Before, deleting such a booking from the calendar, or setting its status to cancelled, just cancelled it: the renter's money stayed with the host and nobody was shown the refund choice. Delete, the status field, and the orders page's forms now refuse for a paid direct booking that is not yet cancelled, say why, and in the popup scroll to the refund panel. Once it is cancelled, deleting it to the trash works as usual. Other orders are unaffected.


## v1.22.0 - 2026-09-29

### Change requests email both sides, reschedules carry times, and the operator can cancel with a refund

**Emails.** A renter's cancel or reschedule request now emails the
operator (the site's contact address, else the workspace's first
account), bilingual, with the trip, the request, the refund the policy
quotes and a link to 在线预订 → 变更申请. Approving or declining emails
the renter: cancelled (with what was refunded), moved (with the new
times), or declined. Before, both sides found out only by opening a
page.

**Reschedules with times.** The renter's "move the dates" form asks
for a pick-up and return time too (30-minute slots, Vancouver time,
defaulting to the trip's own). The request stores the exact moments,
availability is checked to the minute (`areRequestedDatesFree` now
takes instants), and approval moves the trip to exactly those times. A
request made before this, stored as a bare date, keeps the trip's own
times of day instead of becoming a 5am handover.

**The operator cancels with a refund.** `cancelDirectBookingWithRefund`
(`lib/direct-booking-cancel.ts`) is now the one path for cancelling a
direct booking: the refund first (host's balance, commission handed
back pro rata), the trip cancelled only once the money moved, then the
renter emailed. Approving a renter's cancellation uses it, and so does
the new `POST /api/direct-booking/orders/[id]/cancel` behind
`DirectBookingCancelPanel`: refund under the policy, in full, nothing,
or another amount (never more than was paid), optionally removing the
trip from the calendar. Mounting the panel in the order views is 运营's.

**Date-only bookings.** Bookings from before times were asked for were
stored at noon UTC and showed as 05:00. `formatBookingMoment` shows
those as a date alone on the renter's page, in emails and in the
agreement.

**Paid amount with an extra charge.** `getAmountsPaid` summed payment
rows whenever any existed, so a booking with one extra-days charge
reported only that charge as paid (and a cancellation would have
refunded against it). Only an instalment plan's paid amount is its
rows now; any other booking's is its value.

## v1.21.3 - 2026-09-30

### A cancelled booking in the basket is not counted as under way

v1.21.2 taught the **Unassigned** panel to say how many of its bookings are already under way. The orders page now hands the panel each booking's status, so one the booking mail has since cancelled -- still parked, with dates that happen to span today -- is left out of that count.


## v1.21.2 - 2026-09-30

### The unassigned basket says which trips are already under way

The basket at the top of the orders page listed Turo trips it could not match to a car, along with the next upcoming pickup. It never pointed out the trips whose car had already been picked up and not yet returned. Those are the urgent ones: a guest has the car, but the calendar has no booking on it and shows that car as free.

The folded bar now says **N 笔已经在进行中** when any exist. Each of those trips is tagged 进行中 when the basket is unfolded, and the group that contains them is listed first. A trip that mail marks cancelled is never counted as under way.


## v1.21.1 - 2026-09-30

### A car's order count is its real trips

The **Orders** column on the vehicles list counted every order the car had ever had, including ones in the trash and ones cancelled. Since v1.20.0 keeps Turo's cancellations on the calendar, that would have added hundreds of trips that never happened. It now counts only trips that are not deleted and not cancelled.

### The agent API says what happens to a cancellation

`GET /api/agent` and `POST /api/agent/imports` still said a CSV import archives cancelled trips. Since v1.20.0 they are recorded as cancelled and stay on the calendar. The import's `cancelledArchived` count is renamed `cancelled`; the number is unchanged -- the rows Turo marked cancelled.


## v1.21.0 - 2026-09-30

### The purchase ranking can be searched

买车排名 (`/vehicle-roi/ranking`) gets the same search box as the fleet table. Every word has to appear in the car's year, make and model, so `toyota 2019` narrows and `sienna` lists every year of it.

A match keeps its rank in the whole ranking, so a search answers "where does this car stand": the best Sienna is the 2020 at #277 of 3,305, the 2026 sits at #1,479. The price range still applies first -- capped at $20,000 the same search returns the four 2014-2017 Siennas, ranked among the 1,492 cars under that price. Up to 100 matches are shown, with a note when there are more.

Typing does not recompute the ranking. Scoring every model-year is one memo and the search is a second memo over its result, so a keystroke costs a filter, not 3,305 twelve-month estimates.

With the search empty the page is unchanged: the top 40, plus any car with a price typed in, at its true rank.


## v1.20.1 - 2026-09-29

### Cancelled trips are not offered for a contract

Since v1.20.0 a trip Turo cancelled stays unarchived, drawn as a strip
on the calendar, so the contracts page's order picker (which filtered
on `isArchived` alone) would have listed hundreds of them. It now
leaves out `status: cancelled` too. The rental site's availability,
the booking webhook and the renter's page already did.

## v1.20.0 - 2026-09-29

### A trip Turo cancelled stays on the calendar, wherever the news came from

A Turo cancellation looked different depending on which source reported it first. Mail and the agent marked the trip cancelled, and the calendar drew it as the thin struck-through strip. The CSV archived it instead: it disappeared from the calendar and went into the trash, the same place as a trip someone deleted by hand. So the same trip first showed as a strip and then vanished at the next import, and the trash filled with hundreds of Turo cancellations nobody had deleted.

The CSV now records a cancellation the same way mail and the agent do. The trip is cancelled but not deleted, and it stays on the calendar as a strip. Cancelled trips already count for nothing: they add no conflicts, no owner-ledger lines, no revenue and no "bookings in view". The trash is for trips deleted by a person.

Cancellations the CSV archived before this version come back to the calendar the next time an export is imported. A trip a person deleted stays deleted, even when Turo then cancels it. The activity log records who deleted what, and a trip that was deleted and later restored counts as not deleted. As before, a trip Turo still lists as live comes back from the trash when an export includes it.


## v1.19.1 - 2026-09-29

### One sidebar entry for vehicle returns

v1.18.0 merged Vehicle ROI, Rental Estimate and Which Car to Buy into one page with tabs. The sidebar still listed all three; it now lists one, **车辆投资回报 / Vehicle returns**, named like the page, and it stays highlighted on the Rental estimate and Which car to buy tabs. The old addresses keep redirecting, so bookmarks still work. The labels, icons and page text the old entries used are removed.

### The agent sends trip times as the page shows them

`POST /api/agent/trips` now takes `tripStart` / `tripEnd` without an offset -- `2026-10-15T10:00:00` -- and reads them on Vancouver's clock, daylight saving included. An agent that works out the offset itself has to know Vancouver is -07:00 until November and -08:00 after, and one that appends `Z` to a time it never converted moves every trip seven hours. Explicit offsets still work; anything else is refused with the expected format.

Trips v1.19.0 refused as a likely time-zone slip come back in `suspectedTimezoneShift`, so the agent can resend them. `POST /api/agent/imports` reports `newerObservationsApplied`: upcoming trips whose dates the booking mail or a trip-page read overrode after the CSV was applied.


## v1.19.0 - 2026-09-29

### Mail, the CSV and the agent agree on every Turo trip

Three sources describe the same reservation: booking mail, the trip-earnings CSV, and the agent's reads of Turo's trip pages. Checked against a real 2569-row export, they could disagree in four ways. Now they cannot.

- **A CSV import no longer brings back older dates for a few minutes.** The export's dates and statuses were written first, and the Gmail sync moved unfinished trips back to the newer mail or page read up to five minutes later. Until then, the calendar and the conflict flags used the older dates. The import now applies the newer information to the trips it has just written, in the same step.
- **The owner ledger follows mail and the agent.** The ledger depends on an order's status and dates, but only the CSV path re-synced it. When a guest cancelled by email, the owner stayed credited until the next export. Every order that mail or the agent creates or moves now goes through `syncOrderOwnerLedger`.
- **A CSV without the "Vehicle name" column can no longer rewrite the fleet.** The importer then read the listing label (`SPEEDX's Ford (BC #TV951F)`) as a make, giving brand "SPEEDX's", model "Ford (BC #TV951F)", year 2026, and did this on every import, for every car. A name that does not end in a year now leaves the car as it is.
- **An agent time sent in the wrong time zone is refused.** Sometimes both ends of a trip arrive shifted by exactly the zone's offset: the page's "10:00 AM" was sent as 10:00 UTC. Those reads are not stored and are reported as `suspectedTimezoneShift`. They would otherwise be the newest observation, so they would win on every sync.

Also: a trip the CSV reports as cancelled now leaves the unassigned basket. Before, only trips that were not cancelled did.

Who decides what is written at the top of `lib/turo-email-apply.ts`.


## v1.18.0 - 2026-09-29

### The three valuation pages are one, and the fleet reads as a table

What a car earns lived on three sidebar entries -- the fleet's actual returns, the income estimator, and the purchase ranking -- each with its own large header. They are now tabs of one page, `/vehicle-roi`: **车队表现** (the fleet), **租金预估** (`/vehicle-roi/estimate`) and **买车排名** (`/vehicle-roi/ranking`). Each tab is its own URL, so a bookmark or a shared link lands on the right one. The old `/rental-estimate` and `/investment-ranking` redirect to their tabs.

The fleet view was one card per car, three panels deep -- a screen per vehicle. It is now one row per car: plate and nickname, model and owner on the line beneath, a six-month sparkline, this month, twelve months, per kilometre, distance, annual return, and the purchase price, edited in the row. It fits a 1024px screen without scrolling sideways; on a phone the table scrolls inside its own box with the car pinned on the left.

A search box matches plate, nickname, make, model, year and owner, and every word has to match, so `toyota 2016` narrows and `tc 22` still finds TC22CC. Rank is taken over the whole fleet before the search filters it, so a search shows where that car actually stands rather than "#1 of one". Clicking a column heading sorts by it; the default is still revenue per kilometre.

The arithmetic is unchanged -- same orders, same net-of-Turo earnings, same trailing twelve months over purchase price. Only the layout moved.

The sidebar's single entry ships separately, from the base session.


## v1.17.1 - 2026-09-29

### An AI agent can push the trips it reads off Turo

The second half of the agent's write access. `POST /api/agent/trips` takes trips read from Turo's trip pages -- bookings made since the last CSV export, dates changed in Turo's own interface -- with a read-write token.

They go through the booking mail's path, via v1.17.0's trip snapshots: a trip is placed on a car only when exactly one car answers to the model and year, or when the plate the page showed matches one; otherwise it waits in **待分配** for a person. Amounts are never written; the CSV export settles them. Each read is kept, so the next Gmail sync does not move a newer date back to an older email's. `dryRun: true` reports what would happen and writes nothing; `ongoing` is accepted for a trip in progress.

The agent page and `GET /api/agent` list the endpoint and its body.


## v1.17.0 - 2026-09-29

### Trips an agent reads off Turo are kept, and merged with the booking mail

An agent reading a trip page on Turo sees things the booking emails never say -- the car's plate, a guest's phone, the times after a change that sent no mail. `ingestTuroTripSnapshots` in `lib/turo-email-apply.ts` takes those observations, keeps the latest one per reservation in a new `TuroTripSnapshot` table, and applies them through the same path as the Gmail sync. The route that exposes it to agents (`/api/agent/trips`) ships separately.

Mail and snapshots are folded together, oldest first, so the freshest observation wins field by field. A trip extended on Turo stays extended when the next mail sync runs; a later email still overrides an older snapshot. An observation older than the stored one is ignored, and fields it leaves out keep their previous values.

A plate from the agent places a trip on that car, even a deactivated one, since the agent saw it there. A plate the fleet does not have sends the trip to 待分配 and is reported back -- it is never replaced by a guess from the model name.

A dry run of the mail sync now counts 待分配 trips too; it used to report 0 because the count sat inside the write.


## v1.16.0 - 2026-09-29

### An AI agent can import Turo's CSV export

The agent API could read the account and write conversations, but not orders. A new **read-write token** (Turo reader page → API → 签发读写令牌) adds the `orders:write` scope, and with it `POST /api/agent/imports`: the agent downloads Turo's trip-earnings CSV and posts the text as-is.

It is the CSV import page's own code, not a copy -- cars are matched by plate, amounts and fees recorded, owner ledgers updated, cancelled trips archived, and re-posting the same file changes nothing. It never creates a vehicle: a row for a plate the fleet does not have comes back as a failure with its reason. Each import is logged with the token that made it.

The read-only token is unchanged and still the one to hand an agent that only reports. Tokens can now be revoked from the page; the page already said to revoke a lost one, but had no button for it.

`GET /api/agent` lists the write endpoint, with its body and error codes, only to a token that can call it.


## v1.15.1 - 2026-09-29

### The extra-days bill sits next to the times that cause it

v1.15.0 added billing for days a direct booking had not paid for. It now appears where those days are made: in the calendar's order popup, directly under the pickup and return times, and on the order's own page. Move the return, save, and the panel re-prices from the saved times and offers the charge; nothing is billed by the save itself.

It shows for direct bookings only. Turo trips are billed by Turo, so the popup does not even ask.


## v1.15.0 - 2026-09-29

### Extra days are billed after a trip's times move

A late return or an early pickup is still recorded by moving the
order's times. `lib/booking-extra-charge.ts` then compares the charged
days the order now spans (with the return grace) against what was paid
(`bookedDays` plus earlier extra charges, pending links included, so
the same days are never billed twice). It prices the difference at the
car's own rates, taken as the trip's last days with the trip's weekly
rate, plus the booking's insurance rate, per-day extras and GST/PST
(`computeTaxes`, now exported). Per-booking extras are not repeated.

`BookingExtraChargePanel` (self-contained, for any order view) shows
the bill, and the operator confirms it. Nothing is charged by moving a
bar. With a saved card it charges off-session, as a destination charge
with the usual 5% commission + Stripe fee, and emails a receipt. If the
card is missing, declined or needs the renter's confirmation, it
creates a Stripe payment link and emails that instead. A paid charge
adds an `OrderPayment`, raises `totalPrice` and resyncs the owner
ledger. The webhook routes `kind: booking_extra_charge` sessions to
the extra charge rather than reading them as new bookings.

Checkout now creates a Stripe customer and saves the card for later
charges (`setup_future_usage: off_session`), which the rental
agreement's payment clause authorises. The webhook records
`stripeCustomerId` and `stripePaymentMethodId` on the order. Bookings
made before this have no saved card and are billed by link.

Mounting the panel in the calendar order popup and on the order page
is 运营's, and has been requested.

### Direct booking: cars on sale first, archived cars gone

The fleet table lists cars that are on sale first, whatever the chosen
sort. Archived cars are no longer listed at all, and the "Archived"
filter is gone. The public booking page, checkout and the coupon check
now refuse an archived car even if its booking switch was left on.

## v1.14.0 - 2026-09-29

### Prices across many cars and days, from the calendar

The calendar now draws prices by default, and only where they mean
something: on cars open for direct booking (`pricing.rates[id].bookable`),
on days the car is free at noon. Hand-set days stay bold.

"Adjust prices…" (in the toolbar, and on the bar after picking days on
a row) opens a side panel in the style of Hostex's and Airbnb's price
calendars: choose a date range (or keep the scattered days picked on
the grid), narrow it to weekends (Fri/Sat), weekdays or any weekdays,
tick any number of cars, and choose a fixed price, up or down by a
percentage or an amount, or back to the car's own rate. Adjustments
start from what each day costs now and round to whole dollars. A
preview lists every car with its day count and old and new price
range before anything is saved.

Saving sends the exact list the preview shows to the new
`POST /api/direct-booking/price-overrides` (up to 20,000 changes,
workspace-checked, written in chunks); the grid patches in place. The
results are the same `VehiclePriceOverride` rows the booking pages and
checkout already price from. The bar's inline price box is replaced by
the panel; the single-car route stays for anything that still uses it.

## v1.13.0 - 2026-09-29

### Extras renters can add to a booking

The pricing rules tab gains Extras: a short table of add-ons -- a child
seat, a ski rack, an additional driver -- each with a price, charged
per day or once per booking, and a flag for whether the rent's taxes
(GST, PST) apply. They live in the new `BookingAddOn` table (keyed by
workspace, like coupons); removing one hides it (`isActive`), so a
booking that bought it still reads sensibly.

On the booking panel the renter ticks the ones they want. The quote
(`getDirectBookingQuote`) prices them from the charged days, adds the
taxable ones to the tax base, and lists each line before the taxes.
Checkout prices them again from the operator's list, never from the
request, and refuses an id that is no longer offered rather than
dropping it. Each is its own Stripe line, and the 5% commission base
now includes them, like the collection fee. On an instalment plan
per-day extras follow each period's days and one-off extras ride on
the first period, so the periods still sum to the quote.

The order keeps what was bought and at what price (`sourceMetadata.addOns`,
carried through Stripe metadata as `addOns`/`addOns2`), and the extras
are written into the order's notes so the operator sees what to have
ready at handover.

## v1.12.1 - 2026-09-29

### The car page fits a phone

On a 375px phone a car's page on the rental site ran to 5.3 screens;
the booking information now ends at about two. Below the `sm`
breakpoint only: a smaller title and intro, the three price tiles side
by side, a shorter photo (16:9), dates, times, name and email in two
columns, tighter inputs, a smaller total, and a shorter footer. The
agreement clauses fold behind "Read the terms" (the checkbox stays in
view), and notices that repeat what is already on screen -- the
insurance statement, the file-format hint, "payment by Stripe" when
payment is ready -- are hidden. Larger screens are unchanged.

The occupied-dates list is gone from the car page and `/reserve`, and so
are the hints about booked dates: the date picker already refuses them.
The right-hand date picker now opens leftward so it stays on screen.

## v1.12.0 - 2026-09-29

### Single-use coupon codes

The pricing rules tab gains Coupons: choose a percentage or a fixed
amount off the rent, optionally an expiry date and a note, and TATO
generates a random code (`SPE-7K2Q9M`, prefixed with the workspace's
first letters, no 0/O/1/I/L). The list shows each code as unused, in a
checkout, used (linking to the order), expired or withdrawn; unused
codes can be withdrawn. Codes live in `BookingCoupon`, keyed by
workspace without a relation.

A renter applies a code on the booking panel (case and spaces are
forgiven); it is checked first (`/api/direct-booking/coupons/check`,
wrong guesses rate-limited per IP) and then priced in. The coupon comes
off the rent after the weekly rate; tax is charged on what is left, and
insurance, fees and the deposit are never discounted. On an instalment
plan it comes off the first period. Checkout checks again and holds the
code for 30 minutes — a conditional write, so two renters cannot hold
it at once — and a Stripe session with a code expires in the same 30
minutes; if creating the session fails the hold is released. The
payment webhook marks the code used on the order it paid for, and
re-prices instalments with it. The Stripe rent line names the code and
the amount taken off; the platform's commission is on the discounted
rent.

Fixed: the Stripe rent line was meant to carry the pickup and return
times from v1.10.0 but still showed dates only.

## v1.11.0 - 2026-09-29

### Change requests join direct booking, cars list their features, and Turo photos import by bookmark

**Change requests are a tab of direct booking.** `/booking-requests`
moves to `/direct-booking/requests`, with the same header and tab row
(the tab shows how many are pending); the old path redirects and the
sidebar entry is gone (agreed with the 底座 session). The header and
tab row for sub-pages are now one component,
`DirectBookingSubpageFrame`, shared with the rental website tab.

**Vehicle features.** The direct-booking drawer gains checkboxes for
5/6/7 seats, snow tires, AWD/4WD, Apple CarPlay, Android Auto, backup
camera and adaptive cruise (`lib/vehicle-features.ts`), shown as chips
on the car's rental-site page in all three languages. Stored in the new
`Vehicle.bookingFeatures` (nullable JSON, no default): the column is on
operations' model but belongs to online booking, which is the only
writer.

**Turo photos, by bookmarklet.** Turo's Cloudflare refuses our server
(403 on both the listing and its data API), so the import runs in the
operator's own browser. `/direct-booking/turo-photos` offers an
"Import to TATO" bookmarklet; clicked on a turo.com listing, it reads
that listing's photo ids (from Turo's own vehicle API, in listing
order) and opens TATO with them. There the operator sees the photos,
the car whose Turo id matches is preselected, photos can be left out,
and the import reuses the existing server-side fetch from Turo's image
CDN, skipping photos already imported. The drawer links to the car's
Turo listing and to the instructions. No token is involved: the
bookmarklet only opens a TATO page, where the operator is signed in.

## v1.10.2 - 2026-09-29

### The rental agreement's clauses are edited in the admin, for every car

The agreement's clauses lived in code (`RENTAL_AGREEMENT_CLAUSES`), so
changing a word meant a release. Direct booking gains a "Rental
agreement" tab: every clause's heading and text can be edited,
reordered, removed or added to, with the sticky save bar, and "restore
built-in wording" puts the default back. One set per workspace
(`RentalAgreementClauseSet`, keyed by workspace so the Workspace model
is untouched) applies to all its cars; no row means the built-in
wording. The template fingerprint now covers the workspace's clauses,
so a saved edit reaches the next booking's agreement while agreements
already sent keep what their renter saw.

Before paying, a renter used to read a translated summary of the
built-in clauses. Once the operator has edited them, the booking panel
shows the operator's clauses themselves instead, since the summary
would no longer describe what is being signed.

The agreement PDF printed each heading run into its text ("Insurance
Insurance is mandatory…"). Clauses are now numbered with the heading
set off: "3. Insurance: Insurance is mandatory…". The fingerprint
includes a layout version, so every workspace's next agreement is
rebuilt in the new layout.

## v1.10.1 - 2026-09-29

### Insurance is priced by whether the renter holds a BC licence

The operator charges $29 a day for insurance with a BC driver's licence
and $39 without one. The pricing rules gain "Insurance / day, non-BC
licence" (`BookingPricingPolicy.insuranceFeeNonLocal`); left blank or
equal to the BC rate, nothing changes and nobody is asked. When it
differs, the booking panel asks "Do you hold a valid BC driver's
licence?" before the licence upload, shows each answer's daily price,
re-prices the quote on the answer, and will not go to checkout without
one; checkout refuses a request that should have answered and did not.
The car page's insurance tile adds the non-BC price.

A car with its own insurance rate charges a non-BC renter that rate
plus the fleet's difference ($0 becomes $10 with $29/$39), and a non-BC
rate typed lower than the BC one is read as the BC rate. The answer and
the daily rate actually charged go into the Stripe metadata and the
order; the Stripe line says "non-BC licence", and the rental
agreement's insurance line and any instalments use the rate charged
rather than re-deriving it.

## v1.10.0 - 2026-09-29

### Renters choose pickup and return times, and trips are charged per 24 hours

A booking was two dates: every direct booking was stored at midday
UTC — 05:00 in Vancouver on the order list — and priced per calendar
date. Renters now pick a time for each end, on the half hour around the
clock (Vancouver time, 10:00 by default), and a trip is charged one day
per started 24 hours, as Turo does: 10:00 to 10:00 the next day is one
day. A return may run over by the fleet's new "return grace" (60
minutes by default, in the pricing rules) before another day is added.
A same-day trip is possible and is one day. `lib/booking-time.ts`
converts between the operator's clock and UTC, twice-checked around
daylight-saving changes.

The chosen times are checked against when the car is actually out, to
the minute, in the booking panel and again at checkout and in the
payment webhook, so a trip can start the hour after another ends. The
order stores the real moments; the Stripe line, the rental agreement's
first page, the renter's booking page and the confirmation email
(`{pickupTime}`, `{returnTime}`, in the default template) all show them.

Fixed with it: the picker worked out a busy car's days in UTC, so a
Turo trip ending in the evening in Vancouver also struck the next
morning off the calendar (A230RN's 12 October). The confirmation email
and the renter's page printed UTC dates too, a day late for an evening
trip. All three now use Vancouver dates.

Change requests from the renter's page still work in whole dates.

## v1.9.6 - 2026-09-29

### GST and PST are separate lines, and the confirmation says where to collect the car

**Taxes, one by one.** The fleet's tax was a single name and rate
("GST + PST", 12%), so the quote, the Stripe checkout and the
renter's receipt showed one combined line, while the operator files
GST and PST separately. The pricing rules now take up to three named
taxes (`BookingPricingPolicy.taxLines`, e.g. GST 5% and PST 7%); each
is computed and rounded on its own and listed on its own line in the
quote, as its own Stripe line item, and in the order's metadata. The
single name and rate are kept as their join and sum for everything
that only needs the total, and a policy saved before this reads as a
list of one until re-saved. A car with its own tax rate keeps one
line. Tax is still charged on the rent only; the Stripe line used to
say "Tax on rental and insurance", which was never true, and now says
"Tax on the rental".

**Pickup location in the confirmation email.** New variables
`{pickupLocation}` and `{returnLocation}` (the latter only when it
differs), both in the default template. A saved template identical to
the old default is read as the new one; edited templates are left
alone.

## v1.9.5 - 2026-09-29

### A failed renter email can be sent again

The confirmation email and the rental agreement invitation are each
sent once, by the payment webhook. When that send failed (as every one
did until v1.9.4, the platform's sending domain being unverified),
the renter had no confirmation, no link to sign, and the operator had
no way to give them either short of voiding the agreement and starting
over.

- The contracts list shows "Resend signing invitation" on an agreement
  still awaiting a signature. It mails the existing link to whoever's
  turn it is, from the operator's sender, and records the attempt in
  the envelope's audit log whether it succeeds or not.
- A direct booking's order page gains a "Renter emails" panel with
  "Resend confirmation email", which rebuilds the confirmation from
  the same template and sends it to the address the renter paid with.

## v1.9.4 - 2026-09-29

### Renter emails can come from the operator's own domain

Every email TATO sends goes out as `noreply@tatocar.co`, and that
domain is not verified with the email provider (Resend), so none of
them arrived: the first real direct booking's confirmation and its
rental agreement both failed with Resend's "domain is not verified".
The Resend account already verifies domains of its own, SPEEDX's among
them, and a renter who booked on SPEEDX's site should hear from SPEEDX
anyway.

The rental website settings gain "Send renter emails from" (for
example `booking@speedxrental.com`, on `RentalSite.senderEmail`).
When set, everything addressed to that operator's renters goes out as
"Brand <sender>": the booking confirmation, the deposit settlement
notice, the rental agreement invitation, the signed-agreement email
(whose subject now names the brand instead of TATO), and agreements
sent by hand from the admin. Replies still go to the site's contact
email. Left empty, mail comes from the platform address as before. The
domain has to be verified with Resend by whoever runs the platform;
the field says so.

The platform's own mail (sign-up codes and the like) still sends from
tatocar.co and still needs that domain verified.

## v1.9.3 - 2026-09-29

### A renter can move their pickup later than the dates already chosen

The booking date picker opens with a one-night trip filled in, and the
pickup calendar struck through every day on or after that trip's
return date — so a renter wanting any later trip found the whole
calendar disabled, with no way to clear the return date first. A
pickup day is now disabled only when the car is booked that day or it
is in the past. Choosing a pickup after the current return (or one
that would run a trip through a booking) moves the return to the next
day, or clears it when that day is taken too.

Fixed with it: "today" was the UTC date, which in Vancouver becomes
tomorrow at 5 pm, so a same-day booking could not be made in the
evening. It is now the renter's local date.

## v1.9.2 - 2026-09-28

### Hosts pay the Stripe card fee, and can disconnect their payout account

**The platform fee now covers Stripe's fee.** Direct bookings are
destination charges, on which Stripe takes its card fee from the
platform. TATO's 5% was therefore mostly Stripe's: on a typical
booking the platform kept about 2% after Stripe. The application fee
is now the 5% commission plus Stripe's standard Canadian card rate
(2.9% + 30¢) on everything charged, so the platform nets its 5% and
the host bears the card fee, as with any card terminal. The commission
base also gains the pickup/return location fee; tax (collected for the
government) and the deposit (given back) stay out of it. The fee's
two parts are written on the PaymentIntent, and a cancellation refund
returns only the commission share: Stripe keeps its fee on a refunded
payment, so returning that part would make the platform pay it after
all. Charges made before this refund their whole fee pro rata, as
before. The card-fee part is an estimate; an international card
costs Stripe more than the standard rate.

**Disconnect payout account.** /payouts can detach the workspace's
Stripe account so another can be set up. A linked existing account is
de-authorised; an Express account the platform created is left on
Stripe, with any balance, to be closed from the platform dashboard.
Bookings already paid keep settling refunds and deposits with the old
account. A host who removes TATO from their own Stripe dashboard is
detached automatically (`account.application.deauthorized`, delivered
to a Connect webhook endpoint).

## v1.9.1 - 2026-09-28

### A host can connect the Stripe account they already have

/payouts only offered Stripe's Express onboarding, which creates a new
account. A host already taking payments on Stripe — with their bank,
branding and history there — can now link that account instead:
"Connect an existing Stripe account" sends them through Stripe's OAuth
for Standard accounts, and the account comes back as this workspace's
payout account. Charges are unchanged (a destination charge with
`on_behalf_of`), so refunds and deposit settlement need nothing new;
the money lands in the host's existing Stripe balance and pays out on
that account's own schedule. "Open Stripe dashboard" opens their full
dashboard rather than an Express login link, which Standard accounts
do not have.

The return trip only completes in the browser that started it, signed
in to the same workspace (a state value checked against an httpOnly
cookie), and one Stripe account can pay out only one workspace. The
option stays hidden until the platform's OAuth client id is set in
`STRIPE_CONNECT_CLIENT_ID` and each admin origin's
`/api/stripe/connect/oauth` is registered as a redirect URI in the
platform's Connect settings.

## v1.9.0 - 2026-09-28

### The rental website is a tab of direct booking

The rental website settings were their own page and their own entry
in the sidebar, next to direct booking, though they configure the same
thing from the renter's side. They are now the fifth tab of direct
booking — Vehicles, Pricing rules, Pickup & return, Confirmation
email, Rental website — at `/direct-booking/site`, with the same
header and tab row on top so moving between them reads as one page.
The tab shows whether the site is live, a draft, or not set up. The
sidebar entry is gone; direct booking stays highlighted on the site
tab. `/rental-site` redirects to the new address with its query, so
bookmarks and the post-save notices keep working.

The header numbers (listed cars, cars with a price, Stripe) are now
counted in one place for both pages.

Fixed: between 1024 and 1280 pixels wide, with the sidebar open, the
fleet table's columns overlapped. The full table now starts at 1280;
narrower windows get the compact rows.

## v1.8.3 - 2026-09-28

### The unassigned panel folds to one line

The 待分配 panel sits at the top of the orders page, above the list
people come for, and gave every booking a full card: guest, model,
reservation, dates, phone, an explanation, a picker, two buttons. Fifteen
of them ran to several screens before the first real order.

It now opens folded: how many, which models (`Mitsubishi RVR 2026 ×6`),
and when the soonest one needs a car. Unfolded, bookings are grouped by
model and account — every booking in a group has the same candidates,
so "3 cars in the fleet share this model" is said once per group rather
than once per card — and each booking is one row with its picker,
**Place** and **Dismiss** beside it. The pickup location moved into the
row's hover text. Groups and rows run by pickup, soonest first. Folded or
not is remembered per browser.

The stored match count is part of the grouping key: under the
deactivated-car rule two bookings for the same model can have different
candidate counts, and one header stating one count for both would be
wrong for some of them.

Checked at desktop and phone width, folded and unfolded. On a phone the
first version put Dismiss on a line of its own, and folded was taller
than unfolded — the model tags shared a row with the toggle and each
broke over two lines. The toggle now keeps its corner and the tags wrap
whole beside it.

## v1.8.2 - 2026-09-28

### The vehicles page is a list

The fleet used to be a grid of cards, one screen per handful of cars. It is now a table, one row per car: name, plate, owner, status, how many orders it has taken, commission and cleaning fee, and the edit and deactivate actions at the end of the row.

On a phone the table keeps what is needed to find a car and act on it: the plate moves under the car's name, the less-used columns hide, and the edit button shortens to **Edit** / **编辑** so the row fits at 375px without scrolling sideways. Deactivating a car is left to wider screens.


## v1.8.1 - 2026-09-28

### The unassigned panel and the API know which cars are deactivated

v1.8.0 stopped the Turo sync placing bookings on deactivated (停用) cars, and taught the **Unassigned** panel to show them last, tagged, and never pre-selected. The orders page was not yet telling the panel which cars those were, so until now every candidate looked active. It does now.

The agent API's `GET /api/agent/pending-orders` carries the same fact: each candidate has a `deactivated` flag. Deactivated cars are still listed rather than dropped, because a person may still place a booking on one by hand; only the automatic placement skips them. The field is new, so existing callers are unaffected.


## v1.8.0 - 2026-09-28

### Deactivated cars are not given Turo bookings

Booking email names a model and never a plate, so a trip is placed on a
car only when exactly one car in the fleet answers to the model. A car
marked **停用** (deactivated) used to count as one of those — so a
second Sequoia 2016 kept on a placeholder plate, taking no trips since
May, left every Sequoia booking ambiguous and parked in 待分配.

Sync now never places a booking on a deactivated car by itself. But it
only *rules one out* for trips that began after that car's last
booking. Every sync re-reads every booking email, so switching a car
off re-judges its whole history at once; a trip it really took in April
must not move to its twin, and into the twin owner's ledger, because
it was switched off in May. Where the deactivated car was still taking
trips at the time, it stays a candidate and the booking keeps waiting
for a person or a plate — the same refusal to guess as before. A plate
typed by the operator still wins, deactivated or not.

The rule lives in `placeBooking` in `lib/turo-message-match.ts`, the
one place vehicles are chosen. A dry run of
`POST /api/assistant/email-orders` (`{"apply": false}`) now lists
`placedPastDeactivated`: exactly the bookings a deactivation would
move, so its effect can be read before it happens.

In the 待分配 panel a deactivated car loses its ★, is tagged 停用 and
ranks after the live candidates, but stays pickable — a trip it took
before being switched off is still its. When every car that answers to
the model is deactivated, the row says so instead of claiming the fleet
has no such car. (The flag comes from the orders page.)

Verified on nine rule cases modelled on the Sequoia pair, and end to
end against a copy of the database with booking mail in Turo's own
format: the June trip landed on the active car, the April one stayed
parked with two candidates, nothing was placed on the deactivated car,
and re-enabling it restored the old refusal.

## v1.7.4 - 2026-09-28

### Stripe onboarding asks whether the host is a person or a company

Payout accounts were created with `business_type: "individual"`, so a
host that is a company was walked through onboarding as a private
person — their own ID, their own bank account, the business nowhere.
The type is no longer set; Stripe's hosted onboarding asks for it.
No account had been created with the old value: every attempt so far
failed earlier, because the production Stripe account had not yet
enabled Connect.

## v1.7.3 - 2026-09-27

### Settings forms keep their save button on screen

The rental website settings and the fleet pricing rules end in a save
button far below most of what they edit. Both now have a save bar that
sticks to the bottom of the screen (above the phone tab bar), turns
amber with "Unsaved changes" once anything is edited, asks before the
page is left with edits unsaved, and saves on Cmd/Ctrl+S. On
/direct-booking the shortcut only answers while the rules tab is
showing, so it cannot submit a form the operator is not looking at.
The forms are unchanged server-action forms; the bar only adds.

The site content's Simplified and Traditional tabs show how many
fields are translated out of those filled in English, live as the
operator types. Traditional counts a field done when Simplified has
it, since the site converts that.

The site's three addresses each get Copy and Open buttons, and the
address card is wider so they are no longer cut off.

## v1.7.2 - 2026-09-25

### The rental website page has a launch checklist

/rental-site now opens with twelve checks on whether a stranger can
find the site and pay on it. Four stop bookings outright (not
published, no bookable car, Stripe payouts not active, no pickup
location); the rest cost bookings or reach (listed cars with no price
or no photos, no own domain, Google Analytics or the Ads conversion
missing, the confirmation email off or unsendable, Simplified Chinese
missing where English exists, no contact details, no logo). Each open
item links to where it is fixed — an anchor on this page, or the
direct-booking tab or fleet filter that holds it. Items that pass
collapse into one line of chips, and the panel folds itself when
everything passes.

The domain check asks the operator's domain for its robots.txt and
looks for that domain's own sitemap line, which only this site
serves -- one request proves DNS, TLS, routing and publishing. It
times out after three seconds and only asks names that look like
public hostnames, since the value is operator-typed.

## v1.7.1 - 2026-09-25

### Direct booking is split into tabs, with the car list first

/direct-booking stacked the header, pricing rules, seasonality,
locations and the confirmation email above the car list, so the list
an operator uses every day sat at the bottom. The page is now a
one-line header (live pages, share-ready cars, Stripe) and four tabs:
Vehicles (the default, with the car count), Pricing rules, Pickup &
return (with the location count) and Confirmation email (on/off).

The tab is in the URL (`?tab=rules`), and each save redirects back to
the tab it was made on, so the "saved" notice appears where the save
happened. All panels stay mounted, so switching tabs keeps edits not
yet saved; arrow keys move between tabs. The fleet table's `/`
shortcut only fires while its tab is showing.

## v1.7.0 - 2026-09-25

### Direct booking: the fleet list is a table, and fees have fleet defaults

The per-car cards on /direct-booking are replaced by one table: a
thumbnail (the car's first photo), plate and model, a listed switch,
the daily rate, insurance, deposit, tax, photo count and the next
booked dates. Search matches plate, model or Turo id (`/` focuses it);
filters (live, not listed, manual price, AI price, no photos, differs
from fleet, archived) show their counts; sorting covers plate, model,
price and next booking. Filter, search and sort live in the URL, so a
reload or a shared link keeps the view.

Most edits no longer need a form. The listed switch and the daily rate
save in the row (clearing the rate hands the car back to AI pricing).
Selecting rows opens a bulk bar: list, unlist, back to AI pricing,
fees follow the fleet, or set one field to one value across the
selection. Everything else is in an edit drawer that sends only the
fields that changed, so a bulk deposit change cannot wipe an insurance
figure set by hand.

Insurance per day, deposit, tax name and tax rate are now fleet
defaults in the pricing rules, like the weekly discount and mileage
already were. A car's own figure still wins; a blank one now means
"follow the fleet" rather than "none". The table shows a car's own
figure in bold with a dot and a fleet figure muted. Fleet defaults
start at zero and no tax, so nothing a renter pays changes until they
are set.

Fixed: a car's resolved booking terms always used the default AI
price multiplier (1.6) instead of the fleet's own setting.

## v1.6.3 - 2026-09-25

### The payouts page explains Stripe Connect errors instead of relaying them

Starting onboarding on a platform whose Stripe account has not turned
on Connect used to show Stripe's own English sentence — "You can only
create new accounts if you've signed up for Connect" — which reads to
an operator as their mistake, when it is a one-time switch on the
platform's account. The payouts actions now sort Stripe failures into
codes (Connect not enabled, Connect under review, Stripe not
configured, bad country) and the page explains each in the viewer's
language, with a link to Stripe's Connect setup where that is the fix.
Anything unrecognised still shows Stripe's words, so nothing is hidden.

The local dev server now takes a free port when 3000 is busy
(`.claude/launch.json` `autoPort`).

## v1.6.2 - 2026-09-25

### The contract says insurance is mandatory — and new contracts actually say it

The agreement's Insurance clause used to read that rentals include no
insurance and that the renter is charged per an ICBC quote. It now says
insurance is mandatory for every rental, cannot be declined, and is
charged per day at the rate on the first page. The first page's
insurance line states that rate: "$29.00/day x 3 days = $87.00,
mandatory". The rate stays on the first page rather than in the
clause because it is a per-vehicle setting, the same reason the mileage
clause points at the page instead of naming a figure. The clause
summary shown before payment says the same, in English and Chinese.

Changing the clause in code used to change nothing a renter signed.
Each workspace's template PDF is generated once, with the clauses
printed into it, and reused for every booking. Generated templates now
carry a fingerprint of the clause text; one generated from older text
is retired and rebuilt on the next booking. Retired, not deleted —
contracts already signed keep pointing at the PDF the renter saw. A
template whose description an operator has rewritten is treated as
theirs and left alone. Rebuilding also picks up the site's current
brand name and address as the Owner.

## v1.6.1 - 2026-09-25

### Insurance is part of the price, and tax is charged on rent only

A car with an insurance fee can no longer be booked without it. The
booking panel's "Include insurance coverage" checkbox is gone; in its
place is a line saying insurance is included and at what daily rate.
The server does not take the renter's word for it either — checkout
no longer reads an `includeInsurance` field at all, so an edited form
cannot drop the fee. A car with no insurance fee is unchanged.

Tax is now computed on the rent alone — after the weekly discount —
and no longer on insurance or collection fees. That is the operator's
rule and the base their GST/PST filings use. Instalment plans follow
the same rule period by period, so the periods still add up to the
quote. The tax line also reads "12%" rather than "12.000%".

Shipped in commit c4f1bef, whose message calls it v1.5.1: it was written
before v1.6.0 landed from another session and numbered against the
version it was based on.

## v1.6.0 - 2026-09-25

### Walkaround: the phone's own camera, and a shot list that guides instead of gating

The inspection app gives up ARKit. ARKit and the iPhone's photo pipeline cannot hold the back camera at the same time — measured on a real car — and the app had been giving the camera to ARKit for a LiDAR model of the car's surface. It now takes the camera back: photographs come from the full photo pipeline again, the file is written by the camera (`writtenAtCapture`) rather than encoded by the app, and the 0.5× and 1× lenses and tap-to-focus return. Twelve megapixels by default; forty-eight is a setting, because it is roughly four times the file on the phone, the upload and the server's disk. No LiDAR is needed, so a non-Pro iPhone can run it.

"Did they go round the car" is now answered roughly, by the gyroscope: each exterior photograph lights the slice of a 24-sector ring that the camera was facing, and the hint says which way to walk. The heading maths does not depend on which way round Core Motion's rotation matrix is meant — gravity, known in the device frame and straight down in the reference frame, picks the right reading — because the wrong reading does not flip left and right, it stops the heading moving at all.

And the shot list guides rather than gates. Steps advance on their photo count alone; there is no "this photo has no car in it" any more; the finish button appears with the first photograph, and the finish page lists what the plan still wanted as a reminder rather than a condition. An app that is wrong and insistent is an app people stop opening, and on a real car the old one told somebody photographing the rear that the rear was missing.

### Inspections accept an `exterior` region

Photographs used to be filed under one of eight corners and sides worked out from the camera's pose. Without ARKit there is no pose, and the honest filing for a walk-around photograph is "outside, position unknown" — `exterior`, shown as 车外 / 車外 / Exterior on the review page. The server refuses a region it does not recognise, so this has to be deployed before the new app uploads anything; sessions from the ARKit builds keep their corner regions and stay readable side by side.

### Also in the app

- **A crash on the first photograph, fixed.** The camera-roll copy made in v0.89 ran PhotoKit's change blocks inside a `@MainActor` type; Swift 6 infers such a closure as main-actor-isolated, PhotoKit calls it on its own queue, and the runtime isolation check traps before the block runs — with no compiler warning, because PhotoKit is an Objective-C import. All PhotoKit callbacks now live outside any actor. The same latent crash was in the old finish-page exporter, which never ran in testing.
- **The camera-roll read-back no longer raises false alarms.** Reading a just-created asset can return a file Photos is still importing, which hashes differently and looks exactly like a re-encode; the check now retries over a couple of seconds before saying the library altered anything.
- **Permission strings are edited in `project.yml`.** `xcodegen generate` rewrites `Info.plist` from it, which had silently reverted an earlier wording change.

## v1.5.0 - 2026-09-25

### Import a car's photos from its Turo listing

`POST /api/vehicles/:id/attachments/import` takes up to twelve image
URLs and stores them as the car's photos, in order — the first is the
cover on the rental site. The browser cannot copy Turo photos itself,
because Turo's image CDN sends no CORS headers, so the server fetches
them.

Because the server fetches what it is given, the check is an
allowlist: `https://images.turo.com/media/vehicle/images/…` only, no
redirects followed, image content types only, 8 MB per photo. Each
photo is saved as `turo-<imageId>`, and one already on the car is
skipped, so an import that failed halfway can simply be run again.

## v1.4.1 - 2026-09-24

### Crawlers may fetch a site's car photos and logo

A rental site's robots.txt disallowed `/api/`, which is where car photos
and the site logo are served from — so Google could index a car page
but not the photo on it, nor the images its structured data points at.
Those two routes are now allowed explicitly; the longer match wins over
the `/api/` block, and nothing else under `/api/` is opened.

## v1.4.0 - 2026-09-24

### The rental site in English, Simplified and Traditional Chinese

**Each language has its own address.** The site used to pick a language
from a cookie and the browser's Accept-Language. Google's crawler sends
neither, so it only ever indexed English, and a renter searching in
Chinese could not land on a Chinese page. Now English is at the root,
Simplified Chinese at `/zh-CN` and Traditional at `/zh-TW` — the scheme
the operator's company site already uses — on a custom domain and under
`/s/<slug>` alike. Every page carries hreflang for its siblings and
`x-default`, the sitemap lists all three with alternates, `<html lang>`
follows the URL, and the language menu is plain links a crawler can
follow. Stripe Checkout opens in the renter's language and sends them
back to the page they were reading.

**The operator's own words are translatable.** Site name, eyebrow,
headline, introduction, opening hours, footer and the headline numbers'
labels each have English, 简体 and 繁體 fields, edited on three tabs of
one form. Each field falls back on its own — a translated headline over
an untranslated footer is a Chinese headline and an English footer, not
an all-English page — and an empty Traditional field is the Simplified
one converted, before English. New fields for opening hours, a WeChat
ID, and up to four headline numbers.

**Traditional Chinese was wrong in ways nobody could see from Simplified.**
It was produced at runtime by a 250-character substitution table. An
OpenCC audit of all 1,491 strings found 89 common characters missing —
预订 rendered as 預订 — 52 characters converted in the wrong sense
(公里 became 公裡, 日历 became 日歷), and every message *function* passed
through untouched, so any string with a number or a name in it rendered
in Simplified. The Traditional messages are now generated by running
OpenCC (Taiwan standard and phrasing) over the source of every `zh`
block, which converts the text inside functions too. The output is
committed, reviewed as a diff, and CI fails if it is stale
(`npm run i18n:zh-hant`). Status and activity labels moved into a
messages module so they are generated with everything else. A short
override list fixes where OpenCC's phrasing picks the wrong sense here
(审核通过 is 審核通過, not 稽覈透過; 帳 and 台 as Taiwan writes them).

An operator's own text is converted characters-only. Vocabulary
substitution segments text it has never seen and invents words:
"列治文本地团队" (a Richmond local team) was read as 列治 + 文本 and came
out 列治文字地團隊.

**The look follows the operator's company site.** Inter, near-black
ink, pill buttons, 24px cards, a hero lit by two soft glows, and the
dark numbers card. Every tint is mixed from the site's accent colour,
so another operator's colour re-tints the whole site. New sections:
how booking works in three steps, and a contact block with address,
hours, phone, email, WeChat and a map link. Scoped to the public site;
the admin is unchanged.

Also fixed on the way: social-preview and structured-data image URLs on
`/s/<slug>` sites pointed at `/s/<slug>/api/…`, which 404s; the renter
saw "This prototype checkout flow is ready for the next step" after
paying; a car page with no intro told Google visitors they need not "go
back to Turo".

## v1.3.0 - 2026-09-24

### Google hears about the bookings its ads bring in

The rental site loaded a Google tag and then told it nothing. A paid
booking returned to the car page with `?checkout=success` and no way to
know which booking, or what it was worth, so Google Ads could count
clicks but never the bookings behind them — and a campaign that cannot
see conversions cannot bid on them.

Stripe now sends the visitor back with the Checkout session id. The
page looks that session up before reporting anything, and reports
only if Stripe says it was paid, for this car, on this operator's
site. The URL is public and anyone can type an id into it, so the id is
a key to look up, never a value to trust.

A paid booking then sends a GA4 `purchase` when the site has a GA4
property, and a Google Ads `conversion` when it has a conversion action
— a new **Google Ads conversion** field in the site settings, in the
`AW-…/label` form Ads gives you. Both carry the session id as
`transaction_id`, which Google de-duplicates on, so a renter reloading
the thank-you page is still one booking. An id that does not look like
one is refused with a message rather than silently dropped.

The value reported is the whole contract less the deposit and the tax:
rent, insurance and the collection fee. A three-month rental paid
monthly was still won by one click, and a bidder told that a $300
deposit is revenue will pay for clicks that only bring deposits.
Pressing pay also sends `begin_checkout`, valued the same way, so the
drop-off between the two is visible.

The site's home page now describes the business to search engines as
an `AutoRental` — name, address, phone, price range across the fleet —
for the local results a "car rental near me" search draws from. Car
pages already described their car. Both now escape `<` inside the
structured data, so a brand or model name can no longer close the
script tag it sits in.

## v1.2.0 - 2026-09-24

### Deposits go back from the admin, and refunds come out of the right account

**Settle a deposit from the order page.** Direct-booking deposits are
charged with the rent, not held, so nothing ever returned them — the
only way was the Stripe dashboard, and on a destination charge only
the platform account can refund at all. The order page now has a
Security deposit panel: the amount to refund defaults to all of it,
and lowering it asks for a reason. The renter is emailed the amount
and that reason, because a deduction they can read is a conversation
and one they cannot is a chargeback.

It happens once. The order is claimed in a conditional update before
Stripe is called, so a double click, a second tab or a retried request
finds nothing to claim — three simultaneous submissions produced one
refund and two refusals. If Stripe refuses, the claim is released and
nothing on the order has changed.

A deposit still unsettled three days after the car is back raises a
WARNING, which reaches email, and resolves itself once it is settled.

**Every refund used to be paid by the platform.** Direct bookings are
destination charges: the whole charge is transferred to the host the
moment it is captured. A plain refund on such a charge sends the
renter's money back out of the *platform's* balance and leaves the
host's transfer where it was — Stripe's documented default. Approved
cancellations and the webhook's own safety refunds (double-booking,
missing car) all did that.

All three now go through one helper that sets `reverse_transfer`, so
the refund comes back from the host. Because the transfer is the whole
charge, a partial reversal equals the refund exactly: a $300 deposit
refund reverses $300. Cancellations also hand back a pro-rata share of
the platform fee — nobody should earn on a trip that did not happen —
while deposit refunds do not, since the deposit was never in the fee
base. Charges with no transfer on them fall back to a plain refund.

## v1.1.0 - 2026-09-23

### Prices live on the calendar

The separate Price Calendar page is gone. Prices are set on the
operations calendar, where the fleet's days already are — one grid
that answers "when is this car free" and "what does that day cost"
instead of two pages that each answer half.

**Prices** in the toolbar draws what every visible day costs, with
hand-set days in bold against inherited ones. Editing reuses the
gesture the grid already had: pick a stretch of a car's row, and the
bar that offers Create order and a note now offers a price too.

Nothing new was invented for the interaction, and nothing was
rebuilt. The calendar's own comment explains why: "One div per day per
car is 71,000 elements on this canvas." Price labels are rendered only
for days near the viewport — the same window the day headers use — so
a fleet-wide grid gains about forty spans per row, not five hundred.

The browser resolves a day itself, running the same pure function the
server bills from: a price set on that day, then the model's price for
that day, then the car's flat rate. That costs one base rate per car,
a sparse map of hand-set days, and the seasonal curve — nineteen
numbers — rather than a price per car per day.

Saving patches the grid in place rather than reloading. Scroll
position and loaded chunks are the expensive part of this page and a
price has no bearing on either.

Scattered days still split into one request per unbroken run, so
picking the 12th, 13th and the 20th prices three days and not nine.

Verified against the running app: the toggle drew 160 labels across
five rows matching each car's rate, picking two days filled the span
to three, setting $199 wrote three rows and turned those three labels
bold without a reload, and Reset removed them and returned the days to
the car's rate.

## v1.0.2 - 2026-09-23

### Booking mail no longer matches cars of the wrong year

A Turo booking email names the car as "Toyota Sienna 2018" and never the plate, so TATO finds the car by its make, model and year. When more than one car answers, the booking is parked under **Unassigned** rather than guessed.

The year was not being enforced. Vehicle text is compared with spaces stripped, and one of the fleet's candidate names is `brand model` with no year — kept for mail that omits it. But it fired when the mail *did* state a year, too: `toyotasienna2018` starts with `toyotasienna`, so a Sienna 2018 booking matched all seven Siennas across six model years and was parked as ambiguous when exactly one car could have taken it. The same thing let a Range Rover Sport 2024 booking match a plain Range Rover 2020.

A year the email states and the car contradicts now rules the car out. A number that is part of the model's own name — the 1500 in "Ram 1500", a Peugeot 2008 — is not read as a year.

Checked against the live fleet of 129 cars before shipping: of the 193 distinct vehicle texts Turo could send for it, **62 now narrow further** (most to exactly one car), **none got worse**, and every car still matches its own listing name. Of the 16 bookings currently unassigned, four resolve on the next mail sync with no action needed (Sequoia 2015, Range Rover Sport 2024, RAV4 2021, Sienna 2018). The other twelve are not a matching problem: seven name cars that are not in the fleet at all (Hyundai Elantra 2023, Lexus ES 2019), and five are Sequoia 2016s, of which the fleet genuinely has two with different Turo listings.

Guest-message attribution uses the same matcher, so messages about those models now land on the right car as well.


## v1.0.1 - 2026-09-23

- **`applySqlitePragmas` silently skipped two of its three statements.**
  `PRAGMA journal_mode = WAL` returns a row, and `$executeRawUnsafe`
  refuses any statement that returns results, so it threw on every
  boot; one shared `try` swallowed the throw and `busy_timeout` and
  `synchronous` were never reached. The log line read
  `[prisma] SQLite pragmas not applied`, which looked like the
  Postgres path the comment above it describes rather than a bug, and
  it appeared dozens of times in every production build.

  Each statement now runs through `$queryRawUnsafe` — which accepts all
  three — inside its own `try`, so one failure cannot skip the rest.

  **The impact was smaller than it looked, and measuring it mattered.**
  Two things about the obvious reading are wrong: WAL was applied
  anyway, because SQLite runs the pragma and Prisma throws afterwards
  on the row it gets back (on a fresh database `journal_mode` still
  went `delete` → `wal`); and `busy_timeout` was already 5000 because
  Prisma sets its own on SQLite connections, so the statement that
  never ran was asking for what was already true. What the bug
  actually cost was `synchronous`, which stayed at FULL instead of
  NORMAL — an fsync on every write that was not needed, not the
  concurrency failure it first appeared to be.

  Verified by reading the values back on a fresh connection rather than
  by the statements not throwing, which the broken version also
  managed: `busy_timeout=5000`, `journal_mode=wal`, `synchronous=1`.

## v1.0.0 - 2026-09-23

### Season and weekend, fitted from your own trips

The income model in `lib/rental-estimate` cannot answer this, and it is
worth saying why rather than quietly using it anyway. Its seasonal
curve multiplies **monthly revenue**, and `estimateRentedDays` divides
that revenue by a *constant* per-day rate — so the fit attributes all
seasonality to how many days a car rents and none of it to what a day
costs. Multiplying a daily rate by July's 1.87 would count the same
effect twice. It has no weekday dimension at all, and the raw Turo
exports it was fitted from are no longer on disk to refit.

What does answer it is the order history. Every trip carries what it
was paid and the days it covered, and their ratio is exactly the
quantity wanted. Month and weekday indices are fitted from the
workspace's own trips over three years, and they sharpen on their own
as the fleet books more.

**Shrunk toward neutral by sample size**, with a prior of 20 trips —
the same device the segment and model adjustments use, for the same
reason: three trips in February cannot speak with the authority of
three hundred. Clamped to 0.6–1.8 so no bucket can double a price or
halve it, and a month with no history multiplies by 1 rather than
guessing from its neighbours.

**One point per trip, not per rented day.** Weighting by days would let
a single three-month rental set the index for three months on its own.

The index is centred on a typical **month**, not a typical trip. That
distinction looked cosmetic and was not: a fleet that books far more in
summer has its median trip sitting inside summer, so July reads 1.00
and every other month reads cheap. The ratios survive that; the level
does not — and the level is what multiplies a rate calibrated to an
average day.

**Only cars the model prices follow the curve.** A rate somebody typed
is a flat statement about what they want for the car, and bending it by
month would be overruling them with an average. The chain is now: a
price set on that day, then the model's price for that day, then the
car's flat rate.

Direct booking shows the fitted curve — twelve months, the trip count
behind it, and the typical day it is measured against — because a model
quietly changing prices is worse than no model.

Verified: July reads dear and November cheap against seeded history; 3
trips cannot move a month that 80 trips can; shrinkage lands exactly
half-way at the prior; one long cheap rental barely moves its month; a
Friday premium is picked up; zero, negative and unparseable rows are
dropped; and a hand-set day still overrides the seasonal price for that
day alone.

## v0.99.0 - 2026-09-23

### Collection and return, priced

**Pickup & return** on the Direct booking page is a short list of
places a car can be handed over, each with a fee per leg. Renters
choose from it; they cannot type an address. Turo works the same way
and for the same reason — a typed address is a promise somebody has to
keep, and an operator cannot price a delivery to a street they have
never seen.

Fleet-wide, not per-vehicle: the cost of meeting a renter at the
airport is the cost of the drive, which does not change with which car
is being driven there.

Collection and return are chosen separately, so a car picked up at the
airport and dropped at the shop is charged one leg, not two. The
default location is preselected and is normally free.

**The fee is taxed with the rest.** Delivery is a service the operator
performs, so it joins rent and insurance in the tax base rather than
sitting outside it. On an instalment plan it is charged in full with
the first period — splitting a one-off across instalments would mean
still owing part of the airport drive in month three.

The chosen places are written onto the order as label and address
together, so a handover has somewhere to go rather than a nickname
somebody has to look up. Fees are resolved from the list on the
server; a fee sent by the browser would be a fee the browser could
choose.

Removing a location deactivates it rather than deleting the row, so a
place named on a past order stays resolvable.

Verified against the running app: two locations saved (a free shop and
a $65 airport), both selects rendered with their fees, and switching
pickup to the airport moved a 3-day booking from $602.40 to $675.20 —
$65 of fee and $7.80 of tax on it, matching 12% of (216 + 54 + 65) to
the cent.

## v0.98.0 - 2026-09-23

### A price for one particular day

**Price Calendar** in the sidebar shows a month of one car's prices and
lets you set any of them by hand. Days follow the vehicle's rate until
somebody disagrees with a specific one; a repriced day is drawn in bold
against the inherited ones, because the question an operator opens this
to answer is "which of these did I set myself".

Same resolution a short-let system uses, and the reason the quote had
to change shape: rent is now **summed over the rented days** rather
than multiplied out. With no repriced days that is arithmetically
identical, and with one it is the only thing that can be right. Seven
days at the base rate and three over Christmas at a holiday price now
produce one honest number.

Selecting scattered days sends **one request per contiguous run**.
Picking the 12th, 13th, 14th and the 20th prices four days, not nine —
a single from/to spanning the selection would have swept up everything
between.

Clearing a day **deletes its row** rather than writing the inherited
number into it. A stored copy would freeze at whatever the rate was on
the day somebody cleared it, and stop following the rate it was
supposed to fall back to.

The instalment plan slices the same per-day schedule, so a 95-day
booking with a repriced fortnight inside it still has periods that sum
to the quote. The Stripe line item became a single amount with the day
count in its description: days can be priced individually, so there is
no unit price that multiplies out to the right number.

A range is capped at 400 days, and the writes go through one upsert per
day inside a transaction rather than a delete-then-recreate — a failure
half-way through leaves the untouched days priced as they were instead
of cleared and not yet rewritten.

Verified against the running app: three days repriced to $155 against a
$72 base give a 5-day booking spanning them $609 (72 + 155x3 + 72)
while an identical 5-day booking elsewhere in the month stays $360; the
tax follows the real rent; the activity log shows the run-splitting
writing 09-12..09-14 and 09-20 as two separate ranges; and a day
outside the booked range is never charged.

## v0.97.0 - 2026-09-23

### Cars price themselves

Turo publishes no prices we can import, so the income model already in
this repo does the job instead. A vehicle with no rate typed on it is
now priced from `lib/rental-estimate` -- the catalogue's value for that
model-year, through the same fitted per-rented-day curve
`/investment-ranking` uses -- and is bookable without anyone opening
its card.

**`bookingDailyRate` stops meaning "the price" and starts meaning "the
price a person typed."** Null is not missing data; it is the operator
leaving the model in charge. A typed price always wins, including one
below the suggestion, because disagreeing is the entire point of
letting them type.

That changed what "bookable" means. It used to be a column test,
`bookingDailyRate > 0`, which a database query could answer. It cannot
any more, so every place that asked -- the site fleet, the vehicle
page, the reserve page, checkout, the publish gate, two admin counts --
loads its candidates and resolves them in code. Fleets here are
hundreds of cars, not millions of rows.

**The suggestion is not the model's raw output, and the difference
matters.** `netRevenuePerRentedDay` is fitted on what Turo *paid out*
per rented day, net of their cut. Taken literally it would have priced
this operator's Ford Explorer at $38 against the $89 they charge.
Turning a net payout into a list price needs a number nobody has
measured, so it is a setting -- **Suggested price multiplier**,
defaulting to 1.6, the median ratio between this fleet's own manual
prices and the model's figure. The admin shows both numbers, so what
the multiplier is doing is visible rather than baked in.

Model matching is punctuation- and case-insensitive, so `CX-5`, `CX5`
and `cx 5` all find the same catalogue row. A model that is not in the
catalogue gets **no suggestion at all** rather than a conjured one --
the operator would have no way to tell the difference -- so such a car
stays unbookable until somebody types a price.

The admin says which is which: an `AI priced` badge on cars the model
is pricing, the suggested figure as the rate field's placeholder, and
under it either "Blank means AI pricing: $74/day, from $46/day earned"
or, for a manually priced car, what the model would have said.

Verified across the fleet: 5 of 5 vehicles match the catalogue, a
mixed fleet lists and sorts correctly with two cars priced each way,
an uncatalogued unpriced car drops out of the listing entirely and
returns the moment a price is typed, a stored 0 reads as unpriced
rather than free, and moving the multiplier to 2.0 moved both
AI-priced cars on the public page while leaving both manual ones
alone.

## v0.96.0 - 2026-09-23

### Fleet booking policy, and the cars that disagree with it

Three settings an operator actually changes -- the weekly discount,
the shortest booking they will take, and how far a renter may drive
per day -- set once for the whole fleet on the Direct booking page.
Defaults are 30% off at a week, no minimum, 100 km a day.

**A vehicle overrides by filling a field in, and inherits by leaving
it blank.** The alternative -- seeding each car with a copy of the
default -- would mean an operator who raises the mileage allowance has
to visit all of them. Blank fields show the fleet value as their
placeholder, so what a car will actually do is readable without
opening anything else.

The excess-kilometre rate is settable too, which was not asked for and
is not optional: the rental agreement states the allowance and the
overage rate in the same clause, and a contract reading "100 KM per
Day and $0.12/km" while the fleet allows 200 is worse than no clause.
That clause now points at the figures printed on the agreement's first
page, which are filled per booking from the vehicle's own resolved
policy.

**The weekly rate applies to the whole rental once it reaches seven
days**, not to complete weeks. "A week or more is 30% off" fits in one
sentence; "30% off the first seven days and full price for the other
three" takes a paragraph and still reads like a trick. On an
instalment plan the discount is decided by the booking's length rather
than each period's, so a five-day tail period keeps the weekly rate
the renter was quoted.

The renter sees the list price struck through, the saving on its own
line, and the mileage allowance beside the total. A discounted price
with nothing saying why reads as the price being wrong.

Pricing is resolved server-side on every path that takes money. The
browser prices with the same numbers, but a discount the client chose
for itself would be a discount anyone could choose.

### Fixed

- **`getBookingPolicyForVehicle` could silently ignore a vehicle's
  overrides.** Its parameter marked them optional, so a caller loading
  a vehicle with a `select` that omitted those columns would hand over
  `undefined` for each one and the car would quietly fall back to the
  fleet policy -- priced wrongly with nothing to show for it. They are
  required now, which makes that a compile error. Every existing
  caller already passed a fully-loaded vehicle.

## v0.95.1 - 2026-09-23

- **The renter's booking page had TATO in the browser tab.** Every
  other pixel of it was branded for the operator -- header, accent,
  footer, contact details -- but the page exported a static
  `metadata` carrying only `robots`, so the title fell through to the
  root layout's. A renter on the operator's own domain, looking at
  their own booking, saw somebody else's name above it. It now takes
  the rental site's brand, falling back to the workspace name, and
  stays `noindex` either way.

## v0.95.0 - 2026-09-23

### A renter can ask, and a host can answer

The confirmation email now carries a link to the booking itself. There
is no account to log into, so the token in that URL is the entire
authorisation -- looked up on its own, never alongside an id, and
refused before it reaches the database when it is too short to be one.
The page is `noindex`, and it renders inside the operator's own brand.

On it the renter sees what they paid, what is still owed, the
instalment schedule, and two things they could previously only get by
telephone: move the dates, or cancel.

**Both are requests, not actions.** Approving is the operator's,
because a date change has to clear the rest of the fleet's calendar
and a refund is money leaving the business. Change Requests is the new
queue; each pending one also raises a WARNING alert, so it reaches
email rather than waiting to be noticed, and resolves itself the
moment it is answered.

**The cancellation policy**: free up to 48 hours before pick-up, one
day's rent kept after that, and the deposit never touched -- it is the
renter's money held against damage to a car they never collected. A
trip that has already started is an early return, which the agreement
charges in full, so it cannot be cancelled here at all.

The refundable figure is captured **when the renter asks**, not when
the host answers. The 48-hour window keeps closing, and a number
recomputed at approval would quietly answer a different question than
the one the renter was shown.

Two checks that only matter when they fail. Requested dates are tested
for clashes when the renter asks *and* again when the operator
approves, because the fleet moves in between and only the second one
commits. And a cancellation whose refund cannot be sent is **refused**
rather than recorded: a booking marked cancelled while the renter's
money sat where it was is the one state nobody can see is wrong from
the outside.

`Order.renterToken` is a unique column on a populated table -- the
exact shape that crash-looped production in v0.88.0. The CI guard
caught it before it shipped, and the additive DDL went into
`scripts/schema-predeploy.sh`. Verified both ways: the check fails
without it and passes with it.

Verified end to end: the token mints on checkout and loads the
booking, a short or wrong token finds nothing, the quote is correct at
72h / 48h / 47.9h / 1h / 0h / -5h, the penalty never eats the deposit,
a second request is refused while one is pending, the alert is raised
and then resolves on an answer, and approving with no way to refund
leaves the order booked and the request pending with the failure
logged.

## v0.94.0 - 2026-09-23

### Long rentals are billed by period

A three-month booking is several thousand dollars, and asking a renter
to put all of it on one card is how a long rental stops happening. A
booking longer than 30 days is now split into 30-day periods: the
first is taken at checkout with the deposit, the rest become
instalments the operator collects as each period begins.

There is no threshold beyond one period, because a 30-day booking
split into a single "instalment" would be the same charge wearing a
schedule.

**The order is worth the whole booking, not what the card was
charged.** `totalPrice` records the contract value and the instalment
rows record the schedule -- which is what `OrderPayment` was built for:
"a long rental is not one payment, and recording it as a single
totalPrice loses the only question anybody asks about it midway
through: how much is still owed." `dueAt` is new, because a generated
schedule without due dates is not a schedule.

The renter sees the whole arithmetic before paying: every period with
its dates and amount, the booking total de-emphasised, and **Due
today** as the large number. Both figures matter and neither may be
the only one on screen.

Only the first period goes through Stripe, and that is worth saying
plainly: the platform fee is charged on it alone. The rest are settled
off-platform.

The confirmation email now says `Paid today`, with `Booking total` and
`Still to pay` alongside it on an instalment plan and absent on a
single payment. `{totalAmount}` deliberately keeps its name and now
means what was actually charged -- a template an operator saved before
today sits it next to "Total paid", and that line has to stay true.

Verified that splitting invents and loses nothing: for 4, 30, 31 and
95 days the plan's total equals the single-payment quote to the cent,
period days sum to the booking, the deposit rides on the first period
only, and dueNow + dueLater = total. Through the webhook: the rows sum
to the contract value, the paid row carries what Stripe actually took,
outstanding equals dueLater, and a retry does not double the schedule.

One deliberate asymmetry: the schedule is recomputed at webhook time
from the vehicle's current rates while the card was charged from the
rates at checkout. If a rate is edited in the seconds between, the
paid row says what was really taken and the rows no longer sum to the
order's value. That is the honest record, so it is kept -- and logged
as `direct_booking_instalments_mismatch` rather than left silent.

## v0.93.0 - 2026-09-23

### The paper agreement, signed online

The car sharing agreement that was being printed and signed by hand is
now a contract the renter signs from the confirmation. Every clause is
transcribed verbatim from the operator's own document -- a paraphrase
that reads better is a different contract.

It is generated in three parts, and the split is the whole trick:
a details page whose boxes are drawn at known positions, the clauses
as flowing text, and a signature page. Only the first and last carry
fields, because field coordinates have to be known in advance and text
that reflows cannot tell you where it landed. Four pages, seventeen
fields.

**The renter cannot retype the price.** Fourteen of those fields carry
the booking's own facts and are addressed to a signing order no
recipient holds: they print onto the contract but are never handed to
the person signing it. The renter is offered exactly three -- their
address, their signature and the date. Beginning mileage stays blank
for the odometer reading at handover.

Sent automatically when a direct booking is paid, prefilled from the
order, and idempotent: a webhook retry reuses the existing envelope
rather than sending a second contract.

**The credit-card box is not reproduced.** The paper form ends with
the front of a card and its CVV. Storing a card number is
PCI-regulated and storing a CVV is prohibited outright, with no
exception for internal use; a form in a filing cabinet and a web
application with database backups are not the same undertaking. The
clause requiring a payment method for subsequent charges is kept, and
what the contract records instead is the card already held by
Stripe -- `VISA ending 4242 (held by Stripe)` -- which is what that
clause actually needs.

### Fixed

- **The signing email introduced itself as TATO.** Fine when an
  operator sends a contract from the admin app, wrong for a renter who
  booked on the operator's own domain and had never heard of us. It
  now carries the rental site's brand, with TATO as the default for
  every existing caller.

## v0.92.0 - 2026-09-23

### The renter hears back

A direct booking took the money and then said nothing. The renter got
a Stripe receipt and no word from the person whose car they had just
rented. Now a confirmation goes out when the payment clears, with the
vehicle, the dates, what was paid, the deposit and a booking
reference.

**The wording is the operator's, not ours.** Direct booking -> the
Confirmation email panel is a real editor: subject, body, an
enable switch for operators who confirm by phone instead, and thirteen
variables you insert by clicking them, at the caret, in whichever
field you were last typing in.

The preview beside it is rendered **by the same functions that send**,
not a mock-up. That matters for one behaviour in particular: a line
that reduces to a bare label is dropped rather than sent as "Security
deposit:" with nothing after it. Delete `{depositAmount}` from a line
and you watch the line disappear, which is the only way that rule is
discoverable.

The brand, reply-to address and phone number come from the rental
site's settings, falling back to the workspace name. A renter who
booked on the operator's own domain should not find TATO in their
inbox.

Sending never fails the webhook. It is called after the order exists
and the host has been paid; a mail outage there would otherwise fail
the webhook, and Stripe would retry an order we had already created.

Verified end to end against the sender, not just the editor: the
deposit line vanishes on a booking without one, the switch suppresses
the send, a booking with no renter address is skipped, and the
subject and body come back rendered with the operator's own text.

## v0.91.0 - 2026-09-22

### The Turo half of a private-site booking

A booking taken on your own website blocks the car here immediately.
It does not block it on Turo, and nothing can make it: Turo closed
third-party API access in April 2023, publishes no iCal in either
direction, and blocks automated traffic at the edge. Until somebody
goes to Turo and marks the dates unavailable by hand, the same car can
be booked twice.

So the fleet assistant now says so. Every direct-website booking on a
car that is also on Turo raises a warning naming the plate and the
dates, linked to the order. It rides the existing alert digest, so it
reaches email on the next scheduled scan rather than needing a channel
of its own.

**It is a detector, not something the checkout webhook fires.** A
webhook fires once: if it fails, nobody is ever told, and if the trip
is later moved or cancelled, whatever it created still names the old
dates. A query cannot miss a booking and cannot go stale — and this
one also covers every booking taken before today.

**One alert per booking, never one for all of them.** An aggregate
would be acknowledged once and then silently absorb the next booking,
which is the failure this file is written to avoid.

Acknowledging is what "I have blocked it on Turo" means here, because
that fact lives only on Turo and cannot be read back. Acknowledgement
survives later scans, so the reminder stops. Move the dates and the
text changes, which clears the acknowledgement and surfaces it again —
correctly, because the dates blocked on Turo are now the wrong ones.

Cars that were never on Turo are skipped, by two tests: trips that
arrived from Turo for that car, or a Turo listing name or code on it.
The first is the stronger one — a listing name can be left blank, but
trips do not arrive from a marketplace a car is not on. Without this a
fleet listed nowhere else would collect a permanent, unresolvable
warning for every sale its own website made. Hand-typed offline orders
are skipped too: they never touched a public site, so there was no
race.

Verified against seven cases: fires for a future direct booking on a
Turo-listed car; stays silent for a car never on Turo, for a hand-typed
offline order, for a finished trip and for a cancelled one; the
acknowledgement survives a rescan; and moving the dates brings it back.

This is deliberately the whole of the Turo-side work for now. Driving
Turo's own unavailability UI from the operator's logged-in browser is
possible — the message bookmarklet already proves the shape — but it
breaks on any Turo redesign and a write sits closer to their terms
than the reads do. That cost is not worth paying until a private site
takes more bookings than a person can block by hand.

## v0.90.0 - 2026-09-22

### A rental website of your own

Direct booking has been one shareable link per car: a link you send to
somebody who already knows you. A **Rental website** is the other
thing — a front door a stranger can find. Same fleet, same
availability, same checkout; what is new is a domain that is not ours,
a brand that is not TATO's, and pages a crawler can read.

`Rental website` in the sidebar sets it up. A site has a name, a
tagline, homepage copy, a logo, one accent colour, contact details, a
footer notice, and an optional Google tag. It is a draft until you
publish it, and **publishing is refused while no vehicle is bookable**
— a site advertising an empty fleet is worse than no site, and being
told it is live while it shows nothing is the worst of both.

Every site keeps a `/s/<slug>` address on this host forever, so it
works before a domain is bought and still works when DNS breaks. Point
a CNAME here and enter the domain, and the same pages answer on it:
the home page with the fleet, and `/cars/<make-model-year-id>` for each
car. The readable words are cosmetic — the trailing id is what is
looked up, so renaming a car never breaks a link somebody already has.

**The fleet page answers the only question a renter has.** Pick two
dates and each car says Available or Booked for those dates, free ones
first, against the same `Order` table the calendar and the conflict
checks read. Turo trips are in there too, so a car busy on Turo is
already shown as busy here. The filter is a plain GET form: no
JavaScript, every state is a URL you can send to a passenger, and a
crawler following the bare page still reaches the whole fleet.

**What search engines get.** Per-page titles, descriptions, canonical
URLs and OpenGraph tags on the operator's domain; `schema.org/Car` with
a `UnitPriceSpecification` in `DAY` units, which is what stops Google
reading a daily rate as the price of the car; a `sitemap.xml` listing
the home page and every bookable car; and a `robots.txt` that differs
by host. On a site's domain everything a renter sees is open. On this
host the rule is inverted to an allow-list — it is an admin
application whose only intentionally public page is `/reserve/`, and a
deny-list there would silently expose the next admin page somebody
adds. `/s/` is closed on both: a site reachable at two addresses is two
copies of the same listings competing in the same results, and the
domain is the one being advertised.

`/reserve/<id>` keeps working and now carries a canonical pointing at
the site's own URL when one exists, so shared links keep their
destination without splitting its ranking.

**Resolution happens in server components, not `middleware.ts`.** The
obvious design is a host allow-list in middleware, and it would have
shipped broken: middleware runs on the Edge runtime, where Prisma is
unavailable and `process.env` is inlined at *build* time — and this
image is built in Docker with none of Railway's environment present,
so `NEXT_PUBLIC_APP_URL` would have compiled to `undefined` and matched
no host at all.

Three boundaries are enforced on every public read rather than checked
once: the site must be published, the car must belong to that site's
workspace, and the car must be listed and priced. A car the operator
has not put on the site 404s even to somebody holding its id.

### Fixed

- **Stripe sent renters back to the wrong brand.** `getAppUrl` prefers
  `NEXT_PUBLIC_APP_URL` over the request's own origin, which is right
  for the admin app and wrong for a checkout that started on a
  customer's domain: the renter would have landed on `tatocar.co`
  after paying, looking at a page branded for somebody else. Return
  URLs now come from the site that owns the car.

- **Every photo-less car page scrolled sideways on a phone.** Predates
  this release and affected `/reserve/<id>` the same way.
  `aspect-[16/10]` with an unconditional `min-h-[20rem]` makes the
  browser derive the *width* from the height — 320px tall at 16/10 is
  512px wide, 137px past a 375px screen. Measured at 375: 528px before,
  375px after.

- **The address slug's `pattern` attribute was never enforced.**
  `[a-z0-9-]+` compiles under the RegExp `v` flag that browsers use for
  `pattern`, where a bare `-` in a character class is a syntax error;
  the browser threw on every render and validated nothing.

## v0.89.2 - 2026-09-22

- **CI now proves a deploy can boot, not just that it compiles.** The v0.89.1 outage got through a green build because nothing in CI ever applied the schema to a database that already existed — type-checking and `next build` say the code is valid, and say nothing about whether `prisma db push` will accept it at boot. The new step does to a throwaway database exactly what the container does to the real one: build it with the schema from the commit the running deploy was made from (`github.event.before` on a push, the base SHA on a pull request), run the same additive DDL the entrypoint runs, then `prisma db push` with its guard armed. A refusal fails the build, with the two ways forward spelled out and `--accept-data-loss` explicitly ruled out.

  Verified both directions before shipping: against the v0.82.0 baseline it passes, and with the additive DDL removed it fails with exit 1 — a check that cannot fail is not a check.

  No rows are inserted, which surprised me and is worth recording: Prisma decides from the schema diff, not from what is in the tables, so an empty database of the old shape reproduces the v0.88.0 failure exactly. Seeding would be slower, would couple this step to every required column in the repo, and would catch nothing more.

  The additive DDL moved out of `scripts/docker-entrypoint.sh` into `scripts/schema-predeploy.sh` so that the entrypoint and CI run the same file. A guard that tests something other than what the container does is a guard that passes while production is down.

## v0.89.1 - 2026-09-22

- **Hotfix — production crash loop on every deploy: `prisma db push` refused the v0.88.0 schema.** `tatocar.co` returned a 502 on every route from roughly 06:40, and every scheduled job against it failed the same way. v0.88.0 added `OrderAttachment.shareToken String? @unique`; on SQLite a unique constraint is a separate index, and `prisma db push` will not add one to a table that already has rows without `--accept-data-loss`, because it cannot know the existing values are not duplicates. It exits non-zero, `scripts/docker-entrypoint.sh` runs under `set -eu`, so the script ended before `next start`, Railway restarted the container, and the next boot failed identically — the same shape of crash loop as the v0.22.x ENOSPC one, from a different cause. Reproduced locally by building a database from the v0.82.0 schema, putting rows in it, and running the entrypoint's own command against it.

  The warning was vacuous in this case: the column is new, so every existing row takes NULL, and SQLite permits unlimited NULLs in a unique index — a duplicate was not possible. The fix is **not** `--accept-data-loss` in the entrypoint, which would wave through every future destructive change as well and disarm the one guard standing between a schema edit and the production database. Instead the column and its index are created before the push, by hand and under Prisma's own naming (`OrderAttachment_shareToken_key`), so `db push` finds nothing destructive left to do and runs with its guard intact. Both statements are expected to fail on every later deploy — "duplicate column name", "index already exists" — so they log and continue; nothing is masked, because the `db push` immediately after is still the arbiter. Additive and safe to delete once every environment has booted once on v0.89.1 or later.

  **The gap that let it through:** nothing in CI ever ran the schema against a database with data in it. A green build here means the app compiles, not that it can start.

## v0.88.0 - 2026-09-21

### Calendar subscriptions

**Subscribe** in the calendar toolbar mints a read-only `.ics` URL that an owner or a driver can add to whatever calendar app they already use — no account here, nothing to install. One for the whole fleet, or one per vehicle.

The token is the entire authorisation, so a feed is scoped when it is created: a per-vehicle link publishes that car and nothing else. Handing an owner a fleet-wide URL to show them their own car would show them everybody's, and the dialog says so in as many words. Minting twice for the same scope returns the same link rather than leaving an unlabelled live one behind; **Revoke** kills it immediately, and the feed keeps its last-read time afterwards so "why did my calendar stop updating" has an answer.

Events carry the renter, the car, the phone and the notes, and publish 60 days of history and 400 forward — a subscriber wants what is coming and enough of the past to recognise, not a year of finished rentals cluttering their phone. A cancelled trip is published as `STATUS:CANCELLED` rather than dropped, so a client that already has it removes it instead of keeping a booking that is not happening.

**Export only.** Turo publishes no iCal feed, so there is no inbound half to build; a one-directional feature is the honest shape here rather than a settings page with a permanently empty half.

The iCalendar writer is hand-rolled — the format we need is `VEVENT` with six properties, and the parts that actually break clients are the parts a library would hide while still being ours to answer for. Verified against the rules that matter: CRLF throughout and a trailing one, no line over 75 **octets** (folding counts bytes, and a Chinese renter name is three per character), continuations led by a space, and `;` `,` `\` and newlines escaped in that order — backslashes first, or the ones added while escaping commas get escaped again and the value arrives doubled.


## v0.87.0 - 2026-09-21

### Recurring orders

**Recurring order** in the calendar toolbar books a monthly renter in one go. Each cycle is one calendar month starting where the previous one ended — not thirty days, and not the same numbered day when the month is too short for it. A rental beginning on the 31st runs 31 Jan → 28 Feb → **31 Mar** → 30 Apr → 31 May: clamped where the month demands it, and back on the anchor day everywhere else, rather than drifting permanently onto the 28th.

The preview is the feature. This is the one button in the app that writes twelve orders, so the server works out every date and every collision and reports them without writing anything; the list shows each cycle, with the colliding renter named in red where there is one. Nothing is created until the operator has seen it, and when it is, all the cycles go in one transaction — half a series is worse than none.

### A conflict now says what it is a conflict with

Saving a trip that overlaps another on the same car has always been allowed (a fleet really does double-book and sort it out afterwards, and the grid paints both red). What it never did was say *which* trip, which sent the operator back to the calendar to hunt for something the server had already found. Creating, editing or duplicating an order now reports the trips it overlaps, by renter and dates, in the panel.

### Duplicate

The same trip again, starting when this one ends and running the same length — for the renter who extends and the regular who comes back. Who and how much carry over; deposit, cleaning fee, payment method and contract number do not, because copying those would claim money had changed hands for a trip that has not happened. A copy of a Turo trip is filed as offline, since it has no counterpart on Turo for the next CSV import to reconcile against.

### Payment schedule

A long rental is not one payment, and a single total cannot answer the only question anyone asks halfway through it. Orders now carry instalments — amount, date paid, payer, method — with a live badge reading **Outstanding $X · Paid $Y**, or **Paid off**. Outstanding is measured against the trip's own price, not the sum of the rows, so an empty schedule reads as everything owed rather than nothing.

### Trash

Deleting an order here was always a soft delete — `isArchived` set, the row and its files kept. Nothing ever showed that, so from the outside a mis-click was indistinguishable from a permanent loss. **Trash** lists what has been deleted, with dates, price and when it went, and puts any of it back. A restored trip returns as *completed* if its return date has passed and *booked* if it has not, rather than coming back as the cancelled thing it was turned into on the way out.

### Share one file with someone who has no account

Damage photos have to reach renters, adjusters and owners. The alternative people actually use is downloading the file and sending it by WeChat, which severs it from the trip it belongs to. Any attachment can now mint a link that opens without signing in. The token is 256 bits and per file: sharing one photo shares one photo, not the order, not the car, not the other files on it. Minting twice returns the same link rather than quietly breaking one already sent, **Stop sharing** revokes it immediately, and the served file carries `noindex` and no caching.

### The order panel is a bottom sheet on phones

It is a tall panel — fourteen editable fields, a fee breakdown, attachments, and now a payment schedule — and as a centred box on a 375px screen it was a small window onto a long document with dead space above and below. It now fills the width, anchors to the bottom, and takes 92% of the height, with its controls where a thumb reaches. Unchanged on desktop.

### Fixes

- **The Trash page 500'd on first load.** Its labels were handed from a Server Component to a Client one with a function among them, which React cannot serialise across that boundary. The label is a template string now.


## v0.86.0 - 2026-09-21

### Search finds trips the calendar has never loaded

The calendar's search box filtered what the grid had in hand, which is the dates you have scrolled near. That is the right behaviour for narrowing the view and the wrong one for finding something: a renter from last winter matched nothing, and "no results" was indistinguishable from "no such renter".

Typing two characters now also asks the server about **every** trip in the workspace — renter name, phone, notes, contract number, external order id, pickup and return location, and the vehicle's plate, nickname, brand, model and owner. A panel under the search box reports what it found:

- **Matching vehicles** as chips, first and always visible. On a phone that is usually the answer people actually want — "which car was that" — and tapping one opens that car's month view.
- **The trips themselves**, collapsed behind "Show N results", each with the renter, the car, the date, and **"not in view"** when it falls outside what is on screen. Capped at twelve with an honest "N more hidden — type something more specific", and scrolled inside itself so expanding it never pushes the calendar off the page.

Clicking a result opens the trip. If its dates are somewhere the grid can go, the grid goes there too. If they are not — the canvas covers 180 days back and 400 forward, and a trip from two years ago is off it entirely — the panel still opens and the grid stays put, rather than scrolling to the clamped edge and claiming to have found it a place on screen.

Results carry the whole order record, so the panel opens immediately with no second round-trip and no empty dialog while one is in flight.

### Fixes

- **The order panel closed itself on any trip outside the loaded window.** A self-healing effect closed the panel when the open order was missing from the grid's data, which is correct for a deleted trip and wrong for one that simply has not been fetched — so every out-of-window search result looked like a dead link. It now only closes when the trip's dates fall inside a chunk that *is* loaded.


## v0.85.0 - 2026-09-21

### A month view for one car

Every row gets a ▦ button that opens that car's calendar as months rather than a strip. The main grid is wide because it compares cars — it answers "which car is free next Tuesday". A single month on it is three screens wide at a readable column width, and nine on a phone, so "what does August look like for this car" was a question the timeline could not answer.

It opens scrolled to the current month, covering two months back and nine forward, with buttons to load six more at either end. Bookings carry the same colours as the grid, cancelled stays are struck through, and clicking a day with a trip on it opens that trip. Deliberately not infinite-scrolling in both directions: this is something you open, read and close.

### Cancelled trips are visible again

They used to be filtered out on the server, which made "this trip was cancelled" and "this trip never existed" identical on the calendar — and there was no way to see or check one here at all. A cancelled trip now draws a thin dashed strip along the bottom of its row with the renter's name struck through. It takes no lane, so it never makes a row taller, and it is not counted in "bookings in view".

### Row order, and two things the vehicle column now says

- **A sort toggle** in the Vehicles header cycles plate ascending → plate descending → grouped by owner, and remembers the choice. Plates sort naturally, so "9900-2" comes before "9900-10" rather than after it. Cars with no owner sort last under owner grouping, not first.
- **A blue T badge** on cars that are actually listed on Turo (they have a Turo vehicle code or listing name). Having Turo *orders* does not mean a car is currently listed: it can be listed with no trips yet, and it can keep old Turo trips long after being delisted.
- **+ Add vehicle** in the toolbar, opening the same dialog the rows use. It already created a vehicle when handed a blank id; it just never said so, and now it titles itself accordingly.

### Fixes

- **Weekday headers in the month view were one day out.** They were generated from `Date.UTC(2024, 0, 1)` — a Monday in UTC, but Sunday 31 December once rendered anywhere west of Greenwich. In Vancouver the header row came out Sunday-first while the cells were laid out Monday-first, so every date sat under the wrong weekday name.


## v0.84.0 - 2026-09-21

### Pick days on the grid, and do something with them

Click a day on a car's row to pick it, click another to fill the span between, click a picked day to drop it again. The selection is a set rather than a range, so it can have holes, and it belongs to exactly one car — a selection spanning two rows has no single answer to "which car is this about".

It fires on click, not pointer-down, so a pan that merely starts on a day does not pick it, and the drag handler already swallows the click after a real drag.

Three things live on the selection:

- **Create order** seeds the manual-order dialog with the car and the picked dates — return on the morning after the last day picked, because picking the 3rd to the 5th means three days, not two. It insists on an unbroken run: a selection with gaps has no single return date, and filling the gaps would book days you deliberately skipped.
- **A note.** Free text over that stretch of that car's calendar — "winter tyres fitted", "insurance lapses" — drawn as a grey band along the bottom of the row, click to delete. It is not a price, not a booking and not a block: it writes nothing anywhere else. Previously the only way to put words on the calendar was to create a fake order, and a fake order pollutes every revenue figure it touches. New `CalendarNote` model and `/api/calendar/notes`.
- **Cancel**, and Escape does the same.

### Select several bookings and act on all of them

A **Select** toggle turns booking bars into checkboxes instead of doors, and the selected ones can be pushed to their owners' ledgers in one go. After a CSV import every trip on an owned car needs the same button pressed, and there can be dozens of them.

Partial success is reported rather than treated as failure: a selection will usually contain a car with no owner assigned, and failing the whole batch for it would mean hunting for that car and deselecting it before anything happened at all.

### Search dims the other bookings instead of removing them

Searching used to delete non-matching bars from the rows that survived the filter. That leaves gaps that read as "this car is free then", which is the one thing a calendar must never say wrongly. Matching bars now stay lit and the rest drop to 15% — the row still shows its whole week.

### Fixes

- **The calendar was fetching notes in an endless loop.** `rangeEndExclusive` was a fresh `Date` on every render, so any effect listing it re-ran forever and its own `setState` fed the next render. Memoised, and the fetch is now keyed on the date strings it actually sends.
- **The first click of a selection broke the second one.** The gesture hint disappeared once something was picked, taking its line of height with it and pulling the grid up — so "click the first day, click the last" landed the second click on the row above. The hint no longer toggles.


## v0.83.0 - 2026-09-21

### The calendar is one long strip you scroll, not a page you turn

The grid used to be exactly 42 days starting on the Monday of whatever week you had focused, and prev/next swapped one 42-day block for another. Worse, the server only ever sent three months either side of today, so anything older simply was not on the calendar — the page's own comment pointed you at /orders for it.

Now every date exists at once and you scroll to it: 180 days back, 400 forward. The server still renders the chunks around today, so the grid opens with bars already drawn; everything else is fetched from a new `GET /api/calendar/orders` in 60-day chunks as you scroll toward them, 45 days ahead of arriving, so the dates are populated before they reach the viewport. A chunk that fails to load says so in a banner rather than leaving rows that look empty — an empty row and a car with nothing booked are otherwise identical, and only one of them is worth acting on.

Two decisions make a canvas that long cost nothing. The day columns and weekend bands inside a row are painted as repeating gradients instead of one element per day — 123 cars × 580 days is 71,000 divs, and that is what made a long canvas impossible before. And the day headers and booking bars are only rendered near the viewport (40-odd of 580 header cells at a typical width). Lane packing still runs over every loaded trip on a row, not just the visible ones: packing the visible subset gives a trip a different lane depending on what else happens to be on screen, which reads as bars hopping between rows while you scroll.

### The calendar remembers where it was

The address bar now carries the date you are looking at, plus the vehicle, owner, source and search filters — so a refresh, a bookmark, or a link pasted to a colleague all land where you were instead of back on today. Written with `history.replaceState` rather than through the router, since the server reads none of it and going through Next would cost a round-trip per keystroke.

The date shown beside the scrubber is now read from the scroll position rather than held separately, so it tracks where you have scrolled to and not merely where you last pressed a button.

### Refresh, without losing your place

A **Refresh** button that reloads orders only and keeps your zoom, scroll position, filters and search. Every other path to fresh data re-rendered the page and threw those away.

### Prev / next move a screenful, and a drag says how far it went

With no fixed block left to page through, prev/next now move one screenful of days — computed from the viewport width and the current zoom, minus two days of overlap so the edge you were reading is still on screen. The buttons say how far they will go ("← Back 11 days"). Dragging the timeline shows the same readout live, written straight to the DOM so a drag still never re-renders the grid.


## v0.79.0 - 2026-09-20

- **Field labels come from the hub, so a new sender needs no mini program release.** The mini program named each field from a dictionary compiled into the client. That held while TATO was the only sender; the day HostHub sends `room`, the message reads "room 302" until a new client version clears WeChat review — days, for one word. Labels are now `NotifyApp.fieldLabels`, set with `npm run notify-hub -- app:labels --app hosthub --labels '{"room":"房间"}'`, and `/api/v1/mp/inbox` resolves them per app at **read** time rather than send time: renaming a field updates messages already delivered, and nothing is copied into every stored payload. They ride at the response level keyed by app, not repeated on each item.

  A small default set covers vocabulary more than one app uses (内容 / 时间 / 车辆 / 类型 / 备注 / 来源 / 地点 / 金额); an app adds its own and may override a default without affecting its neighbour. An unnamed field still shows its raw name — never blank, and a visible sign something new arrived wanting a name.

  Writing the defaults nearly dropped `vehicle` as TATO-specific, which would have rendered "vehicle 7ABC" on every handover notification, because TATO's `fieldLabels` starts as `{}`. A fleet system has two apps that talk about cars; it is a default, and the verification now asserts TATO sends no unlabelled field.

## v0.78.0 - 2026-09-20

- **The mini program is registered to an individual, so `web-view` goes.** That subject cannot use `web-view`, which means a notification cannot open the sending system's own page. Checking what that actually costs showed the earlier estimate was too gloomy: of the five pages only `pages/webview` uses it. The task list — completing work, uploading photos — is native (`wx.uploadFile`), so a driver's day does not change, only the route to it.
- **The detail button does what it can instead of failing every time.** It used to navigate to `pages/webview` and show an apology on failure; under this subject that failure is certain. It now resolves per sender: a TATO message offers **查看任务** and opens the native task list; any other sender offers **复制链接**; no link, no button.
- `pages/webview` is **unregistered from `app.json`, not deleted.** The restriction belongs to the subject, not the code, and registering under a company later is the way back; the file's header says how.
- The real cost is recorded in the launch checklist rather than left in a conversation: HostHub and the wash bay have no native page here, so their notifications can only offer to copy the link. It falls due when those systems are connected.

## v0.77.0 - 2026-09-20

- **The hub's settings are in every example env file.** `.env.production.example` and `.env.railway.example` carried none of them, and the Railway file is the one copied when setting the service up. The dangerous omission was not the timezone but `NOTIFY_HUB_SESSION_SECRET`: with it and `SESSION_SECRET` both unset the hub throws in production rather than sign with a default, so following that file to the letter produced a mini program whose session endpoint returned 500 with no hint why.
- **`WECHAT_MINIPROGRAM_STATE` is no longer read by anything.** `miniprogram_state` became a column on `NotifyMiniProgram` when the hub landed, but the variable was still listed in three env files, the README, and the launch checklist — which told the reader to set it to `trial` before review "or messages will not arrive". Do as told, set a variable nothing reads, watch messages fail with no thread to pull. Every one of them — six files, counting both copies of the checklist — now points at the column.
- **`npm run notify-hub -- mini-program:set --app-id … --state trial|formal|developer`.** There was no way to change the state after `mini-program:add`, which made the corrected instruction unfollowable. Trial becomes formal on approval day, and that should not need a redeploy.

## v0.76.1 - 2026-09-20

- Documentation only. Every claim in the Dockerfile's `TZ` comment re-checked against the code and a live run (the same `2026-04-22T09:00` resolves to 16:00Z under America/Vancouver and 09:00Z under UTC — the seven hours it cites). Four held. The fifth was left incomplete by the hub, which added a third reader of the fleet's timezone: `NOTIFY_TIMEZONE`, falling back to `CSV_IMPORT_TIMEZONE`. The comment now names it and why it never reads the container clock: a page in the wrong timezone looks wrong, a WeChat reminder seven hours out looks ordinary.

## v0.76.0 - 2026-09-19

- **Build and run on Node 24.** Node 20 reached end of life in April; both places that pin it — `node-version` in CI and `FROM node:20-slim` in the Dockerfile Railway builds — were quiet about it, so production had run an unsupported runtime for five months with CI certifying it. Both moved together: bumping CI alone would have left a green build proving nothing about a container still on 20. 24 rather than 22 because 22 is already in maintenance (security fixes until 2027-04); 24 is active LTS to 2028-04.

  Checked beforehand: `node:24-slim` is published for amd64 and arm64, and no dependency declares an engines range excluding 24. The image itself was first built by the deploy (CI runs `next build` on the runner, not Docker); it came up healthy with the database check passing, which is where a native-module problem across two majors would have shown. No `engines` field — it would restate these two lines and warn on every `npm ci` from a machine still on 22.

## v0.75.3 - 2026-09-19

- CI only. `actions/checkout` and `actions/setup-node` from v4 to v7: v4 is built on Node 20, which GitHub was forcing onto Node 24 with a deprecation notice on every run. Straight to v7 rather than v5 (the first major on node24, already two behind); the behaviour changes in between were checked against this workflow — checkout v7 blocks fork checkouts under `pull_request_target`/`workflow_run`, which it does not use; setup-node v6 limits automatic caching to npm, which is the `cache: npm` it already pins.

## v0.75.2 - 2026-09-19

- CI only. **`npm run check:docs`** keeps the two copies of the launch checklist in step: `docs/wechat-mini-program-launch.md` and the HTML published as the Artifact page. It compares what must never differ — the same steps in the same order under the same phases, and the same errcode table — and deliberately not their prose, since a table in Markdown and a pair of cards on a page are rightly different shapes. Steps pair by id (`data-id` in the HTML, a trailing `<!-- id:… -->` on the Markdown item); an untagged item would silently drop out, so the tagged count is checked against the checkbox count. Verified against six kinds of drift, all of which fail with the file and id named. It cannot check the **published** Artifact, which sits behind claude.ai auth — republishing after an edit stays a human step, and the checklist says so.

## v0.75.1 - 2026-09-19

- Documentation only. `docs/wechat-mini-program-launch.md`: the order of operations for turning the hub on, sequenced by dependency, with the traps called out where they bite (the AppSecret shows once; a `phrase` field takes five characters and rejects the whole message at six; the timezone must not be the server's) and an errcode table for when someone says they are not getting anything. Platform rules are marked as WeChat's to confirm. Linked from the README.

## v0.75.0 - 2026-09-19

### A notification channel three systems can share

Staff work in WeChat, and TATO, HostHub and the wash bay all need to reach them there. Three mini programs is the obvious shape and the wrong one: an openid belongs to one appid, so the same person would bind three times and appear as three strangers. One mini program is the channel; the hub owns its credentials, subscriber bindings and quota, and knows nothing about what any message means.

`POST /api/v1/notify` with a per-app API key (`ntfy_…`, stored hashed, individually revocable). Callers name a **channel** and a logical **template** (`task`, `alert`) — never a template id, an appid or a mini program path. Apps are isolated: a key addresses only its own app's channels. A channel is the routing unit, as fine as one person or as coarse as a crew, many-to-many with subscribers. `NotifyApp.miniProgramId` is why selling HostHub later is `app:move`, one row, rather than a rewrite. Provisioning is `npm run notify-hub -- status | mini-program:add | template:set | app:add | key:mint | channel:add | tato:sync`.

### One authorisation buys one message

WeChat's one-off subscription grants exactly one message per accepted tap, grants accumulate, and there is no API to read the balance. The first integration treated a tap as a permanent switch: the first message arrived, every one after it came back 43101 and was discarded silently, and the staff schedule kept showing "WeChat alerts on". The hub now counts grants, spends before sending (refunding on any failure other than 43101), and zeroes on 43101. Priority floors — high spends the last slot, normal needs two, low three — stop routine traffic eating the slot an urgent handover needed. The balance shows in three places: the schedule, the mini program's banner, and a per-subscriber `no_quota` in the API response so a caller can fall back to email. The legacy send path turns `wechatNotificationEnabled` off on 43101, so the old screen stops lying too.

### Correctness fixes found building it

- Access tokens come from `stable_token`. `/cgi-bin/token` mints a new one and invalidates the last — harmless on one container, intermittent 40001s on two.
- Time fields render in the fleet's timezone (`NOTIFY_TIMEZONE` → `CSV_IMPORT_TIMEZONE` → America/Vancouver), not the server's. A UTC container would have put every reminder seven or eight hours out, looking perfectly ordinary.
- Field lengths are derived from the field name: `phrase` takes 5 characters, `thing` 20. The old code allowed 10 for a phrase field, which WeChat rejects as 47003 for the whole message.
- `server-only` is now a real dependency. Next aliases it internally, so nothing outside the bundler could load a module that imports it; the CLI runs under `--conditions=react-server`.

### TATO sends through it

Staff task notifications go through `lib/notify-client.ts` to a `staff:<id>` channel created on first use. In-process by default — the hub lives in this app — and over HTTP once `NOTIFY_HUB_URL` and `NOTIFY_HUB_API_KEY` are set, so moving the hub out is configuration. A send never throws: email and SMS have already gone. Deduplicated on the task, the action and `updatedAt`, so a retried save sends once and a genuine second edit sends again. A transitional bridge keeps the existing staff-code login and subscribe routes feeding the hub.

### The mini program is the channel's client

New pages: `pages/message` (the landing page every subscribe message links to — the path is fixed), `pages/bind` (join a channel by code, several per person), `pages/webview`. TATO's own task list is untouched and reachable. Topping up runs on every open, after every join and from the banner, because someone who ticks "always keep this choice" tops up silently from then on — the only way a balance recovers by itself.

### Bind codes on the staff schedule

Each staff card shows the channel's bind code (click to copy), how many accounts are bound, and how many messages are left — red at zero. Channels are created on render, the same way the page already generated mini program codes. Copying to the clipboard no longer fails into the console when the browser refuses it: both that and the existing **Copy link** now say so.

## v0.26.0 - 2026-08-18

### Fleet assistant

New `/assistant` page: ask about today's schedule, booking conflicts, revenue, or unread Turo messages, and get answers grounded in live fleet data. Powered by Kimi (Moonshot AI) — set `KIMI_API_KEY` to enable; without it the page explains it isn't configured rather than erroring.

**The model never queries the database and never takes an action.** `lib/assistant.ts` gathers a factual snapshot in plain code — fleet size, what's on rent, this month's revenue, the next 7 days of pickups and returns, open conflicts, unread Turo mail, open staff tasks — and hands it to the model as context. The model's only job is phrasing and reasoning over numbers it was given.

That's a deliberate trade against tool-calling. This system manages real money and real vehicles: a model that can run its own queries can also confidently report a number it derived wrongly, and a model that can act can act wrongly. Snapshot-in / prose-out means a wrong answer is a wrong *sentence about correct data*, which an operator can catch. The system prompt forbids inventing values and requires the assistant to say when the snapshot doesn't contain an answer. Each reply shows what it was grounded in ("42 vehicles · 18 trips this week · 2 conflicts · 5 unread emails").

Drafting outbound messages is supported. **Sending is not** — drafts come back as text to review and send yourself; nothing in the assistant path touches the email or SMS layer.

Rate limited to 60 questions per 10 minutes per workspace+IP, since each one costs a model call.

### Turo inbox over Gmail

Turo closed its public API in April 2023 and offers hosts no webhooks — but it still emails every material event: guest messages, bookings created / modified / cancelled, trip start and end, payouts, support notices. Reading that mailbox is the only near-real-time channel Turo leaves open.

`POST /api/gmail-sync` pulls recent Turo mail over IMAP into a new `InboundEmail` table, then uses Kimi to classify each message and extract reservation id, guest, vehicle, dates, amount, a one-line summary, and whether it needs a reply. Emails carrying a reservation id we recognise are linked to that order. Results surface in a panel beside the chat, sorted so anything awaiting a reply floats to the top, and feed the assistant's snapshot so "which Turo messages need a reply?" is answerable.

Credential handling, deliberately different from `TuroSyncConfig.csvAuthHeader`:

- The Gmail password lives in an **environment variable, never the database**. Railway's env store is already a secret store; a mailbox credential in a SQLite column turns a DB leak into a mailbox takeover.
- It must be a Gmail **App Password**, not the account password — Google requires 2-Step Verification to issue one, and it can be revoked independently.
- The IMAP search is **scoped to Turo's sending domains** via `GMAIL_ALLOWED_SENDERS`. The credential could read the whole mailbox, so it reads as little as possible.
- Only condensed plain text is stored — no HTML part, no attachments. This is an event stream, not a mail archive.

Idempotent: dedupes on `(workspaceId, Message-ID)`, so overlapping runs and IMAP replays are harmless. Auth is a session or `GMAIL_SYNC_SECRET`, compared in constant time (the older `/api/turo-sync` uses `===`, which leaks a secret byte-by-byte under timing analysis).

### Notes

- Model names move fast on this platform: the `kimi-k2` series was discontinued 2026-05-25 and `kimi-latest` on 2026-01-28. Defaults are `kimi-k2.6` for chat and `kimi-k2.5` for extraction, both overridable by env so a deprecation doesn't need a deploy.
- New schema: `InboundEmail`, `AssistantThread`, `AssistantMessage`, `AssistantAlert`. The alert table is written by scans in plain code, not by the model — an alert should never fire because of a hallucination, or fail to fire because the model was having an off day. The scan itself lands next.

## v0.25.0 - 2026-08-18

### Configurable owner revenue split

Turo's `Total earnings` bundles four different kinds of income into one number, and who they belong to depends on the arrangement with each vehicle owner. Account Settings now carries a per-workspace policy for three of them:

| Category | Turo columns | Share of a real 2,183-row export |
|---|---|---|
| Cost reimbursements | Gas reimbursement, Gas fee, Tolls & tickets, On-trip / Post-trip EV charging, Cleaning | $24,545 |
| Service income | Delivery, Extras, Airport operations fee, Airport parking credit | $34,208 |
| Penalties and damages | Late fee, Improper return fee, Smoking, Fines (paid to host), Cancellation fee, Additional usage, Excess distance | $5,060 |

Each is set to the vehicle owner or to the fleet operator. **All three default to the owner**, which reproduces v0.24.0 behaviour exactly — nobody's statement changes until they opt in.

How it works:

- `Order.totalPrice` is untouched. It stays equal to Turo's `Total earnings`, because that is what the vehicle earned and vehicle ROI depends on that being true.
- Amounts the operator retains become an explicit `EXPENSE_REIMBURSEMENT` deduction line on the owner's statement, annotated with which categories contributed and how much each was. Withheld money is visible and auditable rather than silently missing from a revenue figure.
- Commission is charged on `netEarning − retained`, not on the full total. Charging commission on money the operator already kept would take the same amount twice.
- Retention is capped at the trip's positive earnings, and negative category totals (a refunded delivery fee, say) stay with the owner and net against their revenue exactly as they do in Turo's own arithmetic.
- Offline orders have no Turo component columns, so the policy has no effect on them — correct, since an offline booking's price is entered directly rather than decomposed.

Verified against the real export at a 20% commission rate. In all three configurations, owner payout + operator take reconciles to Turo's `Total earnings` of $417,605.40 to the cent:

| Policy | Operator | Owner |
|---|---|---|
| All to owner (default) | $83,940 | $333,666 |
| Reimbursements retained | $103,447 | $314,159 |
| Reimbursements + service retained | $129,870 | $287,736 |

**Saving a new policy does not rewrite past statements.** Existing ledger rows keep their amounts until that owner is explicitly resynced, so a month already settled with an owner cannot change underneath you.

### Also fixed

- `roundLedgerAmount` in `lib/owner-ledger.ts` carried the same string-round defect fixed in `roundCurrencyAmount` last release — sub-cent float residues became `NaN` and landed in `OwnerLedgerItem.amount`.

## v0.24.0 - 2026-08-18

Security, money-accuracy, and date-handling fixes from a three-track audit (auth/multi-tenancy, accounting/CSV, ops/reliability). Every finding below was reproduced against the code — the money and parsing fixes are verified against a real 2,183-row Turo earnings export spanning 2016 → 2026.

### Revenue was understated by 16.4%

`getNetEarningFromFinancials` subtracted 17 fee columns from Turo's `Total earnings`. Validated against the real export: **`Total earnings` already equals the sum of all 31 component columns, on every one of 2,183 rows** — Turo has already done the netting. The second subtraction removed **$68,576 from $417,605 (-16.4%)**.

The subtracted columns were not expenses: `Delivery` ($32,405) is delivery revenue the host earned, `Extras` and `Airport operations fee` are host service revenue, and `Late fee` / `Improper return fee` / `Cancellation fee` / `Fines (paid to host)` are labelled as paid *to* the host. The math was also internally inconsistent — it added back `Airport parking credit`, a column that was never in the subtracted set.

Because `lib/orders.ts` computes `Order.totalPrice` with this function at import time, the understated figure was persisted and fed every downstream surface: dashboard revenue, vehicle ROI, the orders list, owner ledger rows, owner statements, and the CSV export. After the fix the pipeline reproduces Turo's own total to the cent.

**Note on owner splits:** whether reimbursements (gas / tolls / EV charging / cleaning — ~$24.5k of the above) reach the vehicle owner or stay with the fleet manager who fronted those costs is a genuine business question, and it is deliberately *not* decided here. `Order.totalPrice` now means "what the vehicle earned", which is what vehicle ROI depends on. If reimbursements should be withheld from an owner's share, that belongs in `lib/owner-ledger.ts` as an explicit, auditable deduction line on the statement.

### Security

- **Signed contract PDFs were downloadable with no authentication at all** (`app/api/contracts/envelopes/[id]/signed-pdf/route.ts`). The route imported no auth helper: any caller holding an envelope id could download a completed contract with renter name and signature images, and the response was `Cache-Control: public` so shared proxies could retain it. Envelope ids are not secrets — they appear in API responses, in the admin UI, and inside `OrderAttachment.url`. Now requires either an admin session scoped to the owning workspace, or a valid `ContractRecipient.token`; completion emails carry the recipient's own token on the download link so signer access still works. Cache header is `private, no-store`, and unauthorized callers get the same 404 as a missing envelope so the endpoint can't be used to probe for valid ids. (Voided envelopes were already excluded — voiding sets `status` to VOIDED, so the existing `COMPLETED` filter stops matching.)
- **Password reset was brute-forceable into full account takeover.** Four defects stacked on the one flow that hands out account access: codes came from `Math.random()` rather than a CSPRNG; the attempt counter was a read-modify-write across an `await`, so N concurrent requests all read `attempts: 0` and `MAX_ATTEMPTS = 5` was advisory rather than enforced; `resetPasswordAction` had no rate limiting whatsoever (`loginAction` was correctly bucketed, this path was simply missed); and requesting a fresh code reset the counter, subject only to a 30-second cooldown. Now: `crypto.randomInt` for codes, a single conditional `updateMany` that makes the cap atomic, and email + IP buckets on both the request and verify steps. The two verify functions were near-identical copies carrying identical defects — they now share one implementation.
- **Workspace containment checks were bypassable by `../` traversal** (three contract-template routes). The prefix test ran on the raw client-supplied string while `resolveUploadPath` normalized afterward, so `contracts/templates/WS_A/sources/../../../../orders/<id>/x.pdf` satisfied the check and then resolved outside the workspace. New `resolveUploadPathWithin` helper normalizes first and asserts containment on the resolved absolute path.
- **Seven upload routes had no size limit.** `next.config.ts`'s `bodySizeLimit` sits under `experimental.serverActions` and applies only to Server Actions — every attachment writer is a Route Handler, which Next does not cap by default. The staff-share route is the sharp edge: no session, token in the URL, writing straight to the Railway volume shared with the SQLite database. Filling that volume has already taken the site down once. All seven now share a `checkUploadLimits` guard (40MB/file, 120MB/request, 20 files) applied before anything reaches disk.

### Dates and numbers

- **`parseNumberValue` flipped the sign of accounting-notation negatives.** `"(25.00)"` parsed as `+25` because the character-class strip discarded the parentheses carrying the sign — a $50 swing per affected row, straight into the owner ledger. Also fixed: trailing-minus (`"1,234.56-"`), and grouped decimals like `"1 234,50"` which used to inflate 100× to `123450` and now fail the row rather than importing a wrong number.
- **`roundCurrencyAmount` returned `NaN` for sub-cent float residues.** It built and re-parsed a string, so any `|value| < 1e-6` produced `"1.13e-13e2"` → `NaN`. That reached `Order.totalPrice`, where the write threw and the row was reported as a generic import failure. This is what a trip netting to exactly zero produces.
- **Two-digit CSV years parsed as year 26 AD.** date-fns's `yyyy` matches 1–4 digits greedily, so `M/d/yyyy` consumed `"3/8/26"` and the `M/d/yy` entries below it were unreachable dead code. Such rows imported "successfully" but then vanished from every date-filtered view and never appeared on a monthly statement. Two-digit formats now come first (verified not to break four-digit years — date-fns rejects trailing content), and a 2000–2100 sanity check rejects anything that still slips through. The current Turo export uses `yyyy-MM-dd hh:mm a`, so this was latent rather than active; AM/PM handling was verified correct.
- **Removed the `new Date(trimmed)` fallback in `parseCsvDate`.** V8's legacy parser does not return Invalid Date for junk — `"4/22/2026 9:00 AM PDT"` yields 2022-06-04, four years off, which passed the caller's isNaN check and imported as a real order while also bypassing timezone conversion. Unrecognized formats now fail the row and surface in `ImportBatch.failures`.
- **`TZ=America/Vancouver` set on the container.** `node:20-slim` defaults to UTC, which put two time bases in one database: CSV imports convert through `CSV_IMPORT_TIMEZONE` while offline orders go through `new Date("...T09:00")`, parsed as server-local. A Turo trip and a walk-in rental both entered as "9am" were stored 7 hours apart — breaking conflict detection in both directions and making the server-rendered orders list disagree with the client-rendered detail modal about the same row. Documented in all three env examples.

### Build

- **Added CI** (`.github/workflows/ci.yml`): `npm ci` → `prisma generate` → `tsc --noEmit` → `next build`, on push and PR. There was previously no ESLint config and no CI of any kind — the only quality gate was `npm run build` on Railway, which is why the last three production outages were all discovered by the site going down rather than by a failing check. This moves that gate from deploy time to push time.

## v0.23.0 - 2026-05-22

- **HostHub-style admin shell.** Reworked the TATO admin chrome toward HostHub's compact neutral operations UI: fixed left navigation, grouped sections, active route highlighting, HostHub-like button/input/card primitives, and a mobile primary tab for staff scheduling.
- **Offline staff scheduling.** Added a new Staff Schedule module for dispatching offline work such as handoffs, washes, inspections, repairs, and document handling. Staff members and tasks can be created, edited, assigned to vehicles/orders, completed, reopened, or cancelled, with activity logging for audit history.
- **Attachment center filtering.** Photos & Videos and Contract Files now support HostHub-style vehicle filters plus search across filenames, renter/order details, plates, vehicle names, contract numbers, and notes while preserving the persistent TATO upload storage pattern.
- **TATO-specific workflows preserved.** The Turo CSV import/export flow, vehicle management, vehicle ROI, and owner revenue-share workflow remain in place instead of importing HostHub's Hostex/API-sync surfaces.

## v0.22.12 - 2026-05-07

- **Share links moved into Owners.** The full share-link management workflow now lives on the Owners & Statements page, including visibility, optional password, expiry, open, revoke, and delete actions. The sidebar/mobile navigation no longer shows Share Links, and the old `/share-links` URL redirects to `/owners`.

## v0.22.11 - 2026-05-07

- **Admin header cleanup.** Removed the global "Operations workspace / Operations console" banner from authenticated admin pages so each page starts directly with its own operational content.

## v0.22.10 - 2026-05-07

- **CSV vehicle matching fix.** Rows with strong vehicle identifiers now match only by VIN, Turo vehicle ID, or extracted plate before creating a missing vehicle. They no longer fall back to broad make/model/year matching, which previously merged different cars like `XA707L` into `PT128T` when both were named "Tesla Model 3 2021".
- **Conflict reconciliation fix.** When a re-import moves an existing Turo order from a previously wrong vehicle to the correct vehicle, both the old and new vehicles have conflict flags recalculated so stale red conflict bars are cleared.

## v0.22.9 - 2026-05-07

- **Centered modal alignment.** Standardized remaining app dialogs so they open in the center of the page: calendar order details now use a centered modal overlay, and mobile Contact / More dialogs no longer slide up from the bottom.

## v0.22.8 - 2026-05-07

- **Calendar header density pass.** Compressed the calendar control area without reducing font sizes: action buttons stay on one horizontal row sooner, search and filters use tighter grid columns, and the range title, date scrubber, current date chip, and day-width control now share a compact horizontal layout.

## v0.22.7 - 2026-05-07

- **Vehicle attachments.** Vehicle edit panels now support uploading and viewing vehicle-level photos/videos plus general files. Vehicle attachments use the same persistent upload storage and authenticated file-serving pattern as order attachments.
- **Attachment centers include vehicle files.** The Photos & Videos and Contract Files pages now include both order attachments and vehicle-level attachments, with vehicle files labelled as vehicle records when they are not tied to a renter order.
- **Local upload path hardening.** Local `npm start` now stores uploads under the project `data/uploads` directory instead of incorrectly choosing `/app/data/uploads` just because `NODE_ENV=production`.

## v0.22.6 - 2026-05-07

- **CSV import result popups.** CSV imports now show a modal popup after every completed import attempt: success responses show an "Import complete" confirmation, while API failures and network/unexpected errors show an "Import failed" popup. The inline result text remains below the import button for reference.

## v0.22.5 - 2026-05-07

- **CSV import hotfix for large Turo exports.** Fixed SQLite/Prisma parameter-limit failures when importing 1000+ row earnings CSV files. Stale Turo order cleanup now loads candidate orders by vehicle in safe chunks and performs the exclusion in application code, instead of sending a large `notIn` filter that SQLite cannot split.
- **Verified with real Turo CSV.** `trip_earnings_export_20260507.csv` imported locally with 1028/1028 successful rows, 0 failures, 198 cancelled rows archived, and no parameter-limit error.

## v0.22.4 - 2026-05-07

- **Calendar detail cleanup.** Removed the persistent order-detail panel below the vehicle timeline so the calendar remains the primary view after selecting a booking.
- **Attachments preserved in the click detail.** Moved order photo/video and contract upload access into the calendar event popover, with a wider scrollable popover so attachment controls remain reachable without the removed bottom panel.
- **Local/GitHub alignment.** Brought the local checkout back onto the deployed `main` lineage instead of the older standalone snapshot branch, so local development matches the code deployed to `tatocar.co`.

## v0.22.3 - 2026-05-07

- **Hotfix — production crash loop on every deploy: ENOSPC on `/app/data`.** Railway's deploy logs were filling with `cp: error copying '/app/data/tato-prod.db' to '/app/data/backups/...': No space left on device`, and because `scripts/docker-entrypoint.sh` runs under `set -eu`, the failed `cp` exited the entrypoint before `next start` ever ran. Railway restarted the container, the next `cp` failed the same way, and so on — a tight crash loop that took the live site offline (`tatocar.co` returned "Application failed to respond"). The volume filled up because the entrypoint had been cutting a fresh `tato-prod-predeploy-<timestamp>.db` on every deploy and **never pruning the old ones**, on top of the new attachment uploads (v0.22.0) sharing the same volume. Two layered fixes:
  - Prune backups to keep the 10 most recent per deploy. `ls -t /app/data/backups/*.db 2>/dev/null | tail -n +11 | xargs -r rm -f --` runs before the new snapshot, so today's backup is preserved if the snapshot itself succeeds. Wrapped in `|| true` so the prune is never the thing that kills the entrypoint.
  - Tolerate ENOSPC on the snapshot itself. The `cp` is now wrapped in `if ! cp ...; then echo "[entrypoint] Pre-deploy DB snapshot failed (volume full?). Skipping snapshot and continuing."; fi`. The actual DB on disk is untouched either way, so we'd rather start the app without a fresh snapshot than refuse to boot. The skip is logged in Railway's deploy logs so it's still visible if the volume is genuinely too full.
  - Once this build deploys, the prune step on its first boot will free space (every existing pre-deploy backup beyond the 10th most recent is removed), so the next deploy's `cp` will have headroom and the snapshot will work normally again.

## v0.22.2 - 2026-05-07

- **Hotfix — Railway build for v0.22.1 failed on type-check.** Demoting `rangeMode` from `useState` to `const rangeMode: "week" | "month" | "sixWeeks" = "sixWeeks"` looked like it would widen the type back to the union, but TypeScript's strict-equality control-flow narrowing tracks the assigned literal value through const declarations and folds it back to `"sixWeeks"` at every usage site. That made every `rangeMode === "week"` / `=== "month"` branch — the prev/next stride, range start/end derivation, day-column width floor — fail compilation with `TS2367 "comparison appears unintentional because the types have no overlap"`. `next dev` doesn't run a full type-check, so the regression only surfaced once Railway hit `next build`. Fix: keep `rangeMode` in `useState` (without destructuring the setter, since nothing reassigns it). The generic argument anchors the declared type as the full union, so the dead-code branches still type-check.

## v0.22.1 - 2026-05-05

- **Calendar toolbar — removed the Week / Month / 6-week segmented pill.** It overlapped 1-for-1 with the day-width slider that landed in v0.22.0: both controls trade off "show more dates at once" against "show fewer dates at higher detail", and operators reported that having two of them was redundant and confusing. The slider stays as the sole zoom control. The underlying `rangeMode` state is pinned to `"sixWeeks"` so the timeline always covers ~42 days of context — the slider then lets the user fit anywhere from a couple of weeks (wider columns) to all 42 days (narrower columns) inside the viewport. Toolbar keeps the prev/next/today actions, the search box, the filter selects, and the create + export buttons. `rangeMode` keeps its full `"week" | "month" | "sixWeeks"` union type so the existing prev/next stride / range-derivation / column-width-floor branches still type-check; they just always pick the `sixWeeks` path at runtime.

## v0.22.0 - 2026-05-05

- **HostHub-style calendar upgrade.** The TATO calendar now has a HostHub-inspired global timeline search across renter, phone, plate, owner, notes, source, and status, with search matches highlighted in the timeline. A day-width control lets operators widen or tighten date columns, and month / six-week views now behave more like a horizontal operations board instead of being forced into a cramped viewport.
- **Owners and owner statements merged.** The separate owner-statement workflow now lives directly on the Owners page. Each owner can still be edited, assigned vehicles, and given a share link there, and the same page now includes the editable ledger, monthly statement view, and 12-month net chart. `/owner-statements` redirects to `/owners` for old bookmarks.
- **Order attachments foundation.** Added order-level photos/videos and contract-file uploads using the Railway persistent data volume (`/app/data/uploads`) instead of Vercel Blob. Attachments are soft-archived when hidden, and uploaded files are served through authenticated API routes so version deploys do not remove user media.
- **Attachment center pages.** Added Photos & Videos and Contract Files admin pages so uploaded order media can be reviewed outside the individual calendar order detail.

## v0.21.4 - 2026-05-05

- **Owners page production fix.** Fixed the searchable owner vehicle binding component so it no longer passes translation functions from the server into a client component. This resolves the `/owners` runtime error seen on Railway after `v0.21.3`.

## v0.21.3 - 2026-05-04

- **Owner vehicle binding search.** Owner edit cards now include an in-place vehicle search box inside the binding section. Searching by plate, model, VIN, Turo code, listing name, or owner filters the checkbox list without unbinding hidden selected vehicles.
- **Vehicles page search.** The Vehicles page now has a compact search bar for plate, model, VIN, owner, listing, and notes, with result counts and a clear action.
- **Calendar searchable filters.** Calendar vehicle, owner, and source filters are now searchable dropdowns. Typing inside a filter immediately narrows the timeline, and matching vehicle/owner text is highlighted in the calendar and dropdown results.

## v0.21.2 - 2026-05-04

- **Data-preservation hardening.** Manual offline order deletion now archives the order instead of physically deleting it, so user-created booking data remains in the database even when hidden from operational pages.
- **CSV tenant-safety guard.** Turo CSV order dedupe is now scoped to the current workspace, and CSV vehicle matching prioritizes VIN, then Turo vehicle ID, then plate. The importer no longer adopts vehicles or historical orders from another workspace when a global plate collision appears.
- **CSV field preservation.** CSV refreshes no longer clear existing vehicle/order fields when the incoming CSV row leaves those values blank; raw CSV rows and financial metadata remain stored in `sourceMetadata`.
- **Destructive local scripts require explicit opt-in.** `prisma:seed` and `db:reset` now refuse to run unless the operator sets an explicit local-only environment flag.
- **Denser admin UI.** Vehicle cards, owner cards, orders, imports, billing, direct booking, ROI, statements, payouts, badges, and the admin shell use tighter spacing and smaller chrome so more operational data fits on screen.

## v0.21.1 - 2026-05-04

- **Owners page workflow shortcut.** Each owner card's edit panel now includes vehicle assignment and owner share-link creation, so a newly created owner can be fully configured without jumping to the Vehicles or Share Links pages.
- **Vehicle reassignment from owner cards.** The owner edit panel lists every vehicle in the workspace; selecting a vehicle moves it to that owner, unselecting removes it, and the owner ledger auto rows are resynced for the affected vehicles.
- **Direct share-link actions.** Active share links are shown inside the owner card, with quick open buttons plus a one-click standard share-link creation button.

## v0.21.0 - 2026-05-04

- **Owner revenue share module, adapted from HostHub.** Added a new `/owner-statements` admin surface for vehicle-owner revenue sharing. The page combines a bank-statement-style ledger, a 12-month net chart, and a monthly statement view.
- **Editable owner ledger.** Added `OwnerLedgerItem` records for owner net earnings, TATO commission, reimbursements, manual adjustments, and settlement payments. Every row can be edited or deleted; editing an auto-generated order row turns it into a manual row so future syncs do not overwrite the manager's correction.
- **Order-driven auto sync.** Turo imports, offline order edits, order status changes, vehicle owner assignment changes, and manual resync all refresh owner ledger rows without deleting source orders or CSV metadata. Cancelled or archived orders remove only their auto ledger footprint.
- **Vehicle share settings.** Vehicle create/edit now includes a TATO commission percentage field, following the HostHub property-level commission setting pattern but adapted to Turo vehicles and `Net Earning`.

## v0.20.2 - 2026-05-03

- **Dashboard: density pass.** Operator feedback was that the dashboard scrolled — they wanted everything (daily snapshot + monthly KPIs + Today/Tomorrow event panels + Activity log) above the fold on a single page. Tightened every layer of the layout one tier without removing any information:
  - **`MetricCard` component** (`components/metric-card.tsx`): padding `p-4 sm:p-5 → p-3 sm:p-4`. Value font `text-[2rem] sm:text-[2.7rem] → text-[1.5rem] sm:text-[2rem]` (still glanceable, just stops being editorial). Internal margins `mt-3/mt-4 → mt-1.5/mt-2` and `mt-2/mt-3 → mt-1.5/mt-2`. Hint font `text-[12px] sm:text-[13px] → text-[11px] sm:text-[12px]`. Net: ~24px shorter per card on mobile, ~32px shorter on desktop, 9 cards × that = the daily + monthly strips lose ~280px of vertical space combined.
  - **Snap-scroll card width** dropped from `w-[58%] → w-[52%]` so a sliver of the second card peeks in at rest — stronger swipe affordance plus a bit more horizontal info per glance.
  - **Day panels (Today / Tomorrow / Activity)**: outer padding `p-4 sm:p-5 → p-3 sm:p-4`. Title `text-[1.05rem] sm:text-2xl → text-[0.95rem] sm:text-[1.15rem]`. Inner row spacing `mt-3 space-y-2 sm:mt-4 sm:space-y-2.5 → mt-2 space-y-1.5 sm:mt-2.5`. Empty state `px-4 py-6 → px-3 py-3.5`. Header link chip `px-3 py-1.5 text-xs → px-2.5 py-1 text-[11px]`.
  - **Event row inside day panels**: padding `px-4 py-3 sm:px-5 sm:py-4 → px-3 py-2 sm:px-3.5 sm:py-2.5`. Vehicle line `mt-1.5 → mt-0.5` and font normalized to `text-[13px] sm:text-[13.5px]`. Location line `mt-1 → mt-0.5`, font `text-[12px] sm:text-sm → text-[11px] sm:text-[12px]`. Pickup/return badge padding `px-2 → px-1.5`. Status-badge gap `gap-1.5 → gap-1`.
  - **Activity log entry**: padding `px-4 py-3 sm:py-4 → px-3 py-1.5 sm:py-2`. Title font `font-medium → text-[12.5px] font-medium sm:text-[13px]`. Meta line same shrink as event location. Six-row activity log fits in roughly half the height it did before.
  - **Section gaps**: outer page `space-y-4 sm:space-y-5 lg:space-y-4 → space-y-3 sm:space-y-3.5 lg:space-y-3`. Bottom-section grid `gap-4 sm:gap-5 lg:gap-4 → gap-3 sm:gap-3.5 lg:gap-3`. Inner left-column space-y matched. Monthly section heading `space-y-2.5 → space-y-1.5`. Snap-strip horizontal grid gap `sm:gap-4 → sm:gap-3`.
- Net effect on a 1080p / 1440p laptop: the dashboard now fits without a scrollbar in the typical content area (post sidebar + page header). Mobile still scrolls but the chrome eats far less of the screen, so visible info per tap-scroll is meaningfully higher.

## v0.20.1 - 2026-05-03

- **Dashboard: replaced "Upcoming orders" panel with separate "Today" and "Tomorrow" panels.** Operator feedback was that "next 5 trips" lumped pickups and returns together with no visible time horizon — you couldn't tell at a glance whether someone was about to drive away with your car in 20 minutes or in two days. The new layout gives the two highest-frequency operational windows their own cards, each surfacing the two key fields the operator actually needs: **time** (just hour:minute, since the panel header already says "today"/"tomorrow") and **pickup/return location**.
  - Each card lists distinct events, not orders. An order with pickup AND return on the same day produces two rows (one Pickup, one Return) — they're independent operational actions and conflating them hides the second one.
  - Pickup events get an accent-purple chip, returns get a slate-900 chip, so the two kinds are colour-distinguishable in peripheral vision while the chip's text label keeps it accessible.
  - Empty states ("No pickups or returns scheduled for tomorrow") render when nothing's in the window — better than a card with just a header.
  - Layout: Today and Tomorrow stack in the wider left column (`xl:grid-cols-[1.2fr_0.8fr]`), Activity panel keeps its slot on the right. Mobile stacks all three vertically as before.
  - Query change: replaced the single `pickupDatetime: { gte: now }` upcoming query (which limited to 5 future pickups) with two day-window queries that match `pickupDatetime` OR `returnDatetime` falling inside the window. SQLite + Prisma handles the OR cleanly.
  - i18n: removed unused `upcomingKicker` / `upcomingTitle` / `upcomingEmpty` keys from `lib/i18n/messages/dashboard.ts`; added `todayKicker` / `todayTitle` / `todayEmpty`, `tomorrowKicker` / `tomorrowTitle` / `tomorrowEmpty`, and an `event.*` block (badges + location prefixes) so both the EN and 中文 (and auto-converted 繁中) variants stay parallel.

## v0.20.0 - 2026-04-30

Four-feature batch landing together: orders pagination/filters/search, an `/activity` audit-log browser page, monthly KPI cards on the dashboard, and a refactor of the 1854-line `lib/i18n.ts` into per-page modules.

- **Orders page now paginates, filters, and searches server-side.** Previously `/orders` loaded every order in the workspace and ran a JS `.filter()` on the rendered list — fine for the first dozen orders, painfully slow once a real workspace accumulates hundreds. Restructured the data flow:
  - URL params: existing `q` (search text) plus new `page`, `status`, `source`, `vehicleId`, `from`, `to`. Single GET form so the URL stays shareable and browser back works correctly.
  - Server: builds a Prisma `where` clause from `status` / `source` / `vehicleId` / date-range filters before hitting the DB. Free-text `q` runs in JS afterward (we still want diacritic stripping + multi-field matching that SQLite + Prisma can't easily do server-side without raw SQL).
  - Pagination: 20 cards per page. Pagination nav at the bottom of the list shows `Showing X–Y of N` and disables Prev/Next at the boundaries. Pagination links preserve every active filter via `URLSearchParams`.
  - Filter UI: collapsible `<details>` block under the search bar, opens automatically when ≥1 filter is already active. Five fields in a 5-col grid on `xl:` (status / source / vehicle / from-date / to-date), stacking down to 2- and 1-col on smaller breakpoints. Active-filter count surfaces as a chip on the disclosure summary.
  - Reset button surfaces only when there's something to reset, links to bare `/orders`.

- **New `/activity` audit-log page.** Schema (`ActivityLog`) was already there from the foundation work; this release adds the browser UI on top of it.
  - Filters: actor (substring search), action (canonical dropdown of all 27 known action keys), entity type (dropdown of 7 known types — User / Owner / Vehicle / Order / ImportBatch / ShareLink / Feedback), date range. All combinable; reset link clears the lot.
  - Pagination: 30 rows per page (denser than the orders cards, since each row is one line). Server-side count + skip/take so we never load more rows than rendered.
  - Each row shows the readable action label (via `getActivityActionLabel`), the actor, the entity type + ID (mono font for the ID, `break-all` so 30-char cuids don't blow out the row), and the timestamp. Metadata blob is hidden behind a `<details>` toggle and pretty-printed JSON when expanded — keeps the row compact for the common case while staying drillable for incident reviews.
  - Wired into the sidebar (Operations group, after CSV Imports) and the BottomTabBar's More sheet via the existing `navGroups` flat-map.
  - Dashboard's Activity panel header gets a new "Open activity log" link that jumps straight to the new page.
  - Audited and corrected `activityLabelsBase` in `lib/i18n.ts`: removed four dead labels (`order_created`/`order_updated`/`order_deleted`/`import_created` were never written by the code) and added 13 missing labels (`offline_order_*`, `import_csv`, `user_registered`, `feedback_submitted`, `vehicle_auto_created_from_csv`, all six `direct_booking_*` actions). The activity log page would have rendered the missing ones as `direct booking refund failed` (underscore-stripped fallback) — now they read properly.

- **Dashboard now ships a monthly KPI strip below the daily snapshot.** Same snap-scroll-on-mobile / 4-col-grid-on-desktop pattern as the existing daily cards, fed by a single Prisma query that pulls both the current and previous month's orders and buckets in JS. Four cards: Net earnings (MTD, with delta-vs-last-month + last-month absolute in the hint line), Trips (count of orders started this month), Active vehicles (distinct vehicle IDs), Avg per trip. Delta surfaces as `▲ 12.4% vs last month` / `▼ 4.1% vs last month` / `No change vs last month` / `No data for last month` so a brand-new workspace doesn't render `+Infinity %`. Bilingual copy across EN / 中文 / auto-converted 繁中.

- **Refactored `lib/i18n.ts` from 1854 lines into per-page modules.** The old single file was the project's biggest source file and was making targeted edits painful (every "find dashboard strings" workflow scrolled the same wall of translations). New layout:
  - `lib/i18n.ts` (318 lines) keeps the type system, locale parsing, status/activity label helpers, dropdown option builders (`getOrderStatusOptions` / `getVehicleStatusOptions` / `getShareVisibilityOptions` / `getCsvFieldOptions`), and the new module composer.
  - `lib/i18n/messages/{shell,contact,auth,dashboard,fleet,direct-booking,orders,imports,billing,calendar,share}.ts` — 11 modules, each `78–235` lines, exporting `{ en: {...}, zh: {...} } as const` with top-level keys matching the destination shape.
  - `lib/i18n.ts` composes via spread idiom (`{ ...shellMessages.en, ...contactMessages.en, ... }`) inside the `as const` outer wrapper so literal types and function-valued strings are preserved end-to-end. The `Messages` type still derives from `(typeof messages)["zh"]` so all 44 callers across the codebase keep working unchanged — zero breaking surface area.
  - Total LOC grew slightly (1854 → 2044) due to per-file JSDoc + module wrappers, but the biggest single file dropped from 1854 → 318 lines (84% reduction). Adding a new language string for, say, the orders page now means opening a 136-line file instead of scrolling past 1700 unrelated lines.

## v0.19.5 - 2026-04-30

- **Real fix for mobile horizontal overflow.** v0.19.4 added `body { overflow-x: clip }` as a safety net but didn't address the root cause — the page-header card was still rendering wider than the viewport, just with the overflowing right edge clipped invisibly. Root cause: `<main>` is a flex child of `<div className="flex min-h-screen w-full">`, and flex items default to `min-width: auto` (= the child's `min-content`). Anything in the page tree with a wide unbreakable token grew `<main>` past 100%, and every block descendant inherited the inflated width — which is why the description card, the metric cards, and the schedule list cards all extended past the viewport edge by the same amount. Added `min-w-0` to `<main>` so its flex-child min-width is 0 and the parent flex constrains it back to viewport width. Inner sections that need horizontal scroll (the dashboard metric strip with `-mx-3 + overflow-x-auto`) keep working because they own their scroll container.
- **Removed the floating version chip from `app/layout.tsx`.** It was pinned at `bottom-3 left-3` which on mobile sat directly under the ContactButton (also bottom-left), and the two overlapped — the version label peeked out from behind the contact pill, looking broken. The version is already shown prominently in the desktop sidebar's footer and in the More-sheet footer on mobile, so removing the floating duplicate loses no information. `APP_VERSION_LABEL` is still imported wherever it's actually used (sidebar, More sheet, feedback context) — only the duplicate floating chip went away.

## v0.19.4 - 2026-04-30

- **Mobile: page-level horizontal overflow fixed.** The "Turo 管理后台 MVP · SQLite + Prisma + 手动 CSV 同步" tech-info pill in the page-header card was the culprit. It sat on a `flex flex-col` container with `self-start`, which means the child grows to natural content width *uncapped* — and on a 375px viewport that long string pushed the pill (and therefore the page) ~120px wider than the viewport. Browsers then enabled horizontal scroll on the body, which is what users saw as "页面装不下". Three layered fixes:
  - The pill is now hidden on phones (`hidden sm:inline-flex`). The information is technical metadata for the operator, not for the user managing their fleet, and the desktop sidebar / More-sheet footer already surface it. Saves ~32px of vertical space on mobile too.
  - When the pill *is* visible, it picks up `max-w-full break-words` so a future longer string can't reintroduce the same overflow.
  - `body { overflow-x: clip }` added in `globals.css` as a safety net. Inner sections that need horizontal scroll (the dashboard metric strip with `-mx-3` + `overflow-x-auto`) keep working — `clip` only contains overflow at the body level, not at descendants. `clip` instead of `hidden` so sticky positioning still works in `<header>` / `<MobileNav>`.
- **Mobile titles shrunk one tier.** Per feedback that the big bold serif titles dominated the phone screen, every page-level title dropped from `text-xl` / `text-[1.35rem]` / `text-[1.6rem]` to a unified `text-[1.05rem]` (~16.8 px) on phones. Desktop (`sm:` and `lg:`) untouched. Specifically:
  - `MobileNav` brand "TATO" `text-xl → text-[15px]` and kicker tracking from `0.32em → 0.28em` so it stops fighting the page header below.
  - `AppShell` page-header `<h2>`: `text-[1.35rem] → text-[1.05rem]` mobile, `sm:text-[1.5rem]` retained.
  - `MobileScheduleList` title (the giant "需要你关注的行程" on `/calendar`): `text-[1.6rem] → text-[1.1rem]`.
  - Dashboard "Upcoming" / "Activity" panel titles: `text-xl → text-[1.05rem]` mobile, `sm:text-2xl` retained.
  - Orders / Vehicles / Owners card titles + the orders create-form / search-section heads: standardized at `text-[1.05rem]` mobile.
- **Kicker letter-spacing tightened on mobile** (`tracking-[0.32em] → tracking-[0.24em]`, `tracking-[0.28em] → tracking-[0.22em]`) so the small all-caps section labels stop wrapping on a 375 px screen.

## v0.19.3 - 2026-04-30

- **Calendar control bar visual refresh.** The previous design wrapped action buttons inside a heavy near-black glass pill (`bg-rgba(17,19,24,0.92)`) with semi-transparent white buttons on top — the dark-on-darker-gray result had low contrast and felt detached from the rest of the admin shell, which uses white/cream surfaces with hairline borders and an accent-purple primary action. Three concrete bugs in addition to the visual mismatch:
  - Primary "Create manual order" button used `text-[var(--ink)]` (near-black) on `bg-[var(--accent)]` (#593cfb purple) — dark-on-dark, basically illegible. Now uses `text-white` for proper contrast.
  - Same primary button hover was `hover:bg-[#ff7b67]` — an orange/coral fill that has no relationship to the brand. Replaced with a saturated purple (`#4830d4`).
  - Range-mode segment ("Week / Month / 6 weeks") active state used `text-[var(--ink)]` on `bg-[var(--accent)]` — same dark-on-dark issue. Switched to iOS-style segmented control: white surface track, `bg-[var(--ink)] text-white` selected thumb. Inactive options use `text-[var(--ink-soft)]` with a hover bump.
- **Action row restructured as a flat layout.** Drop the outer dark pill entirely. Prev/next arrow pair gets its own tiny `border + bg-white + p-0.5` container so the relationship still reads as a unit. Today / Create / Download buttons are now standalone chips. Filter selects switched from translucent backgrounds to solid white with the same `var(--line)` border so the bar reads as a single coherent control row instead of three competing islands.
- **Button height `h-11 → h-9` on this surface** (matches the v0.19.1 desktop density target). 36px is still comfortably clickable on a touch device, and on desktop the bar finally feels proportional to the page header above it.
- **`components/vehicle-orders-export-button.tsx` ported to the new chip language** so the trigger button + the export-dialog cancel/confirm buttons match. Three duplicated 100+-character class strings were collapsed into three local constants — would normally extract to a shared `Button` component, but with only this and `calendar-view` using the language so far it's not worth the indirection yet (next time we add a third call site, refactor).

## v0.19.2 - 2026-04-30

- **Hotfix — production server-side exception on every admin page (digest 3150907871).** The v0.19.0 ContactButton was rendered by AppShell (a server component) with `labels={messages.contact}` as a prop. The `messages.contact` block contains four function-valued strings (`filesSelected(count, sizeMb)`, `errorTooManyFiles(max)`, `errorFileTooLarge(filename, mb)`, `errorTotalTooLarge(mb)`) — and Next.js 15 RSC will not serialize functions across the server-to-client boundary, so every render of the admin shell crashed with "a server-side exception has occurred". The crash made the dashboard, calendar, orders, and every other authenticated page un-loadable; users could reach `/login` (it doesn't render AppShell) but landing on `/dashboard` after sign-in immediately failed. `next dev` does not exercise the same RSC streaming path used in production, which is why this slipped through local development and only surfaced after the Railway deploy.
  - Refactored `ContactButton` to take `locale: Locale` (a plain string) instead of the labels object, and to call `getMessages(locale).contact` internally. Same pattern `register-form.tsx` already uses. Functions stay client-side, only a plain string crosses the boundary. AppShell updated accordingly.
  - Added a paragraph to the `ContactButton` JSDoc spelling out the RSC contract so the next person doesn't reintroduce this.

## v0.19.1 - 2026-04-30

- **Desktop density pass.** Top-of-funnel feedback was that the desktop layout left too much air on the page — large titles, generous padding, and decorative kicker badges. Reduced empty space across every admin surface without removing any actual information. Mobile is unchanged (we just did a deliberate looser-on-mobile pass two releases ago); these are pure desktop-breakpoint adjustments.
  - **Sidebar nav font bumped from 13px to 15px**, padding tightened by ~1px each side. Group label tracking nudged from 0.32em to 0.3em so the wider labels still fit. Brand title shrunk from 2.15rem to 1.85rem so it stops dominating the column visually now that nav rows are larger. Aside padding `px-5 py-6 → px-4 py-5`. Net effect: navigation reads as the primary block, not the brand block, and every label is comfortably tap- and click-targetable.
  - **Page-header card** (the "Operations workspace · TATO admin MVP …" badge that wraps every admin page): title down from 2.35rem to 1.6rem on desktop, padding `py-5 → py-3.5`, gap between rows `gap-3 → gap-2`, header bottom margin `mb-5 → mb-3.5`, and the description sized to `12.5px / leading-snug` so it stays readable but stops pretending to be a hero subtitle. ~50% less vertical space, no information removed.
  - **Calendar top control bar** restructured. The `p-4` outer padding plus a 2.2rem center range title plus a separate filters row plus a separate scrubber block was eating ~250px before the timeline could even start rendering. Reframed:
    - Outer padding `p-4 → p-3`, inter-row gap `gap-4 → gap-2.5`.
    - The huge centered range title (`Apr 1 – Apr 30, 2026`) dropped from a standalone block into the scrubber row at 1.05rem next to a small `summary` line — the range buttons + the scrubber thumb already convey that information.
    - Decorative `legend` and `scrollHint` badges removed (the timeline itself signals what blue/green/red mean; horizontal scrolling is obvious as soon as you touch the trackpad).
    - Range-mode pill (`Week / Month / 6 weeks`) moved into the same row as actions + filters so the bar is one row on `xl:` instead of three.
    - Scrubber input slimmed: `mt-3 → mt-2`, track `h-2 → h-1.5`, thumb `h-6 w-6 → h-5 w-5`, scrubber container `px-4 py-3 → px-3 py-2`. Still plenty of grab area, just stops looking like its own UI.
  - **Page list pages** (Dashboard / Orders / Vehicles / Owners) tightened: `space-y-6 → space-y-4 lg:space-y-3.5`, list card padding `sm:p-6 → sm:p-5` or `sm:p-4 lg:p-5`, title fonts dropped one tier on desktop (e.g. vehicle / owner card titles `text-3xl → text-2xl lg:text-[1.4rem]`). Same content, denser presentation.

## v0.19.0 - 2026-04-30

- **Floating in-app feedback button.** Added a "Contact" button at the bottom-left of every admin page (above the BottomTabBar on mobile, above the version chip on desktop). Tapping it opens a feedback modal — bottom sheet on phones, centered card on desktop — where the user can write a message and attach up to 5 files (images / video / PDF, ≤10 MB each, ≤25 MB total). On submit the message arrives in the operator's inbox via Resend with the original files as email attachments and the user's account email as `Reply-To`, so the operator can reply once and start a real conversation. The modal also captures lightweight triage context (page URL, locale, app version, user agent, workspace ID) and renders it as a footer table in the email body so "what page were you on?" is answered in the same message.
  - New `FEEDBACK_RECIPIENT_EMAIL` env var. Leave empty to hide the feature gracefully — the API returns `503 FEEDBACK_NOT_CONFIGURED` and the UI surfaces a localized "feedback isn't set up yet" message instead of failing silently. Documented in `.env.example`, `.env.production.example`, `.env.railway.example`.
  - Reuses the existing Resend HTTPS path (`SMTP_PASSWORD` / `RESEND_API_KEY` + `SMTP_FROM` / `RESEND_FROM`); no new mail provider needed. The `sendMail` core in `lib/email.ts` was extended to support `attachments` + `replyTo` + per-call `timeoutMs` (feedback uses 60s so a 25 MB upload doesn't time out at 15s like the verification code flow does).
  - Activity log: every successful submission writes a `feedback_submitted` row with attachment count, total bytes, and message length so submissions are auditable without leaking the message body itself.
  - Per-file (10 MB) and total (25 MB) caps enforced on both client and server. File-type whitelist (image/, video/, application/pdf, text/plain) prevents the endpoint from being used as a generic file relay.
  - Bilingual `contact.*` i18n strings (EN + 中文 + auto-繁中).
  - `app/(admin)/layout.tsx` switched from `requireAdminAuth` (cookie-only) to `requireCurrentAdminUser` (cookie + DB lookup) so the floating button can pre-fill the From row with the user's name + email. The dashboard already does the same lookup, so this is no extra work in the common case.

## v0.18.3 - 2026-04-30

- **Phase 2B — Calendar mobile list view.** The 1400-line `CalendarView` is a horizontal-scrolling 2D timeline that earns its keep on a 1280px laptop and breaks down on a 375px phone (you have to swipe both axes to see anything useful). Built a new server-rendered `components/mobile-schedule-list.tsx` that buckets the same orders into **Today / Tomorrow / This week / Later** sections — modeled on iOS Calendar's Day view. Each row is a tappable list cell with vehicle, renter, time range, and status badges. "Today" intentionally includes ongoing trips that started yesterday but haven't returned yet, so a host opening the app at noon sees the renter currently driving their car at the top of the list (which is the whole point of a schedule view). The page now renders the list on mobile (`lg:hidden`) and the timeline on desktop (`hidden lg:block`); both pull from the same orders source, so the two views never disagree. New bilingual `calendar.mobile.*` i18n strings.
- **Phase 2B — Vehicles page mobile pass.** The "Create vehicle" form (12 inputs, was occupying ~60% of mobile first screen) wrapped in `<details>` with the `+ → ×` summary pattern. Each vehicle card got mobile-compact padding (`p-4 → sm:p-6`), title scales `text-xl → sm:text-3xl`, supporting copy drops to `12px / leading-snug`, status pills use `gap-1.5 → sm:gap-2` and tighter padding so they fit beside the title without breaking. Edit `<details>` block also tightened.
- **Phase 2B — Owners page mobile pass.** Same treatment as Vehicles: create form collapsed by default, owner cards mobile-tight (title `text-xl`, copy `12px`, status pill `text-[11px]` with `self-start` so it doesn't fight the title row for vertical alignment).

Phase 2C (next round) will tackle: bottom-sheet–style create/edit forms (replace `<details>` with a slide-up modal for a more iOS feel), pull-to-refresh on data-heavy pages, and long-press / swipe actions on list cells.

## v0.18.2 - 2026-04-30

- **Hotfix — Railway build was failing on type check.** `components/app-shell.tsx` declared `navGroups` inline with no type annotation; because `lib/i18n.ts` uses `as const`, every `messages.shell.nav.*` value is typed as a string literal (`"仪表盘"`, `"Dashboard"`, etc.). TypeScript inferred each group's `items` array as a heterogeneous tuple of literal-typed objects, so `navGroups.flatMap((g) => g.items)` failed to unify the four groups (the four sets of literal labels are mutually incompatible). `next dev` doesn't run a full type-check, which is why the regression slipped through locally — `next build` (Railway's build step) caught it. Annotated `navGroups` with explicit `NavItem` / `NavGroup` types so the labels widen to `string` and flatMap composes cleanly. No runtime change.

## v0.18.1 - 2026-04-30

- **Mobile depth pass — Dashboard.** The five KPI cards used to stack vertically on phones (`md:grid-cols-2` collapsed to one column under 768px), pushing the actual content half a screen down. They now ride in a horizontal snap-scroll strip that bleeds to the screen edge — same pattern Apple Wallet / App Store widget rows use. Each card slot is 58% of viewport so the next one peeks in to signal "swipe me", and `MetricCard` itself picks up tighter mobile padding (`p-4` vs `sm:p-5`) and a smaller value font (`2rem` vs `sm:2.7rem`) so it reads cleanly at half-screen width. Desktop / tablet (`sm:` and up) revert to the original static grid — nothing changes there.
- **Mobile depth pass — Dashboard rows.** Upcoming-orders rows are now tappable `<Link>`s (whole row is a hit target, like an iOS list cell), with tighter `px-4 py-3` mobile padding and truncated titles for narrow screens. Empty states added for both Upcoming and Activity (`upcomingEmpty` / `activityEmpty` strings, EN + 中文 + auto-繁中) so a brand-new workspace doesn't show two empty white cards.
- **Mobile depth pass — Orders create form.** The 12-input "Create offline order" panel was eating ~70% of the orders page on a phone, even though most visits are for browsing existing orders. It's now wrapped in a native `<details>`, collapsed by default, with a styled summary that animates a `+` to `×` on open. No client-side JS needed — `<details>` gives free disclosure, keyboard support, and a11y semantics.
- **Mobile depth pass — Orders cards.** Every order card was rendering its title at `2rem` and using `px-5 py-5` padding, leaving narrow margins on a 375px viewport. Title now scales `1.4rem → 2rem` from mobile to desktop, container padding `p-4 → p-5`, status pill row uses `gap-1.5 → gap-2`, and the data grid drops from `text-sm` to `text-[13px]` on mobile so `Phone / Pickup / Return / Payment / Contract / Created by` fit two-up without truncating.

## v0.18.0 - 2026-04-30

- **App-like mobile shell — phase 1.** Reframed the mobile experience from "responsive sidebar" to "iOS-style app". This is the foundation for the upcoming native client and for adding the site as a home-screen PWA today.
  - New PWA manifest (`app/manifest.ts`, served at `/manifest.webmanifest`). `display: standalone` strips Safari chrome when launched from the home screen so the site feels native; `theme_color: #111318` colors the iOS status bar; `start_url: /dashboard` lands authenticated users on something useful.
  - Dynamic app icons via Next 15 file conventions: `app/icon.tsx` (192/512 PWA icons) and `app/apple-icon.tsx` (180×180 iOS icon). Rendered as `ImageResponse`, so no static asset is needed and the brand stays in sync with the rest of the app.
  - `viewport-fit=cover`, `initialScale=1`, `maximumScale=1`, `userScalable=false`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style: black-translucent` configured via the new Next 15 `viewport` export and `metadata.appleWebApp`. Lets the page draw under the iOS notch / Dynamic Island and behave as a real app once added to the home screen.
  - New `components/bottom-tab-bar.tsx` — iOS-HIG style 5-cell bottom navigation: **Home / Calendar / Orders / Fleet / More**. The first four are the highest-frequency surfaces; the More button opens a bottom-sheet with the remaining seven destinations plus the language switcher, sign-out, and version chip — so the mobile shell exposes everything the desktop sidebar does without a second drawer. Active state is path-based and groups related routes (e.g. `/orders` and `/imports` share the Orders tab; `/vehicles`, `/vehicle-roi`, `/owners` share the Fleet tab). New bilingual `shell.bottomNav.*` i18n strings.
  - `components/mobile-nav.tsx` collapsed to a brand-only sticky top bar — the hamburger drawer was redundant once the bottom tab bar existed. Also picks up `pt-safe` so the bar clears the iOS notch.
  - `components/app-shell.tsx` rewired to render the bottom tab bar on mobile, push `<main>` content up by `calc(env(safe-area-inset-bottom)+88px)` so the last row of any page never hides behind the bar or the iOS home indicator, and pass the full nav + language/logout/version controls into the More sheet.
  - `globals.css` mobile chrome upgrades: `-webkit-tap-highlight-color: transparent` (no more gray flash on tap), `overscroll-behavior-y: none` (kills Safari rubber-band that was exposing white behind sticky bars), 16px input font on `≤640px` (prevents iOS auto-zoom on focus), `.pt-safe` / `.pb-safe` / `.pl-safe` / `.pr-safe` utilities, and a `.tap-press` class with `transform: scale(0.96)` on `:active` scoped to `(hover: none)` for tactile feedback on touch.
  - The floating version chip is now `lg:` only — on mobile it would have collided with the tab bar.

To finish the App-like overhaul, the next phases will deep-clean the highest-frequency pages (dashboard / calendar / orders) into card-first mobile layouts, add list-item swipe actions, and introduce pull-to-refresh on data-heavy pages. The shell pieces in this release are deliberately page-agnostic so those phases can land iteratively without re-doing the chrome.

## v0.17.0 - 2026-04-30

- **UI fix — accent borders/shadows reappear across the admin shell.** Tailwind's arbitrary-value brackets (`border-[...]`, `shadow-[...]`, `bg-[...]`) reject literal whitespace, so every `rgba(89, 60, 251, X)` and `rgba(247, 247, 247, X)` etc. with comma-space formatting was being silently dropped — Tailwind split the class on the spaces and never generated the rule. ~38 occurrences across `app/(admin)/*`, `components/calendar-view.tsx`, `components/public-booking-panel.tsx`, `components/status-badge.tsx`, `components/vehicle-orders-export-button.tsx`, `app/share/[token]/page.tsx`, `app/reserve/[vehicleId]/page.tsx`, and `app/layout.tsx` were rewritten to use the comma-only form. The accent purple borders, button glow shadows, and panel gradients all become visible again. No design change — this is what the markup intended all along.
- **Bug fix — direct booking orders are no longer workspace-orphaned.** When a renter completed a `/reserve/[vehicleId]` checkout, the Stripe `checkout.session.completed` webhook (`lib/direct-booking-server.ts`) created the resulting Order without setting `workspaceId`. Every admin surface (calendar, dashboard, orders, share pages) filters by `workspaceId`, so the host had been paid but the booking was invisible — the row sat in the DB with `workspaceId: NULL`. The webhook now reads `vehicle.workspaceId` and writes it onto the new Order. As a guardrail, if a vehicle ever lacks a workspace, the webhook refunds the renter and logs `direct_booking_workspace_missing` instead of silently creating an orphaned order.
- **New — forgot-password / reset-password flow.** Two-step path mirroring registration: visit `/forgot-password`, receive a 6-digit code by email, then enter it together with a new password. The flow reuses the existing `EmailVerification` table via a new `purpose: "password_reset"` value, so no new DB primitive is needed. The email send goes through the same Resend HTTPS path as registration (with the dev-mode fallback that logs the code to the server console). To prevent the form from being used as an email-existence oracle, step 1 always reports success when the input is well-formed; the actual email is only sent when the account exists. Step 2 verifies, writes a fresh bcrypt hash (min 8 chars), wipes the `login_email` rate-limit bucket, and logs a `password_reset` activity entry. Bilingual copy added (`forgotPassword.*` keys in EN + 中文 + auto-converted 繁中). The login page picks up a new "Forgot your password?" link.
- **New — brute-force protection on login & share-link unlock.** Added a generic `RateLimitAttempt` model (one row per `scope+identifier`) and a `lib/rate-limit.ts` primitive (`checkRateLimit` / `recordFailedAttempt` / `resetAttempts` / `getClientIp`). `loginAction` now buckets failures by both email (5 / 15 min) and IP (10 / 15 min); `unlockShareLinkAction` buckets by share token (6 / 15 min) and IP (24 / 15 min). The locked branch redirects with `?error=throttled` so the UI shows a dedicated "Too many failed attempts" message instead of generic "Invalid credentials". Successful sign-in or unlock wipes the bucket so a few earlier typos don't count later. The check runs before bcrypt to keep the lockout from being used as a CPU-DoS vector.
- **Schema** — adds `RateLimitAttempt` to `prisma/schema.prisma` with a unique `(scope, identifier)` index. Run `npm run db:push` (or `prisma migrate dev`) on each environment to materialize the table. No migration of existing data is needed — the table starts empty.

## v0.16.5 - 2026-04-28

- Fixed multiple admin pages that horizontally overflowed the mobile viewport (~375px). Audited every admin page + the panel components rendered inside, identifying real overflow culprits (not just "could be nicer"):
  - `/imports`: the import-log table had `overflow-hidden` on its scroll container, hiding columns 3-5 entirely on mobile. Switched to `overflow-x-auto` so users can swipe horizontally to read the rest. Also collapsed the section header (`flex items-center justify-between`) to `flex flex-col sm:flex-row` so the "sample file" hint stops fighting the title for width.
  - `/share-links`: the long share-link UUID and `/share/<token>` URL rendered without `break-all` and pushed each card past the viewport edge. Added `break-all` to those `<p>` tags. Also reduced the owner-name `<h3>` from `text-3xl` to `text-2xl sm:text-3xl` so the article header doesn't dominate small screens.
  - `/direct-booking`: the rate / insurance / deposit input row was a hard-coded `grid-cols-3` (always 3 cols, no mobile fallback). Each input collapsed to ~104px wide at 375px — labels and number inputs blew out. Switched to `grid-cols-1 sm:grid-cols-3` so the three pricing fields stack on phones.
  - `/dashboard`: the "Upcoming schedule" header (`flex items-center justify-between` with title + "Open orders" link) overflowed on long Chinese titles. Collapsed to `flex flex-col sm:flex-row` and reduced the heading to `text-2xl sm:text-3xl`. Reduced section padding from `p-6` to `p-4 sm:p-6` so the 24px-each-side padding doesn't eat half the viewport on a phone.
  - `/payouts`: every section card used `px-8 py-7` / `px-8 py-6` (32px horizontal padding), which on a 375px viewport with the admin shell's `px-3` left only ~287px for content — too tight for the long Stripe account ID. Switched to `px-5 py-5 sm:px-8 sm:py-6` (and `px-5 py-6 sm:px-8 sm:py-7` for the page header) so card content gets ~40px more breathing room on phones.
- Verified `/calendar` is intentionally horizontally scrollable inside its `overflow-auto` container (the timeline grid is naturally wider than a phone — that's expected behavior, swipe to scrub). The CSV-import preview table is the same: already wrapped in `overflow-x-auto`. No change needed for those.

## v0.16.4 - 2026-04-28

- Switched the verification-email sender from SMTP (nodemailer → `smtp.resend.com:587`) to Resend's HTTPS API (`POST https://api.resend.com/emails`). Diagnosed via Railway deploy logs showing `[email] send failed :: reason=Connection timeout` paired with an empty Resend dashboard log — i.e. the SMTP TCP session never reached Resend. Railway egress to outbound port 587 isn't reliable in every region, while HTTPS:443 is unblocked everywhere and is Resend's officially recommended path. Registration no longer hangs.
- Reused existing env vars to keep the Railway config unchanged: `SMTP_PASSWORD` (the `re_…` Resend API key) is read as the bearer token, `SMTP_FROM` is read as the sender address. New `RESEND_API_KEY` and `RESEND_FROM` env vars are also accepted and take priority if set, so the deployment can migrate to clearer names later. `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` are now unused but harmless.
- Kept the 15-second hard-cap on the send via `AbortController`, so a stuck request fails the registration in 15s with `reason=timeout_15s` instead of leaving the user staring at "Sending verification code…". Resend API errors surface as `reason=resend_<status>` with the response body excerpt logged for diagnosis.

## v0.16.3 - 2026-04-28

- Cut the email-send hang from 2 minutes to ~10 seconds when SMTP misbehaves. Added `connectionTimeout: 10s`, `greetingTimeout: 10s`, `socketTimeout: 15s` to the nodemailer transporter so a misconfigured / unreachable SMTP server returns an inline error instead of leaving the registration form stuck on "Sending verification code…" forever.
- Added explicit `console.log` / `console.error` lines in the email sender so successful sends record `to / messageId / response` and failed sends record `to / host / from / reason` in Railway logs. Makes diagnosing "user said the code never arrived" quick from the deploy log + Resend dashboard logs combined.

## v0.16.2 - 2026-04-28

- Added a third UI language: Traditional Chinese (`zh-Hant`). The locale type now accepts `en | zh | zh-Hant`; both the cookie store and the `Accept-Language` browser fallback recognize Taiwan / Hong Kong / Macau / `zh-Hant` preferences. `getLocale()`, `resolveLocale()`, `getLocaleTag()` updated accordingly.
- Built `lib/sc-to-tc.ts`, a per-character Simplified-to-Traditional substitution map covering ~250 chars present in our `i18n.ts` admin strings. Traditional Chinese messages are computed from the existing `zh` block at module load via `convertMessagesScToTc`, so we keep one source of truth and the converter preserves message-getter functions (e.g. `quoteDays(count)`).
- The sidebar `LanguageSwitcher` now exposes four buttons (Auto / EN / 中文 / 繁中) with the layout adjusted to a 4-column grid. Login and registration pages get a new `CompactLanguageSwitcher` (3-button pill, no `Auto`) anchored to the top-right.
- Redesigned `/login` and `/register` to a pure black-and-white palette — the dark hero column is now solid `#000` with no orange/green tints, the form column is `#fff`, all accent colors and `var(--accent)` underlines on these two pages are replaced with plain black. Buttons, borders, and focus states use `bg-black` / `border-black` only.
- Made `/login`, `/register`, and the entire admin shell mobile-responsive. The login/register two-column layout collapses to a single full-width form on small screens, with a mobile brand header on top. The admin shell ships a new `MobileNav` component (sticky top bar with brand + hamburger; slide-in drawer with the full sidebar; backdrop closes on tap; auto-closes on route change). The page header card also stacks vertically and shrinks the title size on small screens so long titles don't blow out the viewport.
- Updated `components/public-booking-panel.tsx`, `app/(admin)/orders/page.tsx`, and `app/(admin)/vehicle-roi/page.tsx` to accept the new `Locale` union (previously hard-coded to `"en" | "zh"`) so Traditional Chinese visitors don't trip TypeScript errors on date/weekday formatting.

## v0.16.1 - 2026-04-28

- Surfaced the new-account welcome promo code on the billing page. A small accent-tinted card under the coupon copy now reads `New account bonus · Brand new accounts can redeem the code 3MONTHFREE for 3 months free of paid vehicle slots — limit one redemption per account.` (English + 中文 ready). The existing coupon-input flow already handles Stripe promotion codes, so once `3MONTHFREE` is provisioned in the Stripe dashboard the redemption path works end-to-end with no extra code.
- To activate the promo end-to-end on Stripe:
  1. Stripe Dashboard → Products → Coupons → New coupon: `100% off`, `Duration: repeating`, `Duration in months: 3`.
  2. Stripe Dashboard → Promotion codes → New: code `3MONTHFREE`, attach the coupon above, set `Max redemptions per customer = 1` so each new account can only redeem once.
  3. Done — the existing `/billing` coupon input now resolves `3MONTHFREE` via `lib/billing.ts`'s `resolveBillingCoupon` and feeds it into Stripe Checkout via `discounts: [{ promotion_code: ... }]`.

## v0.16.0 - 2026-04-28

- New email verification step on sign-up. The `/register` page is now a two-step flow: enter name/email/password → receive a 6-digit code by email → enter the code to actually create the account. The User row, Workspace, and WorkspaceBilling are only created after the code matches, so unverified emails never produce live admin accounts.
- Added an `EmailVerification` model storing per-attempt records (email, bcrypt-hashed code, purpose, expiresAt, attempts, consumedAt). Codes expire after 10 minutes and lock out after 5 failed attempts; resends are throttled to one per 30 seconds per email.
- Added `lib/email.ts` with a nodemailer wrapper. Reads `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` env vars to send the verification email (Gmail SMTP, AWS SES, Postmark, Mailtrap — anything with SMTP works). When SMTP is not configured the wrapper logs the verification code to the server console so local dev still works without an email service. Both English and 中文 templates ship.
- Added `lib/email-verification.ts` with `issueRegistrationCode` / `verifyRegistrationCode` / `purgeStaleVerificationCodes` helpers, plus rich error reasons (`throttled`, `expired`, `invalid_code`, `too_many_attempts`, `no_pending_code`) surfaced inline in the registration UI.
- Replaced the old single-shot `registerAction` with `requestRegistrationCodeAction` (step 1) and `verifyAndRegisterAction` (step 2), both returning typed result objects so the new client-side `RegisterForm` can render inline error / success feedback without round-tripping through query params.
- Bilingual i18n strings added for every step of the new flow (verify step copy, code label, resend, back-to-details, smtp-fallback notice, all five error reasons).

## v0.15.5 - 2026-04-28

- Added an `Order.isArchived` flag so CSV imports hide cancelled or stale Turo rows without physically deleting their database records or original CSV metadata.
- Changed the CSV import sync to archive cancelled rows and stale Turo orders instead of calling `delete` / `deleteMany`; active rows are unarchived again if they reappear in a later CSV.
- Filtered archived orders out of operational surfaces including calendar, orders, dashboard, ROI, direct booking, owner share pages, and vehicle-order exports.
- Tightened older API routes for offline order edits and order notes so they operate only inside the current workspace, reducing cross-workspace data isolation risk.
- Added production guards to the destructive seed and database reset scripts so they refuse to run on Railway or with `NODE_ENV=production`.

## v0.15.4 - 2026-04-28

- Reorganized the sidebar navigation into four labelled groups instead of a flat 11-item list, since the menu got noticeably crowded after Stripe Connect / Payouts landed:
  - **Operations / 运营**: Dashboard, Calendar, Orders, CSV Imports
  - **Fleet / 车队**: Vehicles, Vehicle ROI, Owners
  - **Customer Booking / 客户接入**: Direct Booking, Share Links
  - **Billing / 账务**: Buy Quota, Payouts
- Group headings render as small uppercase tracker labels above each cluster; item rows kept their pill style but with slightly tighter vertical padding so the grouped sidebar fits in roughly the same vertical space.
- Bilingual i18n keys added for the four group labels (`groupOperations`, `groupFleet`, `groupBookings`, `groupBilling`).

## v0.15.3 - 2026-04-28

- Wired Stripe Connect onboarding all the way through to renter payments. The direct-booking checkout route now creates a Destination Charge with `transfer_data.destination` set to the host's Connect account, `on_behalf_of` set to the same account so the renter's card statement shows the host's business name, and a 5% `application_fee_amount` carved out of the rental + insurance subtotal (deposit excluded — it's a refundable hold, not earned revenue).
- The public `/reserve/[vehicleId]` page and `PublicBookingPanel` now gate on the host's Connect account being charges-enabled. If the host hasn't finished payouts onboarding yet, the renter sees `车主尚未开通收款账户 / The host hasn't set up payouts yet` and the checkout button is disabled.
- Added an `account.updated` Stripe webhook handler. When a host completes (or progresses through) Stripe Express onboarding, charges/payouts/details-submitted flags sync into `WorkspaceBilling` automatically — no need for the host to click `Refresh status` on the Payouts page.
- Added bilingual copy (`hostPayoutsMissing`, `hostPayoutsHint`) and a new helper `getWorkspaceConnectSnapshotByVehicleId` for booking flows that start from a vehicle id.

## v0.15.2 - 2026-04-22

- Slimmed the calendar row height while keeping the larger order bar size from v0.15.1. Lane spacing dropped from 36px to 32px, single-lane rows from 64px to 44px, so the calendar fits noticeably more vehicles on screen without sacrificing the easier-to-click order bar.
- Compacted the left vehicle column from three lines (plate / model / owner) to two: plate on top, model + owner combined on the second line with a separator and truncate. Padding tightened (`py-3 → py-1.5`) and content uses `leading-tight` so it stays inside the new 44px row minimum without overflowing.

## v0.15.1 - 2026-04-22

- Made calendar order bars taller and easier to click. Lane height bumped from 28 to 36 and bar height from 20 to 28; the bar text also moved from `text-xs` to `text-[13px]` with thicker borders, and the row min-height grew so multi-lane rows do not feel cramped.
- Added a horizontal date scrubber on top of the calendar timeline. Drag the slider to jump the focus date anywhere from one year in the past to one year in the future without clicking the previous/next arrows; tick labels mark today plus ±6 months and ±12 months. Bilingual copy added (`滑动跳转日期 / Scroll to a date`).

## v0.15.0 - 2026-04-22

- First slice of the per-workspace payouts feature. Each workspace can now connect its own Stripe Express account from a new `/收款账户 / Payouts` page; the onboarding link opens Stripe's hosted verification flow and the page shows charges-enabled / payouts-enabled status plus the account country.
- Added Connect-related columns to `WorkspaceBilling` (`stripeConnectAccountId`, `stripeConnectCountry`, `stripeConnectChargesEnabled`, `stripeConnectPayoutsEnabled`, `stripeConnectDetailsSubmitted`, `stripeConnectOnboardedAt`). All fields are nullable or defaulted so `prisma db push` does not require `--accept-data-loss`.
- Added `lib/stripe-connect.ts` with helpers for creating Express accounts (Canada and United States), issuing onboarding links, opening the Express dashboard via login links, and refreshing the account snapshot from Stripe.
- Added server actions (`lib/payouts-actions.ts`) and a client panel (`components/payouts-panel.tsx`) plus bilingual copy (EN + 中文) so each host sees a clear onboarding flow and can resume it if Stripe requires more info.
- Sidebar entry `收款账户 / Payouts` added after `购买额度 / Buy Quota`.
- Platform fee is 5% per booking (applied in an upcoming slice that wires the renter checkout to Destination Charges with `on_behalf_of`, so the renter's card statement will show the host's business name).

## v0.14.12 - 2026-04-22

- When CSV import tries to create a vehicle whose plate already exists in another workspace (almost always the `default` workspace that owned data imported before the user registered into their own workspace), adopt that vehicle into the current workspace instead of failing the row with `Duplicate plateNumber value (unique constraint)`. Moves the vehicle's historical orders along with it so `findExistingImportedOrder` keeps deduplicating correctly.
- The adopted vehicle's notes record "Adopted from another workspace during Turo CSV import." so the origin of the change is visible in the vehicle edit UI.

## v0.14.11 - 2026-04-21

- Stopped rewriting `Vehicle.plateNumber` during per-row CSV sync. Plates are stable identifiers; overwriting them on every matched row tripped the global `plateNumber` unique constraint and surfaced as `Invalid prisma.vehicle.update() invocation: Unique constraint failed on the fields: (plateNumber)`, which killed the entire batch. Users can still edit the plate from the vehicle management screen when it genuinely needs to change.
- Wrapped every CSV import row in try/catch so a single unexpected Prisma error (unique violation, FK violation, etc.) becomes one entry in the per-row failure breakdown instead of taking down the whole import. Added a `summarizeImportError` helper that turns verbose Prisma error envelopes into readable `Duplicate X value (unique constraint)` / `Foreign key violation on X` labels in the aggregated panel.

## v0.14.10 - 2026-04-21

- Reverted the `Vehicle.plateNumber` schema change from v0.14.9 back to a global `@unique` column. The composite `@@unique([workspaceId, plateNumber])` made Prisma `db push` on Railway refuse to sync without `--accept-data-loss`, crash-looping production; the real CSV-import fix lives in the application-layer plate extraction and workspace-scoped `findFirst`, which still work with a global-unique plate column.
- Deferring the composite-unique rework until it can ship as a proper migration so we do not need to toggle `--accept-data-loss` on the deploy entrypoint.

## v0.14.9 - 2026-04-21

- Fixed a silent CSV import failure where rows whose Turo "Vehicle" column started with a year (e.g. `2022 Tesla Model Y`) collapsed every year-matching car into one vehicle row, so most trip rows appeared as `Vehicle not found` failures. `extractPlateNumber` now skips pure-digit tokens and prefers real plate-shaped tokens, parenthesised plates, the Turo vehicle id, or the VIN tail.
- Scoped `Vehicle.plateNumber` uniqueness to the owning workspace so two workspaces can keep the same plate, and so auto-creating vehicles during a CSV import no longer silently returns null when a plate was already taken by another workspace or a prior failed import.
- Expanded the list of accepted CSV date formats to include `M/d/yyyy h:mm a`, ISO `T`-separated timestamps, and month-name formats like `Apr 22, 2026 9:00 AM`, eliminating the `Invalid pickup or return date` failures that Turo earnings exports with single-digit day/month/hour produced.
- Widened the auto field-mapping heuristic to recognize `Reservation`, `Listing`, `Nickname`, `Driver`, `Confirmation code`, `Start`/`End`, `Payout`, and other common Turo and generic column labels so more imports succeed without manual dropdown editing.
- Surfaced an aggregated failure breakdown (reason · count · sample row numbers) directly in the import panel after a run so you can tell exactly which rows were rejected for which reason instead of only seeing `N 失败`.

## v0.14.8 - 2026-04-21

- Added a `reusable` marker to the `BILLING_FREE_SLOT_COUPONS` env var so free-quota coupon codes can be redeemed by every workspace (and re-applied within the same workspace) without tripping the one-shot global uniqueness guard.
- Updated coupon redemption for reusable codes to lift the workspace bonus to the coupon's minimum instead of stacking on each apply, preventing quota inflation from spamming the apply button.
- To turn `LKF9888` into an unlimited-use unlock, set `BILLING_FREE_SLOT_COUPONS=LKF9888:999999:Unlimited listings:reusable` on Railway and redeploy.

## v0.14.7 - 2026-04-18

- Stopped re-running the server-side billing projection every time the selected-vehicle checkboxes change in the CSV quota modal.
- Moved the selected-vehicle projection math to the client, so large CSV files no longer sit on `正在检查这份 CSV...` while you are only choosing which vehicles to import within quota.

## v0.14.6 - 2026-04-18

- Replaced the CSV import page loading states with explicit client flags instead of `useTransition`, fixing the bug where imports could finish and show a result while the button stayed stuck on `导入中 / Importing`.
- Applied the same explicit-state pattern to the quota re-check, so the selected-vehicle import modal now unlocks and relocks predictably during CSV quota validation.

## v0.14.5 - 2026-04-18

- Fixed the quota modal so `导入已选车辆 / Import selected vehicles` stays clickable after choosing vehicles, instead of being disabled by the background billing re-check that runs after each checkbox change.
- Kept the real quota validation on the server, so the smoother modal interaction does not reduce billing-limit safety.

## v0.14.4 - 2026-04-18

- Added Stripe billing config validation so `STRIPE_LISTING_PRICE_ID` must be a real Stripe Price ID (`price_...`) instead of a Product ID (`prod_...`).
- Changed the billing page to treat an invalid Stripe price configuration as “not configured”, preventing a raw Stripe API error from surfacing when the wrong ID is pasted into Railway.

## v0.14.3 - 2026-04-18

- Redesigned the CSV import workspace so the flow reads top-to-bottom as four numbered steps (download, check quota, upload + map, run) with a dedicated how-to strip at the top of the page.
- Collapsed the previous two-column layout into a compact main column for the upload, mapping and import actions plus a tighter right-rail quota card, eliminating the confusing 0/1/2/3 ordering that mixed billing and upload steps side-by-side.
- Dimmed the mapping and import cards until a file is uploaded, moved the field-mapping dropdowns into a 2-column grid, and replaced the oversized card titles and padding with tighter type so the whole page fits without scrolling on standard screens.

## v0.14.2 - 2026-04-18

- Ranked the Vehicle ROI cards by `每公里净收益` (net revenue per kilometre) from highest to lowest, with vehicles missing distance data falling to the bottom, and added a visible `#N` rank badge to each card.
- Rebuilt the ROI card layout as a single-column stack so each vehicle block gets the full width, eliminating the cramped side-by-side rendering where currency strings were overlapping on standard monitors.
- Fixed text overlap inside the monthly-revenue breakdown by switching the six-month grid to a label-left / value-right stacked row, tightening the headline sizes, and applying `tabular-nums` so currency figures align cleanly.

## v0.14.1 - 2026-04-18

- Fixed a production boot crash where `prisma/bootstrap-admins.ts` and `prisma/bootstrap-workspaces.ts` could not resolve the `server-only` module under `tsx`, causing Railway containers to exit on every start and healthchecks to fail.
- Dropped the `server-only` directive from `lib/workspaces.ts` since the file is only pulled in from server contexts (Next server components, server actions, and the deploy-time bootstrap scripts).

## v0.14.0 - 2026-04-18

- Redesigned the entire app visual language to feel closer to Turo: white/gray surfaces instead of warm ivory, Turo-purple `#593cfb` accent replacing coral, and tighter corner radii across admin and renter-facing pages.
- Replaced the Arial 13px body type with an Inter-first stack at 14px for a more direct, modern reading experience and dropped the decorative orange/green radial gradients from the page background.
- Swept hardcoded warm color literals and oversized `rounded-[2rem]`/`rounded-3xl` pill shapes out of cards, modals, login/register hero panels, FullCalendar toolbars, and the direct-booking surfaces so the whole admin reads as one cohesive gray/white system.
- Introduced workspace multi-tenancy: new `Workspace` model plus nullable `workspaceId` foreign keys on users, owners, vehicles, orders, import batches, share links, and activity logs, with `requireCurrentWorkspace` gating all workspace-scoped admin queries.
- Added a `bootstrap-workspaces` deploy step that backfills pre-existing rows into a shared default workspace so live data keeps showing up for current admins after the schema rollout.

## v0.13.2 - 2026-04-18

- Added a Railway production startup guard that refuses to boot if no persistent volume is attached, if the volume is mounted anywhere other than `/app/data`, or if `DATABASE_URL` points outside the mounted volume.
- Prevented silent fallbacks to a fresh empty SQLite file on redeploys, so misconfigured Railway deploys now fail loudly instead of appearing to wipe vehicle and order data.

## v0.13.1 - 2026-04-18

- Fixed the quota-selection import flow so `Import selected vehicles` no longer immediately reopens the quota modal after a valid subset has been chosen.
- Disabled the modal import action while the billing re-check is still running, preventing stale quota state from retriggering the popup.
- Closed the quota modal automatically after a successful CSV import and reset it when a new CSV file is chosen.

## v0.13.0 - 2026-04-18

- Fixed a critical gap where Stripe direct-booking payments completed but were never written to the Order table; the webhook now persists paid bookings idempotently and auto-refunds late-detected conflicts.
- Required `SESSION_SECRET` in production and rejected the insecure development fallback so admin cookies can no longer be forged on misconfigured deploys.
- Hardened CSV date parsing to accept 12h/24h/slash formats and interpret wall-clock times in a configurable `CSV_IMPORT_TIMEZONE` (default `America/Vancouver`), eliminating silent timezone drift on UTC servers.
- Expanded middleware protection to `/billing`, `/direct-booking`, and `/vehicle-roi`, and bound share-link access cookies to the current password hash so rotating the password revokes previously unlocked sessions.
- Redesigned the direct-booking admin card into a denser single-column layout: price inputs now span the full card width instead of getting squeezed into a narrow side column.

## v0.12.0 - 2026-04-17

- Replaced the renter-facing direct-booking date inputs with a custom calendar picker that disables occupied dates before the renter can choose them.
- Added client-side range blocking so pickup and return dates can no longer be selected if they would overlap an existing booking window.
- Kept the server-side checkout conflict guard in place, so both the UI and Stripe checkout now protect against overlapping reservations.

## v0.11.1 - 2026-04-17

- Hardened production startup so deploys no longer run Prisma with `--accept-data-loss`, preventing version updates from silently wiping live vehicle and order data.
- Added an automatic SQLite backup step before production schema sync, making Railway redeploys safer when a persisted volume is attached.
- Updated deployment guidance to clarify that production deploys now preserve data and will fail safely instead of applying destructive schema changes.

## v0.11.0 - 2026-04-17

- Added a per-vehicle direct-booking deposit field so admins can charge a fixed security deposit together with rental price and insurance.
- Updated the public reservation quote and Stripe checkout flow so renters now pay `rental + insurance + deposit`.
- Exposed the new deposit amount on both the admin booking setup page and the renter-facing booking page.

## v0.10.1 - 2026-04-17

- Fixed direct-booking preview links to use the current live request domain instead of a stale or placeholder app URL, preventing `Open booking page` from landing on Railway's `Not Found` placeholder.

## v0.10.0 - 2026-04-17

- Added a quota-aware CSV import selection flow so admins can choose which new vehicles from an over-limit CSV should be imported within the currently available quota.
- Updated billing import checks to return the detected new-vehicle list, remaining available vehicle slots, and the projected fleet size based on the chosen subset.
- Scoped stale Turo-order replacement to only the vehicles included in the current import, preventing partial vehicle imports from wiping unrelated vehicle history.

## v0.9.1 - 2026-04-17

- Fixed direct-booking action buttons rendering as dark pills without visible labels by correcting the global CSS layer ordering and explicitly setting button text color on the new booking surfaces.

## v0.9.0 - 2026-04-17

- Added a new `在线预定 / Direct Booking` admin workspace for configuring vehicle-level public booking pages, share links, daily pricing, and insurance fees.
- Added a renter-facing public reservation page per vehicle at `/reserve/[vehicleId]` with a first-pass quote builder, blocked-date visibility, and a Stripe-ready checkout entry.
- Added persisted direct-booking vehicle settings in Prisma so each imported vehicle can be toggled on for public booking independently.

## v0.8.0 - 2026-04-12

- Added a new `车辆投资回报分析 / Vehicle ROI` workspace in the left navigation so admins can review return metrics per vehicle.
- Added vehicle ROI calculations based on imported order history: monthly earnings, net earnings per kilometre from CSV distance data, and annualized return based on manually entered purchase price.
- Added persistent `purchasePrice` support for vehicles, including inline save controls on the ROI page and purchase price inputs on the vehicle management page.

## v0.7.0 - 2026-04-12

- Restyled the orders page to match the newer Turo-inspired design system with warmer surfaces, stronger typography, and cleaner spacing.
- Rebuilt the offline-order creation form, booking search block, and order cards so the page feels more like one operations workspace instead of stacked utility cards.
- Added bilingual section titles and supporting copy for the refreshed orders workspace while preserving the existing search, update, delete, and edit flows.

## v0.6.0 - 2026-04-12

- Reworked the calendar page to feel closer to a Turo-style control room with a stronger toolbar, warmer filters, and a tighter timeline surface.
- Restyled the vehicle timeline table with softer ivory surfaces, clearer weekday headers, alternating row treatment, and more deliberate booking bars.
- Upgraded the booking inspector, manual-order modal, export modal, and owner share calendar header so the calendar flow now reads as one cohesive operating interface.

## v0.5.0 - 2026-04-12

- Refreshed the TATO UI with a more Turo-inspired visual direction: warmer ivory surfaces, darker ink panels, softer coral accents, and more spacious rounded layouts.
- Restyled the login and register pages to feel closer to Turo's brand rhythm with a stronger poster-style hero and cleaner auth panel.
- Updated the admin shell, status badges, metric cards, and global surfaces so the dashboard feels more cohesive across pages.

## v0.4.0 - 2026-04-11

- Added support for a billing-bypass admin account for testing, so one designated admin can import CSV files without quota enforcement.
- Added automatic startup provisioning for the billing-bypass admin account through environment variables on Railway or other production deployments.
- Documented how to configure free-slot coupons and a debug admin account in production.

## v0.3.0 - 2026-04-11

- Added a dedicated `购买额度 / Buy Quota` page in the admin sidebar for managing listing capacity separately from CSV imports.
- Added coupon support with two paths: Stripe promotion codes for discounts and internal free-quota codes that instantly add bonus vehicle slots.
- Updated CSV import over-limit prompts so they send admins to the quota page instead of starting Stripe from inside the import modal.
- Extended workspace billing to track bonus quota and coupon redemptions in Prisma.

## v0.2.0 - 2026-04-10

- Restored the app back to the correct `TATO / Turo` branding after mixed `Harborline` content was removed.
- Cleaned the main branch so stray listing pages and listing-specific Prisma schema no longer ship with the Turo admin app.
- Kept the Turo core flows in place: vehicle calendar, CSV import, offline orders, owner share links, and Stripe vehicle-slot billing.
- Created a backup branch for the mixed code before cleanup: `codex/backup-harborline-mix-20260410`.

## v0.1.0 - 2026-03-28

- Initial local MVP for the Turo admin backend.
- Added vehicles, owners, orders, calendar, CSV import, and owner share pages.
