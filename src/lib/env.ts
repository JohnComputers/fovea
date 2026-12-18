/** Set at build time for GitHub Pages project sites, e.g. "/fovea"; empty otherwise. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Prefixes a path to a file in public/ with the deploy base path. */
export function withBase(path: string): string {
  return `${BASE_PATH}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Optional Google Books API key (build-time env). Google allows keyless use with a lower quota. */
export const GOOGLE_BOOKS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_BOOKS_API_KEY ?? "";
