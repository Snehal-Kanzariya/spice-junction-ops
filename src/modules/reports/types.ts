// Shared types for the Reporting module. Money is in paise (₹1 = 100).
import type { PaymentMethod } from "@/modules/billing/types";

export interface DaySummary {
  gross: number; // item sales before discount
  discounts: number;
  net: number; // after discount, before tax
  cgst: number;
  sgst: number;
  roundOff: number;
  grandTotal: number; // collected: net + CGST + SGST + round off
  bills: number;
  covers: number;
  avgBill: number;
  avgPerGuest: number;
}

export interface PaymentRow {
  method: PaymentMethod;
  label: string;
  amount: number;
  bills: number;
  percent: number;
}

export interface ItemRow {
  name: string;
  category: string;
  quantity: number;
  revenue: number;
}

export interface CategoryRow {
  name: string;
  quantity: number;
  revenue: number;
}

export interface SectionRow {
  name: string;
  net: number;
  bills: number;
  covers: number;
  tables: number;
  tablesTurned: number;
  turnsPerTable: number;
  avgOccupancyMins: number | null;
}

export interface HourRow {
  hour: number; // 0-23, local time
  net: number;
  bills: number;
}

export interface DiscountRow {
  label: string;
  uses: number;
  amount: number;
}

export interface DayPoint {
  date: string; // YYYY-MM-DD
  net: number;
  bills: number;
}

export interface BillRow {
  billNo: string;
  paidAt: string;
  tables: string;
  section: string;
  covers: number | null;
  gross: number;
  discount: number;
  discountLabel: string;
  net: number;
  cgst: number;
  sgst: number;
  roundOff: number;
  total: number;
  payments: string;
}

export interface Report {
  from: string;
  to: string;
  summary: DaySummary;
  payments: PaymentRow[];
  topSellers: ItemRow[];
  slowMovers: ItemRow[];
  categories: CategoryRow[];
  allItems: ItemRow[];
  sections: SectionRow[];
  avgOccupancyMins: number | null;
  hourly: HourRow[];
  rush: { net: number; percent: number };
  discounts: { rows: DiscountRow[]; total: number; billsWithDiscount: number };
  week: { days: DayPoint[]; total: number; average: number };
  bills: BillRow[];
}

/** Items that sold this many units or fewer count as slow movers. */
export const SLOW_MOVER_MAX = 2;
/** The evening rush highlighted on the hourly chart: 7 PM to 10 PM. */
export const RUSH_START = 19;
export const RUSH_END = 22;
