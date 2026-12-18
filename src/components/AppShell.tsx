"use client";

import { WifiOff } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { FirstRunSample } from "@/features/library/FirstRunSample";
import { useOnlineStatus } from "@/lib/hooks";
import { getSettings } from "@/lib/settings";
import { applyTheme } from "@/lib/theme";
import { BottomNav, SideRail } from "./Nav";
import { ServiceWorkerManager } from "./ServiceWorkerManager";
import { Toaster } from "./ui/Toast";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  // The reader is full-screen: no navigation chrome around the words.
  const isReader = pathname.startsWith("/read");
  useSystemThemeSync();

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:shadow-card"
      >
        Skip to content
      </a>
      {!isReader && <SideRail pathname={pathname} />}
      <div className={isReader ? "" : "pt-safe pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-24"}>
        {!isReader && <OfflineBanner />}
        <main id="main">{children}</main>
      </div>
      {!isReader && <BottomNav pathname={pathname} />}
      <Toaster placement={isReader ? "reader" : "page"} />
      <ServiceWorkerManager />
      <FirstRunSample />
    </>
  );
}

function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-surface-2 px-4 py-2 text-center text-sm text-muted">
      <WifiOff aria-hidden className="size-4 shrink-0" />
      You’re offline. Your library and books still work; search and downloads need a connection.
    </div>
  );
}

/** Follows the operating system's light/dark setting while the theme is "system". */
function useSystemThemeSync(): void {
  useEffect(() => {
    applyTheme(getSettings().theme);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      if (getSettings().theme === "system") applyTheme("system");
    };
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);
}
