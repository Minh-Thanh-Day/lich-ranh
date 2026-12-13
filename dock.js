
      /* Bóng kính dùng chung cho menu ngang và dọc. */
      (function () {
        var dock = document.getElementById("sideDock");
        var btn = document.getElementById("dockToggle");
        if (!dock || !btn) return;
        dock.classList.add('js-pill');
        var pill = dock.querySelector(".dock-pill");
        var stripLabel = dock.querySelector(".dock-strip span");
        var items = Array.prototype.slice.call(dock.querySelectorAll(".dock-item"));
        const horizontal = matchMedia('(max-width:1023px), (max-height:480px)');
        const reduced = matchMedia('(prefers-reduced-motion:reduce)');
        const picker = dock.querySelector('#calPickBtn');
        let target, drag, over, returnTimer, ignoreClick = false;
        let x = 0, y = 0, vx = 0, vy = 0, tx = 0, ty = 0, scale = 1, speed = 0;
        let frame = 0, last = 0;

        function paint() {
          // Độ kéo dài tăng theo tốc độ rồi giảm dần khi bóng dừng.
          const stretch = Math.min(.34, Math.hypot(vx,vy) / 4100);
          const along = scale * (1 + stretch), across = scale / (1 + stretch * .51);
          const sx = horizontal.matches ? along : across;
          const sy = horizontal.matches ? across : along;
          pill.style.transform = `translate3d(${x}px,${y}px,0) scale(${sx},${sy})`;
          pill.style.setProperty('--shine-x', Math.max(-7, Math.min(7,-vx / 180)) + 'px');
          pill.style.setProperty('--shine-y', Math.max(-3, Math.min(3,-vy / 240)) + 'px');
        }
        function tick(now) {
          const dt = Math.min(.032, Math.max(0, (now - last) / 1000));
          last = now;
          const size = drag ? 1.08 : 1;
          // Chia bước để lò xo có cùng nhịp trên màn hình 60 Hz và 120 Hz.
          const steps = Math.ceil(dt * 180);
          for (let i = 0; i < steps; i++) {
            const h = dt / steps;
            const stiffness = drag?.moving ? 1400 : 490;
            const damping = drag?.moving ? 65 : 34;
            vx += ((tx - x) * stiffness - vx * damping) * h;
            vy += ((ty - y) * stiffness - vy * damping) * h;
            speed += ((size - scale) * 510 - speed * 26) * h;
            x += vx * h;
            y += vy * h;
            scale += speed * h;
          }
          if (Math.hypot(tx-x,ty-y) < .07 && Math.hypot(vx,vy) < 1 && Math.abs(size-scale) < .001 && Math.abs(speed) < .02) {
            settle();
          } else {
            paint();
            frame = requestAnimationFrame(tick);
          }
        }
        function settle() {
          cancelAnimationFrame(frame);
          frame = vx = vy = speed = 0;
          x = tx; y = ty;
          scale = drag && !reduced.matches ? 1.08 : 1;
          paint();
        }
        function animate() {
          if (reduced.matches) return settle();
          if (frame) return;
          last = performance.now();
          frame = requestAnimationFrame(tick);
        }
        function home() {
          return picker.matches('[aria-expanded=true]') ? picker : dock.querySelector('.dock-item.is-active');
        }
        function show(item, snap = false) {
          if (!item || !item.offsetWidth) item = home();
          if (!item) return;
          const width = item.offsetWidth, height = item.offsetHeight;
          tx = item.offsetLeft;
          ty = item.offsetTop;
          pill.style.width = width + 'px';
          pill.style.height = height + 'px';
          pill.style.opacity = '1';
          if (item !== target) {
            target?.classList.remove('is-pill-on');
            target = item;
            item.classList.add('is-pill-on');
            stripLabel.textContent = item.querySelector('.dock-label').textContent;
          }
          if (snap) settle(); else animate();
        }
        function restore() {
          clearTimeout(returnTimer);
          if (!drag) show(over || home());
        }
        items.forEach(function (item) {
          item.addEventListener('pointerenter', e => {
            if (drag || e.pointerType !== 'mouse') return;
            over = item;
            restore();
          });
          item.addEventListener('focus', () => {
            if (!drag && item.matches(':focus-visible')) { over = null; show(item); }
          });
          item.addEventListener('click', () => {
            clearTimeout(returnTimer);
            show(item);
            if (!over) returnTimer = setTimeout(restore, 470);
          });
        });
        dock.addEventListener('pointerleave', e => {
          if (e.pointerType === 'mouse') { over = null; restore(); }
        });
        dock.addEventListener('focusout', e => { if (!dock.contains(e.relatedTarget)) restore(); });
        dock.addEventListener('pointerdown', e => {
          const item = e.target.closest('.dock-item');
          if (!item || !e.isPrimary || e.button !== 0) return;
          ignoreClick = false;
          clearTimeout(returnTimer);
          const row = horizontal.matches;
          const axis = row ? 'clientX' : 'clientY';
          const rect = dock.getBoundingClientRect();
          const stops = items.filter(it => it.offsetWidth).map(it => ({
            item: it, center: row ? it.offsetLeft + it.offsetWidth / 2 : it.offsetTop + it.offsetHeight / 2
          }));
          drag = { id: e.pointerId, start: e[axis], axis, stops, row, rect, moving: false };
          over = null;
          if (!reduced.matches) speed = 1.65;
          dock.classList.add('is-pressing');
          show(item);
        });
        dock.addEventListener('pointermove', e => {
          if (!drag || e.pointerId !== drag.id) return;
          const {row, axis, start, rect, stops} = drag;
          if (!drag.moving && Math.abs(e[axis] - start) < 6) return;
          if (!drag.moving) {
            drag.moving = true;
            dock.setPointerCapture(e.pointerId);
          }
          const pos = e[axis] - (row ? rect.left + dock.clientLeft : rect.top + dock.clientTop);
          const center = Math.max(stops[0].center, Math.min(stops[stops.length-1].center, pos));
          const nearest = stops.reduce((a,b) => Math.abs(a.center-center) < Math.abs(b.center-center) ? a : b);
          if (nearest.item !== target) show(nearest.item);
          if (row) tx = center - target.offsetWidth / 2;
          else ty = center - target.offsetHeight / 2;
          animate();
        });
        function release(e) {
          if (!drag || e.pointerId !== drag.id) return;
          const {moving,rect} = drag;
          drag = null;
          dock.classList.remove('is-pressing');
          const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
          if (e.type !== 'pointerup' || !inside) { restore(); return; }
          if (e.pointerType === 'mouse') over = target;
          show(target);
          if (moving || e.pointerType === 'touch') {
            // Dùng pointerup vì trình duyệt có thể bỏ click ngay sau một lần vuốt.
            ignoreClick = true;
            target.click();
          }
        }
        dock.addEventListener('click', e => {
          if (ignoreClick && e.detail > 0) {
            ignoreClick = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }, true);
        ['pointerup','pointercancel'].forEach(type => window.addEventListener(type, release));
        dock.addEventListener('lostpointercapture', e => { if (e.target === dock) release(e); });
        document.addEventListener('app:viewchange', () => { over = null; restore(); });
        new MutationObserver(restore).observe(picker, {attributes:true, attributeFilter:['aria-expanded']});
        function setOpen(open) {
          dock.classList.toggle("is-open", open);
          btn.setAttribute("aria-expanded", open ? "true" : "false");
          btn.setAttribute("aria-label", open ? "Thu gọn menu" : "Mở rộng menu");
          over = null;
          restore();
        }
        btn.addEventListener("click", function () { setOpen(!dock.classList.contains("is-open")); });
        function realign() { if (!drag) show(target || home(), true); }
        window.addEventListener('resize', realign);
        if (window.ResizeObserver) new ResizeObserver(realign).observe(dock);
        if (reduced.addEventListener) reduced.addEventListener('change', settle);
        show(home(), true);
      })();
    