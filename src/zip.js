'use strict';

// Minimal, dependency-free ZIP writer/reader for project archives.
//
// Writer guarantees:
// - entries are sorted by their POSIX name and written with a fixed DOS
//   timestamp (1980-01-01 00:00:00), so identical inputs produce identical bytes;
// - names are UTF-8 and must be safe relative paths (no absolute paths, drive
//   prefixes, backslashes, NUL bytes, "." or ".." segments).
//
// Reader guarantees:
// - rejects malformed archives, CRC/size mismatches, encrypted entries, ZIP64,
//   unsupported compression methods, unsafe entry names, and (on Unix archives)
//   symlinks or other non-regular entry types.
//
// Directory entries are allowed by the reader (and ignored by extraction);
// created archives contain file entries only.

const zlib = require('zlib');

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

const DOS_TIME = 0; // 00:00:00
const DOS_DATE = 0x0021; // 1980-01-01 (minimum valid DOS date)
const UTF8_FLAG = 0x0800;

const MAX_UINT16 = 0xffff;
const MAX_UINT32 = 0xffffffff;

// Defensive limits so a small malicious archive cannot exhaust process memory
// through an oversized entry or an aggregate of entries. Callers may raise
// these explicitly when handling legitimately large payloads.
const DEFAULT_MAX_ENTRY_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_UNCOMPRESSED_BYTES = 1024 * 1024 * 1024;
const DEFAULT_MAX_ENTRIES = 10000;

// Names Windows refuses to create as files/directories, regardless of case or
// extension (CON, CON.txt, COM1.log, ...).
const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9]|conin\$|conout\$)$/i;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let value = i;
    for (let bit = 0; bit < 8; bit++) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function validateEntryName(name) {
  if (typeof name !== 'string' || name.length === 0) {
    throw new Error('Unsafe ZIP entry name: name must be a non-empty string');
  }
  if (name.includes('\0')) {
    throw new Error(`Unsafe ZIP entry name (NUL byte): ${JSON.stringify(name)}`);
  }
  if (name.includes('\\')) {
    throw new Error(`Unsafe ZIP entry name (backslash): ${name}`);
  }
  if (name.startsWith('/')) {
    throw new Error(`Unsafe ZIP entry name (absolute path): ${name}`);
  }
  if (/^[A-Za-z]:/.test(name)) {
    throw new Error(`Unsafe ZIP entry name (drive path): ${name}`);
  }
  for (let i = 0; i < name.length; i++) {
    const code = name.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      throw new Error(`Unsafe ZIP entry name (control character): ${JSON.stringify(name)}`);
    }
    if (name[i] === ':') {
      throw new Error(`Unsafe ZIP entry name (colon not allowed): ${name}`);
    }
  }
  const isDirectory = name.endsWith('/');
  const body = isDirectory ? name.slice(0, -1) : name;
  if (body.length === 0) {
    throw new Error(`Unsafe ZIP entry name: ${JSON.stringify(name)}`);
  }
  for (const segment of body.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new Error(`Unsafe ZIP entry name (path segment "${segment}"): ${name}`);
    }
    if (segment.endsWith('.') || segment.endsWith(' ')) {
      throw new Error(
        `Unsafe ZIP entry name (segment has a trailing dot or space): ${JSON.stringify(name)}`
      );
    }
    const deviceStem = segment.split('.')[0];
    if (WINDOWS_RESERVED_NAME_RE.test(deviceStem)) {
      throw new Error(
        `Unsafe ZIP entry name (reserved Windows device name "${segment}"): ${name}`
      );
    }
  }
  // Filesystems on macOS/Windows are commonly case-insensitive, and macOS
  // treats NFC and NFD spellings as the same name. Detect collisions using a
  // normalized key; the original name is still what gets written.
  const collisionKey = body.normalize('NFC').toLowerCase();
  return { name, isDirectory, collisionKey };
}

