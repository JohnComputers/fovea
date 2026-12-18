import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Figtree, Literata } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const literata = Literata({ subsets: ["latin"], variable: "--font-literata", display: "swap", preload: false });
const atkinson = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-atkinson", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "Fovea — speed reader", template: "%s · Fovea" },
  description: "Scan your books, keep a personal library and read one word at a time at your own speed.",
  applicationName: "Fovea",
  appleWebApp: { capable: true, title: "Fovea", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1012" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${figtree.variable} ${literata.variable} ${atkinson.variable}`}>
      <head>
        {/* Our own constant script: applies the saved colour theme before first paint so pages never flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
