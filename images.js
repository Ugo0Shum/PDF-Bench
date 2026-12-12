/* ==========================================================================
   PDF Bench: image import

   Turns image files into PDF pages without reducing their quality.

   - JPEG files are embedded exactly as they are (no re-encoding). Only
     metadata segments are removed, which also strips GPS and camera details.
   - PNG files without transparency are embedded by copying their compressed
     data straight into the PDF (bit-exact, nothing is re-compressed).
   - Everything else (WebP, GIF, BMP, AVIF, HEIC, TIFF, PNG with transparency
     and so on) is decoded to pixels and stored losslessly with Flate
     compression and PNG-style row prediction, with transparency kept as a
     separate soft mask.
   - Camera RAW files cannot be developed in a browser, so the largest JPEG
     preview stored inside the file is used instead.

   Pixel decoding is done by an "adapter" so this module can be tested
   outside a browser.
   ========================================================================== */

/* ---------------------------------- paper sizes --------------------------- */

const MM = 72 / 25.4;
const mm = (w, h) => [Math.round(w * MM * 100) / 100, Math.round(h * MM * 100) / 100];
const inch = (w, h) => [Math.round(w * 72 * 100) / 100, Math.round(h * 72 * 100) / 100];

function mmSize(id, w, h, name) {
  const [wPt, hPt] = mm(w, h);
  return { id, label: `${name || id} (${w} × ${h} mm)`, wPt, hPt };
}
function inSize(id, w, h, name) {
  const [wPt, hPt] = inch(w, h);
  return { id, label: `${name || id} (${w} × ${h} in)`, wPt, hPt };
}

export const PAPER_SERIES = [
  {
    id: 'iso-a', label: 'ISO A series',
    sizes: [
      mmSize('A0', 841, 1189), mmSize('A1', 594, 841), mmSize('A2', 420, 594), mmSize('A3', 297, 420),
      mmSize('A4', 210, 297), mmSize('A5', 148, 210), mmSize('A6', 105, 148), mmSize('A7', 74, 105),
      mmSize('A8', 52, 74), mmSize('A9', 37, 52), mmSize('A10', 26, 37),
    ],
  },
  {
    id: 'iso-b', label: 'ISO B series',
    sizes: [
      mmSize('B0', 1000, 1414), mmSize('B1', 707, 1000), mmSize('B2', 500, 707), mmSize('B3', 353, 500),
      mmSize('B4', 250, 353), mmSize('B5', 176, 250), mmSize('B6', 125, 176), mmSize('B7', 88, 125),
      mmSize('B8', 62, 88), mmSize('B9', 44, 62), mmSize('B10', 31, 44),
    ],
  },
  {
    id: 'iso-c', label: 'ISO C series (envelopes)',
    sizes: [
      mmSize('C0', 917, 1297), mmSize('C1', 648, 917), mmSize('C2', 458, 648), mmSize('C3', 324, 458),
      mmSize('C4', 229, 324), mmSize('C5', 162, 229), mmSize('C6', 114, 162), mmSize('C7', 81, 114),
      mmSize('C8', 57, 81), mmSize('C9', 40, 57), mmSize('C10', 28, 40),
      mmSize('C6/C5', 114, 229, 'C6/C5'), mmSize('DL', 110, 220, 'DL'),
    ],
  },
  {
    id: 'north-america', label: 'North American',
    sizes: [
      inSize('Letter', 8.5, 11), inSize('Legal', 8.5, 14), inSize('Tabloid', 11, 17),
      inSize('Junior Legal', 5, 8), inSize('Statement', 5.5, 8.5), inSize('Executive', 7.25, 10.5),
      inSize('Government Letter', 8, 10.5), inSize('ANSI C', 17, 22), inSize('ANSI D', 22, 34),
      inSize('ANSI E', 34, 44),
    ],
  },
  {
    id: 'jis-b', label: 'JIS B series',
    sizes: [
      mmSize('JIS B0', 1030, 1456), mmSize('JIS B1', 728, 1030), mmSize('JIS B2', 515, 728),
      mmSize('JIS B3', 364, 515), mmSize('JIS B4', 257, 364), mmSize('JIS B5', 182, 257),
      mmSize('JIS B6', 128, 182), mmSize('JIS B7', 91, 128), mmSize('JIS B8', 64, 91),
      mmSize('JIS B9', 45, 64), mmSize('JIS B10', 32, 45),
    ],
  },
];

export function findPaper(seriesId, sizeId) {
  const series = PAPER_SERIES.find((s) => s.id === seriesId) || PAPER_SERIES[0];
  return series.sizes.find((s) => s.id === sizeId) || series.sizes.find((s) => s.id === 'A4') || series.sizes[0];
}

/* ---------------------------------- file types ---------------------------- */