function compareNames(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Create a deterministic ZIP archive from file entries.
 * @param {Array<{name: string, data: Buffer|Uint8Array|string}>} entries
 * @returns {Buffer}
 */
function createZip(entries) {
  if (!Array.isArray(entries)) {
    throw new TypeError('createZip expects an array of {name, data} entries');
  }
  if (entries.length > MAX_UINT16) {
    throw new Error(`Too many ZIP entries (${entries.length}); ZIP64 is not supported`);
  }

  const prepared = [];
  const seen = new Map();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') {
      throw new TypeError('ZIP entry must be an object with name and data');
    }
    const { name, isDirectory, collisionKey } = validateEntryName(entry.name);
    if (isDirectory) {
      throw new Error(`createZip only writes file entries; directory name is not allowed: ${name}`);
    }
    if (seen.has(collisionKey)) {
      const existing = seen.get(collisionKey);
      throw new Error(
        existing === name
          ? `Duplicate ZIP entry name: ${name}`
          : `Duplicate ZIP entry name: ${name} (collides with ${existing})`
      );
    }
    seen.set(collisionKey, name);
    const data = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data === undefined ? '' : entry.data);
    prepared.push({ name, data });
  }
  prepared.sort((a, b) => compareNames(a.name, b.name));

  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const { name, data } of prepared) {
    const nameBytes = Buffer.from(name, 'utf8');
    if (nameBytes.length > MAX_UINT16) {
      throw new Error(`ZIP entry name is too long: ${name}`);
    }
    if (data.length > MAX_UINT32) {
      throw new Error(`ZIP entry data is too large: ${name}`);
    }
    const crc = crc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = compressed.length < data.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? compressed : data;
    if (payload.length > MAX_UINT32) {
      throw new Error(`Compressed ZIP entry is too large: ${name}`);
    }
    if (offset > MAX_UINT32) {
      throw new Error('ZIP archive is too large; ZIP64 is not supported');
    }

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(20, 4); // version needed to extract
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28); // extra field length
    localChunks.push(local, nameBytes, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIG, 0);
    central.writeUInt16LE((3 << 8) | 20, 4); // made by: Unix, spec 2.0
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(UTF8_FLAG, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30); // extra field length
    central.writeUInt16LE(0, 32); // comment length
    central.writeUInt16LE(0, 34); // disk number start
    central.writeUInt16LE(0, 36); // internal attributes
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38); // regular file, rw-r--r--
    central.writeUInt32LE(offset, 42);
    centralChunks.push(central, nameBytes);

    offset += local.length + nameBytes.length + payload.length;
  }

  const centralDirectory = Buffer.concat(centralChunks);
  if (centralDirectory.length > MAX_UINT32 || offset > MAX_UINT32) {
    throw new Error('ZIP archive is too large; ZIP64 is not supported');
  }

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(0, 4); // number of this disk
  eocd.writeUInt16LE(0, 6); // disk where central directory starts
  eocd.writeUInt16LE(prepared.length, 8); // entries on this disk
  eocd.writeUInt16LE(prepared.length, 10); // total entries
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localChunks, centralDirectory, eocd]);
}

