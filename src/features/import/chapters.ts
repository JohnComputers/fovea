import { splitWords } from "@/lib/text";
import type { Chapter } from "@/lib/types";

const MIN_CHAPTER_WORDS = 40;
const MIN_OPENING_WORDS = 150;
const LONG_TEXT_WORDS = 20_000;
const SECTION_WORDS = 5_000;
const MAX_TITLE_WORDS = 12;

const NUMBER_WORDS = new Set(
  ("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen " +
    "eighteen nineteen twenty thirty forty fifty first second third fourth fifth sixth seventh eighth ninth tenth " +
    "eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth").split(" "),
);
const SMALL_WORDS = new Set("a an and as at but by for in of on or the to with from nor".split(" "));
const STANDALONE = new Set([
  "prologue", "epilogue", "preface", "introduction", "foreword", "afterword", "conclusion", "appendix",
]);
const KEYWORDS = new Set(["chapter", "book", "part", "section", "volume", "act"]);
const ROMAN = /^(?:M{0,3})(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;

interface Heading {
  title: string;
  /** Title came from this paragraph only (a following title paragraph is not consumed). */
  consumesNext: boolean;
}

function wordCount(text: string): number {
  return splitWords(text).length;
}

function isRoman(token: string): boolean {
  return token.length > 0 && token === token.toUpperCase() && ROMAN.test(token);
}

function isNumberToken(token: string): boolean {
  return /^\d{1,4}$/.test(token) || isRoman(token) || NUMBER_WORDS.has(token.toLowerCase());
}

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(/(\s+)/)
    .map((part, index, parts) => {
      if (/^\s*$/.test(part)) return part;
      const isFirst = parts.slice(0, index).every((p) => /^\s*$/.test(p));
      if (!isFirst && SMALL_WORDS.has(part)) return part;
      return part.replace(/^(\P{L}*)(\p{L})/u, (_m, lead: string, letter: string) => lead + letter.toUpperCase());
    })
    .join("");
}

function tidyTitle(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").replace(/^[\s.:\-–—]+|[\s.]+$/g, "");
  const letters = trimmed.replace(/[^\p{L}]/gu, "");
  const allCaps = letters.length >= 2 && letters === letters.toUpperCase();
  return allCaps ? titleCase(trimmed) : trimmed;
}