export const RAW_EXTENSIONS = [
  'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'dng', 'orf', 'rw2', 'raw', 'rwl', 'pef',
  'raf', 'srw', '3fr', 'erf', 'kdc', 'mrw', 'mef', 'mos', 'iiq', 'x3f', 'dcr', 'fff', 'cap',
];
const OTHER_IMAGE_EXTENSIONS = [
  'jpg', 'jpeg', 'jpe', 'jfif', 'png', 'gif', 'webp', 'bmp', 'dib', 'tif', 'tiff', 'heic', 'heif',
  'hif', 'avif', 'jxl', 'ico',
];
export const IMAGE_ACCEPT = ['image/*', ...RAW_EXTENSIONS.map((e) => '.' + e), ...OTHER_IMAGE_EXTENSIONS.map((e) => '.' + e)].join(',');

const extensionOf = (name) => {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
};

/** Quick classification from the file name and MIME type. */
export function classifyFile(file) {
  const ext = extensionOf(file.name);
  if (file.type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if ((file.type && file.type.startsWith('image/')) || OTHER_IMAGE_EXTENSIONS.includes(ext) || RAW_EXTENSIONS.includes(ext)) return 'image';
  return null;
}

/** Content based detection, so a wrongly named file is still handled. */
export function detectFormat(b, name) {
  const ext = extensionOf(name);
  if (RAW_EXTENSIONS.includes(ext)) return 'raw';
  const at = (i, s) => { for (let k = 0; k < s.length; k++) if (b[i + k] !== s.charCodeAt(k)) return false; return true; };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && at(1, 'PNG')) return 'png';
  if (at(0, 'GIF8')) return 'raster';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'raster';
  if (at(0, 'BM')) return 'raster';
  if (at(4, 'ftyp')) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'hevm', 'hevs'].includes(brand)) return 'heic';
    if (brand === 'crx ') return 'raw';
    return 'raster'; // AVIF and friends are left to the browser
  }
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a)) return 'tiff';
  return 'raster';
}

/* ---------------------------------- EXIF ---------------------------------- */

/** Reads orientation and resolution from a TIFF structure (EXIF or a RAW file). */
export function readExif(b, start, end) {
  const out = { orientation: 1, dpiX: null, dpiY: null };
  try {
    if (end - start < 8) return out;
    const le = b[start] === 0x49 && b[start + 1] === 0x49;
    const be = b[start] === 0x4d && b[start + 1] === 0x4d;
    if (!le && !be) return out;
    const u16 = (o) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
    const u32 = (o) => (le
      ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
      : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
    const ifd = start + u32(start + 4);
    if (ifd + 2 > end) return out;
    const count = u16(ifd);
    let xRes = null, yRes = null, unit = 2;
    for (let n = 0; n < count; n++) {
      const entry = ifd + 2 + n * 12;
      if (entry + 12 > end) break;
      const tag = u16(entry);
      if (tag === 0x0112) {
        const v = u16(entry + 8);
        if (v >= 1 && v <= 8) out.orientation = v;
      } else if (tag === 0x011a || tag === 0x011b) {
        const o = start + u32(entry + 8);
        if (o + 8 <= end) {
          const den = u32(o + 4);
          const val = den ? u32(o) / den : null;
          if (tag === 0x011a) xRes = val; else yRes = val;
        }
      } else if (tag === 0x0128) {
        unit = u16(entry + 8);
      }
    }
    if (unit === 2 || unit === 3) {
      const k = unit === 3 ? 2.54 : 1;
      if (xRes) out.dpiX = xRes * k;
      if (yRes) out.dpiY = yRes * k;
    }
  } catch (e) { /* malformed EXIF is simply ignored */ }
  return out;
}

/* ---------------------------------- JPEG ---------------------------------- */

/**
 * Walks the segments of a JPEG that starts at `start`. Returns the index just
 * after the end-of-image marker, or -1 if the data is malformed.
 * The callback receives (marker, segmentStart, segmentEnd, payloadStart).
 * Entropy-coded data is reported with the pseudo marker 0x100.
 */
export function walkJpeg(bytes, start, onSegment) {
  const n = bytes.length;
  if (bytes[start] !== 0xff || bytes[start + 1] !== 0xd8) return -1;
  let i = start + 2;
  while (i < n) {
    if (bytes[i] !== 0xff) return -1;
    let j = i + 1;
    while (j < n && bytes[j] === 0xff) j++;
    if (j >= n) return -1;
    const marker = bytes[j];
    const segStart = j - 1;
    if (marker === 0xd9) { if (onSegment) onSegment(marker, segStart, j + 1, j + 1); return j + 1; }
    if (marker === 0x00) return -1;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      if (onSegment) onSegment(marker, segStart, j + 1, j + 1);
      i = j + 1;
      continue;
    }
    if (j + 2 >= n) return -1;
    const len = (bytes[j + 1] << 8) | bytes[j + 2];
    if (len < 2) return -1;
    const segEnd = j + 1 + len;
    if (segEnd > n) return -1;
    if (onSegment) onSegment(marker, segStart, segEnd, j + 3);
    i = segEnd;
    if (marker === 0xda) {
      let k = i;
      while (k < n - 1) {
        if (bytes[k] === 0xff) {
          const nb = bytes[k + 1];
          if (nb === 0x00 || (nb >= 0xd0 && nb <= 0xd7)) { k += 2; continue; }
          if (nb === 0xff) { k++; continue; }
          break;
        }
        k++;
      }
      if (k >= n - 1) return -1;
      if (onSegment) onSegment(0x100, i, k, i);
      i = k;
    }
  }
  return -1;
}

