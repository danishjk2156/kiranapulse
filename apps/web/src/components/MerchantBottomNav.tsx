"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Camera, QrCode, ShoppingBag } from "lucide-react";

const NAV_ITEMS = [
  { href: "/store/senthil-stores", label: "Store", icon: ShoppingBag },
  { href: "/dashboard", label: "Live", icon: Activity },
  { href: "/dashboard/restock", label: "Restock", icon: Camera },
  { href: "/dashboard/qr", label: "QR", icon: QrCode },
] as const;

export function MerchantBottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#111613]/14 bg-[#F7F5F0]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <ul className="grid min-h-[58px] grid-cols-4 gap-1 px-2 py-1.5">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const isActive =
            href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(href);

          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors duration-150 ${
                  isActive
                    ? "bg-[#111613] text-[#F7F5F0]"
                    : "text-[#4A524D] hover:bg-[#111613]/5 hover:text-[#111613]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
