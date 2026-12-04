import "server-only";
import { getDb } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { onGroupSplit, onTablesReleased } from "@/modules/lifecycle";
import type {
  DiningTable,
  FloorState,
  ManualStatus,
  Section,
  SectionId,
  TableDetail,
  TableGroup,
  TableStatus,
} from "./types";

/*
 * All business rules for table management live here. API routes are thin
 * wrappers around these functions, so later modules (e.g. orders) can call
 * them directly and reuse the same rules.
 */

interface TableRow {
  id: number;
  number: number;
  section_id: SectionId;
  capacity: number;
  status: TableStatus;
  party_size: number | null;
  opened_at: string | null;
  group_id: number | null;
}

interface GroupRow {
  id: number;
  party_size: number;
  opened_at: string;
}

const MAX_PARTY = 100;

function toTable(r: TableRow): DiningTable {
  return {
    id: r.id,
    number: r.number,
    sectionId: r.section_id,
    capacity: r.capacity,
    status: r.status,
    partySize: r.party_size,
    openedAt: r.opened_at,
    groupId: r.group_id,
  };
}

const nowIso = () => new Date().toISOString();

function logEvent(tableId: number, event: string, details?: string) {
  getDb()
    .prepare("INSERT INTO table_events (table_id, event, details, created_at) VALUES (?, ?, ?, ?)")
    .run(tableId, event, details ?? null, nowIso());
}

function getTableRow(id: number): TableRow {
  const row = getDb().prepare("SELECT * FROM dining_tables WHERE id = ?").get(id) as TableRow | undefined;
  if (!row) throw new UserError("That table could not be found.");
  return row;
}

function getGroupTables(groupId: number): TableRow[] {
  return getDb()
    .prepare("SELECT * FROM dining_tables WHERE group_id = ? ORDER BY number")
    .all(groupId) as TableRow[];
}

function validatePartySize(partySize: unknown): number {
  const n = Number(partySize);
  if (!Number.isInteger(n) || n < 1) throw new UserError("Please enter how many guests are in the party.");
  if (n > MAX_PARTY) throw new UserError(`Party size can't be more than ${MAX_PARTY}.`);
  return n;
}

function closeGroup(groupId: number) {
  getDb().prepare("UPDATE table_groups SET closed_at = ? WHERE id = ?").run(nowIso(), groupId);
}

// ---------------------------------------------------------------- queries

export function getFloorState(): FloorState {
  const db = getDb();
  const sections = db
    .prepare("SELECT id, name FROM sections ORDER BY sort_order")
    .all() as Section[];
  const tables = (db.prepare("SELECT * FROM dining_tables ORDER BY number").all() as TableRow[]).map(toTable);
  const groupRows = db
    .prepare("SELECT id, party_size, opened_at FROM table_groups WHERE closed_at IS NULL ORDER BY id")
    .all() as GroupRow[];

  const groups: TableGroup[] = groupRows.map((g) => {
    const members = tables.filter((t) => t.groupId === g.id);
    return {
      id: g.id,
      partySize: g.party_size,
      openedAt: g.opened_at,
      seats: members.reduce((sum, t) => sum + t.capacity, 0),
      tableIds: members.map((t) => t.id),
      tableNumbers: members.map((t) => t.number),
    };
  });

  return { sections, tables, groups };
}

export function getTableDetail(tableId: number): TableDetail {
  const state = getFloorState();
  const table = state.tables.find((t) => t.id === tableId);
  if (!table) throw new UserError("That table could not be found.");
  const section = state.sections.find((s) => s.id === table.sectionId)!;
  const group = table.groupId ? state.groups.find((g) => g.id === table.groupId) ?? null : null;
  return { table, section, group };
}

// ---------------------------------------------------------------- actions

/** Seat a party at a Free (or Reserved) table. */
export function openTable(tableId: number, partySizeInput: unknown) {
  const partySize = validatePartySize(partySizeInput);
  const db = getDb();
  db.transaction(() => {
    const t = getTableRow(tableId);
    if (t.status === "occupied") throw new UserError(`Table ${t.number} is already occupied.`);
    if (t.status === "cleaning")
      throw new UserError(`Table ${t.number} needs cleaning first. Mark it Free once it's ready.`);
    if (partySize > t.capacity)
      throw new UserError(
        `Table ${t.number} seats ${t.capacity}. For a party of ${partySize}, merge it with another table.`
      );
    const now = nowIso();
    db.prepare(
      "UPDATE dining_tables SET status = 'occupied', party_size = ?, opened_at = ?, group_id = NULL, updated_at = ? WHERE id = ?"
    ).run(partySize, now, now, tableId);
    logEvent(tableId, "opened", `party of ${partySize}`);
  })();
}

