"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/form";
import { Icon } from "@/components/ui/Icon";

export interface SearchBoxProps {
  /** Current search (from the URL). */
  value: string;
  /** Called with the trimmed text on Search, and with "" on Clear. */
  onSearch: (q: string) => void;
  label?: string;
  /** What can be searched, e.g. "Name, Reg No, email or mobile". */
  hint?: string;
}

/** Search form (role="search", input name "q", ≤ 80 characters) with Search and Clear buttons. */
export function SearchBox({ value, onSearch, label = "Search", hint }: SearchBoxProps) {
  const [text, setText] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setText(value);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onSearch(text.trim());
  }

  return (
    <form role="search" aria-label={label} onSubmit={submit} data-testid="search-box" className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <Field label={label} hint={hint}>
        <Input name="q" type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={80} autoComplete="off" />
      </Field>
      <div className={`flex gap-2 ${hint ? "sm:mb-[1.85rem]" : ""}`}>
        <Button type="submit" leftIcon={<Icon name="search" size={16} />}>
          Search
        </Button>
        {value ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setText("");
              onSearch("");
            }}
          >
            Clear
          </Button>
        ) : null}
      </div>
    </form>
  );
}
