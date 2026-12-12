/* ==========================================================================
   PDF Bench: full-window drop overlay

   Shows the "Drop to add" overlay while files are dragged over the window and
   makes sure it always goes away again.

   Why this is its own module: the old version hid the overlay from a drop
   listener on the window, but the page grid and the empty-state drop zone stop
   drop events from bubbling that far, so the overlay stayed on screen. This
   version listens in the capture phase, which runs before any handler that
   stops propagation, and it also has fallbacks for drags that never produce a
   drop (cancelled with Escape, or released outside the window).
   ========================================================================== */

export function setupDropOverlay(overlay, win, { idleMs = 800 } = {}) {
  let idleTimer = null;

  const carriesFiles = (e) =>
    !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');

  const hide = () => {
    clearTimeout(idleTimer);
    idleTimer = null;
    overlay.classList.remove('active');
  };

  // While a drag is in progress the browser keeps sending dragover events.
  // If they stop, the drag has ended some other way, so hide the overlay.
  const showAndWatch = () => {
    overlay.classList.add('active');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(hide, idleMs);
  };

  win.addEventListener('dragenter', (e) => { if (carriesFiles(e)) showAndWatch(); }, true);
  win.addEventListener('dragover', (e) => { if (carriesFiles(e)) showAndWatch(); }, true);

  // Leaving the window altogether (not just moving between elements).
  win.addEventListener('dragleave', (e) => {
    if (e.relatedTarget !== null && e.relatedTarget !== undefined) return;
    const outside = e.clientX <= 0 || e.clientY <= 0 || e.clientX >= win.innerWidth || e.clientY >= win.innerHeight;
    if (outside) hide();
  }, true);

  // Capture phase: runs even when a more specific handler stops propagation.
  win.addEventListener('drop', hide, true);
  win.addEventListener('dragend', hide, true);
  win.addEventListener('blur', hide);

  return hide;
}