/**
 * Manually set a table to Free, Reserved or Needs Cleaning.
 * If the table is part of a merged group, the whole group is released together.
 */
export function setTableStatus(tableId: number, status: ManualStatus) {
  if (!["free", "reserved", "cleaning"].includes(status))
    throw new UserError("That status change isn't available.");
  const db = getDb();
  db.transaction(() => {
    const t = getTableRow(tableId);
    const affected = t.group_id ? getGroupTables(t.group_id) : [t];
    if (t.group_id) closeGroup(t.group_id);
    const now = nowIso();
    const update = db.prepare(
      "UPDATE dining_tables SET status = ?, party_size = NULL, opened_at = NULL, group_id = NULL, updated_at = ? WHERE id = ?"
    );
    for (const row of affected) {
      update.run(status, now, row.id);
      logEvent(row.id, `status:${status}`);
    }
    const ids = affected.map((r) => r.id);
    for (const listener of onTablesReleased) listener(ids);
  })();
}

/** Merge two or more tables in the same section into one occupied group. */
export function mergeTables(tableIdsInput: unknown, partySizeInput: unknown) {
  if (!Array.isArray(tableIdsInput)) throw new UserError("Please select the tables to merge.");
  const tableIds = [...new Set(tableIdsInput.map(Number))];
  if (tableIds.length < 2) throw new UserError("Select at least two tables to merge.");
  const partySize = validatePartySize(partySizeInput);

  const db = getDb();
  return db.transaction(() => {
    const rows = tableIds.map(getTableRow).sort((a, b) => a.number - b.number);

    const sections = new Set(rows.map((r) => r.section_id));
    if (sections.size > 1) throw new UserError("Only tables in the same section can be merged.");

    const grouped = rows.find((r) => r.group_id !== null);
    if (grouped) throw new UserError(`Table ${grouped.number} is already part of a merged group.`);

    const dirty = rows.find((r) => r.status === "cleaning");
    if (dirty) throw new UserError(`Table ${dirty.number} needs cleaning before it can be merged.`);

    const totalSeats = rows.reduce((sum, r) => sum + r.capacity, 0);
    if (partySize > totalSeats)
      throw new UserError(
        `These tables seat ${totalSeats} in total. Add another table for a party of ${partySize}.`
      );

    const now = nowIso();
    // Keep the earliest open time if any of the tables was already seated.
    const openedAt =
      rows
        .map((r) => r.opened_at)
        .filter((v): v is string => !!v)
        .sort()[0] ?? now;

    const groupId = Number(
      db
        .prepare("INSERT INTO table_groups (party_size, opened_at, created_at) VALUES (?, ?, ?)")
        .run(partySize, openedAt, now).lastInsertRowid
    );

    const update = db.prepare(
      "UPDATE dining_tables SET status = 'occupied', party_size = NULL, opened_at = ?, group_id = ?, updated_at = ? WHERE id = ?"
    );
    const label = rows.map((r) => r.number).join(" + ");
    for (const r of rows) {
      update.run(openedAt, groupId, now, r.id);
      logEvent(r.id, "merged", `tables ${label}, party of ${partySize}`);
    }
    return groupId;
  })();
}

/**
 * Undo a merge: the lowest-numbered table keeps the party, the other tables become Free.
 */
export function unmergeGroup(groupIdInput: unknown) {
  const groupId = Number(groupIdInput);
  const db = getDb();
  db.transaction(() => {
    const group = db
      .prepare("SELECT id, party_size, opened_at FROM table_groups WHERE id = ? AND closed_at IS NULL")
      .get(groupId) as GroupRow | undefined;
    if (!group) throw new UserError("Those tables are no longer merged.");
    const [lead, ...rest] = getGroupTables(groupId);
    closeGroup(groupId);
    const now = nowIso();
    db.prepare(
      "UPDATE dining_tables SET status = 'occupied', party_size = ?, opened_at = ?, group_id = NULL, updated_at = ? WHERE id = ?"
    ).run(group.party_size, group.opened_at, now, lead.id);
    logEvent(lead.id, "unmerged", "kept party");
    const free = db.prepare(
      "UPDATE dining_tables SET status = 'free', party_size = NULL, opened_at = NULL, group_id = NULL, updated_at = ? WHERE id = ?"
    );
    for (const r of rest) {
      free.run(now, r.id);
      logEvent(r.id, "unmerged", "released");
    }
    for (const listener of onGroupSplit) listener(lead.id, rest.map((r) => r.id));
  })();
}
