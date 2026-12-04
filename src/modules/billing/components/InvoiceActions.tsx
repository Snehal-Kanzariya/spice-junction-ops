"use client";

import Link from "next/link";

export function InvoiceActions({ billId }: { billId: number }) {
  return (
    <div className="invoice-actions no-print">
      <Link href={`/bill/${billId}`} className="btn btn-secondary btn-lg">
        ← Back to Bill
      </Link>
      <button className="btn btn-dark btn-lg" onClick={() => window.print()}>
        Print
      </button>
    </div>
  );
}
