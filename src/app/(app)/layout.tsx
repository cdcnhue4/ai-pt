import Link from "next/link";
import { signOut } from "../(auth)/actions";

// Static shell for signed-in pages. It reads no session itself, so it renders
// instantly; each page checks auth inside its own Suspense boundary.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Link href="/plan" className="text-lg font-bold">
            AI <span className="text-primary">PT</span>
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            <Link href="/plan" className="rounded-lg px-2 py-2 font-medium hover:bg-muted">
              Lịch tập
            </Link>
            <Link href="/progress" className="rounded-lg px-2 py-2 font-medium hover:bg-muted">
              Tiến độ
            </Link>
            <Link href="/coach" className="rounded-lg px-2 py-2 font-medium hover:bg-muted">
              Coach
            </Link>
            <form action={signOut}>
              <button className="rounded-lg px-2 py-2 text-muted-foreground hover:bg-muted">Thoát</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
    </>
  );
}
