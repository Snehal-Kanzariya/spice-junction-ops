import Link from "next/link";
import { friendlyMessage } from "@/lib/errors";
import { RESTAURANT } from "@/lib/restaurant";
import { getBill } from "@/modules/billing/bills";
import { rupees } from "@/modules/billing/calc";
import { BillLinesTable } from "@/modules/billing/components/BillLinesTable";
import { InvoiceActions } from "@/modules/billing/components/InvoiceActions";
import { PAYMENT_LABEL, type BillView } from "@/modules/billing/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoice · Spice Junction Ops" };

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ guest?: string }>;
}) {
  const { id } = await params;
  const { guest } = await searchParams;

  let bill: BillView;
  try {
    bill = getBill(Number(id));
  } catch (err) {
    return (
      <div className="message-page">
        <h1>Invoice unavailable</h1>
        <p>{friendlyMessage(err)}</p>
        <div className="message-actions">
          <Link href="/floor" className="btn btn-primary btn-lg">
            Back to Floor
          </Link>
        </div>
      </div>
    );
  }

  const paid = bill.status === "paid";
  const guestNo = guest ? Number(guest) : null;
  const share = guestNo ? bill.guests.find((g) => g.guestNo === guestNo) ?? null : null;
  const date = new Date(bill.paidAt ?? bill.createdAt);
  const tables = bill.tableNumbers.length > 1 ? `Tables ${bill.tableNumbers.join(", ")}` : `Table ${bill.tableNumbers[0]}`;

  return (
    <div className="invoice-page">
      <InvoiceActions billId={bill.id} />

      <article className="invoice">
        <header className="inv-head">
          <h1 className="inv-name">{RESTAURANT.name}</h1>
          <div className="inv-tagline">{RESTAURANT.tagline}</div>
          {RESTAURANT.addressLines.map((l) => (
            <div key={l}>{l}</div>
          ))}
          <div>Phone: {RESTAURANT.phone}</div>
          <div className="inv-gstin">GSTIN: {RESTAURANT.gstin}</div>
        </header>

        <div className="inv-title">{paid ? "TAX INVOICE" : "BILL (NOT YET PAID)"}</div>

        <div className="inv-meta">
          <div>
            <span>Invoice No.</span>
            <strong>{paid ? bill.billNo : "—"}</strong>
          </div>
          <div>
            <span>Date</span>
            <strong>
              {date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}{" "}
              {date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
            </strong>
          </div>
          <div>
            <span>{bill.sectionName}</span>
            <strong>{tables}</strong>
          </div>
          <div>
            <span>SAC</span>
            <strong>{RESTAURANT.sacCode}</strong>
          </div>
        </div>

        {share && bill.split.mode === "items" ? (
          <GuestItems bill={bill} guestNo={share.guestNo} />
        ) : (
          <BillLinesTable lines={bill.lines} totals={bill.totals} multiTable={bill.tableNumbers.length > 1} />
        )}

        {share && bill.split.mode === "even" && (
          <div className="inv-share">
            Split evenly between {bill.split.guests} guests. Guest {share.guestNo} pays{" "}
            <strong>{rupees(share.total)}</strong>
          </div>
        )}

        {!share && bill.guests.length > 0 && (
          <div className="inv-split">
            <div className="inv-split-title">
              {bill.split.mode === "even" ? `Split evenly between ${bill.split.guests} guests` : "Split by items"}
            </div>
            {bill.guests.map((g) => (
              <div key={g.guestNo} className="inv-split-row">
                <span>Guest {g.guestNo}</span>
                <span>{rupees(g.total)}</span>
              </div>
            ))}
          </div>
        )}

        {paid && (
          <div className="inv-payments">
            {bill.payments
              .filter((p) => !share || p.guestNo === share.guestNo)
              .map((p) => (
                <div key={p.guestNo} className="inv-split-row">
                  <span>
                    Paid by {PAYMENT_LABEL[p.method]}
                    {bill.payments.length > 1 ? ` (Guest ${p.guestNo})` : ""}
                  </span>
                  <span>{rupees(p.amount)}</span>
                </div>
              ))}
          </div>
        )}

        <footer className="inv-foot">
          <div>Prices are in Indian Rupees. GST: CGST 2.5% + SGST 2.5%.</div>
          <div className="inv-thanks">Thank you for dining with us!</div>
        </footer>
      </article>
    </div>
  );
}

/** A single guest's receipt when the bill was split by items. */
function GuestItems({ bill, guestNo }: { bill: BillView; guestNo: number }) {
  const g = bill.guests.find((x) => x.guestNo === guestNo)!;
  const roundOff = g.total - (g.subtotal - g.discount + g.cgst + g.sgst);
  return (
    <>
      <div className="inv-share">Guest {guestNo} of {bill.split.guests}</div>
      <table className="bill-table">
        <thead>
          <tr>
            <th className="col-item">Item</th>
            <th className="col-num">Qty</th>
            <th className="col-num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {g.items.map((i) => (
            <tr key={i.orderItemId}>
              <td className="col-item">{i.name}</td>
              <td className="col-num">{i.quantity}</td>
              <td className="col-num">{rupees(i.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>Subtotal</td>
            <td className="col-num">{rupees(g.subtotal)}</td>
          </tr>
          {g.discount > 0 && (
            <tr className="discount-row">
              <td colSpan={2}>Share of discount</td>
              <td className="col-num">−{rupees(g.discount)}</td>
            </tr>
          )}
          <tr>
            <td colSpan={2}>CGST @ 2.5%</td>
            <td className="col-num">{rupees(g.cgst)}</td>
          </tr>
          <tr>
            <td colSpan={2}>SGST @ 2.5%</td>
            <td className="col-num">{rupees(g.sgst)}</td>
          </tr>
          {roundOff !== 0 && (
            <tr>
              <td colSpan={2}>Round off</td>
              <td className="col-num">
                {roundOff > 0 ? "+" : "−"}
                {rupees(Math.abs(roundOff))}
              </td>
            </tr>
          )}
          <tr className="grand-row">
            <td colSpan={2}>Guest {guestNo} Total</td>
            <td className="col-num">{rupees(g.total)}</td>
          </tr>
        </tfoot>
      </table>
    </>
  );
}
