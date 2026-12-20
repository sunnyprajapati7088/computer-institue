"use client";

import { GALLERY_IMAGE_FIELD, galleryImageSchema, galleryImageUpdateSchema, UPLOAD_LIMITS, type AdminGalleryImageDto } from "@vc/shared";
import Image from "next/image";
import { useRef, useState, type FormEvent } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Field, FileInput, Input } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { apiDelete, apiPatch, apiPost } from "@/lib/api";
import { ConfirmDialog, FormError, LoadState, PageHeading, SuccessNotice, formatDateTimeIST, useWriteForm, validate } from "./common";

const bySort = (a: AdminGalleryImageDto, b: AdminGalleryImageDto) => a.sort - b.sort || a.createdAt.localeCompare(b.createdAt);

/** Upload a photo with caption, Hindi caption and sort (multipart; image checked by type and size here and by its bytes on the server). */
export function GalleryUpload({ onUploaded }: { onUploaded: (img: AdminGalleryImageDto) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [captionHi, setCaptionHi] = useState("");
  const [sort, setSort] = useState("0");
  const [resetKey, setResetKey] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, setErrors, formError, busy, submit } = useWriteForm();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(
      formRef.current,
      () => {
        const r = validate(galleryImageSchema, { caption, captionHi, sort: sort || "0" });
        if (file) return r;
        return { ok: false as const, errors: { ...(r.ok ? {} : r.errors), [GALLERY_IMAGE_FIELD]: "Choose a photo to upload" } };
      },
      async (data) => {
        const body = new FormData();
        body.append(GALLERY_IMAGE_FIELD, file!, file!.name);
        body.append("caption", data.caption);
        if (data.captionHi) body.append("captionHi", data.captionHi);
        body.append("sort", String(data.sort));
        const img = await apiPost<AdminGalleryImageDto>("/admin/gallery", body);
        setFile(null);
        setCaption("");
        setCaptionHi("");
        setSort("0");
        setResetKey((k) => k + 1);
        onUploaded(img);
      },
    );
  }

  return (
    <Card>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-4" data-testid="gallery-upload" aria-labelledby="gallery-upload-title">
        <h2 id="gallery-upload-title" className="text-lg font-semibold">
          Upload a photo
        </h2>
        <Field label="Photo" required error={errors[GALLERY_IMAGE_FIELD]} hint="JPG, PNG or WEBP, up to 2 MB. Landscape photos look best.">
          <FileInput
            key={resetKey}
            name={GALLERY_IMAGE_FIELD}
            maxBytes={UPLOAD_LIMITS.maxBytes}
            types={UPLOAD_LIMITS.imageTypes}
            onFileChange={(f) => {
              setFile(f);
              if (f) setErrors((er) => ({ ...er, [GALLERY_IMAGE_FIELD]: undefined }));
            }}
            buttonLabel="Choose photo"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_8rem]">
          <Field label="Caption" required error={errors.caption}>
            <Input name="caption" value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} />
          </Field>
          <Field label="Hindi caption" hint="Optional" error={errors.captionHi}>
            <Input name="captionHi" lang="hi" value={captionHi} maxLength={200} onChange={(e) => setCaptionHi(e.target.value)} />
          </Field>
          <Field label="Sort order" error={errors.sort}>
            <Input name="sort" type="number" inputMode="numeric" min={0} max={9999} value={sort} onChange={(e) => setSort(e.target.value)} />
          </Field>
        </div>
        <FormError message={formError} />
        <Button type="submit" loading={busy} leftIcon={busy ? undefined : <Icon name="upload" size={18} />} data-testid="gallery-upload-submit">
          Upload photo
        </Button>
      </form>
    </Card>
  );
}