const isSof = (m) => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
const startsWith = (b, p, s) => { for (let k = 0; k < s.length; k++) if (b[p + k] !== s.charCodeAt(k)) return false; return true; };

/**
 * Parses a JPEG and returns a copy with metadata segments removed (pixel data
 * is untouched), plus what is needed to place it correctly.
 */
export function parseJpeg(bytes) {
  const info = {
    width: 0, height: 0, components: 0, precision: 0, sofMarker: 0,
    orientation: 1, dpiX: null, dpiY: null, icc: null, adobe: false,
  };
  const keep = [[0, 2]];
  const iccParts = [];
  let exif = null;
  let jfif = null;
  const end = walkJpeg(bytes, 0, (marker, s, e, p) => {
    if (marker === 0x100) { keep.push([s, e]); return; }
    if (isSof(marker)) {
      info.sofMarker = marker;
      info.precision = bytes[p];
      info.height = (bytes[p + 1] << 8) | bytes[p + 2];
      info.width = (bytes[p + 3] << 8) | bytes[p + 4];
      info.components = bytes[p + 5];
    }
    let drop = false;
    if (marker === 0xe0) {
      if (startsWith(bytes, p, 'JFIF\0')) {
        jfif = { units: bytes[p + 7], x: (bytes[p + 8] << 8) | bytes[p + 9], y: (bytes[p + 10] << 8) | bytes[p + 11] };
      } else {
        drop = true;
      }
    } else if (marker === 0xe1) {
      if (startsWith(bytes, p, 'Exif\0\0') && !exif) exif = readExif(bytes, p + 6, e);
      drop = true;
    } else if (marker === 0xe2) {
      if (startsWith(bytes, p, 'ICC_PROFILE\0')) iccParts.push({ seq: bytes[p + 12], data: bytes.subarray(p + 14, e) });
      else drop = true;
    } else if (marker === 0xee) {
      if (startsWith(bytes, p, 'Adobe')) info.adobe = true;
    } else if ((marker >= 0xe3 && marker <= 0xed) || marker === 0xef || marker === 0xfe) {
      drop = true;
    }
    if (!drop) keep.push([s, e]);
  });
  if (end < 0) return null;

  if (exif) {
    info.orientation = exif.orientation;
    info.dpiX = exif.dpiX;
    info.dpiY = exif.dpiY;
  }
  if (!info.dpiX && jfif && jfif.x > 0 && jfif.y > 0 && (jfif.units === 1 || jfif.units === 2)) {
    const k = jfif.units === 2 ? 2.54 : 1;
    info.dpiX = jfif.x * k;
    info.dpiY = jfif.y * k;
  }
  if (iccParts.length) {
    iccParts.sort((a, b) => a.seq - b.seq);
    const total = iccParts.reduce((t, x) => t + x.data.length, 0);
    const icc = new Uint8Array(total);
    let o = 0;
    iccParts.forEach((x) => { icc.set(x.data, o); o += x.data.length; });
    info.icc = icc;
  }

  const size = keep.reduce((t, [s, e]) => t + (e - s), 0);
  const out = new Uint8Array(size);
  let o = 0;
  keep.forEach(([s, e]) => { out.set(bytes.subarray(s, e), o); o += e - s; });
  info.bytes = out;
  info.passthrough = [0xc0, 0xc1, 0xc2].includes(info.sofMarker) && info.precision === 8 &&
    info.width > 0 && info.height > 0 && [1, 3, 4].includes(info.components);
  return info;
}

/* ---------------------------------- PNG ----------------------------------- */

