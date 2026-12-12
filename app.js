/* ==========================================================================
   PDF Bench: app logic
   Everything below runs entirely in the browser. No network requests are
   made once this file and its vendored libraries have loaded.
   ========================================================================== */

import * as pdfjsLib from './vendor/pdf.min.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';

import { compressImages, settingsForStrength, labelForStrength, createBrowserAdapter } from './compress.js';
import { setupDropOverlay } from './dragoverlay.js';
import { reorderPages as reorderList, dropIndexFromRects, createAutoScroller, buildDragGhost } from './arrange.js';
import { classifyFile, IMAGE_ACCEPT, PAPER_SERIES, findPaper, imagesToPdf, createBrowserImageAdapter } from './images.js';

const PDFLib = window.PDFLib;

/* ---------------------------------- icons -------------------------------- */

const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
const PLUS_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const ROTATE_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>';
const TRASH_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/></svg>';
const TRASH_SMALL_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/><path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/></svg>';
const DUP_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/></svg>';
const EXTRACT_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 21h16"/></svg>';
const X_SMALL_SVG = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const INFO_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg>';
const WARN_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.86 1.8 18a1 1 0 0 0 .87 1.5h18.66a1 1 0 0 0 .87-1.5L13.7 3.86a1 1 0 0 0-1.74 0Z"/><path d="M12 9v4M12 16v.01"/></svg>';
const CHECK_CIRCLE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 5-5"/></svg>';

const GROUP_COLORS = ['#2b4ce0', '#1c7a5e', '#a8631a', '#7c3aed', '#0e7490', '#d6304e', '#4d7c0f', '#c2410c'];

// Self-hosted Google Fonts for watermarks (SIL OFL 1.1). Each entry's `family`
// matches an @font-face in fonts.css (used for the on-screen preview); `file`
// is the TTF used when embedding the watermark into the actual output PDF.
const WATERMARK_FONTS = [
  { id: 'inter', label: 'Inter', category: 'Sans-serif', family: 'WM Inter', file: 'vendor/fonts/inter-700.ttf' },
  { id: 'roboto', label: 'Roboto', category: 'Sans-serif', family: 'WM Roboto', file: 'vendor/fonts/roboto-700.ttf' },
  { id: 'open-sans', label: 'Open Sans', category: 'Sans-serif', family: 'WM Open Sans', file: 'vendor/fonts/open-sans-700.ttf' },
  { id: 'montserrat', label: 'Montserrat', category: 'Sans-serif', family: 'WM Montserrat', file: 'vendor/fonts/montserrat-700.ttf' },
  { id: 'poppins', label: 'Poppins', category: 'Sans-serif', family: 'WM Poppins', file: 'vendor/fonts/poppins-700.ttf' },
  { id: 'work-sans', label: 'Work Sans', category: 'Sans-serif', family: 'WM Work Sans', file: 'vendor/fonts/work-sans-700.ttf' },
  { id: 'rubik', label: 'Rubik', category: 'Sans-serif', family: 'WM Rubik', file: 'vendor/fonts/rubik-700.ttf' },
  { id: 'oswald', label: 'Oswald', category: 'Display / Stamp', family: 'WM Oswald', file: 'vendor/fonts/oswald-700.ttf' },
  { id: 'bebas-neue', label: 'Bebas Neue', category: 'Display / Stamp', family: 'WM Bebas Neue', file: 'vendor/fonts/bebas-neue-400.ttf' },
  { id: 'anton', label: 'Anton', category: 'Display / Stamp', family: 'WM Anton', file: 'vendor/fonts/anton-400.ttf' },
  { id: 'archivo-black', label: 'Archivo Black', category: 'Display / Stamp', family: 'WM Archivo Black', file: 'vendor/fonts/archivo-black-400.ttf' },
  { id: 'fjalla-one', label: 'Fjalla One', category: 'Display / Stamp', family: 'WM Fjalla One', file: 'vendor/fonts/fjalla-one-400.ttf' },
  { id: 'alfa-slab-one', label: 'Alfa Slab One', category: 'Display / Stamp', family: 'WM Alfa Slab One', file: 'vendor/fonts/alfa-slab-one-400.ttf' },
  { id: 'passion-one', label: 'Passion One', category: 'Display / Stamp', family: 'WM Passion One', file: 'vendor/fonts/passion-one-700.ttf' },
  { id: 'barlow-condensed', label: 'Barlow Condensed', category: 'Display / Stamp', family: 'WM Barlow Condensed', file: 'vendor/fonts/barlow-condensed-700.ttf' },
  { id: 'staatliches', label: 'Staatliches', category: 'Display / Stamp', family: 'WM Staatliches', file: 'vendor/fonts/staatliches-400.ttf' },
  { id: 'playfair-display', label: 'Playfair Display', category: 'Serif', family: 'WM Playfair Display', file: 'vendor/fonts/playfair-display-700.ttf' },
  { id: 'merriweather', label: 'Merriweather', category: 'Serif', family: 'WM Merriweather', file: 'vendor/fonts/merriweather-700.ttf' },
  { id: 'lora', label: 'Lora', category: 'Serif', family: 'WM Lora', file: 'vendor/fonts/lora-700.ttf' },
  { id: 'pt-serif', label: 'PT Serif', category: 'Serif', family: 'WM PT Serif', file: 'vendor/fonts/pt-serif-700.ttf' },
  { id: 'libre-baskerville', label: 'Libre Baskerville', category: 'Serif', family: 'WM Libre Baskerville', file: 'vendor/fonts/libre-baskerville-700.ttf' },
  { id: 'jetbrains-mono', label: 'JetBrains Mono', category: 'Monospace', family: 'WM JetBrains Mono', file: 'vendor/fonts/jetbrains-mono-700.ttf' },
  { id: 'roboto-mono', label: 'Roboto Mono', category: 'Monospace', family: 'WM Roboto Mono', file: 'vendor/fonts/roboto-mono-700.ttf' },
  { id: 'space-mono', label: 'Space Mono', category: 'Monospace', family: 'WM Space Mono', file: 'vendor/fonts/space-mono-700.ttf' },
  { id: 'ibm-plex-mono', label: 'IBM Plex Mono', category: 'Monospace', family: 'WM IBM Plex Mono', file: 'vendor/fonts/ibm-plex-mono-700.ttf' },
  { id: 'dancing-script', label: 'Dancing Script', category: 'Script / Handwriting', family: 'WM Dancing Script', file: 'vendor/fonts/dancing-script-400.ttf' },
  { id: 'pacifico', label: 'Pacifico', category: 'Script / Handwriting', family: 'WM Pacifico', file: 'vendor/fonts/pacifico-400.ttf' },
  { id: 'caveat', label: 'Caveat', category: 'Script / Handwriting', family: 'WM Caveat', file: 'vendor/fonts/caveat-400.ttf' },
  { id: 'great-vibes', label: 'Great Vibes', category: 'Script / Handwriting', family: 'WM Great Vibes', file: 'vendor/fonts/great-vibes-400.ttf' },
  { id: 'sacramento', label: 'Sacramento', category: 'Script / Handwriting', family: 'WM Sacramento', file: 'vendor/fonts/sacramento-400.ttf' },
  { id: 'shadows-into-light', label: 'Shadows Into Light', category: 'Script / Handwriting', family: 'WM Shadows Into Light', file: 'vendor/fonts/shadows-into-light-400.ttf' },
  { id: 'permanent-marker', label: 'Permanent Marker', category: 'Script / Handwriting', family: 'WM Permanent Marker', file: 'vendor/fonts/permanent-marker-400.ttf' },
];

/* ---------------------------------- DOM refs ------------------------------ */

const $ = (id) => document.getElementById(id);

const appEl = $('app');

const privacyInfoBtn = $('privacyInfoBtn');
const themeToggle = $('themeToggle');
const themeIconSun = $('themeIconSun');
const themeIconMoon = $('themeIconMoon');
const addFilesBtnTop = $('addFilesBtnTop');

const emptyState = $('emptyState');
const dropzone = $('dropzone');
const chooseFilesBtn = $('chooseFilesBtn');

const workspace = $('workspace');
const fileTabs = $('fileTabs');
const toolbarSummary = $('toolbarSummary');
const groupsToggleBtn = $('groupsToggleBtn');
const groupsCountBadge = $('groupsCountBadge');
const rangeForm = $('rangeForm');
const rangeInput = $('rangeInput');
const saveBtn = $('saveBtn');

const gridScroll = $('gridScroll');
const pageGrid = $('pageGrid');

const groupsSheetOverlay = $('groupsSheetOverlay');
const groupsSheetCloseBtn = $('groupsSheetCloseBtn');
const groupsList = $('groupsList');
const newGroupBtn = $('newGroupBtn');

const selectionTray = $('selectionTray');
const selCount = $('selCount');
const selNoun = $('selNoun');
const dupBtn = $('dupBtn');
const rotateBtn = $('rotateBtn');
const groupDropdown = $('groupDropdown');
const addToGroupBtn = $('addToGroupBtn');
const groupDropdownMenu = $('groupDropdownMenu');
const extractBtn = $('extractBtn');
const deleteBtn = $('deleteBtn');
const clearSelBtn = $('clearSelBtn');

const exportModal = $('exportModal');
const exportSub = $('exportSub');
const scopeOptions = $('scopeOptions');
const filenameInput = $('filenameInput');
const watermarkToggle = $('watermarkToggle');
const watermarkFields = $('watermarkFields');
const wmText = $('wmText');
const wmFont = $('wmFont');
const wmColor = $('wmColor');
const wmAngle = $('wmAngle');
const wmAngleVal = $('wmAngleVal');
const wmSize = $('wmSize');
const wmSizeVal = $('wmSizeVal');
const wmTransparency = $('wmTransparency');
const wmTransparencyVal = $('wmTransparencyVal');
const wmPreviewText = $('wmPreviewText');

