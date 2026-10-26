import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { getUserId } from "@/lib/auth";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center px-4 py-12">
      <ThemeToggle className="absolute top-3 right-3" />
      <Link href="/" className="mb-8 text-xl font-bold">
        AI <span className="text-primary">PT</span>
      </Link>
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm">{children}</div>
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
    </main>
  );
}

/** Signed-in users have no business on /login or /signup. */
async function RedirectIfSignedIn() {
  if (await getUserId()) redirect("/plan");
  return null;
}
