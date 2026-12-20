/** Helpers for form tests that mock fetch. */
export const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Pretend the CSRF cookie already exists so api() goes straight to the request. */
export const setCsrfCookie = () => (document.cookie = "vc_csrf=test-token");
export const clearCsrfCookie = () => (document.cookie = "vc_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT");

/** Form control by its `name` (tests select by schema field name). */
export const byName = <T extends Element = HTMLInputElement>(name: string, root: ParentNode = document) => {
  const el = root.querySelector<T & Element>(`[name="${name}"]`);
  if (!el) throw new Error(`No control named "${name}"`);
  return el as unknown as T;
};

export const errorResponse = (status: number, code: string, message: string, fields?: Record<string, string>, headers?: Record<string, string>) =>
  new Response(JSON.stringify({ error: { code, message, ...(fields ? { fields } : {}) } }), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
