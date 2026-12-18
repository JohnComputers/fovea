import { unzipSync } from "fflate";
import { AppError } from "@/lib/errors";
import { normalizeForSearch, splitWords } from "@/lib/text";
import type { Chapter } from "@/lib/types";
import { cleanText, readBlobBytes, throwIfAborted } from "./clean";
import { normalizeIsbn } from "./isbn";
import type { ImportOptions, ParsedBook } from "./types";

const MIN_OPENING_WORDS = 150;
const FONT_ALGORITHMS = new Set(["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"]);
const SKIP_TAGS = new Set(["script", "style", "nav", "head", "title"]);
const BLOCK_TAGS = new Set([
  "p", "div", "li", "ul", "ol", "blockquote", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article",
  "aside", "header", "footer", "figure", "figcaption", "table", "tr", "td", "th", "dl", "dt", "dd", "body",
  "main", "hr", "caption", "address",
]);
const IMAGE_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
};

type Files = Record<string, Uint8Array>;

interface ManifestItem {
  id: string;
  href: string;
  path: string;
  mediaType: string;
  properties: string[];
}
interface SpineItem {
  item: ManifestItem;
  linear: boolean;
}
interface TocEntry {
  path: string;
  title: string;
}
interface Block {
  text: string;
  tag: string;
}

/** A large illustrated EPUB unpacks to well under this; importFile already caps the file itself at 200 MB. */
const MAX_UNPACKED_BYTES = 300 * 1024 * 1024;

const invalid = (detail: string): AppError =>
  new AppError("invalid-file", `This doesn't look like a valid EPUB (${detail}). Try re-downloading it or exporting it again.`);

const decode = (bytes: Uint8Array): string => new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");

function parseXml(text: string): Document | null {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  return doc.getElementsByTagName("parsererror").length > 0 ? null : doc;
}

/** Strict XML first (keeps self-closing tags right), then lenient HTML for sloppy chapters. */
function parseContent(text: string): Document {
  return parseXml(text) ?? new DOMParser().parseFromString(text, "text/html");
}

function byLocal(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS("*", name));
}

function directChild(el: Element, name: string): Element | undefined {
  return Array.from(el.children).find((c) => c.localName === name);
}

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i + 1);
}

function resolvePath(baseDir: string, href: string): string {
  const clean = href.split("#")[0].split("?")[0];
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    // keep the raw href when it has a stray percent sign
  }
  const parts: string[] = [];
  for (const part of `${baseDir}${decoded}`.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/");
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function checkDrm(files: Files): void {
  const drm = new AppError(
    "drm",
    "This book is copy-protected (DRM), so its text can't be read here. Use a DRM-free copy of the book.",
  );
  if (files["META-INF/rights.xml"]) throw drm;
  const encryption = files["META-INF/encryption.xml"];
  if (!encryption) return;
  const doc = parseXml(decode(encryption));
  if (!doc) throw drm;
  for (const method of byLocal(doc, "EncryptionMethod")) {
    if (!FONT_ALGORITHMS.has(method.getAttribute("Algorithm") ?? "")) throw drm;
  }
}

function readManifest(opf: Document, opfDir: string): Map<string, ManifestItem> {
  const manifest = new Map<string, ManifestItem>();
  for (const el of byLocal(opf, "item")) {
    const id = el.getAttribute("id");
    const href = el.getAttribute("href");
    if (!id || !href) continue;
    manifest.set(id, {
      id,
      href,
      path: resolvePath(opfDir, href),
      mediaType: el.getAttribute("media-type") ?? "",
      properties: (el.getAttribute("properties") ?? "").split(/\s+/).filter(Boolean),
    });
  }
  return manifest;
}

function readSpine(opf: Document, manifest: Map<string, ManifestItem>): SpineItem[] {
  const spine: SpineItem[] = [];
  for (const ref of byLocal(opf, "itemref")) {
    const item = manifest.get(ref.getAttribute("idref") ?? "");
    if (item) spine.push({ item, linear: ref.getAttribute("linear") !== "no" });
  }
  return spine;
}

function readToc(files: Files, opf: Document, manifest: Map<string, ManifestItem>): TocEntry[] {
  const navItem = [...manifest.values()].find((i) => i.properties.includes("nav"));
  if (navItem && files[navItem.path]) {
    const nav = parseContent(decode(files[navItem.path]));
    const tocNav = Array.from(nav.getElementsByTagName("nav")).find((n) =>
      (n.getAttribute("epub:type") ?? n.getAttribute("type") ?? "").split(/\s+/).includes("toc"),
    );
    if (tocNav) {
      const dir = dirOf(navItem.path);
      const entries = Array.from(tocNav.getElementsByTagName("a"))
        .map((a) => ({ path: resolvePath(dir, a.getAttribute("href") ?? ""), title: collapse(a.textContent ?? "") }))
        .filter((e) => e.title && e.path);
      if (entries.length) return entries;
    }
  }
  const ncxId = byLocal(opf, "spine")[0]?.getAttribute("toc");
  const ncxItem = (ncxId ? manifest.get(ncxId) : undefined) ?? [...manifest.values()].find((i) => i.mediaType === "application/x-dtbncx+xml");
  if (ncxItem && files[ncxItem.path]) {
    const ncx = parseXml(decode(files[ncxItem.path]));
    if (ncx) {
      const dir = dirOf(ncxItem.path);
      return byLocal(ncx, "navPoint")
        .map((point) => {
          const label = directChild(point, "navLabel");
          const text = label ? directChild(label, "text") : undefined;
          const src = directChild(point, "content")?.getAttribute("src") ?? "";
          return { path: resolvePath(dir, src), title: collapse(text?.textContent ?? "") };
        })
        .filter((e) => e.title && e.path);
    }
  }
  return [];
}

function extractBlocks(doc: Document): Block[] {
  const root = doc.getElementsByTagName("body")[0] ?? doc.documentElement;
  const blocks: Block[] = [];
  let buffer = "";
  let tag = "";
  const flush = (): void => {
    const text = collapse(buffer);
    if (text) blocks.push({ text, tag });
    buffer = "";
  };
  const walk = (node: Node, currentTag: string): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        buffer += child.textContent ?? "";
      } else if (child.nodeType === 1) {
        const el = child as Element;
        const name = el.localName.toLowerCase();
        if (SKIP_TAGS.has(name)) continue;
        if (BLOCK_TAGS.has(name)) {
          flush();
          tag = name;
          walk(el, name);
          flush();
          tag = currentTag;
        } else {
          if (name === "br") buffer += " ";
          walk(el, currentTag);
        }
      }
    }
  };
  tag = "body";
  walk(root, "body");
  flush();
  return blocks;
}

