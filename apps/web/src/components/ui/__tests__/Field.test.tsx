import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Field, FileInput, Input, PasswordInput, Select, validateFile } from "../form";

describe("Field wiring", () => {
  it("ties the label to the control", () => {
    render(
      <Field label="Full name">
        <Input name="name" />
      </Field>,
    );
    expect(screen.getByLabelText("Full name")).toHaveAttribute("name", "name");
  });

  it("is not invalid and has only the hint when there is no error", () => {
    render(
      <Field label="Mobile" hint="10 digits">
        <Input name="phone" />
      </Field>,
    );
    const input = screen.getByLabelText("Mobile");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).toHaveAccessibleDescription("10 digits");
  });

  it("sets aria-invalid and describes the control with hint + error", () => {
    render(
      <Field label="Mobile" hint="10 digits" error="Enter a valid 10-digit mobile number" required>
        <Input name="phone" />
      </Field>,
    );
    const input = screen.getByLabelText(/Mobile/);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-required", "true");
    expect(input).toHaveAccessibleDescription("10 digits Enter a valid 10-digit mobile number");
    const ids = input.getAttribute("aria-describedby")!.split(" ");
    expect(document.getElementById(ids[1])).toHaveTextContent("Enter a valid 10-digit mobile number");
  });

  it("wires Select the same way", () => {
    render(
      <Field label="Subject" error="Select a service">
        <Select name="subject" options={["A", "B"]} />
      </Field>,
    );
    const select = screen.getByLabelText("Subject");
    expect(select.tagName).toBe("SELECT");
    expect(select).toHaveAttribute("aria-invalid", "true");
  });

  it("uses unique ids for two fields with the same label", () => {
    render(
      <>
        <Field label="Name">
          <Input />
        </Field>
        <Field label="Name">
          <Input />
        </Field>
      </>,
    );
    const [a, b] = screen.getAllByLabelText("Name");
    expect(a.id).not.toBe(b.id);
  });
});

describe("PasswordInput", () => {
  it("toggles visibility", async () => {
    render(
      <Field label="Password">
        <PasswordInput />
      </Field>,
    );
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("FileInput validation", () => {
  const file = (size: number, type: string) => new File([new Uint8Array(size)], "x", { type });

  it("accepts a small jpeg and rejects big or wrong-type files", () => {
    expect(validateFile(file(1000, "image/jpeg"))).toBeNull();
    expect(validateFile(file(3 * 1024 * 1024, "image/png"))).toMatch(/too large/);
    expect(validateFile(file(10, "application/pdf"))).toMatch(/JPEG, PNG or WEBP/);
  });

  it("shows an error and marks the input invalid when a too-large file is picked", async () => {
    render(
      <Field label="Photo">
        <FileInput />
      </Field>,
    );
    const input = screen.getByLabelText(/Photo/) as HTMLInputElement;
    await userEvent.upload(input, file(3 * 1024 * 1024, "image/png"));
    expect(screen.getByRole("alert")).toHaveTextContent(/too large/);
    expect(input).toHaveAttribute("aria-invalid", "true");
  });
});
