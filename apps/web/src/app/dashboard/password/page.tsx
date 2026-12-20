import type { Metadata } from "next";
import { ChangePasswordForm } from "@/components/portal/ChangePasswordForm";
import { Card } from "@/components/ui/Card";

export const metadata: Metadata = { title: "Change Password", robots: { index: false, follow: false } };

export default function ChangePasswordPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">Change Password</h1>
        <p lang="hi" className="text-ink-soft">
          पासवर्ड बदलें
        </p>
      </div>
      <Card padding="lg">
        <ChangePasswordForm />
      </Card>
    </div>
  );
}