const protectToggle = $('protectToggle');
const protectFields = $('protectFields');
const flattenToggle = $('flattenToggle');
const compressToggle = $('compressToggle');
const compressFields = $('compressFields');
const compressStrength = $('compressStrength');
const compressStrengthVal = $('compressStrengthVal');
const compressLabel = $('compressLabel');
const compressHint = $('compressHint');
const metaSelect = $('metaSelect');
const metaHint = $('metaHint');
const restrictToggle = $('restrictToggle');
const securityFields = $('securityFields');
const ownerPw1 = $('ownerPw1');
const ownerPw2 = $('ownerPw2');
const ownerPwError = $('ownerPwError');
const permPrinting = $('permPrinting');
const permModifying = $('permModifying');
const permDocumentAssembly = $('permDocumentAssembly');
const permCopying = $('permCopying');
const permContentAccessibility = $('permContentAccessibility');
const permAnnotating = $('permAnnotating');
const permFillingForms = $('permFillingForms');
const pw1 = $('pw1');
const pw2 = $('pw2');
const pwError = $('pwError');
const exportProgress = $('exportProgress');
const exportProgressText = $('exportProgressText');
const exportCancelBtn = $('exportCancelBtn');
const exportConfirmBtn = $('exportConfirmBtn');

const groupModal = $('groupModal');
const groupNameInput = $('groupNameInput');
const groupColorPicker = $('groupColorPicker');
const groupCancelBtn = $('groupCancelBtn');
const groupCreateBtn = $('groupCreateBtn');

const unlockModal = $('unlockModal');
const unlockSub = $('unlockSub');
const unlockPw = $('unlockPw');
const unlockError = $('unlockError');
const unlockSkipBtn = $('unlockSkipBtn');
const unlockConfirmBtn = $('unlockConfirmBtn');

const contextMenu = $('contextMenu');
const dropOverlay = $('dropOverlay');
const toastStack = $('toastStack');
const fileInput = $('fileInput');
fileInput.accept = 'application/pdf,' + IMAGE_ACCEPT;

const imageModal = $('imageModal');
const imageModalSub = $('imageModalSub');
const imgModeOriginalOpt = $('imgModeOriginalOpt');
const imgModeFitOpt = $('imgModeFitOpt');
const imgOriginalFields = $('imgOriginalFields');
const imgFitFields = $('imgFitFields');
const imgFallbackDpi = $('imgFallbackDpi');
const imgSeries = $('imgSeries');
const imgPaper = $('imgPaper');
const imgOrientation = $('imgOrientation');
const imgMargin = $('imgMargin');
const imgNote = $('imgNote');
const imageProgress = $('imageProgress');
const imageProgressText = $('imageProgressText');
const imageCancelBtn = $('imageCancelBtn');
const imageConfirmBtn = $('imageConfirmBtn');

/* ---------------------------------- state --------------------------------- */

const state = {
  docs: new Map(),        // id -> { id, name, color, pdfDoc, pdfjsDoc, pageCount }
  pages: [],               // ordered [{ uid, docId, srcIndex, rotation }]
  groups: [],               // [{ id, name, color, pageUids:Set }]
  selection: new Set(),
  selectionAnchor: null,
};

const thumbCache = new Map(); // `${docId}:${srcIndex}` -> dataURL | null
let renderQueue = [];
let activeRenders = 0;
const MAX_CONCURRENT_RENDERS = 3;

let fileColorIdx = 0;
let selectedGroupColor = GROUP_COLORS[0];
let currentExportScope = { type: 'all' };
let unlockResolver = null;
let dragState = null;
let pendingInsertIndex = null;

function uid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function pagesLabel(n) { return `${n} ${n === 1 ? 'page' : 'pages'}`; }

function formatBytes(n) {
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}

function nextColor() {
  const c = GROUP_COLORS[fileColorIdx % GROUP_COLORS.length];
  fileColorIdx++;
  return c;
}

/* ---------------------------------- theme --------------------------------- */

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  themeIconSun.style.display = theme === 'dark' ? '' : 'none';
  themeIconMoon.style.display = theme === 'dark' ? 'none' : '';
  themeToggle.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}
function initTheme() {
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
  themeToggle.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    applyTheme(isDark ? 'light' : 'dark');
  });
}

/* ---------------------------------- toasts -------------------------------- */

function toast(type, message, duration) {
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' ' + type : '');
  const iconWrap = document.createElement('span');
  iconWrap.className = 'toast-icon';
  iconWrap.innerHTML = type === 'error' ? WARN_SVG : type === 'success' ? CHECK_CIRCLE_SVG : INFO_SVG;
  const msg = document.createElement('span');
  msg.className = 'msg';
  msg.textContent = message;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Dismiss');
  closeBtn.innerHTML = X_SMALL_SVG;
  el.append(iconWrap, msg, closeBtn);
  const remove = () => { el.remove(); };
  closeBtn.addEventListener('click', remove);
  toastStack.appendChild(el);
  setTimeout(remove, duration || 4200);
}

/* ---------------------------------- modal helpers -------------------------- */

function openModal(el) { el.classList.add('open'); }
function closeModal(el) { el.classList.remove('open'); }
function isAnyModalOpen() { return [exportModal, groupModal, unlockModal, groupsSheetOverlay, imageModal].some((m) => m.classList.contains('open')); }
function closeAllModals() {
  [exportModal, groupModal, unlockModal, groupsSheetOverlay].forEach(closeModal);
  cancelImageDialog();
}

[exportModal, groupModal].forEach((overlay) => {
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(overlay); });
});
unlockModal.addEventListener('click', (e) => {
  if (e.target === unlockModal) {
    closeModal(unlockModal);
    if (unlockResolver) { unlockResolver(null); unlockResolver = null; }
  }
});

document.querySelectorAll('.pw-toggle').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.for);
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });
});

/* ---------------------------------- workspace visibility -------------------- */

function showWorkspace() {
  emptyState.style.display = 'none';
  workspace.classList.add('active');
  addFilesBtnTop.style.display = '';
}
function showEmpty() {
  emptyState.style.display = '';
  workspace.classList.remove('active');
  addFilesBtnTop.style.display = 'none';
  closeModal(groupsSheetOverlay);
}

/* ---------------------------------- file loading ---------------------------- */

function isEncryptedError(err) {
  return !!(err && typeof err.message === 'string' && /encrypt/i.test(err.message));
}

function askPassword(fileName, isRetry) {
  unlockSub.textContent = `"${fileName}" is password-protected. Enter the password to open it here.`;
  unlockPw.value = '';
  unlockError.classList.toggle('show', !!isRetry);
  openModal(unlockModal);
  setTimeout(() => unlockPw.focus(), 50);
  return new Promise((resolve) => { unlockResolver = resolve; });
}

unlockConfirmBtn.addEventListener('click', () => {
  const val = unlockPw.value;
  if (!val) return;
  closeModal(unlockModal);
  if (unlockResolver) { unlockResolver(val); unlockResolver = null; }
});
unlockSkipBtn.addEventListener('click', () => {
  closeModal(unlockModal);
  if (unlockResolver) { unlockResolver(null); unlockResolver = null; }
});
unlockPw.addEventListener('keydown', (e) => { if (e.key === 'Enter') unlockConfirmBtn.click(); });

async function loadWithPassword(file, buf) {
  let password = null;
  let attempt = 0;
  while (true) {
    try {
      const opts = password ? { password, updateMetadata: false } : { updateMetadata: false };
      const pdfDoc = await PDFLib.PDFDocument.load(buf.slice(0), opts);
      return { pdfDoc, password };
    } catch (err) {
      if (!isEncryptedError(err)) throw err;
      attempt++;
      password = await askPassword(file.name, attempt > 1);
      if (password == null) throw new Error('SKIPPED');
    }
  }
}

async function registerDoc(name, pdfDoc, bytesForJs, password) {
  const loadingTask = pdfjsLib.getDocument(
    password ? { data: bytesForJs, password } : { data: bytesForJs }
  );
  const pdfjsDoc = await loadingTask.promise;
  const id = uid();
  const color = nextColor();
  const pageCount = pdfDoc.getPageCount();
  const pageEntries = [];
  for (let i = 0; i < pageCount; i++) {
    pageEntries.push({ uid: uid(), docId: id, srcIndex: i, rotation: 0 });
  }
  const meta = { creator: pdfDoc.getCreator(), producer: pdfDoc.getProducer() };
  return { id, name, color, pdfDoc, pdfjsDoc, pageCount, pageEntries, meta };
}

async function loadFile(file) {
  // Two independent reads (rather than one buffer sliced twice, plus the
  // original) keep peak memory at ~2x the file size instead of ~3x during
  // load, which matters for very large PDFs.
  const bufForLib = await file.arrayBuffer();
  const { pdfDoc, password } = await loadWithPassword(file, bufForLib);
  const bufForJs = await file.arrayBuffer();
  return registerDoc(file.name, pdfDoc, bufForJs, password);
}

/** Adds a loaded document to the workspace. Returns the next insert position. */
function placeEntry(entry, cursor) {
  state.docs.set(entry.id, entry);
  if (cursor == null) {
    state.pages.push(...entry.pageEntries);
  } else {
    state.pages.splice(cursor, 0, ...entry.pageEntries);
    cursor += entry.pageEntries.length;
  }
  showWorkspace();
  renderAll();
  queueThumbnails(entry);
  return cursor;
}

