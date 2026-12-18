import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/env";

export const dynamic = "force-static";

// Paths in the manifest are not rewritten by Next.js, so they carry the base path themselves.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: `${BASE_PATH}/`,
    name: "Fovea — speed reader",
    short_name: "Fovea",
    description: "Scan your books, keep a personal library and read one word at a time at your own speed.",
    start_url: `${BASE_PATH}/`,
    scope: `${BASE_PATH}/`,
    display: "standalone",
    background_color: "#0f1012",
    theme_color: "#0f1012",
    categories: ["books", "education", "productivity"],
    icons: [
      { src: `${BASE_PATH}/icons/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${BASE_PATH}/icons/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${BASE_PATH}/icons/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
