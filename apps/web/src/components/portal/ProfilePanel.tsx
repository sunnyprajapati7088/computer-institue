"use client";

import { STUDENT_PHOTO_FIELD, UPLOAD_LIMITS, updateProfileSchema, type PhotoDto, type ProfileDto } from "@vc/shared";
import { useState, type FormEvent, type ReactNode } from "react";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, FileInput, Input, Select, Textarea, formatBytes } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiPatch, apiPost, isApiRequestError } from "@/lib/api";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { GENDER_OPTIONS } from "@/lib/india";
import { formatPhone } from "@/lib/phone";
import { patchSession } from "@/lib/session";
import { Avatar } from "./Avatar";
import { PortalError } from "./PortalError";
import { isUnauthenticated, redirectToLogin, usePortalQuery } from "./usePortalQuery";

const GENDER_LABEL = Object.fromEntries(GENDER_OPTIONS.map((g) => [g.value, g.label])) as Record<string, string>;
const MAX_PHOTO = formatBytes(UPLOAD_LIMITS.maxBytes);

const formatDate = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-border py-2.5 last:border-0 sm:grid-cols-[11rem_1fr] sm:gap-2">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-medium break-words text-ink">{children || "—"}</dd>
    </div>
  );
}

function PhotoUploader({ profile, onUploaded }: { profile: ProfileDto; onUploaded: (url: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [key, setKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setDone(false);
    if (!file) {
      setError("Choose a new photo first.");
      return;
    }
    const body = new FormData();
    body.append(STUDENT_PHOTO_FIELD, file);
    setBusy(true);
    setError(null);
    try {
      const res = await apiPost<PhotoDto>("/me/photo", body, { onSlow: setSlow });
      onUploaded(res.photoUrl);
      setFile(null);
      setKey((k) => k + 1);
      setDone(true);
    } catch (err) {
      if (isUnauthenticated(err)) return redirectToLogin();
      if (isApiRequestError(err) && err.code === "PAYLOAD_TOO_LARGE") setError(`The photo is too large. Maximum size is ${MAX_PHOTO}.`);
      else if (isApiRequestError(err) && err.code === "UNSUPPORTED_MEDIA") setError("Please upload a JPG, PNG or WEBP photo.");
      else setError(isApiRequestError(err) && err.fields?.[STUDENT_PHOTO_FIELD] ? err.fields[STUDENT_PHOTO_FIELD] : submitErrorMessage(err));
    } finally {
      setBusy(false);
      setSlow(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4" aria-labelledby="photo-title">
      <div className="flex items-center gap-4">
        <Avatar src={profile.photoUrl} name={profile.fullName} size={96} />
        <div>
          <h2 id="photo-title" className="text-lg font-bold">
            Update Photograph
          </h2>
          <p className="text-sm text-ink-soft">Used on your admission form, dashboard and certificate.</p>
        </div>
      </div>
      <Field label="New photo" error={error} hideLabel>
        <FileInput key={key} name={STUDENT_PHOTO_FIELD} onFileChange={setFile} buttonLabel="Choose new photo" />
      </Field>
      {done ? <Alert tone="success">Your photo has been updated.</Alert> : null}
      <Button type="submit" variant="outline" loading={busy} disabled={!file && !busy} leftIcon={busy ? undefined : <Icon name="upload" size={16} />}>
        {busy ? "Uploading…" : "Upload Photo"}
      </Button>
      <SlowNotice show={slow} />
    </form>
  );
}

function EditProfileForm({ profile, onSaved, onCancel }: { profile: ProfileDto; onSaved: (p: ProfileDto) => void; onCancel: () => void }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const raw = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const parsed = updateProfileSchema.safeParse(raw);
    setFormError(null);
    if (!parsed.success) {
      const next = zodFieldErrors(parsed.error);
      setErrors(next);
      focusFirstInvalid(form, next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const saved = await apiPatch<ProfileDto>("/me/profile", parsed.data, { onSlow: setSlow });
      onSaved(saved);
    } catch (err) {
      if (isUnauthenticated(err)) return redirectToLogin();
      if (isApiRequestError(err) && err.fields) {
        setErrors(err.fields);
        focusFirstInvalid(form, err.fields);
      }
      setFormError(submitErrorMessage(err));
    } finally {
      setBusy(false);
      setSlow(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2" aria-labelledby="edit-title">
      <h2 id="edit-title" className="text-lg font-bold sm:col-span-2">
        Edit Profile
      </h2>
      <Field label="Full Name" labelHi="पूरा नाम" required error={errors.fullName}>
        <Input name="fullName" autoComplete="name" maxLength={80} defaultValue={profile.fullName} />
      </Field>
      <Field label="Father's Name" labelHi="पिता का नाम" required error={errors.fatherName}>
        <Input name="fatherName" maxLength={80} defaultValue={profile.fatherName} />
      </Field>
      <Field label="Mother's Name" labelHi="माता का नाम" error={errors.motherName}>
        <Input name="motherName" maxLength={80} defaultValue={profile.motherName ?? ""} />
      </Field>
      <Field label="Date of Birth" labelHi="जन्म तिथि" required error={errors.dob}>
        <Input name="dob" type="date" min="1940-01-01" defaultValue={profile.dob.slice(0, 10)} />
      </Field>
      <Field label="Gender" labelHi="लिंग" required error={errors.gender}>
        <Select name="gender" defaultValue={profile.gender} options={GENDER_OPTIONS} />
      </Field>
      <Field label="Mobile" labelHi="मोबाइल" required error={errors.mobile}>
        <Input name="mobile" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} defaultValue={profile.mobile} />
      </Field>
      <Field label="Address" labelHi="पता" required error={errors.address} className="sm:col-span-2">
        <Textarea name="address" rows={3} maxLength={300} defaultValue={profile.address} />
      </Field>
      <Field label="District" labelHi="जिला" required error={errors.district}>
        <Input name="district" maxLength={60} defaultValue={profile.district} />
      </Field>
      <p className="text-sm text-ink-soft sm:col-span-2">
        Email, Aadhaar, State, PIN code and Registration ID cannot be changed here. Please contact the institute to correct them.
      </p>
      {formError ? (
        <Alert tone="error" className="sm:col-span-2">
          {formError}
        </Alert>
      ) : null}
      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row">
        <Button type="submit" loading={busy}>
          {busy ? "Saving…" : "Save Changes"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
      <div className="sm:col-span-2">
        <SlowNotice show={slow} />
      </div>
    </form>
  );
}

/** My Profile: details (GET /me/profile), Edit Profile (PATCH /me/profile) and Update Photograph (POST /me/photo). */
export function ProfilePanel() {
  const { data: profile, error, loading, reload, setData } = usePortalQuery<ProfileDto>("/me/profile");
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  if (error) return <PortalError message={error} onRetry={reload} />;

  return (
    <div className="space-y-6" aria-busy={loading || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">My Profile</h1>
          <p lang="hi" className="text-ink-soft">
            मेरी प्रोफ़ाइल
          </p>
        </div>
        {profile && !editing ? (
          <Button
            variant="outline"
            leftIcon={<Icon name="user" size={16} />}
            onClick={() => {
              setSaved(false);
              setEditing(true);
            }}
          >
            Edit Profile
          </Button>
        ) : null}
      </div>

      {saved ? <Alert tone="success">Your profile has been updated.</Alert> : null}

      {!profile ? (
        <Card padding="lg" className="space-y-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Skeleton key={n} className="h-6 w-full" />
          ))}
        </Card>
      ) : (
        <>
          <Card padding="lg">
            {editing ? (
              <EditProfileForm
                profile={profile}
                onCancel={() => setEditing(false)}
                onSaved={(p) => {
                  setData(p);
                  patchSession({ fullName: p.fullName });
                  setEditing(false);
                  setSaved(true);
                }}
              />
            ) : (
              <dl>
                <Row label="Registration ID">{profile.regNo}</Row>
                <Row label="Full Name">{profile.fullName}</Row>
                <Row label="Father's Name">{profile.fatherName}</Row>
                <Row label="Mother's Name">{profile.motherName}</Row>
                <Row label="Date of Birth">{formatDate(profile.dob)}</Row>
                <Row label="Gender">{GENDER_LABEL[profile.gender] ?? profile.gender}</Row>
                <Row label="Mobile">{formatPhone(profile.mobile)}</Row>
                <Row label="Email">{profile.email}</Row>
                <Row label="Address">{profile.address}</Row>
                <Row label="District">{profile.district}</Row>
                <Row label="State">{profile.state}</Row>
                <Row label="PIN Code">{profile.pincode}</Row>
                <Row label="Aadhaar">
                  <span className="tabular-nums">{profile.aadhaarMasked}</span>
                  <span className="block text-sm font-normal text-ink-soft">Stored encrypted; only the last 4 digits are shown.</span>
                </Row>
              </dl>
            )}
          </Card>
          <Card padding="lg">
            <PhotoUploader
              profile={profile}
              onUploaded={(photoUrl) => {
                setData({ ...profile, photoUrl });
                patchSession({ photoUrl });
              }}
            />
          </Card>
        </>
      )}
    </div>
  );
}