function GalleryEditDialog({ image, onClose, onSaved }: { image: AdminGalleryImageDto; onClose: () => void; onSaved: (img: AdminGalleryImageDto) => void }) {
  const [caption, setCaption] = useState(image.caption);
  const [captionHi, setCaptionHi] = useState(image.captionHi ?? "");
  const [sort, setSort] = useState(String(image.sort));
  const formRef = useRef<HTMLFormElement>(null);
  const { errors, formError, busy, submit } = useWriteForm();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(
      formRef.current,
      () => validate(galleryImageUpdateSchema, { caption, captionHi, sort: sort || "0" }),
      async (data) => onSaved(await apiPatch<AdminGalleryImageDto>(`/admin/gallery/${encodeURIComponent(image.id)}`, data)),
    );
  }

  return (
    <Dialog title="Edit photo details" onClose={onClose} busy={busy}>
      <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-4" data-testid="gallery-edit-form">
        <Field label="Caption" required error={errors.caption}>
          <Input name="caption" value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} />
        </Field>
        <Field label="Hindi caption" hint="Optional" error={errors.captionHi}>
          <Input name="captionHi" lang="hi" value={captionHi} maxLength={200} onChange={(e) => setCaptionHi(e.target.value)} />
        </Field>
        <Field label="Sort order" error={errors.sort} hint="Lower numbers are shown first.">
          <Input name="sort" type="number" inputMode="numeric" min={0} max={9999} value={sort} onChange={(e) => setSort(e.target.value)} />
        </Field>
        <FormError message={formError} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** /admin/gallery (ADMIN only): photo grid by sort order; upload, edit caption/sort, delete (permanent). */
export function AdminGallery() {
  const { data, error, errorStatus, reload, setData } = usePortalQuery<AdminGalleryImageDto[]>("/admin/gallery");
  const [editing, setEditing] = useState<AdminGalleryImageDto | null>(null);
  const [deleting, setDeleting] = useState<AdminGalleryImageDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const state = LoadState({ data, error, errorStatus, reload });
  if (errorStatus === 403) return state;
  const images = [...(data ?? [])].sort(bySort);

  return (
    <div className="space-y-6">
      <PageHeading
        title="Gallery"
        titleHi="गैलरी"
        intro="Photos on the public gallery page, in sort order (lower first). Changes reach the public site within about a minute."
      />
      <SuccessNotice message={notice} />
      {state ?? (
        <>
          <GalleryUpload
            onUploaded={(img) => {
              if (data) setData([...data, img]);
              setNotice(`Photo "${img.caption}" has been uploaded.`);
            }}
          />
          <section aria-labelledby="gallery-photos" className="space-y-3">
            <h2 id="gallery-photos" className="text-lg font-semibold">
              {images.length} {images.length === 1 ? "photo" : "photos"}
            </h2>
            {images.length === 0 ? (
              <Card className="text-center" data-testid="admin-empty">
                <Icon name="image" size={36} className="mx-auto text-brand-700" />
                <p className="mt-2 font-semibold">No photos yet</p>
                <p className="text-sm text-ink-soft">Upload the first photo above.</p>
              </Card>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {images.map((img) => (
                  <li key={img.id} data-testid="gallery-item" data-id={img.id}>
                    <figure className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
                      <div className="relative aspect-[4/3] bg-muted">
                        <Image src={img.url} alt={img.caption} fill unoptimized sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover" />
                      </div>
                      <figcaption className="space-y-1 p-4">
                        <p className="font-semibold break-words">{img.caption}</p>
                        {img.captionHi ? (
                          <p lang="hi" className="text-sm break-words text-ink-soft">
                            {img.captionHi}
                          </p>
                        ) : null}
                        <p className="text-xs text-ink-soft">
                          Sort {img.sort} · added {formatDateTimeIST(img.createdAt)}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-2">
                          <Button size="sm" variant="outline" onClick={() => setEditing(img)} aria-label={`Edit details of ${img.caption}`}>
                            Edit
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => setDeleting(img)} aria-label={`Delete ${img.caption}`} data-testid="gallery-delete">
                            Delete
                          </Button>
                        </div>
                      </figcaption>
                    </figure>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {editing ? (
        <GalleryEditDialog
          image={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            if (data) setData(data.map((x) => (x.id === saved.id ? saved : x)));
            setEditing(null);
            setNotice("The photo details have been saved.");
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Delete this photo permanently?"
          description={deleting.caption}
          confirmLabel="Delete permanently"
          confirmVariant="danger"
          testId="gallery-delete-confirm"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await apiDelete(`/admin/gallery/${encodeURIComponent(deleting.id)}`);
            if (data) setData(data.filter((x) => x.id !== deleting.id));
            setDeleting(null);
            setNotice(`Photo "${deleting.caption}" has been deleted.`);
          }}
        >
          <p className="text-sm">The photo and its stored file are removed for good. This cannot be undone.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
