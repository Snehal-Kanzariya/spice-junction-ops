"use client";

import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { PartySizePicker } from "@/components/PartySizePicker";
import { STATUS_LABEL, type DiningTable, type ManualStatus, type Section } from "../types";

/**
 * Actions for a table that is not occupied: seat a party (Free / Reserved),
 * or change its status manually.
 */
export function TableActionSheet({
  table,
  section,
  busy,
  onClose,
  onOpen,
  onStatus,
}: {
  table: DiningTable;
  section?: Section;
  busy: boolean;
  onClose: () => void;
  onOpen: (partySize: number) => void;
  onStatus: (status: ManualStatus) => void;
}) {
  const [party, setParty] = useState(Math.min(2, table.capacity));
  const canSeat = table.status === "free" || table.status === "reserved";

  const statusButtons: { status: ManualStatus; label: string; cls: string }[] = [
    { status: "free" as const, label: table.status === "cleaning" ? "Mark Free (Cleaned)" : "Mark Free", cls: "btn-free" },
    { status: "reserved" as const, label: "Mark as Reserved", cls: "btn-reserved" },
    { status: "cleaning" as const, label: "Mark for Cleaning", cls: "btn-cleaning" },
  ].filter((b) => b.status !== table.status);

  return (
    <Sheet
      title={`Table ${table.number}`}
      subtitle={`${section?.name ?? ""} · ${table.capacity} seats · ${STATUS_LABEL[table.status]}`}
      onClose={onClose}
    >
      {canSeat && (
        <div className="sheet-section">
          <PartySizePicker value={party} onChange={setParty} max={table.capacity} />
          <button className="btn btn-primary btn-xl btn-block" disabled={busy} onClick={() => onOpen(party)}>
            {table.status === "reserved" ? "Seat Guests & Open Table" : "Open Table"}
          </button>
        </div>
      )}

      {table.status === "cleaning" && (
        <p className="sheet-note">Once this table is cleaned and reset, mark it Free so it can be seated.</p>
      )}

      <div className="sheet-section">
        {canSeat && <div className="sheet-section-label">Change status</div>}
        <div className="status-actions">
          {statusButtons.map((b) => (
            <button
              key={b.status}
              className={`btn btn-lg ${b.cls}`}
              disabled={busy}
              onClick={() => onStatus(b.status)}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
