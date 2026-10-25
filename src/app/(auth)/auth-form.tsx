"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Input, Label } from "@/components/ui";
import { signIn, signUp, type AuthFormState } from "./actions";

const COPY = {
  login: {
    action: signIn,
    title: "Đăng nhập",
    submit: "Đăng nhập",
    pending: "Đang đăng nhập...",
    switchText: "Chưa có tài khoản?",
    switchLink: { href: "/signup", label: "Đăng ký miễn phí" },
  },
  signup: {
    action: signUp,
    title: "Tạo tài khoản",
    submit: "Đăng ký",
    pending: "Đang tạo tài khoản...",
    switchText: "Đã có tài khoản?",
    switchLink: { href: "/login", label: "Đăng nhập" },
  },
} as const;

export function AuthForm({ mode }: { mode: keyof typeof COPY }) {
  const copy = COPY[mode];
  const [state, formAction] = useActionState<AuthFormState, FormData>(copy.action, undefined);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{copy.title}</h1>

      {state?.message ? (
        <Alert tone="info">{state.message}</Alert>
      ) : (
        <form action={formAction} className="space-y-4">
          {state?.error && <Alert>{state.error}</Alert>}

          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Mật khẩu</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={8}
              required
            />
            {mode === "signup" && <p className="text-xs text-muted-foreground">Ít nhất 8 ký tự.</p>}
          </div>

          <SubmitButton pendingText={copy.pending} className="w-full">
            {copy.submit}
          </SubmitButton>
        </form>
      )}

      <p className="text-center text-sm text-muted-foreground">
        {copy.switchText}{" "}
        <Link href={copy.switchLink.href} className="font-semibold text-primary hover:underline">
          {copy.switchLink.label}
        </Link>
      </p>
    </div>
  );
}
