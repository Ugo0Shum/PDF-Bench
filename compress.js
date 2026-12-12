/* ==========================================================================
   PDF Bench: image compression

   Recompresses the raster images inside a PDF document that is about to be
   saved. Text and vector content are never touched.

   The PDF handling in this file is plain logic. All pixel work (decoding,
   scaling, JPEG encoding) goes through an "adapter", so the browser build
   and the Node test harness share exactly the same code path.

   Safety rules:
   - An image is only replaced when the new data is clearly smaller.
   - Images that cannot be recompressed without changing how they look
     (masks, indexed colour, CMYK, odd colour spaces, EXIF rotation and so
     on) are skipped untouched.
   ========================================================================== */

/** Map a 0 to 100 strength onto concrete settings. */
export function settingsForStrength(strength) {
  const t = Math.min(100, Math.max(0, Number(strength) || 0)) / 100;
  return {
    maxSide: Math.round(3000 - 2000 * t), // longest image side, in pixels
    quality: Math.round((0.92 - 0.52 * t) * 100) / 100, // JPEG quality, 0 to 1
  };
}

export function labelForStrength(strength) {
  if (strength <= 30) return 'Light';
  if (strength <= 60) return 'Balanced';
  if (strength <= 85) return 'Strong';
  return 'Maximum';
}

/* ---------------------------------- JPEG header --------------------------- */

/** Reads component count, size and EXIF orientation from a JPEG file. */
export function readJpegInfo(bytes) {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  let orientation = 1;
  while (i + 4 < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    while (bytes[i] === 0xff && i < bytes.length) i++;
    const marker = bytes[i];
    i++;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9) break;
    const len = (bytes[i] << 8) | bytes[i + 1];
    if (marker === 0xe1 && bytes[i + 2] === 0x45 && bytes[i + 3] === 0x78 && bytes[i + 4] === 0x69 && bytes[i + 5] === 0x66) {
      orientation = readExifOrientation(bytes, i + 8, i + len);
    }
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      return {
        height: (bytes[i + 3] << 8) | bytes[i + 4],
        width: (bytes[i + 5] << 8) | bytes[i + 6],
        components: bytes[i + 7],
        orientation,
      };
    }
    i += len;
  }
  return null;
}

function readExifOrientation(b, start, end) {
  const le = b[start] === 0x49; // "II" little endian, "MM" big endian
  const u16 = (o) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
  try {
    const ifd = start + u32(start + 4);
    const count = u16(ifd);
    for (let n = 0; n < count; n++) {
      const entry = ifd + 2 + n * 12;
      if (entry + 12 > end) break;
      if (u16(entry) === 0x0112) return u16(entry + 8);
    }
  } catch (e) { /* ignore malformed EXIF */ }
  return 1;
}

/* ---------------------------------- raw pixel helpers --------------------- */

/** Reverses PNG style row prediction (PDF /Predictor 10 to 15). */
export function unfilterPng(data, columns, colors, bpc) {
  const bpp = Math.max(1, (colors * bpc) >> 3);
  const rowBytes = (columns * colors * bpc + 7) >> 3;
  const stride = rowBytes + 1;
  const rows = Math.floor(data.length / stride);
  const out = new Uint8Array(rows * rowBytes);
  for (let r = 0; r < rows; r++) {
    const ft = data[r * stride];
    const inOff = r * stride + 1;
    const outOff = r * rowBytes;
    const prevOff = outOff - rowBytes;
    for (let i = 0; i < rowBytes; i++) {
      const x = data[inOff + i];
      const a = i >= bpp ? out[outOff + i - bpp] : 0;
      const b = r > 0 ? out[prevOff + i] : 0;
      const c = r > 0 && i >= bpp ? out[prevOff + i - bpp] : 0;
      let v;
      switch (ft) {
        case 1: v = x + a; break;
        case 2: v = x + b; break;
        case 3: v = x + ((a + b) >> 1); break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default: v = x;
      }
      out[outOff + i] = v & 255;
    }
  }
  return out;
}

function toRgba(pixels, width, height, comps) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const n = width * height;
  if (comps === 3) {
    for (let p = 0, s = 0, d = 0; p < n; p++, s += 3, d += 4) {
      rgba[d] = pixels[s]; rgba[d + 1] = pixels[s + 1]; rgba[d + 2] = pixels[s + 2]; rgba[d + 3] = 255;
    }
  } else {
    for (let p = 0, d = 0; p < n; p++, d += 4) {
      const g = pixels[p];
      rgba[d] = g; rgba[d + 1] = g; rgba[d + 2] = g; rgba[d + 3] = 255;
    }
  }
  return rgba;
}