function cleanBlocks(blocks: Block[]): Block[] {
  return blocks
    .map((b) => ({ tag: b.tag, text: cleanText(b.text, "plain").replace(/\n+/g, " ") }))
    .filter((b) => b.text !== "");
}

function firstHeading(blocks: Block[]): Block | undefined {
  return blocks.find((b) => /^h[1-3]$/.test(b.tag));
}

function sameTitle(a: string, b: string): boolean {
  const x = normalizeForSearch(a);
  const y = normalizeForSearch(b);
  return x !== "" && y !== "" && (x === y || x.includes(y) || y.includes(x));
}

function wordTotal(paragraphs: readonly string[]): number {
  return paragraphs.reduce((n, p) => n + splitWords(p).length, 0);
}

function isCoverPage(item: ManifestItem, words: number): boolean {
  const base = item.path.split("/").pop() ?? "";
  return (/^cover/i.test(base) || /^cover/i.test(item.id)) && words < 30;
}

function mimeFor(item: ManifestItem): string {
  if (item.mediaType.startsWith("image/")) return item.mediaType;
  return IMAGE_TYPES[item.path.split(".").pop()?.toLowerCase() ?? ""] ?? "image/jpeg";
}

function findCover(files: Files, opf: Document, manifest: Map<string, ManifestItem>): Blob | undefined {
  const items = [...manifest.values()];
  const metaCover = byLocal(opf, "meta").find((m) => m.getAttribute("name") === "cover")?.getAttribute("content");
  const item =
    items.find((i) => i.properties.includes("cover-image")) ??
    (metaCover ? manifest.get(metaCover) : undefined) ??
    items.find((i) => i.mediaType.startsWith("image/") && /cover/i.test(`${i.id} ${i.href}`));
  const bytes = item ? files[item.path] : undefined;
  if (!item || !bytes) return undefined;
  return new Blob([bytes as BlobPart], { type: mimeFor(item) });
}

function stripHtml(html: string): string {
  return collapse(new DOMParser().parseFromString(html, "text/html").body?.textContent ?? "");
}

function readMetadata(opf: Document): ParsedBook["metadata"] {
  const values = (name: string): string[] =>
    byLocal(opf, name).map((e) => collapse(e.textContent ?? "")).filter(Boolean);
  const metadata: ParsedBook["metadata"] = {};
  const title = values("title")[0];
  if (title) metadata.title = title;
  const authors = values("creator");
  if (authors.length) metadata.authors = authors;
  const language = values("language")[0]?.split("-")[0].toLowerCase();
  if (language) metadata.language = language;
  const publisher = values("publisher")[0];
  if (publisher) metadata.publisher = publisher;
  const date = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(values("date")[0] ?? "");
  if (date) metadata.publishedDate = [date[1], date[2], date[3]].filter(Boolean).join("-");
  const description = byLocal(opf, "description")[0]?.textContent;
  if (description) {
    const text = stripHtml(description);
    if (text) metadata.description = text;
  }
  const subjects = values("subject");
  if (subjects.length) metadata.subjects = subjects;
  for (const id of values("identifier")) {
    const isbn13 = normalizeIsbn(id.replace(/^urn:isbn:/i, ""));
    if (isbn13) {
      metadata.isbn13 = isbn13;
      break;
    }
  }
  return metadata;
}

