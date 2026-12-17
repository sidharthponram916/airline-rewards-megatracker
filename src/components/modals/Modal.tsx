"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/** Accessible modal built on the native <dialog> element (focus trapping, Esc, inert background). */
export function Modal({ open, onClose, title, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // backdrop click
      }}
      aria-labelledby="modal-title"
      className="m-auto max-h-[88dvh] w-[min(34rem,calc(100vw-1.5rem))] overflow-hidden rounded-md border border-line-strong bg-bg p-0 text-ink shadow-2xl"
    >
      {open && (
        <div className="flex max-h-[88dvh] flex-col">
          <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 id="modal-title" className="font-display text-xl font-semibold">{title}</h2>
            <button type="button" onClick={onClose} className="-mr-2 rounded-sm p-2 text-muted hover:text-ink" aria-label="Close">
              <X className="size-5" />
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}
