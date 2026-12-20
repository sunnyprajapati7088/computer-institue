import type { z } from "zod";
import { isApiRequestError } from "./api";

export type FieldErrors = Partial<Record<string, string>>;

/** First message per top-level field from a Zod error. */
export function zodFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key) out[key] ??= issue.message;
  }
  return out;
}

/** Focuses the first invalid control of a form, in DOM order. */
export function focusFirstInvalid(form: HTMLFormElement | null, errors: FieldErrors) {
  if (!form) return;
  for (const el of Array.from(form.elements)) {
    const name = (el as HTMLInputElement).name;
    if (name && errors[name] && el instanceof HTMLElement) {
      el.focus();
      return;
    }
  }
}

/** Message to show for a failed submit (field errors are shown on the inputs instead). */
export function submitErrorMessage(err: unknown): string {
  if (!isApiRequestError(err)) return "Something went wrong. Please try again.";
  switch (err.code) {
    case "VALIDATION_FAILED":
      return err.fields && Object.keys(err.fields).length > 0 ? "Please correct the highlighted fields." : err.message;
    case "RATE_LIMITED":
      return "Too many attempts. Please wait a few minutes and try again, or call / WhatsApp us.";
    default:
      return err.message;
  }
}
