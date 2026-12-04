import "server-only";
import { getDb } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { setTableStatus } from "@/modules/tables/service";
import { computeGuestShares, computeTotals, countUnassigned, rupees } from "./calc";
import { findDraftBillIds, getOpenLines, getScopeTables, sendToKitchen } from "./orders";
import {
  MAX_SPLIT_GUESTS,
  type BillLine,
  type BillPayment,
  type BillView,
  type Coupon,
  type DiscountType,
  type PaymentMethod,
  type SplitMode,
} from "./types";

const nowIso = () => new Date().toISOString();

interface BillRow {
  id: number;
  bill_no: string | null;
  status: "draft" | "paid" | "cancelled";
  lead_table_id: number;
  table_numbers: string;
  section_name: string;
  discount_type: DiscountType;
  discount_value: number;
  coupon_code: string | null;
  split_mode: SplitMode;
  split_guests: number;
  created_at: string;
  paid_at: string | null;
}

function getBillRow(billId: number): BillRow {
  const row = getDb().prepare("SELECT * FROM bills WHERE id = ?").get(billId) as BillRow | undefined;
  if (!row) throw new UserError("That bill could not be found.");
  return row;
}

function getDraftRow(billId: number): BillRow {
  const row = getBillRow(billId);
  if (row.status === "paid") throw new UserError("This bill has already been paid.");
  if (row.status === "cancelled") throw new UserError("This bill is no longer open. It was combined into another bill or the table was cleared. Open the table from the floor to see its current bill.");
  return row;
}

function billTableIds(billId: number): number[] {
  return (
    getDb().prepare("SELECT table_id FROM bill_tables WHERE bill_id = ?").all(billId) as { table_id: number }[]
  ).map((r) => r.table_id);
}

function activeCoupons(): Coupon[] {
  return (
    getDb()
      .prepare("SELECT code, description, kind, value, min_order FROM coupons WHERE active = 1 ORDER BY code")
      .all() as { code: string; description: string; kind: "percent" | "flat"; value: number; min_order: number }[]
  ).map((c) => ({ code: c.code, description: c.description, kind: c.kind, value: c.value, minOrder: c.min_order }));
}

function getLines(bill: BillRow): BillLine[] {
  if (bill.status === "paid") {
    return (
      getDb()
        .prepare(
          "SELECT order_item_id, table_number, name, quantity, unit_price FROM bill_lines WHERE bill_id = ? ORDER BY id"
        )
        .all(bill.id) as { order_item_id: number; table_number: number; name: string; quantity: number; unit_price: number }[]
    ).map((r) => ({
      orderItemId: r.order_item_id,
      tableNumber: r.table_number,
      name: r.name,
      quantity: r.quantity,
      unitPrice: r.unit_price,
      amount: r.quantity * r.unit_price,
    }));
  }
  return getOpenLines(billTableIds(bill.id)).map((l) => ({
    orderItemId: l.id,
    tableNumber: l.tableNumber,
    name: l.name,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    amount: l.quantity * l.unitPrice,
  }));
}

function getAssignments(billId: number, lines: BillLine[]): Record<number, number[]> {
  const rows = getDb()
    .prepare("SELECT order_item_id, unit_index, guest_no FROM bill_assignments WHERE bill_id = ?")
    .all(billId) as { order_item_id: number; unit_index: number; guest_no: number }[];
  const map: Record<number, number[]> = {};
  for (const l of lines) map[l.orderItemId] = Array(l.quantity).fill(0);
  for (const r of rows) {
    const units = map[r.order_item_id];
    if (units && r.unit_index < units.length) units[r.unit_index] = r.guest_no;
  }
  return map;
}

// ---------------------------------------------------------------- read

