import type { Metadata } from "next";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Student Registration",
  description: "Register as a student of Vishal Computer Education, Seohara and get your Student Registration ID.",
});

export default function RegisterPage() {
  return (
    <AuthLayout
      title="Student Registration"
      titleHi="पंजीकरण करें और अपना छात्र पोर्टल पाएं।"
      crumb="Student Registration"
      wide
      intro="Fill in your details and upload a clear photograph. A 6-digit verification code is emailed to you to confirm your account, and your unique Student Registration ID is generated automatically."
    >
      <RegisterForm />
    </AuthLayout>
  );
}
