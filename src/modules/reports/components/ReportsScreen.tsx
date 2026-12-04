"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client-api";
import { downloadCsv } from "../csv";
import { duration, hourLabel, pct, periodLabel, rupees, shortDay, todayKey } from "../format";
import { RUSH_END, RUSH_START, SLOW_MOVER_MAX, type Report } from "../types";
import { BarChart } from "./BarChart";
import { ItemTable, PaymentBlock, SummaryBlock } from "./ReportBlocks";

type Preset = "today" | "yesterday" | "week" | "custom";

export function ReportsScreen() {
  const [from, setFrom] = useState(todayKey());
  const [to, setTo] = useState(todayKey());
  const [preset, setPreset] = useState<Preset>("today");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const requestNo = useRef(0);

  const load = useCallback(async (f: string, t: string) => {
    const n = ++requestNo.current;
    setLoading(true);
    const r = await api<Report>(`/api/reports?from=${f}&to=${t}`);
    if (n !== requestNo.current) return;
    setLoading(false);
    if (r.ok) {
      setReport(r.data);
      setError(null);
    } else setError(r.message);
  }, []);

  useEffect(() => {
    load(from, to);
  }, [from, to, load]);

  function choose(p: Preset) {
    setPreset(p);
    if (p === "today") (setFrom(todayKey()), setTo(todayKey()));
    if (p === "yesterday") (setFrom(todayKey(-1)), setTo(todayKey(-1)));
    if (p === "week") (setFrom(todayKey(-6)), setTo(todayKey()));
  }

  function pickDate(value: string) {
    if (!value) return;
    setPreset(value === todayKey() ? "today" : value === todayKey(-1) ? "yesterday" : "custom");
    setFrom(value);
    setTo(value);
  }

  const isRange = from !== to;
  const printHref = `/reports/print?from=${from}&to=${to}`;
  const hasSales = !!report && report.summary.bills > 0;

  return (
    <div className="reports">
      {/* ---------- Period picker */}
      <div className="reports-top">
        <div>
          <h1 className="reports-title">Sales Reports</h1>
          <div className="reports-period">{periodLabel(from, to)}</div>
        </div>
        <div className="period-picker">
          <div className="segmented period-buttons">
            {(
              [
                ["today", "Today"],
                ["yesterday", "Yesterday"],
                ["week", "Last 7 Days"],
              ] as [Preset, string][]
            ).map(([p, label]) => (
              <button key={p} className={`seg-btn ${preset === p ? "is-active" : ""}`} onClick={() => choose(p)}>
                {label}
              </button>
            ))}
          </div>
          <label className="date-field">
            <span>Date</span>
            <input type="date" value={isRange ? to : from} max={todayKey()} onChange={(e) => pickDate(e.target.value)} />
          </label>
        </div>
      </div>

      <div className="reports-actions">
        <Link href={printHref} className={`btn btn-dark btn-lg ${hasSales ? "" : "is-disabled-link"}`} aria-disabled={!hasSales}>
          Print Day-End Report
        </Link>
        <button className="btn btn-secondary btn-lg" disabled={!hasSales} onClick={() => report && downloadCsv(report)}>
          Download CSV
        </button>
      </div>

      {error && !loading && (
        <div className="card r-message">
          <h2>Report unavailable</h2>
          <p>{error}</p>
          <button className="btn btn-primary btn-lg" onClick={() => load(from, to)}>
            Try Again
          </button>
        </div>
      )}

      {!report && !error && <p className="loading">Loading report…</p>}

      {report && (
        <div className={`reports-body ${loading ? "is-loading" : ""}`}>
          {!hasSales ? (
            <div className="card r-message">
              <h2>No sales recorded for {isRange ? "this period" : "this date"}</h2>
              <p>
                Bills appear here once they are marked Paid. Try another date, or look at the last 7 days below.
              </p>
            </div>
          ) : (
            <>
              {/* 2. Day-end summary */}
              <section className="card r-card">
                <h2 className="card-title">{isRange ? "Summary" : "Day-End Summary"}</h2>
                <SummaryBlock s={report.summary} animate />
              </section>

              <div className="r-grid">
                {/* 3. Payment modes */}
                <section className="card r-card">
                  <h2 className="card-title">Payment Modes</h2>
                  <PaymentBlock rows={report.payments} />
                </section>

                {/* 7. Discounts & coupons */}
                <section className="card r-card">
                  <h2 className="card-title">Discounts &amp; Coupons</h2>
                  {report.discounts.rows.length === 0 ? (
                    <p className="r-empty-note">No discounts were given.</p>
                  ) : (
                    <table className="r-table">
                      <thead>
                        <tr>
                          <th>Discount</th>
                          <th className="num">Times used</th>
                          <th className="num">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.discounts.rows.map((d) => (
                          <tr key={d.label}>
                            <td>{d.label}</td>
                            <td className="num strong">{d.uses}</td>
                            <td className="num">{rupees(d.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td>Total given away</td>
                          <td className="num">{report.discounts.billsWithDiscount}</td>
                          <td className="num">{rupees(report.discounts.total)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </section>
              </div>

              {/* 6. Hourly trend */}
              <section className="card r-card">
                <div className="r-card-head">
                  <h2 className="card-title">Sales by Hour</h2>
                  <span className="r-note">Net sales, by time the bill was paid</span>
                </div>
                <div className="rush-callout">
                  <span className="rush-swatch" aria-hidden />
                  7–10 PM rush: <strong>{rupees(report.rush.net)}</strong> · {pct(report.rush.percent)} of net sales
                </div>
                <BarChart key={`${report.from}-${report.to}`}
                  ariaLabel="Net sales by hour of the day"
                  bars={report.hourly.map((h) => ({
                    key: String(h.hour),
                    label: hourLabel(h.hour),
                    value: h.net,
                    detail: `${h.bills} bill${h.bills === 1 ? "" : "s"}`,
                    highlight: h.hour >= RUSH_START && h.hour < RUSH_END,
                  }))}
                />
                <FiguresTable
                  head={["Hour", "Bills", "Net sales"]}
                  rows={report.hourly
                    .filter((h) => h.bills > 0)
                    .map((h) => [`${hourLabel(h.hour)} – ${hourLabel((h.hour + 1) % 24)}`, String(h.bills), rupees(h.net)])}
                />
              </section>

              {/* 4. Items & categories */}
              <div className="r-grid">
                <section className="card r-card">
                  <h2 className="card-title">Top Sellers</h2>
                  <ItemTable rows={report.topSellers} rank empty="Nothing sold yet." />
                </section>
                <section className="card r-card">
                  <h2 className="card-title">Sales by Category</h2>
                  <table className="r-table">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th className="num">Qty</th>
                        <th className="num">Sales</th>
                        <th className="num">Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.categories.map((c) => (
                        <tr key={c.name} className={c.quantity === 0 ? "muted" : ""}>
                          <td>{c.name}</td>
                          <td className="num strong">{c.quantity}</td>
                          <td className="num">{rupees(c.revenue)}</td>
                          <td className="num">{report.summary.gross ? pct((c.revenue / report.summary.gross) * 100) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Total</td>
                        <td className="num">{report.categories.reduce((s, c) => s + c.quantity, 0)}</td>
                        <td className="num">{rupees(report.summary.gross)}</td>
                        <td className="num">100%</td>
                      </tr>
                    </tfoot>
                  </table>
                  <p className="r-note">Item sales are before discount.</p>
                </section>
              </div>

              <section className="card r-card">
                <div className="r-card-head">
                  <h2 className="card-title">Slow Movers</h2>
                  <span className="r-note">Menu items that sold {SLOW_MOVER_MAX} or fewer</span>
                </div>
                {report.slowMovers.length === 0 ? (
                  <p className="r-empty-note">Every menu item sold more than {SLOW_MOVER_MAX}. Nice!</p>
                ) : (
                  <div className="slow-list">
                    {report.slowMovers.map((i) => (
                      <div key={i.name} className={`slow-item ${i.quantity === 0 ? "zero" : ""}`}>
                        <span className="slow-name">
                          {i.name}
                          <span className="r-sub">{i.category}</span>
                        </span>
                        <span className="slow-qty">{i.quantity === 0 ? "Not sold" : `${i.quantity} sold`}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 5. Sections & tables */}
              <section className="card r-card">
                <div className="r-card-head">
                  <h2 className="card-title">Sections &amp; Tables</h2>
                  <span className="r-note">
                    Average table time (seated to paid): <strong>{duration(report.avgOccupancyMins)}</strong>
                  </span>
                </div>
                <div className="section-perf">
                  {report.sections.map((s) => (
                    <div key={s.name} className="section-perf-card">
                      <div className="sp-name">{s.name}</div>
                      <div className="sp-net">{rupees(s.net)}</div>
                      <div className="share-track" aria-hidden>
                        <div
                          className="share-fill"
                          style={{ width: `${report.summary.net ? (s.net / report.summary.net) * 100 : 0}%` }}
                        />
                      </div>
                      <dl className="sp-stats">
                        <div>
                          <dt>Share of net sales</dt>
                          <dd>{report.summary.net ? pct((s.net / report.summary.net) * 100) : "—"}</dd>
                        </div>
                        <div>
                          <dt>Bills</dt>
                          <dd>{s.bills}</dd>
                        </div>
                        <div>
                          <dt>Covers</dt>
                          <dd>{s.covers}</dd>
                        </div>
                        <div>
                          <dt>Table turns</dt>
                          <dd>{s.tablesTurned}</dd>
                        </div>
                        <div>
                          <dt>Turns per table ({s.tables} tables)</dt>
                          <dd>{s.turnsPerTable.toFixed(1)}</dd>
                        </div>
                        <div>
                          <dt>Avg. table time</dt>
                          <dd>{duration(s.avgOccupancyMins)}</dd>
                        </div>
                      </dl>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* 8. Last 7 days (shown even on a day with no sales) */}
          <section className="card r-card">
            <div className="r-card-head">
              <h2 className="card-title">Last 7 Days</h2>
              <span className="r-note">Net sales per day, ending {shortDay(report.to)}</span>
            </div>
            <BarChart key={`${report.from}-${report.to}`}
              ariaLabel="Net sales for each of the last 7 days"
              height={240}
              bars={report.week.days.map((d) => ({
                key: d.date,
                label: shortDay(d.date),
                value: d.net,
                detail: `${d.bills} bill${d.bills === 1 ? "" : "s"}`,
                highlight: d.date >= report.from && d.date <= report.to,
              }))}
            />
            <div className="week-totals">
              <div className="r-tile">
                <div className="r-tile-label">Week total (net)</div>
                <div className="r-tile-value">{rupees(report.week.total)}</div>
              </div>
              <div className="r-tile">
                <div className="r-tile-label">Daily average</div>
                <div className="r-tile-value">{rupees(report.week.average)}</div>
              </div>
            </div>
            <FiguresTable
              head={["Day", "Bills", "Net sales"]}
              rows={report.week.days.map((d) => [shortDay(d.date), String(d.bills), rupees(d.net)])}
            />
          </section>
        </div>
      )}
    </div>
  );
}

/** The exact figures behind a chart, tucked under a tap-to-open heading. */
function FiguresTable({ head, rows }: { head: string[]; rows: string[][] }) {
  if (rows.length === 0) return null;
  return (
    <details className="figures">
      <summary>See the figures</summary>
      <table className="r-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={i > 0 ? "num" : ""}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) => (
                <td key={i} className={i > 0 ? "num" : ""}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
