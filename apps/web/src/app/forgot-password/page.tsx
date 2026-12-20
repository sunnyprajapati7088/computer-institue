import type { Metadata } from "next";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { ForgotPasswordFlow } from "@/components/auth/ForgotPasswordFlow";
import { privatePageMetadata } from "@/lib/seo";

export const metadata: Metadata = privatePageMetadata({
  title: "Reset Password",
  description: "Reset your student portal password with a 6-digit code sent to your registered email.",
});

export default function ForgotPasswordPage() {
  return (
    <AuthLayout
      title="Reset Password"
      titleHi="पासवर्ड रीसेट करें"
      crumb="Reset Password"
      intro="Enter your registered email. We will send a 6-digit code, then you can set a new password."
    >
      <ForgotPasswordFlow />
    </AuthLayout>
  );
}
