"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import { formatElapsed, guests } from "@/lib/format";
import { useToast } from "@/components/Toast";
import { TableCard } from "./TableCard";
import { DiningPanorama, type PanoramaPhoto } from "./DiningPanorama";

/** Photo, 360° settings and a short tagline for each dining area (photo credits: public/images/CREDITS.md). */
const SECTION_LOOK: Record<string, { photo: PanoramaPhoto; eyebrow: string }> = {
  indoor: { photo: { src: "/images/dining-indoor.jpg", aspect: 1920 / 1440, panels: 8 }, eyebrow: "Main dining hall" },
  patio: { photo: { src: "/images/dining-patio.jpg", aspect: 1920 / 1280, panels: 8 }, eyebrow: "Open-air terrace" },
  private: { photo: { src: "/images/dining-private.jpg", aspect: 1920 / 1280, panels: 8 }, eyebrow: "Reserved for occasions" },
};
import { TableActionSheet } from "./TableActionSheet";
import { MergeSheet } from "./MergeSheet";
import { useFloorState, useNow } from "./useFloorState";
import {
  STATUS_LABEL,
  type DiningTable,
  type FloorState,
  type ManualStatus,
  type SectionId,
  type TableGroup,
  type TableStatus,
} from "../types";

type Filter = "all" | SectionId;
const FILTER_KEY = "sj.floor.section";
const STATUSES: TableStatus[] = ["free", "occupied", "reserved", "cleaning"];