function readCentralEntry(buffer, offset, limit, isZip64Unsupported, options = {}) {
  if (offset + 46 > limit) {
    throw new Error('Invalid ZIP archive: truncated central directory entry');
  }
  if (buffer.readUInt32LE(offset) !== CENTRAL_SIG) {
    throw new Error('Invalid ZIP archive: bad central directory signature');
  }
  const versionMadeBy = buffer.readUInt16LE(offset + 4);
  const flags = buffer.readUInt16LE(offset + 8);
  const method = buffer.readUInt16LE(offset + 10);
  const crc = buffer.readUInt32LE(offset + 16);
  const compressedSize = buffer.readUInt32LE(offset + 20);
  const uncompressedSize = buffer.readUInt32LE(offset + 24);
  const nameLength = buffer.readUInt16LE(offset + 28);
  const extraLength = buffer.readUInt16LE(offset + 30);
  const commentLength = buffer.readUInt16LE(offset + 32);
  const diskStart = buffer.readUInt16LE(offset + 34);
  const externalAttributes = buffer.readUInt32LE(offset + 38);
  const localOffset = buffer.readUInt32LE(offset + 42);

  if (flags & 0x0001) {
    throw new Error('Unsupported ZIP archive: encrypted entries are not allowed');
  }
  if ([compressedSize, uncompressedSize, localOffset].some(isZip64Unsupported)) {
    throw new Error('Unsupported ZIP archive: ZIP64 entries are not supported');
  }
  if (diskStart !== 0) {
    throw new Error('Unsupported ZIP archive: multi-disk archives are not supported');
  }
  if (method !== 0 && method !== 8) {
    throw new Error(`Unsupported ZIP compression method ${method}`);
  }
  const end = offset + 46 + nameLength + extraLength + commentLength;
  if (end > limit) {
    throw new Error('Invalid ZIP archive: truncated central directory entry');
  }
  const nameBytes = buffer.subarray(offset + 46, offset + 46 + nameLength);
  const name = nameBytes.toString('utf8');
  const { isDirectory, collisionKey } = validateEntryName(name);

  const hostSystem = versionMadeBy >>> 8;
  const unixMode = (externalAttributes >>> 16) & 0xffff;
  const fileType = unixMode & 0o170000;
  if (fileType === 0o120000) {
    throw new Error(`Unsafe ZIP entry: symbolic links are not allowed (${name})`);
  }
  if (hostSystem === 3) {
    if (isDirectory && fileType !== 0 && fileType !== 0o040000) {
      // Maven-built JARs commonly record directory entries with a regular-file
      // mode. Directory entries are ignored by extraction, so callers that only
      // inspect metadata may opt in to tolerating that inconsistency.
      if (!options.allowDirectoryModeMismatch) {
        throw new Error(`Unsafe ZIP entry: unexpected directory mode (${name})`);
      }
    }
    if (!isDirectory && fileType !== 0 && fileType !== 0o100000) {
      throw new Error(`Unsafe ZIP entry: non-regular file entries are not allowed (${name})`);
    }
  }

  return {
    entry: {
      name,
      nameBytes,
      isDirectory,
      collisionKey,
      flags,
      method,
      crc,
      compressedSize,
      uncompressedSize,
      localOffset,
    },
    nextOffset: end,
  };
}

/**
 * Parse and verify all entries of a ZIP archive.
 * @param {Buffer|Uint8Array} input
 * @returns {Array<{name: string, isDirectory: boolean, data: Buffer, method: number, compressedSize: number, uncompressedSize: number}>}
 */
