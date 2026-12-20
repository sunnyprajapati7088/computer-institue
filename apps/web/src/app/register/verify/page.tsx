import type { Metadata } from "next";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { VerifyEmailStep } from "@/components/auth/VerifyEmailStep";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Verify Your Email",
  description: "Enter the 6-digit code sent to your email to finish your student registration.",
});

/** Finish registration after a reload or from another device: email (or ?email=) + code. */
export default function RegisterVerifyPage() {
  return (
    <AuthLayout
      title="Verify Your Email"
      titleHi="ईमेल सत्यापन"
      crumb="Verify Email"
      intro="Enter the email you registered with and the 6-digit code we sent you to activate your student account."
    >
      <VerifyEmailStep emailEditable readEmailFromUrl />
    </AuthLayout>
  );
}