async function addFiles(fileList, insertAt) {
  const items = Array.from(fileList).map((file) => ({ file, kind: classifyFile(file) }));
  const usable = items.filter((i) => i.kind);
  const skipped = items.filter((i) => !i.kind).map((i) => i.file.name);
  if (!usable.length) { toast('error', 'Please choose PDF files or images.'); return; }
  if (skipped.length) {
    toast('info', `Skipped ${skipped.length === 1 ? `"${skipped[0]}"` : `${skipped.length} files`}, which ${skipped.length === 1 ? 'is' : 'are'} not PDFs or supported images.`, 5000);
  }

  // All images from one drop become a single new document, so ask once.
  const imageFiles = usable.filter((i) => i.kind === 'image').map((i) => i.file);
  let imageResult = null;
  if (imageFiles.length) imageResult = await showImageDialog(imageFiles);

  let cursor = insertAt == null ? null : insertAt;
  let imagesPlaced = false;
  for (const { file, kind } of usable) {
    if (kind === 'image') {
      if (imagesPlaced || !imageResult) continue;
      imagesPlaced = true;
      try {
        const bytes = await imageResult.doc.save();
        const entry = await registerDoc(imageResult.name, imageResult.doc, bytes, null);
        cursor = placeEntry(entry, cursor);
        toast('success', `Added ${pagesLabel(imageResult.pages)} from ${imageFiles.length === 1 ? 'the image' : `${imageFiles.length} images`}.`);
      } catch (err) {
        console.error(err);
        toast('error', 'The images were converted but could not be added to the workspace. The set may be too large for this browser tab.', 7000);
      }
      continue;
    }
    if (file.size > 150 * 1024 * 1024) {
      const mb = Math.round(file.size / (1024 * 1024));
      toast('info', `"${file.name}" is ${mb} MB. Loading may take a while, and very large files can reach the memory limit of the browser tab.`, 6000);
    }
    try {
      const entry = await loadFile(file);
      cursor = placeEntry(entry, cursor);
    } catch (err) {
      if (err && err.message === 'SKIPPED') continue;
      console.error(err);
      if (err && /out of memory|allocation failed/i.test(err.message || '')) {
        toast('error', `"${file.name}" is too large for this browser tab to hold in memory. Try a smaller file, or split it elsewhere first.`, 7000);
      } else {
        toast('error', `Could not open "${file.name}". It may not be a valid PDF.`);
      }
    }
  }
}

/* ---------------------------------- image import ------------------------------- */

const imageAdapter = createBrowserImageAdapter();
let imageSettings = { mode: 'original', fallbackDpi: 96, series: 'iso-a', size: 'A4', orientation: 'auto', margin: 0 };
let imageDialog = null; // { files, resolve, busy }

function fillPaperSizes(seriesId, selectedId) {
  const series = PAPER_SERIES.find((x) => x.id === seriesId) || PAPER_SERIES[0];
  imgPaper.innerHTML = '';
  series.sizes.forEach((size) => {
    const opt = document.createElement('option');
    opt.value = size.id;
    opt.textContent = size.label;
    imgPaper.appendChild(opt);
  });
  const fallback = series.sizes.find((x) => x.id === 'A4' || x.id === 'Letter' || x.id === 'JIS B5' || x.id === 'C5') || series.sizes[0];
  imgPaper.value = series.sizes.some((x) => x.id === selectedId) ? selectedId : fallback.id;
}

function initImageDialog() {
  imgSeries.innerHTML = '';
  PAPER_SERIES.forEach((series) => {
    const opt = document.createElement('option');
    opt.value = series.id;
    opt.textContent = series.label;
    imgSeries.appendChild(opt);
  });
  imgSeries.addEventListener('change', () => fillPaperSizes(imgSeries.value, null));
  document.querySelectorAll('input[name="imgMode"]').forEach((radio) => radio.addEventListener('change', syncImageMode));
  fillPaperSizes('iso-a', 'A4');
}

function currentImageMode() {
  const checked = document.querySelector('input[name="imgMode"]:checked');
  return checked ? checked.value : 'original';
}

function syncImageMode() {
  const mode = currentImageMode();
  imgModeOriginalOpt.classList.toggle('active', mode === 'original');
  imgModeFitOpt.classList.toggle('active', mode === 'fit');
  imgOriginalFields.classList.toggle('open', mode === 'original');
  imgFitFields.classList.toggle('open', mode === 'fit');
}

function readImageSettings() {
  const dpi = Number(imgFallbackDpi.value);
  return {
    mode: currentImageMode(),
    fallbackDpi: dpi >= 10 && dpi <= 2400 ? dpi : 96,
    series: imgSeries.value,
    size: imgPaper.value,
    paper: findPaper(imgSeries.value, imgPaper.value),
    orientation: imgOrientation.value,
    marginMm: Number(imgMargin.value) || 0,
    margin: Number(imgMargin.value) || 0,
  };
}

function imageNoteFor(files) {
  const exts = files.map((f) => (f.name.split('.').pop() || '').toLowerCase());
  const has = (list) => exts.some((e) => list.includes(e));
  const notes = [];
  if (has(['heic', 'heif', 'hif'])) notes.push('HEIC photos are stored without any loss, so their pages are much larger than the original files. Use Compress images when saving to shrink them.');
  if (has(['cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'dng', 'orf', 'rw2', 'raw', 'rwl', 'pef', 'raf', 'srw', '3fr', 'erf', 'kdc', 'mrw', 'mef', 'mos', 'iiq', 'x3f', 'dcr', 'fff', 'cap'])) {
    notes.push('Camera RAW files cannot be developed in a browser, so the largest JPEG preview stored inside each file is used.');
  }
  if (has(['gif'])) notes.push('Animated GIFs use their first frame.');
  if (has(['tif', 'tiff'])) notes.push('Each page of a multi-page TIFF becomes a page.');
  return notes.join(' ');
}

function setImageBusy(busy) {
  if (imageDialog) imageDialog.busy = busy;
  imageProgress.style.display = busy ? 'flex' : 'none';
  imageConfirmBtn.disabled = busy;
  imageCancelBtn.disabled = busy;
}

function showImageDialog(files) {
  return new Promise((resolve) => {
    imageDialog = { files, resolve, busy: false };
    imageModalSub.textContent = files.length === 1
      ? `"${files[0].name}" will become one page.`
      : `${files.length} images will become pages in a new file.`;
    document.querySelectorAll('input[name="imgMode"]').forEach((r) => { r.checked = r.value === imageSettings.mode; });
    imgFallbackDpi.value = String(imageSettings.fallbackDpi);
    imgSeries.value = imageSettings.series;
    fillPaperSizes(imageSettings.series, imageSettings.size);
    imgOrientation.value = imageSettings.orientation;
    imgMargin.value = String(imageSettings.margin);
    syncImageMode();
    imgNote.textContent = imageNoteFor(files);
    imageProgressText.textContent = 'Converting…';
    setImageBusy(false);
    openModal(imageModal);
  });
}

function cancelImageDialog() {
  if (!imageDialog || imageDialog.busy) return;
  const { resolve } = imageDialog;
  imageDialog = null;
  closeModal(imageModal);
  resolve(null);
}

imageCancelBtn.addEventListener('click', cancelImageDialog);
imageModal.addEventListener('click', (e) => { if (e.target === imageModal) cancelImageDialog(); });

imageConfirmBtn.addEventListener('click', async () => {
  if (!imageDialog || imageDialog.busy) return;
  const { files, resolve } = imageDialog;
  const settings = readImageSettings();
  imageSettings = { mode: settings.mode, fallbackDpi: settings.fallbackDpi, series: settings.series, size: settings.size, orientation: settings.orientation, margin: settings.margin };
  setImageBusy(true);
  await new Promise((r) => setTimeout(r, 30));
  let result = null;
  try {
    const out = await imagesToPdf(PDFLib, files, settings, imageAdapter, (p) => {
      imageProgressText.textContent = p.name ? `Converting ${p.done + 1} of ${p.total}: ${p.name}` : 'Finishing…';
    });
    out.failures.slice(0, 4).forEach((f) => toast('error', `Could not add "${f.name}": ${f.reason}.`, 7000));
    if (out.failures.length > 4) toast('error', `${out.failures.length - 4} more images could not be added.`, 7000);
    out.notes.forEach((n) => toast('info', n, 7000));
    if (out.pages > 0) {
      const base = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : `Images (${files.length})`;
      result = { doc: out.doc, pages: out.pages, name: `${base}.pdf` };
    }
  } catch (err) {
    console.error(err);
    toast('error', 'The images could not be converted. They may be too large for this browser tab.', 7000);
  }
  imageDialog.busy = false;
  imageDialog = null;
  setImageBusy(false);
  closeModal(imageModal);
  resolve(result);
});

function removeDoc(docId) {
  const doc = state.docs.get(docId);
  const removedUids = new Set(state.pages.filter((p) => p.docId === docId).map((p) => p.uid));
  state.pages = state.pages.filter((p) => p.docId !== docId);
  removedUids.forEach((u) => state.selection.delete(u));
  state.groups.forEach((g) => removedUids.forEach((u) => g.pageUids.delete(u)));
  if (doc && doc.pdfjsDoc && doc.pdfjsDoc.destroy) { try { doc.pdfjsDoc.destroy(); } catch (e) {} }
  renderQueue = renderQueue.filter((job) => job.docId !== docId);
  const prefix = `${docId}:`;
  Array.from(thumbCache.keys()).forEach((key) => {
    if (!key.startsWith(prefix)) return;
    const url = thumbCache.get(key);
    if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
    thumbCache.delete(key);
  });
  state.docs.delete(docId);
  if (state.docs.size === 0) showEmpty();
  renderAll();
  if (doc) toast('success', `Removed "${doc.name}"`);
}

fileInput.addEventListener('change', () => {
  const files = Array.from(fileInput.files);
  const insertAt = pendingInsertIndex;
  pendingInsertIndex = null;
  fileInput.value = '';
  if (files.length) addFiles(files, insertAt);
});

/* ---------------------------------- thumbnails ------------------------------ */

function queueThumbnails(entry) {
  entry.pendingThumbCount = entry.pageCount;
  for (let i = 0; i < entry.pageCount; i++) {
    renderQueue.push({ docId: entry.id, srcIndex: i, entry });
  }
  pumpRenderQueue();
}

function pumpRenderQueue() {
  while (activeRenders < MAX_CONCURRENT_RENDERS && renderQueue.length) {
    const job = renderQueue.shift();
    activeRenders++;
    renderOneThumb(job).finally(() => { activeRenders--; pumpRenderQueue(); });
  }
}

function canvasToObjectURL(canvas) {
  // A blob URL keeps the image data out of JS string memory (unlike a base64
  // data URL, which sits in the heap as long as anything references it) and so is
  // meaningfully lighter for documents with a lot of pages.
  return new Promise((resolve) => {
    if (canvas.toBlob) {
      canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : null), 'image/png');
    } else {
      try { resolve(canvas.toDataURL('image/png')); } catch (e) { resolve(null); }
    }
  });
}

