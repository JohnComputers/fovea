import { AppError } from "@/lib/errors";
import type { TextSource } from "./types";

/** Reads a Blob's bytes; jsdom's Blob lacks arrayBuffer(), so fall back to FileReader. */
export function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new AppError("invalid-file", "This file couldn't be read. Try selecting it again."));
    reader.readAsArrayBuffer(blob);
  });
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new AppError("aborted", "Import cancelled.");
}

export function decodeText(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (view.length >= 2 && view[0] === 0xff && view[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(view.subarray(2));
  }
  if (view.length >= 2 && view[0] === 0xfe && view[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(view.subarray(2));
  }
  const start = view.length >= 3 && view[0] === 0xef && view[1] === 0xbb && view[2] === 0xbf ? 3 : 0;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(view.subarray(start));
  } catch {
    return new TextDecoder("windows-1252").decode(view.subarray(start));
  }
}

const LANGUAGE_CODES: Record<string, string> = {
  english: "en", french: "fr", german: "de", spanish: "es", italian: "it", portuguese: "pt",
  dutch: "nl", latin: "la", finnish: "fi", swedish: "sv", danish: "da", greek: "el", chinese: "zh",
};

export interface GutenbergResult {
  text: string;
  title?: string;
  author?: string;
  language?: string;
}

const START_MARKER = /^[ \t]*\*{3}[ \t]*START OF .*$/im;
const OLD_START_MARKER = /^[ \t]*\*END\*.*$/im;
const END_MARKER = /^[ \t]*(?:\*{3}[ \t]*END OF .*|End of (?:the |this )?Project Gutenberg.*)$/im;

function headerField(header: string, name: string): string | undefined {
  const match = new RegExp(`^${name}:[ \\t]*(.+)$`, "im").exec(header);
  return match?.[1].trim() || undefined;
}

export function stripGutenbergBoilerplate(text: string): GutenbergResult {
  const start = START_MARKER.exec(text) ?? OLD_START_MARKER.exec(text);
  const endSearchFrom = start ? start.index + start[0].length : 0;
  const end = END_MARKER.exec(text.slice(endSearchFrom));
  if (!start && !end) return { text };

  const header = start ? text.slice(0, start.index) : "";
  const bodyStart = start ? start.index + start[0].length : 0;
  const bodyEnd = end ? endSearchFrom + end.index : text.length;
  const language = headerField(header, "Language")?.toLowerCase();
  return {
    text: text.slice(bodyStart, bodyEnd).replace(/^\s+|\s+$/g, ""),
    title: headerField(header, "Title"),
    author: headerField(header, "Author"),
    language: language ? (LANGUAGE_CODES[language] ?? language) : undefined,
  };
}

const LIGATURES: Record<string, string> = {
  "\uFB00": "ff", "\uFB01": "fi", "\uFB02": "fl", "\uFB03": "ffi", "\uFB04": "ffl", "\uFB05": "st", "\uFB06": "st",
};

const STRICT_ROMAN = /^(?:XL|X{0,3})(?:IX|IV|V?I{0,3})$/;
const ROMAN_LOWER_OR_UPPER = /^(?:[ivxl]{1,6}|[IVXL]{1,6})$/;

/** True for lines that are only a page number: "12", "xiv", "Page 12", "- 12 -", "12 of 300". */
export function isPageNumberLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (/^\d{1,3}$/.test(t)) return true;
  if (/^[-–—‒•·\s]*(?:page\s+)?\d{1,4}[-–—‒•·\s]*$/i.test(t)) return true;
  if (/^(?:page\s+)?\d{1,4}\s+of\s+\d{1,4}$/i.test(t)) return true;
  return t !== "I" && t !== "i" && ROMAN_LOWER_OR_UPPER.test(t) && STRICT_ROMAN.test(t.toUpperCase());
}

// Compound words that keep their hyphen when a line break falls after it.
const KEEP_HYPHEN_PREFIXES = new Set(["self", "well", "ill", "half", "ex", "non", "vice", "quasi"]);

/** Joins hard-wrapped lines; the one place that decides what happens at a line-end hyphen. */
function joinLines(lines: string[], dehyphenate: boolean): string {
  let out = "";
  for (const line of lines) {
    if (!out) {
      out = line;
      continue;
    }
    const hyphenEnd = /([\p{L}])[-\u2010\u00AC]$/u.exec(out);
    if (hyphenEnd && /^\p{Ll}/u.test(line)) {
      const nextWord = /^\S+/.exec(line)?.[0] ?? "";
      const leftWord = /([\p{L}]+)[-\u2010\u00AC]$/u.exec(out)?.[1].toLowerCase() ?? "";
      const isCompound = nextWord.includes("-") || KEEP_HYPHEN_PREFIXES.has(leftWord);
      const hyphenChar = out.endsWith("\u00AC") ? "" : "-";
      if (dehyphenate && !isCompound) out = out.slice(0, -1) + line;
      else out = out.slice(0, -1) + hyphenChar + line;
      continue;
    }
    out += ` ${line}`;
  }
  return out;
}

function stripControl(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\f/g, "\n\n")
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000\t]/g, " ")
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "")
    .replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .replace(/[\uFB00-\uFB06]/g, (c) => LIGATURES[c] ?? c);
}

function gutenbergCleanup(text: string): string {
  return text
    .replace(/\[Illustration[^\]]*\]/gi, "")
    .replace(/(?<![\p{L}\p{N}_])_((?:(?!\n[ \t]*\n)[^_])+?)_(?![\p{L}\p{N}_])/gu, "$1");
}

function isNoiseLine(line: string, isolated: boolean): boolean {
  if (/^[^\p{L}\p{N}]{1,2}$/u.test(line)) return true;
  return isolated && /^\p{L}$/u.test(line) && !/^[aAI]$/.test(line);
}

function fixPunctuationSpacing(text: string): string {
  return text
    .replace(/[ ]+([,.;:!?])(?=\s|$|["”’')])/g, "$1")
    .replace(/\([ ]+/g, "(")
    .replace(/[ ]+\)/g, ")");
}

function splitParagraphLines(text: string): string[][] {
  const lines = text.split("\n").map((line) => line.replace(/ {2,}/g, " ").trim());
  const blocks: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line === "") {
      if (current.length) blocks.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length) blocks.push(current);

  // Some files put one paragraph per line with no blank lines at all.
  const flat = blocks.length === 1 ? blocks[0] : [];
  if (flat.length >= 2) {
    const sorted = flat.map((l) => l.length).sort((a, b) => a - b);
    if (sorted[Math.floor(sorted.length / 2)] > 90) return flat.map((l) => [l]);
  }
  return blocks;
}

export function cleanText(text: string, source: TextSource): string {
  let working = stripControl(text);
  if (source === "gutenberg") working = gutenbergCleanup(working);
  const machineRead = source === "ocr" || source === "pdf";

  const paragraphs: string[] = [];
  for (const block of splitParagraphLines(working)) {
    let lines = block;
    if (machineRead) {
      lines = lines.filter((line) => !isPageNumberLine(line));
      lines = lines.filter((line) => !isNoiseLine(line, block.length === 1));
    }
    if (!lines.length) continue;
    let paragraph = joinLines(lines, machineRead).replace(/\s+/g, " ").trim();
    if (machineRead) paragraph = fixPunctuationSpacing(paragraph);
    if (paragraph) paragraphs.push(paragraph);
  }
  return paragraphs.join("\n\n");
}