export function getBill(billIdInput: unknown): BillView {
  const bill = getBillRow(Number(billIdInput));
  if (bill.status === "cancelled") throw new UserError("This bill is no longer open. It was combined into another bill or the table was cleared. Open the table from the floor to see its current bill.");
  const lines = getLines(bill);
  const coupons = activeCoupons();
  const coupon =
    bill.discount_type === "coupon" ? coupons.find((c) => c.code === bill.coupon_code) ?? null : null;
  const discount = { type: bill.discount_type, value: bill.discount_value, couponCode: bill.coupon_code };
  const totals = computeTotals(lines, discount, coupon);
  const assignments = getAssignments(bill.id, lines);
  const guests = computeGuestShares(lines, totals, bill.split_mode, bill.split_guests, assignments);
  const payments = (
    getDb()
      .prepare("SELECT guest_no, method, amount FROM bill_payments WHERE bill_id = ? ORDER BY guest_no")
      .all(bill.id) as { guest_no: number; method: PaymentMethod; amount: number }[]
  ).map((p): BillPayment => ({ guestNo: p.guest_no, method: p.method, amount: p.amount }));

  return {
    id: bill.id,
    billNo: bill.bill_no ?? `Draft ${bill.id}`,
    status: bill.status,
    tableNumbers: bill.table_numbers.split(",").map(Number),
    sectionName: bill.section_name,
    leadTableId: bill.lead_table_id,
    createdAt: bill.created_at,
    paidAt: bill.paid_at,
    lines,
    discount,
    split: { mode: bill.split_mode, guests: bill.split_guests },
    assignments,
    unassignedUnits: bill.split_mode === "items" ? countUnassigned(lines, assignments, bill.split_guests) : 0,
    totals,
    guests,
    payments,
    coupons,
  };
}

// ---------------------------------------------------------------- generate

/**
 * Creates (or refreshes) the unpaid bill for a table. Unsent items are sent to
 * the kitchen first. For merged tables, every table's order goes on one
 * combined bill, and separate bills started earlier are folded into it.
 */