async function renderOneThumb({ docId, srcIndex, entry }) {
  const key = `${docId}:${srcIndex}`;
  if (thumbCache.has(key)) {
    paintThumb(key);
  } else if (!entry.pdfjsDoc) {
    thumbCache.set(key, null);
    paintThumb(key);
  } else {
    try {
      const page = await entry.pdfjsDoc.getPage(srcIndex + 1);
      const baseViewport = page.getViewport({ scale: 1 });
      // Smaller thumbnails for very long documents keep memory and render
      // time down; still sharp enough for a grid thumbnail.
      const targetWidth = entry.pageCount > 80 ? 220 : 320;
      const scale = targetWidth / baseViewport.width;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;
      const url = await canvasToObjectURL(canvas);
      thumbCache.set(key, url);
      if (page.cleanup) { try { page.cleanup(); } catch (e) {} }
    } catch (err) {
      console.error('Thumbnail render failed', err);
      thumbCache.set(key, null);
    }
    paintThumb(key);
  }

  entry.pendingThumbCount--;
  if (entry.pendingThumbCount <= 0 && entry.pdfjsDoc) {
    // All thumbnails for this document are cached, so the pdf.js-side parse
    // is not needed again (it was only ever used for rendering previews). Free it
    // free it now rather than holding it for the rest of the session.
    try { entry.pdfjsDoc.destroy(); } catch (e) {}
    entry.pdfjsDoc = null;
  }
}

function fillThumbContent(wrap, key, rotation) {
  wrap.innerHTML = '';
  if (thumbCache.has(key)) {
    const url = thumbCache.get(key);
    if (url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.draggable = false;
      if (rotation) img.style.transform = `rotate(${rotation}deg)`;
      wrap.appendChild(img);
    } else {
      const span = document.createElement('span');
      span.style.cssText = 'color:var(--ink-faint);font-size:10.5px;padding:8px;text-align:center';
      span.textContent = 'Preview unavailable';
      wrap.appendChild(span);
    }
  } else {
    const sk = document.createElement('div');
    sk.className = 'skeleton';
    wrap.appendChild(sk);
  }
}

function paintThumb(key) {
  pageGrid.querySelectorAll(`.thumb-wrap[data-thumb-key="${key}"]`).forEach((wrap) => {
    fillThumbContent(wrap, key, Number(wrap.dataset.rotation || 0));
  });
  document.querySelectorAll(`.group-thumb[data-thumb-key="${key}"]`).forEach((gt) => {
    const url = thumbCache.get(key);
    if (url) {
      gt.innerHTML = '';
      const img = document.createElement('img');
      img.src = url; img.alt = '';
      gt.appendChild(img);
      const rm = gt._removeBtn;
      if (rm) gt.appendChild(rm);
    }
  });
}

/* ---------------------------------- render: file tabs ------------------------ */

function renderFileTabs() {
  fileTabs.innerHTML = '';
  state.docs.forEach((doc) => {
    const tab = document.createElement('div');
    tab.className = 'file-tab';
    const sw = document.createElement('span'); sw.className = 'swatch'; sw.style.background = doc.color;
    const name = document.createElement('span'); name.className = 'name'; name.textContent = doc.name; name.title = doc.name;
    const remaining = state.pages.filter((p) => p.docId === doc.id).length;
    const count = document.createElement('span'); count.className = 'count mono'; count.textContent = pagesLabel(remaining);
    const rm = document.createElement('button');
    rm.type = 'button'; rm.setAttribute('aria-label', `Remove ${doc.name}`); rm.innerHTML = X_SMALL_SVG;
    rm.addEventListener('click', () => removeDoc(doc.id));
    tab.append(sw, name, count, rm);
    fileTabs.appendChild(tab);
  });
  const addChip = document.createElement('button');
  addChip.type = 'button'; addChip.className = 'file-tab-add'; addChip.setAttribute('aria-label', 'Add more files');
  addChip.innerHTML = PLUS_SVG;
  addChip.addEventListener('click', () => { pendingInsertIndex = null; fileInput.click(); });
  fileTabs.appendChild(addChip);
}

function renderToolbarSummary() {
  const pages = state.pages.length;
  const files = state.docs.size;
  toolbarSummary.innerHTML = '';
  const b1 = document.createElement('b'); b1.textContent = String(pages);
  const b2 = document.createElement('b'); b2.textContent = String(files);
  toolbarSummary.append(
    b1,
    document.createTextNode(pages === 1 ? ' page from ' : ' pages from '),
    b2,
    document.createTextNode(files === 1 ? ' file' : ' files')
  );
}

/* ---------------------------------- render: page grid ------------------------ */

let insertCaret = null;

function renderGrid() {
  pageGrid.innerHTML = '';
  state.pages.forEach((pg, i) => {
    const doc = state.docs.get(pg.docId);
    const key = `${pg.docId}:${pg.srcIndex}`;

    const card = document.createElement('div');
    card.className = 'page-card' + (state.selection.has(pg.uid) ? ' selected' : '');
    card.dataset.uid = pg.uid;
    card.draggable = true;
    card.setAttribute('role', 'listitem');
    card.setAttribute('aria-selected', state.selection.has(pg.uid) ? 'true' : 'false');
    card.tabIndex = 0;

    const wrap = document.createElement('div');
    wrap.className = 'thumb-wrap';
    wrap.dataset.thumbKey = key;
    wrap.dataset.rotation = String(pg.rotation || 0);
    fillThumbContent(wrap, key, pg.rotation);
    card.appendChild(wrap);

    const sourceTab = document.createElement('div');
    sourceTab.className = 'source-tab';
    sourceTab.style.background = doc ? doc.color : 'var(--border-strong)';
    if (doc) sourceTab.title = doc.name;
    card.appendChild(sourceTab);

    const checkbox = document.createElement('div');
    checkbox.className = 'checkbox';
    checkbox.innerHTML = CHECK_SVG;
    card.appendChild(checkbox);

    const cropMarks = document.createElement('div');
    cropMarks.className = 'crop-marks';
    cropMarks.innerHTML = '<span class="cm-tl"></span><span class="cm-tr"></span><span class="cm-bl"></span><span class="cm-br"></span>';
    card.appendChild(cropMarks);

    const pageNum = document.createElement('div');
    pageNum.className = 'page-num mono';
    pageNum.textContent = String(i + 1);
    card.appendChild(pageNum);

    const rotBtn = document.createElement('button');
    rotBtn.className = 'rotate-btn'; rotBtn.type = 'button';
    rotBtn.setAttribute('aria-label', 'Rotate this page 90 degrees');
    rotBtn.innerHTML = ROTATE_SVG;
    card.appendChild(rotBtn);

    pageGrid.appendChild(card);
  });

  if (!insertCaret) {
    insertCaret = document.createElement('div');
    insertCaret.className = 'insert-caret';
    gridScroll.appendChild(insertCaret);
  }
}

function syncSelectionClasses() {
  pageGrid.querySelectorAll('.page-card').forEach((card) => {
    const sel = state.selection.has(card.dataset.uid);
    card.classList.toggle('selected', sel);
    card.setAttribute('aria-selected', sel ? 'true' : 'false');
  });
}

function rotatePages(uids) {
  uids.forEach((uid_) => {
    const pg = state.pages.find((p) => p.uid === uid_);
    if (pg) pg.rotation = ((pg.rotation || 0) + 90) % 360;
  });
  uids.forEach((uid_) => {
    const card = pageGrid.querySelector(`.page-card[data-uid="${uid_}"]`);
    if (!card) return;
    const wrap = card.querySelector('.thumb-wrap');
    const pg = state.pages.find((p) => p.uid === uid_);
    if (!wrap || !pg) return;
    wrap.dataset.rotation = String(pg.rotation);
    const img = wrap.querySelector('img');
    if (img) img.style.transform = pg.rotation ? `rotate(${pg.rotation}deg)` : '';
  });
}

/* ---------------------------------- selection -------------------------------- */

function selectRange(a, b) {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  state.selection.clear();
  for (let i = lo; i <= hi; i++) state.selection.add(state.pages[i].uid);
}

function clearSelection() {
  state.selection.clear();
  syncSelectionClasses();
  renderSelectionTray();
}

