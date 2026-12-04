import { rupees } from "../calc";
import type { BillLine, Totals } from "../types";

/** Combines repeat orders of the same item (e.g. naan ordered twice) into one bill row per table. */
export function aggregateLines(lines: BillLine[]) {
  const rows: { tableNumber: number; name: string; unitPrice: number; quantity: number; amount: number }[] = [];
  for (const l of lines) {
    const r = rows.find((x) => x.tableNumber === l.tableNumber && x.name === l.name && x.unitPrice === l.unitPrice);
    if (r) {
      r.quantity += l.quantity;
      r.amount += l.amount;
    } else rows.push({ tableNumber: l.tableNumber, name: l.name, unitPrice: l.unitPrice, quantity: l.quantity, amount: l.amount });
  }
  return rows;
}

/** Itemized bill: item, qty, rate, amount, then taxes and grand total. */
export function BillLinesTable({
  lines,
  totals,
  multiTable,
}: {
  lines: BillLine[];
  totals: Totals;
  multiTable: boolean;
}) {
  const rows = aggregateLines(lines);
  const tableNumbers = [...new Set(rows.map((r) => r.tableNumber))];

  return (
    <table className="bill-table">
      <thead>
        <tr>
          <th className="col-item">Item</th>
          <th className="col-num">Qty</th>
          <th className="col-num">Rate</th>
          <th className="col-num">Amount</th>
        </tr>
      </thead>
      <tbody>
        {tableNumbers.map((tn) => (
          <TableRows key={tn} tableNumber={tn} rows={rows.filter((r) => r.tableNumber === tn)} showHeader={multiTable} />
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3}>Subtotal</td>
          <td className="col-num">{rupees(totals.subtotal)}</td>
        </tr>
        {totals.discountAmount > 0 && (
          <>
            <tr className="discount-row">
              <td colSpan={3}>{totals.discountLabel}</td>
              <td className="col-num">−{rupees(totals.discountAmount)}</td>
            </tr>
            <tr>
              <td colSpan={3}>Taxable amount</td>
              <td className="col-num">{rupees(totals.taxable)}</td>
            </tr>
          </>
        )}
        <tr>
          <td colSpan={3}>CGST @ 2.5%</td>
          <td className="col-num">{rupees(totals.cgst)}</td>
        </tr>
        <tr>
          <td colSpan={3}>SGST @ 2.5%</td>
          <td className="col-num">{rupees(totals.sgst)}</td>
        </tr>
        {totals.roundOff !== 0 && (
          <tr>
            <td colSpan={3}>Round off</td>
            <td className="col-num">
              {totals.roundOff > 0 ? "+" : "−"}
              {rupees(Math.abs(totals.roundOff))}
            </td>
          </tr>
        )}
        <tr className="grand-row">
          <td colSpan={3}>Grand Total</td>
          <td className="col-num">{rupees(totals.grandTotal)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

function TableRows({
  tableNumber,
  rows,
  showHeader,
}: {
  tableNumber: number;
  rows: ReturnType<typeof aggregateLines>;
  showHeader: boolean;
}) {
  return (
    <>
      {showHeader && (
        <tr className="table-subhead">
          <td colSpan={4}>Table {tableNumber}</td>
        </tr>
      )}
      {rows.map((r) => (
        <tr key={`${r.name}-${r.unitPrice}`}>
          <td className="col-item">{r.name}</td>
          <td className="col-num">{r.quantity}</td>
          <td className="col-num">{rupees(r.unitPrice)}</td>
          <td className="col-num">{rupees(r.amount)}</td>
        </tr>
      ))}
    </>
  );
}
