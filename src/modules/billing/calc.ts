// Pure bill arithmetic, shared by server and screen. All amounts are paise.
import {
  GST_RATE_EACH,
  type BillLine,
  type Coupon,
  type Discount,
  type GuestShare,
  type SplitMode,
  type Totals,
} from "./types";

export function rupees(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise) / 100;
  return `${sign}₹${abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function computeDiscount(subtotal: number, d: Discount, coupon: Coupon | null) {
  let amount = 0;
  let label = "";
  let note: string | null = null;
  if (d.type === "flat") {
    amount = Math.round(d.value);
    label = "Discount";
  } else if (d.type === "percent") {
    amount = Math.round((subtotal * d.value) / 100);
    label = `Discount (${trimNum(d.value)}%)`;
  } else if (d.type === "coupon" && coupon) {
    label = `Coupon ${coupon.code}`;
    if (subtotal < coupon.minOrder) {
      note = `${coupon.code} needs a minimum order of ${rupees(coupon.minOrder)}.`;
    } else if (coupon.kind === "percent") {
      amount = Math.round((subtotal * coupon.value) / 100);
      label = `Coupon ${coupon.code} (${trimNum(coupon.value)}%)`;
    } else {
      amount = Math.round(coupon.value);
    }
  }
  return { amount: Math.max(0, Math.min(amount, subtotal)), label, note };
}

const trimNum = (n: number) => String(Number(n.toFixed(2)));
const gst = (taxable: number) => Math.round(taxable * GST_RATE_EACH);

export function computeTotals(lines: BillLine[], discount: Discount, coupon: Coupon | null): Totals {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const d = computeDiscount(subtotal, discount, coupon);
  const taxable = subtotal - d.amount;
  const cgst = gst(taxable);
  const sgst = gst(taxable);
  const exact = taxable + cgst + sgst;
  const grandTotal = Math.round(exact / 100) * 100; // round to the nearest rupee
  return {
    subtotal,
    discountAmount: d.amount,
    discountLabel: d.label,
    discountNote: d.note,
    taxable,
    cgst,
    sgst,
    roundOff: grandTotal - exact,
    grandTotal,
  };
}

/**
 * Works out what each guest pays. Shares always add up exactly to the grand total.
 * - even: grand total divided equally
 * - items: each guest pays for the units assigned to them, plus their share of
 *   discount and GST
 */
export function computeGuestShares(
  lines: BillLine[],
  totals: Totals,
  mode: SplitMode,
  guestCount: number,
  assignments: Record<number, number[]>
): GuestShare[] {
  if (mode === "none" || guestCount < 2) return [];

  if (mode === "even") {
    const base = Math.floor(totals.grandTotal / guestCount);
    let extra = totals.grandTotal - base * guestCount;
    return Array.from({ length: guestCount }, (_, i) => {
      const total = base + (extra-- > 0 ? 1 : 0);
      return { guestNo: i + 1, items: [], subtotal: 0, discount: 0, cgst: 0, sgst: 0, total };
    });
  }

  // Split by items
  const shares: GuestShare[] = Array.from({ length: guestCount }, (_, i) => ({
    guestNo: i + 1,
    items: [],
    subtotal: 0,
    discount: 0,
    cgst: 0,
    sgst: 0,
    total: 0,
  }));
  for (const line of lines) {
    const units = assignments[line.orderItemId] ?? [];
    for (const share of shares) {
      const qty = units.filter((g) => g === share.guestNo).length;
      if (qty > 0) {
        const amount = qty * line.unitPrice;
        share.items.push({ orderItemId: line.orderItemId, name: line.name, quantity: qty, amount });
        share.subtotal += amount;
      }
    }
  }

  const assignedSubtotal = shares.reduce((s, g) => s + g.subtotal, 0);
  const complete = assignedSubtotal === totals.subtotal;
  const exactTotals: number[] = [];
  for (const g of shares) {
    g.discount = totals.subtotal > 0 ? Math.round((totals.discountAmount * g.subtotal) / totals.subtotal) : 0;
    const taxable = g.subtotal - g.discount;
    g.cgst = gst(taxable);
    g.sgst = gst(taxable);
    exactTotals.push(taxable + g.cgst + g.sgst);
  }

  // Round each guest to the rupee; the last guest with items absorbs the
  // difference so the shares always equal the bill total.
  shares.forEach((g, i) => (g.total = Math.round(exactTotals[i] / 100) * 100));
  if (complete) {
    const lastWithItems = [...shares].reverse().find((g) => g.subtotal > 0);
    if (lastWithItems) {
      const others = shares.filter((g) => g !== lastWithItems).reduce((s, g) => s + g.total, 0);
      lastWithItems.total = totals.grandTotal - others;
    }
  }
  return shares;
}

export function countUnassigned(lines: BillLine[], assignments: Record<number, number[]>, guestCount: number) {
  let n = 0;
  for (const l of lines) {
    const units = assignments[l.orderItemId] ?? [];
    for (let i = 0; i < l.quantity; i++) {
      const g = units[i] ?? 0;
      if (g < 1 || g > guestCount) n++;
    }
  }
  return n;
}
