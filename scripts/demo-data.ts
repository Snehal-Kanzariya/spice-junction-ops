/*
 * Loads realistic SAMPLE data for demos:   npm run db:demo
 *
 *  - The last 7 days of settled bills (lunch, a 7-10 PM dinner rush, discounts,
 *    coupons, split bills, Cash/Card/UPI), so Reports have something to show.
 *  - A live floor right now: seated tables with orders (some sent to the
 *    kitchen, some not), a merged party, reservations, tables to clean, and
 *    one bill in progress.
 *
 * It REPLACES all existing orders, bills and table activity. Menu, coupons and
 * the table layout are kept. Safe to run while the app is open.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { runMigrations } from "../src/lib/db/migrations";
import { seedIfEmpty } from "../src/lib/db/seed";
import { computeGuestShares, computeTotals } from "../src/modules/billing/calc";
import type { BillLine, Coupon, Discount, PaymentMethod } from "../src/modules/billing/types";

// ---------------------------------------------------------------- setup
const dataDir = path.join(process.cwd(), "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "spice-junction.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");
runMigrations(db);
seedIfEmpty(db);

// Repeatable "random" numbers so every run gives the same demo.
let seed = 20261203;
const rand = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a: number, b: number) => a + rand() * (b - a);
const intBetween = (a: number, b: number) => Math.floor(between(a, b + 1));
const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
const iso = (d: Date) => d.toISOString();
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60000);

interface MenuRow { id: number; name: string; price: number; category_id: string }
interface TableRow { id: number; number: number; section_id: string; capacity: number }

const menu = db.prepare("SELECT id, name, price, category_id FROM menu_items WHERE active = 1").all() as MenuRow[];
const tables = db.prepare("SELECT id, number, section_id, capacity FROM dining_tables ORDER BY number").all() as TableRow[];
const sectionName = Object.fromEntries(
  (db.prepare("SELECT id, name FROM sections").all() as { id: string; name: string }[]).map((s) => [s.id, s.name])
);
const coupons = (
  db.prepare("SELECT code, description, kind, value, min_order FROM coupons").all() as {
    code: string; description: string; kind: "percent" | "flat"; value: number; min_order: number;
  }[]
).map((c): Coupon => ({ code: c.code, description: c.description, kind: c.kind, value: c.value, minOrder: c.min_order }));
const byName = (n: string) => menu.find((m) => m.name === n)!;
const tableNo = (n: number) => tables.find((t) => t.number === n)!;

// How often each dish is ordered. Two dishes are kept rare so "Slow Movers" has something to show.
const POPULARITY: Record<string, number> = {
  "Butter Naan": 10, "Butter Chicken": 9, "Paneer Butter Masala": 8, "Chicken Dum Biryani": 8,
  "Dal Makhani": 7, "Garlic Naan": 6, "Paneer Tikka": 6, "Masala Chai": 6, "Sweet Lassi": 5,
  "Chicken 65": 5, "Jeera Rice": 5, "Veg Dum Biryani": 4, "Veg Samosa (2 pcs)": 4, "Gulab Jamun (2 pcs)": 4,
  "Fresh Lime Soda": 4, "Tandoori Roti": 4, "Mutton Rogan Josh": 3, "Rasmalai": 2, "Hara Bhara Kebab": 2,
  "Laccha Paratha": 0.25, "Kulfi Falooda": 0.12,
};
const weighted = menu.map((m) => ({ m, w: POPULARITY[m.name] ?? 1 }));
const totalW = weighted.reduce((s, x) => s + x.w, 0);
function pickDish(): MenuRow {
  let r = rand() * totalW;
  for (const x of weighted) if ((r -= x.w) <= 0) return x.m;
  return weighted[0].m;
}
/** A realistic basket for a party: dishes + breads + drinks. */
function basket(party: number): Map<number, number> {
  const qty = new Map<number, number>();
  const add = (m: MenuRow, n = 1) => qty.set(m.id, (qty.get(m.id) ?? 0) + n);
  const dishes = Math.max(2, Math.round(party * 1.5 + between(-0.5, 1.5)));
  for (let i = 0; i < dishes; i++) add(pickDish());
  if (![...qty.keys()].some((id) => menu.find((m) => m.id === id)!.category_id === "breads"))
    add(byName(rand() < 0.7 ? "Butter Naan" : "Garlic Naan"), Math.max(1, Math.round(party * 0.8)));
  return qty;
}

