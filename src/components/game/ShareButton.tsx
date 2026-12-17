"use client";

import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers without the async clipboard API (or without permission).
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

export function ShareButton({ text }: { text: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "shared" | "failed">("idle");

  const flash = (s: typeof status) => {
    setStatus(s);
    window.setTimeout(() => setStatus("idle"), 2200);
  };

  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;

  const onShare = async () => {
    if (canNativeShare) {
      try {
        await navigator.share({ text });
        flash("shared");
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    flash((await copyText(text)) ? "copied" : "failed");
  };

  const onCopy = async () => flash((await copyText(text)) ? "copied" : "failed");

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex gap-2">
        <button type="button" onClick={onShare} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-md bg-signal font-semibold text-on-signal transition-opacity hover:opacity-90">
          <Share2 aria-hidden className="size-4" /> Share results
        </button>
        {canNativeShare && (
          <button type="button" onClick={onCopy} className="flex h-12 items-center justify-center gap-2 rounded-md border border-line-strong px-4 font-medium text-ink hover:bg-surface" aria-label="Copy results">
            <Copy aria-hidden className="size-4" />
          </button>
        )}
      </div>
      <p role="status" aria-live="polite" className="flex h-5 items-center justify-center gap-1.5 text-sm text-muted">
        {status === "copied" && (<><Check aria-hidden className="size-4 text-ok" /> Copied to clipboard</>)}
        {status === "shared" && (<><Check aria-hidden className="size-4 text-ok" /> Shared</>)}
        {status === "failed" && "Couldn’t copy — select the text below instead."}
      </p>
      {status === "failed" && (
        <textarea readOnly value={text} rows={8} className="w-full rounded-md border border-line bg-surface p-2 font-mono text-xs text-ink" aria-label="Share text" />
      )}
    </div>
  );
}
