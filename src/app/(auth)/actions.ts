"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type AuthFormState = { error?: string; message?: string; email?: string } | undefined;

const credentials = z.object({
  email: z.email("Email không hợp lệ."),
  password: z.string().min(8, "Mật khẩu cần ít nhất 8 ký tự."),
});

/** Supabase auth error codes → Vietnamese messages. */
const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: "Email hoặc mật khẩu không đúng.",
  email_not_confirmed: "Bạn chưa xác nhận email. Hãy mở link trong email đăng ký.",
  user_already_exists: "Email này đã được đăng ký. Hãy đăng nhập.",
  email_exists: "Email này đã được đăng ký. Hãy đăng nhập.",
  weak_password: "Mật khẩu quá yếu. Hãy dùng ít nhất 8 ký tự, có cả chữ và số.",
  over_email_send_rate_limit: "Đã gửi quá nhiều email. Vui lòng thử lại sau ít phút.",
  over_request_rate_limit: "Thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
  email_address_invalid: "Email không hợp lệ.",
};

function parseCredentials(formData: FormData) {
  return credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
}

function authError(code: string | undefined, email: string): AuthFormState {
  return { error: (code && AUTH_ERRORS[code]) || "Có lỗi xảy ra, vui lòng thử lại.", email };
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = parseCredentials(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(formData.get("email") ?? "") };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return authError(error.code, parsed.data.email);

  redirect("/plan");
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = parseCredentials(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(formData.get("email") ?? "") };

  const origin = (await headers()).get("origin");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${origin}/auth/callback?next=/onboarding` },
  });
  if (error) return authError(error.code, parsed.data.email);

  // With "Confirm email" turned off in Supabase the user is signed in right away.
  if (data.session) redirect("/onboarding");

  return {
    message: `Đã gửi email xác nhận tới ${parsed.data.email}. Mở link trong email để kích hoạt tài khoản.`,
    email: parsed.data.email,
  };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
