import { redirectToLogin } from "@/components/portal/usePortalQuery";
import { isApiRequestError } from "@/lib/api";

export interface WriteError {
  message: string;
  /** 422 field errors (form field → message). */
  fields?: Record<string, string>;
  status: number;
}

/**
 * Turns a failed write into something to show. 401 → goes to /login and returns null. 403 → "only administrators";
 * 409 / 422 / others → the server's message (field errors kept for the form).
 */
export function writeError(err: unknown): WriteError | null {
  if (!isApiRequestError(err)) return { message: "Something went wrong. Please try again.", status: 0 };
  if (err.status === 401) {
    redirectToLogin();
    return null;
  }
  if (err.status === 403 && err.code !== "CSRF_FAILED") return { message: "Only administrators can do this.", status: 403 };
  const fields = err.fields && Object.keys(err.fields).length > 0 ? err.fields : undefined;
  return { message: err.message, fields, status: err.status };
}
