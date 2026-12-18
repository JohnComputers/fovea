import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCoverBlob } from "./covers";

afterEach(() => vi.unstubAllGlobals());

function image(size: number, type = "image/jpeg"): Response {
  return new Response(new Uint8Array(size), { headers: { "content-type": type } });
}

describe("fetchCoverBlob", () => {
  it("returns a normal image", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => image(5000)));
    const blob = await fetchCoverBlob("https://covers.test/a.jpg");
    expect(blob?.size).toBe(5000);
  });

  it("returns null for placeholders, huge files, non-images, 404 and network errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => image(43)));
    expect(await fetchCoverBlob("https://x.test")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => image(6_000_000)));
    expect(await fetchCoverBlob("https://x.test")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => image(5000, "text/html")));
    expect(await fetchCoverBlob("https://x.test")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    expect(await fetchCoverBlob("https://x.test")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await fetchCoverBlob("https://x.test")).toBeNull();
  });
});
