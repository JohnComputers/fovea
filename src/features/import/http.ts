import { AppError, toAppError } from "@/lib/errors";

export interface FetchOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface FetchTextOptions extends FetchOptions {
  maxBytes?: number;
  onProgress?: (fraction: number | null) => void;
}

const DEFAULT_TIMEOUT_MS = 15_000;

async function request(url: string, options: FetchOptions, accept: string): Promise<Response> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new AppError("offline", "You're offline. Connect to the internet and try again.");
  }
  const { signal, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  if (signal?.aborted) throw new AppError("aborted", "Cancelled.");

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = (): void => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: accept } });
    if (response.status === 429) throw new AppError("rate-limited", "The book service is busy right now. Wait a moment and try again.", { url });
    if (response.status === 404) throw new AppError("not-found", "Nothing was found for that.", { url });
    if (!response.ok) throw new AppError("network", `The server answered with an error (${response.status}). Try again in a moment.`, { url, status: response.status });
    return response;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (signal?.aborted) throw new AppError("aborted", "Cancelled.");
    if (timedOut) throw new AppError("network", "The server took too long to answer. Check your connection and try again.", { url });
    throw toAppError(error);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const response = await request(url, options, "application/json");
  try {
    return (await response.json()) as T;
  } catch (error) {
    if (options.signal?.aborted) throw new AppError("aborted", "Cancelled.");
    throw new AppError("network", "The server sent an unreadable answer. Try again in a moment.", { url, cause: String(error) });
  }
}

function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

async function readBody(
  response: Response,
  maxBytes: number,
  onProgress?: (f: number | null) => void,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const total = Number(response.headers.get("content-length"));
  const known = Number.isFinite(total) && total > 0;
  if (known && total > maxBytes) throw tooLarge(maxBytes);
  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.length > maxBytes) throw tooLarge(maxBytes);
    onProgress?.(1);
    return buf;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  onProgress?.(known ? 0 : null);
  for (;;) {
    // The request's abort wiring ends with the response headers, so check the caller's signal while streaming.
    if (signal?.aborted) {
      await reader.cancel();
      throw new AppError("aborted", "Cancelled.");
    }
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > maxBytes) {
      await reader.cancel();
      throw tooLarge(maxBytes);
    }
    chunks.push(value);
    onProgress?.(known ? Math.min(1, received / total) : null);
  }
  const out = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function tooLarge(maxBytes: number): AppError {
  return new AppError("invalid-file", `That file is larger than ${Math.round(maxBytes / 1_000_000)} MB, which is too big to import.`);
}

export async function fetchText(
  url: string,
  options: FetchTextOptions = {},
): Promise<{ text: string; finalUrl: string }> {
  const response = await request(url, options, "text/plain,*/*");
  try {
    const bytes = await readBody(response, options.maxBytes ?? 30_000_000, options.onProgress, options.signal);
    return { text: decode(bytes), finalUrl: response.url || url };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (options.signal?.aborted) throw new AppError("aborted", "Cancelled.");
    throw toAppError(error);
  }
}
