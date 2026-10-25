import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Đăng ký – AI PT" };

export default function SignupPage() {
  return <AuthForm mode="signup" />;
}