pageGrid.addEventListener('click', (e) => {
  const rotBtn = e.target.closest('.rotate-btn');
  const card = e.target.closest('.page-card');
  if (!card) return;
  const uid_ = card.dataset.uid;
  if (rotBtn) { rotatePages([uid_]); return; }

  const idx = state.pages.findIndex((p) => p.uid === uid_);
  if (e.shiftKey && state.selectionAnchor != null) {
    selectRange(state.selectionAnchor, idx);
  } else if (e.metaKey || e.ctrlKey) {
    if (state.selection.has(uid_)) state.selection.delete(uid_); else state.selection.add(uid_);
    state.selectionAnchor = idx;
  } else {
    if (state.selection.has(uid_) && state.selection.size === 1) {
      state.selection.delete(uid_);
    } else {
      state.selection.clear();
      state.selection.add(uid_);
    }
    state.selectionAnchor = idx;
  }
  syncSelectionClasses();
  renderSelectionTray();
});

pageGrid.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest('.page-card');
  if (!card) return;
  e.preventDefault();
  const uid_ = card.dataset.uid;
  if (state.selection.has(uid_)) state.selection.delete(uid_); else state.selection.add(uid_);
  syncSelectionClasses();
  renderSelectionTray();
});

function isTypingTarget(el) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

document.addEventListener('keydown', (e) => {
  if (isTypingTarget(document.activeElement)) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && state.selection.size) {
    e.preventDefault();
    deleteSelected();
  } else if (e.key === 'Escape') {
    if (contextMenu.classList.contains('open')) closeContextMenu();
    else if (isAnyModalOpen()) closeAllModals();
    else if (state.selection.size) clearSelection();
  } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && state.pages.length) {
    e.preventDefault();
    state.selection = new Set(state.pages.map((p) => p.uid));
    syncSelectionClasses();
    renderSelectionTray();
  }
});

/* ---------------------------------- page actions ------------------------------ */

function deleteSelected() {
  const n = state.selection.size;
  if (!n) return;
  state.pages = state.pages.filter((p) => !state.selection.has(p.uid));
  state.groups.forEach((g) => state.selection.forEach((u) => g.pageUids.delete(u)));
  state.selection.clear();
  renderAll();
  toast('success', `Deleted ${n} ${n === 1 ? 'page' : 'pages'}`);
}

function duplicateSpecific(uids) {
  const set = new Set(uids);
  const newPages = [];
  const newUids = [];
  state.pages.forEach((p) => {
    newPages.push(p);
    if (set.has(p.uid)) {
      const copy = { uid: uid(), docId: p.docId, srcIndex: p.srcIndex, rotation: p.rotation };
      newPages.push(copy);
      newUids.push(copy.uid);
    }
  });
  state.pages = newPages;
  state.selection = new Set(newUids);
  renderAll();
  toast('success', uids.length === 1 ? 'Page duplicated' : `Duplicated ${uids.length} pages`);
}
function duplicateSelected() {
  if (!state.selection.size) return;
  duplicateSpecific(Array.from(state.selection));
}

function extractSelectedAsPdf() {
  if (!state.selection.size) return;
  openExportModal({ type: 'selection' });
}

/* ---------------------------------- reordering / drag & drop ------------------- */

function computeDropIndex(clientX, clientY) {
  const rects = Array.from(pageGrid.querySelectorAll('.page-card'), (c) => c.getBoundingClientRect());
  return dropIndexFromRects(rects, clientX, clientY);
}

function showCaretAt(idx) {
  const cards = Array.from(pageGrid.querySelectorAll('.page-card'));
  if (!cards.length || !insertCaret) { hideCaret(); return; }
  const scrollRect = gridScroll.getBoundingClientRect();
  let refRect, side;
  if (idx < cards.length) { refRect = cards[idx].getBoundingClientRect(); side = 'left'; }
  else { refRect = cards[cards.length - 1].getBoundingClientRect(); side = 'right'; }
  const x = (side === 'left' ? refRect.left : refRect.right) - scrollRect.left + gridScroll.scrollLeft;
  const top = refRect.top - scrollRect.top + gridScroll.scrollTop;
  insertCaret.style.left = (x - 1.5) + 'px';
  insertCaret.style.top = top + 'px';
  insertCaret.style.height = refRect.height + 'px';
  insertCaret.classList.add('active');
}
function hideCaret() { if (insertCaret) insertCaret.classList.remove('active'); }

function reorderPages(draggedUids, dropIndexInCurrentOrder) {
  state.pages = reorderList(state.pages, draggedUids, dropIndexInCurrentOrder);
  renderGrid();
  renderToolbarSummary();
}

// Scrolls the page while a drag is held near the top or bottom of the visible
// area. The edges account for the pinned header and the action bar.
const workspaceHeaderEl = document.querySelector('.workspace-header');
const autoScroller = createAutoScroller({
  getEdges: () => ({
    topEdge: workspaceHeaderEl ? workspaceHeaderEl.getBoundingClientRect().bottom : 0,
    bottomEdge: window.innerHeight - (selectionTray.classList.contains('visible') ? selectionTray.offsetHeight : 0),
  }),
  scrollBy: (dy) => window.scrollBy(0, dy),
  onScroll: (p) => { if (dragState) showCaretAt(computeDropIndex(p.x, p.y)); },
});

function endInternalDrag() {
  autoScroller.stop();
  hideCaret();
  pageGrid.querySelectorAll('.page-card.dragging').forEach((c) => c.classList.remove('dragging'));
  dragState = null;
}

pageGrid.addEventListener('dragstart', (e) => {
  const card = e.target.closest('.page-card');
  if (!card) return;
  const uid_ = card.dataset.uid;
  // Dragging a selected page moves the whole selection; dragging any other
  // page moves just that one. The pages move in their current page order.
  const picked = state.selection.has(uid_) ? state.selection : new Set([uid_]);
  const uids = state.pages.filter((p) => picked.has(p.uid)).map((p) => p.uid);
  dragState = { uids };
  e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setData('text/plain', 'reorder'); } catch (err) {}
  const cards = uids.map((u) => pageGrid.querySelector(`.page-card[data-uid="${u}"]`)).filter(Boolean);
  if (uids.length > 1 && e.dataTransfer.setDragImage) {
    const ghost = buildDragGhost(document, cards, uids.length);
    document.body.appendChild(ghost);
    try { e.dataTransfer.setDragImage(ghost, 40, 50); } catch (err) {}
    setTimeout(() => ghost.remove(), 0);
  }
  requestAnimationFrame(() => cards.forEach((c) => c.classList.add('dragging')));
  autoScroller.update(e.clientX, e.clientY);
});
pageGrid.addEventListener('dragend', endInternalDrag);
pageGrid.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = dragState ? 'move' : 'copy';
  showCaretAt(computeDropIndex(e.clientX, e.clientY));
});
pageGrid.addEventListener('dragleave', (e) => {
  if (e.target === pageGrid) hideCaret();
});
pageGrid.addEventListener('drop', (e) => {
  e.preventDefault();
  e.stopPropagation();
  const idx = computeDropIndex(e.clientX, e.clientY);
  hideCaret();
  autoScroller.stop();
  if (dragState) {
    const uids = dragState.uids;
    dragState = null;
    reorderPages(uids, idx);
  } else if (e.dataTransfer.files && e.dataTransfer.files.length) {
    addFiles(e.dataTransfer.files, idx);
  }
});

/* ---------------------------------- context menu -------------------------------- */

function promptInsertAt(refUid, position) {
  const idx = state.pages.findIndex((p) => p.uid === refUid);
  pendingInsertIndex = position === 'before' ? idx : idx + 1;
  fileInput.click();
}

function openContextMenu(uid_, x, y) {
  contextMenu.innerHTML = '';
  const items = [
    { label: 'Insert PDF before this page', icon: PLUS_SVG, action: () => promptInsertAt(uid_, 'before') },
    { label: 'Insert PDF after this page', icon: PLUS_SVG, action: () => promptInsertAt(uid_, 'after') },
    null,
    { label: 'Duplicate page', icon: DUP_SVG, action: () => duplicateSpecific([uid_]) },
    { label: 'Rotate 90°', icon: ROTATE_SVG, action: () => rotatePages([uid_]) },
    { label: 'Extract this page', icon: EXTRACT_SVG, action: () => {
        state.selection = new Set([uid_]);
        syncSelectionClasses();
        renderSelectionTray();
        openExportModal({ type: 'selection' });
      } },
    null,
    { label: 'Delete page', icon: TRASH_SVG, danger: true, action: () => {
        state.selection = new Set([uid_]);
        deleteSelected();
      } },
  ];
  items.forEach((item) => {
    if (item === null) { contextMenu.appendChild(document.createElement('hr')); return; }
    const btn = document.createElement('button');
    btn.type = 'button';
    if (item.danger) btn.classList.add('danger');
    btn.innerHTML = item.icon;
    const span = document.createElement('span'); span.textContent = item.label;
    btn.appendChild(span);
    btn.addEventListener('click', () => { closeContextMenu(); item.action(); });
    contextMenu.appendChild(btn);
  });
  contextMenu.style.left = '-9999px';
  contextMenu.style.top = '-9999px';
  contextMenu.classList.add('open');
  requestAnimationFrame(() => {
    const rect = contextMenu.getBoundingClientRect();
    let left = x, top = y;
    if (left + rect.width > window.innerWidth - 8) left = window.innerWidth - rect.width - 8;
    if (top + rect.height > window.innerHeight - 8) top = window.innerHeight - rect.height - 8;
    contextMenu.style.left = Math.max(8, left) + 'px';
    contextMenu.style.top = Math.max(8, top) + 'px';
  });
}
function closeContextMenu() { contextMenu.classList.remove('open'); }
document.addEventListener('click', (e) => { if (!contextMenu.contains(e.target)) closeContextMenu(); });
pageGrid.addEventListener('contextmenu', (e) => {
  const card = e.target.closest('.page-card');
  if (!card) return;
  e.preventDefault();
  openContextMenu(card.dataset.uid, e.clientX, e.clientY);
});