/** Scales in halving steps (much better quality than one big jump). */
export function drawScaled(source, sw, sh, tw, th, makeCanvas) {
  let cur = source, cw = sw, ch = sh;
  const temps = [];
  while (cw / 2 >= tw && ch / 2 >= th) {
    const nw = Math.ceil(cw / 2), nh = Math.ceil(ch / 2);
    const c = makeCanvas(nw, nh);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh);
    temps.push(c);
    cur = c; cw = nw; ch = nh;
  }
  const out = makeCanvas(tw, th);
  const g = out.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, tw, th);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, cw, ch, 0, 0, tw, th);
  temps.forEach((c) => { c.width = 0; c.height = 0; });
  return out;
}

/* ---------------------------------- browser adapter ----------------------- */

export function createBrowserAdapter() {
  const makeCanvas = (w, h) => {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };
  return {
    makeCanvas,
    async decodeJpeg(bytes) {
      const blob = new Blob([bytes], { type: 'image/jpeg' });
      let bmp;
      try {
        bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
      } catch (e) {
        bmp = await createImageBitmap(blob);
      }
      return { source: bmp, width: bmp.width, height: bmp.height, close() { if (bmp.close) bmp.close(); } };
    },
    rgbaSource(rgba, width, height) {
      const c = makeCanvas(width, height);
      c.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
      return { source: c, width, height, close() { c.width = 0; c.height = 0; } };
    },
    async canvasToJpeg(canvas, quality) {
      let blob;
      if (canvas.convertToBlob) {
        blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      } else {
        blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      }
      if (!blob) throw new Error('JPEG encoding failed');
      return new Uint8Array(await blob.arrayBuffer());
    },
  };
}

/* ---------------------------------- main routine -------------------------- */

const MAX_PIXELS = 120e6;

/**
 * Recompresses images in `out` (a pdf-lib PDFDocument) in place.
 * Returns statistics about what happened.
 */
