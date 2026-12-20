/** Full page load (clears every bit of client state, e.g. after logout or an expired session). Mocked in tests. */
export function hardNavigate(url: string) {
  window.location.assign(url);
}