let longPressTimer = null;
pageGrid.addEventListener('touchstart', (e) => {
  const card = e.target.closest('.page-card');
  if (!card) return;
  const touch = e.touches[0];
  longPressTimer = setTimeout(() => {
    openContextMenu(card.dataset.uid, touch.clientX, touch.clientY);
  }, 550);
}, { passive: true });
['touchend', 'touchmove', 'touchcancel'].forEach((evt) => {
  pageGrid.addEventListener(evt, () => { if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; } }, { passive: true });
});

/* ---------------------------------- groups -------------------------------------- */

function initColorPicker(activeIndex) {
  groupColorPicker.innerHTML = '';
  GROUP_COLORS.forEach((c, i) => {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'color-swatch' + (i === activeIndex ? ' active' : '');
    sw.style.background = c;
    sw.setAttribute('aria-label', `Colour ${i + 1}`);
    sw.addEventListener('click', () => {
      selectedGroupColor = c;
      groupColorPicker.querySelectorAll('.color-swatch').forEach((x) => x.classList.remove('active'));
      sw.classList.add('active');
    });
    groupColorPicker.appendChild(sw);
  });
}

function openGroupModal() {
  const idx = state.groups.length % GROUP_COLORS.length;
  selectedGroupColor = GROUP_COLORS[idx];
  groupNameInput.value = `Group ${state.groups.length + 1}`;
  initColorPicker(idx);
  openModal(groupModal);
  setTimeout(() => { groupNameInput.focus(); groupNameInput.select(); }, 50);
}
groupCancelBtn.addEventListener('click', () => closeModal(groupModal));
groupNameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') groupCreateBtn.click(); });

groupCreateBtn.addEventListener('click', () => {
  const name = groupNameInput.value.trim() || `Group ${state.groups.length + 1}`;
  const g = { id: uid(), name, color: selectedGroupColor, pageUids: new Set(state.selection) };
  state.groups.push(g);
  closeModal(groupModal);
  renderGroupsPanel();
  openGroupsSheet();
  toast('success', `Created "${name}"`);
});

function deleteGroup(id) {
  const g = state.groups.find((x) => x.id === id);
  state.groups = state.groups.filter((x) => x.id !== id);
  renderGroupsPanel();
  if (g) toast('success', `Deleted "${g.name}"`);
}

function addSelectionToGroup(groupId) {
  const g = state.groups.find((x) => x.id === groupId);
  if (!g || state.selection.size === 0) return;
  state.selection.forEach((u) => g.pageUids.add(u));
  toast('success', `Added to "${g.name}"`);
  renderGroupsPanel();
}

function renderGroupsPanel() {
  groupsCountBadge.textContent = state.groups.length ? String(state.groups.length) : '';
  groupsList.innerHTML = '';
  if (state.groups.length === 0) {
    const p = document.createElement('div');
    p.className = 'groups-empty';
    p.textContent = 'No groups yet. Select pages below and choose "Add to group" to start one.';
    groupsList.appendChild(p);
  } else {
    state.groups.forEach((g) => {
      const card = document.createElement('div');
      card.className = 'group-card';

      const head = document.createElement('div');
      head.className = 'group-head';
      const sw = document.createElement('span'); sw.className = 'swatch'; sw.style.background = g.color;
      const nameInput = document.createElement('input');
      nameInput.className = 'name-edit';
      nameInput.value = g.name;
      nameInput.setAttribute('aria-label', 'Group name');
      nameInput.addEventListener('change', () => { g.name = nameInput.value.trim() || g.name; });
      const count = document.createElement('span'); count.className = 'count mono'; count.textContent = pagesLabel(g.pageUids.size);
      const delBtn = document.createElement('button');
      delBtn.className = 'btn-icon'; delBtn.type = 'button';
      delBtn.setAttribute('aria-label', `Delete group ${g.name}`);
      delBtn.innerHTML = TRASH_SMALL_SVG;
      delBtn.addEventListener('click', () => deleteGroup(g.id));
      head.append(sw, nameInput, count, delBtn);
      card.appendChild(head);

      const thumbs = document.createElement('div');
      thumbs.className = 'group-thumbs';
      const groupPages = state.pages.filter((p) => g.pageUids.has(p.uid));
      if (groupPages.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'color:var(--ink-faint);font-size:12.5px;padding:4px 0';
        empty.textContent = 'Empty. Select pages and add them here.';
        thumbs.appendChild(empty);
      } else {
        groupPages.forEach((pg) => {
          const key = `${pg.docId}:${pg.srcIndex}`;
          const gt = document.createElement('div');
          gt.className = 'group-thumb';
          gt.dataset.thumbKey = key;
          const url = thumbCache.get(key);
          if (url) {
            const img = document.createElement('img'); img.src = url; img.alt = '';
            gt.appendChild(img);
          }
          const rm = document.createElement('button');
          rm.type = 'button'; rm.setAttribute('aria-label', 'Remove from group'); rm.textContent = '×';
          rm.addEventListener('click', () => { g.pageUids.delete(pg.uid); renderGroupsPanel(); });
          gt.appendChild(rm);
          gt._removeBtn = rm;
          thumbs.appendChild(gt);
        });
      }
      card.appendChild(thumbs);

      const actions = document.createElement('div');
      actions.className = 'group-actions';
      const gSaveBtn = document.createElement('button');
      gSaveBtn.className = 'btn btn-secondary btn-sm'; gSaveBtn.type = 'button';
      gSaveBtn.textContent = 'Save as PDF';
      gSaveBtn.disabled = g.pageUids.size === 0;
      gSaveBtn.addEventListener('click', () => openExportModal({ type: 'group', groupId: g.id }));
      actions.appendChild(gSaveBtn);
      card.appendChild(actions);

      groupsList.appendChild(card);
    });
  }
}

function openGroupsSheet() {
  openModal(groupsSheetOverlay);
  groupsToggleBtn.setAttribute('aria-expanded', 'true');
}
function closeGroupsSheet() {
  closeModal(groupsSheetOverlay);
  groupsToggleBtn.setAttribute('aria-expanded', 'false');
}
groupsToggleBtn.addEventListener('click', () => openGroupsSheet());
groupsSheetCloseBtn.addEventListener('click', () => closeGroupsSheet());
groupsSheetOverlay.addEventListener('click', (e) => { if (e.target === groupsSheetOverlay) closeGroupsSheet(); });
newGroupBtn.addEventListener('click', () => openGroupModal());

function renderGroupDropdownMenu() {
  groupDropdownMenu.innerHTML = '';
  if (state.groups.length === 0) {
    const p = document.createElement('div');
    p.style.cssText = 'padding:8px 10px;color:var(--ink-faint);font-size:12.5px';
    p.textContent = 'No groups yet';
    groupDropdownMenu.appendChild(p);
  } else {
    state.groups.forEach((g) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const sw = document.createElement('span'); sw.className = 'swatch'; sw.style.background = g.color;
      const label = document.createElement('span'); label.textContent = g.name;
      btn.append(sw, label);
      btn.addEventListener('click', () => { addSelectionToGroup(g.id); closeGroupDropdown(); });
      groupDropdownMenu.appendChild(btn);
    });
  }
  groupDropdownMenu.appendChild(document.createElement('hr'));
  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.innerHTML = PLUS_SVG;
  const newLabel = document.createElement('span'); newLabel.textContent = 'New group…';
  newBtn.appendChild(newLabel);
  newBtn.addEventListener('click', () => { closeGroupDropdown(); openGroupModal(); });
  groupDropdownMenu.appendChild(newBtn);
}
function toggleGroupDropdown() {
  const open = !groupDropdownMenu.classList.contains('open');
  if (open) renderGroupDropdownMenu();
  groupDropdownMenu.classList.toggle('open', open);
}
function closeGroupDropdown() { groupDropdownMenu.classList.remove('open'); }
addToGroupBtn.addEventListener('click', () => toggleGroupDropdown());
document.addEventListener('click', (e) => { if (!groupDropdown.contains(e.target)) closeGroupDropdown(); });

/* ---------------------------------- selection tray ------------------------------- */

function renderSelectionTray() {
  const n = state.selection.size;
  selCount.textContent = String(n);
  selNoun.textContent = n === 1 ? 'page' : 'pages';
  selectionTray.classList.toggle('visible', n > 0);
  appEl.classList.toggle('tray-open', n > 0);
}
dupBtn.addEventListener('click', () => duplicateSelected());
rotateBtn.addEventListener('click', () => rotatePages(Array.from(state.selection)));
extractBtn.addEventListener('click', () => extractSelectedAsPdf());
deleteBtn.addEventListener('click', () => deleteSelected());
clearSelBtn.addEventListener('click', () => clearSelection());

/* ---------------------------------- range select --------------------------------- */

rangeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const spec = rangeInput.value.trim();
  if (!spec) return;
  const total = state.pages.length;
  const indices = new Set();
  spec.split(',').forEach((part) => {
    part = part.trim();
    if (!part) return;
    const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      let a = parseInt(m[1], 10), b = parseInt(m[2], 10);
      if (a > b) { const t = a; a = b; b = t; }
      for (let i = a; i <= b; i++) if (i >= 1 && i <= total) indices.add(i - 1);
    } else if (/^\d+$/.test(part)) {
      const i = parseInt(part, 10);
      if (i >= 1 && i <= total) indices.add(i - 1);
    }
  });
  if (indices.size === 0) { toast('error', 'No matching pages. Try something like 1-3, 7.'); return; }
  state.selection = new Set(Array.from(indices).map((i) => state.pages[i].uid));
  syncSelectionClasses();
  renderSelectionTray();
  const firstIdx = Math.min(...indices);
  const firstUid = state.pages[firstIdx].uid;
  const el = pageGrid.querySelector(`.page-card[data-uid="${firstUid}"]`);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

