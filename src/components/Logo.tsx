// Keep in sync with scripts/generate-icons.mjs.
export function Logo({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={className}>
      <rect width="512" height="512" rx="116" fill="#141518" />
      <rect x="242" y="86" width="28" height="96" rx="14" fill="#f4f1ea" />
      <rect x="242" y="330" width="28" height="96" rx="14" fill="#f4f1ea" />
      <circle cx="256" cy="256" r="76" fill="#ff5a3c" />
    </svg>
  );
}
