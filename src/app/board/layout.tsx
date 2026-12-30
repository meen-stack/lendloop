"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Authenticated, AuthLoading, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { TopBar } from "@/components/TopBar";
import { Skeletons } from "@/components/Bits";

function Tabs() {
  const path = usePathname();
  const me = useQuery(api.users.me);
  const incoming = useQuery(api.loans.incoming, me ? {} : "skip");
  const waiting = incoming?.filter((l) => l.status === "pending").length ?? 0;
  const tabs = [
    { href: "/board", label: "All tools" },
    { href: "/board/listings", label: "My listings" },
    { href: "/board/requests", label: "My requests" },
    { href: "/board/incoming", label: "Incoming", count: waiting },
    ...(me?.role === "admin" ? [{ href: "/board/admin", label: "Admin" }] : []),
  ];
  return (
    <nav className="tabs" aria-label="Board">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className={path === t.href ? "on" : ""}>
          {t.label}
          {!!t.count && <span className="count">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export default function BoardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TopBar onBoard />
      <div className="in">
        <AuthLoading>
          <div className="page"><Skeletons /></div>
        </AuthLoading>
        <Authenticated>
          <Tabs />
          <div className="page">{children}</div>
        </Authenticated>
      </div>
    </>
  );
}
