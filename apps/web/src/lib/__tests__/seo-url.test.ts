import { describe, expect, it } from "vitest";
import { normalizeSiteUrl } from "../seo";

describe("normalizeSiteUrl", () => {
  it("adds https:// to a bare domain and trims slashes and spaces", () => {
    expect(normalizeSiteUrl("vishalcomputers.org")).toBe("https://vishalcomputers.org");
    expect(normalizeSiteUrl(" https://computer-institue.vercel.app/ ")).toBe("https://computer-institue.vercel.app");
    expect(normalizeSiteUrl("http://localhost:3110")).toBe("http://localhost:3110");
  });
  it("falls back to localhost when unset", () => {
    expect(normalizeSiteUrl(undefined)).toBe("http://localhost:3000");
    expect(normalizeSiteUrl("")).toBe("http://localhost:3000");
  });
});
