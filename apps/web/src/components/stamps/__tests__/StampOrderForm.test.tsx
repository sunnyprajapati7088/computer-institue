import type { StampTypeDto } from "@vc/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ImgHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLink } from "@/test/next-mocks";
import { clearCsrfCookie, jsonResponse, setCsrfCookie } from "@/test/forms";
import { StampOrderForm } from "../StampOrderForm";

vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({
  default: (props: ImgHTMLAttributes<HTMLImageElement> & { unoptimized?: boolean }) => {
    const { unoptimized, ...rest } = props;
    void unoptimized;
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...rest} />;
  },
}));

const TYPES: StampTypeDto[] = [
  { id: "1", name: "Round Stamp", size: "40 mm diameter", price: 350, description: "Round" },
  { id: "2", name: "Office Stamp", size: "50 x 20 mm", price: 380, description: "Office" },
];

function Harness() {
  const [type, setType] = useState("");
  return <StampOrderForm stampTypes={TYPES} stampType={type} onStampTypeChange={setType} />;
}

const fetchMock = vi.fn<typeof fetch>();
const png = (bytes: number, name = "stamp.png") => new File([new Uint8Array(bytes)], name, { type: "image/png" });

describe("StampOrderForm", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setCsrfCookie();
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
  });

  it("rejects a reference image over 2 MB before upload", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.upload(screen.getByLabelText(/reference image/i), png(3 * 1024 * 1024));
    expect(screen.getByRole("alert")).toHaveTextContent(/too large.*maximum size is 2 MB/i);
    expect(screen.queryByAltText(/selected file preview/i)).not.toBeInTheDocument();
  });

  it("validates required fields with the shared schema", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: /submit order/i }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/customer name/i)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/required text on stamp/i)).toHaveAttribute("aria-invalid", "true");
  });

  it("submits multipart data with the image and shows the order number", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { orderNo: "VCS/STM/2026/0001" }));
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText(/customer name/i), "Sita Devi");
    await user.type(screen.getByLabelText(/mobile number/i), "9876543210");
    await user.selectOptions(screen.getByLabelText(/stamp type/i), "Round Stamp");
    expect(screen.getByLabelText(/^size/i)).toHaveValue("40 mm diameter");
    await user.clear(screen.getByLabelText(/quantity/i));
    await user.type(screen.getByLabelText(/quantity/i), "2");
    await user.type(screen.getByLabelText(/required text on stamp/i), "SITA GENERAL STORE");
    await user.type(screen.getByLabelText(/delivery address/i), "Main Market, Seohara");
    await user.upload(screen.getByLabelText(/reference image/i), png(500 * 1024));
    expect(screen.getByAltText(/selected file preview/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /submit order/i }));

    expect(await screen.findByTestId("order-no")).toHaveTextContent("VCS/STM/2026/0001");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/stamp-orders");
    const body = init?.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("customerName")).toBe("Sita Devi");
    expect(body.get("stampType")).toBe("Round Stamp");
    expect(body.get("quantity")).toBe("2");
    expect(body.get("website")).toBeNull();
    expect((body.get("referenceImage") as File).name).toBe("stamp.png");
    expect(new Headers(init?.headers).get("content-type")).toBeNull();
  });

  it("shows a 413 from the server on the image field", async () => {
    fetchMock.mockResolvedValue(jsonResponse(413, { error: { code: "PAYLOAD_TOO_LARGE", message: "Too large" } }));
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText(/customer name/i), "Sita Devi");
    await user.type(screen.getByLabelText(/mobile number/i), "9876543210");
    await user.selectOptions(screen.getByLabelText(/stamp type/i), "Office Stamp");
    await user.type(screen.getByLabelText(/required text on stamp/i), "PAID");
    await user.type(screen.getByLabelText(/delivery address/i), "Seohara");
    await user.click(screen.getByRole("button", { name: /submit order/i }));
    expect(await screen.findByText(/image is too large/i)).toBeInTheDocument();
  });
});
