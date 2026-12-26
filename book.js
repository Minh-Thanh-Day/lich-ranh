
/* Album ảnh nhóm có trang bìa cứng 3D & hiệu ứng lật trang mượt (WAAPI compositor-first).
   Bản gốc Sketchbook — ThreeUI Community, MIT License, © Meng To.
   - Không reparent DOM giữa lúc lật (gloss tách sẵn 2 mặt trước/sau).
   - Dùng translateZ + rotateY thuần (bỏ skewY/scaleX gây méo ảnh & răng cưa).
   - Giải mã trước ảnh lân cận bằng img.decode() để lật trang không khựng frame.
   - Click/phím chạy bằng WAAPI trên compositor thread; kéo tay bám ngón rồi hand-off theo vận tốc. */
(function () {
  const root = document.getElementById('sbRoot');
  const book = document.getElementById('sbBook');
  const film = document.getElementById('sbFilm');
  const caption = document.getElementById('sbCaptions');
  const previous = document.getElementById('sbLeft');
  const next = document.getElementById('sbRight');
  const openBtn = document.getElementById('sbOpen');
  const zoomIn = document.getElementById('zIn');
  const zoomOut = document.getElementById('zOut');
  const zoomRead = document.getElementById('zRead');
  const narrow = matchMedia('(max-width:680px)');
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const cache = new Map();
  let pages = [], selected = 0, first = 0, count = 1, zoom = 1;
  let onCover = true;
  let flip = null, drag = null, dragRaf = 0, pending = null;

  /* Đường cong lật giấy mượt: khởi động dứt khoát, hạ cánh êm không giật */
  const PAGE_EASE = 'cubic-bezier(0.28, 0.08, 0.16, 1)';
  const RELEASE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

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
  function countSummary() {
    if (!pages.length) return '0 ảnh';
    if (pages.every(p => p.sample)) return 'Album xem trước · ' + pages.length + ' ảnh mẫu';
    let ni = 0, nv = 0;
    for (const p of pages) { if (p.video) nv++; else ni++; }
    const parts = [];
    if (ni) parts.push(ni + ' ảnh');
    if (nv) parts.push(nv + ' video');
    return parts.join(' · ') || (pages.length + ' mục');
  }
  function decodeSafe(img) {
    if (!img || !img.complete || !img.naturalWidth || typeof img.decode !== 'function') return;
    img.decode().catch(() => {});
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
    image.onload = () => decodeSafe(image);
    image.onerror = () => {
      if (item.thumb && image.getAttribute('src') !== item.thumb) image.src = item.thumb;
      else {
        image.onerror = null;
        image.parentElement?.replaceChildren(node('span', 'album-unavailable', 'Chưa tải được ảnh'));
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
    if (onCover) {
      for (let i = 0; i < count * 2 && i < pages.length; i++) keep.add(i);
    } else {
      for (const start of [first, neighbor(1), neighbor(-1)]) {
        for (let i = start; i < start + count && i < pages.length; i++) keep.add(i);
      }
    }
    for (const [index, img] of cache) {
      if (keep.has(index)) continue;
      if (!img.complete) { img.onerror = null; img.removeAttribute('src'); }
      cache.delete(index);
    }
    bookTimer = setTimeout(() => {
      if (!canPrefetchPhotos() || !window.__sbActive || flip || !document.getElementById('lightbox').hidden) return;
      for (const index of keep) {
        const img = preload(index);
        decodeSafe(img);
      }
    }, 180);
  }
  function makeCoverFront() {
    const cover = node('button', 'album-cover-face');
    cover.type = 'button';
    cover.dataset.cover = '1';
    cover.setAttribute('aria-label', 'Mở album ảnh Lằng nhằng không lăng nhăng');

    const inner = node('span', 'album-cover-inner');
    inner.append(node('span', 'album-cover-badge', 'ALBUM NHÓM'));

    const art = node('span', 'album-cover-art');
    const previewPhotos = pages.filter(p => !p.video && !p.sample && (p.thumb || p.src))
      .sort((a,b) => (Date.parse(b.createdTime) || 0) - (Date.parse(a.createdTime) || 0)).slice(0, 2);
    if (previewPhotos[0]) {
      const p1 = node('span', 'album-cover-peek p1');
      const i1 = new Image();
      i1.src = previewPhotos[0].thumb || previewPhotos[0].src;
      i1.alt = '';
      i1.decoding = 'async';
      i1.draggable = false;
      p1.append(i1);
      art.append(p1);
    }
    if (previewPhotos[1]) {
      const p2 = node('span', 'album-cover-peek p2');
      const i2 = new Image();
      i2.src = previewPhotos[1].thumb || previewPhotos[1].src;
      i2.alt = '';
      i2.decoding = 'async';
      i2.draggable = false;
      p2.append(i2);
      art.append(p2);
    }
    const medal = node('span', 'album-cover-medal');
    medal.innerHTML = '<svg class="album-cover-mascot" viewBox="0 0 330 240" aria-hidden="true"><use href="#mascot"/></svg>';
    art.append(medal);
    inner.append(art);

    const titleWrap = node('span', 'album-cover-titles');
    const t = node('strong', 'album-cover-title');
    t.innerHTML = 'Lằng nhằng<br><span class="album-cover-hl">không lăng nhăng</span>';
    const sub = node('span', 'album-cover-sub', 'Nơi lưu giữ những chuyến đi & kỷ niệm');
    titleWrap.append(t, sub);
    inner.append(titleWrap);

    const foot = node('span', 'album-cover-foot');
    const stat = node('span', 'album-cover-stat', countSummary());
    const cta = node('span', 'album-cover-cta');
    cta.innerHTML = 'Mở album ảnh <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
    foot.append(stat, cta);
    inner.append(foot);

    const sp1 = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sp1.setAttribute('class', 'album-cover-glint g1');
    sp1.setAttribute('viewBox', '-17 -18 34 36');
    sp1.setAttribute('aria-hidden', 'true');
    sp1.innerHTML = '<use href="#glint"/>';

    const sp2 = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sp2.setAttribute('class', 'album-cover-glint g2');
    sp2.setAttribute('viewBox', '-17 -18 34 36');
    sp2.setAttribute('aria-hidden', 'true');
    sp2.innerHTML = '<use href="#glint"/>';

    cover.append(inner, sp1, sp2);
    return cover;
  }
  function makeCoverBack() {
    const back = node('div', 'album-cover-back');
    back.innerHTML =
      '<div class="album-cover-back-inner">' +
        '<span class="album-cover-back-mark">✦</span>' +
        '<strong>Lằng nhằng không lăng nhăng</strong>' +
        '<p>Mỗi tấm ảnh là một buổi gặp gỡ đáng nhớ của cả hội.</p>' +
        '<span class="album-cover-stat is-light">' + countSummary() + '</span>' +
      '</div>';
    return back;
  }
  function page(i, side) {
    const item = pages[i];
    if (!item) {
      const end = node('div', 'album-page right album-end');
      end.innerHTML = '<svg viewBox="0 0 330 240" aria-hidden="true"><use href="#mascot"/></svg><span>Hẹn chuyến đi tiếp theo!</span>';
      return end;
    }
    const sheet = node('button', 'album-page ' + side);
    sheet.type = 'button';
    sheet.dataset.index = i;
    sheet.setAttribute('aria-label', (item.video ? 'Phát video ' : 'Mở ảnh ') + (i + 1) + ', ' + item.title);
    const photo = node('span', 'album-photo' + (item.video ? ' album-video' : ''));
    const image = preload(i, true);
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
      image.addEventListener('load', () => preview.remove(), { once: true });
      photo.append(preview);
    }
    photo.append(image);
    const foot = node('span', 'album-footer');
    foot.append(node('b', '', String(i + 1).padStart(2, '0')), node('span', '', item.video ? 'Video' : item.place));
    sheet.append(photo, foot);
    return sheet;
  }
  function spread(start) {
    const result = [page(start, 'left')];
    if (count === 2) result.push(page(start + 1, 'right'));
    return result;
  }
  function controls() {
    if (onCover) {
      caption.textContent = 'Trang bìa · ' + countSummary();
      previous.disabled = true;
      next.disabled = !pages.length;
      next.setAttribute('aria-label', 'Mở album ảnh');
      if (openBtn) openBtn.disabled = true;
    } else {
      const last = Math.min(first + count, pages.length);
      caption.textContent = 'Trang ' + (first + 1) + (last > first + 1 ? '–' + last : '') + ' / ' + pages.length;
      previous.disabled = false;
      next.disabled = pages.length === 0;
      next.setAttribute('aria-label', 'Trang sau');
      if (openBtn) openBtn.disabled = false;
    }
    const maxThumbs = Math.min(pages.length, narrow.matches ? 4 : 8);
    const anchor = onCover ? 0 : selected;
    const start = Math.max(0, Math.min(anchor - Math.floor(maxThumbs / 2), Math.max(0, pages.length - maxThumbs)));
    const buttons = [];

    const coverBtn = node('button', 'sb-thumb sb-thumb-cover');
    coverBtn.type = 'button';
    coverBtn.setAttribute('aria-current', String(onCover));
    coverBtn.setAttribute('aria-label', 'Trang bìa');
    coverBtn.innerHTML = '<span class="sb-cover-mini">Bìa</span>';
    coverBtn.onclick = () => goCover();
    buttons.push(coverBtn);

    for (let i = start; i < start + maxThumbs; i++) {
      const btn = node('button', 'sb-thumb');
      btn.type = 'button';
      btn.setAttribute('aria-current', String(!onCover && i === selected));
      btn.setAttribute('aria-label', 'Trang ' + (i + 1));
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
    if (focused) film.querySelector('[aria-current=true]')?.focus({ preventScroll: true });
    book.querySelectorAll('.album-page[data-index]').forEach(p => {
      p.classList.toggle('selected', !onCover && +p.dataset.index === selected);
    });
  }
  function cancelAnims() {
    if (!flip || !flip.anims) return;
    flip.anims.forEach(a => { try { a.cancel(); } catch (_) {} });
    flip.anims = [];
  }
  function renderCoverStatic() {
    root.classList.add('is-on-cover');
    book.classList.add('is-cover-mode');
    book.style.transform = count === 2 ? 'translateX(-25%)' : '';
    book.replaceChildren(makeCoverFront());
  }
  function render() {
    if (!window.__sbActive) return;
    if (!pages.length) {
      onCover = true;
      count = 1;
      selected = 0;
      root.classList.add('single');
      renderCoverStatic();
      controls();
      return;
    }
    count = narrow.matches || pages.length === 1 ? 1 : 2;
    first = startOf(selected);
    root.classList.toggle('single', count === 1);
    if (onCover) {
      renderCoverStatic();
    } else {
      root.classList.remove('is-on-cover');
      book.classList.remove('is-cover-mode');
      book.style.transform = '';
      book.replaceChildren(...spread(first));
    }
    controls();
    warmNeighbors();
  }

  /* Lật trang thường: gloss tách riêng cho 2 mặt trước/sau -> 0 DOM mutation giữa animation */
  function begin(destination, dir) {
    const to = startOf(destination);
    const old = [...book.children];
    const fresh = spread(to);
    const leaf = node('div', 'album-leaf' + (dir === -1 ? ' prev' : ''));
    const front = count === 1 ? (dir === 1 ? old[0] : fresh[0]) : old[dir === 1 ? 1 : 0];
    const back = count === 2 ? fresh[dir === 1 ? 0 : 1] : null;
    const base = count === 1 ? [dir === 1 ? fresh[0] : old[0]] :
      (dir === 1 ? [old[0], fresh[1]] : [fresh[0], old[1]]);

    const frontGloss = node('span', 'album-gloss is-front');
    front.classList.add('is-leaf-front');
    front.append(frontGloss);
    leaf.append(front);

    let backGloss = null;
    if (back) {
      backGloss = node('span', 'album-gloss is-back');
      back.classList.add('reverse', 'is-leaf-back');
      back.append(backGloss);
      leaf.append(back);
    }

    const shadow = node('span', 'album-shadow');
    const shaded = base[dir === 1 ? base.length - 1 : 0];
    shaded.append(shadow);

    book.classList.add('is-flipping');
    book.replaceChildren(...base, leaf);
    book.inert = true;

    flip = {
      kind: 'page',
      destination,
      dir,
      leaf,
      front,
      back,
      frontGloss,
      backGloss,
      shadow,
      old,
      fresh,
      t: 0,
      anims: []
    };
    applyFrame(0);
  }

  /* Lật mở hoặc đóng trang bìa cứng 3D */
  function beginCover(opening, destination = 0) {
    const targetStart = startOf(destination);
    const openPages = spread(targetStart);
    const coverFront = makeCoverFront();
    const coverBack = count === 2 ? makeCoverBack() : null;

    const frontGloss = node('span', 'album-gloss is-front');
    coverFront.classList.add('is-leaf-front');
    coverFront.append(frontGloss);

    const leaf = node('div', 'album-leaf is-cover-leaf');
    leaf.append(coverFront);

    let backGloss = null;
    if (coverBack) {
      backGloss = node('span', 'album-gloss is-back');
      coverBack.classList.add('reverse', 'is-leaf-back');
      coverBack.append(backGloss);
      leaf.append(coverBack);
    }

    const shadow = node('span', 'album-shadow');
    const shaded = openPages[count === 2 ? 1 : 0];
    shaded.append(shadow);

    root.classList.remove('is-on-cover');
    book.classList.add('is-cover-flip', 'is-flipping');
    book.classList.remove('is-cover-mode');
    book.replaceChildren(...openPages, leaf);
    book.inert = true;

    flip = {
      kind: 'cover',
      opening,
      destination,
      dir: opening ? 1 : -1,
      leaf,
      front: coverFront,
      back: coverBack,
      frontGloss,
      backGloss,
      shadow,
      leftPage: count === 2 ? openPages[0] : null,
      rightPage: shaded,
      openPages,
      t: 0,
      anims: []
    };
    applyFrame(0);
  }

  function leafTransform(f, t) {
    if (f.kind === 'cover') {
      const openAmt = f.opening ? t : (1 - t);
      const lift = Math.sin(openAmt * Math.PI) * 10;
      const rot = count === 1 ? -92 * openAmt : -180 * openAmt;
      return `translateZ(${lift.toFixed(2)}px) rotateY(${rot.toFixed(3)}deg)`;
    }
    const lift = Math.sin(t * Math.PI) * 7;
    const rot = count === 1 ? -92 * (f.dir === 1 ? t : 1 - t) : -180 * f.dir * t;
    return `translateZ(${lift.toFixed(2)}px) rotateY(${rot.toFixed(3)}deg)`;
  }

  function applyFrame(t) {
    const f = flip;
    if (!f) return;
    f.t = t;
    f.leaf.style.transform = leafTransform(f, t);

    if (f.kind === 'cover') {
      const openAmt = f.opening ? t : (1 - t);
      const curl = Math.sin(openAmt * Math.PI);
      const glow = Math.pow(curl, 0.85);
      f.frontGloss.style.opacity = (openAmt < 0.55 ? glow * 0.72 : 0).toFixed(3);
      if (f.backGloss) f.backGloss.style.opacity = (openAmt >= 0.45 ? glow * 0.6 : 0).toFixed(3);
      f.shadow.style.opacity = (glow * 0.75).toFixed(3);
      if (count === 2) {
        book.style.transform = `translateX(${(-25 * (1 - openAmt)).toFixed(3)}%)`;
        if (f.leftPage) f.leftPage.style.opacity = openAmt <= 0.42 ? '0' : Math.min(1, (openAmt - 0.42) / 0.25).toFixed(3);
        f.rightPage.style.opacity = openAmt <= 0.02 ? '0' : '1';
      } else {
        book.style.transform = '';
      }
      return;
    }

    const curl = Math.sin(t * Math.PI);
    const glow = Math.pow(curl, 0.85);
    f.frontGloss.style.opacity = (t < 0.58 ? glow * 0.72 : 0).toFixed(3);
    if (f.backGloss) f.backGloss.style.opacity = (t >= 0.42 ? glow * 0.62 : 0).toFixed(3);
    f.shadow.style.opacity = (glow * 0.72).toFixed(3);
  }

  function finish(commit) {
    const f = flip;
    if (!f) return;
    cancelAnims();
    flip = null;
    f.frontGloss.remove();
    f.backGloss?.remove();
    f.shadow.remove();
    f.front.classList.remove('is-leaf-front');
    f.back?.classList.remove('reverse', 'is-leaf-back');
    book.classList.remove('is-cover-flip', 'is-flipping');
    book.inert = false;

    if (f.kind === 'cover') {
      if (f.leftPage) f.leftPage.style.opacity = '';
      f.rightPage.style.opacity = '';
      const endedOpen = commit ? f.opening : !f.opening;
      if (endedOpen) {
        onCover = false;
        selected = f.opening ? f.destination : selected;
        first = startOf(selected);
        root.classList.remove('is-on-cover');
        book.classList.remove('is-cover-mode');
        book.style.transform = '';
        book.replaceChildren(...f.openPages);
      } else {
        onCover = true;
        renderCoverStatic();
      }
    } else {
      if (commit) selected = f.destination;
      first = startOf(selected);
      book.replaceChildren(...(commit ? f.fresh : f.old));
    }

    controls();
    warmNeighbors();
    const queued = pending;
    pending = null;
    if (queued) {
      if (queued.toCover) goCover();
      else go(queued.destination, queued.dir);
    }
  }

  /* Chạy hoàn toàn trên compositor thread bằng Web Animations API */
  function play(commit, released = false, velocity = 0) {
    const f = flip;
    if (!f) return;
    cancelAnims();
    const from = f.t, end = commit ? 1 : 0;
    const dist = Math.abs(end - from);
    const baseDur = f.kind === 'cover' ? (count === 1 ? 420 : 620) : (count === 1 ? 380 : 520);
    /* Kéo vuốt nhanh thì rút ngắn thời gian đáp cho bám tay, tối thiểu 180ms để vẫn êm */
    const velBoost = released ? Math.min(0.45, Math.abs(velocity) * 0.16) : 0;
    const duration = Math.max(180, Math.round(baseDur * Math.sqrt(Math.max(0.08, dist)) * (1 - velBoost)));

    if (reduced.matches || dist < 0.01 || typeof f.leaf.animate !== 'function') {
      return finish(commit);
    }

    const easing = released ? RELEASE_EASE : PAGE_EASE;
    const STEPS = 18;
    const leafFrames = [];
    const frontGlossFrames = [];
    const backGlossFrames = [];
    const shadowFrames = [];
    const bookFrames = [];
    const leftFrames = [];
    const rightFrames = [];

    for (let s = 0; s <= STEPS; s++) {
      const p = from + (end - from) * (s / STEPS);
      leafFrames.push({ transform: leafTransform(f, p) });
      if (f.kind === 'cover') {
        const openAmt = f.opening ? p : (1 - p);
        const glow = Math.pow(Math.sin(openAmt * Math.PI), 0.85);
        frontGlossFrames.push({ opacity: openAmt < 0.55 ? glow * 0.72 : 0 });
        backGlossFrames.push({ opacity: openAmt >= 0.45 ? glow * 0.6 : 0 });
        shadowFrames.push({ opacity: glow * 0.75 });
        if (count === 2) {
          bookFrames.push({ transform: `translateX(${(-25 * (1 - openAmt)).toFixed(3)}%)` });
          leftFrames.push({ opacity: openAmt <= 0.42 ? 0 : Math.min(1, (openAmt - 0.42) / 0.25) });
          rightFrames.push({ opacity: openAmt <= 0.02 ? 0 : 1 });
        }
      } else {
        const glow = Math.pow(Math.sin(p * Math.PI), 0.85);
        frontGlossFrames.push({ opacity: p < 0.58 ? glow * 0.72 : 0 });
        backGlossFrames.push({ opacity: p >= 0.42 ? glow * 0.62 : 0 });
        shadowFrames.push({ opacity: glow * 0.72 });
      }
    }

    const opts = { duration, easing, fill: 'forwards' };
    const mainAnim = f.leaf.animate(leafFrames, opts);
    f.anims.push(mainAnim);
    f.anims.push(f.frontGloss.animate(frontGlossFrames, opts));
    if (f.backGloss) f.anims.push(f.backGloss.animate(backGlossFrames, opts));
    f.anims.push(f.shadow.animate(shadowFrames, opts));
    if (f.kind === 'cover' && count === 2) {
      f.anims.push(book.animate(bookFrames, opts));
      if (f.leftPage) f.anims.push(f.leftPage.animate(leftFrames, opts));
      f.anims.push(f.rightPage.animate(rightFrames, opts));
    }

    if (pending) {
      f.anims.forEach(a => { try { a.playbackRate = 2.1; } catch (_) {} });
    }

    mainAnim.onfinish = () => {
      if (flip === f) finish(commit);
    };
  }

  function boostActiveFlip() {
    if (!flip || !flip.anims) return;
    flip.anims.forEach(a => { try { a.playbackRate = 2.2; } catch (_) {} });
  }
  function goCover() {
    if (!pages.length || drag) return;
    if (flip) { pending = { toCover: true }; boostActiveFlip(); return; }
    if (onCover) { go(0, 1); return; }
    if (reduced.matches) { onCover = true; render(); return; }
    beginCover(false, selected);
    play(true);
  }
  function go(destination, dir = destination > selected ? 1 : -1) {
    if (!pages.length || drag) return;
    if (flip) { pending = { destination, dir }; boostActiveFlip(); return; }
    if (onCover) {
      if (reduced.matches) { onCover = false; selected = destination; render(); return; }
      beginCover(true, destination);
      play(true);
      return;
    }
    if (startOf(destination) === first) {
      if (destination === selected) openItem(selected);
      else { selected = destination; controls(); }
      return;
    }
    if (reduced.matches) { selected = destination; render(); return; }
    begin(destination, dir);
    play(true);
  }
  function stepBy(dir) {
    if (!pages.length || drag) return;
    if (flip) {
      if (flip.kind === 'cover') { pending = null; return; }
      const n = Math.ceil(pages.length / count);
      const curStart = startOf(pending?.destination ?? flip.destination ?? first);
      if (dir === -1 && curStart === 0) { pending = { toCover: true }; boostActiveFlip(); return; }
      if (dir === 1 && curStart / count === n - 1) { pending = { toCover: true }; boostActiveFlip(); return; }
      const to = (curStart / count + dir + n) % n * count;
      pending = to === startOf(flip.destination) ? null : { destination: to, dir };
      if (pending) boostActiveFlip();
      return;
    }
    if (onCover) {
      if (dir === 1) go(0, 1);
      return;
    }
    const totalSpreads = Math.ceil(pages.length / count);
    const curSpread = first / count;
    if (dir === -1 && curSpread === 0) { goCover(); return; }
    if (dir === 1 && curSpread === totalSpreads - 1) { goCover(); return; }
    go((curSpread + dir) * count, dir);
  }
  previous.onclick = () => stepBy(-1);
  next.onclick = () => stepBy(1);
  function openItem(i) {
    if (!flip) root.dispatchEvent(new CustomEvent('book:open', { detail: i }));
  }
  book.addEventListener('click', e => {
    if (drag || flip) return;
    if (e.target.closest('[data-cover]')) { go(0, 1); return; }
    const item = e.target.closest('[data-index]');
    if (item) openItem(Number(item.dataset.index));
  });

  const stage = document.getElementById('sbStage');
  book.addEventListener('pointerdown', e => {
    if (flip || drag || !e.isPrimary || e.button !== 0 || !pages.length) return;
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastT: e.timeStamp,
      vx: 0,
      width: book.offsetWidth / count,
      time: e.timeStamp,
      progress: 0
    };
  });
  stage.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dt = Math.max(8, e.timeStamp - drag.lastT);
    drag.vx = 0.7 * drag.vx + 0.3 * ((e.clientX - drag.lastX) / dt);
    drag.lastX = e.clientX;
    drag.lastT = e.timeStamp;

    if (!drag.dir) {
      if (Math.abs(dx) < 7) return;
      if (Math.abs(e.clientY - drag.y) > Math.abs(dx)) { drag = null; return; }
      const d = dx < 0 ? 1 : -1;
      if (onCover && d === -1) { drag = null; return; }
      stage.setPointerCapture(e.pointerId);
      drag.dir = d;
      if (onCover && d === 1) beginCover(true, 0);
      else if (!onCover && d === -1 && first === 0) beginCover(false, selected);
      else if (!onCover && d === 1 && first / count === Math.ceil(pages.length / count) - 1) beginCover(false, selected);
      else begin(neighbor(d), d);
    }
    drag.progress = Math.min(1, Math.max(0, -dx * drag.dir / (drag.width * 0.94)));
    if (!reduced.matches && !dragRaf) {
      dragRaf = requestAnimationFrame(() => {
        dragRaf = 0;
        if (drag && flip) applyFrame(drag.progress);
      });
    }
  });
  function release(e) {
    if (!drag || drag.id !== e.pointerId) return;
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    const d = drag;
    drag = null;
    if (!flip) return;
    applyFrame(d.progress);
    const dirVel = -d.vx * d.dir;
    const flick = dirVel > 0.38 || (e.timeStamp - d.time < 260 && d.progress * d.width > 28);
    play(e.type === 'pointerup' && (d.progress > 0.28 || flick), true, dirVel);
  }
  ['pointerup', 'pointercancel'].forEach(name => window.addEventListener(name, release));
  stage.addEventListener('lostpointercapture', e => { if (e.target === stage) release(e); });
  window.addEventListener('keydown', e => {
    if (!window.__sbActive || !document.getElementById('lightbox').hidden || document.querySelector('.backdrop')) return;
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest('input,select,textarea,[contenteditable]')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); stepBy(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  function setZoom(value) {
    zoom = Math.max(0.8, Math.min(1.8, Math.round(value * 10) / 10));
    book.style.setProperty('--magnify', zoom);
    zoomRead.textContent = Math.round(zoom * 100) + '%';
    zoomIn.disabled = zoom >= 1.8;
    zoomOut.disabled = zoom <= 0.8;
  }
  zoomIn.onclick = () => setZoom(zoom + 0.2);
  zoomOut.onclick = () => setZoom(zoom - 0.2);
  zoomRead.onclick = () => setZoom(1);
  function refresh() {
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    cancelAnims();
    drag = flip = pending = null;
    book.inert = false;
    book.classList.remove('is-cover-flip', 'is-flipping');
    render();
  }
  if (narrow.addEventListener) narrow.addEventListener('change', refresh);
  window.__sb = {
    setItems(items) {
      const currentSrc = pages[selected]?.src;
      const hadItems = pages.length > 0 && !pages.every(p => p.sample);
      pages = items;
      const found = currentSrc ? pages.findIndex(p => p.src === currentSrc) : -1;
      selected = Math.max(0, found);
      if (!hadItems) onCover = true;
      cache.clear();
      refresh();
    },
    refresh,
    openCover() { if (onCover) go(0, 1); },
    goCover,
    index() { return onCover ? -1 : (flip?.destination ?? selected); }
  };
  if (window.__sbPending) {
    window.__sb.setItems(window.__sbPending);
    window.__sbPending = null;
  }
})();
