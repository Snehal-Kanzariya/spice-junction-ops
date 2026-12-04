"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { formatClock, formatElapsed, guests } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { Sheet } from "@/components/Sheet";
import { OrderPanel } from "@/modules/billing/components/OrderPanel";
import { useNow } from "./useFloorState";
import { STATUS_LABEL, type FloorState, type ManualStatus, type TableDetail } from "../types";

/**
 * Table Detail. Module 2 will build the order screen inside the
 * "table-workspace" area below; everything else here is table management.
 */
export function TableDetailView({ tableId }: { tableId: number }) {
  const router = useRouter();
  const now = useNow();
  const toast = useToast();
  const [detail, setDetail] = useState<TableDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ManualStatus | "unmerge" | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<TableDetail>(`/api/tables/${tableId}`);
    if (r.ok) {
      setDetail(r.data);
      setError(null);
    } else setError(r.message);
  }, [tableId]);

  useEffect(() => {
    load();
  }, [load]);

  async function act() {
    if (!detail || !confirm) return;
    setBusy(true);
    const r =
      confirm === "unmerge"
        ? await api<FloorState>(`/api/groups/${detail.group!.id}/unmerge`, {})
        : await api<FloorState>(`/api/tables/${tableId}/status`, { status: confirm });
    setBusy(false);
    if (!r.ok) {
      toast.show(r.message, "error");
      setConfirm(null);
      return;
    }
    if (confirm === "unmerge") {
      setConfirm(null);
      toast.show("Tables separated");
      load();
    } else {
      router.push("/floor");
    }
  }

  if (!detail) {
    return (
      <div className="message-page">
        {error ? (
          <>
            <h1>Table unavailable</h1>
            <p>{error}</p>
            <div className="message-actions">
              <Link href="/floor" className="btn btn-primary btn-lg">
                Back to Floor
              </Link>
            </div>
          </>
        ) : (
          <p className="loading">Loading table…</p>
        )}
      </div>
    );
  }

  const { table, section, group } = detail;
  const partySize = group ? group.partySize : table.partySize;
  const openedAt = group ? group.openedAt : table.openedAt;
  const seats = group ? group.seats : table.capacity;
  const title = group ? `Tables ${group.tableNumbers.join(" + ")}` : `Table ${table.number}`;
  const occupied = table.status === "occupied";
  const scope = group ? "these tables" : "this table";
  const unpaid = occupied ? " Any unpaid order will be cancelled. To take payment, use Generate Bill instead." : "";

  const confirmText: Record<string, { title: string; body: string; cta: string; cls: string }> = {
    cleaning: {
      title: "Guests have left?",
      body: `This will close ${title} and mark ${scope} for cleaning.${unpaid}`,
      cta: "Yes, Mark for Cleaning",
      cls: "btn-cleaning",
    },
    free: {
      title: `Mark ${title} Free?`,
      body: `This will close the table and make ${scope} available right away.${unpaid}`,
      cta: "Yes, Mark Free",
      cls: "btn-free",
    },
    reserved: {
      title: `Mark ${title} Reserved?`,
      body: `This will close the current seating and hold ${scope} for a reservation.${unpaid}`,
      cta: "Yes, Mark as Reserved",
      cls: "btn-reserved",
    },
    unmerge: {
      title: "Separate these tables?",
      body: `Table ${group?.tableNumbers[0]} keeps the party. The other tables become Free.`,
      cta: "Yes, Separate Tables",
      cls: "btn-dark",
    },
  };

  return (
    <div className="detail">
      <div className="detail-top">
        <Link href="/floor" className="btn btn-secondary btn-lg">
          ← Floor
        </Link>
        <div className="detail-heading">
          <h1>{title}</h1>
          <div className="detail-sub">
            {section.name} · <span className={`status-pill status-${table.status}`}>{STATUS_LABEL[table.status]}</span>
          </div>
        </div>
      </div>

      {occupied ? (
        <div className="detail-stats">
          <div className="stat">
            <div className="stat-label">Party</div>
            <div className="stat-value">{guests(partySize)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Seats</div>
            <div className="stat-value">{seats}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Opened</div>
            <div className="stat-value">{formatClock(openedAt)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Seated for</div>
            <div className="stat-value">{formatElapsed(openedAt, now)}</div>
          </div>
        </div>
      ) : (
        <div className="detail-closed">
          This table is currently <strong>{STATUS_LABEL[table.status]}</strong>.
        </div>
      )}

      {occupied && (
        <div className="table-workspace" data-table-id={table.id} data-group-id={group?.id ?? ""}>
          <OrderPanel key={`${table.id}-${group?.id ?? 0}`} tableId={table.id} showToast={toast.show} />
        </div>
      )}

      <div className="detail-actions">
        {occupied && (
          <button className="btn btn-xl btn-cleaning" onClick={() => setConfirm("cleaning")}>
            Mark for Cleaning
          </button>
        )}
        <div className="status-actions">
          {table.status !== "free" && (
            <button className="btn btn-lg btn-free" onClick={() => setConfirm("free")}>
              Mark Free
            </button>
          )}
          {table.status !== "reserved" && (
            <button className="btn btn-lg btn-reserved" onClick={() => setConfirm("reserved")}>
              Mark as Reserved
            </button>
          )}
          {!occupied && table.status !== "cleaning" && (
            <button className="btn btn-lg btn-cleaning" onClick={() => setConfirm("cleaning")}>
              Mark for Cleaning
            </button>
          )}
          {group && (
            <button className="btn btn-lg btn-dark" onClick={() => setConfirm("unmerge")}>
              Separate Tables
            </button>
          )}
        </div>
      </div>

      {confirm && (
        <Sheet title={confirmText[confirm].title} onClose={() => setConfirm(null)}>
          <p className="sheet-note">{confirmText[confirm].body}</p>
          <div className="confirm-actions">
            <button className="btn btn-secondary btn-xl" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button className={`btn btn-xl ${confirmText[confirm].cls}`} disabled={busy} onClick={act}>
              {confirmText[confirm].cta}
            </button>
          </div>
        </Sheet>
      )}

      {toast.node}
    </div>
  );
}
