import { encodeUtf8 } from "./webcrypto";

export interface ZipEntryInput {
  name: string;
  data: Uint8Array | string;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16LE(view: DataView, offset: number, val: number) {
  view.setUint16(offset, val & 0xffff, true);
}

function writeUint32LE(view: DataView, offset: number, val: number) {
  view.setUint32(offset, val >>> 0, true);
}

/**
 * Pure TypeScript ZIP builder (STORE compression method 0) with exact CRC32 and headers.
 * Produces archives readable on iOS Files, Android, macOS, and Windows.
 */
export function createZipArchive(entries: ZipEntryInput[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, "");
    const nameBytes = encodeUtf8(cleanName);
    const dataBytes = typeof entry.data === "string" ? encodeUtf8(entry.data) : entry.data;
    const sum = crc32(dataBytes);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lhView = new DataView(localHeader.buffer);
    writeUint32LE(lhView, 0, 0x04034b50);
    writeUint16LE(lhView, 4, 20); // version needed
    writeUint16LE(lhView, 6, 0x0800); // UTF-8 filename flag
    writeUint16LE(lhView, 8, 0); // store (no compression; photos/videos already compressed)
    writeUint16LE(lhView, 10, 0);
    writeUint16LE(lhView, 12, 0);
    writeUint32LE(lhView, 14, sum);
    writeUint32LE(lhView, 18, dataBytes.length);
    writeUint32LE(lhView, 22, dataBytes.length);
    writeUint16LE(lhView, 26, nameBytes.length);
    writeUint16LE(lhView, 28, 0);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename)
    const central = new Uint8Array(46 + nameBytes.length);
    const cdView = new DataView(central.buffer);
    writeUint32LE(cdView, 0, 0x02014b50);
    writeUint16LE(cdView, 4, 20);
    writeUint16LE(cdView, 6, 20);
    writeUint16LE(cdView, 8, 0x0800);
    writeUint16LE(cdView, 10, 0);
    writeUint16LE(cdView, 12, 0);
    writeUint16LE(cdView, 14, 0);
    writeUint32LE(cdView, 16, sum);
    writeUint32LE(cdView, 20, dataBytes.length);
    writeUint32LE(cdView, 24, dataBytes.length);
    writeUint16LE(cdView, 28, nameBytes.length);
    writeUint16LE(cdView, 30, 0);
    writeUint16LE(cdView, 32, 0);
    writeUint16LE(cdView, 34, 0);
    writeUint16LE(cdView, 36, 0);
    writeUint32LE(cdView, 38, 0);
    writeUint32LE(cdView, 42, offset);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  writeUint32LE(eocdView, 0, 0x06054b50);
  writeUint16LE(eocdView, 4, 0);
  writeUint16LE(eocdView, 6, 0);
  writeUint16LE(eocdView, 8, entries.length);
  writeUint16LE(eocdView, 10, entries.length);
  writeUint32LE(eocdView, 12, centralSize);
  writeUint32LE(eocdView, 16, offset);
  writeUint16LE(eocdView, 20, 0);

  const totalSize = offset + centralSize + eocd.length;
  const archive = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  archive.set(eocd, cursor);
  return archive;
}
