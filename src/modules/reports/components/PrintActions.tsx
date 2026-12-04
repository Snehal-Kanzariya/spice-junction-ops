"use client";

import Link from "next/link";

export function PrintActions() {
  return (
    <div className="invoice-actions no-print">
      <Link href="/reports" className="btn btn-secondary btn-lg">
        ← Back to Reports
      </Link>
      <button className="btn btn-dark btn-lg" onClick={() => window.print()}>
        Print
      </button>
    </div>
  );
}
