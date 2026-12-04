// Shared types for the Billing & POS module. Money is always in paise (integer).

export interface MenuCategory {
  id: string;
  name: string;
}

export interface MenuItem {
  id: number;
  categoryId: string;
  name: string;
  price: number;
  isVeg: boolean;
}

export interface Menu {
  categories: MenuCategory[];
  items: MenuItem[];
}

export type OrderItemStatus = "pending" | "sent";

export interface OrderLine {
  id: number;
  tableId: number;
  tableNumber: number;
  menuItemId: number;
  name: string;
  unitPrice: number;
  quantity: number;
  status: OrderItemStatus;
  kotId: number | null;
  sentAt: string | null;
}

/** Everything ordered so far by a table (or by all tables of a merged group). */
export interface TableOrder {
  tables: { id: number; number: number }[];
  lines: OrderLine[];
  pendingCount: number;
  subtotal: number;
  draftBillId: number | null;
}

export type DiscountType = "none" | "flat" | "percent" | "coupon";
export type SplitMode = "none" | "even" | "items";
export type PaymentMethod = "cash" | "card" | "upi";
export type BillStatus = "draft" | "paid" | "cancelled";

export const PAYMENT_LABEL: Record<PaymentMethod, string> = { cash: "Cash", card: "Card", upi: "UPI" };

export interface Coupon {
  code: string;
  description: string;
  kind: "percent" | "flat";
  value: number;
  minOrder: number;
}

export interface BillLine {
  orderItemId: number;
  tableNumber: number;
  name: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface Discount {
  type: DiscountType;
  value: number; // rupees-in-paise for flat, percent for percent
  couponCode: string | null;
}

export interface Totals {
  subtotal: number;
  discountAmount: number;
  discountLabel: string;
  discountNote: string | null; // e.g. coupon minimum not met
  taxable: number;
  cgst: number;
  sgst: number;
  roundOff: number;
  grandTotal: number;
}

export interface GuestShare {
  guestNo: number;
  items: { orderItemId: number; name: string; quantity: number; amount: number }[];
  subtotal: number;
  discount: number;
  cgst: number;
  sgst: number;
  total: number;
}

export interface BillPayment {
  guestNo: number;
  method: PaymentMethod;
  amount: number;
}

export interface BillView {
  id: number;
  billNo: string;
  status: BillStatus;
  tableNumbers: number[];
  sectionName: string;
  leadTableId: number;
  createdAt: string;
  paidAt: string | null;
  lines: BillLine[];
  discount: Discount;
  split: { mode: SplitMode; guests: number };
  /** assignments[orderItemId][unitIndex] = guest number, or 0 if not yet assigned */
  assignments: Record<number, number[]>;
  unassignedUnits: number;
  totals: Totals;
  guests: GuestShare[];
  payments: BillPayment[];
  coupons: Coupon[];
}

export const GST_RATE_EACH = 0.025; // 2.5% CGST + 2.5% SGST
export const MAX_SPLIT_GUESTS = 20;
