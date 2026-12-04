import "server-only";
import { handleGroupSplit, handleTablesReleased } from "./billing/orders";

/*
 * Table lifecycle listeners. Module 1 (tables) calls these when tables change
 * state, so other modules can react without Module 1 knowing their details.
 * Add new listeners here (e.g. Module 3).
 */

/** Tables were set Free / Reserved / Needs Cleaning (the seating ended). */
export const onTablesReleased: ((tableIds: number[]) => void)[] = [handleTablesReleased];

/** A merged group was separated; `leadTableId` keeps the party. */
export const onGroupSplit: ((leadTableId: number, releasedTableIds: number[]) => void)[] = [handleGroupSplit];
