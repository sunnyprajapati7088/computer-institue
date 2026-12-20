"use client";

import { ChangePasswordForm } from "@/components/portal/ChangePasswordForm";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useSession } from "@/lib/session";
import { PageHeader } from "./PageHeader";

/** /admin/account: own email and role, and Change Password (POST /me/password, same form as students). */
export function AdminAccount() {
  const { me } = useSession("none");
  return (
    <div className="space-y-6">
      <PageHeader title="My Account" titleHi="मेरा खाता" />
      <Card padding="lg">
        <h2 className="mb-2 text-lg font-bold">Signed in as</h2>
        <dl className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2">
          <dt className="text-ink-soft">Email</dt>
          <dd className="font-medium break-all" data-testid="account-email">
            {me ? me.email : <Skeleton inline className="h-5 w-48" />}
          </dd>
          <dt className="text-ink-soft">Role</dt>
          <dd className="font-medium" data-testid="account-role">
            {me ? (me.role === "ADMIN" ? "Administrator" : me.role === "STAFF" ? "Staff" : me.role) : <Skeleton inline className="h-5 w-24" />}
          </dd>
        </dl>
      </Card>
      <Card padding="lg">
        <h2 className="mb-4 text-lg font-bold">Change password</h2>
        <ChangePasswordForm />
      </Card>
    </div>
  );
}
