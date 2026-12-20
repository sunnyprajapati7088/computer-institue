"use client";

import { jansevaServiceSchema, jansevaServiceUpdateSchema, type AdminJansevaServiceDto } from "@vc/shared";
import { useRef, useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiPatch, apiPost } from "@/lib/api";
import { ActiveBadge, ConfirmDialog, FormError, LoadState, PageHeading, SuccessNotice, TableRegion, TD, TH, THEAD, useWriteForm, validate } from "./common";
import { slugify } from "./CourseForm";

const NEW_GROUP = "__new__";

interface Group {
  key: string;
  name: string;
  nameHi: string;
  services: AdminJansevaServiceDto[];
}

const bySort = (a: AdminJansevaServiceDto, b: AdminJansevaServiceDto) => a.sort - b.sort || a.name.localeCompare(b.name);

/** Groups in the order of their first service (by sort), services sorted inside. */
export function groupServices(items: AdminJansevaServiceDto[]): Group[] {
  const map = new Map<string, Group>();
  for (const s of [...items].sort(bySort)) {
    const g = map.get(s.group) ?? { key: s.group, name: s.groupName, nameHi: s.groupNameHi, services: [] };
    g.services.push(s);
    map.set(s.group, g);
  }
  return [...map.values()];
}

function JansevaForm({
  service,
  groups,
  onClose,
  onSaved,
}: {
  service?: AdminJansevaServiceDto;
  groups: Group[];
  onClose: () => void;
  onSaved: (s: AdminJansevaServiceDto, created: boolean) => void;
}) {
  const editing = Boolean(service);
  const [groupChoice, setGroupChoice] = useState(service?.group ?? groups[0]?.key ?? NEW_GROUP);
  const [v, setV] = useState({
    slug: service?.slug ?? "",
    group: "",
    groupName: "",
    groupNameHi: "",
    name: service?.name ?? "",
    nameHi: service?.nameHi ?? "",
    description: service?.description ?? "",
    sort: String(service?.sort ?? 0),
    isActive: service?.isActive ?? true,
  });
  const [slugTouched, setSlugTouched] = useState(editing);
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, busy, submit } = useWriteForm();
  const set = (k: keyof typeof v, value: string | boolean) => setV((s) => ({ ...s, [k]: value }));
  const isNew = groupChoice === NEW_GROUP;
  const chosen = groups.find((g) => g.key === groupChoice);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const groupFields = isNew
      ? { group: v.group.trim(), groupName: v.groupName, groupNameHi: v.groupNameHi }
      : { group: chosen?.key ?? "", groupName: chosen?.name ?? "", groupNameHi: chosen?.nameHi ?? "" };
    const body = { ...groupFields, name: v.name, nameHi: v.nameHi, description: v.description, sort: v.sort || "0", isActive: v.isActive };
    void submit(
      formRef.current,
      () => (editing ? validate(jansevaServiceUpdateSchema, body) : validate(jansevaServiceSchema, { ...body, slug: v.slug })),
      async (data) => {
        const saved = editing
          ? await apiPatch<AdminJansevaServiceDto>(`/admin/janseva-services/${encodeURIComponent(service!.id)}`, data)
          : await apiPost<AdminJansevaServiceDto>("/admin/janseva-services", data);
        onSaved(saved, !editing);
      },
    );
  }

  return (
    <Dialog title={editing ? `Edit ${service!.name}` : "Add a Janseva service"} onClose={onClose} busy={busy} className="max-w-2xl">
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-4" data-testid="janseva-form">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Service name" required error={errors.name}>
            <Input
              name="name"
              value={v.name}
              maxLength={120}
              onChange={(e) => setV((s) => ({ ...s, name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) }))}
            />
          </Field>
          <Field label="Hindi name" hint="Optional" error={errors.nameHi}>
            <Input name="nameHi" lang="hi" value={v.nameHi} maxLength={120} onChange={(e) => set("nameHi", e.target.value)} />
          </Field>
        </div>
        {editing ? (
          <p className="text-sm text-ink-soft">
            Short name: <span className="font-mono break-all">{service!.slug}</span> (cannot be changed)
          </p>
        ) : (
          <Field label="Short name (slug)" required error={errors.slug} hint="Lower-case letters, numbers and hyphens. Cannot be changed later.">
            <Input
              name="slug"
              value={v.slug}
              maxLength={80}
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value);
              }}
            />
          </Field>
        )}
        <Field label="Group" required error={!isNew ? errors.group : undefined} hint="Services are listed under their group on the Janseva Kendra page.">
          <Select name="groupChoice" value={groupChoice} onChange={(e) => setGroupChoice(e.target.value)}>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name}
              </option>
            ))}
            <option value={NEW_GROUP}>New group…</option>
          </Select>
        </Field>
        {isNew ? (
          <div className="grid gap-4 rounded-md border border-border p-3 sm:grid-cols-3">
            <Field label="Group key" required error={errors.group} hint="Short, e.g. certificates">
              <Input name="group" value={v.group} maxLength={40} autoCapitalize="none" onChange={(e) => set("group", e.target.value)} />
            </Field>
            <Field label="Group name" required error={errors.groupName}>
              <Input name="groupName" value={v.groupName} maxLength={80} onChange={(e) => set("groupName", e.target.value)} />
            </Field>
            <Field label="Hindi group name" required error={errors.groupNameHi}>
              <Input name="groupNameHi" lang="hi" value={v.groupNameHi} maxLength={80} onChange={(e) => set("groupNameHi", e.target.value)} />
            </Field>
          </div>
        ) : null}
        <Field label="Description" required error={errors.description} hint="3 to 500 characters.">
          <Textarea name="description" rows={3} maxLength={500} value={v.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label="Sort order" error={errors.sort} hint="Lower numbers are listed first." className="sm:w-48">
          <Input name="sort" type="number" inputMode="numeric" min={0} max={9999} value={v.sort} onChange={(e) => set("sort", e.target.value)} />
        </Field>
        <Checkbox name="isActive" label="Active (shown on the website)" checked={v.isActive} onChange={(e) => set("isActive", e.target.checked)} />
        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} data-testid="janseva-save">
            {editing ? "Save changes" : "Add service"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** /admin/janseva-services (ADMIN only): services grouped as on the public page; add, edit, switch on/off, sort. */
export function AdminJanseva() {
  const { data, error, errorStatus, reload, setData } = usePortalQuery<AdminJansevaServiceDto[]>("/admin/janseva-services");
  const [editing, setEditing] = useState<AdminJansevaServiceDto | "new" | null>(null);
  const [toggling, setToggling] = useState<AdminJansevaServiceDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const state = LoadState({ data, error, errorStatus, reload });
  if (errorStatus === 403) return state;
  const groups = groupServices(data ?? []);

  function replace(saved: AdminJansevaServiceDto) {
    if (!data) return;
    setData(data.some((s) => s.id === saved.id) ? data.map((s) => (s.id === saved.id ? saved : s)) : [...data, saved]);
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Janseva services"
        titleHi="जनसेवा सेवाएं"
        intro="Services listed on the Janseva Kendra page. A switched-off service is hidden from the site. Changes reach the public site within about a minute."
        actions={
          <Button onClick={() => setEditing("new")} disabled={!data} leftIcon={<Icon name="landmark" size={18} />} data-testid="add-janseva">
            Add service
          </Button>
        }
      />
      <SuccessNotice message={notice} />
      {state ??
        (groups.length === 0 ? (
          <Card className="text-center" data-testid="admin-empty">
            No services yet.
          </Card>
        ) : (
          groups.map((g) => (
            <section key={g.key} aria-labelledby={`group-${g.key}`} className="space-y-2">
              <h2 id={`group-${g.key}`} className="text-lg font-semibold">
                {g.name}{" "}
                <span lang="hi" className="font-normal text-ink-soft">
                  {g.nameHi}
                </span>
              </h2>
              <TableRegion label={`${g.name} services`}>
                <table className="w-full min-w-[44rem] text-left">
                  <caption className="sr-only">{g.name}: services with sort order and status</caption>
                  <thead className={THEAD}>
                    <tr>
                      <th scope="col" className={TH}>Service</th>
                      <th scope="col" className={TH}>Description</th>
                      <th scope="col" className={`${TH} text-right`}>Sort</th>
                      <th scope="col" className={TH}>Status</th>
                      <th scope="col" className={TH}>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {g.services.map((s) => (
                      <tr key={s.id} data-testid="janseva-row" data-slug={s.slug} data-active={String(s.isActive)}>
                        <th scope="row" className={`${TD} font-normal`}>
                          <span className="block font-semibold text-ink">{s.name}</span>
                          {s.nameHi ? (
                            <span lang="hi" className="block text-sm text-ink-soft">
                              {s.nameHi}
                            </span>
                          ) : null}
                        </th>
                        <td className={`${TD} max-w-sm text-sm`}>{s.description}</td>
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
        <JansevaForm
          service={editing === "new" ? undefined : editing}
          groups={groups}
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
            const saved = await apiPatch<AdminJansevaServiceDto>(`/admin/janseva-services/${encodeURIComponent(toggling.id)}`, { isActive: !toggling.isActive });
            replace(saved);
            setToggling(null);
            setNotice(saved.isActive ? `"${saved.name}" is shown on the site again.` : `"${saved.name}" has been switched off.`);
          }}
        >
          <p className="text-sm">
            {toggling.isActive ? "The service will be hidden from the Janseva Kendra page." : "The service will be shown on the Janseva Kendra page again."}
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
