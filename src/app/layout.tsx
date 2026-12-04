import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/AppShell";
// Fonts are bundled with the app (no internet needed): Inter for text, Playfair Display for headings.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/playfair-display/600.css";
import "@fontsource/playfair-display/700.css";
import "./globals.css";
import "./billing.css";
import "./reports.css";
import "./theme.css";
import "./motion.css";
import "./typography.css";
import "./premium.css";

export const metadata: Metadata = {
  title: "Spice Junction Ops",
  description: "Restaurant operations for Spice Junction",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f7f1e8",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
