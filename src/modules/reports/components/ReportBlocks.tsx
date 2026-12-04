// Report sections shared by the Reports screen and the printable day-end report.
import { pct, rupees } from "../format";
import { CountUp } from "./CountUp";
import type { DaySummary, ItemRow, PaymentRow } from "../types";

/** The headline figures, laid out so the money reconciles line by line. */
export function SummaryBlock({ s, animate = false }: { s: DaySummary; animate?: boolean }) {
  return (
    <div className="summary-block">
      <div className="summary-hero">
        <div className="hero-label">Grand total collected</div>
        <div className="hero-value">{animate ? <CountUp paise={s.grandTotal} /> : rupees(s.grandTotal)}</div>
      </div>

      <div className="summary-tiles">
        <Tile label="Bills settled" value={String(s.bills)} />
        <Tile label="Covers (guests)" value={String(s.covers)} />
        <Tile label="Average bill" value={rupees(s.avgBill)} />
        <Tile label="Average per guest" value={rupees(s.avgPerGuest)} />
      </div>

      <table className="statement">
        <tbody>
          <tr>
            <td>Gross sales (before discount)</td>
            <td>{rupees(s.gross)}</td>
          </tr>
          <tr className="minus">
            <td>Less: Discounts given</td>
            <td>−{rupees(s.discounts)}</td>
          </tr>
          <tr className="subtotal">
            <td>Net sales (before tax)</td>
            <td>{rupees(s.net)}</td>
          </tr>
          <tr>
            <td>Add: CGST collected (2.5%)</td>
            <td>{rupees(s.cgst)}</td>
          </tr>
          <tr>
            <td>Add: SGST collected (2.5%)</td>
            <td>{rupees(s.sgst)}</td>
          </tr>
          {s.roundOff !== 0 && (
            <tr>
              <td>Round off</td>
              <td>
                {s.roundOff > 0 ? "+" : "−"}
                {rupees(Math.abs(s.roundOff))}
              </td>
            </tr>
          )}
          <tr className="total">
            <td>Grand total collected</td>
            <td>{rupees(s.grandTotal)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="r-tile">
      <div className="r-tile-label">{label}</div>
      <div className="r-tile-value">{value}</div>
    </div>
  );
}

/** Cash / Card / UPI with a simple share bar for each. */
export function PaymentBlock({ rows }: { rows: PaymentRow[] }) {
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <div className="pay-modes">
      {rows.map((r) => (
        <div key={r.method} className="pay-mode">
          <div className="pay-mode-head">
            <span className="pay-mode-name">{r.label}</span>
            <span className="pay-mode-amount">{rupees(r.amount)}</span>
          </div>
          <div className="share-track" aria-hidden>
            <div className="share-fill" style={{ width: `${r.percent}%` }} />
          </div>
          <div className="pay-mode-meta">
            {r.bills} bill{r.bills === 1 ? "" : "s"} · {pct(r.percent)} of total
          </div>
        </div>
      ))}
      <div className="pay-mode-total">
        <span>Total collected</span>
        <strong>{rupees(total)}</strong>
      </div>
    </div>
  );
}

export function ItemTable({ rows, rank = false, empty }: { rows: ItemRow[]; rank?: boolean; empty: string }) {
  if (rows.length === 0) return <p className="r-empty-note">{empty}</p>;
  return (
    <table className="r-table">
      <thead>
        <tr>
          {rank && <th className="num">#</th>}
          <th>Item</th>
          <th className="num">Qty</th>
          <th className="num">Sales</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.name}>
            {rank && <td className="num rank">{i + 1}</td>}
            <td>
              {r.name}
              <span className="r-sub">{r.category}</span>
            </td>
            <td className="num strong">{r.quantity}</td>
            <td className="num">{rupees(r.revenue)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
