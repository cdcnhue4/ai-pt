import Link from "next/link";
import { BottomNav, HeaderNav, ProfileLink } from "@/components/app-nav";
import { ThemeToggle } from "@/components/theme-toggle";

// Static shell for signed-in pages. It reads no session itself, so it renders
// instantly; each page checks auth inside its own Suspense boundary.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-4">
          <Link href="/plan" className="text-lg font-bold">
            AI <span className="text-primary">PT</span>
          </Link>
          <div className="flex items-center gap-1">
            <HeaderNav />
            <ThemeToggle />
            <ProfileLink />
          </div>
        </div>
      </header>
      {/* Bottom padding keeps content clear of the phone tab bar. */}
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-24 sm:pb-6">{children}</main>
      <BottomNav />
    </>
  );
}
