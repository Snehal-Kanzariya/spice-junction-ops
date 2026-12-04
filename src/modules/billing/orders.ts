import "server-only";
import { getDb } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { Menu, OrderLine, TableOrder } from "./types";

/*
 * Orders: the menu, adding items to a table, and sending them to the kitchen.
 * This file only depends on the database, so Module 1 can call its lifecycle
 * handlers (bottom of file) without creating a circular import.
 */

const nowIso = () => new Date().toISOString();

interface ScopeTable {
  id: number;
  number: number;
  status: string;
  group_id: number | null;
}

// ---------------------------------------------------------------- menu

export function getMenu(): Menu {
  const db = getDb();
  const categories = db
    .prepare("SELECT id, name FROM menu_categories ORDER BY sort_order")
    .all() as Menu["categories"];
  const items = (
    db
      .prepare(
        "SELECT id, category_id, name, price, is_veg FROM menu_items WHERE active = 1 ORDER BY sort_order"
      )
      .all() as { id: number; category_id: string; name: string; price: number; is_veg: number }[]
  ).map((r) => ({ id: r.id, categoryId: r.category_id, name: r.name, price: r.price, isVeg: !!r.is_veg }));
  return { categories, items };
}

// ---------------------------------------------------------------- scope

/** The table, or every table of its merged group, that share one order screen and bill. */
export function getScopeTables(tableId: number): ScopeTable[] {
  const db = getDb();
  const t = db
    .prepare("SELECT id, number, status, group_id FROM dining_tables WHERE id = ?")
    .get(tableId) as ScopeTable | undefined;
  if (!t) throw new UserError("That table could not be found.");
  if (t.status !== "occupied")
    throw new UserError(`Table ${t.number} isn't open right now. Open it from the floor first.`);
  if (!t.group_id) return [t];
  return db
    .prepare("SELECT id, number, status, group_id FROM dining_tables WHERE group_id = ? ORDER BY number")
    .all(t.group_id) as ScopeTable[];
}

const placeholders = (n: number) => Array(n).fill("?").join(",");

interface LineRow {
  id: number;
  table_id: number;
  table_number: number;
  menu_item_id: number;
  name: string;
  unit_price: number;
  quantity: number;
  status: "pending" | "sent";
  kot_id: number | null;
  sent_at: string | null;
}

/** All items on the open orders of the given tables. */
export function getOpenLines(tableIds: number[]): OrderLine[] {
  if (tableIds.length === 0) return [];
  const rows = getDb()
    .prepare(
      `SELECT oi.id, o.table_id, t.number AS table_number, oi.menu_item_id, oi.name, oi.unit_price,
              oi.quantity, oi.status, oi.kot_id, oi.sent_at
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN dining_tables t ON t.id = o.table_id
        WHERE o.status = 'open' AND o.table_id IN (${placeholders(tableIds.length)})
        ORDER BY t.number, oi.id`
    )
    .all(...tableIds) as LineRow[];
  return rows.map((r) => ({
    id: r.id,
    tableId: r.table_id,
    tableNumber: r.table_number,
    menuItemId: r.menu_item_id,
    name: r.name,
    unitPrice: r.unit_price,
    quantity: r.quantity,
    status: r.status,
    kotId: r.kot_id,
    sentAt: r.sent_at,
  }));
}

export function findDraftBillIds(tableIds: number[]): number[] {
  if (tableIds.length === 0) return [];
  return (
    getDb()
      .prepare(
        `SELECT DISTINCT b.id FROM bills b JOIN bill_tables bt ON bt.bill_id = b.id
          WHERE b.status = 'draft' AND bt.table_id IN (${placeholders(tableIds.length)}) ORDER BY b.id`
      )
      .all(...tableIds) as { id: number }[]
  ).map((r) => r.id);
}

function getOrCreateOpenOrder(tableId: number): number {
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM orders WHERE table_id = ? AND status = 'open' ORDER BY id LIMIT 1")
    .get(tableId) as { id: number } | undefined;
  if (existing) return existing.id;
  return Number(
    db.prepare("INSERT INTO orders (table_id, status, created_at) VALUES (?, 'open', ?)").run(tableId, nowIso())
      .lastInsertRowid
  );
}

// ---------------------------------------------------------------- order screen

export function getTableOrder(tableId: number): TableOrder {
  const scope = getScopeTables(tableId);
  const ids = scope.map((t) => t.id);
  const lines = getOpenLines(ids);
  return {
    tables: scope.map((t) => ({ id: t.id, number: t.number })),
    lines,
    pendingCount: lines.filter((l) => l.status === "pending").reduce((s, l) => s + l.quantity, 0),
    subtotal: lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0),
    draftBillId: findDraftBillIds(ids)[0] ?? null,
  };
}

/** Adds one of a menu item to a table's order (or to a specific table of a merged group). */
export function addItem(tableId: number, menuItemIdInput: unknown, targetTableIdInput?: unknown) {
  const db = getDb();
  db.transaction(() => {
    const scope = getScopeTables(tableId);
    const targetId = targetTableIdInput ? Number(targetTableIdInput) : scope[0].id;
    if (!scope.some((t) => t.id === targetId)) throw new UserError("Please choose one of this party's tables.");

    const item = db
      .prepare("SELECT id, name, price FROM menu_items WHERE id = ? AND active = 1")
      .get(Number(menuItemIdInput)) as { id: number; name: string; price: number } | undefined;
    if (!item) throw new UserError("That menu item isn't available.");

    const orderId = getOrCreateOpenOrder(targetId);
    const pending = db
      .prepare(
        "SELECT id FROM order_items WHERE order_id = ? AND menu_item_id = ? AND status = 'pending' AND unit_price = ?"
      )
      .get(orderId, item.id, item.price) as { id: number } | undefined;
    if (pending) {
      db.prepare("UPDATE order_items SET quantity = quantity + 1 WHERE id = ?").run(pending.id);
    } else {
      db.prepare(
        "INSERT INTO order_items (order_id, menu_item_id, name, unit_price, quantity, status, created_at) VALUES (?, ?, ?, ?, 1, 'pending', ?)"
      ).run(orderId, item.id, item.name, item.price, nowIso());
    }
  })();
}

