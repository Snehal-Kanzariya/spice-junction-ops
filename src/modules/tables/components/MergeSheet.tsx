"use client";

import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { PartySizePicker } from "@/components/PartySizePicker";
import type { DiningTable } from "../types";

export function MergeSheet({
  tables,
  busy,
  onClose,
  onConfirm,
}: {
  tables: DiningTable[];
  busy: boolean;
  onClose: () => void;
  onConfirm: (partySize: number) => void;
}) {
  const totalSeats = tables.reduce((s, t) => s + t.capacity, 0);
  const existingGuests = tables.reduce((s, t) => s + (t.partySize ?? 0), 0);
  // Default to guests already seated, or the smallest party that actually needs a merge.
  const largestTable = Math.max(...tables.map((t) => t.capacity));
  const [party, setParty] = useState(
    Math.min(totalSeats, existingGuests > 0 ? existingGuests : largestTable + 1)
  );
  const numbers = [...tables].sort((a, b) => a.number - b.number).map((t) => t.number);

  return (
    <Sheet
      title={`Merge Tables ${numbers.join(" + ")}`}
      subtitle={`${tables.length} tables · ${totalSeats} seats in total`}
      onClose={onClose}
    >
      <div className="sheet-section">
        <PartySizePicker value={party} onChange={setParty} max={totalSeats} />
        <button className="btn btn-primary btn-xl btn-block" disabled={busy} onClick={() => onConfirm(party)}>
          Merge &amp; Seat Party of {party}
        </button>
      </div>
    </Sheet>
  );
}
