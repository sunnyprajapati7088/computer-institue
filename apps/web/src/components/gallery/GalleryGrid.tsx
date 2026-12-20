"use client";

import type { GalleryImageDto } from "@vc/shared";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

const optimizable = (url: string) => url.startsWith("https://res.cloudinary.com/") || url.startsWith("/");

/** Photo grid with a keyboard-friendly lightbox (native <dialog>: focus trap + Esc for free). */
export function GalleryGrid({ images }: { images: GalleryImageDto[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  const current = index === null ? null : images[index];

  const open = (i: number) => {
    setIndex(i);
    dialogRef.current?.showModal?.();
  };
  const close = useCallback(() => dialogRef.current?.close?.(), []);
  const step = useCallback(
    (d: number) => setIndex((i) => (i === null ? i : (i + d + images.length) % images.length)),
    [images.length],
  );

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const onClose = () => setIndex(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    dlg.addEventListener("close", onClose);
    dlg.addEventListener("keydown", onKey);
    return () => {
      dlg.removeEventListener("close", onClose);
      dlg.removeEventListener("keydown", onKey);
    };
  }, [step]);

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {images.map((img, i) => (
          <li key={img.id}>
            <figure>
              <button
                type="button"
                onClick={() => open(i)}
                className="group relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted shadow-card"
                aria-label={`View larger: ${img.caption || `photo ${i + 1}`}`}
              >
                <Image
                  src={img.url}
                  alt={img.caption || `Gallery photo ${i + 1}`}
                  fill
                  sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
                  unoptimized={!optimizable(img.url)}
                  className="object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </button>
              {img.caption ? (
                <figcaption className="mt-2 text-sm text-ink-soft">
                  {img.caption}
                  {img.captionHi ? (
                    <span lang="hi" className="block">
                      {img.captionHi}
                    </span>
                  ) : null}
                </figcaption>
              ) : null}
            </figure>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialogRef}
        aria-label={current?.caption || "Photo viewer"}
        className="m-auto w-[min(64rem,calc(100vw-2rem))] max-w-none rounded-xl bg-navy-950 p-0 text-white backdrop:bg-navy-950/85"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        {current ? (
          <div className="on-dark relative">
            <div className="relative aspect-[4/3] w-full sm:aspect-[16/10]">
              <Image
                src={current.url}
                alt={current.caption || "Gallery photo"}
                fill
                sizes="100vw"
                unoptimized={!optimizable(current.url)}
                className="object-contain"
              />
            </div>
            <div className="flex items-center justify-between gap-3 p-3">
              <button type="button" onClick={() => step(-1)} className="inline-flex size-11 items-center justify-center rounded-md hover:bg-white/10" aria-label="Previous photo">
                <Icon name="chevronLeft" size={24} />
              </button>
              <p className="min-w-0 flex-1 text-center text-sm">
                {current.caption}
                <span className="block text-white/60">
                  {(index ?? 0) + 1} / {images.length}
                </span>
              </p>
              <button type="button" onClick={() => step(1)} className="inline-flex size-11 items-center justify-center rounded-md hover:bg-white/10" aria-label="Next photo">
                <Icon name="chevronRight" size={24} />
              </button>
            </div>
            <button
              type="button"
              onClick={close}
              autoFocus
              className="absolute top-2 right-2 inline-flex size-11 items-center justify-center rounded-full bg-navy-950/70 hover:bg-navy-950"
              aria-label="Close photo viewer"
            >
              <Icon name="close" size={22} />
            </button>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
