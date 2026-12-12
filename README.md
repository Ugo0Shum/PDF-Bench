# PDF Bench

A privacy-first PDF workbench. Merge, delete, extract, reorder, compress, watermark and password-protect PDF pages, and turn images into pages, entirely in the browser. There are no uploads, accounts, adverts or page limits. After the page has loaded it does not contact any other server: the PDF libraries and fonts are vendored locally instead of being pulled from a CDN.

## What it does

- **Images to pages.** Drop JPEG, PNG, WebP, GIF, BMP, AVIF, HEIC, HEIF, TIFF or camera RAW files (alone or mixed with PDFs) and they become pages, without
  losing quality. Choose to keep each image's own size or to scale it to fit a paper size. See below.
- **Merge.** Every PDF you add lands in one shared, ordered grid of pages. Drag a new file onto the grid to drop its pages in at any position, including the middle of another PDF. Reorder existing pages the same way. The file tabs and toolbar stay pinned above the grid while you scroll through long documents.
- **Moving pages.** Drag a page to move it. To move several at once, select them first (click, shift-click, Cmd or Ctrl-click, or type a range), then drag any one of the selected pages: all of them move together, shown as a stack with the page count. Hold the pointer near the top or bottom of the screen and the page scrolls for you, faster the closer you get. You can release anywhere on the page, including below the last row, which sends the pages to the end.
- **Delete pages.** Select pages (click, shift-click, Cmd or Ctrl-click, or type a range such as `1-3, 7`) and remove them.
- **Extract.** Pull a selection out as its own PDF without disturbing the main workspace, or use **Groups** (a pull-up sheet from the bottom of the screen) to gather pages into several named sets and save each as a separate file.
- **Rotate, duplicate and insert.** Per-page controls, plus a right-click or long-press menu for inserting a PDF before or after a specific page.
- **Compress images.** Choose how strong the compression is. See below.
- **Watermark.** Stamp text across every page, with a choice of 32 self-hosted fonts, colour, size, angle (0 to 360 degrees) and transparency, plus a live preview.
- **Flatten form fields.** Bakes fillable fields into the page as static content.
- **Document properties.** Keep the original Application and PDF producer (choosing between the source files when pages come from several), or set both to "PDF Bench".
- **Security.** A password to open the file, and separately a permissions password that restricts printing, editing, copying, commenting, form filling and document assembly while still letting anyone open the file.

## Images

Dropping images opens a short dialog asking how the pages should be sized.

**Keep original size.** Each page matches its image, using the resolution stored in the file (pixels divided by DPI). Where a file states no resolution, the
dialog lets you choose one to assume (96 DPI by default, which is how screenshots and web images look on screen).

**Scale to fit a paper size.** Each image is scaled to fit the page, centred and keeping its proportions. The sizes offered are:

- ISO A (A0 to A10), ISO B (B0 to B10) and ISO C (C0 to C10, plus C6/C5 and DL)
- North American: Letter, Legal, Tabloid, Junior Legal, Statement, Executive, Government Letter, ANSI C, ANSI D and ANSI E
- JIS B (B0 to B10)

Orientation can follow each image or be fixed, and the margin can be none, 5, 10 or 20 mm.

### How each format is stored

| Format | Stored as |
| --- | --- |
| JPEG | The original compressed data, untouched. Only metadata is removed (see below). |
| PNG without transparency | The original compressed data is copied straight in, bit for bit. Greyscale, palette and 16-bit PNGs keep their colour type and depth. |
| PNG with transparency, interlaced PNG | Decoded and stored losslessly as Flate with PNG-style prediction. Transparency becomes a separate soft mask. |
| WebP, GIF, BMP, AVIF | Decoded by the browser, then stored losslessly in the same way. Pictures that are purely greyscale are stored as greyscale. |
| HEIC and HEIF | Decoded with libheif (loaded only when needed), then stored losslessly. Any embedded colour profile is kept. |
| TIFF | Decoded with UTIF (loaded only when needed). Every page becomes a page. |
| Camera RAW | The largest JPEG preview stored inside the file is used (see below). |

Flate is the PDF equivalent of the PNG format, so nothing is lost. The cost is size: a lossy photo such as a HEIC or WebP becomes much larger once it is stored without loss. Use **Compress images** when saving to shrink it again.

### Things worth knowing

- **Orientation.** Phone photos usually rely on an EXIF orientation flag that PDF viewers ignore. PDF Bench reads it and places the picture upright, without re-encoding it.
- **Metadata is removed from JPEGs.** EXIF, XMP, thumbnails and anything appended after the image (such as the video in a motion photo) are dropped. The picture data is not touched. This also removes GPS location. Colour profiles are kept and written to the PDF properly, so wide-gamut photos look right.
- **RAW files.** A browser cannot develop raw sensor data, so PDF Bench uses the JPEG preview that the camera stored inside the file. For most cameras this is a full-size picture, but some store only a small one. A message tells you the size that was used.
- **Animated GIFs** use their first frame.
- **Very large images.** A 12 megapixel picture takes a few seconds to convert and several tens of megabytes to store without loss. Images over 200 megapixels are refused.
- **Browser support.** WebP, AVIF and GIF depend on the browser. TIFF and HEIC are handled by bundled decoders, so they work everywhere.

## Compression

Compression works on the pictures inside the PDF. Text and vector graphics are never touched.

The slider sets two things together: the longest side that a picture may keep (from about 3,000 pixels at the lightest setting down to 1,000 at the strongest), and the JPEG quality it is saved at (from 92% down to 40%).

What it handles:

- JPEG pictures (RGB or greyscale) are decoded, scaled down if needed and saved again at the chosen quality.
- Uncompressed or Flate-compressed pictures in RGB or greyscale (including those using PNG-style row prediction) are converted to JPEG the same way.
- Pictures with transparency keep their transparency.