function readZip(input, options = {}) {
  if (!input || typeof input.length !== 'number') {
    throw new TypeError('readZip expects a Buffer or Uint8Array');
  }
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length < 22) {
    throw new Error('Invalid ZIP archive: file is too small');
  }

  let eocdOffset = -1;
  const searchStart = Math.max(0, buffer.length - 22 - MAX_UINT16);
  for (let i = buffer.length - 22; i >= searchStart; i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIG) {
      const commentLength = buffer.readUInt16LE(i + 20);
      if (i + 22 + commentLength === buffer.length) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP archive: end of central directory not found');
  }

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const centralDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  const maxEntries =
    options.maxEntries === undefined ? DEFAULT_MAX_ENTRIES : Number(options.maxEntries);
  const maxEntryUncompressedBytes =
    options.maxEntryUncompressedBytes === undefined
      ? DEFAULT_MAX_ENTRY_UNCOMPRESSED_BYTES
      : Number(options.maxEntryUncompressedBytes);
  const maxTotalUncompressedBytes =
    options.maxTotalUncompressedBytes === undefined
      ? DEFAULT_MAX_TOTAL_UNCOMPRESSED_BYTES
      : Number(options.maxTotalUncompressedBytes);

  if (diskNumber !== 0 || centralDisk !== 0) {
    throw new Error('Unsupported ZIP archive: multi-disk archives are not supported');
  }
  if (entriesOnDisk !== totalEntries) {
    throw new Error('Unsupported ZIP archive: split central directory is not supported');
  }
  if (totalEntries > maxEntries) {
    throw new Error(
      `Invalid ZIP archive: too many entries (${totalEntries}; maximum ${maxEntries})`
    );
  }
  if (totalEntries === MAX_UINT16 || centralSize === MAX_UINT32 || centralOffset === MAX_UINT32) {
    throw new Error('Unsupported ZIP archive: ZIP64 archives are not supported');
  }
  if (centralOffset + centralSize > eocdOffset) {
    throw new Error('Invalid ZIP archive: central directory out of bounds');
  }

  const centralEntries = [];
  const seenNames = new Map();
  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i++) {
    const parsed = readCentralEntry(
      buffer,
      cursor,
      centralOffset + centralSize,
      (value) => value === MAX_UINT32,
      options
    );
    if (seenNames.has(parsed.entry.collisionKey)) {
      const existing = seenNames.get(parsed.entry.collisionKey);
      throw new Error(
        `Invalid ZIP archive: duplicate entry name (${parsed.entry.name}` +
          (existing === parsed.entry.name ? ')' : `; collides with ${existing})`)
      );
    }
    seenNames.set(parsed.entry.collisionKey, parsed.entry.name);
    centralEntries.push(parsed.entry);
    cursor = parsed.nextOffset;
  }
  if (cursor !== centralOffset + centralSize) {
    throw new Error('Invalid ZIP archive: central directory size mismatch');
  }

  const result = [];
  let totalUncompressedBytes = 0;
  for (const entry of centralEntries) {
    if (entry.localOffset + 30 > buffer.length) {
      throw new Error(`Invalid ZIP archive: local header out of bounds (${entry.name})`);
    }
    if (buffer.readUInt32LE(entry.localOffset) !== LOCAL_SIG) {
      throw new Error(`Invalid ZIP archive: bad local header signature (${entry.name})`);
    }
    const localFlags = buffer.readUInt16LE(entry.localOffset + 6);
    const localMethod = buffer.readUInt16LE(entry.localOffset + 8);
    const localNameLength = buffer.readUInt16LE(entry.localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(entry.localOffset + 28);
    if (localFlags & 0x0001) {
      throw new Error(`Unsupported ZIP archive: encrypted entry (${entry.name})`);
    }
    if (localMethod !== entry.method) {
      throw new Error(`Invalid ZIP archive: local/central compression mismatch (${entry.name})`);
    }
    const localNameStart = entry.localOffset + 30;
    const localNameEnd = localNameStart + localNameLength;
    if (localNameEnd + localExtraLength > buffer.length) {
      throw new Error(`Invalid ZIP archive: local header out of bounds (${entry.name})`);
    }
    const localNameBytes = buffer.subarray(localNameStart, localNameEnd);
    if (!localNameBytes.equals(entry.nameBytes)) {
      throw new Error(`Invalid ZIP archive: local/central name mismatch (${entry.name})`);
    }

    const dataStart = localNameEnd + localExtraLength;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > buffer.length) {
      throw new Error(`Invalid ZIP archive: entry data out of bounds (${entry.name})`);
    }
    const payload = buffer.subarray(dataStart, dataEnd);
    if (entry.uncompressedSize > maxEntryUncompressedBytes) {
      throw new Error(
        `Invalid ZIP archive: entry ${entry.name} exceeds the maximum uncompressed size ` +
          `(${entry.uncompressedSize} > ${maxEntryUncompressedBytes} bytes)`
      );
    }
    totalUncompressedBytes += entry.uncompressedSize;
    if (totalUncompressedBytes > maxTotalUncompressedBytes) {
      throw new Error(
        `Invalid ZIP archive: total uncompressed size exceeds the maximum ` +
          `(${totalUncompressedBytes} > ${maxTotalUncompressedBytes} bytes)`
      );
    }
    let data;
    if (entry.method === 0) {
      data = Buffer.from(payload);
    } else {
      try {
        data = zlib.inflateRawSync(payload, {
          maxOutputLength: entry.uncompressedSize === 0 ? 1 : entry.uncompressedSize,
        });
      } catch (err) {
        throw new Error(`Invalid ZIP archive: failed to inflate ${entry.name} (${err.message})`);
      }
    }
    if (data.length !== entry.uncompressedSize) {
      throw new Error(`Invalid ZIP archive: size mismatch for ${entry.name}`);
    }
    if (crc32(data) !== entry.crc) {
      throw new Error(`Invalid ZIP archive: CRC mismatch for ${entry.name}`);
    }
    result.push({
      name: entry.name,
      isDirectory: entry.isDirectory,
      data,
      method: entry.method,
      compressedSize: entry.compressedSize,
      uncompressedSize: entry.uncompressedSize,
    });
  }
  return result;
}

module.exports = { crc32, validateEntryName, createZip, readZip, LOCAL_SIG, CENTRAL_SIG, EOCD_SIG };
