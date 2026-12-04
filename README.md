# Spice Junction Ops

Restaurant operations app for a counter tablet. Runs entirely on this computer: Next.js + a local SQLite file. It uses no external services.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:3000. It goes straight to the Floor View.

To start fresh with all 28 tables set to Free, stop the app and run `npm run db:reset`.

**Sample data for demos:** run `npm run db:demo`. You can run it while the app is open; refresh the page afterwards. It loads about 150 paid bills over the last 7 days, including a lunch trade and a 7–10 PM dinner rush, discounts, coupons and split bills. It also sets up a busy floor right now: seated tables with orders, a merged party at Tables 13 + 14, reservations, tables waiting to be cleaned, and a bill already started on Table 9. **It replaces all existing orders and bills.** The menu, coupons and table layout are kept. Every run produces the same demo.

**360° dining views:** each dining area on the Floor View (Indoor, Patio, Private Dining) sits on its own photo and has a look-around view with a pin for each table. You can drag it, scroll the page, move the mouse to either edge, or use the arrow buttons. Hovering a table card turns the view to face that table, and tapping a pin opens the table. Animations are switched off on devices set to reduce motion.

The dining photos are in `public/images/` and their settings are in `SECTION_LOOK` in `src/modules/tables/components/FloorView.tsx`. They are free Unsplash photos, credited in [`public/images/CREDITS.md`](public/images/CREDITS.md).

Data lives in `data/spice-junction.db`. It is created and seeded automatically on first start.

## Module 1: Table Management

- **Floor View** (`/floor`) shows 28 tables in three sections: Indoor 1–16, Patio 17–24 and Private Dining 25–28. Each table is colour-coded by status. Tabs filter by section.
- **Tap a Free or Reserved table** to choose a party size and open the table. You can also change its status there.
- **Tap an Occupied table** to open its Table Detail page (`/table/[id]`). The page shows the party, the opening time and how long the party has been seated. It also has close and status actions.
- **Merge Tables:** select two or more tables in one section to seat a large party. The tables then appear together under one "Merged" label. To undo a merge, use "Separate Tables" on the detail page.
- Tables refresh every 4 seconds, so a change made on another tablet shows up on this one.

## Module 2: Billing & POS

- **Order entry** sits on the Table Detail page of any occupied table. Browse the menu by category and tap an item to add it. You can change quantities until the item is sent. **Send to Kitchen** records a KOT with the time it was sent. For merged tables, choose which table each item is for.
- **Generate Bill** sends any unsent items first, then opens `/bill/[id]`. The bill is itemized and shows the subtotal, the discount, CGST 2.5% and SGST 2.5% shown separately, round-off to the nearest rupee, and the grand total.
- **Discounts:** a flat ₹ amount, a percentage, or a coupon. The coupons are WELCOME10 (10% off), FLAT100 (₹100 off orders above ₹500) and FEAST15 (15% off orders above ₹2,000).
- **Split the bill** evenly between 2–20 guests, or by items. When splitting by items, each unit can go to a different guest, so 3 naan can be shared between 3 people. Each guest pays their own items, their share of the discount and their own GST. The guests' shares always add up exactly to the bill total.
- **Merged tables** get one combined bill, grouped by table. If the tables had started separate bills before they were merged, those bills are combined into one.
- **Mark as Paid** records Cash, Card or UPI for each payer. No real payment is processed. The bill is saved exactly as charged, gets an invoice number (`SJ/2026/00001`), and the table moves to **Needs Cleaning** automatically.
- **Print Invoice** (`/bill/[id]/invoice`) opens a GST tax invoice that prints with the browser's own Print button. When the bill was split, each guest can get their own receipt (`?guest=N`).
- Clearing an occupied table without payment cancels its unpaid order. Separating merged tables moves all their orders to the table that keeps the party.

Restaurant name, address and the placeholder GSTIN are in `src/lib/restaurant.ts`.

## Module 3: Reports (day-end sales summaries)

Open **Reports** from the top bar (`/reports`). Pick Today, Yesterday or Last 7 Days, or choose a date. Only bills marked Paid count as sales, and each one is counted on the day it was paid.

- **Day-End Summary:** gross sales, discounts, net sales, CGST and SGST, round off and grand total collected. These are laid out as a statement that adds up line by line. Below that are bills settled, covers, average bill and average spend per guest.
- **Payment modes:** Cash, Card and UPI, each with its amount, number of bills and share of the total. A split bill paid two ways counts once under each method used.
- **Items:** the top 10 sellers by quantity, sales by category, and slow movers. Slow movers are menu items that sold 2 or fewer.
- **Sections & tables:** net sales, bills, covers and table turns for each section. Average table time runs from when the table was opened to when its bill was paid.
- **Sales by hour:** a bar chart with the 7–10 PM rush shaded and totalled.
- **Discounts & coupons:** each coupon or discount type, how many times it was used, and the amount given away.
- **Last 7 days:** net sales per day, with the week total and the daily average.
- **Print Day-End Report** (`/reports/print`) is a one-page summary printed with the browser's own Print button. **Download CSV** builds the day's bill-wise and item-wise figures in the browser as a file that opens in Excel.

Reports are read-only. `src/modules/reports/` contains only read queries. To support the reports, migration 003 added `covers` and `seated_at` to each bill, and both are recorded when a bill is paid. Bills paid before that migration had these filled in from the table activity log.

## Code layout

```
src/
  lib/db/migrations.ts   Append-only schema migrations (tracked with PRAGMA user_version)
  lib/db/seed.ts         Restaurant layout (sections, tables, capacities)
  lib/db/index.ts        Shared SQLite connection
  lib/api.ts             Route wrapper that returns only staff-friendly error messages
  lib/client-api.ts      Browser fetch helper (never throws)
  lib/nav.ts             Top navigation (add new module screens here)
  modules/tables/        Module 1: types, service (business rules), UI components
  modules/billing/       Module 2: menu, orders/KOTs (orders.ts), bills & payment (bills.ts),
                         bill arithmetic shared by server and screen (calc.ts), UI components
  modules/reports/       Module 3: read-only report queries (service.ts), CSV builder, charts
  modules/lifecycle.ts   Table release and split events that Module 1 sends to the other modules
  app/                   Pages and API routes (thin wrappers around module services)
```

Money is stored as whole paise (₹1 = 100) everywhere to avoid rounding errors.

### Extending (Modules 2 and 3)

- Put each new module in `src/modules/<name>/` and follow the same pattern: `types.ts`, `service.ts` and `components/`.
- To add database tables, append a new entry to `migrations` in `src/lib/db/migrations.ts`. Never edit a migration that has already run.
- The order screen goes in the `table-workspace` area of `src/modules/tables/components/TableDetailView.tsx`. That area carries `data-table-id` and `data-group-id` attributes. An order for a merged party should use the group id.
- In services, throw `UserError` with a plain-language message for anything staff should see. Any other error is shown to staff as a generic message and logged on the server.
