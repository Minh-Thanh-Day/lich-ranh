
/* Sách ảnh nhóm. Bản gốc Sketchbook — ThreeUI Community, MIT License, © Meng To.
   Hai mặt của tờ giấy được ghép trước khi lật. Trong lúc kéo chỉ đổi transform và opacity. */
(function () {
  const root = document.getElementById('sbRoot');
  const book = document.getElementById('sbBook');
  const film = document.getElementById('sbFilm');
  const caption = document.getElementById('sbCaptions');
  const previous = document.getElementById('sbLeft');
  const next = document.getElementById('sbRight');
  const zoomIn = document.getElementById('zIn');
  const zoomOut = document.getElementById('zOut');
  const zoomRead = document.getElementById('zRead');
  const narrow = matchMedia('(max-width:680px)');
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const cache = new Map();
  let pages = [], selected = 0, first = 0, count = 1, zoom = 1;
  let flip = null, drag = null, frame = 0, pending = null;

  function node(tag, name, text) {
    const e = document.createElement(tag);
    e.className = name;
    if (text != null) e.textContent = text;
    return e;
  }
  function startOf(i) { return i - i % count; }
  function neighbor(dir) {
    const total = Math.ceil(pages.length / count);
    return ((first / count + dir + total) % total) * count;
  }
  function preload(i, visible = false) {
    if (cache.has(i)) {
      const loaded = cache.get(i);
      if (visible) loaded.fetchPriority = 'high';
      return loaded;
    }
    const item = pages[i];
    const image = new Image();
    image.className = 'album-main';
    image.fetchPriority = visible ? 'high' : 'low';
    image.decoding = 'async';
    image.draggable = false;
    image.alt = item.title;
    image.onerror = () => {
      if (item.thumb && image.getAttribute('src') !== item.thumb) image.src = item.thumb;
      else {
        image.onerror = null;
        image.parentElement?.replaceChildren(node('span','album-unavailable','Chưa tải được ảnh'));
        if (cache.get(i) === image) cache.delete(i);
      }
    };
    image.src = item.src || item.thumb;
    cache.set(i, image);
    return image;
  }
  let bookTimer;
  function warmNeighbors() {
    clearTimeout(bookTimer);
    const keep = new Set();
    for (const start of [first,neighbor(1),neighbor(-1)]) {
      for (let i = start; i < start + count && i < pages.length; i++) {
        keep.add(i);
      }
    }
    for (const [index,img] of cache) {
      if (keep.has(index)) continue;
      if (!img.complete) { img.onerror = null; img.removeAttribute('src'); }
      cache.delete(index);
    }
    bookTimer = setTimeout(() => {
      if (!canPrefetchPhotos() || !window.__sbActive || flip || !document.getElementById('lightbox').hidden) return;
      for (const index of keep) preload(index);
    }, 260);
  }
  function page(i, side) {
    const item = pages[i];
    if (!item) {
      const end = node('div','album-page right album-end');
      end.innerHTML = '<svg viewBox="0 0 330 240" aria-hidden="true"><use href="#mascot"/></svg><span>Hẹn chuyến đi tiếp theo!</span>';
      return end;
    }
    const sheet = node('button','album-page ' + side);
    sheet.type = 'button';
    sheet.dataset.index = i;
    sheet.setAttribute('aria-label', (item.video ? 'Phát video ' : 'Mở ảnh ') + (i + 1) + ', ' + item.title);
    const photo = node('span', 'album-photo' + (item.video ? ' album-video' : ''));
    const image = preload(i,true);
    const fill = new Image();
    fill.className = 'album-fill';
    fill.alt = '';
    fill.draggable = false;
    fill.decoding = 'async';
    fill.src = item.thumb || item.src;
    fill.onerror = () => fill.remove();
    photo.append(fill);
    if (!image.naturalWidth && item.thumb && item.thumb !== item.src) {
      const preview = fill.cloneNode();
      preview.className = 'album-preview';
      preview.onerror = () => preview.remove();
      image.addEventListener('load', () => preview.remove(), {once:true});
      photo.append(preview);
    }
    photo.append(image);
    const foot = node('span','album-footer');
    foot.append(node('b','',String(i+1).padStart(2,'0')),node('span','',item.video ? 'Video' : item.place));
    sheet.append(photo,foot);
    return sheet;
  }
  function spread(start) {
    const result = [page(start,'left')];
    if (count === 2) result.push(page(start+1,'right'));
    return result;
  }
  function controls() {
    const last = Math.min(first + count, pages.length);
    caption.textContent = 'Trang ' + (first + 1) + (last > first + 1 ? '–' + last : '') + ' / ' + pages.length;
    previous.disabled = next.disabled = pages.length <= count;
    const size = Math.min(pages.length, narrow.matches ? 5 : 9);
    const start = Math.max(0,Math.min(selected - Math.floor(size/2),pages.length-size));
    const buttons = [];
    for (let i = start; i < start+size; i++) {
      const btn = node('button','sb-thumb');
      btn.type = 'button';
      btn.setAttribute('aria-current', String(i === selected));
      btn.setAttribute('aria-label','Trang ' + (i+1));
      const thumb = new Image();
      thumb.fetchPriority = 'low';
      thumb.src = pages[i].thumb || pages[i].src;
      thumb.alt = '';
      thumb.decoding = 'async';
      btn.append(thumb);
      btn.onclick = () => go(i);
      buttons.push(btn);
    }
    const focused = film.contains(document.activeElement);
    film.replaceChildren(...buttons);
    if (focused) film.querySelector('[aria-current=true]')?.focus({preventScroll:true});
    book.querySelectorAll('.album-page[data-index]').forEach(p => p.classList.toggle('selected', +p.dataset.index === selected));
  }
  function render() {
    if (!pages.length || !window.__sbActive) return;
    count = narrow.matches || pages.length === 1 ? 1 : 2;
    first = startOf(selected);
    root.classList.toggle('single', count === 1);
    book.replaceChildren(...spread(first));
    controls();
    warmNeighbors();
  }
  function begin(destination, dir) {
    const to = startOf(destination);
    const old = [...book.children];
    const fresh = spread(to);
    const leaf = node('div','album-leaf' + (dir === -1 ? ' prev' : ''));
    const front = count === 1 ? (dir === 1 ? old[0] : fresh[0]) : old[dir === 1 ? 1 : 0];
    const back = count === 2 ? fresh[dir === 1 ? 0 : 1] : null;
    const base = count === 1 ? [dir === 1 ? fresh[0] : old[0]] :
      (dir === 1 ? [old[0], fresh[1]] : [fresh[0], old[1]]);
    const gloss = node('span','album-gloss');
    front.append(gloss);
    leaf.append(front);
    if (back) {
      back.classList.add('reverse');
      leaf.append(back);
    }
    const shadow = node('span','album-shadow');
    const shaded = base[dir === 1 ? base.length - 1 : 0];
    shaded.append(shadow);
    book.replaceChildren(...base,leaf);
    book.inert = true;
    flip = { destination, dir, leaf, gloss, shadow, back, old, fresh, t:0 };
    draw(0);
  }
  function draw(t) {
    const f = flip;
    f.t = t;
    const curl = Math.sin(t * Math.PI);
    const rotation = count === 1 ? -91 * (f.dir === 1 ? t : 1-t) : -180 * f.dir * t;
    f.leaf.style.transform = `translateZ(${curl * 4}px) rotateY(${rotation}deg) skewY(${curl * f.dir * -1.9}deg) scaleX(${1-.035*curl})`;
    f.gloss.style.opacity = String(curl);
    f.shadow.style.opacity = String(curl);
    if (f.back && t >= .5 && f.gloss.parentNode !== f.back) f.back.append(f.gloss);
    if (f.back && t < .5 && f.gloss.parentNode === f.back) f.leaf.firstElementChild.append(f.gloss);
  }
  function finish(commit) {
    const f = flip;
    if (commit) selected = f.destination;
    first = startOf(selected);
    flip = null;
    f.gloss.remove();
    f.shadow.remove();
    f.back?.classList.remove('reverse');
    book.replaceChildren(...(commit ? f.fresh : f.old));
    book.inert = false;
    controls();
    warmNeighbors();
    const queued = pending;
    pending = null;
    if (queued) go(queued.destination,queued.dir);
  }
  function play(commit, released = false) {
    cancelAnimationFrame(frame);
    const from = flip.t, end = commit ? 1 : 0;
    const duration = (count === 1 ? 430 : 580) * Math.sqrt(Math.abs(end-from));
    if (reduced.matches || duration < 16) return finish(commit);
    const started = performance.now();
    function step(now) {
      const t = Math.max(0, Math.min(1,(now-started)/duration));
      const eased = released ? 1 - (1-t)**3 : t*t*(3-2*t);
      draw(from + (end - from)*eased);
      if (t < 1) frame = requestAnimationFrame(step);
      else finish(commit);
    }
    frame = requestAnimationFrame(step);
  }
  function go(destination, dir = destination > selected ? 1 : -1) {
    if (!pages.length || drag) return;
    if (flip) { pending = { destination,dir }; return; }
    if (startOf(destination) === first) {
      if (destination === selected) openItem(selected);
      else { selected = destination; controls(); }
      return;
    }
    if (reduced.matches) { selected = destination; render(); return; }
    begin(destination,dir);
    play(true);
  }
  function stepBy(dir) {
    if (pages.length <= count || drag) return;
    const n = Math.ceil(pages.length/count);
    const current = startOf(pending?.destination ?? flip?.destination ?? first);
    const to = (current/count + dir + n) % n * count;
    if (flip) { pending = to === startOf(flip.destination) ? null : {destination:to,dir}; return; }
    go(to,dir);
  }
  previous.onclick = () => stepBy(-1);
  next.onclick = () => stepBy(1);
  function openItem(i) {
    if (!flip) root.dispatchEvent(new CustomEvent('book:open',{detail:i}));
  }
  book.addEventListener('click', e => {
    const item = e.target.closest('[data-index]');
    if (item && !drag && !flip) openItem(Number(item.dataset.index));
  });
  const stage = document.getElementById('sbStage');
  book.addEventListener('pointerdown', e => {
    if (flip || drag || !e.isPrimary || e.button !== 0 || pages.length <= count) return;
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY, width:book.offsetWidth/count, time:e.timeStamp };
  });
  stage.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    if (!drag.dir) {
      if (Math.abs(dx) < 7) return;
      if (Math.abs(e.clientY-drag.y) > Math.abs(dx)) { drag=null; return; }
      stage.setPointerCapture(e.pointerId);
      drag.dir = dx < 0 ? 1 : -1;
      begin(neighbor(drag.dir), drag.dir);
    }
    drag.progress = Math.min(1,Math.max(0,-dx*drag.dir/(drag.width*.96)));
    if (!reduced.matches) draw(drag.progress);
  });
  function release(e) {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (!flip) return;
    const quick = e.timeStamp - d.time < 280 && d.progress * d.width > 32;
    play(e.type === 'pointerup' && (d.progress > .32 || quick),true);
  }
  ['pointerup','pointercancel'].forEach(name => window.addEventListener(name,release));
  stage.addEventListener('lostpointercapture', e => { if (e.target === stage) release(e); });
  window.addEventListener('keydown', e => {
    if (!window.__sbActive || !document.getElementById('lightbox').hidden || document.querySelector('.backdrop')) return;
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest('input,select,textarea,[contenteditable]')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); stepBy(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  function setZoom(value) {
    zoom = Math.max(.8, Math.min(1.8, Math.round(value * 10)/10));
    book.style.setProperty('--magnify', zoom);
    zoomRead.textContent = Math.round(zoom*100)+'%';
    zoomIn.disabled = zoom >= 1.8;
    zoomOut.disabled = zoom <= .8;
  }
  zoomIn.onclick = () => setZoom(zoom+.2);
  zoomOut.onclick = () => setZoom(zoom-.2);
  zoomRead.onclick = () => setZoom(1);
  function refresh() {
    cancelAnimationFrame(frame);
    drag = flip = pending = null;
    book.inert = false;
    render();
  }
  if (narrow.addEventListener) narrow.addEventListener('change', refresh);
  window.__sb = {
    setItems(items) {
      const current = pages[selected]?.src;
      pages = items;
      selected = Math.max(0,pages.findIndex(p => p.src === current));
      cache.clear();
      refresh();
    },
    refresh,
    index() { return flip?.destination ?? selected; }
  };
  if (window.__sbPending) {
    window.__sb.setItems(window.__sbPending);
    window.__sbPending = null;
  }
})();


