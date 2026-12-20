import type { AdminGalleryImageDto } from "@vc/shared";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { AdminGallery } from "../AdminGallery";
import { SLOW, callsTo, fail, jsonBody, ok, routeFetch, stubObjectUrls } from "./helpers";

vi.mock("@/lib/navigation", () => ({ hardNavigate: vi.fn() }));
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));

const fetchMock = vi.fn<typeof fetch>();

const IMG = (over: Partial<AdminGalleryImageDto>): AdminGalleryImageDto => ({
  id: "g1",
  url: "https://res.cloudinary.com/demo/lab.jpg",
  caption: "Computer lab",
  captionHi: "कंप्यूटर लैब",
  sort: 10,
  createdAt: "2026-12-01T05:00:00.000Z",
  ...over,
});
const LAB = IMG({});
const CLASS = IMG({ id: "g2", caption: "Typing class", captionHi: undefined, sort: 5 });

const png = (size = 1000) => {
  const f = new File([new Uint8Array(10)], "photo.png", { type: "image/png" });
  Object.defineProperty(f, "size", { value: size });
  return f;
};

describe("Admin gallery", SLOW, () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setCsrfCookie();
    stubObjectUrls();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    document.body.style.overflow = "";
  });

  it("shows the photos by sort order with captions; IST date", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/gallery": ok([LAB, CLASS]) }));
    render(<AdminGallery />);
    const items = await screen.findAllByTestId("gallery-item");
    expect(items.map((i) => i.getAttribute("data-id"))).toEqual(["g2", "g1"]);
    expect(within(items[1]).getByRole("img", { name: "Computer lab" })).toHaveAttribute("src", LAB.url);
    expect(items[1]).toHaveTextContent("कंप्यूटर लैब");
    expect(items[1]).toHaveTextContent("1 Dec 2026, 10:30 am");
  });

  it("upload: needs a photo and a caption, rejects a too-large file on the client, then posts multipart", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/gallery": ok([LAB]),
        "POST /admin/gallery": ok(IMG({ id: "g9", caption: "Prize day", sort: 1 }), 201),
      }),
    );
    const user = userEvent.setup();
    render(<AdminGallery />);
    const form = await screen.findByTestId("gallery-upload");
    await user.click(within(form).getByRole("button", { name: "Upload photo" }));
    expect(within(form).getByText("Choose a photo to upload")).toBeInTheDocument();
    expect(byName("caption", form)).toHaveAttribute("aria-invalid", "true");

    const input = form.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, png(3 * 1024 * 1024));
    expect(within(form).getByText(/File is too large/)).toBeInTheDocument();

    await user.upload(input, png());
    await user.type(byName("caption", form), "Prize day");
    await user.clear(byName("sort", form));
    await user.type(byName("sort", form), "1");
    await user.click(within(form).getByRole("button", { name: "Upload photo" }));

    expect(await screen.findByText('Photo "Prize day" has been uploaded.')).toBeInTheDocument();
    const [[, init]] = callsTo(fetchMock, "POST", "/admin/gallery");
    const body = init?.body as FormData;
    expect(body.get("image")).toBeInstanceOf(File);
    expect(body.get("caption")).toBe("Prize day");
    expect(body.get("sort")).toBe("1");
    expect(body.has("captionHi")).toBe(false);
    expect(screen.getAllByTestId("gallery-item")[0]).toHaveAttribute("data-id", "g9");
    expect(byName("caption", form)).toHaveValue("");
  });

  it("delete asks first, says it is permanent, then removes the photo", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/gallery": ok([LAB, CLASS]), "DELETE /admin/gallery/g1": ok({ ok: true }) }));
    const user = userEvent.setup();
    render(<AdminGallery />);
    await user.click(await screen.findByRole("button", { name: "Delete Computer lab" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this photo permanently?" });
    expect(dialog).toHaveTextContent(/cannot be undone/);
    expect(callsTo(fetchMock, "DELETE", "/admin/gallery/g1")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Delete permanently" }));
    await waitFor(() => expect(screen.getAllByTestId("gallery-item")).toHaveLength(1));
    expect(screen.getByText('Photo "Computer lab" has been deleted.')).toBeInTheDocument();
  });

  it("edit caption and sort (PATCH)", async () => {
    fetchMock.mockImplementation(
      routeFetch({ "GET /admin/gallery": ok([LAB]), "PATCH /admin/gallery/g1": (init) => new Response(JSON.stringify({ ...LAB, ...jsonBody(init) }), { status: 200, headers: { "content-type": "application/json" } }) }),
    );
    const user = userEvent.setup();
    render(<AdminGallery />);
    await user.click(await screen.findByRole("button", { name: "Edit details of Computer lab" }));
    const form = screen.getByTestId("gallery-edit-form");
    await user.clear(byName("caption", form));
    await user.type(byName("caption", form), "New lab");
    await user.click(within(form).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The photo details have been saved.")).toBeInTheDocument();
    expect(jsonBody(callsTo(fetchMock, "PATCH", "/admin/gallery/g1")[0][1])).toMatchObject({ caption: "New lab", sort: 10 });
    expect(screen.getByTestId("gallery-item")).toHaveTextContent("New lab");
  });

  it("STAFF (403) sees the admin-only panel", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/gallery": fail(403, "FORBIDDEN", "Forbidden") }));
    render(<AdminGallery />);
    expect(await screen.findByTestId("admin-only-panel")).toBeInTheDocument();
  });
});
