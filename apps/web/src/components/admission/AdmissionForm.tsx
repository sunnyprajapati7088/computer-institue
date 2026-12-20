"use client";

import {
  ADMISSION_SIGNATURE_FIELD,
  UPLOAD_LIMITS,
  admissionSchema,
  formatINR,
  type AdmissionDto,
  type CourseDto,
  type ProfileDto,
} from "@vc/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SlowNotice } from "@/components/forms/SlowNotice";
import { Avatar } from "@/components/portal/Avatar";
import { PortalError } from "@/components/portal/PortalError";
import { isUnauthenticated, redirectToLogin, usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox, Field, FileInput, Select, Textarea, formatBytes, validateFile } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiGet, apiPost, isApiRequestError } from "@/lib/api";
import { ACTIVE_ADMISSION_STATUSES, ADMISSION_DECLARATION, durationText, formatDay, maskAadhaar } from "@/lib/admission";
import { focusFirstInvalid, submitErrorMessage, zodFieldErrors, type FieldErrors } from "@/lib/forms";
import { GENDER_OPTIONS } from "@/lib/india";
import { formatPhone } from "@/lib/phone";

const MAX_SIGNATURE = formatBytes(UPLOAD_LIMITS.maxBytes);
const GENDER_LABEL = Object.fromEntries(GENDER_OPTIONS.map((g) => [g.value, g.label])) as Record<string, string>;
const DECLARATION_FIELD = "declaration";
const QUALIFICATION_MAX = 500;

function Group({ legend, legendHi, children, aside }: { legend: string; legendHi?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <fieldset className="space-y-5">
      <legend className="mb-4 flex w-full flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <span className="font-heading text-lg font-semibold text-navy-900">
          {legend}
          {legendHi ? (
            <span lang="hi" className="ml-2 text-sm font-normal text-ink-soft">
              ({legendHi})
            </span>
          ) : null}
        </span>
        {aside}
      </legend>
      {children}
    </fieldset>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 border-b border-border py-2 last:border-0 sm:grid-cols-[9.5rem_1fr] sm:gap-2">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-medium break-words text-ink">{children || "—"}</dd>
    </div>
  );
}

/** Read-only student details from GET /me/profile (they are printed on the form). */
function StudentDetails({ profile }: { profile: ProfileDto }) {
  return (
    <div className="space-y-3" data-testid="student-details">
      <div className="flex items-center gap-3">
        <Avatar src={profile.photoUrl} name={profile.fullName} size={56} />
        <div className="min-w-0">
          <p className="truncate font-heading font-semibold text-navy-900">{profile.fullName}</p>
          <p className="text-sm text-ink-soft">Reg ID: {profile.regNo}</p>
        </div>
      </div>
      <dl>
        <Row label="Father's Name">{profile.fatherName}</Row>
        <Row label="Mother's Name">{profile.motherName}</Row>
        <Row label="Date of Birth">{formatDay(profile.dob)}</Row>
        <Row label="Gender">{GENDER_LABEL[profile.gender] ?? profile.gender}</Row>
        <Row label="Mobile">{formatPhone(profile.mobile)}</Row>
        <Row label="Email">{profile.email}</Row>
        <Row label="Address">{[profile.address, profile.district, profile.state, profile.pincode].filter(Boolean).join(", ")}</Row>
        <Row label="Aadhaar">
          <span className="tabular-nums">{maskAadhaar(profile.aadhaarMasked)}</span>
        </Row>
      </dl>
      {!profile.photoUrl ? (
        <Alert tone="warning" live={false}>
          Your profile has no photo, so the printed form will have an empty photo box.{" "}
          <Link href="/dashboard/profile" className="font-semibold text-brand-700 underline">
            Add your photo
          </Link>
        </Alert>
      ) : null}
    </div>
  );
}

/**
 * Online admission form (/dashboard/admission/new). Student details come read-only from the profile; the student
 * picks a course (?course=<slug> preselects it), writes the qualification, optionally adds a signature and
 * accepts the declaration → multipart POST /me/admissions → the printable form of the new admission.
 */