export function parsePng(b) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (b.length < 33 || sig.some((v, i) => b[i] !== v)) return null;
  const u32 = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const png = {
    width: 0, height: 0, bitDepth: 0, colourType: 0, interlace: 0, hasTrns: false,
    palette: null, iccCompressed: null, dpiX: null, dpiY: null, orientation: 1, idat: null,
  };
  const idatRanges = [];
  let i = 8;
  while (i + 8 <= b.length) {
    const len = u32(i);
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    const d = i + 8;
    if (d + len > b.length) break;
    if (type === 'IHDR') {
      png.width = u32(d); png.height = u32(d + 4);
      png.bitDepth = b[d + 8]; png.colourType = b[d + 9]; png.interlace = b[d + 12];
    } else if (type === 'PLTE') {
      png.palette = b.subarray(d, d + len);
    } else if (type === 'tRNS') {
      png.hasTrns = true;
    } else if (type === 'iCCP') {
      let k = d;
      while (k < d + len && b[k] !== 0) k++;
      png.iccCompressed = b.subarray(k + 2, d + len);
    } else if (type === 'pHYs') {
      if (b[d + 8] === 1) {
        png.dpiX = (u32(d) * 25.4) / 1000;
        png.dpiY = (u32(d + 4) * 25.4) / 1000;
      }
    } else if (type === 'eXIf') {
      png.orientation = readExif(b, d, d + len).orientation;
    } else if (type === 'IDAT') {
      idatRanges.push([d, d + len]);
    } else if (type === 'IEND') {
      break;
    }
    i = d + len + 4;
  }
  if (!png.width || !png.height || !idatRanges.length) return null;
  const total = idatRanges.reduce((t, [s, e]) => t + (e - s), 0);
  png.idat = new Uint8Array(total);
  let o = 0;
  idatRanges.forEach(([s, e]) => { png.idat.set(b.subarray(s, e), o); o += e - s; });
  png.passthrough = png.interlace === 0 && !png.hasTrns && [0, 2, 3].includes(png.colourType) &&
    (png.colourType !== 3 || !!png.palette);
  return png;
}

/* ---------------------------------- other containers ---------------------- */

/** Finds an ICC profile in a HEIC/HEIF file (the 'colr' box with type 'prof'). */
export function findHeicIcc(b) {
  const u32 = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const type = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  const walk = (start, end, depth) => {
    let i = start;
    while (i + 8 <= end) {
      let size = u32(i);
      const t = type(i + 4);
      let header = 8;
      if (size === 1) { size = u32(i + 12); header = 16; } else if (size === 0) { size = end - i; }
      if (size < header || i + size > end) return null;
      const bodyStart = i + header;
      const bodyEnd = i + size;
      if (t === 'colr') {
        const ct = type(bodyStart);
        if (ct === 'prof' || ct === 'rICC') return b.subarray(bodyStart + 4, bodyEnd);
      } else if (depth < 4 && (t === 'meta' || t === 'iprp' || t === 'ipco')) {
        const found = walk(t === 'meta' ? bodyStart + 4 : bodyStart, bodyEnd, depth + 1);
        if (found) return found;
      }
      i += size;
    }
    return null;
  };
  try { return walk(0, b.length, 0); } catch (e) { return null; }
}

/** Finds the largest JPEG stored inside a camera RAW file. */
export function extractRawPreview(bytes) {
  let best = null;
  const n = bytes.length;
  for (let i = 0; i < n - 3; i++) {
    if (bytes[i] !== 0xff || bytes[i + 1] !== 0xd8 || bytes[i + 2] !== 0xff) continue;
    let sof = null;
    const end = walkJpeg(bytes, i, (marker, s, e, p) => {
      if (isSof(marker) && !sof) {
        sof = { marker, precision: bytes[p], height: (bytes[p + 1] << 8) | bytes[p + 2], width: (bytes[p + 3] << 8) | bytes[p + 4] };
      }
    });
    if (end < 0 || !sof || ![0xc0, 0xc1, 0xc2].includes(sof.marker) || sof.precision !== 8) continue;
    const pixels = sof.width * sof.height;
    if (pixels < 10000) { i = end - 1; continue; }
    if (!best || pixels > best.pixels) best = { start: i, end, width: sof.width, height: sof.height, pixels };
    i = end - 1;
  }
  if (!best) return null;
  const header = readExif(bytes, 0, Math.min(n, 1 << 20));
  return { bytes: bytes.subarray(best.start, best.end), width: best.width, height: best.height, containerOrientation: header.orientation };
}

/** Pixels per metre in a BMP header, as DPI. */
function bmpDpi(b) {
  if (b[0] !== 0x42 || b[1] !== 0x4d || b.length < 46) return {};
  const i32 = (o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24));
  const headerSize = i32(14);
  if (headerSize < 40) return {};
  const x = i32(38), y = i32(42);
  return x > 0 && y > 0 ? { dpiX: (x * 25.4) / 1000, dpiY: (y * 25.4) / 1000 } : {};
}

/* ---------------------------------- ICC ----------------------------------- */

function iccInfo(p) {
  if (!p || p.length < 132) return null;
  const sig = String.fromCharCode(p[36], p[37], p[38], p[39]);
  if (sig !== 'acsp') return null;
  const space = String.fromCharCode(p[16], p[17], p[18], p[19]);
  const n = space === 'RGB ' ? 3 : space === 'GRAY' ? 1 : space === 'CMYK' ? 4 : 0;
  return n ? { n } : null;
}

/* ---------------------------------- compression helpers ------------------- */

const yieldToUi = () => new Promise((r) => setTimeout(r, 0));

