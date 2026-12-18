/** ISBN and barcode helpers. Pure functions; imported by metadata.ts, BarcodeScanner.tsx and the Add Book page. */

function digitsOnly(input: string): string {
  return input.replace(/[\s-]/g, "").toUpperCase();
}

function isbn13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function isValidIsbn13(s: string): boolean {
  return /^\d{13}$/.test(s) && isbn13CheckDigit(s.slice(0, 12)) === Number(s[12]);
}

export function isValidIsbn10(s: string): boolean {
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (10 - i) * (s[i] === "X" ? 10 : Number(s[i]));
  return sum % 11 === 0;
}

export function isbn10To13(isbn10: string): string {
  const first12 = `978${isbn10.slice(0, 9)}`;
  return `${first12}${isbn13CheckDigit(first12)}`;
}

/** Only 978-prefixed ISBN-13s have an ISBN-10 form. */
export function isbn13To10(isbn13: string): string | null {
  if (!isValidIsbn13(isbn13) || !isbn13.startsWith("978")) return null;
  const body = isbn13.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += (10 - i) * Number(body[i]);
  const check = (11 - (sum % 11)) % 11;
  return `${body}${check === 10 ? "X" : check}`;
}

/** Accepts ISBN-10 or -13 with spaces/hyphens; returns the 13-digit form or null. */
export function normalizeIsbn(input: string): string | null {
  const s = digitsOnly(input);
  if (isValidIsbn13(s)) return s;
  if (isValidIsbn10(s)) return isbn10To13(s);
  return null;
}

export type BarcodeIsbnResult = { ok: true; isbn13: string } | { ok: false; reason: "not-isbn" | "invalid" };

function isValidEan8(s: string): boolean {
  if (!/^\d{8}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += Number(s[i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(s[7]);
}

/** Interprets a scanned barcode. Book barcodes are EAN-13 starting 978/979 (optionally with a 2/5-digit add-on). */
export function isbnFromBarcode(raw: string): BarcodeIsbnResult {
  const main = raw.trim().split(/\s+/)[0] ?? "";
  if (!/^\d+$/.test(main)) return { ok: false, reason: "invalid" };
  if (main.length === 13) {
    if (!isValidIsbn13(main)) return { ok: false, reason: "invalid" };
    return /^97[89]/.test(main) ? { ok: true, isbn13: main } : { ok: false, reason: "not-isbn" };
  }
  if (main.length === 12) {
    // UPC-A is EAN-13 with a leading zero.
    return isValidIsbn13(`0${main}`) ? { ok: false, reason: "not-isbn" } : { ok: false, reason: "invalid" };
  }
  if (main.length === 8) return isValidEan8(main) ? { ok: false, reason: "not-isbn" } : { ok: false, reason: "invalid" };
  return { ok: false, reason: "invalid" };
}