/* ---------------------------------- watermark -------------------------------------- */

const PREVIEW_PAGE_HEIGHT_PT = 792; // treat the preview page as US-Letter-ish for scaling
const PREVIEW_PAGE_HEIGHT_PX = 217; // matches .wm-preview-page height in styles.css
const fontBytesCache = new Map(); // font id -> ArrayBuffer

function populateFontSelect() {
  const groups = new Map();
  WATERMARK_FONTS.forEach((f) => {
    if (!groups.has(f.category)) groups.set(f.category, []);
    groups.get(f.category).push(f);
  });
  wmFont.innerHTML = '';
  groups.forEach((fonts, category) => {
    const og = document.createElement('optgroup');
    og.label = category;
    fonts.forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f.label;
      og.appendChild(opt);
    });
    wmFont.appendChild(og);
  });
  wmFont.value = 'oswald';
}

function hexToRgb01(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  if (!m) return { r: 0.55, g: 0.55, b: 0.55 };
  return { r: parseInt(m[1], 16) / 255, g: parseInt(m[2], 16) / 255, b: parseInt(m[3], 16) / 255 };
}

async function getFontBytes(fontId) {
  if (fontBytesCache.has(fontId)) return fontBytesCache.get(fontId);
  const def = WATERMARK_FONTS.find((f) => f.id === fontId);
  if (!def) throw new Error('Unknown watermark font');
  const res = await fetch(def.file);
  if (!res.ok) throw new Error(`Could not load font file for "${def.label}"`);
  const buf = await res.arrayBuffer();
  fontBytesCache.set(fontId, buf);
  return buf;
}

function updateWmPreview() {
  const def = WATERMARK_FONTS.find((f) => f.id === wmFont.value) || WATERMARK_FONTS[0];
  const angle = Number(wmAngle.value);
  const size = Number(wmSize.value);
  const transparency = Number(wmTransparency.value);

  wmAngleVal.textContent = String(angle);
  wmSizeVal.textContent = String(size);
  wmTransparencyVal.textContent = String(transparency);

  wmPreviewText.textContent = wmText.value.trim() || 'CONFIDENTIAL';
  wmPreviewText.style.fontFamily = `'${def.family}', var(--font-ui)`;
  wmPreviewText.style.color = wmColor.value;
  wmPreviewText.style.opacity = String(1 - transparency / 100);
  const scale = PREVIEW_PAGE_HEIGHT_PX / PREVIEW_PAGE_HEIGHT_PT;
  wmPreviewText.style.fontSize = Math.max(6, size * scale) + 'px';
  // CSS rotates clockwise for positive degrees; PDF space rotates counter-
  // clockwise for positive degrees, so the preview uses the negated angle
  // to visually match what will end up in the saved file.
  wmPreviewText.style.transform = `rotate(${-angle}deg)`;
}

[wmText, wmFont, wmColor, wmAngle, wmSize, wmTransparency].forEach((el) => {
  el.addEventListener('input', updateWmPreview);
});
watermarkToggle.addEventListener('change', () => {
  watermarkFields.classList.toggle('open', watermarkToggle.checked);
  if (watermarkToggle.checked) updateWmPreview();
});

function drawWatermarkOnPage(page, font, watermark, colorRgb) {
  const { width, height } = page.getSize();
  const { text, size, angle, opacity } = watermark;
  const rad = (angle * Math.PI) / 180;
  const w = font.widthOfTextAtSize(text, size);
  const h = size;
  const cx = width / 2, cy = height / 2;
  const anchorX = cx - (w / 2) * Math.cos(rad) + (h / 2) * Math.sin(rad);
  const anchorY = cy - (w / 2) * Math.sin(rad) - (h / 2) * Math.cos(rad);
  page.drawText(text, {
    x: anchorX,
    y: anchorY,
    size,
    font,
    color: PDFLib.rgb(colorRgb.r, colorRgb.g, colorRgb.b),
    rotate: PDFLib.degrees(angle),
    opacity,
  });
}

/* ---------------------------------- compression settings ---------------------------- */

function updateCompressUi() {
  const strength = Number(compressStrength.value);
  const { maxSide, quality } = settingsForStrength(strength);
  compressStrengthVal.textContent = String(strength);
  compressLabel.textContent = labelForStrength(strength);
  compressHint.textContent =
    `Pictures larger than ${maxSide.toLocaleString('en-GB')} pixels on their longest side are scaled down, ` +
    `and re-saved at ${Math.round(quality * 100)}% JPEG quality. Only pictures that get clearly smaller are replaced.`;
}
compressStrength.addEventListener('input', updateCompressUi);
compressToggle.addEventListener('change', () => {
  compressFields.classList.toggle('open', compressToggle.checked);
  if (compressToggle.checked) updateCompressUi();
});

/* ---------------------------------- document properties ---------------------------- */

function describeMeta(meta) {
  const creator = meta && meta.creator ? meta.creator : 'not recorded';
  const producer = meta && meta.producer ? meta.producer : 'not recorded';
  return `Application: ${creator}. PDF producer: ${producer}.`;
}

function updateMetaHint() {
  const value = metaSelect.value;
  if (value.startsWith('doc:')) {
    const doc = state.docs.get(value.slice(4));
    metaHint.textContent = describeMeta(doc && doc.meta);
  } else {
    metaHint.textContent = 'Application: PDF Bench. PDF producer: PDF Bench.';
  }
}
metaSelect.addEventListener('change', updateMetaHint);

function buildMetaOptions(pages) {
  metaSelect.innerHTML = '';
  const ids = Array.from(new Set(pages.map((p) => p.docId))).filter((id) => state.docs.has(id));
  let firstWithDetails = null;
  ids.forEach((id) => {
    const doc = state.docs.get(id);
    const hasDetails = !!(doc.meta && (doc.meta.creator || doc.meta.producer));
    if (hasDetails && firstWithDetails === null) firstWithDetails = id;
    const opt = document.createElement('option');
    opt.value = `doc:${id}`;
    opt.textContent = (ids.length > 1 ? `Keep original from ${doc.name}` : 'Keep original') + (hasDetails ? '' : ' (nothing recorded)');
    metaSelect.appendChild(opt);
  });
  const bench = document.createElement('option');
  bench.value = 'bench';
  bench.textContent = 'Set to PDF Bench';
  metaSelect.appendChild(bench);
  metaSelect.value = firstWithDetails !== null ? `doc:${firstWithDetails}` : 'bench';
  updateMetaHint();
}

function applyMetadata(out, choice) {
  if (choice && choice.startsWith('doc:')) {
    const doc = state.docs.get(choice.slice(4));
    if (doc && doc.meta) {
      const info = out.getInfoDict();
      if (doc.meta.creator) out.setCreator(doc.meta.creator); else info.delete(PDFLib.PDFName.of('Creator'));
      if (doc.meta.producer) out.setProducer(doc.meta.producer); else info.delete(PDFLib.PDFName.of('Producer'));
      return;
    }
  }
  out.setCreator('PDF Bench');
  out.setProducer('PDF Bench');
}

/* ---------------------------------- export / save --------------------------------- */

function buildExportPageList(scope) {
  if (scope.type === 'selection') return state.pages.filter((p) => state.selection.has(p.uid));
  if (scope.type === 'group') {
    const g = state.groups.find((x) => x.id === scope.groupId);
    return g ? state.pages.filter((p) => g.pageUids.has(p.uid)) : [];
  }
  return state.pages.slice();
}

function sanitizeFilename(name) {
  return (name || 'document').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'document';
}

function defaultFilenameFor(scope) {
  if (scope.type === 'selection') return 'extracted-pages';
  if (scope.type === 'group') {
    const g = state.groups.find((x) => x.id === scope.groupId);
    return sanitizeFilename(g ? g.name : 'group');
  }
  if (state.docs.size === 1) {
    const only = state.docs.values().next().value;
    return sanitizeFilename(only.name.replace(/\.pdf$/i, ''));
  }
  return 'merged';
}

function buildScopeOptions(activeScope) {
  scopeOptions.innerHTML = '';
  const options = [{ type: 'all', label: 'All pages in workspace', count: state.pages.length }];
  if (state.selection.size) options.push({ type: 'selection', label: 'Selected pages', count: state.selection.size });
  state.groups.forEach((g) => options.push({ type: 'group', groupId: g.id, label: g.name, count: g.pageUids.size }));

  if (options.length <= 1) { scopeOptions.style.display = 'none'; return; }
  scopeOptions.style.display = '';

  options.forEach((opt) => {
    const label = document.createElement('label');
    label.className = 'scope-option';
    const isActive = opt.type === activeScope.type && (opt.type !== 'group' || opt.groupId === activeScope.groupId);
    if (isActive) label.classList.add('active');
    const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'scope'; radio.checked = isActive;
    radio.addEventListener('change', () => {
      currentExportScope = opt.type === 'group' ? { type: 'group', groupId: opt.groupId } : { type: opt.type };
      const pages = buildExportPageList(currentExportScope);
      filenameInput.value = defaultFilenameFor(currentExportScope);
      exportSub.textContent = `${pagesLabel(pages.length)} will be saved.`;
      buildMetaOptions(pages);
      scopeOptions.querySelectorAll('.scope-option').forEach((el) => el.classList.remove('active'));
      label.classList.add('active');
    });
    const span = document.createElement('span'); span.textContent = opt.label;
    const meta = document.createElement('span'); meta.className = 'meta mono'; meta.textContent = pagesLabel(opt.count);
    label.append(radio, span, meta);
    scopeOptions.appendChild(label);
  });
}