async function deflate(PDFLib, ctx, bytes) {
  if (typeof CompressionStream !== 'undefined' && typeof Response !== 'undefined') {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch (e) { /* fall through to the library implementation */ }
  }
  return ctx.flateStream(bytes, {}).contents;
}

/** PNG style adaptive row filtering. Returns rows each prefixed with a filter byte. */
export async function pngPredict(plane, width, height, bpp) {
  const rowBytes = width * bpp;
  const out = new Uint8Array(height * (rowBytes + 1));
  const zero = new Uint8Array(rowBytes);
  const cand = [0, 1, 2, 3, 4].map(() => new Uint8Array(rowBytes));
  for (let y = 0; y < height; y++) {
    const row = plane.subarray(y * rowBytes, (y + 1) * rowBytes);
    const prev = y > 0 ? plane.subarray((y - 1) * rowBytes, y * rowBytes) : zero;
    const sums = [0, 0, 0, 0, 0];
    const c0 = cand[0], c1 = cand[1], c2 = cand[2], c3 = cand[3], c4 = cand[4];
    for (let i = 0; i < rowBytes; i++) {
      const x = row[i];
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      c0[i] = x;
      c1[i] = (x - a) & 255;
      c2[i] = (x - b) & 255;
      c3[i] = (x - ((a + b) >> 1)) & 255;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      c4[i] = (x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      sums[0] += x < 128 ? x : 256 - x;
      const v1 = c1[i]; sums[1] += v1 < 128 ? v1 : 256 - v1;
      const v2 = c2[i]; sums[2] += v2 < 128 ? v2 : 256 - v2;
      const v3 = c3[i]; sums[3] += v3 < 128 ? v3 : 256 - v3;
      const v4 = c4[i]; sums[4] += v4 < 128 ? v4 : 256 - v4;
    }
    let best = 0;
    for (let f = 1; f < 5; f++) if (sums[f] < sums[best]) best = f;
    const o = y * (rowBytes + 1);
    out[o] = best;
    out.set(cand[best], o + 1);
    if ((y & 127) === 127) await yieldToUi();
  }
  return out;
}

/* ---------------------------------- PDF building -------------------------- */

const MAX_PIXELS = 200e6;

function colourSpaceFor(ctx, PDFLib, comps, icc, cache) {
  const N = PDFLib.PDFName;
  if (icc) {
    const info = iccInfo(icc);
    if (info && info.n === comps) {
      let key = `${icc.length}:${icc[0]}:${icc[icc.length >> 1]}:${icc[icc.length - 1]}:${comps}`;
      let ref = cache.get(key);
      if (!ref) {
        const stream = ctx.flateStream(icc, { N: comps, Alternate: comps === 1 ? 'DeviceGray' : comps === 4 ? 'DeviceCMYK' : 'DeviceRGB' });
        ref = ctx.register(stream);
        cache.set(key, ref);
      }
      return ctx.obj([N.of('ICCBased'), ref]);
    }
  }
  return N.of(comps === 1 ? 'DeviceGray' : comps === 4 ? 'DeviceCMYK' : 'DeviceRGB');
}

function addJpeg(doc, PDFLib, jpeg, icc, cache) {
  const ctx = doc.context;
  const N = PDFLib.PDFName;
  const dict = ctx.obj({
    Type: 'XObject', Subtype: 'Image', Width: jpeg.width, Height: jpeg.height,
    BitsPerComponent: 8, Filter: 'DCTDecode',
  });
  dict.set(N.of('ColorSpace'), colourSpaceFor(ctx, PDFLib, jpeg.components, icc, cache));
  if (jpeg.components === 4 && jpeg.adobe) dict.set(N.of('Decode'), ctx.obj([1, 0, 1, 0, 1, 0, 1, 0]));
  const ref = ctx.register(PDFLib.PDFRawStream.of(dict, jpeg.bytes));
  return { ref, width: jpeg.width, height: jpeg.height };
}

function inflateWithLibrary(PDFLib, ctx, compressed) {
  const tmp = PDFLib.PDFRawStream.of(ctx.obj({ Filter: 'FlateDecode' }), compressed);
  return PDFLib.decodePDFRawStream(tmp).decode();
}

function addPassthroughPng(doc, PDFLib, png, cache) {
  const ctx = doc.context;
  const N = PDFLib.PDFName;
  const comps = png.colourType === 2 ? 3 : 1;
  let icc = null;
  if (png.iccCompressed) {
    try { icc = inflateWithLibrary(PDFLib, ctx, png.iccCompressed); } catch (e) { icc = null; }
  }
  const dict = ctx.obj({
    Type: 'XObject', Subtype: 'Image', Width: png.width, Height: png.height,
    BitsPerComponent: png.bitDepth, Filter: 'FlateDecode',
    DecodeParms: { Predictor: 15, Colors: comps, BitsPerComponent: png.bitDepth, Columns: png.width },
  });
  if (png.colourType === 3) {
    const palette = png.palette.subarray(0, Math.floor(png.palette.length / 3) * 3);
    let hex = '';
    for (let i = 0; i < palette.length; i++) hex += palette[i].toString(16).padStart(2, '0');
    const base = colourSpaceFor(ctx, PDFLib, 3, icc, cache);
    dict.set(N.of('ColorSpace'), ctx.obj([N.of('Indexed'), base, palette.length / 3 - 1, PDFLib.PDFHexString.of(hex)]));
  } else {
    dict.set(N.of('ColorSpace'), colourSpaceFor(ctx, PDFLib, comps, icc, cache));
  }
  const ref = ctx.register(PDFLib.PDFRawStream.of(dict, png.idat));
  return { ref, width: png.width, height: png.height };
}

/** Stores decoded RGBA pixels losslessly (with a soft mask when needed). */
async function addRaster(doc, PDFLib, raster, cache) {
  const ctx = doc.context;
  const N = PDFLib.PDFName;
  const { width, height, rgba } = raster;
  const count = width * height;
  let opaque = true, grey = true;
  for (let p = 0, i = 0; p < count; p++, i += 4) {
    if (rgba[i + 3] !== 255) opaque = false;
    if (rgba[i] !== rgba[i + 1] || rgba[i] !== rgba[i + 2]) grey = false;
    if (!opaque && !grey) break;
  }
  const hasProfile = !!(raster.icc && iccInfo(raster.icc));
  if (hasProfile && iccInfo(raster.icc).n !== 3) raster = { ...raster, icc: null };
  const useGrey = grey && !hasProfile;
  const comps = useGrey ? 1 : 3;

  const plane = new Uint8Array(count * comps);
  if (useGrey) {
    for (let p = 0, i = 0; p < count; p++, i += 4) plane[p] = rgba[i];
  } else {
    for (let p = 0, i = 0, o = 0; p < count; p++, i += 4, o += 3) {
      plane[o] = rgba[i]; plane[o + 1] = rgba[i + 1]; plane[o + 2] = rgba[i + 2];
    }
  }
  let smaskRef = null;
  if (!opaque) {
    const alpha = new Uint8Array(count);
    for (let p = 0, i = 3; p < count; p++, i += 4) alpha[p] = rgba[i];
    const filtered = await pngPredict(alpha, width, height, 1);
    const deflated = await deflate(PDFLib, ctx, filtered);
    const mdict = ctx.obj({
      Type: 'XObject', Subtype: 'Image', Width: width, Height: height, ColorSpace: 'DeviceGray',
      BitsPerComponent: 8, Filter: 'FlateDecode',
      DecodeParms: { Predictor: 15, Colors: 1, BitsPerComponent: 8, Columns: width },
    });
    smaskRef = ctx.register(PDFLib.PDFRawStream.of(mdict, deflated));
  }
  const filtered = await pngPredict(plane, width, height, comps);
  const deflated = await deflate(PDFLib, ctx, filtered);
  const dict = ctx.obj({
    Type: 'XObject', Subtype: 'Image', Width: width, Height: height,
    BitsPerComponent: 8, Filter: 'FlateDecode',
    DecodeParms: { Predictor: 15, Colors: comps, BitsPerComponent: 8, Columns: width },
  });
  dict.set(N.of('ColorSpace'), colourSpaceFor(ctx, PDFLib, comps, hasProfile ? raster.icc : null, cache));
  if (smaskRef) dict.set(N.of('SMask'), smaskRef);
  const ref = ctx.register(PDFLib.PDFRawStream.of(dict, deflated));
  return { ref, width, height, opaque, grey: useGrey };
}

/* ---------------------------------- layout -------------------------------- */

const validDpi = (v) => Number.isFinite(v) && v >= 10 && v <= 5000;
const PDF_MAX = 14400;

/** Matrix that places the raw image (unit square) for an EXIF orientation. */
export function orientationMatrix(o, dw, dh, x, y) {
  const m = {
    1: [dw, 0, 0, dh, 0, 0],
    2: [-dw, 0, 0, dh, dw, 0],
    3: [-dw, 0, 0, -dh, dw, dh],
    4: [dw, 0, 0, -dh, 0, dh],
    5: [0, -dh, -dw, 0, dw, dh],
    6: [0, -dh, dw, 0, 0, dh],
    7: [0, dh, dw, 0, 0, 0],
    8: [0, dh, -dw, 0, dw, 0],
  }[o] || [dw, 0, 0, dh, 0, 0];
  return [m[0], m[1], m[2], m[3], m[4] + x, m[5] + y];
}

/**
 * Works out the page size and where the picture sits on it.
 * Everything is in PDF points.
 */
export function computeLayout(settings, rawW, rawH, orientation, dpiX, dpiY) {
  const swap = orientation >= 5;
  let dx = validDpi(dpiX) ? dpiX : null;
  let dy = validDpi(dpiY) ? dpiY : null;
  if (!dx && !dy) { dx = dy = settings.fallbackDpi || 96; } else if (!dx) { dx = dy; } else if (!dy) { dy = dx; }
  const natW = ((swap ? rawH / dy : rawW / dx)) * 72;
  const natH = ((swap ? rawW / dx : rawH / dy)) * 72;

  if (settings.mode !== 'fit') {
    let pw = natW, ph = natH;
    const over = Math.max(pw / PDF_MAX, ph / PDF_MAX, 1);
    pw /= over; ph /= over;
    pw = Math.max(pw, 3); ph = Math.max(ph, 3);
    return { pageW: pw, pageH: ph, drawW: pw, drawH: ph, x: 0, y: 0 };
  }

  let pageW = settings.paper.wPt, pageH = settings.paper.hPt; // portrait by default
  const landscape = settings.orientation === 'landscape' ||
    (settings.orientation !== 'portrait' && natW > natH);
  if (landscape) { const t = pageW; pageW = pageH; pageH = t; }
  const margin = Math.max(0, (settings.marginMm || 0) * MM);
  const availW = Math.max(1, pageW - 2 * margin);
  const availH = Math.max(1, pageH - 2 * margin);
  const s = Math.min(availW / natW, availH / natH);
  const drawW = natW * s, drawH = natH * s;
  return { pageW, pageH, drawW, drawH, x: (pageW - drawW) / 2, y: (pageH - drawH) / 2 };
}

function placeOnNewPage(doc, PDFLib, image, orientation, layout) {
  const page = doc.addPage([layout.pageW, layout.pageH]);
  const [a, b, c, d, e, f] = orientationMatrix(orientation, layout.drawW, layout.drawH, layout.x, layout.y);
  const name = page.node.newXObject('Image', image.ref);
  page.pushOperators(
    PDFLib.pushGraphicsState(),
    PDFLib.concatTransformationMatrix(a, b, c, d, e, f),
    PDFLib.drawObject(name),
    PDFLib.popGraphicsState()
  );
}

/* ---------------------------------- main routine -------------------------- */

/**
 * Builds a PDF document from image files.
 * `files` need a `name`, optional `type` and an async `arrayBuffer()`.
 * Returns { doc, pages, notes, failures }.
 */
export async function imagesToPdf(PDFLib, files, settings, adapter, onProgress) {
  const doc = await PDFLib.PDFDocument.create();
  const cache = new Map();
  const notes = [];
  const failures = [];
  let pages = 0;

  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    if (onProgress) onProgress({ done: index, total: files.length, name: file.name });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const kind = detectFormat(bytes, file.name);
      const placed = [];

      const placeJpeg = (jpegBytes, extra) => {
        const jpeg = parseJpeg(jpegBytes);
        if (!jpeg || !jpeg.passthrough) return false;
        const image = addJpeg(doc, PDFLib, jpeg, jpeg.icc, cache);
        let orientation = jpeg.orientation;
        if (orientation === 1 && extra && extra.orientation) orientation = extra.orientation;
        placed.push({ image, orientation, dpiX: jpeg.dpiX, dpiY: jpeg.dpiY });
        return true;
      };

      if (kind === 'jpeg') {
        if (!placeJpeg(bytes)) {
          const raster = await adapter.decodeRaster(bytes, 'image/jpeg');
          placed.push({ image: await addRaster(doc, PDFLib, raster, cache), orientation: 1 });
        }
      } else if (kind === 'png') {
        const png = parsePng(bytes);
        if (png && png.passthrough) {
          placed.push({ image: addPassthroughPng(doc, PDFLib, png, cache), orientation: png.orientation, dpiX: png.dpiX, dpiY: png.dpiY });
        } else {
          const raster = await adapter.decodeRaster(bytes, 'image/png');
          placed.push({ image: await addRaster(doc, PDFLib, raster, cache), orientation: 1, dpiX: png && png.dpiX, dpiY: png && png.dpiY });
        }
      } else if (kind === 'raw') {
        const preview = extractRawPreview(bytes);
        if (!preview) throw new Error('No preview image was found inside this RAW file');
        if (!placeJpeg(preview.bytes, { orientation: preview.containerOrientation })) throw new Error('The preview inside this RAW file could not be used');
        const mp = (preview.width * preview.height) / 1e6;
        notes.push(`${file.name}: used the embedded ${preview.width} × ${preview.height} preview` +
          (mp < 1 ? ' (small, the camera stored only a low resolution preview)' : ''));
      } else if (kind === 'heic') {
        const raster = await adapter.decodeHeic(bytes);
        raster.icc = findHeicIcc(bytes);
        placed.push({ image: await addRaster(doc, PDFLib, raster, cache), orientation: 1 });
      } else if (kind === 'tiff') {
        const rasters = await adapter.decodeTiff(bytes);
        if (!rasters.length) throw new Error('No readable pages in this TIFF');
        for (const r of rasters) {
          placed.push({ image: await addRaster(doc, PDFLib, r, cache), orientation: 1, dpiX: r.dpiX, dpiY: r.dpiY });
        }
      } else {
        const raster = await adapter.decodeRaster(bytes, file.type || '');
        const extra = bmpDpi(bytes);
        placed.push({ image: await addRaster(doc, PDFLib, raster, cache), orientation: 1, dpiX: extra.dpiX, dpiY: extra.dpiY });
      }

      for (const p of placed) {
        const layout = computeLayout(settings, p.image.width, p.image.height, p.orientation, p.dpiX, p.dpiY);
        placeOnNewPage(doc, PDFLib, p.image, p.orientation, layout);
        pages++;
      }
    } catch (err) {
      failures.push({ name: file.name, reason: (err && err.message) || 'Unknown error' });
    }
    await yieldToUi();
  }
  doc.setCreator('PDF Bench');
  doc.setProducer('PDF Bench');
  if (onProgress) onProgress({ done: files.length, total: files.length, name: '' });
  return { doc, pages, notes, failures };
}

