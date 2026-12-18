const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
// Left-half parity pattern chosen by the first digit (L or G per position).
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

function checkDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

/** Module pattern (true = black bar) of an EAN-13 including guards; 12 digits get a computed check digit. */
export function encodeEan13(digits: string): boolean[] {
  if (!/^\d{12,13}$/.test(digits)) throw new Error("EAN-13 needs 12 or 13 digits.");
  const full = digits.length === 12 ? `${digits}${checkDigit(digits)}` : digits;
  if (checkDigit(full.slice(0, 12)) !== Number(full[12])) throw new Error("EAN-13 check digit is wrong.");
  const parity = PARITY[Number(full[0])];
  let bits = "101";
  for (let i = 0; i < 6; i++) bits += (parity[i] === "L" ? L : G)[Number(full[i + 1])];
  bits += "01010";
  for (let i = 0; i < 6; i++) bits += R[Number(full[i + 7])];
  bits += "101";
  return Array.from(bits, (b) => b === "1");
}

export interface Ean13Options {
  moduleWidth?: number;
  height?: number;
  quietZone?: number;
}

/** Renders black bars on white as RGBA pixels. */
export function renderEan13(
  digits: string,
  options: Ean13Options = {},
): { width: number; height: number; data: Uint8ClampedArray } {
  const { moduleWidth = 3, height = 120, quietZone = 10 } = options;
  const modules = encodeEan13(digits);
  const width = (modules.length + quietZone * 2) * moduleWidth;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let m = 0; m < modules.length; m++) {
    if (!modules[m]) continue;
    for (let dx = 0; dx < moduleWidth; dx++) {
      const x = (m + quietZone) * moduleWidth + dx;
      for (let y = 0; y < height; y++) {
        const i = (y * width + x) * 4;
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
      }
    }
  }
  return { width, height, data };
}
