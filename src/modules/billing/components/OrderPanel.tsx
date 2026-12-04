"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { formatClock } from "@/lib/format";
import { rupees } from "../calc";
import { categoryArt, itemArt } from "../menuArt";
import { GST_RATE_EACH, type Menu, type OrderLine, type TableOrder } from "../types";

type ShowToast = (text: string, kind?: "success" | "error") => void;

/** Order entry for an occupied table (or merged group): menu on the left, running order on the right. */
export function OrderPanel({ tableId, showToast }: { tableId: number; showToast: ShowToast }) {
  const router = useRouter();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [order, setOrder] = useState<TableOrder | null>(null);
  const [category, setCategory] = useState<string>("");
  const [targetTableId, setTargetTableId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestNo = useRef(0);

  const load = useCallback(async () => {
    const [m, o] = await Promise.all([api<Menu>("/api/menu"), api<TableOrder>(`/api/tables/${tableId}/order`)]);
    if (!m.ok || !o.ok) {
      setLoadError(!m.ok ? m.message : !o.ok ? o.message : null);
      return;
    }
    setLoadError(null);
    setMenu(m.data);
    setCategory((c) => c || m.data.categories[0]?.id || "");
    setOrder(o.data);
  }, [tableId]);

  useEffect(() => {
    load();
  }, [load]);

  const target = targetTableId ?? order?.tables[0]?.id ?? tableId;
  const isGroup = (order?.tables.length ?? 0) > 1;

  // Only the newest response is applied, so fast repeated taps never show stale totals.
  async function postItems(body: Record<string, unknown>) {
    const n = ++requestNo.current;
    const r = await api<TableOrder>(`/api/tables/${tableId}/order/items`, body);
    if (n !== requestNo.current) return;
    if (r.ok) setOrder(r.data);
    else {
      showToast(r.message, "error");
      load();
    }
  }

  // Both are relative ("one more" / "one less"), so fast taps always add up correctly.
  const addItem = (menuItemId: number, tableFor: number = target) =>
    postItems({ action: "add", menuItemId, targetTableId: tableFor });
  const removeItem = (menuItemId: number, tableFor: number = target) =>
    postItems({ action: "remove", menuItemId, targetTableId: tableFor });

  async function sendToKitchen() {
    setBusy(true);
    const r = await api<{ sent: { kots: number; items: number }; order: TableOrder }>(
      `/api/tables/${tableId}/order/send`,
      {}
    );
    setBusy(false);
    if (!r.ok) return showToast(r.message, "error");
    setOrder(r.data.order);
    showToast(
      r.data.sent.items === 0
        ? "Nothing new to send"
        : `${r.data.sent.items} item${r.data.sent.items === 1 ? "" : "s"} sent to kitchen`
    );
  }

  async function generateBill() {
    setBusy(true);
    const r = await api<{ billId: number; sentItems: number }>(`/api/tables/${tableId}/bill`, {});
    if (!r.ok) {
      setBusy(false);
      return showToast(r.message, "error");
    }
    router.push(`/bill/${r.data.billId}`);
  }

  const qtyOnOrder = useMemo(() => {
    const map = new Map<number, number>();
    for (const l of order?.lines ?? []) if (l.tableId === target || !isGroup)
      map.set(l.menuItemId, (map.get(l.menuItemId) ?? 0) + l.quantity);
    return map;
  }, [order, target, isGroup]);

  if (loadError) {
    return (
      <div className="workspace-placeholder">
        <div className="workspace-title">Order unavailable</div>
        <p>{loadError}</p>
        <button className="btn btn-secondary btn-lg" onClick={load}>
          Try Again
        </button>
      </div>
    );
  }
  if (!menu || !order) {
    return (
      <div className="workspace-placeholder">
        <p className="loading">Loading menu…</p>
      </div>
    );
  }

  const pending = order.lines.filter((l) => l.status === "pending");
  const sent = order.lines.filter((l) => l.status === "sent");
  const kotGroups = groupByKot(sent);
  const estTotal = Math.round(order.subtotal * (1 + 2 * GST_RATE_EACH));
  const items = menu.items.filter((i) => i.categoryId === category);

  return (
    <div className="order-layout">
      {/* ---------- Menu */}
      <section className="menu-pane" aria-label="Menu">
        {isGroup && (
          <div className="target-picker">
            <span className="target-label">Adding to</span>
            {order.tables.map((t) => (
              <button
                key={t.id}
                className={`target-btn ${t.id === target ? "is-active" : ""}`}
                onClick={() => setTargetTableId(t.id)}
              >
                Table {t.number}
              </button>
            ))}
          </div>
        )}
        <div className="category-tabs" role="tablist">
          {menu.categories.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={c.id === category}
              className={`category-tab ${c.id === category ? "is-active" : ""}`}
              onClick={() => setCategory(c.id)}
            >
              <span className="cat-art" aria-hidden>
                {categoryArt(c.id)}
              </span>
              <span className="cat-text">
                <span className="cat-name">{c.name}</span>
                <span className="cat-count">{menu.items.filter((i) => i.categoryId === c.id).length} items</span>
              </span>
            </button>
          ))}
        </div>
        <div className="menu-grid">
          {items.map((item) => {
            const q = qtyOnOrder.get(item.id) ?? 0;
            // The minus button removes one from the not-yet-sent line for this item.
            const pendingLine = order.lines.find(
              (l) => l.menuItemId === item.id && l.status === "pending" && (l.tableId === target || !isGroup)
            );
            const catName = menu.categories.find((c) => c.id === item.categoryId)?.name ?? "";
            return (
              <div key={item.id} className={`menu-item ${q > 0 ? "has-qty" : ""}`}>
                <button className="menu-item-main" onClick={() => addItem(item.id)} aria-label={`Add ${item.name}`}>
                  <span className="menu-plate" aria-hidden>
                    <span className="plate-art">{itemArt(item.name, item.categoryId)}</span>
                  </span>
                  <span className="menu-item-cat">
                    <span className={`veg-mark ${item.isVeg ? "veg" : "nonveg"}`} aria-label={item.isVeg ? "Veg" : "Non-veg"} />
                    {catName}
                  </span>
                  <span className="menu-item-name">{item.name}</span>
                </button>
                <div className="menu-item-foot">
                  <span className="menu-item-price">{rupees(item.price)}</span>
                  <div className="menu-stepper">
                    <button
                      className="ms-btn minus"
                      disabled={!pendingLine}
                      onClick={() => removeItem(item.id)}
                      aria-label={`One less ${item.name}`}
                    >
                      −
                    </button>
                    <span key={q} className="ms-qty">
                      {q}
                    </span>
                    <button className="ms-btn plus" onClick={() => addItem(item.id)} aria-label={`One more ${item.name}`}>
                      +
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------- Running order */}
      <section className="ticket" aria-label="Current order">
        <div className="ticket-head">
          <div>
            <h2>Order</h2>
            <div className="ticket-sub">
              {order.tables.length > 1 ? `Tables ${order.tables.map((t) => t.number).join(" + ")}` : `Table ${order.tables[0]?.number}`}
            </div>
          </div>
          <span className="ticket-count">
            {order.lines.reduce((s, l) => s + l.quantity, 0)} items
          </span>
        </div>

        <div className="ticket-body">
          {order.lines.length === 0 && <p className="ticket-empty">Tap menu items to add them to this order.</p>}

          {pending.length > 0 && (
            <div className="ticket-group">
              <div className="ticket-group-head pending">Not sent yet</div>
              {pending.map((l) => (
                <div key={l.id} className="ticket-line">
                  <div className="ticket-line-name">
                    {l.name}
                    {isGroup && <span className="line-table">T{l.tableNumber}</span>}
                    <span className="ticket-line-price">{rupees(l.unitPrice * l.quantity)}</span>
                  </div>
                  <div className="qty-stepper">
                    <button className="qty-btn" onClick={() => removeItem(l.menuItemId, l.tableId)} aria-label={`One less ${l.name}`}>
                      {l.quantity === 1 ? "✕" : "−"}
                    </button>
                    <span className="qty-value">{l.quantity}</span>
                    <button className="qty-btn" onClick={() => addItem(l.menuItemId, l.tableId)} aria-label={`One more ${l.name}`}>
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {kotGroups.map((g) => (
            <div key={g.kotId} className="ticket-group">
              <div className="ticket-group-head sent">
                KOT #{g.kotId} · Sent {formatClock(g.sentAt)}
                {isGroup && ` · Table ${g.tableNumber}`}
              </div>
              {g.lines.map((l) => (
                <div key={l.id} className="ticket-line is-sent">
                  <div className="ticket-line-name">
                    <span className="sent-qty">{l.quantity} ×</span> {l.name}
                    <span className="ticket-line-price">{rupees(l.unitPrice * l.quantity)}</span>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className="ticket-foot">
          <div className="ticket-total">
            <span>Subtotal</span>
            <strong>{rupees(order.subtotal)}</strong>
          </div>
          <div className="ticket-total sub">
            <span>Approx. with 5% GST</span>
            <span>{rupees(estTotal)}</span>
          </div>
          <button
            className="btn btn-primary btn-xl btn-block"
            disabled={busy || order.pendingCount === 0}
            onClick={sendToKitchen}
          >
            Send to Kitchen{order.pendingCount > 0 ? ` (${order.pendingCount})` : ""}
          </button>
          <button
            className="btn btn-dark btn-xl btn-block"
            disabled={busy || order.lines.length === 0}
            onClick={generateBill}
          >
            {order.draftBillId ? "View Bill" : "Generate Bill"}
          </button>
        </div>
      </section>
    </div>
  );
}

function groupByKot(lines: OrderLine[]) {
  const groups: { kotId: number; sentAt: string | null; tableNumber: number; lines: OrderLine[] }[] = [];
  for (const l of lines) {
    let g = groups.find((x) => x.kotId === l.kotId);
    if (!g) {
      g = { kotId: l.kotId ?? 0, sentAt: l.sentAt, tableNumber: l.tableNumber, lines: [] };
      groups.push(g);
    }
    g.lines.push(l);
  }
  return groups.sort((a, b) => b.kotId - a.kotId); // newest ticket first
}
