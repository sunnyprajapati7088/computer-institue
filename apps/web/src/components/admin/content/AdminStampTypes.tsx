"use client";

import { formatINR, stampTypeSchema, type AdminStampTypeDto } from "@vc/shared";
import { useRef, useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPatch, apiPost } from "@/lib/api";
import { ActiveBadge, ConfirmDialog, FormError, LoadState, PageHeading, SuccessNotice, TableRegion, TD, TH, THEAD, useWriteForm, validate } from "./common";

function StampTypeForm({ stamp, onClose, onSaved }: { stamp?: AdminStampTypeDto; onClose: () => void; onSaved: (s: AdminStampTypeDto, created: boolean) => void }) {
  const editing = Boolean(stamp);
  const [v, setV] = useState({
    name: stamp?.name ?? "",
    size: stamp?.size ?? "",
    price: stamp ? String(stamp.price) : "",
    description: stamp?.description ?? "",
    sort: String(stamp?.sort ?? 0),
    isActive: stamp?.isActive ?? true,
  });
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, busy, submit } = useWriteForm();
  const set = (k: keyof typeof v, value: string | boolean) => setV((s) => ({ ...s, [k]: value }));

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(
      formRef.current,
      () => {
        const r = validate(stampTypeSchema, { ...v, sort: v.sort || "0" });
        if (v.price.trim() !== "") return r;
        return { ok: false as const, errors: { ...(r.ok ? {} : r.errors), price: "Price is required" } };
      },
      async (data) => {
        const saved = editing
          ? await apiPatch<AdminStampTypeDto>(`/admin/stamp-types/${encodeURIComponent(stamp!.id)}`, data)
          : await apiPost<AdminStampTypeDto>("/admin/stamp-types", data);
        onSaved(saved, !editing);
      },
    );
  }

  return (
    <Dialog title={editing ? `Edit ${stamp!.name}` : "Add a stamp type"} onClose={onClose} busy={busy}>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-4" data-testid="stamp-type-form">
        <Field label="Name" required error={errors.name}>
          <Input name="name" value={v.name} maxLength={80} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Size" required error={errors.size} hint="e.g. 38 × 14 mm" className="sm:col-span-1">
            <Input name="size" value={v.size} maxLength={40} onChange={(e) => set("size", e.target.value)} />
          </Field>
          <Field label="Price (₹)" required error={errors.price}>
            <Input name="price" type="number" inputMode="numeric" min={0} max={100000} value={v.price} onChange={(e) => set("price", e.target.value)} />
          </Field>
          <Field label="Sort order" error={errors.sort} hint="Lower first">
            <Input name="sort" type="number" inputMode="numeric" min={0} max={9999} value={v.sort} onChange={(e) => set("sort", e.target.value)} />
          </Field>
        </div>
        <Field label="Description" required error={errors.description} hint="3 to 500 characters.">
          <Textarea name="description" rows={3} maxLength={500} value={v.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Checkbox name="isActive" label="Active (shown on the stamps page and in the order form)" checked={v.isActive} onChange={(e) => set("isActive", e.target.checked)} />
        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} data-testid="stamp-type-save">
            {editing ? "Save changes" : "Add stamp type"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** /admin/stamp-types (ADMIN only): active types first, then switched-off ones; add, edit, switch on/off, sort. */
export function AdminStampTypes() {
  const { data, error, errorStatus, reload, setData } = usePortalQuery<AdminStampTypeDto[]>("/admin/stamp-types");
  const [editing, setEditing] = useState<AdminStampTypeDto | "new" | null>(null);
  const [toggling, setToggling] = useState<AdminStampTypeDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const state = LoadState({ data, error, errorStatus, reload });
  if (errorStatus === 403) return state;

  const sorted = [...(data ?? [])].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  const sections = [
    { key: "active", title: "Shown on the site", items: sorted.filter((s) => s.isActive) },
    { key: "inactive", title: "Switched off", items: sorted.filter((s) => !s.isActive) },
  ].filter((s) => s.items.length > 0);

  function replace(saved: AdminStampTypeDto) {
    if (!data) return;
    setData(data.some((s) => s.id === saved.id) ? data.map((s) => (s.id === saved.id ? saved : s)) : [...data, saved]);
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Stamp types"
        titleHi="स्टाम्प के प्रकार"
        intro="Stamp types and prices on the stamps page and in the stamp order form. Changes reach the public site within about a minute."
        actions={
          <Button onClick={() => setEditing("new")} disabled={!data} leftIcon={<Icon name="stamp" size={18} />} data-testid="add-stamp-type">
            Add stamp type
          </Button>
        }
      />
      <SuccessNotice message={notice} />
      {state ??
        (sections.length === 0 ? (
          <Card className="text-center" data-testid="admin-empty">
            No stamp types yet.
          </Card>
        ) : (
          sections.map((sec) => (
            <section key={sec.key} aria-labelledby={`stamps-${sec.key}`} className="space-y-2">
              <h2 id={`stamps-${sec.key}`} className="text-lg font-semibold">
                {sec.title} <span className="font-normal text-ink-soft">({sec.items.length})</span>
              </h2>
              <TableRegion label={`Stamp types: ${sec.title}`}>
                <table className="w-full min-w-[44rem] text-left">
                  <caption className="sr-only">Stamp types {sec.title.toLowerCase()}, with size, price, sort order and status</caption>
                  <thead className={THEAD}>
                    <tr>
                      <th scope="col" className={TH}>Stamp type</th>
                      <th scope="col" className={TH}>Size</th>
                      <th scope="col" className={`${TH} text-right`}>Price</th>
                      <th scope="col" className={`${TH} text-right`}>Sort</th>
                      <th scope="col" className={TH}>Status</th>
                      <th scope="col" className={TH}>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {sec.items.map((s) => (
                      <tr key={s.id} data-testid="stamp-type-row" data-id={s.id} data-active={String(s.isActive)}>
                        <th scope="row" className={`${TD} font-normal`}>
                          <span className="block font-semibold text-ink">{s.name}</span>
                          <span className="block max-w-sm text-sm text-ink-soft">{s.description}</span>
                        </th>
                        <td className={`${TD} whitespace-nowrap`}>{s.size}</td>
                        <td className={`${TD} text-right tabular-nums`}>{formatINR(s.price)}</td>
                        <td className={`${TD} text-right tabular-nums`}>{s.sort}</td>
                        <td className={TD}>
                          <ActiveBadge active={s.isActive} />
                        </td>
                        <td className={TD}>
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button size="sm" variant="outline" onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`}>
                              Edit
                            </Button>
                            <Button size="sm" variant={s.isActive ? "danger" : "success"} onClick={() => setToggling(s)} aria-label={`${s.isActive ? "Switch off" : "Switch on"} ${s.name}`}>
                              {s.isActive ? "Switch off" : "Switch on"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableRegion>
            </section>
          ))
        ))}
      {editing ? (
        <StampTypeForm
          stamp={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved, created) => {
            replace(saved);
            setEditing(null);
            setNotice(created ? `"${saved.name}" has been added.` : `"${saved.name}" has been saved.`);
          }}
        />
      ) : null}
      {toggling ? (
        <ConfirmDialog
          title={`${toggling.isActive ? "Switch off" : "Switch on"} ${toggling.name}?`}
          confirmLabel={toggling.isActive ? "Switch off" : "Switch on"}
          confirmVariant={toggling.isActive ? "danger" : "success"}
          onClose={() => setToggling(null)}
          onConfirm={async () => {
            const saved = await apiPatch<AdminStampTypeDto>(`/admin/stamp-types/${encodeURIComponent(toggling.id)}`, { isActive: !toggling.isActive });
            replace(saved);
            setToggling(null);
            setNotice(saved.isActive ? `"${saved.name}" is shown again.` : `"${saved.name}" has been switched off.`);
          }}
        >
          <p className="text-sm">
            {toggling.isActive
              ? "It will be hidden from the stamps page and cannot be chosen in new orders. Existing orders keep it."
              : "It will be shown on the stamps page and in the order form again."}
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
