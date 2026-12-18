const MIN_BYTES = 1024;
const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 15_000;

/** Fetches a cover image for offline storage. Returns null instead of throwing on any problem. */
export async function fetchCoverBlob(url: string, options: { signal?: AbortSignal } = {}): Promise<Blob | null> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    const type = response.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return null;
    const blob = await response.blob();
    if (blob.size < MIN_BYTES || blob.size > MAX_BYTES) return null;
    return blob;
  } catch {
    // CORS, offline, abort: the UI falls back to the remote URL or a placeholder.
    return null;
  }
}