function openExportModal(scope) {
  currentExportScope = scope;
  const pages = buildExportPageList(scope);
  buildScopeOptions(scope);
  filenameInput.value = defaultFilenameFor(scope);
  flattenToggle.checked = false;
  compressToggle.checked = false;
  compressFields.classList.remove('open');
  updateCompressUi();
  buildMetaOptions(pages);
  exportProgressText.textContent = 'Preparing your file…';
  protectToggle.checked = false;
  protectFields.classList.remove('open');
  pw1.value = ''; pw2.value = '';
  pwError.classList.remove('show');
  restrictToggle.checked = false;
  securityFields.classList.remove('open');
  ownerPw1.value = ''; ownerPw2.value = '';
  ownerPwError.classList.remove('show');
  permPrinting.value = 'highResolution';
  [permModifying, permDocumentAssembly, permCopying, permContentAccessibility, permAnnotating, permFillingForms].forEach((el) => { el.checked = true; });
  exportProgress.style.display = 'none';
  updateWmPreview();
  exportSub.textContent = pages.length
    ? `${pagesLabel(pages.length)} will be saved.`
    : 'Nothing to save yet. Pick some pages first.';
  openModal(exportModal);
  setTimeout(() => { filenameInput.focus(); filenameInput.select(); }, 50);
}
saveBtn.addEventListener('click', () => openExportModal({ type: 'all' }));
exportCancelBtn.addEventListener('click', () => closeModal(exportModal));

protectToggle.addEventListener('change', () => {
  protectFields.classList.toggle('open', protectToggle.checked);
});
[pw1, pw2].forEach((inp) => inp.addEventListener('input', () => pwError.classList.remove('show')));

restrictToggle.addEventListener('change', () => {
  securityFields.classList.toggle('open', restrictToggle.checked);
});
[ownerPw1, ownerPw2].forEach((inp) => inp.addEventListener('input', () => ownerPwError.classList.remove('show')));

function showPwError(msg) { pwError.textContent = msg; pwError.classList.add('show'); }
function showOwnerPwError(msg) { ownerPwError.textContent = msg; ownerPwError.classList.add('show'); }
function setExportBusy(busy) {
  exportProgress.style.display = busy ? 'flex' : 'none';
  exportConfirmBtn.disabled = busy;
  exportCancelBtn.disabled = busy;
}

async function buildPdfBytes(pageList, { password, watermark, flatten, security, compress, metaChoice, onProgress } = {}) {
  const out = await PDFLib.PDFDocument.create();
  const byDoc = new Map();
  for (const pg of pageList) {
    if (!byDoc.has(pg.docId)) byDoc.set(pg.docId, { indices: [] });
    byDoc.get(pg.docId).indices.push(pg.srcIndex);
  }
  for (const [docId, entry] of byDoc) {
    const srcDoc = state.docs.get(docId).pdfDoc;
    entry.copied = await out.copyPages(srcDoc, entry.indices);
    entry.cursor = 0;
  }

  let wmFontObj = null;
  let wmColorRgb = null;
  if (watermark) {
    out.registerFontkit(window.fontkit);
    const fontBytes = await getFontBytes(watermark.fontId);
    wmFontObj = await out.embedFont(fontBytes);
    wmColorRgb = hexToRgb01(watermark.color);
  }

  for (const pg of pageList) {
    const entry = byDoc.get(pg.docId);
    const copiedPage = entry.copied[entry.cursor++];
    if (pg.rotation) {
      const current = copiedPage.getRotation().angle;
      copiedPage.setRotation(PDFLib.degrees((current + pg.rotation) % 360));
    }
    out.addPage(copiedPage);
    if (watermark) {
      drawWatermarkOnPage(copiedPage, wmFontObj, watermark, wmColorRgb);
    }
  }

  if (flatten) {
    try {
      out.getForm().flatten();
    } catch (err) {
      // No form fields present (or nothing to flatten). Safe to ignore.
      console.warn('Flatten skipped:', err && err.message);
    }
  }

  let compressStats = null;
  if (compress) {
    compressStats = await compressImages(out, PDFLib, {
      adapter: createBrowserAdapter(),
      ...settingsForStrength(compress.strength),
      onProgress: (p) => { if (onProgress) onProgress(`Compressing images (${p.done} of ${p.total})…`); },
    });
  }

  applyMetadata(out, metaChoice);

  if (password || security) {
    const encryptOpts = {};
    if (password) encryptOpts.userPassword = password;
    if (security) {
      encryptOpts.ownerPassword = security.ownerPassword;
      encryptOpts.permissions = security.permissions;
    } else {
      encryptOpts.ownerPassword = password;
    }
    await out.encrypt(encryptOpts);
  }
  const bytes = await out.save();
  return { bytes, compressStats };
}

function downloadBytes(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

exportConfirmBtn.addEventListener('click', async () => {
  const pages = buildExportPageList(currentExportScope);
  if (!pages.length) { toast('error', 'That selection is empty, so there is nothing to save.'); return; }
  let filename = filenameInput.value.trim() || 'document';
  if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

  let watermark = null;
  if (watermarkToggle.checked) {
    const text = wmText.value.trim();
    if (!text) {
      toast('error', 'Enter watermark text, or turn off the watermark toggle.');
      wmText.focus();
      return;
    }
    watermark = {
      text,
      fontId: wmFont.value,
      color: wmColor.value,
      angle: Number(wmAngle.value),
      size: Number(wmSize.value),
      opacity: 1 - Number(wmTransparency.value) / 100,
    };
  }

  const flatten = flattenToggle.checked;
  const compress = compressToggle.checked ? { strength: Number(compressStrength.value) } : null;
  const metaChoice = metaSelect.value;

  let password = null;
  if (protectToggle.checked) {
    const p1 = pw1.value, p2 = pw2.value;
    if (!p1 || p1.length < 4) { showPwError('Use at least 4 characters.'); return; }
    if (p1 !== p2) { showPwError('Passwords do not match.'); return; }
    password = p1;
  }

  let security = null;
  if (restrictToggle.checked) {
    const op1 = ownerPw1.value, op2 = ownerPw2.value;
    if (!op1 || op1.length < 4) { showOwnerPwError('Use at least 4 characters.'); return; }
    if (op1 !== op2) { showOwnerPwError('Passwords do not match.'); return; }
    security = {
      ownerPassword: op1,
      permissions: {
        printing: permPrinting.value === 'none' ? false : permPrinting.value,
        modifying: permModifying.checked,
        documentAssembly: permDocumentAssembly.checked,
        copying: permCopying.checked,
        contentAccessibility: permContentAccessibility.checked,
        annotating: permAnnotating.checked,
        fillingForms: permFillingForms.checked,
      },
    };
  }

  setExportBusy(true);
  await new Promise((r) => setTimeout(r, 30));
  try {
    exportProgressText.textContent = 'Preparing your file…';
    const { bytes, compressStats } = await buildPdfBytes(pages, {
      password, watermark, flatten, security, compress, metaChoice,
      onProgress: (text) => { exportProgressText.textContent = text; },
    });
    downloadBytes(bytes, filename);
    let message = `Saved ${filename} (${formatBytes(bytes.length)}).`;
    if (compressStats) {
      if (compressStats.optimised > 0) {
        message += ` Pictures went from ${formatBytes(compressStats.bytesBefore)} to ${formatBytes(compressStats.bytesAfter)}.`;
      } else if (compressStats.found === 0) {
        message += ' There were no pictures to compress.';
      } else {
        message += ' No pictures could be compressed without a visible change.';
      }
    }
    toast('success', message, compressStats ? 7000 : undefined);
    closeModal(exportModal);
  } catch (err) {
    console.error(err);
    toast('error', 'Something went wrong while saving. Please try again.');
  } finally {
    setExportBusy(false);
  }
});

/* ---------------------------------- global drag & drop ------------------------------ */

['dragenter', 'dragover'].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add('drag-active'); });
});
['dragleave'].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove('drag-active'); });
});
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  e.stopPropagation();
  dropzone.classList.remove('drag-active');
  if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
});
dropzone.addEventListener('click', () => fileInput.click());
chooseFilesBtn.addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
addFilesBtnTop.addEventListener('click', () => { pendingInsertIndex = null; fileInput.click(); });

// The overlay manages itself (see dragoverlay.js). The handlers below only
// make dropping allowed and add the files.
setupDropOverlay(dropOverlay, window);
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  const carriesFiles = !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  if (dragState || (carriesFiles && state.pages.length)) autoScroller.update(e.clientX, e.clientY);
  // Pointer outside the grid (gaps, header, below the last row): still show
  // where the pages would land, so a drop there works too.
  if (dragState && !pageGrid.contains(e.target)) showCaretAt(computeDropIndex(e.clientX, e.clientY));
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  autoScroller.stop();
  if (dragState) {
    // A page drag released somewhere other than on the grid itself.
    const idx = computeDropIndex(e.clientX, e.clientY);
    const uids = dragState.uids;
    hideCaret();
    dragState = null;
    reorderPages(uids, idx);
    return;
  }
  if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
    addFiles(e.dataTransfer.files);
  }
});
window.addEventListener('dragend', () => { if (autoScroller.active || dragState) endInternalDrag(); }, true);

/* ---------------------------------- privacy info ------------------------------------ */

privacyInfoBtn.addEventListener('click', () => {
  toast('info', 'Merging, editing and saving all happen in your browser. Nothing is uploaded, and the page does not contact any other server once it has loaded.', 6500);
});

/* ---------------------------------- render dispatcher --------------------------------- */

function renderAll() {
  renderFileTabs();
  renderToolbarSummary();
  renderGrid();
  renderGroupsPanel();
  renderSelectionTray();
}

/* ---------------------------------- init ------------------------------------------------ */

initTheme();
initImageDialog();
populateFontSelect();
updateWmPreview();
showEmpty();