export function generateBill(tableId: number): { billId: number; sentItems: number } {
  const db = getDb();
  return db.transaction(() => {
    const scope = getScopeTables(tableId);
    const ids = scope.map((t) => t.id);
    const { items: sentItems } = sendToKitchen(tableId);
    if (getOpenLines(ids).length === 0) throw new UserError("Add items to the order before generating the bill.");

    const section = db
      .prepare("SELECT s.name FROM sections s JOIN dining_tables t ON t.section_id = s.id WHERE t.id = ?")
      .get(scope[0].id) as { name: string };
    const numbers = scope.map((t) => t.number).join(",");
    const now = nowIso();

    const existing = findDraftBillIds(ids);
    let billId: number;
    if (existing.length === 0) {
      billId = Number(
        db
          .prepare(
            "INSERT INTO bills (lead_table_id, table_numbers, section_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
          )
          .run(scope[0].id, numbers, section.name, now, now).lastInsertRowid
      );
    } else {
      // Merge bills: keep the first, cancel the rest (their items now appear on the kept bill).
      [billId] = existing;
      for (const other of existing.slice(1)) {
        db.prepare("UPDATE bills SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, other);
        db.prepare("DELETE FROM bill_tables WHERE bill_id = ?").run(other);
      }
      db.prepare(
        "UPDATE bills SET lead_table_id = ?, table_numbers = ?, section_name = ?, updated_at = ? WHERE id = ?"
      ).run(scope[0].id, numbers, section.name, now, billId);
    }
    db.prepare("DELETE FROM bill_tables WHERE bill_id = ?").run(billId);
    const link = db.prepare("INSERT INTO bill_tables (bill_id, table_id) VALUES (?, ?)");
    for (const id of ids) link.run(billId, id);
    return { billId, sentItems };
  })();
}

// ---------------------------------------------------------------- discount

export function setDiscount(billIdInput: unknown, input: { type?: unknown; value?: unknown; couponCode?: unknown }) {
  const db = getDb();
  db.transaction(() => {
    const bill = getDraftRow(Number(billIdInput));
    const subtotal = getLines(bill).reduce((s, l) => s + l.amount, 0);
    const type = input.type as DiscountType;
    let value = 0;
    let code: string | null = null;

    if (type === "flat") {
      const amountRupees = Number(input.value);
      if (!Number.isFinite(amountRupees) || amountRupees <= 0) throw new UserError("Please enter a discount amount.");
      value = Math.round(amountRupees * 100);
      if (value > subtotal) throw new UserError(`The discount can't be more than the bill amount (${rupees(subtotal)}).`);
    } else if (type === "percent") {
      value = Number(input.value);
      if (!Number.isFinite(value) || value <= 0 || value > 100)
        throw new UserError("Please enter a percentage between 1 and 100.");
      value = Math.round(value * 100) / 100;
    } else if (type === "coupon") {
      code = String(input.couponCode ?? "").trim().toUpperCase();
      if (!code) throw new UserError("Please enter a coupon code.");
      const coupon = activeCoupons().find((c) => c.code === code);
      if (!coupon) throw new UserError(`Coupon code "${code}" isn't valid.`);
      if (subtotal < coupon.minOrder)
        throw new UserError(`${coupon.code} needs a minimum order of ${rupees(coupon.minOrder)}.`);
    } else if (type !== "none") {
      throw new UserError("Please choose a discount type.");
    }

    db.prepare(
      "UPDATE bills SET discount_type = ?, discount_value = ?, coupon_code = ?, updated_at = ? WHERE id = ?"
    ).run(type, value, code, nowIso(), bill.id);
  })();
}

// ---------------------------------------------------------------- split

export function setSplit(billIdInput: unknown, modeInput: unknown, guestsInput: unknown) {
  const mode = modeInput as SplitMode;
  if (!["none", "even", "items"].includes(mode)) throw new UserError("Please choose how to split the bill.");
  let guests = mode === "none" ? 1 : Number(guestsInput);
  if (mode !== "none" && (!Number.isInteger(guests) || guests < 2 || guests > MAX_SPLIT_GUESTS))
    throw new UserError(`A split needs between 2 and ${MAX_SPLIT_GUESTS} guests.`);
  if (mode === "none") guests = 1;

  const db = getDb();
  db.transaction(() => {
    const bill = getDraftRow(Number(billIdInput));
    db.prepare("UPDATE bills SET split_mode = ?, split_guests = ?, updated_at = ? WHERE id = ?").run(
      mode,
      guests,
      nowIso(),
      bill.id
    );
    db.prepare("DELETE FROM bill_assignments WHERE bill_id = ? AND guest_no > ?").run(bill.id, guests);
  })();
}

/**
 * Assigns one unit of an ordered item (or all of its units when unitIndex is
 * omitted) to a guest. Guest 0 clears the assignment.
 */
export function assignItem(billIdInput: unknown, orderItemIdInput: unknown, guestInput: unknown, unitIndexInput?: unknown) {
  const db = getDb();
  db.transaction(() => {
    const bill = getDraftRow(Number(billIdInput));
    if (bill.split_mode !== "items") throw new UserError("Choose 'Split by items' first.");
    const guest = Number(guestInput);
    if (!Number.isInteger(guest) || guest < 0 || guest > bill.split_guests)
      throw new UserError("Please choose one of the guests.");
    const line = getLines(bill).find((l) => l.orderItemId === Number(orderItemIdInput));
    if (!line) throw new UserError("That item is no longer on this bill.");

    const units =
      unitIndexInput === undefined || unitIndexInput === null
        ? Array.from({ length: line.quantity }, (_, i) => i)
        : [Number(unitIndexInput)];
    if (units.some((u) => !Number.isInteger(u) || u < 0 || u >= line.quantity))
      throw new UserError("That item is no longer on this bill.");

    const del = db.prepare("DELETE FROM bill_assignments WHERE bill_id = ? AND order_item_id = ? AND unit_index = ?");
    const ins = db.prepare(
      "INSERT INTO bill_assignments (bill_id, order_item_id, unit_index, guest_no) VALUES (?, ?, ?, ?)"
    );
    for (const u of units) {
      del.run(bill.id, line.orderItemId, u);
      if (guest > 0) ins.run(bill.id, line.orderItemId, u, guest);
    }
  })();
}

// ---------------------------------------------------------------- payment

/** Party size and seating time of a table (or its merged group), as recorded by Module 1. */
function getSeating(tableId: number): { covers: number | null; seatedAt: string | null } {
  const row = getDb()
    .prepare(
      `SELECT t.party_size, t.opened_at, g.party_size AS group_party, g.opened_at AS group_opened
         FROM dining_tables t LEFT JOIN table_groups g ON g.id = t.group_id AND g.closed_at IS NULL
        WHERE t.id = ?`
    )
    .get(tableId) as
    | { party_size: number | null; opened_at: string | null; group_party: number | null; group_opened: string | null }
    | undefined;
  if (!row) return { covers: null, seatedAt: null };
  return {
    covers: row.group_party ?? row.party_size,
    seatedAt: row.group_opened ?? row.opened_at,
  };
}

/**
 * Records payment. `methods` gives the payment method for each guest
 * (just guest 1 when the bill isn't split). The bill is frozen, the orders are
 * closed and the table moves to "Needs Cleaning".
 */
export function payBill(billIdInput: unknown, methodsInput: unknown) {
  const db = getDb();
  return db.transaction(() => {
    const bill = getDraftRow(Number(billIdInput));
    const tableIds = billTableIds(bill.id);
    const view = getBill(bill.id);
    if (view.lines.length === 0) throw new UserError("There's nothing on this bill yet.");
    if (view.split.mode === "items" && view.unassignedUnits > 0)
      throw new UserError(
        `${view.unassignedUnits} item${view.unassignedUnits === 1 ? " is" : "s are"} not assigned to a guest yet.`
      );

    const methods = (methodsInput && typeof methodsInput === "object" ? methodsInput : {}) as Record<string, unknown>;
    const valid = (m: unknown): m is PaymentMethod => m === "cash" || m === "card" || m === "upi";

    const dues =
      view.guests.length > 0
        ? view.guests.filter((g) => g.total > 0).map((g) => ({ guestNo: g.guestNo, amount: g.total }))
        : [{ guestNo: 1, amount: view.totals.grandTotal }];
    for (const d of dues) {
      if (!valid(methods[d.guestNo]))
        throw new UserError(
          dues.length > 1 ? `Choose how Guest ${d.guestNo} is paying.` : "Choose how the bill is being paid."
        );
    }

    const now = nowIso();
    const year = new Date().getFullYear();
    const paidCount = (db.prepare("SELECT COUNT(*) AS n FROM bills WHERE status = 'paid'").get() as { n: number }).n;
    const billNo = `SJ/${year}/${String(paidCount + 1).padStart(5, "0")}`;

    // Freeze the bill lines exactly as charged.
    const insLine = db.prepare(
      "INSERT INTO bill_lines (bill_id, order_item_id, table_number, name, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?)"
    );
    for (const l of view.lines) insLine.run(bill.id, l.orderItemId, l.tableNumber, l.name, l.quantity, l.unitPrice);

    const insPay = db.prepare(
      "INSERT INTO bill_payments (bill_id, guest_no, method, amount, created_at) VALUES (?, ?, ?, ?, ?)"
    );
    for (const d of dues) insPay.run(bill.id, d.guestNo, methods[d.guestNo] as PaymentMethod, d.amount, now);

    // For reports: guest count (covers) and when the party was seated, read from
    // Module 1 before the table is released below.
    const seating = getSeating(bill.lead_table_id);

    const t = view.totals;
    db.prepare(
      `UPDATE bills SET status = 'paid', bill_no = ?, subtotal = ?, discount_amount = ?, cgst = ?, sgst = ?,
              round_off = ?, grand_total = ?, covers = ?, seated_at = ?, paid_at = ?, updated_at = ? WHERE id = ?`
    ).run(
      billNo, t.subtotal, t.discountAmount, t.cgst, t.sgst, t.roundOff, t.grandTotal,
      seating.covers, seating.seatedAt, now, now, bill.id
    );

    if (tableIds.length > 0) {
      const ph = tableIds.map(() => "?").join(",");
      db.prepare(
        `UPDATE orders SET status = 'paid', bill_id = ?, closed_at = ? WHERE status = 'open' AND table_id IN (${ph})`
      ).run(bill.id, now, ...tableIds);
    }

    // Module 1: paid tables move to Needs Cleaning (a merged group is released together).
    for (const id of tableIds) {
      const row = db.prepare("SELECT status FROM dining_tables WHERE id = ?").get(id) as { status: string };
      if (row.status === "occupied") setTableStatus(id, "cleaning");
    }
    return { billNo };
  })();
}
