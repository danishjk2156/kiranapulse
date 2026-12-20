"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { OfflineStatusPill } from "@/components/OfflineStatusPill";

const LINKS = [
  { href: "/store/senthil-stores", label: "Storefront", index: "01" },
  { href: "/dashboard", label: "Console", index: "02" },
  { href: "/dashboard/restock", label: "Restock", index: "03" },
  { href: "/dashboard/qr", label: "QR Card", index: "04" },
  { href: "/demo", label: "Demo", index: "05" },
] as const;

export function SiteHeader({
  dark = false,
  queueRefresh = 0,
}: {
  dark?: boolean;
  queueRefresh?: number;
}) {
  const pathname = usePathname();

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-150 print:hidden ${
        dark
          ? "border-white/15 bg-[#0F5C4D]/95 text-[#F7F5F0] backdrop-blur-md"
          : "border-[#111613]/14 bg-[#F7F5F0]/95 text-[#111613] backdrop-blur-md"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <Link
          href="/"
          className="flex shrink-0 items-baseline gap-2 whitespace-nowrap"
        >
          <span className="font-serif text-xl font-normal tracking-tight">
            Kirana<em className="italic">Pulse</em>
          </span>
          <span
            className={`hidden font-mono text-[10px] uppercase tracking-[0.18em] sm:inline ${
              dark ? "text-[#F7F5F0]/65" : "text-[#4A524D]"
            }`}
          >
            Chennai · 1 km
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 md:flex"
        >
          {LINKS.map((item) => {
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium transition-colors duration-150 ${
                  active
                    ? dark
                      ? "bg-[#F7F5F0] text-[#0F5C4D]"
                      : "bg-[#111613] text-[#F7F5F0]"
                    : dark
                      ? "text-[#F7F5F0]/80 hover:bg-white/10 hover:text-white"
                      : "text-[#4A524D] hover:bg-[#111613]/5 hover:text-[#111613]"
                }`}
              >
                <span className="font-mono text-[10px] opacity-60">
                  {item.index}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2.5">
          <div className="hidden sm:block">
            <OfflineStatusPill refreshTrigger={queueRefresh} />
          </div>
          <Link
            href="/store/senthil-stores"
            className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full bg-[#C8552E] px-4 text-xs font-semibold text-[#F7F5F0] transition-transform duration-150 hover:bg-[#B24926] active:scale-[0.98]"
          >
            Open Store →
          </Link>
        </div>
      </div>
    </header>
  );
}
