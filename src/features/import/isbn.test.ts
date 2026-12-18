import { describe, expect, it } from "vitest";
import { isbn10To13, isbn13To10, isbnFromBarcode, isValidIsbn10, isValidIsbn13, normalizeIsbn } from "./isbn";

describe("isbn", () => {
  it("validates ISBN-13 and ISBN-10 including X check digit", () => {
    expect(isValidIsbn13("9780141439518")).toBe(true);
    expect(isValidIsbn13("9780141439519")).toBe(false);
    expect(isValidIsbn10("080442957X")).toBe(true);
    expect(isValidIsbn10("0804429570")).toBe(false);
  });

  it("normalizes formatted input to ISBN-13", () => {
    expect(normalizeIsbn("978-0-14-143951-8")).toBe("9780141439518");
    expect(normalizeIsbn("0 8044 2957 x")).toBe("9780804429573");
    expect(normalizeIsbn("0141439513")).toBe("9780141439518");
    expect(normalizeIsbn("12345")).toBeNull();
    expect(normalizeIsbn("9780141439519")).toBeNull();
  });

  it("converts between forms", () => {
    expect(isbn10To13("080442957X")).toBe("9780804429573");
    expect(isbn13To10("9780804429573")).toBe("080442957X");
    expect(isbn13To10("9791032305690")).toBeNull();
  });

  it("reads barcodes", () => {
    expect(isbnFromBarcode("9780141439518")).toEqual({ ok: true, isbn13: "9780141439518" });
    expect(isbnFromBarcode("9780141439518 51299")).toEqual({ ok: true, isbn13: "9780141439518" });
    expect(isbnFromBarcode("9791032305690")).toEqual({ ok: true, isbn13: "9791032305690" });
    expect(isbnFromBarcode("4006381333931")).toEqual({ ok: false, reason: "not-isbn" });
    expect(isbnFromBarcode("036000291452")).toEqual({ ok: false, reason: "not-isbn" });
    expect(isbnFromBarcode("96385074")).toEqual({ ok: false, reason: "not-isbn" });
    expect(isbnFromBarcode("9780141439510")).toEqual({ ok: false, reason: "invalid" });
    expect(isbnFromBarcode("hello")).toEqual({ ok: false, reason: "invalid" });
  });
});
