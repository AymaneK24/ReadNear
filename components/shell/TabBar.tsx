"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/lib/icons";

export const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/explore", label: "Explore", icon: "map" },
  { href: "/shelf", label: "Shelf", icon: "books" },
  { href: "/requests", label: "Requests", icon: "chat" },
  { href: "/profile", label: "Profile", icon: "person" },
];

/** Standard iOS tab bar, same markup as the prototype's #tabbar. */
export function TabBar({ pending = 0 }: { pending?: number }) {
  const path = usePathname();
  return (
    <nav id="tabbar" aria-label="Tabs">
      {TABS.map((t) => {
        const on = path === t.href;
        return (
          <Link key={t.href} href={t.href} className={on ? "on" : ""} aria-label={t.label} aria-current={on ? "page" : undefined}>
            <Icon name={t.icon} size={26} w={on ? 2.2 : 1.8} />
            {t.label}
            {t.href === "/requests" && pending > 0 && <span className="badge">{pending}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
