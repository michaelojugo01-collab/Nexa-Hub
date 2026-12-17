/**
 * R2: reading a seller's CSV the way the real server will (the app never parses it).
 * Handles UTF-8 with or without a BOM, Windows-1252 (Excel's "CSV (Comma delimited)" on
 * Windows), comma, semicolon or tab separators, quoted fields with separators, quotes and line
 * breaks inside, CRLF or LF line ends, and fully empty rows (dropped).
 */

export type DecodeResult =
  | { ok: true; text: string; encoding: 'UTF-8' | 'Windows-1252' }
  | { ok: false; code: 'FILE_NOT_CSV' | 'ENCODING_UNSUPPORTED' };

/** Windows-1252 0x80–0x9F (the rest is Latin-1). Undefined bytes stay U+FFFD. */
const CP1252: Record<number, number> = {
  0x80: 0x20ac,
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178,
};

/** Strict UTF-8 (no TextDecoder: the mock also runs in the app's JS engine). */
function decodeUtf8(bytes: Uint8Array, start: number): string | null {
  let out = '';
  for (let i = start; i < bytes.length;) {
    const b = bytes[i]!;
    let cp: number;
    let extra: number;
    if (b < 0x80) {
      cp = b;
      extra = 0;
    } else if (b >= 0xc2 && b < 0xe0) {
      cp = b & 0x1f;
      extra = 1;
    } else if (b >= 0xe0 && b < 0xf0) {
      cp = b & 0x0f;
      extra = 2;
    } else if (b >= 0xf0 && b < 0xf5) {
      cp = b & 0x07;
      extra = 3;
    } else {
      return null;
    }
    for (let k = 1; k <= extra; k++) {
      const c = bytes[i + k];
      if (c === undefined || (c & 0xc0) !== 0x80) return null;
      cp = (cp << 6) | (c & 0x3f);
    }
    if ((extra === 2 && cp < 0x800) || (extra === 3 && (cp < 0x10000 || cp > 0x10ffff))) {
      return null;
    }
    if (cp >= 0xd800 && cp <= 0xdfff) return null;
    out += String.fromCodePoint(cp);
    i += extra + 1;
  }
  return out;
}

function decodeCp1252(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes)
    out += String.fromCharCode(b >= 0x80 && b <= 0x9f ? (CP1252[b] ?? 0xfffd) : b);
  return out;
}

export function decodeCsvBytes(bytes: Uint8Array): DecodeResult {
  // Spreadsheet files sent by mistake: .xlsx (a zip) and old .xls.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return { ok: false, code: 'FILE_NOT_CSV' };
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return { ok: false, code: 'FILE_NOT_CSV' };
  // UTF-16 ("Unicode text" from Excel) and UTF-32: ask for CSV UTF-8.
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    return { ok: false, code: 'ENCODING_UNSUPPORTED' };
  }
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  let zeros = 0;
  for (const b of sample) if (b === 0) zeros++;
  if (zeros > 0)
    return zeros > sample.length / 8
      ? { ok: false, code: 'ENCODING_UNSUPPORTED' }
      : { ok: false, code: 'FILE_NOT_CSV' };
  const utf8 = decodeUtf8(bytes, bom ? 3 : 0);
  if (utf8 !== null) return { ok: true, text: utf8, encoding: 'UTF-8' };
  // Not UTF-8: Excel's Windows-1252, unless it has bytes 1252 doesn't use (then give up).
  for (const b of bytes) {
    if (b >= 0x80 && b <= 0x9f && CP1252[b] === undefined) {
      return { ok: false, code: 'ENCODING_UNSUPPORTED' };
    }
  }
  return { ok: true, text: decodeCp1252(bytes), encoding: 'Windows-1252' };
}

export type Separator = 'comma' | 'semicolon' | 'tab';
const SEP_CHAR: Record<Separator, string> = { comma: ',', semicolon: ';', tab: '\t' };

/** The separator used most in the header line, outside quotes (ties → comma). */
export function detectSeparator(text: string): Separator {
  const counts: Record<Separator, number> = { comma: 0, semicolon: 0, tab: 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) break;
    else if (!quoted && ch === ',') counts.comma++;
    else if (!quoted && ch === ';') counts.semicolon++;
    else if (!quoted && ch === '\t') counts.tab++;
  }
  const best = (Object.keys(counts) as Separator[]).reduce(
    (a, b) => (counts[b] > counts[a] ? b : a),
    'comma',
  );
  return best;
}

export type CsvRecord = {
  cells: string[];
  /** Spreadsheet row number (header = 1). */ row: number;
};

/** RFC 4180-style parsing with the given separator. Fully empty rows are dropped (numbers kept). */
export function parseCsv(text: string, separator: Separator): CsvRecord[] {
  const sep = SEP_CHAR[separator];
  const rows: CsvRecord[] = [];
  let row: string[] = [];
  let recordNo = 0;
  let field = '';
  let quoted = false;
  let i = 0;
  const endRow = () => {
    row.push(field);
    field = '';
    recordNo += 1;
    if (row.some((c) => c.trim() !== ''))
      rows.push({ cells: row.map((c) => c.trim()), row: recordNo });
    row = [];
  };
  while (i < text.length) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        field += ch;
      }
      i++;
      continue;
    }
    if (ch === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (ch === sep) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else if (ch === '\n') {
      endRow();
    } else {
      field += ch;
    }
    i++;
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/** One CSV line for a report (quotes when needed). */
export function toCsvLine(cells: readonly (string | number | null)[]) {
  return cells
    .map((c) => {
      const s = c === null ? '' : String(c);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    })
    .join(',');
}

/** UTF-8 bytes of a string (fixtures and the app's mock pass bytes, like a real upload). */
export function utf8Bytes(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000)
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
  }
  return Uint8Array.from(out);
}
