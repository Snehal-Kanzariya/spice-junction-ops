import "server-only";
import { getDb } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { PAYMENT_LABEL, type PaymentMethod } from "@/modules/billing/types";
import {
  RUSH_END,
  RUSH_START,
  SLOW_MOVER_MAX,
  type BillRow,
  type CategoryRow,
  type DayPoint,
  type DiscountRow,
  type HourRow,
  type ItemRow,
  type PaymentRow,
  type Report,
  type SectionRow,
} from "./types";

/*
 * READ-ONLY. Every query in this file is a SELECT. Reports never create,
 * change or delete orders, bills or tables.
 *
 * Days are calendar days in the restaurant's local time (the computer running
 * the app). Only settled (paid) bills count as sales.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 31;

function parseDay(s: unknown): Date {
  if (typeof s !== "string" || !DATE_RE.test(s)) throw new UserError("Please choose a valid date.");
  const [y, m, d] = s.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d)
    throw new UserError("Please choose a valid date.");
  return date;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

interface PaidBill {
  id: number;
  bill_no: string;
  table_numbers: string;
  section_name: string;
  subtotal: number;
  discount_amount: number;
  discount_type: string;
  discount_value: number;
  coupon_code: string | null;
  cgst: number;
  sgst: number;
  round_off: number;
  grand_total: number;
  covers: number | null;
  seated_at: string | null;
  paid_at: string;
}

function paidBillsBetween(start: Date, endExclusive: Date): PaidBill[] {
  return getDb()
    .prepare(
      `SELECT id, bill_no, table_numbers, section_name, subtotal, discount_amount, discount_type, discount_value,
              coupon_code, cgst, sgst, round_off, grand_total, covers, seated_at, paid_at
         FROM bills
        WHERE status = 'paid' AND paid_at >= ? AND paid_at < ?
        ORDER BY paid_at`
    )
    .all(start.toISOString(), endExclusive.toISOString()) as PaidBill[];
}

const placeholders = (n: number) => Array(n).fill("?").join(",");
const sum = <T>(rows: T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
const minutesBetween = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function getReport(fromInput: unknown, toInput: unknown): Report {
  const fromDay = parseDay(fromInput);
  const toDay = parseDay(toInput ?? fromInput);
  if (toDay < fromDay) throw new UserError("The end date must be on or after the start date.");
  if ((toDay.getTime() - fromDay.getTime()) / 86400000 >= MAX_RANGE_DAYS)
    throw new UserError(`Please choose a period of ${MAX_RANGE_DAYS} days or less.`);

  const db = getDb();
  const bills = paidBillsBetween(fromDay, addDays(toDay, 1));
  const ids = bills.map((b) => b.id);
  const ph = placeholders(ids.length);

  // ---------------------------------------------------------------- summary
  const gross = sum(bills, (b) => b.subtotal);
  const discounts = sum(bills, (b) => b.discount_amount);
  const grandTotal = sum(bills, (b) => b.grand_total);
  const covers = sum(bills, (b) => b.covers ?? 0);
  const summary = {
    gross,
    discounts,
    net: gross - discounts,
    cgst: sum(bills, (b) => b.cgst),
    sgst: sum(bills, (b) => b.sgst),
    roundOff: sum(bills, (b) => b.round_off),
    grandTotal,
    bills: bills.length,
    covers,
    avgBill: bills.length ? Math.round(grandTotal / bills.length) : 0,
    avgPerGuest: covers ? Math.round(grandTotal / covers) : 0,
  };

  // ---------------------------------------------------------------- payments
  const payRows = ids.length
    ? (db
        .prepare(
          `SELECT method, SUM(amount) AS amount, COUNT(DISTINCT bill_id) AS bills
             FROM bill_payments WHERE bill_id IN (${ph}) GROUP BY method`
        )
        .all(...ids) as { method: PaymentMethod; amount: number; bills: number }[])
    : [];
  const paymentsByBill = ids.length
    ? (db
        .prepare(`SELECT bill_id, method, amount FROM bill_payments WHERE bill_id IN (${ph}) ORDER BY guest_no`)
        .all(...ids) as { bill_id: number; method: PaymentMethod; amount: number }[])
    : [];
  const payTotal = sum(payRows, (p) => p.amount);
  const payments: PaymentRow[] = (["cash", "card", "upi"] as PaymentMethod[]).map((m) => {
    const r = payRows.find((p) => p.method === m);
    const amount = r?.amount ?? 0;
    return {
      method: m,
      label: PAYMENT_LABEL[m],
      amount,
      bills: r?.bills ?? 0,
      percent: payTotal ? (amount / payTotal) * 100 : 0,
    };
  });

  // ---------------------------------------------------------------- items & categories
  const soldRows = ids.length
    ? (db
        .prepare(
          `SELECT mi.id AS menu_item_id, COALESCE(mi.name, bl.name) AS name, COALESCE(mc.name, 'Other') AS category,
                  SUM(bl.quantity) AS quantity, SUM(bl.quantity * bl.unit_price) AS revenue
             FROM bill_lines bl
             LEFT JOIN order_items oi ON oi.id = bl.order_item_id
             LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
             LEFT JOIN menu_categories mc ON mc.id = mi.category_id
            WHERE bl.bill_id IN (${ph})
            GROUP BY COALESCE(mi.id, bl.name)`
        )
        .all(...ids) as { menu_item_id: number | null; name: string; category: string; quantity: number; revenue: number }[])
    : [];

  const menu = db
    .prepare(
      `SELECT mi.id, mi.name, mc.name AS category, mc.sort_order
         FROM menu_items mi JOIN menu_categories mc ON mc.id = mi.category_id
        WHERE mi.active = 1 ORDER BY mc.sort_order, mi.sort_order`
    )
    .all() as { id: number; name: string; category: string; sort_order: number }[];

  const allItems: ItemRow[] = soldRows
    .map((r) => ({ name: r.name, category: r.category, quantity: r.quantity, revenue: r.revenue }))
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue || a.name.localeCompare(b.name));
  const topSellers = allItems.slice(0, 10);

  const slowMovers: ItemRow[] = menu
    .map((m) => {
      const s = soldRows.find((r) => r.menu_item_id === m.id);
      return { name: m.name, category: m.category, quantity: s?.quantity ?? 0, revenue: s?.revenue ?? 0 };
    })
    .filter((i) => i.quantity <= SLOW_MOVER_MAX)
    .sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name));

  const categoryNames = (
    db.prepare("SELECT name FROM menu_categories ORDER BY sort_order").all() as { name: string }[]
  ).map((c) => c.name);
  const categories: CategoryRow[] = categoryNames.map((name) => {
    const rows = soldRows.filter((r) => r.category === name);
    return { name, quantity: sum(rows, (r) => r.quantity), revenue: sum(rows, (r) => r.revenue) };
  });
  const other = soldRows.filter((r) => !categoryNames.includes(r.category));
  if (other.length)
    categories.push({ name: "Other", quantity: sum(other, (r) => r.quantity), revenue: sum(other, (r) => r.revenue) });

  // ---------------------------------------------------------------- sections & tables
  const sectionList = db
    .prepare(
      `SELECT s.name, COUNT(t.id) AS tables FROM sections s LEFT JOIN dining_tables t ON t.section_id = s.id
        GROUP BY s.id ORDER BY s.sort_order`
    )
    .all() as { name: string; tables: number }[];
  const turnedByBill = new Map<number, number>(
    ids.length
      ? (
          db
            .prepare(`SELECT bill_id, COUNT(*) AS n FROM bill_tables WHERE bill_id IN (${ph}) GROUP BY bill_id`)
            .all(...ids) as { bill_id: number; n: number }[]
        ).map((r) => [r.bill_id, r.n])
      : []
  );
  const occupancy = (rows: PaidBill[]) =>
    avg(rows.filter((b) => b.seated_at).map((b) => minutesBetween(b.seated_at!, b.paid_at)));

  const sections: SectionRow[] = sectionList.map((s) => {
    const rows = bills.filter((b) => b.section_name === s.name);
    const tablesTurned = sum(rows, (b) => turnedByBill.get(b.id) ?? 1);
    const occ = occupancy(rows);
    return {
      name: s.name,
      net: sum(rows, (b) => b.subtotal - b.discount_amount),
      bills: rows.length,
      covers: sum(rows, (b) => b.covers ?? 0),
      tables: s.tables,
      tablesTurned,
      turnsPerTable: s.tables ? tablesTurned / s.tables : 0,
      avgOccupancyMins: occ === null ? null : Math.round(occ),
    };
  });
  const overallOcc = occupancy(bills);

  // ---------------------------------------------------------------- hourly trend (by time paid)
  const hourMap = new Map<number, HourRow>();
  for (const b of bills) {
    const h = new Date(b.paid_at).getHours();
    const row = hourMap.get(h) ?? { hour: h, net: 0, bills: 0 };
    row.net += b.subtotal - b.discount_amount;
    row.bills += 1;
    hourMap.set(h, row);
  }
  const hours = [...hourMap.keys()];
  const firstHour = Math.min(11, ...hours);
  const lastHour = Math.max(23, ...hours);
  const hourly: HourRow[] = [];
  for (let h = firstHour; h <= lastHour; h++) hourly.push(hourMap.get(h) ?? { hour: h, net: 0, bills: 0 });
  const rushNet = sum(hourly.filter((h) => h.hour >= RUSH_START && h.hour < RUSH_END), (h) => h.net);

  // ---------------------------------------------------------------- discounts & coupons
  const discountMap = new Map<string, DiscountRow>();
  for (const b of bills) {
    if (b.discount_amount <= 0) continue;
    const label =
      b.discount_type === "coupon" && b.coupon_code
        ? `Coupon ${b.coupon_code}`
        : b.discount_type === "percent"
          ? "Discount (% off)"
          : "Discount (₹ off)";
    const row = discountMap.get(label) ?? { label, uses: 0, amount: 0 };
    row.uses += 1;
    row.amount += b.discount_amount;
    discountMap.set(label, row);
  }
  const discountRows = [...discountMap.values()].sort((a, b) => b.amount - a.amount);

  // ---------------------------------------------------------------- last 7 days (ending on the "to" date)
  const weekStart = addDays(toDay, -6);
  const weekBills = paidBillsBetween(weekStart, addDays(toDay, 1));
  const days: DayPoint[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    const key = dayKey(d);
    const rows = weekBills.filter((b) => dayKey(new Date(b.paid_at)) === key);
    days.push({ date: key, net: sum(rows, (b) => b.subtotal - b.discount_amount), bills: rows.length });
  }
  const weekTotal = sum(days, (d) => d.net);

  // ---------------------------------------------------------------- bill-wise rows (for the CSV)
  const billRows: BillRow[] = bills.map((b) => ({
    billNo: b.bill_no,
    paidAt: b.paid_at,
    tables: b.table_numbers.split(",").join(" + "),
    section: b.section_name,
    covers: b.covers,
    gross: b.subtotal,
    discount: b.discount_amount,
    discountLabel:
      b.discount_amount > 0
        ? b.discount_type === "coupon"
          ? `Coupon ${b.coupon_code}`
          : b.discount_type === "percent"
            ? `${b.discount_value}% off`
            : "Flat discount"
        : "",
    net: b.subtotal - b.discount_amount,
    cgst: b.cgst,
    sgst: b.sgst,
    roundOff: b.round_off,
    total: b.grand_total,
    payments: paymentsByBill
      .filter((p) => p.bill_id === b.id)
      .map((p) => `${PAYMENT_LABEL[p.method]} ${(p.amount / 100).toFixed(2)}`)
      .join("; "),
  }));

  return {
    from: dayKey(fromDay),
    to: dayKey(toDay),
    summary,
    payments,
    topSellers,
    slowMovers,
    categories,
    allItems,
    sections,
    avgOccupancyMins: overallOcc === null ? null : Math.round(overallOcc),
    hourly,
    rush: { net: rushNet, percent: summary.net ? (rushNet / summary.net) * 100 : 0 },
    discounts: { rows: discountRows, total: discounts, billsWithDiscount: sum(discountRows, (r) => r.uses) },
    week: { days, total: weekTotal, average: Math.round(weekTotal / 7) },
    bills: billRows,
  };
}