function isTitleLike(text: string): boolean {
  const words = splitWords(text);
  if (words.length === 0 || words.length > 8 || text.length > 80) return false;
  if (/^["“‘'(]/.test(text) || /[,;]$/.test(text)) return false;
  const significant = words.filter((w) => !SMALL_WORDS.has(w.toLowerCase()));
  return significant.every((w) => /^[\p{Lu}\p{N}]/u.test(w.replace(/^["“‘'(]+/, "")));
}

function parseKeywordHeading(paragraph: string): Heading | null {
  if (!/^\p{Lu}/u.test(paragraph)) return null;
  const match = /^(chapter|book|part|section|volume|act)\s+(the\s+)?([\p{L}\p{N}]+)\s*([.:\-–—])?\s*([\s\S]*)$/iu.exec(paragraph);
  if (!match || !KEYWORDS.has(match[1].toLowerCase())) return null;
  const [, keyword, the, number, separator, rest] = match;
  if (!isNumberToken(number)) return null;
  if (wordCount(rest) > MAX_TITLE_WORDS || rest.length > 90) return null;
  // Without a separator, "Part One of the story..." is prose unless the rest looks like a title.
  if (rest && !separator && !isTitleLike(rest.replace(/\.$/, ""))) return null;
  const numberText = the ? titleCase(`the ${number}`) : isRoman(number) || /^\d+$/.test(number) ? number : titleCase(number);
  const head = `${keyword.charAt(0).toUpperCase()}${keyword.slice(1).toLowerCase()} ${numberText}`;
  const title = tidyTitle(rest);
  return { title: title ? `${head}: ${title}` : head, consumesNext: !title };
}

/** Returns a chapter title when the whole paragraph is a heading. */
function parseHeading(paragraph: string): Heading | null {
  if (paragraph.length > 120) return null;
  const keyword = parseKeywordHeading(paragraph);
  if (keyword) return keyword;
  const bare = paragraph.replace(/[.:]$/, "").trim();
  if (STANDALONE.has(bare.toLowerCase())) return { title: titleCase(bare), consumesNext: false };
  const roman = /^([IVXLCDM]+)[.:]?(?:\s+(.+))?$/.exec(paragraph);
  if (roman && isRoman(roman[1]) && (roman[1].length > 1 || "IVX".includes(roman[1]))) {
    const rest = roman[2] ? tidyTitle(roman[2]) : "";
    if (rest && (wordCount(rest) > MAX_TITLE_WORDS || !isTitleLike(rest))) return null;
    return { title: rest ? `${roman[1]}: ${rest}` : roman[1], consumesNext: !rest };
  }
  return null;
}

/** True when a paragraph looks like a chapter heading (used to avoid joining headings across pages). */
export function looksLikeHeading(paragraph: string): boolean {
  return parseHeading(paragraph.replace(/\s+/g, " ").trim()) !== null;
}

interface Section {
  title: string;
  paragraphs: string[];
}

function sectionWords(paragraphs: readonly string[]): number {
  return paragraphs.reduce((sum, p) => sum + wordCount(p), 0);
}

function splitByHeadings(paragraphs: string[]): { front: string[]; sections: Section[] } | null {
  const front: string[] = [];
  const raw: Section[] = [];
  for (let i = 0; i < paragraphs.length; i++) {
    const heading = parseHeading(paragraphs[i]);
    if (!heading) {
      (raw.length ? raw[raw.length - 1].paragraphs : front).push(paragraphs[i]);
      continue;
    }
    let title = heading.title;
    const next = paragraphs[i + 1];
    if (heading.consumesNext && next !== undefined && !parseHeading(next) && isTitleLike(next.replace(/\.$/, ""))) {
      title = `${title}: ${tidyTitle(next)}`;
      i++;
    }
    raw.push({ title, paragraphs: [] });
  }
  if (raw.length === 0) return null;

  // Headings with almost no text before the next heading are contents lists, not chapters.
  // Any text they did hold is kept by moving it into the previous chapter or the front matter.
  const sections: Section[] = [];
  raw.forEach((section, index) => {
    const isLast = index === raw.length - 1;
    if (!isLast && sectionWords(section.paragraphs) < MIN_CHAPTER_WORDS) {
      (sections.length ? sections[sections.length - 1].paragraphs : front).push(...section.paragraphs);
    } else {
      sections.push(section);
    }
  });
  return { front, sections };
}

function splitBySize(paragraphs: string[]): Chapter[] {
  const total = sectionWords(paragraphs);
  const parts = Math.max(2, Math.round(total / SECTION_WORDS));
  const target = total / parts;
  const chapters: Chapter[] = [];
  let current: string[] = [];
  let currentWords = 0;
  for (const paragraph of paragraphs) {
    current.push(paragraph);
    currentWords += wordCount(paragraph);
    if (currentWords >= target && chapters.length < parts - 1) {
      chapters.push({ title: `Part ${chapters.length + 1}`, paragraphs: current });
      current = [];
      currentWords = 0;
    }
  }
  if (current.length) chapters.push({ title: `Part ${chapters.length + 1}`, paragraphs: current });
  return chapters;
}

export function splitIntoChapters(text: string, options?: { fallbackTitle?: string; continuesBook?: boolean }): Chapter[] {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length === 0) return [];
  const found = splitByHeadings(paragraphs);
  if (!found) {
    return sectionWords(paragraphs) > LONG_TEXT_WORDS
      ? splitBySize(paragraphs)
      : [{ title: options?.fallbackTitle ?? "Text", paragraphs }];
  }
  const chapters: Chapter[] = [];
  if (options?.continuesBook && found.front.length) {
    // Pages added to a book often open with the end of its last chapter: keep every word, under the
    // fallback title, which tells saving to join it to that chapter.
    chapters.push({ title: options.fallbackTitle ?? "Opening", paragraphs: found.front });
  } else if (found.front.length && sectionWords(found.front) >= MIN_OPENING_WORDS) {
    // Shorter text before the first heading is a title page or contents list.
    chapters.push({ title: "Opening", paragraphs: found.front });
  }
  for (const section of found.sections) {
    if (section.paragraphs.length) chapters.push({ title: section.title, paragraphs: section.paragraphs });
  }
  if (chapters.length === 0) return [{ title: options?.fallbackTitle ?? "Text", paragraphs }];
  return chapters;
}
