// Builds the day-end CSV in the browser (no server or outside service involved).
import { RESTAURANT } from "@/lib/restaurant";
import { periodLabel } from "./format";
import type { Report } from "./types";

const money = (paise: number) => (paise / 100).toFixed(2);

function cell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const row = (...cells: (string | number | null | undefined)[]) => cells.map(cell).join(",");

export function buildCsv(r: Report): string {
  const s = r.summary;
  const lines: string[] = [
    row(`${RESTAURANT.name} - Sales Report`),
    row("Period", periodLabel(r.from, r.to)),
    "",
    row("DAY-END SUMMARY", "Amount (Rs.)"),
    row("Gross sales (before discount)", money(s.gross)),
    row("Discounts", money(s.discounts)),
    row("Net sales (before tax)", money(s.net)),
    row("CGST collected", money(s.cgst)),
    row("SGST collected", money(s.sgst)),
    row("Round off", money(s.roundOff)),
    row("Grand total collected", money(s.grandTotal)),
    row("Bills settled", s.bills),
    row("Covers (guests)", s.covers),
    row("Average bill", money(s.avgBill)),
    row("Average spend per guest", money(s.avgPerGuest)),
    "",
    row("PAYMENT MODES", "Amount (Rs.)", "Bills", "Share of total"),
    ...r.payments.map((p) => row(p.label, money(p.amount), p.bills, `${p.percent.toFixed(1)}%`)),
    "",
    row("BILL-WISE"),
    row(
      "Invoice No.", "Date", "Time paid", "Table(s)", "Section", "Covers", "Gross (Rs.)", "Discount (Rs.)",
      "Discount type", "Net (Rs.)", "CGST (Rs.)", "SGST (Rs.)", "Round off (Rs.)", "Total (Rs.)", "Paid by"
    ),
    ...r.bills.map((b) => {
      const d = new Date(b.paidAt);
      return row(
        b.billNo,
        d.toLocaleDateString("en-IN"),
        d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }),
        b.tables,
        b.section,
        b.covers,
        money(b.gross),
        money(b.discount),
        b.discountLabel,
        money(b.net),
        money(b.cgst),
        money(b.sgst),
        money(b.roundOff),
        money(b.total),
        b.payments
      );
    }),
    row(
      "TOTAL", "", "", "", "", s.covers, money(s.gross), money(s.discounts), "", money(s.net),
      money(s.cgst), money(s.sgst), money(s.roundOff), money(s.grandTotal), ""
    ),
    "",
    row("ITEM-WISE"),
    row("Item", "Category", "Quantity sold", "Sales before discount (Rs.)"),
    ...r.allItems.map((i) => row(i.name, i.category, i.quantity, money(i.revenue))),
    row("TOTAL", "", r.allItems.reduce((n, i) => n + i.quantity, 0), money(s.gross)),
  ];
  // Byte-order mark so Excel reads the file as UTF-8.
  return "﻿" + lines.join("\r\n");
}

export function downloadCsv(r: Report) {
  const blob = new Blob([buildCsv(r)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = r.from === r.to ? `spice-junction-sales-${r.from}.csv` : `spice-junction-sales-${r.from}-to-${r.to}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
