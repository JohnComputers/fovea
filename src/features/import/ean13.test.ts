import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatOneDReader,
  RGBLuminanceSource,
} from "@zxing/library";
import { describe, expect, it } from "vitest";
import { encodeEan13, renderEan13 } from "./ean13";
import { isbnFromBarcode } from "./isbn";

function decode(digits: string): string {
  const { width, height, data } = renderEan13(digits);
  const luminance = new Uint8ClampedArray(width * height);
  for (let i = 0; i < luminance.length; i++) luminance[i] = data[i * 4];
  const hints = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
    [DecodeHintType.TRY_HARDER, true],
  ]);
  const reader = new MultiFormatOneDReader(hints);
  return reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luminance, width, height)))).getText();
}

describe("ean13", () => {
  it("has 95 modules and computes a missing check digit", () => {
    expect(encodeEan13("9780141439518")).toHaveLength(95);
    expect(encodeEan13("978014143951")).toEqual(encodeEan13("9780141439518"));
  });

  it("rejects bad input", () => {
    expect(() => encodeEan13("97801414395")).toThrow();
    expect(() => encodeEan13("9780141439510")).toThrow();
  });

  it("renders a barcode that ZXing decodes back to the ISBN", () => {
    const text = decode("9780141439518");
    expect(text).toBe("9780141439518");
    expect(isbnFromBarcode(text)).toEqual({ ok: true, isbn13: "9780141439518" });
  });
});
