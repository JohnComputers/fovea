import { ChartNoAxesColumn, House, LibraryBig, Plus, Settings, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Logo } from "./Logo";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
  isPrimary?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Home", icon: House, isActive: (p) => p === "/" },
  { href: "/library/", label: "Library", icon: LibraryBig, isActive: (p) => p.startsWith("/library") || p.startsWith("/book") },
  { href: "/add/", label: "Add Book", icon: Plus, isActive: (p) => p.startsWith("/add"), isPrimary: true },
  { href: "/stats/", label: "Statistics", icon: ChartNoAxesColumn, isActive: (p) => p.startsWith("/stats") || p.startsWith("/speed-test") },
  { href: "/settings/", label: "Settings", icon: Settings, isActive: (p) => p.startsWith("/settings") },
];

export function BottomNav({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/92 pb-safe backdrop-blur-xl md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const isActive = item.isActive(pathname);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex h-[4.25rem] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive ? "text-accent" : "text-muted hover:text-ink"
                }`}
              >
                {item.isPrimary ? (
                  <span className="flex size-9 items-center justify-center rounded-full bg-accent text-bg shadow-card">
                    <Icon aria-hidden className="size-5" strokeWidth={2.4} />
                  </span>
                ) : (
                  <Icon aria-hidden className="size-6" strokeWidth={isActive ? 2.2 : 1.7} />
                )}
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideRail({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Main" className="fixed inset-y-0 left-0 z-40 hidden w-24 flex-col items-center gap-1 border-r border-line bg-bg py-6 md:flex">
      <Link href="/" aria-label="Fovea home" className="mb-6 rounded-2xl">
        <Logo className="size-11" />
      </Link>
      {NAV_ITEMS.map((item) => {
        const isActive = item.isActive(pathname);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex h-16 w-20 flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-medium transition-colors ${
              isActive ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-ink"
            }`}
          >
            <Icon aria-hidden className="size-[22px]" strokeWidth={isActive ? 2.2 : 1.7} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
