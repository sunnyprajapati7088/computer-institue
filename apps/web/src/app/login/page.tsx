import type { Metadata } from "next";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { LoginForm } from "@/components/auth/LoginForm";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Student Login",
  description: "Log in to the Vishal Computers student portal with your email or Student Registration ID.",
});

export default function LoginPage() {
  return (
    <AuthLayout
      title="Student Login"
      titleHi="छात्र लॉगिन"
      crumb="Student Login"
      intro="Login with your Email ID or Student Registration ID and your password."
    >
      <LoginForm />
    </AuthLayout>
  );
}
