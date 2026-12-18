import { useSyncExternalStore } from "react";
import { applyTheme } from "./theme";

export type ThemePreference = "system" | "light" | "dark" | "sepia";
export type ReaderFont = "sans" | "serif";

export interface Settings {
  theme: ThemePreference;
  /** Speed used for new books (and for books without their own speed yet). */
  defaultWpm: number;
  rsvpFontSize: number;
  rsvpFont: ReaderFont;
  textFontSize: number;
  textFont: ReaderFont;
  orpHighlight: boolean;
  pauseOnPunctuation: boolean;
  pauseOnParagraph: boolean;
  pauseOnChapter: boolean;
  adaptiveLongWords: boolean;
  keepScreenOn: boolean;
  /** Normal (non-RSVP) reading speed, used for "time saved". */
  baselineWpm: number;
  baselineSource: "assumed" | "measured" | "manual";
  recommendedWpm: number | null;
  useRecommendedForNewBooks: boolean;
}

export const WPM_MIN = 50;
export const WPM_MAX = 1500;
/** Average adult silent reading speed (Brysbaert, 2019 meta-analysis), used until the user measures theirs. */
export const AVERAGE_READING_WPM = 238;
export const RSVP_FONT_SIZE = { min: 28, max: 120 } as const;
export const TEXT_FONT_SIZE = { min: 14, max: 32 } as const;

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  defaultWpm: 300,
  rsvpFontSize: 52,
  rsvpFont: "sans",
  textFontSize: 19,
  textFont: "serif",
  orpHighlight: true,
  pauseOnPunctuation: true,
  pauseOnParagraph: true,
  pauseOnChapter: true,
  adaptiveLongWords: true,
  keepScreenOn: true,
  baselineWpm: AVERAGE_READING_WPM,
  baselineSource: "assumed",
  recommendedWpm: null,
  useRecommendedForNewBooks: true,
};

const STORAGE_KEY = "fovea:settings:v1";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value) ? clamp(Math.round(value), min, max) : fallback;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function readOption<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

/** Settings come from localStorage, which users and extensions can edit: validate every field. */
export function sanitizeSettings(input: unknown): Settings {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const fonts = ["sans", "serif"] as const;
  return {
    theme: readOption(raw.theme, ["system", "light", "dark", "sepia"] as const, d.theme),
    defaultWpm: readNumber(raw.defaultWpm, d.defaultWpm, WPM_MIN, WPM_MAX),
    rsvpFontSize: readNumber(raw.rsvpFontSize, d.rsvpFontSize, RSVP_FONT_SIZE.min, RSVP_FONT_SIZE.max),
    rsvpFont: readOption(raw.rsvpFont, fonts, d.rsvpFont),
    textFontSize: readNumber(raw.textFontSize, d.textFontSize, TEXT_FONT_SIZE.min, TEXT_FONT_SIZE.max),
    textFont: readOption(raw.textFont, fonts, d.textFont),
    orpHighlight: readBoolean(raw.orpHighlight, d.orpHighlight),
    pauseOnPunctuation: readBoolean(raw.pauseOnPunctuation, d.pauseOnPunctuation),
    pauseOnParagraph: readBoolean(raw.pauseOnParagraph, d.pauseOnParagraph),
    pauseOnChapter: readBoolean(raw.pauseOnChapter, d.pauseOnChapter),
    adaptiveLongWords: readBoolean(raw.adaptiveLongWords, d.adaptiveLongWords),
    keepScreenOn: readBoolean(raw.keepScreenOn, d.keepScreenOn),
    baselineWpm: readNumber(raw.baselineWpm, d.baselineWpm, WPM_MIN, WPM_MAX),
    baselineSource: readOption(raw.baselineSource, ["assumed", "measured", "manual"] as const, d.baselineSource),
    recommendedWpm:
      typeof raw.recommendedWpm === "number" ? readNumber(raw.recommendedWpm, 0, WPM_MIN, WPM_MAX) : null,
    useRecommendedForNewBooks: readBoolean(raw.useRecommendedForNewBooks, d.useRecommendedForNewBooks),
  };
}

let cached: Settings | null = null;
const listeners = new Set<() => void>();

function load(): Settings {
  if (cached) return cached;
  try {
    cached = sanitizeSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"));
  } catch {
    cached = DEFAULT_SETTINGS;
  }
  return cached;
}

export function getSettings(): Settings {
  return typeof window === "undefined" ? DEFAULT_SETTINGS : load();
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = sanitizeSettings({ ...load(), ...patch });
  cached = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked (private mode) or full: the change still applies for this visit.
  }
  applyTheme(next.theme);
  listeners.forEach((listener) => listener());
  return next;
}

export function resetSettings(): Settings {
  return updateSettings(DEFAULT_SETTINGS);
}

/** Speed for a newly added book. */
export function initialWpmForNewBook(settings: Settings = getSettings()): number {
  return settings.useRecommendedForNewBooks && settings.recommendedWpm ? settings.recommendedWpm : settings.defaultWpm;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    cached = null;
    applyTheme(load().theme);
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, () => DEFAULT_SETTINGS);
}