export async function compressImages(out, PDFLib, options) {
  const { adapter, maxSide, quality, onProgress, minBytes = 20000, minSaving = 0.9 } = options;
  const { PDFName, PDFNumber, PDFRawStream, PDFDict, PDFArray, PDFBool, PDFRef, decodePDFRawStream } = PDFLib;
  const N = (s) => PDFName.of(s);
  const ctx = out.context;

  const isRaw = (o) => o instanceof PDFRawStream;
  const images = [];
  const maskTags = new Set();
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!isRaw(obj)) continue;
    if (obj.dict.get(N('Subtype')) !== N('Image')) continue;
    images.push([ref, obj]);
    for (const key of ['SMask', 'Mask']) {
      const m = obj.dict.get(N(key));
      if (m instanceof PDFRef) maskTags.add(m.tag);
    }
  }

  const stats = { found: images.length, optimised: 0, bytesBefore: 0, bytesAfter: 0, skipped: {} };
  const skip = (why) => { stats.skipped[why] = (stats.skipped[why] || 0) + 1; };

  const filterName = (dict) => {
    const f = dict.lookup(N('Filter'));
    if (f === undefined) return 'none';
    if (f instanceof PDFName) return f.decodeText();
    if (f instanceof PDFArray && f.size() === 1) {
      const e = f.lookup(0);
      if (e instanceof PDFName) return e.decodeText();
    }
    return 'complex';
  };

  const colourInfo = (dict) => {
    const cs = dict.lookup(N('ColorSpace'));
    if (cs instanceof PDFName) {
      const n = cs.decodeText();
      if (n === 'DeviceRGB') return { comps: 3, keepOriginal: false };
      if (n === 'DeviceGray') return { comps: 1, keepOriginal: false };
      return null;
    }
    if (cs instanceof PDFArray) {
      const head = cs.lookup(0);
      if (head instanceof PDFName && head.decodeText() === 'ICCBased') {
        const profile = cs.lookup(1);
        const n = profile && profile.dict ? profile.dict.lookup(N('N')) : undefined;
        if (n instanceof PDFNumber) {
          const comps = n.asNumber();
          if (comps === 3) return { comps: 3, keepOriginal: true };
          if (comps === 1) return { comps: 1, keepOriginal: false };
        }
      }
    }
    return null;
  };

  const numberOf = (dict, key) => {
    const v = dict.lookup(N(key));
    return v instanceof PDFNumber ? v.asNumber() : undefined;
  };

  let done = 0;
  for (const [ref, obj] of images) {
    const dict = obj.dict;
    const originalSize = obj.contents.length;
    stats.bytesBefore += originalSize;
    stats.bytesAfter += originalSize; // adjusted below if replaced
    done++;
    if (onProgress) onProgress({ done, total: images.length });

    try {
      if (maskTags.has(ref.tag)) { skip('used as a mask'); continue; }
      const imageMask = dict.lookup(N('ImageMask'));
      if (imageMask instanceof PDFBool && imageMask.asBoolean()) { skip('stencil mask'); continue; }
      if (dict.has(N('Mask')) || dict.has(N('Decode'))) { skip('mask or decode array'); continue; }
      if (originalSize < minBytes) { skip('already small'); continue; }

      const width = numberOf(dict, 'Width');
      const height = numberOf(dict, 'Height');
      const bpc = numberOf(dict, 'BitsPerComponent');
      if (!width || !height || bpc !== 8) { skip('unsupported bit depth'); continue; }
      if (width * height > MAX_PIXELS) { skip('too large to process'); continue; }

      const colour = colourInfo(dict);
      if (!colour) { skip('unsupported colour space'); continue; }

      const filter = filterName(dict);
      const scale = Math.min(1, maxSide / Math.max(width, height));
      const tw = Math.max(1, Math.round(width * scale));
      const th = Math.max(1, Math.round(height * scale));

      let src;
      if (filter === 'DCTDecode') {
        const info = readJpegInfo(obj.contents);
        if (!info) { skip('unreadable JPEG'); continue; }
        if (info.components !== 3 && info.components !== 1) { skip('CMYK JPEG'); continue; }
        if (info.components !== colour.comps) { skip('colour mismatch'); continue; }
        if (info.orientation !== 1) { skip('EXIF rotation'); continue; }
        src = await adapter.decodeJpeg(obj.contents);
        if (src.width !== width || src.height !== height) { src.close(); skip('size mismatch'); continue; }
      } else if (filter === 'FlateDecode' || filter === 'none') {
        let pixels;
        if (filter === 'none') {
          pixels = obj.contents;
        } else {
          let parms = dict.lookup(N('DecodeParms'));
          if (parms instanceof PDFArray) parms = parms.lookup(0);
          const decoded = decodePDFRawStream(obj).decode();
          const predictor = parms instanceof PDFDict ? numberOf(parms, 'Predictor') || 1 : 1;
          if (predictor === 1) {
            pixels = decoded;
          } else if (predictor >= 10) {
            pixels = unfilterPng(
              decoded,
              numberOf(parms, 'Columns') || 1,
              numberOf(parms, 'Colors') || 1,
              numberOf(parms, 'BitsPerComponent') || 8
            );
          } else {
            skip('TIFF predictor'); continue;
          }
        }
        if (pixels.length < width * height * colour.comps) { skip('unexpected data length'); continue; }
        src = adapter.rgbaSource(toRgba(pixels, width, height, colour.comps), width, height);
      } else {
        skip(filter === 'complex' ? 'multiple filters' : `${filter} images`);
        continue;
      }

      const canvas = drawScaled(src.source, src.width, src.height, tw, th, adapter.makeCanvas);
      src.close();
      const jpeg = await adapter.canvasToJpeg(canvas, quality);
      canvas.width = 0; canvas.height = 0;

      if (jpeg.length > originalSize * minSaving) { skip('no real saving'); continue; }

      // Build a fresh dictionary so a shared source document is never altered.
      const nd = PDFDict.withContext(ctx);
      for (const [key, value] of dict.entries()) {
        const name = key.decodeText();
        if (['Filter', 'DecodeParms', 'Length', 'Width', 'Height', 'BitsPerComponent'].includes(name)) continue;
        if (name === 'ColorSpace' && !colour.keepOriginal) continue;
        nd.set(key, value);
      }
      if (!colour.keepOriginal) nd.set(N('ColorSpace'), N('DeviceRGB'));
      nd.set(N('Filter'), N('DCTDecode'));
      nd.set(N('Width'), PDFNumber.of(tw));
      nd.set(N('Height'), PDFNumber.of(th));
      nd.set(N('BitsPerComponent'), PDFNumber.of(8));
      ctx.assign(ref, PDFRawStream.of(nd, jpeg));

      stats.optimised++;
      stats.bytesAfter += jpeg.length - originalSize;
    } catch (err) {
      skip('error while processing');
      if (typeof console !== 'undefined') console.warn('Image skipped:', err && err.message);
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  return stats;
}