/* ---------------------------------- decoders ------------------------------ */

/** Decodes the primary image of a HEIC/HEIF file with a loaded libheif module. */
export async function heicToRgba(lib, bytes) {
  const decoder = new lib.HeifDecoder();
  const images = decoder.decode(bytes);
  if (!images || !images.length) throw new Error('No image found in this HEIC file');
  const img = images.find((i) => i.is_primary && i.is_primary()) || images[0];
  const width = img.get_width(), height = img.get_height();
  const out = { data: new Uint8ClampedArray(width * height * 4), width, height };
  await new Promise((resolve, reject) => {
    img.display(out, (result) => (result ? resolve(result) : reject(new Error('This HEIC file could not be decoded'))));
  });
  images.forEach((i) => { try { i.free(); } catch (e) { /* already freed */ } });
  return { width, height, rgba: out.data };
}

/** Converts the pages of a TIFF with a loaded UTIF module. */
export function tiffToRasters(UTIF, bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const ifds = UTIF.decode(buf);
  const pages = [];
  for (const ifd of ifds) {
    if (ifd.t254 && (ifd.t254[0] & 1)) continue; // reduced resolution thumbnail
    UTIF.decodeImage(buf, ifd);
    if (!ifd.width || !ifd.height) continue;
    const rgba = new Uint8ClampedArray(UTIF.toRGBA8(ifd));
    let dpiX = null, dpiY = null;
    const unit = ifd.t296 ? ifd.t296[0] : 2;
    if (ifd.t282 && ifd.t283 && (unit === 2 || unit === 3)) {
      const k = unit === 3 ? 2.54 : 1;
      dpiX = ifd.t282[0] * k; dpiY = ifd.t283[0] * k;
    }
    pages.push({ width: ifd.width, height: ifd.height, rgba, dpiX, dpiY });
  }
  return pages;
}

