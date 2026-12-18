import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJson, fetchText } from "./http";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubFetch(impl: (url: string, init?: RequestInit) => Promise<Response>): void {
  vi.stubGlobal("fetch", vi.fn(impl));
}

describe("fetchJson", () => {
  it("parses JSON", async () => {
    stubFetch(async () => new Response(JSON.stringify({ a: 1 })));
    await expect(fetchJson<{ a: number }>("https://x.test/a")).resolves.toEqual({ a: 1 });
  });

  it("maps statuses to AppError codes", async () => {
    stubFetch(async () => new Response("", { status: 429 }));
    await expect(fetchJson("https://x.test")).rejects.toMatchObject({ code: "rate-limited" });
    stubFetch(async () => new Response("", { status: 404 }));
    await expect(fetchJson("https://x.test")).rejects.toMatchObject({ code: "not-found" });
    stubFetch(async () => new Response("", { status: 500 }));
    await expect(fetchJson("https://x.test")).rejects.toMatchObject({ code: "network" });
  });

  it("reports offline without fetching", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    await expect(fetchJson("https://x.test")).rejects.toMatchObject({ code: "offline" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("maps a fetch TypeError to network", async () => {
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(fetchJson("https://x.test")).rejects.toMatchObject({ code: "network" });
  });

  it("times out", async () => {
    vi.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const result = fetchJson("https://x.test", { timeoutMs: 100 });
    const assertion = expect(result).rejects.toMatchObject({ code: "network" });
    await vi.advanceTimersByTimeAsync(150);
    await assertion;
  });

  it("maps caller abort to aborted", async () => {
    const controller = new AbortController();
    stubFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const result = fetchJson("https://x.test", { signal: controller.signal });
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: "aborted" });
  });
});

describe("fetchText", () => {
  it("decodes UTF-8", async () => {
    stubFetch(async () => new Response("café"));
    await expect(fetchText("https://x.test")).resolves.toMatchObject({ text: "café" });
  });

  it("falls back to windows-1252", async () => {
    stubFetch(async () => new Response(new Uint8Array([0x63, 0x61, 0x66, 0xe9])));
    await expect(fetchText("https://x.test")).resolves.toMatchObject({ text: "café" });
  });

  it("reports progress when Content-Length is known and enforces maxBytes", async () => {
    stubFetch(async () => new Response("hello world", { headers: { "content-length": "11" } }));
    const fractions: Array<number | null> = [];
    await fetchText("https://x.test", { onProgress: (f) => fractions.push(f) });
    expect(fractions.at(-1)).toBe(1);
    await expect(fetchText("https://x.test", { maxBytes: 5 })).rejects.toMatchObject({ code: "invalid-file" });
  });
});
