import type { ThemePreference } from "./settings";

export type ResolvedTheme = "light" | "dark" | "sepia";

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#f7f6f2",
  dark: "#0f1012",
  sepia: "#f3ead7",
};

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference !== "system") return preference;
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(preference: ThemePreference): void {
  if (typeof document === "undefined") return;
  const theme = resolveTheme(preference);
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.removeAttribute("media");
    meta.content = THEME_COLORS[theme];
  });
}

/**
 * Inline <head> script: applies the saved theme before first paint so there is no
 * flash of the wrong colours. Static string, no user input.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem("fovea:settings:v1")||"{}");var t=s.theme;if(t!=="light"&&t!=="dark"&&t!=="sepia"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}})();`;
