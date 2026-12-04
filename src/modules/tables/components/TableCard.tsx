"use client";

import { useEffect, useRef, useState } from "react";
import { formatElapsed, guests } from "@/lib/format";
import { STATUS_LABEL, type DiningTable } from "../types";

export function TableCard({
  table,
  now,
  onTap,
  onHover,
  index = 0,
  selectMode = false,
  selected = false,
  selectable = true,
  inGroup = false,
}: {
  table: DiningTable;
  now: number;
  onTap: (t: DiningTable) => void;
  onHover?: (t: DiningTable) => void;
  index?: number;
  selectMode?: boolean;
  selected?: boolean;
  selectable?: boolean;
  inGroup?: boolean;
}) {
  // Briefly highlight the card when its status changes (here or on another tablet).
  const prevStatus = useRef(table.status);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (prevStatus.current === table.status) return;
    prevStatus.current = table.status;
    setChanged(true);
    const t = setTimeout(() => setChanged(false), 900);
    return () => clearTimeout(t);
  }, [table.status]);

  const disabled = selectMode && !selectable;
  const classes = [
    "table-card",
    `status-${table.status}`,
    selectMode ? "is-selecting" : "",
    selected ? "is-selected" : "",
    disabled ? "is-disabled" : "",
    inGroup ? "in-group" : "",
    changed ? "is-changed" : "",
  ].join(" ");

  return (
    <button
      className={classes}
      style={{ "--i": index } as React.CSSProperties}
      onClick={() => !disabled && onTap(table)}
      onMouseEnter={() => onHover?.(table)}
      onFocus={() => onHover?.(table)}
      aria-pressed={selectMode ? selected : undefined}
      aria-disabled={disabled || undefined}
      aria-label={`Table ${table.number}, ${table.capacity} seats, ${STATUS_LABEL[table.status]}`}
    >
      {selectMode && selectable && <span className="select-check" aria-hidden>{selected ? "✓" : ""}</span>}
      {table.status === "occupied" && <span className="live-dot" aria-hidden />}
      <span className="table-number">{table.number}</span>
      <span className="table-seats">{table.capacity} seats</span>
      <span className="table-status">{STATUS_LABEL[table.status]}</span>
      {table.status === "occupied" && !inGroup && (
        <span className="table-meta">
          {guests(table.partySize)} · {formatElapsed(table.openedAt, now)}
        </span>
      )}
    </button>
  );
}
