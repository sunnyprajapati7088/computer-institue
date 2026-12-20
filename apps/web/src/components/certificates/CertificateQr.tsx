"use client";

import QRCode from "qrcode";
import { useMemo } from "react";
import { cn } from "@/lib/cn";

/** Dark modules of a QR code as one SVG path ("M x y h1 v1 h-1 z" per module). */
function qrPath(text: string): { size: number; d: string } | null {
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
    const { size, data } = qr.modules;
    let d = "";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
      }
    }
    return { size, d };
  } catch {
    return null;
  }
}

const QUIET = 2; // quiet zone in modules (white border scanners need)

/**
 * QR code (inline SVG, drawn on the client from the `qrcode` package) that encodes the certificate's verify URL.
 * Phone cameras open the link directly; the verify page then checks the ID automatically.
 */
export function CertificateQr({ value, certNo, className }: { value: string; certNo: string; className?: string }) {
  const qr = useMemo(() => qrPath(value), [value]);
  const label = `QR code to verify certificate ${certNo}`;
  if (!qr) {
    return (
      <div role="img" aria-label={label} data-testid="certificate-qr" data-verify-url={value} className={cn("border border-dashed border-ink-soft", className)} />
    );
  }
  const box = qr.size + QUIET * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      data-testid="certificate-qr"
      data-verify-url={value}
      viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`}
      shapeRendering="crispEdges"
      className={cn("print-exact block bg-white", className)}
      xmlns="http://www.w3.org/2000/svg"
    >
      <title>{label}</title>
      <rect x={-QUIET} y={-QUIET} width={box} height={box} fill="#fff" />
      <path d={qr.d} fill="#071330" />
    </svg>
  );
}
