import Link from "next/link";
import { friendlyMessage } from "@/lib/errors";
import { RESTAURANT } from "@/lib/restaurant";
import { duration, periodLabel, rupees } from "@/modules/reports/format";
import { getReport } from "@/modules/reports/service";
import { ItemTable, PaymentBlock, SummaryBlock } from "@/modules/reports/components/ReportBlocks";
import { PrintActions } from "@/modules/reports/components/PrintActions";
import type { Report } from "@/modules/reports/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Day-End Report · Spice Junction Ops" };

export default async function PrintReportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { from, to } = await searchParams;

  let report: Report;
  try {
    report = getReport(from, to ?? from);
  } catch (err) {
    return (
      <div className="message-page">
        <h1>Report unavailable</h1>
        <p>{friendlyMessage(err)}</p>
        <div className="message-actions">
          <Link href="/reports" className="btn btn-primary btn-lg">
            Back to Reports
          </Link>
        </div>
      </div>
    );
  }

  const s = report.summary;
  const printedAt = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="invoice-page">
      <PrintActions />
      <article className="invoice day-report">
        <header className="inv-head">
          <h1 className="inv-name">{RESTAURANT.name}</h1>
          <div>{RESTAURANT.addressLines.join(", ")}</div>
          <div className="inv-gstin">GSTIN: {RESTAURANT.gstin}</div>
        </header>
        <div className="inv-title">{report.from === report.to ? "DAY-END SALES REPORT" : "SALES REPORT"}</div>
        <div className="dr-date">{periodLabel(report.from, report.to)}</div>

        {s.bills === 0 ? (
          <p className="dr-empty">No sales recorded for this date.</p>
        ) : (
          <>
            <h2 className="dr-h">Summary</h2>
            <SummaryBlock s={s} />

            <div className="dr-cols">
              <div>
                <h2 className="dr-h">Payment Modes</h2>
                <PaymentBlock rows={report.payments} />
                <h2 className="dr-h">Discounts</h2>
                {report.discounts.rows.length === 0 ? (
                  <p className="r-empty-note">No discounts given.</p>
                ) : (
                  <table className="r-table">
                    <tbody>
                      {report.discounts.rows.map((d) => (
                        <tr key={d.label}>
                          <td>{d.label}</td>
                          <td className="num">× {d.uses}</td>
                          <td className="num">{rupees(d.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="dr-line">
                  Average table time: <strong>{duration(report.avgOccupancyMins)}</strong>
                </p>
              </div>
              <div>
                <h2 className="dr-h">Top Sellers</h2>
                <ItemTable rows={report.topSellers} rank empty="Nothing sold." />
              </div>
            </div>
          </>
        )}

        <footer className="inv-foot">Printed {printedAt} · Figures from settled (paid) bills only</footer>
      </article>
    </div>
  );
}
