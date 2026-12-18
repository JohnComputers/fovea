export type AppErrorCode =
  | "offline"
  | "network"
  | "rate-limited"
  | "not-found"
  | "not-isbn"
  | "camera-denied"
  | "camera-unavailable"
  | "camera-in-use"
  | "camera-insecure"
  | "invalid-file"
  | "unsupported-file"
  | "drm"
  | "encrypted-pdf"
  | "image-only-pdf"
  | "ocr-failed"
  | "no-text"
  | "storage-full"
  | "aborted"
  | "unknown";

/** An error with a stable code the UI can turn into a helpful message and next steps. */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: AppErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.details = details;
  }
}

function errorName(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const named = error as { name?: unknown; inner?: { name?: unknown } };
  if (typeof named.inner?.name === "string" && named.inner.name === "QuotaExceededError") return "QuotaExceededError";
  return typeof named.name === "string" ? named.name : undefined;
}

const DEFAULT_MESSAGES: Record<AppErrorCode, string> = {
  offline: "You're offline. Connect to the internet and try again.",
  network: "Couldn't reach the server. Check your connection and try again.",
  "rate-limited": "The book service is busy right now. Wait a moment and try again.",
  "not-found": "Nothing was found.",
  "not-isbn": "That code isn't a book ISBN.",
  "camera-denied": "Camera access was blocked.",
  "camera-unavailable": "No camera was found on this device.",
  "camera-in-use": "The camera is being used by another app.",
  "camera-insecure": "The camera only works on a secure (https) connection.",
  "invalid-file": "This file looks damaged or isn't the type it claims to be.",
  "unsupported-file": "This file type isn't supported. Use PDF, EPUB or TXT.",
  drm: "This book is copy-protected (DRM), so its text can't be read.",
  "encrypted-pdf": "This PDF is password-protected.",
  "image-only-pdf": "This PDF contains scanned images instead of text.",
  "ocr-failed": "No readable text was found in the image.",
  "no-text": "No readable text was found.",
  "storage-full": "Your device is out of storage space for books.",
  aborted: "Cancelled.",
  unknown: "Something went wrong.",
};

/** Normalises anything thrown (DOMException, Dexie errors, fetch TypeErrors) into an AppError. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const name = errorName(error);
  const message = error instanceof Error ? error.message : String(error);
  switch (name) {
    case "QuotaExceededError":
      return new AppError("storage-full", DEFAULT_MESSAGES["storage-full"]);
    case "AbortError":
      return new AppError("aborted", DEFAULT_MESSAGES.aborted);
    case "NotAllowedError":
    case "PermissionDeniedError":
      return new AppError("camera-denied", DEFAULT_MESSAGES["camera-denied"]);
    case "NotFoundError":
    case "OverconstrainedError":
    case "DevicesNotFoundError":
      return new AppError("camera-unavailable", DEFAULT_MESSAGES["camera-unavailable"]);
    case "NotReadableError":
    case "TrackStartError":
      return new AppError("camera-in-use", DEFAULT_MESSAGES["camera-in-use"]);
    case "SecurityError":
      return new AppError("camera-insecure", DEFAULT_MESSAGES["camera-insecure"]);
  }
  if (error instanceof TypeError && /fetch|network|load failed/i.test(message)) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return new AppError(offline ? "offline" : "network", DEFAULT_MESSAGES[offline ? "offline" : "network"]);
  }
  return new AppError("unknown", message || DEFAULT_MESSAGES.unknown);
}

export function errorMessage(error: unknown): string {
  const appError = toAppError(error);
  return appError.message || DEFAULT_MESSAGES[appError.code];
}

export function defaultMessage(code: AppErrorCode): string {
  return DEFAULT_MESSAGES[code];
}