export function AdmissionForm() {
  const router = useRouter();
  const profileQ = usePortalQuery<ProfileDto>("/me/profile");
  const coursesQ = usePortalQuery<CourseDto[]>("/courses");
  const mineQ = usePortalQuery<AdmissionDto[]>("/me/admissions");

  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const prefilled = useRef(false);
  const [courseSlug, setCourseSlug] = useState("");
  const [signature, setSignature] = useState<File | null>(null);
  /** Message for a signature file the picker refused; the form is not sent while it is shown. */
  const [signatureProblem, setSignatureProblem] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<ReactNode>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slow, setSlow] = useState(false);

  const courses = Array.isArray(coursesQ.data) ? coursesQ.data : null;
  const mine = Array.isArray(mineQ.data) ? mineQ.data : [];
  const activeFor = (slug: string) => mine.find((a) => a.courseSlug === slug && ACTIVE_ADMISSION_STATUSES.includes(a.status));
  const selected = courses?.find((c) => c.slug === courseSlug) ?? null;
  const selectedActive = courseSlug ? activeFor(courseSlug) : undefined;

  // ?course=<slug> from "Apply now" on a course page: preselect it once the course list has loaded.
  useEffect(() => {
    if (!courses || prefilled.current) return;
    prefilled.current = true;
    const wanted = new URLSearchParams(window.location.search).get("course");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL once courses are known
    if (wanted && courses.some((c) => c.slug === wanted)) setCourseSlug(wanted);
  }, [courses]);

  function validate(form: HTMLFormElement): { next: FieldErrors; data?: { courseSlug: string; qualification: string } } {
    const fd = new FormData(form);
    const parsed = admissionSchema.safeParse({ courseSlug: fd.get("courseSlug") ?? "", qualification: fd.get("qualification") ?? "" });
    const next: FieldErrors = parsed.success ? {} : zodFieldErrors(parsed.error);
    if (fd.get(DECLARATION_FIELD) !== "true") next[DECLARATION_FIELD] = "Please tick the declaration to submit the form";
    return { next, data: parsed.success ? parsed.data : undefined };
  }

  /** After a failed submit, re-check a field the student corrects so its message clears right away. */
  function recheck(e: FormEvent<HTMLFormElement>) {
    const name = (e.target as HTMLInputElement).name;
    if (!name || name === ADMISSION_SIGNATURE_FIELD || !(name in errors)) return;
    const { next } = validate(e.currentTarget);
    setErrors((prev) => {
      const out = { ...prev };
      if (next[name]) out[name] = next[name];
      else delete out[name];
      return out;
    });
  }

  function showError(form: HTMLFormElement, fields: FieldErrors, message: ReactNode) {
    setErrors(fields);
    setFormError(message);
    if (Object.keys(fields).length > 0) focusFirstInvalid(form, fields);
    else requestAnimationFrame(() => errorRef.current?.focus());
  }

  async function conflictMessage(slug: string): Promise<ReactNode> {
    let existing = activeFor(slug);
    if (!existing) {
      try {
        const fresh = await apiGet<AdmissionDto[]>("/me/admissions");
        if (Array.isArray(fresh)) {
          mineQ.setData(fresh);
          existing = fresh.find((a) => a.courseSlug === slug && ACTIVE_ADMISSION_STATUSES.includes(a.status));
        }
      } catch {
        /* the generic link below still helps */
      }
    }
    return (
      <>
        You have already applied for this course.{" "}
        <Link
          href={existing ? `/dashboard/admission/${encodeURIComponent(existing.id)}/print` : "/dashboard/admission"}
          className="font-semibold text-brand-700 underline"
        >
          {existing ? `View admission ${existing.admissionNo}` : "See My Admission"}
        </Link>
      </>
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    const { next, data } = validate(form);

    // A file picked before hydration never reached onFileChange: take it from the form.
    const fromForm = new FormData(form).get(ADMISSION_SIGNATURE_FIELD);
    const picked = signature ?? (fromForm instanceof File && fromForm.size > 0 ? fromForm : null);
    const fileProblem = picked ? validateFile(picked) : null;
    if (fileProblem) next[ADMISSION_SIGNATURE_FIELD] = fileProblem;
    // A refused file is already explained under the picker: do not send the form without it.
    const refusedSignature = !picked && Boolean(signatureProblem);

    setFormError(null);
    if (!data || Object.keys(next).length > 0 || refusedSignature) {
      showError(
        form,
        next,
        refusedSignature && data && Object.keys(next).length === 0
          ? "Please choose a valid signature image or remove it."
          : "Please correct the highlighted fields.",
      );
      return;
    }
    setErrors({});

    const body = new FormData();
    body.append("courseSlug", data.courseSlug);
    body.append("qualification", data.qualification);
    if (picked) body.append(ADMISSION_SIGNATURE_FIELD, picked);

    setSubmitting(true);
    try {
      const created = await apiPost<AdmissionDto>("/me/admissions", body, { onSlow: setSlow });
      router.push(`/dashboard/admission/${encodeURIComponent(created.id)}/print?created=1`);
      return; // keep the button busy while the print page loads
    } catch (err) {
      setSubmitting(false);
      if (isUnauthenticated(err)) return redirectToLogin();
      let fields: FieldErrors = isApiRequestError(err) && err.fields ? { ...err.fields } : {};
      let message: ReactNode = submitErrorMessage(err);
      if (isApiRequestError(err)) {
        if (err.code === "CONFLICT" || err.status === 409) {
          message = await conflictMessage(data.courseSlug);
          fields = {};
        } else if (err.status === 404) {
          fields = { courseSlug: "This course is not open for admission. Please choose another course." };
          message = "Please choose another course.";
        } else if (err.status === 413) {
          fields = { ...fields, [ADMISSION_SIGNATURE_FIELD]: `The signature image is too large. Maximum size is ${MAX_SIGNATURE}.` };
          message = "Please choose a smaller signature image.";
        } else if (err.status === 415) {
          fields = { ...fields, [ADMISSION_SIGNATURE_FIELD]: "Only JPEG, PNG or WEBP files are allowed." };
          message = "Please check the signature image.";
        }
      }
      showError(form, fields, message);
    } finally {
      setSlow(false);
    }
  }

  const loadError = profileQ.error ?? coursesQ.error;
  if (loadError) {
    return (
      <PortalError
        message={loadError}
        onRetry={() => {
          if (profileQ.error) profileQ.reload();
          if (coursesQ.error) coursesQ.reload();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/admission" className="inline-flex min-h-11 items-center gap-1 font-heading text-sm font-semibold text-brand-700 hover:underline">
          <Icon name="chevronLeft" size={16} />
          My Admission
        </Link>
        <h1 className="text-2xl font-bold sm:text-3xl">
          Admission Form{" "}
          <span lang="hi" className="text-xl font-semibold text-ink-soft sm:text-2xl">
            (प्रवेश फॉर्म)
          </span>
        </h1>
        <p className="mt-1 text-ink-soft">Apply online for a computer course. After submitting you can print the form on A4.</p>
      </div>

      <Card padding="lg">
        <form
          ref={formRef}
          method="post"
          noValidate
          onSubmit={onSubmit}
          onBlur={recheck}
          onChange={(e) => {
            const t = e.target as unknown as HTMLInputElement;
            if (t.type === "checkbox" || t.tagName === "SELECT") recheck(e);
          }}
          className="space-y-8"
          aria-describedby="admission-note"
          aria-busy={!profileQ.data || !courses || undefined}
        >
          <Group
            legend="Student Details"
            legendHi="छात्र विवरण"
            aside={
              <Link href="/dashboard/profile" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                <Icon name="user" size={16} />
                Edit profile
              </Link>
            }
          >
            <p className="text-sm text-ink-soft">These details come from your profile and are printed on the form.</p>
            {profileQ.data ? (
              <StudentDetails profile={profileQ.data} />
            ) : (
              <div className="space-y-3">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Skeleton key={n} className="h-6 w-full" />
                ))}
              </div>
            )}
          </Group>

          <Group legend="Course" legendHi="कोर्स">
            <Field label="Course" labelHi="कोर्स चुनें" required error={errors.courseSlug}>
              <Select
                name="courseSlug"
                value={courseSlug}
                onChange={(e) => setCourseSlug(e.target.value)}
                placeholder={courses ? "Choose a course…" : "Loading courses…"}
                disabled={!courses}
              >
                {courses?.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                    {activeFor(c.slug) ? " (already applied)" : ""}
                  </option>
                ))}
              </Select>
            </Field>
            {selected ? (
              <div className="grid gap-3 rounded-md border border-brand-200 bg-brand-50 p-4 sm:grid-cols-3" data-testid="course-summary" aria-live="polite">
                <div className="sm:col-span-3">
                  <p className="font-heading font-semibold text-navy-900">{selected.name}</p>
                  <p lang="hi" className="text-sm text-ink-soft">
                    {selected.nameHi}
                  </p>
                </div>
                <p className="text-sm">
                  <span className="block text-ink-soft">Duration</span>
                  <span className="font-semibold" data-testid="course-duration">
                    {durationText(selected.durationMonths)}
                  </span>
                </p>
                <p className="text-sm">
                  <span className="block text-ink-soft">Course Fee</span>
                  <span className="font-heading text-lg font-bold text-navy-900 tabular-nums" data-testid="course-fee">
                    {formatINR(selected.fee)}
                  </span>
                </p>
              </div>
            ) : null}
            {selectedActive ? (
              <Alert tone="info" live={false}>
                You already have a {selectedActive.status === "PENDING" ? "pending" : "approved"} admission for this course (
                {selectedActive.admissionNo}).{" "}
                <Link href={`/dashboard/admission/${encodeURIComponent(selectedActive.id)}/print`} className="font-semibold text-brand-700 underline">
                  View it
                </Link>
              </Alert>
            ) : null}
          </Group>

          <Group legend="Qualification" legendHi="योग्यता">
            <Field
              label="Highest qualification & details"
              labelHi="शैक्षणिक योग्यता"
              required
              error={errors.qualification}
              hint={`For example: 12th pass (UP Board, 2024, 72%). Up to ${QUALIFICATION_MAX} characters.`}
            >
              <Textarea name="qualification" rows={4} maxLength={QUALIFICATION_MAX} />
            </Field>
          </Group>

          <Group legend="Signature" legendHi="हस्ताक्षर">
            <Field
              label="Your signature (optional)"
              labelHi="हस्ताक्षर"
              error={errors[ADMISSION_SIGNATURE_FIELD]}
              hint={`A photo or scan of your signature on white paper (JPG, PNG or WEBP, max ${MAX_SIGNATURE}). Without it, you can sign the printed form by hand.`}
            >
              <FileInput
                name={ADMISSION_SIGNATURE_FIELD}
                buttonLabel="Choose signature"
                onRejected={setSignatureProblem}
                onFileChange={(f) => {
                  setSignature(f);
                  setSignatureProblem(null);
                  if (f)
                    setErrors((prev) => {
                      const out = { ...prev };
                      delete out[ADMISSION_SIGNATURE_FIELD];
                      return out;
                    });
                }}
              />
            </Field>
          </Group>

          <Group legend="Declaration" legendHi="घोषणा">
            <Checkbox name={DECLARATION_FIELD} value="true" required error={errors[DECLARATION_FIELD]} label={ADMISSION_DECLARATION} />
          </Group>

          {formError ? (
            <div ref={errorRef} tabIndex={-1} className="focus:outline-none">
              <Alert tone="error">{formError}</Alert>
            </div>
          ) : null}

          <div className="space-y-3">
            <Button
              type="submit"
              size="lg"
              loading={submitting}
              disabled={!profileQ.data || !courses}
              rightIcon={submitting ? undefined : <Icon name="arrowRight" size={18} />}
            >
              {submitting ? "Submitting…" : "Submit Admission Form"}
            </Button>
            <SlowNotice show={slow} />
            <p id="admission-note" className="text-sm text-ink-soft">
              Fields marked * are required. Your admission is confirmed after the institute approves it; you will see the
              status under My Admission.
            </p>
          </div>
        </form>
      </Card>
    </div>
  );
}
