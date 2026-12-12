/* ==========================================================================
   PDF Bench: rearranging pages by dragging

   Pure logic (no dependence on the rest of the app) so that it can be tested
   on its own:
   - reorderPages: moves one or many pages to a new position.
   - dropIndexFromRects: works out where a drop lands, including the empty
     space around and below the grid.
   - scrollVelocity and createAutoScroller: scroll the page while a drag is
     held near the top or bottom of the visible area.
   - buildDragGhost: the stacked "N pages" picture shown while dragging
     several pages at once.
   ========================================================================== */

/**
 * Moves the pages whose uid is in `draggedUids` so that they sit at
 * `dropIndex`, an index into the CURRENT list (0 to pages.length).
 * The moved pages keep their relative order.
 */
export function reorderPages(pages, draggedUids, dropIndex) {
  const dragged = new Set(draggedUids);
  const limit = Math.max(0, Math.min(dropIndex, pages.length));
  let removedBefore = 0;
  for (let i = 0; i < limit; i++) if (dragged.has(pages[i].uid)) removedBefore++;
  const moving = pages.filter((p) => dragged.has(p.uid));
  const remaining = pages.filter((p) => !dragged.has(p.uid));
  const at = Math.max(0, Math.min(limit - removedBefore, remaining.length));
  return [...remaining.slice(0, at), ...moving, ...remaining.slice(at)];
}

/**
 * Chooses the insertion index for a pointer position.
 * `rects` are the page rectangles in document order (viewport coordinates).
 * Dropping below the last row means "at the end", and above the first row
 * means "at the start", so the empty space around the grid is usable.
 */
export function dropIndexFromRects(rects, x, y) {
  if (!rects.length) return 0;
  let minTop = Infinity, maxBottom = -Infinity;
  for (const r of rects) {
    if (r.top < minTop) minTop = r.top;
    if (r.bottom > maxBottom) maxBottom = r.bottom;
  }
  if (y > maxBottom) return rects.length;
  if (y < minTop) return 0;
  // Group the cards into rows, pick the row the pointer is in (or nearest to),
  // then pick the card in that row that is horizontally closest. Going by row
  // first means a half empty last row behaves as expected.
  const rows = [];
  rects.forEach((r, i) => {
    let row = rows.find((w) => Math.abs(w.top - r.top) < 4);
    if (!row) { row = { top: r.top, bottom: r.bottom, items: [] }; rows.push(row); }
    row.bottom = Math.max(row.bottom, r.bottom);
    row.items.push({ i, cx: (r.left + r.right) / 2 });
  });
  let row = rows[0], bestGap = Infinity;
  for (const w of rows) {
    const gap = y < w.top ? w.top - y : y > w.bottom ? y - w.bottom : 0;
    if (gap < bestGap) { bestGap = gap; row = w; }
  }
  let pick = row.items[0];
  for (const item of row.items) if (Math.abs(x - item.cx) < Math.abs(x - pick.cx)) pick = item;
  return x < pick.cx ? pick.i : pick.i + 1;
}

/**
 * Vertical scroll speed (pixels per frame) for a pointer at height `y`.
 * Scrolling starts when the pointer is within `zone` pixels of the top edge
 * (the bottom of the pinned header) or of the bottom edge (the top of the
 * action bar when it is showing), and gets faster the closer it gets.
 * Anything beyond the edge itself scrolls at full speed.
 */
export function scrollVelocity(y, { topEdge, bottomEdge, zone = 70, maxSpeed = 24 }) {
  const upFrom = topEdge + zone;
  if (y < upFrom) {
    const t = Math.min(1, (upFrom - y) / zone);
    return -Math.round(maxSpeed * t * t);
  }
  const downFrom = bottomEdge - zone;
  if (y > downFrom) {
    const t = Math.min(1, (y - downFrom) / zone);
    return Math.round(maxSpeed * t * t);
  }
  return 0;
}

/**
 * Runs a loop that scrolls while a drag is held near an edge.
 * Call update(x, y) from dragover events and stop() when the drag ends.
 * It also stops by itself if the pointer reports have stopped arriving,
 * so a drag that ends in an unusual way cannot leave the page scrolling.
 */
export function createAutoScroller({
  getEdges, scrollBy, onScroll,
  raf = (fn) => requestAnimationFrame(fn),
  caf = (h) => cancelAnimationFrame(h),
  now = () => performance.now(),
  idleMs = 1200,
}) {
  let pointer = null;
  let handle = 0;
  let lastSeen = 0;

  const tick = () => {
    handle = 0;
    if (!pointer) return;
    if (now() - lastSeen > idleMs) { pointer = null; return; }
    const v = scrollVelocity(pointer.y, getEdges());
    if (v !== 0) {
      scrollBy(v);
      if (onScroll) onScroll(pointer);
    }
    handle = raf(tick);
  };

  return {
    update(x, y) {
      pointer = { x, y };
      lastSeen = now();
      if (!handle) handle = raf(tick);
    },
    stop() {
      pointer = null;
      if (handle) { caf(handle); handle = 0; }
    },
    get active() { return !!pointer; },
  };
}

/**
 * Builds the picture shown under the pointer while several pages are dragged:
 * up to three stacked thumbnails and a badge with the number of pages.
 * `cards` are the dragged page elements, in page order. The element must be
 * added to the document for the browser to use it, and removed afterwards.
 */
export function buildDragGhost(doc, cards, total) {
  const ghost = doc.createElement('div');
  ghost.className = 'drag-ghost';
  cards.slice(0, 3).forEach((card, i) => {
    const wrap = card.querySelector('.thumb-wrap');
    if (!wrap) return;
    const copy = wrap.cloneNode(true);
    copy.classList.add('ghost-page');
    copy.style.left = `${i * 10}px`;
    copy.style.top = `${i * 10}px`;
    copy.style.zIndex = String(10 - i);
    ghost.appendChild(copy);
  });
  const badge = doc.createElement('span');
  badge.className = 'ghost-count';
  badge.textContent = `${total} ${total === 1 ? 'page' : 'pages'}`;
  ghost.appendChild(badge);
  return ghost;
}
