// Small, interruptible critical-damping follower. Target selection is delayed;
// once selected, a moving cover remains the target on every existing shelf frame.
export function createBookPreviewMotion(delay = 130) {
  let current = null, pending = undefined, deadline = 0;
  let x = 0, y = 0, vx = 0, vy = 0, initialized = false;
  return {
    request(key, now, reduceMotion = false) {
      if (key === current) { pending = undefined; return; }
      if (key !== pending) { pending = key; deadline = now + (reduceMotion ? 0 : key == null ? 180 : delay); }
    },
    step(targets, now, dt, reduceMotion = false) {
      if (pending !== undefined && now >= deadline) { current = pending; pending = undefined; }
      const target = targets.get(current);
      if (!target) { current = null; initialized = false; return { key:null, visible:false, x, y }; }
      if (!initialized || reduceMotion) { x = target.x; y = target.y; vx = 0; vy = 0; initialized = true; }
      else {
        const t = Math.max(0, Math.min(.04, dt)), frequency = 15, decay = Math.exp(-frequency * t);
        const dx = x-target.x, dy = y-target.y;
        const tx = (vx+frequency*dx)*t, ty = (vy+frequency*dy)*t;
        x = target.x+(dx+tx)*decay; y = target.y+(dy+ty)*decay;
        vx = (vx-frequency*tx)*decay; vy = (vy-frequency*ty)*decay;
      }
      return { key:current, visible:true, x, y };
    },
    get key() { return current; },
    reset() { current = null; pending = undefined; initialized = false; vx = 0; vy = 0; },
  };
}

export function createBookCoverPreview(viewport, books, preference) {
  const halo = document.createElement('div');
  halo.className = 'book-cover-preview';
  halo.setAttribute('aria-hidden', 'true');
  halo.innerHTML = '<div class="book-cover-preview__light"></div><div class="book-cover-preview__caption"><strong></strong><span></span></div>';
  viewport.append(halo);
  const title = halo.querySelector('strong'), author = halo.querySelector('span'), caption = halo.querySelector('.book-cover-preview__caption');
  const motion = createBookPreviewMotion();
  let pointer = null, keyboardNode = null, previousNode = null, previousKey = null, lastTime = 0, suspended = false;
  const clearStyle = () => { previousNode?.classList.remove('is-previewed'); previousNode = null; previousKey = null; halo.classList.remove('is-visible'); };
  return {
    point(event) { pointer = { x:event.clientX, y:event.clientY }; keyboardNode = null; },
    leave() { pointer = null; },
    focus(node) { keyboardNode = node; },
    blur(node) { if (keyboardNode === node) keyboardNode = null; },
    suspend(value) { suspended = value; if (value) clearStyle(); },
    reset() { motion.reset(); clearStyle(); pointer = null; keyboardNode = null; lastTime = 0; },
    update(tiles, state, now = performance.now()) {
      if (suspended) return;
      const dt = lastTime ? (now-lastTime)/1000 : 1/60;
      lastTime = now;
      const targets = new Map(tiles.map(tile => [tile.previewKey, { x:tile.x+state.coverWidth/2, y:tile.y+state.coverHeight/2, tile }]));
      let candidate = null;
      if (state.pressed && motion.key) candidate = motion.key;
      else if (keyboardNode) candidate = tiles.find(tile => tile.node === keyboardNode)?.previewKey || null;
      else if (pointer) {
        const x = pointer.x-(innerWidth-state.viewWidth)/2, y = pointer.y-(innerHeight-state.viewHeight)/2;
        candidate = tiles.find(tile => x>=tile.x && x<=tile.x+state.coverWidth && y>=tile.y && y<=tile.y+state.coverHeight)?.previewKey || null;
      }
      motion.request(candidate, now, preference.matches);
      const position = motion.step(targets, now, dt, preference.matches);
      if (!position.visible) { clearStyle(); return; }
      const tile = targets.get(position.key).tile;
      if (position.key !== previousKey) {
        previousNode?.classList.remove('is-previewed');
        previousNode = tile.node; previousKey = position.key;
        previousNode.classList.add('is-previewed', 'has-previewed');
        title.textContent = books[tile.bookIndex].title;
        author.textContent = books[tile.bookIndex].author;
        halo.style.width = `${state.coverWidth+54}px`;
        halo.style.height = `${state.coverHeight+54}px`;
      }
      halo.classList.add('is-visible');
      halo.style.transform = `translate3d(${(position.x-(state.coverWidth+54)/2).toFixed(2)}px,${(position.y-(state.coverHeight+54)/2).toFixed(2)}px,0)`;
      const captionWidth = Math.min(240, state.viewWidth-32);
      const captionX = Math.max(16+captionWidth/2, Math.min(state.viewWidth-16-captionWidth/2, position.x));
      const below = position.y+state.coverHeight/2+28;
      const captionY = below+58 < state.viewHeight-16 ? below : position.y-state.coverHeight/2-74;
      caption.style.width = `${captionWidth}px`;
      caption.style.left = `${captionX-position.x+(state.coverWidth+54)/2}px`;
      caption.style.top = `${Math.max(14,captionY)-position.y+(state.coverHeight+54)/2}px`;
    },
    destroy() { motion.reset(); clearStyle(); halo.remove(); },
  };
}
