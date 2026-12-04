// Shared types for the Table Management module. Safe to import on client and server.

export type TableStatus = "free" | "occupied" | "reserved" | "cleaning";
export type SectionId = "indoor" | "patio" | "private";

export interface Section {
  id: SectionId;
  name: string;
}

export interface DiningTable {
  id: number;
  number: number;
  sectionId: SectionId;
  capacity: number;
  status: TableStatus;
  partySize: number | null;
  openedAt: string | null; // ISO timestamp
  groupId: number | null;
}

export interface TableGroup {
  id: number;
  partySize: number;
  openedAt: string;
  seats: number; // combined capacity of all tables in the group
  tableIds: number[];
  tableNumbers: number[];
}

export interface FloorState {
  sections: Section[];
  tables: DiningTable[];
  groups: TableGroup[];
}

export interface TableDetail {
  table: DiningTable;
  section: Section;
  group: TableGroup | null;
}

export const STATUS_LABEL: Record<TableStatus, string> = {
  free: "Free",
  occupied: "Occupied",
  reserved: "Reserved",
  cleaning: "Needs Cleaning",
};

/** Manual status changes staff can make from the floor. */
export type ManualStatus = "free" | "reserved" | "cleaning";