/**
 * UTIF expects a global `pako` for Flate-compressed TIFFs. The PDF library
 * already contains an inflate routine, so this small shim reuses it instead
 * of shipping a second copy of the same code.
 */
export function installPakoShim(PDFLib, target) {
  if (target.pako) return;
  target.pako = {
    inflate(src) {
      const ctx = PDFLib.PDFContext.create();
      const stream = PDFLib.PDFRawStream.of(ctx.obj({ Filter: 'FlateDecode' }), src);
      return PDFLib.decodePDFRawStream(stream).decode();
    },
  };
}

/** Adapter for real browsers. Heavy decoders are loaded only when needed. */
export function createBrowserImageAdapter() {
  const loaded = new Map();
  const loadScript = (src) => {
    if (!loaded.has(src)) {
      loaded.set(src, new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = () => reject(new Error(`Could not load ${src}`));
        document.head.appendChild(s);
      }));
    }
    return loaded.get(src);
  };
  let heif = null;
  return {
    async decodeRaster(bytes, mime) {
      const blob = new Blob([bytes], { type: mime || '' });
      let bmp;
      try {
        bmp = await createImageBitmap(blob);
      } catch (e) {
        throw new Error('This browser cannot read this image format');
      }
      const { width, height } = bmp;
      if (width * height > MAX_PIXELS) { bmp.close(); throw new Error('This image is too large to process'); }
      const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      const rgba = ctx.getImageData(0, 0, width, height).data;
      canvas.width = 0; canvas.height = 0;
      return { width, height, rgba };
    },
    async decodeHeic(bytes) {
      if (!heif) {
        heif = (async () => {
          await loadScript('vendor/libheif.js');
          const wasmBinary = new Uint8Array(await (await fetch('vendor/libheif.wasm')).arrayBuffer());
          return window.libheif({ wasmBinary });
        })();
      }
      const lib = await heif;
      return heicToRgba(lib, bytes);
    },
    async decodeTiff(bytes) {
      installPakoShim(window.PDFLib, window);
      await loadScript('vendor/UTIF.js');
      return tiffToRasters(window.UTIF, bytes);
    },
  };
}
