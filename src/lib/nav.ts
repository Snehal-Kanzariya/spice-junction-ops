// Sidebar navigation. Later modules add their screens here.
export type NavIcon = "floor" | "reports";

export const NAV_ITEMS: { href: string; label: string; icon: NavIcon; matches: string[] }[] = [
  { href: "/floor", label: "Floor", icon: "floor", matches: ["/floor", "/table", "/bill"] },
  { href: "/reports", label: "Reports", icon: "reports", matches: ["/reports"] },
];

/** Title shown in the top bar for the current screen. */
export function screenTitle(pathname: string): string {
  if (pathname.startsWith("/reports/print")) return "Day-End Report";
  if (pathname.startsWith("/reports")) return "Reports";
  if (pathname.includes("/invoice")) return "Invoice";
  if (pathname.startsWith("/bill")) return "Bill";
  if (pathname.startsWith("/table")) return "Table";
  return "Floor View";
}