What it leaves alone, on purpose:

- A picture is only replaced when the new version is clearly smaller (at least 10% smaller). It is never made larger.
- CMYK pictures, indexed (palette) pictures, stencil masks, colour-keyed masks, pictures with a decode array, JPEG 2000, fax-style scans (CCITT and JBIG2), JPEGs that rely on EXIF rotation, and pictures under 20 KB.

Things worth knowing:

- Greyscale pictures come out as RGB JPEGs, because the browser encoder always writes colour. They still shrink, just slightly less than a true greyscale JPEG would.
- Flat graphics such as screenshots and line art compress poorly as JPEG and can look softer at strong settings. Use a lighter setting for those.
- After saving, the message tells you how much the pictures shrank. If nothing could be compressed safely, it says so.

## Stack

Plain HTML, CSS and JavaScript, with no build step, framework or bundler.

- [`@cantoo/pdf-lib`](https://github.com/cantoo-scribe/pdf-lib) creates, merges and encrypts PDFs. It is a maintained fork of `pdf-lib` with password protection support.
- [`pdf.js`](https://mozilla.github.io/pdf.js/) renders page thumbnails.
- [`fontkit`](https://github.com/foliojs/fontkit) (the `@pdf-lib/fontkit` build) embeds watermark fonts into the saved PDF.
- [`libheif-js`](https://github.com/catdad-experiments/libheif-js) decodes HEIC and HEIF images. It is licensed under the LGPL 3.0 (see `vendor/LICENSE-libheif.txt`) and is shipped as a separate, replaceable file.
- [`UTIF`](https://github.com/photopea/UTIF.js) (MIT) decodes TIFF images.

```
pdf-bench/
├── index.html
├── styles.css
├── fonts.css           # @font-face rules for the watermark fonts
├── app.js              # interface and PDF assembly
├── compress.js         # image recompression when saving
├── images.js           # image import: formats, lossless embedding, paper sizes
├── dragoverlay.js      # the full-window "drop to add" overlay
├── arrange.js          # moving pages by dragging: order, drop position, edge scrolling
├── _headers            # Cloudflare response headers (CSP and so on)
├── vendor/
│   ├── pdf-lib.min.js
│   ├── pdf.min.mjs
│   ├── pdf.worker.min.mjs
│   ├── fontkit.umd.min.js
│   ├── libheif.js      # HEIC decoder, loaded only when needed
│   ├── libheif.wasm
│   ├── UTIF.js         # TIFF decoder, loaded only when needed
│   └── fonts/          # 32 fonts, each as .woff2 (preview) and .ttf (embedding)
└── README.md
```

### About the watermark fonts

The 32 fonts are a curated selection from Google Fonts, self-hosted through [Fontsource](https://fontsource.org/) rather than loaded from
`fonts.googleapis.com`. They are the same files under the same SIL Open Font License, served from your own origin.

Each font is vendored twice. The `.woff2` is used for the on-screen preview and is only fetched when that font is selected. The `.ttf` is used when the watermark is embedded in the saved PDF, because `.woff` and `.woff2` files hit a bug in this build of `fontkit` that makes some PDF viewers show nothing at all.

This is a curated set, not the whole Google Fonts catalogue of more than 1,800 families. To add one, drop in a `.woff2` and `.ttf` pair, add an `@font-face` rule in `fonts.css` and an entry in `WATERMARK_FONTS` in `app.js`.

## Deploying to Cloudflare

The site is static, so there is nothing to build.

**Dashboard.** Workers and Pages, then Create, then upload this folder (or connect the repository). Leave the build command empty.

**Wrangler.**

```bash
npm install -g wrangler
wrangler login
wrangler pages deploy . --project-name=pdf-bench
```

Cloudflare picks up `_headers` automatically. Its content security policy allows `'wasm-unsafe-eval'`, which the HEIC decoder needs in order to run WebAssembly.

## Running locally

The app has to be served over `http://` or `https://`, because module scripts and the web worker will not load from a plain `file://` address.

```bash
npx serve .
# or
python3 -m http.server 8080
```

## Large files

Everything happens in one browser tab with no server to share the work, so there is a real ceiling. Several things keep memory use down: the file is read twice instead of being copied three times, thumbnails are held as blob URLs rather than base64 strings, thumbnail size shrinks for very long documents, and the pdf.js copy of each file is released as soon as its thumbnails exist.

That raises the ceiling but does not remove it. A file of several hundred megabytes can still exhaust the memory of a tab, especially on a machine with little RAM, because the source document must stay loaded while you might still take pages from it. If the browser shows an "Out of Memory" page, that is this limit. Splitting the source file into smaller pieces before loading it is the reliable workaround.

## Notes on security

Two different passwords can be involved, matching how PDF encryption works:

- The **open password** is required to view the file at all.
- The **permissions password** is required to change or remove the restrictions. It can be set without an open password, which produces a file that opens freely but has printing, editing, copying and similar actions restricted in any reader that honours PDF permissions.

Both use standard PDF encryption. This is convenient protection for everyday sharing, but it is not a substitute for a dedicated encryption tool if the contents are highly sensitive. Permission restrictions in particular are honoured by compliant readers but are not unbreakable: anyone with the permissions password, or a tool that ignores restrictions, can remove them.

## Browser support

Current versions of Chrome, Edge, Firefox and Safari. The app relies on ES modules, the File and Blob APIs, canvas, and `crypto.randomUUID`.

## Customising

All styling is hand-written CSS driven by custom properties (see the `:root` block at the top of `styles.css`), so changing the look is mostly a matter of editing those tokens. `app.js` is one module split into commented sections: file loading, thumbnails, selection, drag and drop, groups, and saving.