export async function parseEpub(file: Blob, options?: ImportOptions): Promise<ParsedBook> {
  const { signal, onProgress } = options ?? {};
  throwIfAborted(signal);
  onProgress?.({ stage: "Opening EPUB", fraction: null });
  const bytes = await readBlobBytes(file);
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw invalid("it isn't a zip archive");
  let files: Files;
  let unpacked = 0;
  try {
    // Checked before each entry is inflated, so a zip bomb can't exhaust memory.
    files = unzipSync(bytes, {
      filter: (entry) => {
        unpacked += entry.originalSize;
        return unpacked <= MAX_UNPACKED_BYTES;
      },
    });
  } catch {
    throw invalid("the archive is damaged");
  }
  if (unpacked > MAX_UNPACKED_BYTES) throw invalid("it unpacks to more than 300 MB");
  checkDrm(files);

  const container = files["META-INF/container.xml"];
  if (!container) throw invalid("META-INF/container.xml is missing");
  const containerDoc = parseXml(decode(container));
  if (!containerDoc) throw invalid("META-INF/container.xml is unreadable");
  const opfPath = byLocal(containerDoc, "rootfile")[0]?.getAttribute("full-path");
  if (!opfPath) throw invalid("no package file is listed");
  const opfBytes = files[resolvePath("", opfPath)];
  const opf = opfBytes ? parseXml(decode(opfBytes)) : null;
  if (!opf) throw invalid("the package file is missing or unreadable");
  const opfDir = dirOf(resolvePath("", opfPath));

  const manifest = readManifest(opf, opfDir);
  const spine = readSpine(opf, manifest);
  const toc = readToc(files, opf, manifest);
  const titleByPath = new Map<string, string>();
  for (const entry of toc) if (!titleByPath.has(entry.path)) titleByPath.set(entry.path, entry.title);

  const warnings: string[] = [];
  const chapters: Chapter[] = [];
  let pending: { title: string; paragraphs: string[]; isOpening: boolean } | null = null;
  const closePending = (): void => {
    if (!pending) return;
    const keep = !pending.isOpening || wordTotal(pending.paragraphs) >= MIN_OPENING_WORDS;
    if (keep && pending.paragraphs.length) chapters.push({ title: pending.title, paragraphs: pending.paragraphs });
    pending = null;
  };

  let missing = 0;
  let sectionNumber = 0;
  const readable = spine.filter(({ item, linear }) => linear && !item.properties.includes("nav"));
  for (let i = 0; i < readable.length; i++) {
    throwIfAborted(signal);
    onProgress?.({ stage: "Reading chapters", fraction: i / readable.length });
    const { item } = readable[i];
    const data = files[item.path];
    if (!data || !/html|xml/.test(item.mediaType || "html")) {
      if (!data) missing++;
      continue;
    }
    const blocks = cleanBlocks(extractBlocks(parseContent(decode(data))));
    if (isCoverPage(item, wordTotal(blocks.map((b) => b.text)))) continue;

    const tocTitle = titleByPath.get(item.path);
    const heading = firstHeading(blocks);
    const startsChapter = tocTitle !== undefined || toc.length === 0;
    if (startsChapter) {
      closePending();
      sectionNumber++;
      const title = tocTitle ?? heading?.text ?? `Section ${sectionNumber}`;
      // The chapter heading is shown as the title, so drop it from the body when it is the same text.
      const dropHeading = heading !== undefined && sameTitle(heading.text, title) && blocks.indexOf(heading) < 3;
      const body = blocks.filter((b) => !(dropHeading && b === heading)).map((b) => b.text);
      pending = { title, paragraphs: body, isOpening: false };
    } else if (pending) {
      pending.paragraphs.push(...blocks.map((b) => b.text));
    } else {
      pending = { title: "Opening", paragraphs: blocks.map((b) => b.text), isOpening: true };
    }
  }
  closePending();

  if (missing > 0) warnings.push(`${missing} section${missing === 1 ? " was" : "s were"} listed in the book but missing from the file.`);
  if (chapters.length === 0) {
    throw new AppError("no-text", "No readable text was found in this EPUB. It may contain only images.");
  }
  onProgress?.({ stage: "Reading chapters", fraction: 1 });
  return { metadata: readMetadata(opf), chapters, cover: findCover(files, opf, manifest), warnings };
}