/**
 * Removes one of a menu item from the not-yet-sent part of a table's order.
 * Relative (like addItem), so quick repeated taps never overwrite each other.
 */
export function removeOne(tableId: number, menuItemIdInput: unknown, targetTableIdInput?: unknown) {
  const db = getDb();
  db.transaction(() => {
    const scope = getScopeTables(tableId);
    const targetId = targetTableIdInput ? Number(targetTableIdInput) : scope[0].id;
    if (!scope.some((t) => t.id === targetId)) throw new UserError("Please choose one of this party's tables.");
    const line = db
      .prepare(
        `SELECT oi.id, oi.quantity FROM order_items oi JOIN orders o ON o.id = oi.order_id
          WHERE o.table_id = ? AND o.status = 'open' AND oi.menu_item_id = ? AND oi.status = 'pending'
          ORDER BY oi.id DESC LIMIT 1`
      )
      .get(targetId, Number(menuItemIdInput)) as { id: number; quantity: number } | undefined;
    if (!line) return; // nothing unsent to remove; items already sent stay on the order
    if (line.quantity <= 1) db.prepare("DELETE FROM order_items WHERE id = ?").run(line.id);
    else db.prepare("UPDATE order_items SET quantity = quantity - 1 WHERE id = ?").run(line.id);
  })();
}

/** Changes the quantity of an item not yet sent to the kitchen. Zero removes it. */
export function setItemQuantity(tableId: number, orderItemIdInput: unknown, quantityInput: unknown) {
  const quantity = Number(quantityInput);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 99)
    throw new UserError("Please choose a quantity between 0 and 99.");
  const db = getDb();
  db.transaction(() => {
    const scope = getScopeTables(tableId);
    const line = getOpenLines(scope.map((t) => t.id)).find((l) => l.id === Number(orderItemIdInput));
    if (!line) throw new UserError("That item is no longer on this order.");
    if (line.status === "sent")
      throw new UserError(`${line.name} has already been sent to the kitchen and can't be changed here.`);
    if (quantity === 0) db.prepare("DELETE FROM order_items WHERE id = ?").run(line.id);
    else db.prepare("UPDATE order_items SET quantity = ? WHERE id = ?").run(quantity, line.id);
  })();
}

/** Records all pending items as sent to the kitchen: one KOT per table. */
export function sendToKitchen(tableId: number): { kots: number; items: number } {
  const db = getDb();
  return db.transaction(() => {
    const scope = getScopeTables(tableId);
    const now = nowIso();
    let kots = 0;
    let items = 0;
    for (const t of scope) {
      const orders = db
        .prepare("SELECT id FROM orders WHERE table_id = ? AND status = 'open'")
        .all(t.id) as { id: number }[];
      for (const o of orders) {
        const pending = db
          .prepare("SELECT id, quantity FROM order_items WHERE order_id = ? AND status = 'pending'")
          .all(o.id) as { id: number; quantity: number }[];
        if (pending.length === 0) continue;
        const kotId = Number(
          db.prepare("INSERT INTO kots (order_id, table_id, created_at) VALUES (?, ?, ?)").run(o.id, t.id, now)
            .lastInsertRowid
        );
        db.prepare(
          "UPDATE order_items SET status = 'sent', kot_id = ?, sent_at = ? WHERE order_id = ? AND status = 'pending'"
        ).run(kotId, now, o.id);
        kots++;
        items += pending.reduce((s, p) => s + p.quantity, 0);
      }
    }
    return { kots, items };
  })();
}

// ---------------------------------------------------------------- table lifecycle (called by Module 1)

/** Tables were cleared without payment: cancel their open orders and detach unpaid bills. */
export function handleTablesReleased(tableIds: number[]) {
  if (tableIds.length === 0) return;
  const db = getDb();
  const ph = placeholders(tableIds.length);
  const now = nowIso();
  db.prepare(
    `UPDATE orders SET status = 'cancelled', closed_at = ? WHERE status = 'open' AND table_id IN (${ph})`
  ).run(now, ...tableIds);
  const billIds = findDraftBillIds(tableIds);
  db.prepare(`DELETE FROM bill_tables WHERE table_id IN (${ph}) AND bill_id IN (SELECT id FROM bills WHERE status = 'draft')`).run(
    ...tableIds
  );
  for (const id of billIds) {
    const left = (db.prepare("SELECT COUNT(*) AS n FROM bill_tables WHERE bill_id = ?").get(id) as { n: number }).n;
    if (left === 0) db.prepare("UPDATE bills SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, id);
  }
}

/** A merged group was separated: the lead table keeps the whole party's orders. */
export function handleGroupSplit(leadTableId: number, releasedTableIds: number[]) {
  if (releasedTableIds.length === 0) return;
  const db = getDb();
  const ph = placeholders(releasedTableIds.length);
  db.prepare(`UPDATE orders SET table_id = ? WHERE status = 'open' AND table_id IN (${ph})`).run(
    leadTableId,
    ...releasedTableIds
  );
  db.prepare(
    `DELETE FROM bill_tables WHERE table_id IN (${ph}) AND bill_id IN (SELECT id FROM bills WHERE status = 'draft')`
  ).run(...releasedTableIds);
}
