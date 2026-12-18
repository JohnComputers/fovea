"use client";

import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useEffect, useId, useSyncExternalStore } from "react";

type ToastTone = "info" | "success" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

interface ToastOptions {
  tone?: ToastTone;
  action?: ToastAction;
  /** 0 keeps the toast until dismissed. */
  durationMs?: number;
}

let toasts: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const NO_TOASTS: ToastItem[] = [];
const PAGE_HOST = "page";
/** Where toasts show: the page, or the innermost open sheet, since a modal sheet covers the page and makes it inert. */
let hosts: string[] = [PAGE_HOST];

/** Lets a modal sheet show toasts inside itself while it is open: render <Toaster host={id} placement="sheet" /> in it. */
export function useToastHost(isOpen: boolean): string {
  const id = useId();
  useEffect(() => {
    if (!isOpen) return;
    hosts = [...hosts, id];
    emit();
    return () => {
      hosts = hosts.filter((host) => host !== id);
      emit();
    };
  }, [isOpen, id]);
  return id;
}

function emit(): void {
  for (const listener of listeners) listener();
}

/** Shows a short message at the bottom of the screen. Safe to call from anywhere on the client. */
export function toast(message: string, options: ToastOptions = {}): void {
  const item: ToastItem = { id: nextId++, message, tone: options.tone ?? "info", action: options.action };
  toasts = [...toasts.slice(-2), item];
  emit();
  const duration = options.durationMs ?? (options.action ? 8000 : 4000);
  if (duration > 0) setTimeout(() => dismissToast(item.id), duration);
}

export function dismissToast(id: number): void {
  toasts = toasts.filter((item) => item.id !== id);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const PLACEMENTS = {
  page: "bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-6", // above the bottom navigation
  reader: "top-[calc(4.5rem+env(safe-area-inset-top))]", // under the top bar, clear of the reading controls
  sheet: "top-[max(1rem,env(safe-area-inset-top))]", // over the dimmed page, not a bottom sheet's buttons
} as const;

interface ToasterProps {
  /** From useToastHost; leave out for the page's own toaster. */
  host?: string;
  placement?: keyof typeof PLACEMENTS;
}

export function Toaster({ host = PAGE_HOST, placement = "page" }: ToasterProps) {
  const items = useSyncExternalStore(subscribe, () => toasts, () => NO_TOASTS);
  const activeHost = useSyncExternalStore(subscribe, () => hosts.at(-1), () => PAGE_HOST);
  if (host !== activeHost) return null;
  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 ${PLACEMENTS[placement]}`}
    >
      {items.map((item) => (
        <div
          key={item.id}
          role={item.tone === "error" ? "alert" : "status"}
          className="pointer-events-auto flex w-full max-w-md animate-toast-in items-center gap-3 rounded-2xl bg-ink py-2.5 pr-2 pl-4 text-sm text-bg shadow-card"
        >
          {item.tone === "error" && <CircleAlert aria-hidden className="size-5 shrink-0 text-danger" />}
          {item.tone === "success" && <CircleCheck aria-hidden className="size-5 shrink-0 text-success" />}
          <span className="min-w-0 flex-1 py-1">{item.message}</span>
          {item.action && (
            <button
              type="button"
              className="h-9 shrink-0 rounded-full px-3 font-semibold text-bg underline underline-offset-2 hover:bg-bg/10"
              onClick={() => {
                dismissToast(item.id);
                item.action?.onClick();
              }}
            >
              {item.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            className="flex size-9 shrink-0 items-center justify-center rounded-full opacity-70 hover:bg-bg/10 hover:opacity-100"
            onClick={() => dismissToast(item.id)}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
