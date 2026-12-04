"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client-api";
import { formatClock } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { rupees } from "../calc";
import { BillLinesTable } from "./BillLinesTable";
import {
  MAX_SPLIT_GUESTS,
  PAYMENT_LABEL,
  type BillView,
  type DiscountType,
  type PaymentMethod,
  type SplitMode,
} from "../types";

const METHODS: PaymentMethod[] = ["cash", "card", "upi"];

export function BillScreen({ billId }: { billId: number }) {
  const toast = useToast();
  const [bill, setBill] = useState<BillView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [methods, setMethods] = useState<Record<number, PaymentMethod>>({});
  const requestNo = useRef(0);

  const load = useCallback(async () => {
    const r = await api<BillView>(`/api/bills/${billId}`);
    if (r.ok) {
      setBill(r.data);
      setError(null);
    } else setError(r.message);
  }, [billId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Sends a change and shows the recalculated bill. Returns true on success. */
  async function update(path: string, body: unknown, success?: string) {
    const n = ++requestNo.current;
    setBusy(true);
    const r = await api<BillView>(`/api/bills/${billId}/${path}`, body);
    if (n === requestNo.current) setBusy(false);
    if (!r.ok) {
      toast.show(r.message, "error");
      return false;
    }
    if (n === requestNo.current) setBill(r.data);
    if (success) toast.show(success);
    return true;
  }

  if (!bill) {
    return (
      <div className="message-page">
        {error ? (
          <>
            <h1>Bill unavailable</h1>
            <p>{error}</p>
            <div className="message-actions">
              <Link href="/floor" className="btn btn-primary btn-lg">
                Back to Floor
              </Link>
            </div>
          </>
        ) : (
          <p className="loading">Loading bill…</p>
        )}
      </div>
    );
  }

  const paid = bill.status === "paid";
  const title = bill.tableNumbers.length > 1 ? `Tables ${bill.tableNumbers.join(" + ")}` : `Table ${bill.tableNumbers[0]}`;

  return (
    <div className="bill-screen">
      <div className="detail-top">
        {paid ? (
          <Link href="/floor" className="btn btn-secondary btn-lg">
            ← Floor
          </Link>
        ) : (
          <Link href={`/table/${bill.leadTableId}`} className="btn btn-secondary btn-lg">
            ← Order
          </Link>
        )}
        <div className="detail-heading">
          <h1>Bill · {title}</h1>
          <div className="detail-sub">
            {bill.sectionName} ·{" "}
            <span className={`status-pill ${paid ? "status-free" : "status-occupied"}`}>{paid ? "Paid" : "Unpaid"}</span>
            {paid && <span>· {bill.billNo}</span>}
            {bill.tableNumbers.length > 1 && <span>· Combined bill</span>}
          </div>
        </div>
        <Link href={`/bill/${bill.id}/invoice`} className="btn btn-dark btn-lg print-btn">
          {paid ? "Print Invoice" : "Print Bill"}
        </Link>
      </div>

      <div className="bill-layout">
        <section className="card bill-card">
          <BillLinesTable lines={bill.lines} totals={bill.totals} multiTable={bill.tableNumbers.length > 1} />
          {bill.totals.discountNote && <p className="warn-note">{bill.totals.discountNote}</p>}
        </section>

        <div className="bill-side">
          {paid ? (
            <PaidPanel bill={bill} />
          ) : (
            <>
              <DiscountCard bill={bill} busy={busy} update={update} />
              <SplitCard bill={bill} busy={busy} update={update} />
              <PaymentCard
                bill={bill}
                busy={busy}
                methods={methods}
                setMethod={(g, m) => setMethods((x) => ({ ...x, [g]: m }))}
                onPay={() => update("pay", { methods }, "Bill paid. Table marked for cleaning.")}
              />
            </>
          )}
        </div>
      </div>
      {toast.node}
    </div>
  );
}

type Update = (path: string, body: unknown, success?: string) => Promise<boolean>;

// ---------------------------------------------------------------- discount

function DiscountCard({ bill, busy, update }: { bill: BillView; busy: boolean; update: Update }) {
  const [mode, setMode] = useState<DiscountType>(bill.discount.type);
  const [amount, setAmount] = useState(
    bill.discount.type === "flat" ? String(bill.discount.value / 100) : bill.discount.type === "percent" ? String(bill.discount.value) : ""
  );
  const [code, setCode] = useState(bill.discount.couponCode ?? "");

  const choose = (m: DiscountType) => {
    setMode(m);
    setAmount("");
    if (m === "none" && bill.discount.type !== "none") update("discount", { type: "none" }, "Discount removed");
  };
  const apply = () => update("discount", { type: mode, value: Number(amount) }, "Discount applied");
  const applyCoupon = (c: string) => update("discount", { type: "coupon", couponCode: c }, `Coupon ${c.toUpperCase()} applied`).then((ok) => ok && setCode(c.toUpperCase()));

  const options: [DiscountType, string][] = [
    ["none", "None"],
    ["flat", "₹ Amount"],
    ["percent", "% Off"],
    ["coupon", "Coupon"],
  ];

  return (
    <section className="card">
      <h2 className="card-title">Discount</h2>
      <div className="segmented">
        {options.map(([m, label]) => (
          <button key={m} className={`seg-btn ${mode === m ? "is-active" : ""}`} onClick={() => choose(m)} disabled={busy}>
            {label}
          </button>
        ))}
      </div>

      {(mode === "flat" || mode === "percent") && (
        <div className="input-row">
          <label className="big-input">
            <span className="input-affix">{mode === "flat" ? "₹" : "%"}</span>
            <input
              inputMode="decimal"
              value={amount}
              placeholder={mode === "flat" ? "Amount" : "Percent"}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && apply()}
            />
          </label>
          <button className="btn btn-dark btn-lg" disabled={busy || !amount} onClick={apply}>
            Apply
          </button>
        </div>
      )}

      {mode === "coupon" && (
        <>
          <div className="coupon-list">
            {bill.coupons.map((c) => (
              <button
                key={c.code}
                className={`coupon ${bill.discount.couponCode === c.code ? "is-active" : ""}`}
                onClick={() => applyCoupon(c.code)}
                disabled={busy}
              >
                <span className="coupon-code">{c.code}</span>
                <span className="coupon-desc">{c.description}</span>
              </button>
            ))}
          </div>
          <div className="input-row">
            <label className="big-input">
              <input
                value={code}
                placeholder="Enter coupon code"
                autoCapitalize="characters"
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === "Enter" && code && applyCoupon(code)}
              />
            </label>
            <button className="btn btn-dark btn-lg" disabled={busy || !code} onClick={() => applyCoupon(code)}>
              Apply
            </button>
          </div>
        </>
      )}

      {bill.totals.discountAmount > 0 && (
        <p className="applied-note">
          {bill.totals.discountLabel}: −{rupees(bill.totals.discountAmount)}
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- split

function SplitCard({ bill, busy, update }: { bill: BillView; busy: boolean; update: Update }) {
  const { mode, guests } = bill.split;
  const setSplit = (m: SplitMode, g: number) => update("split", { mode: m, guests: g });
  const nextGuests = mode === "none" ? 2 : guests;

  const options: [SplitMode, string][] = [
    ["none", "No Split"],
    ["even", "Split Evenly"],
    ["items", "Split by Items"],
  ];

  return (
    <section className="card">
      <h2 className="card-title">Split Bill</h2>
      <div className="segmented">
        {options.map(([m, label]) => (
          <button
            key={m}
            className={`seg-btn ${mode === m ? "is-active" : ""}`}
            disabled={busy}
            onClick={() => m !== mode && setSplit(m, nextGuests)}
          >
            {label}
          </button>
        ))}
      </div>

      {mode !== "none" && (
        <div className="guest-stepper">
          <span>Guests</span>
          <button className="btn btn-secondary qty-big" disabled={busy || guests <= 2} onClick={() => setSplit(mode, guests - 1)}>
            −
          </button>
          <strong>{guests}</strong>
          <button
            className="btn btn-secondary qty-big"
            disabled={busy || guests >= MAX_SPLIT_GUESTS}
            onClick={() => setSplit(mode, guests + 1)}
          >
            +
          </button>
        </div>
      )}

      {mode === "items" && <ItemAssigner bill={bill} busy={busy} update={update} />}

      {mode !== "none" && (
        <div className="guest-totals">
          {bill.guests.map((g) => (
            <div key={g.guestNo} className="guest-total">
              <div className="guest-total-head">
                <span className={`guest-chip g${((g.guestNo - 1) % 8) + 1}`}>Guest {g.guestNo}</span>
                <strong>{rupees(g.total)}</strong>
              </div>
              {mode === "items" && (
                <div className="guest-total-items">
                  {g.items.length === 0
                    ? "No items yet"
                    : g.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ItemAssigner({ bill, busy, update }: { bill: BillView; busy: boolean; update: Update }) {
  const guests = Array.from({ length: bill.split.guests }, (_, i) => i + 1);
  const multi = bill.tableNumbers.length > 1;

  return (
    <div className="assigner">
      {bill.unassignedUnits > 0 ? (
        <p className="warn-note">
          {bill.unassignedUnits} item{bill.unassignedUnits === 1 ? "" : "s"} still to assign. Tap a guest number for each item.
        </p>
      ) : (
        <p className="ok-note">Every item is assigned.</p>
      )}
      {bill.lines.map((l) => {
        const units = bill.assignments[l.orderItemId] ?? [];
        const allSame = units.length > 0 && units.every((g) => g === units[0]) ? units[0] : 0;
        return (
          <div key={l.orderItemId} className="assign-item">
            <div className="assign-name">
              {l.name}
              {multi && <span className="line-table">T{l.tableNumber}</span>}
              <span className="assign-meta">
                {l.quantity} × {rupees(l.unitPrice)}
              </span>
            </div>
            <div className="assign-row">
              <span className="assign-label">{l.quantity > 1 ? "All to" : "Guest"}</span>
              <GuestButtons
                guests={guests}
                selected={allSame}
                disabled={busy}
                onPick={(g) => update("assign", { orderItemId: l.orderItemId, guestNo: g === allSame ? 0 : g })}
              />
            </div>
            {l.quantity > 1 &&
              units.map((g, i) => (
                <div key={i} className="assign-row unit">
                  <span className="assign-label">
                    {i + 1} of {l.quantity}
                  </span>
                  <GuestButtons
                    guests={guests}
                    selected={g}
                    disabled={busy}
                    onPick={(pick) =>
                      update("assign", { orderItemId: l.orderItemId, unitIndex: i, guestNo: pick === g ? 0 : pick })
                    }
                  />
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}

function GuestButtons({
  guests,
  selected,
  disabled,
  onPick,
}: {
  guests: number[];
  selected: number;
  disabled: boolean;
  onPick: (g: number) => void;
}) {
  return (
    <div className="guest-buttons">
      {guests.map((g) => (
        <button
          key={g}
          className={`guest-btn g${((g - 1) % 8) + 1} ${selected === g ? "is-active" : ""}`}
          disabled={disabled}
          onClick={() => onPick(g)}
          aria-label={`Guest ${g}`}
        >
          {g}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- payment

function PaymentCard({
  bill,
  busy,
  methods,
  setMethod,
  onPay,
}: {
  bill: BillView;
  busy: boolean;
  methods: Record<number, PaymentMethod>;
  setMethod: (guestNo: number, m: PaymentMethod) => void;
  onPay: () => void;
}) {
  const dues =
    bill.guests.length > 0
      ? bill.guests.filter((g) => g.total > 0).map((g) => ({ guestNo: g.guestNo, amount: g.total }))
      : [{ guestNo: 1, amount: bill.totals.grandTotal }];
  const split = bill.guests.length > 0;
  const ready = dues.every((d) => methods[d.guestNo]) && bill.unassignedUnits === 0;

  return (
    <section className="card">
      <h2 className="card-title">Payment</h2>
      {dues.map((d) => (
        <div key={d.guestNo} className="pay-row">
          <div className="pay-who">
            {split ? <span className={`guest-chip g${((d.guestNo - 1) % 8) + 1}`}>Guest {d.guestNo}</span> : <span>Full bill</span>}
            <strong>{rupees(d.amount)}</strong>
          </div>
          <div className="segmented">
            {METHODS.map((m) => (
              <button
                key={m}
                className={`seg-btn pay-method ${methods[d.guestNo] === m ? "is-active" : ""}`}
                onClick={() => setMethod(d.guestNo, m)}
              >
                <PayIcon method={m} />
                {PAYMENT_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button className="btn btn-free btn-xl btn-block" disabled={busy || !ready} onClick={onPay}>
        Mark as Paid · {rupees(bill.totals.grandTotal)}
      </button>
      {!ready && (
        <p className="hint-note">
          {bill.unassignedUnits > 0
            ? "Assign every item to a guest first."
            : split
              ? "Choose how each guest is paying."
              : "Choose Cash, Card or UPI."}
        </p>
      )}
    </section>
  );
}

function PayIcon({ method }: { method: PaymentMethod }) {
  const p = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (method === "cash")
    return (
      <svg {...p}>
        <rect x="2.5" y="6" width="19" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.6" />
      </svg>
    );
  if (method === "card")
    return (
      <svg {...p}>
        <rect x="2.5" y="5" width="19" height="14" rx="2" />
        <path d="M2.5 10h19M6 15h4" />
      </svg>
    );
  return (
    <svg {...p}>
      <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" />
    </svg>
  );
}

function PaidPanel({ bill }: { bill: BillView }) {
  return (
    <section className="card paid-card">
      <div className="paid-badge">Paid</div>
      <p className="paid-line">
        {bill.billNo} · {formatClock(bill.paidAt)}
      </p>
      <div className="paid-list">
        {bill.payments.map((p) => (
          <div key={p.guestNo} className="paid-row">
            <span>{bill.payments.length > 1 ? `Guest ${p.guestNo}` : "Full bill"}</span>
            <span>{PAYMENT_LABEL[p.method]}</span>
            <strong>{rupees(p.amount)}</strong>
          </div>
        ))}
      </div>
      <p className="ok-note">The table has been marked for cleaning.</p>
      <div className="paid-actions">
        <Link href={`/bill/${bill.id}/invoice`} className="btn btn-dark btn-xl">
          Print Invoice
        </Link>
        {bill.split.mode !== "none" &&
          bill.payments.map((p) => (
            <Link key={p.guestNo} href={`/bill/${bill.id}/invoice?guest=${p.guestNo}`} className="btn btn-secondary btn-lg">
              Guest {p.guestNo} Receipt
            </Link>
          ))}
        <Link href="/floor" className="btn btn-primary btn-xl">
          Back to Floor
        </Link>
      </div>
    </section>
  );
}
