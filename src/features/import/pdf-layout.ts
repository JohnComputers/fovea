import { looksLikeHeading } from "./chapters";
import { isPageNumberLine } from "./clean";

/** A positioned run of text from a PDF page. y grows upward (PDF user space). */
export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfLine {
  text: string;
  x: number;
  y: number;
  height: number;
}

const SPACE_GAP_RATIO = 0.15;
const PARAGRAPH_GAP_RATIO = 1.3;
const INDENT_RATIO = 0.8;
const REPEAT_SHARE = 0.3;
const EDGE_LINES = 2;
const TERMINAL = /[.!?…:;"”’')»\]]\s*$/;

/** Groups text items into lines (top to bottom) and inserts spaces where there is a horizontal gap. */
export function itemsToLines(items: readonly PdfTextItem[]): PdfLine[] {
  const usable = items.filter((item) => item.str.length > 0);
  const sorted = [...usable].sort((a, b) => b.y - a.y || a.x - b.x);
  const groups: PdfTextItem[][] = [];
  let referenceY = Number.NaN;
  let tolerance = 0;
  for (const item of sorted) {
    if (groups.length === 0 || referenceY - item.y > tolerance) {
      groups.push([item]);
      referenceY = item.y;
      tolerance = Math.max(2, 0.5 * item.height);
    } else {
      groups[groups.length - 1].push(item);
    }
  }
  const lines: PdfLine[] = [];
  for (const group of groups) {
    const ordered = [...group].sort((a, b) => a.x - b.x);
    const height = Math.max(...ordered.map((i) => i.height), 1);
    let text = "";
    let previousEnd = Number.NaN;
    for (const item of ordered) {
      const gap = item.x - previousEnd;
      const needsSpace =
        text !== "" && gap > SPACE_GAP_RATIO * height && !/\s$/.test(text) && !/^\s/.test(item.str);
      text += (needsSpace ? " " : "") + item.str;
      previousEnd = item.x + item.width;
    }
    const trimmed = text.replace(/\s+/g, " ").trim();
    if (trimmed) lines.push({ text: trimmed, x: ordered[0].x, y: group[0].y, height });
  }
  return lines;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Typical distance between consecutive lines of body text across pages. */
export function medianLineSpacing(pages: readonly (readonly PdfLine[])[]): number {
  const gaps: number[] = [];
  for (const lines of pages) {
    for (let i = 1; i < lines.length; i++) {
      const gap = lines[i - 1].y - lines[i].y;
      if (gap > 0) gaps.push(gap);
    }
  }
  return median(gaps);
}

/** The most common left edge of lines (rounded), i.e. the body text margin. */
export function dominantLeftMargin(pages: readonly (readonly PdfLine[])[]): number {
  const counts = new Map<number, number>();
  for (const lines of pages) {
    for (const line of lines) {
      const key = Math.round(line.x);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let best = 0;
  let bestCount = -1;
  for (const [x, count] of counts) {
    if (count > bestCount) {
      best = x;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Splits a page's lines into paragraphs. Lines inside a paragraph are joined with "\n" so that
 * cleanText() can de-hyphenate and re-wrap them later.
 */
export function linesToParagraphs(lines: readonly PdfLine[], spacing: number, leftMargin: number): string[] {
  const paragraphs: string[] = [];
  let current: string[] = [];
  lines.forEach((line, index) => {
    const previous = lines[index - 1];
    let startsNew = index === 0;
    if (previous) {
      const gap = previous.y - line.y;
      const bigGap = spacing > 0 && gap > spacing * PARAGRAPH_GAP_RATIO;
      const indented = line.x - leftMargin > INDENT_RATIO * line.height;
      startsNew = bigGap || (indented && TERMINAL.test(previous.text));
    }
    if (startsNew && current.length) {
      paragraphs.push(current.join("\n"));
      current = [];
    }
    current.push(line.text);
  });
  if (current.length) paragraphs.push(current.join("\n"));
  return paragraphs;
}

function repeatKey(text: string): string {
  return text.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Removes running headers and footers (first/last two lines that repeat on at least 30% of pages,
 * digits ignored) and page-number lines at the page edges. Returns new arrays.
 */
export function removeRunningLines(pages: readonly (readonly PdfLine[])[]): PdfLine[][] {
  const counts = new Map<string, number>();
  for (const lines of pages) {
    const keys = new Set<string>();
    for (const line of edgeLines(lines)) keys.add(repeatKey(line.text));
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const threshold = Math.max(2, Math.ceil(pages.length * REPEAT_SHARE));
  return pages.map((lines) => {
    const edges = new Set(edgeLines(lines));
    return lines.filter((line) => {
      if (!edges.has(line)) return true;
      if (isPageNumberLine(line.text)) return false;
      return (counts.get(repeatKey(line.text)) ?? 0) < threshold;
    });
  });
}

function edgeLines<T>(lines: readonly T[]): T[] {
  if (lines.length <= EDGE_LINES * 2) return [...lines];
  return [...lines.slice(0, EDGE_LINES), ...lines.slice(-EDGE_LINES)];
}

/** Same idea as removeRunningLines for plain text pages (OCR): first and last non-empty line only. */
export function removeRunningTextLines(pages: readonly string[]): string[] {
  const split = pages.map((page) => page.split(/\r?\n/));
  const edgeIndexes = split.map((lines) => {
    const filled = lines.map((l, i) => ({ l: l.trim(), i })).filter((e) => e.l !== "");
    return filled.length ? [filled[0], filled[filled.length - 1]] : [];
  });
  const counts = new Map<string, number>();
  for (const edges of edgeIndexes) {
    for (const key of new Set(edges.map((e) => repeatKey(e.l)))) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const threshold = Math.max(2, Math.ceil(pages.length * REPEAT_SHARE));
  return split.map((lines, p) => {
    const drop = new Set(
      edgeIndexes[p]
        .filter((e) => isPageNumberLine(e.l) || (counts.get(repeatKey(e.l)) ?? 0) >= threshold)
        .map((e) => e.i),
    );
    return lines.filter((_l, i) => !drop.has(i)).join("\n");
  });
}

/**
 * Joins a paragraph that continues onto the next page. Pieces are joined with "\n" so that
 * cleanText() later re-wraps them and repairs a hyphenated word split by the page break.
 */
export function mergePageParagraphs(pages: readonly (readonly string[])[], requireLowercaseStart: boolean): string[] {
  const result: string[] = [];
  for (const page of pages) {
    page.forEach((paragraph, index) => {
      const last = result[result.length - 1];
      const continues =
        index === 0 &&
        last !== undefined &&
        !TERMINAL.test(last) &&
        !looksLikeHeading(paragraph) &&
        (!requireLowercaseStart || /^\p{Ll}/u.test(paragraph) || /[-\u2010]$/.test(last));
      if (continues) result[result.length - 1] = `${last}\n${paragraph}`;
      else result.push(paragraph);
    });
  }
  return result;
}
