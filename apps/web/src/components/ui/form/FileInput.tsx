"use client";

import { UPLOAD_LIMITS } from "@vc/shared";
import Image from "next/image";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "../Icon";
import { useFieldControl } from "./Field";

export interface FileRules {
  maxBytes?: number;
  types?: readonly string[];
}

const DEFAULT_TYPES: readonly string[] = UPLOAD_LIMITS.imageTypes;

export const formatBytes = (n: number) =>
  n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB` : `${Math.ceil(n / 1024)} KB`;

const typeLabel = (types: readonly string[]) => {
  const names = types.map((t) => (t === "application/pdf" ? "PDF" : t.replace("image/", "").toUpperCase()));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : (names[0] ?? "");
};

/** Returns an error message, or null when the file passes the shared upload limits. */
export function validateFile(file: File, rules: FileRules = {}): string | null {
  const maxBytes = rules.maxBytes ?? UPLOAD_LIMITS.maxBytes;
  const types = rules.types ?? DEFAULT_TYPES;
  if (!types.includes(file.type)) return `Only ${typeLabel(types)} files are allowed.`;
  if (file.size > maxBytes) return `File is too large (${formatBytes(file.size)}). Maximum size is ${formatBytes(maxBytes)}.`;
  return null;
}

export interface FileInputProps extends FileRules {
  name?: string;
  onFileChange?: (file: File | null) => void;
  /** Called (after onFileChange(null)) when a picked file fails the size/type check. */
  onRejected?: (message: string) => void;
  disabled?: boolean;
  required?: boolean;
  /** Text on the pick button. */
  buttonLabel?: string;
}

/** File picker with image preview and client-side size/type check (the server checks again). */
export function FileInput({
  name,
  onFileChange,
  onRejected,
  disabled,
  required,
  maxBytes = UPLOAD_LIMITS.maxBytes,
  types = DEFAULT_TYPES,
  buttonLabel = "Choose file",
}: FileInputProps) {
  const field = useFieldControl();
  const autoId = useId();
  const inputId = field?.controlProps.id ?? `file${autoId.replace(/:/g, "")}`;
  const localErrorId = `${inputId}-file-error`;
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Object URL for the preview: created in event handlers, revoked when replaced or on unmount.
  const previewRef = useRef<string | null>(null);
  const setPreviewFor = (f: File | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null;
    setPreview(previewRef.current);
  };
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    if (!picked) return;
    const problem = validateFile(picked, { maxBytes, types });
    if (problem) {
      setError(problem);
      setFile(null);
      setPreviewFor(null);
      e.target.value = "";
      onFileChange?.(null);
      onRejected?.(problem);
      return;
    }
    setError(null);
    setFile(picked);
    setPreviewFor(picked);
    onFileChange?.(picked);
  };

  const clear = () => {
    setFile(null);
    setPreviewFor(null);
    setError(null);
    if (ref.current) ref.current.value = "";
    onFileChange?.(null);
  };

  const invalid = Boolean(error || field?.invalid);
  const describedBy =
    [field?.controlProps["aria-describedby"], error ? localErrorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-2">
      <div
        className={cn(
          "flex flex-wrap items-center gap-4 rounded-md border border-dashed bg-surface p-3",
          invalid ? "border-danger-600" : "border-border-strong",
        )}
      >
        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-ink-soft">
          {preview ? (
            <Image src={preview} alt="Selected file preview" width={80} height={80} unoptimized className="size-full object-cover" />
          ) : (
            <Icon name={file ? "checkCircle" : "image"} size={28} />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <label
            htmlFor={inputId}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border-2 border-brand-600 px-4 font-heading text-sm font-semibold text-brand-700 hover:bg-brand-50 has-[+input:focus-visible]:outline-3 has-[+input:focus-visible]:outline-brand-500"
          >
            <Icon name="upload" size={18} />
            {file ? "Change file" : buttonLabel}
          </label>
          <input
            ref={ref}
            id={inputId}
            name={name}
            type="file"
            accept={types.join(",")}
            disabled={disabled}
            required={required}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            onChange={handleChange}
            className="sr-only"
          />
          <p className="truncate text-sm text-ink-soft" aria-live="polite">
            {file ? `${file.name} · ${formatBytes(file.size)}` : `${typeLabel(types)} · max ${formatBytes(maxBytes)}`}
          </p>
        </div>
        {file ? (
          <button
            type="button"
            onClick={clear}
            className="min-h-11 rounded-md px-3 text-sm font-semibold text-danger-700 hover:bg-danger-50"
          >
            Remove
          </button>
        ) : null}
      </div>
      {error ? (
        <p id={localErrorId} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-danger-700">
          <Icon name="xCircle" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
