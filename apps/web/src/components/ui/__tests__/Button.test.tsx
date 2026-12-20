import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MockLink } from "@/test/next-mocks";
import { Button } from "../Button";

vi.mock("next/link", () => ({ default: MockLink }));

describe("Button", () => {
  it("renders a type=button <button> by default and handles clicks", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).toHaveAttribute("type", "button");
    await userEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("applies variant classes and keeps a 44px min height", () => {
    render(<Button variant="accent">Register</Button>);
    const btn = screen.getByRole("button", { name: "Register" });
    expect(btn.className).toContain("bg-accent-400");
    expect(btn.className).toContain("min-h-11");
  });

  it("is disabled and busy while loading", async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Submit
      </Button>,
    );
    const btn = screen.getByRole("button", { name: /submit/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("renders an internal link for a path href", () => {
    render(<Button href="/contact">Contact Us</Button>);
    const link = screen.getByRole("link", { name: "Contact Us" });
    expect(link).toHaveAttribute("href", "/contact");
    expect(link).not.toHaveAttribute("target");
  });

  it("opens external links in a new tab safely, and leaves tel: links alone", () => {
    render(
      <>
        <Button href="https://wa.me/919084569937" variant="whatsapp">
          WhatsApp
        </Button>
        <Button href="tel:9084569937">Call</Button>
      </>,
    );
    const wa = screen.getByRole("link", { name: "WhatsApp" });
    expect(wa).toHaveAttribute("target", "_blank");
    expect(wa).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Call" })).not.toHaveAttribute("target");
  });
});
