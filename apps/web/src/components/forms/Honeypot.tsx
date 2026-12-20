/** Hidden honeypot field: people and assistive tech never see it; bots fill it and the API drops the request. */
export function Honeypot() {
  return (
    <div aria-hidden="true" className="hidden">
      <label>
        Website
        <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
    </div>
  );
}