export function FloorView() {
  const router = useRouter();
  const { floor, setFloor, loadError, refresh } = useFloorState();
  const now = useNow();
  const toast = useToast();

  const [filter, setFilter] = useState<Filter>("all");
  const [activeTable, setActiveTable] = useState<DiningTable | null>(null);
  const [mergeMode, setMergeMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [mergeSheetOpen, setMergeSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [panoFocus, setPanoFocus] = useState<{ id: number; n: number } | null>(null);

  // Remember the chosen section on this tablet.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(FILTER_KEY) as Filter | null;
      if (saved) setFilter(saved);
    } catch {}
  }, []);
  const chooseFilter = (f: Filter) => {
    setFilter(f);
    try {
      localStorage.setItem(FILTER_KEY, f);
    } catch {}
  };

  const tablesById = useMemo(() => new Map(floor?.tables.map((t) => [t.id, t]) ?? []), [floor]);
  const groupsById = useMemo(() => new Map(floor?.groups.map((g) => [g.id, g]) ?? []), [floor]);
  const selectedTables = selectedIds.map((id) => tablesById.get(id)).filter(Boolean) as DiningTable[];
  const mergeSection = selectedTables[0]?.sectionId;

  async function run(url: string, body: unknown, success: string) {
    setBusy(true);
    const r = await api<FloorState>(url, body);
    setBusy(false);
    if (r.ok) {
      setFloor(r.data);
      toast.show(success);
      return true;
    }
    toast.show(r.message, "error");
    refresh();
    return false;
  }

  // ---- taps
  function onTableTap(t: DiningTable) {
    if (mergeMode) {
      setSelectedIds((ids) => (ids.includes(t.id) ? ids.filter((i) => i !== t.id) : [...ids, t.id]));
      return;
    }
    if (t.status === "occupied") {
      router.push(`/table/${t.id}`);
      return;
    }
    setActiveTable(t);
  }

  function isSelectable(t: DiningTable) {
    if (t.status === "cleaning" || t.groupId !== null) return false;
    return !mergeSection || mergeSection === t.sectionId;
  }

  function exitMerge() {
    setMergeMode(false);
    setSelectedIds([]);
    setMergeSheetOpen(false);
  }

  // ---- actions
  async function openTable(partySize: number) {
    if (!activeTable) return;
    const ok = await run(`/api/tables/${activeTable.id}/open`, { partySize }, `Table ${activeTable.number} is now open`);
    if (ok) setActiveTable(null);
  }

  async function changeStatus(status: ManualStatus) {
    if (!activeTable) return;
    const ok = await run(
      `/api/tables/${activeTable.id}/status`,
      { status },
      `Table ${activeTable.number} marked ${STATUS_LABEL[status]}`
    );
    if (ok) setActiveTable(null);
  }

  async function confirmMerge(partySize: number) {
    const nums = [...selectedTables].sort((a, b) => a.number - b.number).map((t) => t.number);
    const ok = await run("/api/merge", { tableIds: selectedIds, partySize }, `Tables ${nums.join(" + ")} merged`);
    if (ok) exitMerge();
  }

  // ---- render
  if (!floor) {
    return (
      <div className="message-page">
        {loadError ? (
          <>
            <h1>Floor unavailable</h1>
            <p>{loadError}</p>
            <div className="message-actions">
              <button className="btn btn-primary btn-lg" onClick={refresh}>
                Try Again
              </button>
            </div>
          </>
        ) : (
          <p className="loading">Loading floor…</p>
        )}
      </div>
    );
  }

  const visibleSections = floor.sections.filter((s) => filter === "all" || s.id === filter);
  const visibleTables = floor.tables.filter((t) => filter === "all" || t.sectionId === filter);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, visibleTables.filter((t) => t.status === s).length]));

  return (
    <div className={`floor ${mergeMode ? "is-merging" : ""}`}>
      {/* Section tabs + merge toggle */}
      <div className="floor-toolbar">
        <div className="section-tabs" role="tablist" aria-label="Sections">
          {[{ id: "all" as const, name: "All Sections" }, ...floor.sections].map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={filter === s.id}
              className={`section-tab ${filter === s.id ? "is-active" : ""}`}
              onClick={() => chooseFilter(s.id)}
            >
              {s.name}
              <span className="tab-count">
                {floor.tables.filter((t) => (s.id === "all" || t.sectionId === s.id) && t.status === "free").length} free
              </span>
            </button>
          ))}
        </div>
        {mergeMode ? (
          <button className="btn btn-secondary btn-lg" onClick={exitMerge}>
            Cancel Merge
          </button>
        ) : (
          <button className="btn btn-dark btn-lg" onClick={() => setMergeMode(true)}>
            Merge Tables
          </button>
        )}
      </div>

      {/* Legend with live counts */}
      <div className="legend">
        {STATUSES.map((s) => (
          <div key={s} className={`legend-item status-${s}`}>
            <span className="legend-swatch" aria-hidden />
            {STATUS_LABEL[s]} <strong>{counts[s]}</strong>
          </div>
        ))}
      </div>

      {mergeMode && (
        <div className="merge-banner">
          Tap two or more tables in the same section to merge them for a large party.
        </div>
      )}

      {visibleSections.map((section) => {
        const tables = floor.tables.filter((t) => t.sectionId === section.id);
        const seenGroups = new Set<number>();
        const look = SECTION_LOOK[section.id];
        // Hovering (or focusing) a card turns that section's 360° view to face the table.
        const hover = look ? (t: DiningTable) => setPanoFocus({ id: t.id, n: Date.now() }) : undefined;
        return (
          <section
            key={section.id}
            className={`floor-section section-${section.id} ${look ? "has-photo" : ""}`}
            style={look ? ({ "--section-photo": `url(${look.photo.src})` } as React.CSSProperties) : undefined}
          >
            {look && <div className="section-eyebrow">{look.eyebrow}</div>}
            <h2 className="section-title">
              {section.name}
              <span className="section-sub">
                {tables.length} tables · {tables.filter((t) => t.status === "free").length} free
              </span>
            </h2>
            {look && (
              <DiningPanorama
                photo={look.photo}
                areaName={section.name}
                tables={tables}
                focus={panoFocus && tables.some((t) => t.id === panoFocus.id) ? panoFocus : null}
                selectedIds={mergeMode ? selectedIds : []}
                onTableTap={onTableTap}
              />
            )}
            <div className="table-grid">
              {tables.map((t) => {
                if (t.groupId !== null) {
                  if (seenGroups.has(t.groupId)) return null;
                  seenGroups.add(t.groupId);
                  const group = groupsById.get(t.groupId);
                  if (group) {
                    return (
                      <MergedGroup
                        key={`g${group.id}`}
                        group={group}
                        tables={group.tableIds.map((id) => tablesById.get(id)!).filter(Boolean)}
                        now={now}
                        mergeMode={mergeMode}
                        onTap={onTableTap}
                        onHover={hover}
                      />
                    );
                  }
                }
                return (
                  <TableCard
                    key={t.id}
                    table={t}
                    now={now}
                    onTap={onTableTap}
                    onHover={hover}
                    index={t.number}
                    selectMode={mergeMode}
                    selected={selectedIds.includes(t.id)}
                    selectable={isSelectable(t)}
                  />
                );
              })}
            </div>
          </section>
        );
      })}

      {mergeMode && (
        <div className="merge-bar">
          <div className="merge-bar-info">
            {selectedTables.length === 0
              ? "No tables selected"
              : `${selectedTables.length} selected · Tables ${[...selectedTables]
                  .sort((a, b) => a.number - b.number)
                  .map((t) => t.number)
                  .join(" + ")} · ${selectedTables.reduce((s, t) => s + t.capacity, 0)} seats`}
          </div>
          <button className="btn btn-secondary btn-lg" onClick={exitMerge}>
            Cancel
          </button>
          <button
            className="btn btn-primary btn-lg"
            disabled={selectedTables.length < 2}
            onClick={() => setMergeSheetOpen(true)}
          >
            Continue
          </button>
        </div>
      )}

      {activeTable && (
        <TableActionSheet
          key={activeTable.id}
          table={activeTable}
          section={floor.sections.find((s) => s.id === activeTable.sectionId)}
          busy={busy}
          onClose={() => setActiveTable(null)}
          onOpen={openTable}
          onStatus={changeStatus}
        />
      )}

      {mergeSheetOpen && selectedTables.length >= 2 && (
        <MergeSheet
          tables={selectedTables}
          busy={busy}
          onClose={() => setMergeSheetOpen(false)}
          onConfirm={confirmMerge}
        />
      )}

      {toast.node}
    </div>
  );
}

function MergedGroup({
  group,
  tables,
  now,
  mergeMode,
  onTap,
  onHover,
}: {
  group: TableGroup;
  tables: DiningTable[];
  now: number;
  mergeMode: boolean;
  onTap: (t: DiningTable) => void;
  onHover?: (t: DiningTable) => void;
}) {
  const seats = group.seats;
  return (
    <div className="merged-group" style={{ gridColumn: `span ${Math.min(tables.length, 4)}` }}>
      <div className="merged-head">
        <span className="merged-badge">Merged</span>
        <span className="merged-label">Tables {group.tableNumbers.join(" + ")}</span>
        <span className="merged-meta">
          {guests(group.partySize)} · {seats} seats · {formatElapsed(group.openedAt, now)}
        </span>
      </div>
      <div className="merged-tables">
        {tables.map((t) => (
          <TableCard
            key={t.id}
            table={t}
            now={now}
            onTap={onTap}
            onHover={onHover}
            index={t.number}
            inGroup
            selectMode={mergeMode}
            selectable={false}
          />
        ))}
      </div>
    </div>
  );
}