// ---------------------------------------------------------------- wipe activity (keep menu, coupons, layout)
db.transaction(() => {
  // Free the tables first so merged groups can be removed.
  db.prepare("UPDATE dining_tables SET status = 'free', party_size = NULL, opened_at = NULL, group_id = NULL, updated_at = ?").run(iso(new Date()));
  for (const t of ["bill_payments", "bill_assignments", "bill_lines", "bill_tables", "bills", "order_items", "kots", "orders", "table_events", "table_groups"])
    db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(
    "DELETE FROM sqlite_sequence WHERE name IN ('bill_payments','bill_lines','bills','order_items','kots','orders','table_events','table_groups')"
  ).run();
  db.prepare("UPDATE dining_tables SET status = 'free', party_size = NULL, opened_at = NULL, group_id = NULL, updated_at = ?").run(iso(new Date()));
})();

// ---------------------------------------------------------------- statements
const insOrder = db.prepare("INSERT INTO orders (table_id, status, bill_id, created_at, closed_at) VALUES (?, ?, ?, ?, ?)");
const insKot = db.prepare("INSERT INTO kots (order_id, table_id, created_at) VALUES (?, ?, ?)");
const insItem = db.prepare(
  "INSERT INTO order_items (order_id, menu_item_id, name, unit_price, quantity, status, kot_id, created_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
);
const insEvent = db.prepare("INSERT INTO table_events (table_id, event, details, created_at) VALUES (?, ?, ?, ?)");
const insBill = db.prepare(
  `INSERT INTO bills (bill_no, status, lead_table_id, table_numbers, section_name, discount_type, discount_value, coupon_code,
     split_mode, split_guests, subtotal, discount_amount, cgst, sgst, round_off, grand_total, covers, seated_at,
     created_at, updated_at, paid_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const insBillTable = db.prepare("INSERT INTO bill_tables (bill_id, table_id) VALUES (?, ?)");
const insBillLine = db.prepare(
  "INSERT INTO bill_lines (bill_id, order_item_id, table_number, name, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?)"
);
const insPay = db.prepare("INSERT INTO bill_payments (bill_id, guest_no, method, amount, created_at) VALUES (?, ?, ?, ?, ?)");

/** Creates an order for a table, splitting its items into one or two kitchen tickets. */
function createOrder(
  tableId: number,
  items: Map<number, number>,
  openedAt: Date,
  opts: { status: "open" | "paid"; closedAt?: Date; pendingIds?: Set<number> }
) {
  const orderId = Number(insOrder.run(tableId, opts.status, null, iso(addMin(openedAt, 2)), opts.closedAt ? iso(opts.closedAt) : null).lastInsertRowid);
  const kot1At = addMin(openedAt, intBetween(4, 9));
  const kot1 = Number(insKot.run(orderId, tableId, iso(kot1At)).lastInsertRowid);
  let kot2: number | null = null;
  const kot2At = addMin(openedAt, intBetween(22, 34));
  const lines: { id: number; menu: MenuRow; qty: number }[] = [];
  let i = 0;
  for (const [menuId, qty] of items) {
    const m = menu.find((x) => x.id === menuId)!;
    const pending = opts.pendingIds?.has(menuId) ?? false;
    let kot: number | null = null;
    let sentAt: Date | null = null;
    if (!pending) {
      // Desserts and late drinks often go on a second ticket.
      const later = (m.category_id === "desserts" || (i > 3 && rand() < 0.3)) && opts.status === "paid";
      if (later) {
        kot2 ??= Number(insKot.run(orderId, tableId, iso(kot2At)).lastInsertRowid);
        kot = kot2;
        sentAt = kot2At;
      } else {
        kot = kot1;
        sentAt = kot1At;
      }
    }
    const id = Number(
      insItem.run(orderId, m.id, m.name, m.price, qty, pending ? "pending" : "sent", kot, iso(addMin(openedAt, 3)), sentAt ? iso(sentAt) : null)
        .lastInsertRowid
    );
    lines.push({ id, menu: m, qty });
    i++;
  }
  return { orderId, lines };
}

// ---------------------------------------------------------------- 7 days of settled bills
interface PlannedBill { paidAt: Date; seatedAt: Date; tables: TableRow[]; party: number }
const now = new Date();
const planned: PlannedBill[] = [];

for (let daysAgo = 6; daysAgo >= 0; daysAgo--) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const weekday = day.getDay(); // 0 Sun ... 6 Sat
  const weekend = weekday === 0 || weekday === 5 || weekday === 6;
  const count = (weekend ? 26 : 17) + intBetween(0, 5);

  for (let b = 0; b < count; b++) {
    // When the bill is paid: lunch, early evening, the 7-10 PM rush, or late.
    const r = rand();
    const [h0, h1] = r < 0.34 ? [12.5, 15.75] : r < 0.42 ? [17.5, 19] : r < 0.93 ? [19, 22] : [22, 23.25];
    const hour = between(h0, h1);
    const paidAt = new Date(day.getTime() + hour * 3600000);
    if (paidAt.getTime() > now.getTime() - 10 * 60000) continue; // nothing in the future

    // Who and where
    const sr = rand();
    const section = sr < 0.58 ? "indoor" : sr < 0.84 ? "patio" : "private";
    let party = pick([2, 2, 2, 3, 4, 4, 4, 5, 6, 2, 3, 4]);
    if (section === "private") party = pick([5, 6, 6, 8, 10, 12]);
    const inSection = tables.filter((t) => t.section_id === section);
    let chosen: TableRow[];
    const fits = inSection.filter((t) => t.capacity >= party);
    if (fits.length) chosen = [pick(fits)];
    else {
      // Big party: two neighbouring tables billed together (a merged group).
      const sorted = [...inSection].sort((a, b) => b.capacity - a.capacity);
      chosen = [sorted[0], sorted[1]];
      party = Math.min(party, sorted[0].capacity + sorted[1].capacity);
    }
    const seatedAt = addMin(paidAt, -intBetween(38, 105));
    planned.push({ paidAt, seatedAt, tables: chosen, party });
  }
}
planned.sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime());

const year = now.getFullYear();
const methodPick = (): PaymentMethod => {
  const r = rand();
  return r < 0.46 ? "upi" : r < 0.76 ? "card" : "cash";
};

db.transaction(() => {
  planned.forEach((p, n) => {
    const items = basket(p.party);
    // Spread a merged party's dishes across its tables.
    const perTable: Map<number, number>[] = p.tables.map(() => new Map());
    let k = 0;
    for (const [id, q] of items) perTable[k++ % p.tables.length].set(id, q);

    const billLines: BillLine[] = [];
    const created = p.tables.map((t, i) => {
      const o = createOrder(t.id, perTable[i], p.seatedAt, { status: "paid", closedAt: p.paidAt });
      for (const l of o.lines)
        billLines.push({ orderItemId: l.id, tableNumber: t.number, name: l.menu.name, quantity: l.qty, unitPrice: l.menu.price, amount: l.qty * l.menu.price });
      return o;
    });

    // Discounts and coupons
    const subtotal = billLines.reduce((s, l) => s + l.amount, 0);
    const dr = rand();
    let discount: Discount = { type: "none", value: 0, couponCode: null };
    if (dr < 0.11) discount = { type: "coupon", value: 0, couponCode: "WELCOME10" };
    else if (dr < 0.19 && subtotal >= 50000) discount = { type: "coupon", value: 0, couponCode: "FLAT100" };
    else if (dr < 0.24 && subtotal >= 200000) discount = { type: "coupon", value: 0, couponCode: "FEAST15" };
    else if (dr < 0.28) discount = { type: "percent", value: pick([5, 10]), couponCode: null };
    else if (dr < 0.3) discount = { type: "flat", value: 5000, couponCode: null };
    const coupon = discount.type === "coupon" ? coupons.find((c) => c.code === discount.couponCode) ?? null : null;
    const totals = computeTotals(billLines, discount, coupon);

    // Some parties split the bill evenly.
    const split = p.party >= 3 && rand() < 0.12 ? Math.min(p.party, intBetween(2, 3)) : 1;
    const shares = split > 1 ? computeGuestShares(billLines, totals, "even", split, {}) : [];

    const lead = p.tables[0];
    const billNo = `SJ/${year}/${String(n + 1).padStart(5, "0")}`;
    const billId = Number(
      insBill.run(
        billNo, "paid", lead.id, p.tables.map((t) => t.number).join(","), sectionName[lead.section_id],
        discount.type, discount.value, discount.couponCode, split > 1 ? "even" : "none", split,
        totals.subtotal, totals.discountAmount, totals.cgst, totals.sgst, totals.roundOff, totals.grandTotal,
        p.party, iso(p.seatedAt), iso(addMin(p.paidAt, -6)), iso(p.paidAt), iso(p.paidAt)
      ).lastInsertRowid
    );
    for (const t of p.tables) insBillTable.run(billId, t.id);
    for (const l of billLines) insBillLine.run(billId, l.orderItemId, l.tableNumber, l.name, l.quantity, l.unitPrice);
    for (const o of created) db.prepare("UPDATE orders SET bill_id = ? WHERE id = ?").run(billId, o.orderId);
    if (shares.length) shares.forEach((g) => insPay.run(billId, g.guestNo, methodPick(), g.total, iso(p.paidAt)));
    else insPay.run(billId, 1, methodPick(), totals.grandTotal, iso(p.paidAt));

    // Table activity log
    p.tables.forEach((t) => {
      insEvent.run(t.id, "opened", `party of ${p.party}`, iso(p.seatedAt));
      insEvent.run(t.id, "status:cleaning", null, iso(p.paidAt));
      insEvent.run(t.id, "status:free", null, iso(addMin(p.paidAt, intBetween(6, 14))));
    });
  });
})();

// ---------------------------------------------------------------- the live floor right now
const setTable = db.prepare(
  "UPDATE dining_tables SET status = ?, party_size = ?, opened_at = ?, group_id = ?, updated_at = ? WHERE id = ?"
);
const M = (pairs: [string, number][]) => new Map(pairs.map(([n, q]) => [byName(n).id, q]));
const pendingOf = (...names: string[]) => new Set(names.map((n) => byName(n).id));

interface LiveSeat { table: number; party: number; minsAgo: number; items: [string, number][]; pending?: string[] }
const live: LiveSeat[] = [
  { table: 2, party: 2, minsAgo: 26, items: [["Paneer Tikka", 1], ["Butter Chicken", 1], ["Butter Naan", 2], ["Sweet Lassi", 2]] },
  { table: 5, party: 4, minsAgo: 48, items: [["Chicken 65", 1], ["Dal Makhani", 1], ["Paneer Butter Masala", 1], ["Garlic Naan", 4], ["Jeera Rice", 1], ["Gulab Jamun (2 pcs)", 2]], pending: ["Gulab Jamun (2 pcs)"] },
  { table: 6, party: 3, minsAgo: 9, items: [["Veg Samosa (2 pcs)", 1], ["Masala Chai", 3]], pending: ["Veg Samosa (2 pcs)", "Masala Chai"] },
  { table: 9, party: 4, minsAgo: 74, items: [["Hara Bhara Kebab", 1], ["Mutton Rogan Josh", 1], ["Chicken Dum Biryani", 2], ["Butter Naan", 3], ["Fresh Lime Soda", 4], ["Rasmalai", 2]] },
  { table: 16, party: 7, minsAgo: 33, items: [["Paneer Tikka", 2], ["Chicken 65", 1], ["Butter Chicken", 2], ["Dal Makhani", 1], ["Butter Naan", 6], ["Veg Dum Biryani", 1]] },
  { table: 18, party: 2, minsAgo: 14, items: [["Fresh Lime Soda", 2], ["Chicken 65", 1]] },
  { table: 21, party: 4, minsAgo: 57, items: [["Paneer Butter Masala", 1], ["Butter Chicken", 1], ["Tandoori Roti", 4], ["Jeera Rice", 1], ["Sweet Lassi", 2]] },
  { table: 26, party: 6, minsAgo: 31, items: [["Paneer Tikka", 2], ["Mutton Rogan Josh", 2], ["Chicken Dum Biryani", 2], ["Garlic Naan", 4]], pending: ["Garlic Naan"] },
];

db.transaction(() => {
  const t0 = iso(now);
  for (const s of live) {
    const t = tableNo(s.table);
    const opened = addMin(now, -s.minsAgo);
    setTable.run("occupied", s.party, iso(opened), null, t0, t.id);
    insEvent.run(t.id, "opened", `party of ${s.party}`, iso(opened));
    createOrder(t.id, M(s.items), opened, { status: "open", pendingIds: s.pending ? pendingOf(...s.pending) : undefined });
  }

  // A merged party of 10 at tables 13 + 14
  const gOpened = addMin(now, -41);
  const groupId = Number(
    db.prepare("INSERT INTO table_groups (party_size, opened_at, created_at) VALUES (?, ?, ?)").run(10, iso(gOpened), iso(gOpened)).lastInsertRowid
  );
  for (const [n, items] of [
    [13, [["Butter Chicken", 2], ["Paneer Butter Masala", 1], ["Butter Naan", 5], ["Sweet Lassi", 3]]],
    [14, [["Chicken Dum Biryani", 2], ["Dal Makhani", 1], ["Garlic Naan", 4], ["Masala Chai", 2]]],
  ] as [number, [string, number][]][]) {
    const t = tableNo(n);
    setTable.run("occupied", null, iso(gOpened), groupId, t0, t.id);
    insEvent.run(t.id, "merged", "tables 13 + 14, party of 10", iso(gOpened));
    createOrder(t.id, M(items), gOpened, { status: "open" });
  }

  // A bill already started for table 9 (guests asked for the bill)
  const t9 = tableNo(9);
  const draftId = Number(
    insBill.run(null, "draft", t9.id, "9", sectionName[t9.section_id], "coupon", 0, "WELCOME10", "none", 1,
      null, null, null, null, null, null, null, null, iso(addMin(now, -4)), iso(addMin(now, -4)), null).lastInsertRowid
  );
  insBillTable.run(draftId, t9.id);

  for (const n of [3, 15, 23, 28]) {
    setTable.run("reserved", null, null, null, t0, tableNo(n).id);
    insEvent.run(tableNo(n).id, "status:reserved", null, t0);
  }
  for (const n of [7, 20]) {
    setTable.run("cleaning", null, null, null, t0, tableNo(n).id);
    insEvent.run(tableNo(n).id, "status:cleaning", null, t0);
  }
})();

// ---------------------------------------------------------------- summary
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
const todayCount = planned.filter((p) => p.paidAt >= today).length;
console.log(`Sample data loaded:
  - ${planned.length} paid bills over the last 7 days (${todayCount} today)
  - ${live.length + 2} tables seated now (incl. merged Tables 13 + 14), 4 reserved, 2 to clean
  - Table 9 has a bill in progress
Open http://localhost:3000/floor (refresh the page if it is already open).`);
db.close();
