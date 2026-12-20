import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MockLink } from "@/test/next-mocks";
import { Header } from "../Header";

vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const menuButton = () => screen.getByRole("button", { name: /menu/i });
const mobilePanel = () => document.getElementById(menuButton().getAttribute("aria-controls")!)!;

describe("Header mobile menu", () => {
  beforeEach(() => {
    render(<Header />);
  });

  it("starts closed", () => {
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(menuButton()).toHaveAccessibleName("Open menu");
    expect(mobilePanel()).not.toBeVisible();
  });

  it("opens and closes with the button", async () => {
    await userEvent.click(menuButton());
    expect(menuButton()).toHaveAttribute("aria-expanded", "true");
    expect(menuButton()).toHaveAccessibleName("Close menu");
    expect(mobilePanel()).toBeVisible();
    await userEvent.click(menuButton());
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("closes on Escape and returns focus to the button", async () => {
    await userEvent.click(menuButton());
    expect(mobilePanel()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(menuButton()).toHaveFocus();
  });

  it("closes when a menu link is clicked", async () => {
    await userEvent.click(menuButton());
    const mobileNav = screen.getByRole("navigation", { name: "Mobile" });
    const link = Array.from(mobileNav.querySelectorAll("a")).find((a) => a.getAttribute("href") === "/contact")!;
    await userEvent.click(link);
    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
  });

  it("marks the current page and shows Register / Login", () => {
    const main = screen.getByRole("navigation", { name: "Main" });
    expect(main.querySelector('a[aria-current="page"]')).toHaveAttribute("href", "/");
    expect(screen.getAllByRole("link", { name: "Register" })[0]).toHaveAttribute("href", "/register");
    expect(screen.getAllByRole("link", { name: /Login/ })[0]).toHaveAttribute("href", "/login");
  });
});
