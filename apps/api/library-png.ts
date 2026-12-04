import { libraryVisualPngBytes, libraryVisualRegionSide } from "../../packages/core/library-visual";

const pngHeader = "\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR";
const pngBitDepths: Record<number, readonly number[]> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};
const pngCrcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++)
    crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc;
});

function readUint32(bytes: string, offset: number) {
  return ((bytes.charCodeAt(offset) << 24) | (bytes.charCodeAt(offset + 1) << 16) |
    (bytes.charCodeAt(offset + 2) << 8) | bytes.charCodeAt(offset + 3)) >>> 0;
}

function matchesPngChecksum(bytes: string, start: number, end: number) {
  let crc = 0xffffffff;
  for (let offset = start; offset < end; offset++)
    crc = (crc >>> 8) ^ pngCrcTable[(crc ^ bytes.charCodeAt(offset)) & 0xff];
  return ((crc ^ 0xffffffff) >>> 0) === readUint32(bytes, end);
}

export function isBoundedPng(base64: string) {
  let bytes: string;
  try {
    bytes = atob(base64);
  } catch {
    return false;
  }
  if (bytes.length < 33 || bytes.length > libraryVisualPngBytes ||
    !bytes.startsWith(pngHeader) || btoa(bytes) !== base64) return false;
  const width = readUint32(bytes, 16);
  const height = readUint32(bytes, 20);
  if (!width || !height || width > libraryVisualRegionSide || height > libraryVisualRegionSide ||
    !pngBitDepths[bytes.charCodeAt(25)]?.includes(bytes.charCodeAt(24)) ||
    bytes.charCodeAt(26) !== 0 || bytes.charCodeAt(27) !== 0 || bytes.charCodeAt(28) > 1)
    return false;

  // Check chunk framing and checksums without decompressing untrusted pixel data.
  let hasImageData = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = readUint32(bytes, offset);
    const chunk = bytes.slice(offset + 4, offset + 8);
    const contentEnd = offset + 8 + length;
    const next = contentEnd + 4;
    if (next > bytes.length || !/^[A-Za-z]{4}$/.test(chunk) ||
      !matchesPngChecksum(bytes, offset + 4, contentEnd)) return false;
    if (chunk === "IDAT" && length) hasImageData = true;
    if (chunk === "IEND") return hasImageData && length === 0 && next === bytes.length;
    if (chunk === "IHDR" && offset !== 8) return false;
    offset = next;
  }
  return false;
}
