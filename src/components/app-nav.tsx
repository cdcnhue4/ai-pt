"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { cx } from "./ui";

// Main sections of the signed-in app. Desktop shows them in the header; phones get
// a bottom tab bar (thumb reach), so the header there only keeps the logo,
// theme toggle and profile.
//
// The current path is only known at request time, so each nav reads it inside
// <Suspense>; the fallback is the same nav with nothing highlighted, which keeps
// the shell prerenderable without a layout shift.

const SECTIONS = [
  { href: "/plan", label: "Tập luyện", match: ["/plan", "/workout"], icon: "M6 5v14M18 5v14M3 8v8M21 8v8M6 12h12" },
  { href: "/nutrition", label: "Dinh dưỡng", match: ["/nutrition"], icon: "M4 11h16a8 8 0 0 1-16 0zM8 7c0-2 2-2 2-4M12 7c0-2 2-2 2-4" },
  { href: "/progress", label: "Tiến độ", match: ["/progress"], icon: "M4 19V5M4 19h16M8 15l4-4 3 3 5-6" },
  { href: "/coach", label: "Coach", match: ["/coach"], icon: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" },
] as const;

function isActive(pathname: string, match: readonly string[]) {
  return match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
}

export function HeaderNav() {
  return (
    <Suspense fallback={<HeaderNavView pathname="" />}>
      <WithPath render={(p) => <HeaderNavView pathname={p} />} />
    </Suspense>
  );
}

function HeaderNavView({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Chính" className="hidden items-center gap-1 text-sm sm:flex">
      {SECTIONS.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          aria-current={isActive(pathname, s.match) ? "page" : undefined}
          className={cx("rounded-lg px-2 py-2 font-medium hover:bg-muted", isActive(pathname, s.match) && "text-primary")}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

export function BottomNav() {
  return (
    <Suspense fallback={<BottomNavView pathname="" />}>
      <WithPath render={(p) => <BottomNavView pathname={p} />} />
    </Suspense>
  );
}

function BottomNavView({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Chính"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-3xl grid-cols-4">
        {SECTIONS.map((s) => {
          const active = isActive(pathname, s.match);
          return (
            <li key={s.href}>
              <Link
                href={s.href}
                aria-current={active ? "page" : undefined}
                className={cx("flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active ? "text-primary" : "text-muted-foreground")}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={s.icon} />
                </svg>
                {s.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function ProfileLink() {
  return (
    <Suspense fallback={<ProfileLinkView pathname="" />}>
      <WithPath render={(p) => <ProfileLinkView pathname={p} />} />
    </Suspense>
  );
}

function WithPath({ render }: { render: (pathname: string) => ReactNode }) {
  return render(usePathname());
}

function ProfileLinkView({ pathname }: { pathname: string }) {
  const active = pathname === "/profile" || pathname === "/onboarding";
  return (
    <Link
      href="/profile"
      aria-label="Hồ sơ"
      title="Hồ sơ"
      aria-current={active ? "page" : undefined}
      className={cx("inline-flex size-9 items-center justify-center rounded-lg hover:bg-muted", active ? "text-primary" : "text-muted-foreground hover:text-foreground")}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </svg>
    </Link>
  );
}
