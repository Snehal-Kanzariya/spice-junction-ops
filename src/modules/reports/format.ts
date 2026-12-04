// Display helpers for reports (safe on server and in the browser).

export { rupees } from "@/modules/billing/calc";

export function parseKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dayLabel(key: string, withWeekday = true): string {
  return parseKey(key).toLocaleDateString("en-IN", {
    weekday: withWeekday ? "short" : undefined,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function periodLabel(from: string, to: string): string {
  if (from === to) return dayLabel(from);
  const a = parseKey(from).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `${a} – ${dayLabel(to, false)}`;
}

export function shortDay(key: string): string {
  return parseKey(key).toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });
}

export function hourLabel(h: number): string {
  const suffix = h < 12 ? "AM" : "PM";
  const n = h % 12 === 0 ? 12 : h % 12;
  return `${n} ${suffix}`;
}

export function duration(mins: number | null): string {
  if (mins === null) return "—";
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")} min`;
}

export const pct = (n: number) => `${n.toFixed(1)}%`;

/** Compact rupees for chart axes, e.g. ₹1.2k */
export function rupeesShort(paise: number): string {
  const r = paise / 100;
  if (r >= 100000) return `₹${(r / 100000).toFixed(1)}L`;
  if (r >= 1000) return `₹${(r / 1000).toFixed(1)}k`;
  return `₹${Math.round(r)}`;
}
