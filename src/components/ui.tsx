import Link from "next/link";
import type { ComponentProps } from "react";

// Small set of shared primitives. Styling lives in the class strings so pages
// stay readable; add a variant here instead of restyling buttons per page.

const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(" ");

const buttonVariants = {
  primary: "bg-primary text-primary-foreground hover:opacity-90",
  secondary: "border border-border bg-card hover:bg-muted",
  ghost: "hover:bg-muted",
};

type ButtonVariant = keyof typeof buttonVariants;

const buttonBase =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition disabled:pointer-events-none disabled:opacity-50";

export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button className={cx(buttonBase, buttonVariants[variant], className)} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={cx(buttonBase, buttonVariants[variant], className)} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cx(
        "h-11 w-full rounded-xl border border-border bg-card px-3 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/30",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cx(
        "min-h-24 w-full rounded-xl border border-border bg-card px-3 py-2 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/30",
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cx("text-sm font-medium", className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  // Two padding utilities on one element don't override each other by order in
  // Tailwind, so the default only applies when the caller sets none (p-0, p-4...).
  const ownPadding = /(^|\s)p-\S+/.test(className ?? "");
  return <div className={cx("rounded-2xl border border-border bg-card", !ownPadding && "p-5", className)} {...props} />;
}

export function Alert({ tone = "danger", className, ...props }: ComponentProps<"p"> & { tone?: "danger" | "info" }) {
  return (
    <p
      role="alert"
      className={cx(
        "rounded-xl px-4 py-3 text-sm",
        tone === "danger" ? "bg-danger-soft text-danger" : "bg-accent text-accent-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-2xl bg-muted", className)} />;
}

export { cx };
