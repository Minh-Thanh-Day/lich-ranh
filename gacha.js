/* ============================================================
   PHASE 3 — Vòng quay Gacha "Ăn gì – Đi đâu?"
   Đồng bộ Cloudflare KV qua window.__gachaBridge.
   Hiệu ứng quay mượt trên Canvas HiDPI + tiếng click.mp3 + confetti.
   ============================================================ */
(function () {
  "use strict";

  var SLICE_COLORS = [
    "#7B61F5",
    "#1FAF7A",
    "#FF7D52",
    "#F2B01E",
    "#3D8BFF",
    "#EF5DA8",
    "#0EA5B7",
    "#9E84F7"
  ];

  var DEFAULT_LISTS = [
    {
      id: "eat",
      name: "Ăn gì?",
      items: ["Lẩu Thái", "BBQ nướng", "Bún đậu mắm tôm", "Pizza / Gà rán", "Ốc & ăn vặt", "Sushi / Ramen", "Cơm tấm / Phở", "Trà sữa chill"]
    },
    {
      id: "go",
      name: "Đi đâu?",
      items: ["Cà phê view chill", "Rạp chiếu phim", "Hồ / Công viên", "Karaoke", "Quán boardgame", "Dạo phố đêm"]
    },
    {
      id: "play",
      name: "Chơi gì / Ai khao?",
      items: ["Nối từ / Ma sói", "Uno phạt uống nước", "Cả nhóm chia đều", "Chơi bida", "Đố vui ai thua khao", "Chụp photobooth"]
    }
  ];

  window.__DEFAULT_GACHA_LISTS = DEFAULT_LISTS;

  var activeListId = "eat";
  var wheelAngle = 0;
  var spinning = false;
  var lastSliceIdx = -1;
  var lastResult = null;
  var pointerKickTimer = 0;
  var reducedMotion = false;
  try { reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function bridge() { return window.__gachaBridge || null; }

  function ensureLists() {
    var b = bridge();
    if (!b) return DEFAULT_LISTS;
    var g = b.getGacha();
    if (!g || !Array.isArray(g.lists) || !g.lists.length) {
      var cloned = DEFAULT_LISTS.map(function (l) { return { id: l.id, name: l.name, items: l.items.slice() }; });
      b.setGacha({ lists: cloned });
      return cloned;
    }
    return g.lists;
  }

  function currentList(lists) {
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === activeListId) return lists[i];
    }
    activeListId = lists[0].id;
    return lists[0];
  }

  function drawWheel(canvas, items, angle) {
    if (!canvas) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var host = canvas.parentElement;
    var measured = (host && host.clientWidth) || canvas.clientWidth || 300;
    var size = Math.max(180, Math.min(340, Math.round(measured)));
    if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    }
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    var cx = size / 2, cy = size / 2, r = size / 2 - 4;

    if (!items.length) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = "#ece7ff";
      ctx.fill();
      ctx.fillStyle = "#6c4cf1";
      ctx.font = '700 ' + Math.round(14 * Math.max(0.86, Math.min(1, size / 320))) + 'px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Thêm lựa chọn để quay!", cx, cy + Math.round(size * 0.16), Math.max(120, size - 48));
      return;
    }

    var n = items.length;
    var arc = (Math.PI * 2) / n;
    var scale = Math.max(0.82, Math.min(1, size / 320));
    var hubReserve = size < 280 ? 36 : 44;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    for (var i = 0; i < n; i++) {
      var start = i * arc;
      var end = start + arc;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, start, end);
      ctx.closePath();
      ctx.fillStyle = SLICE_COLORS[i % SLICE_COLORS.length];
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.stroke();

      /* Nhãn text rõ nét, tự co theo kích thước vòng trên điện thoại */
      ctx.save();
      ctx.rotate(start + arc / 2);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFFFF";
      var baseFont = n > 10 ? 11.5 : n > 7 ? 13 : 14.5;
      var fontSize = Math.round(baseFont * scale * 10) / 10;
      ctx.font = '700 ' + fontSize + 'px "Be Vietnam Pro", system-ui, sans-serif';
      var label = String(items[i] || "");
      var maxLen = n > 10 ? 12 : size < 290 ? 14 : 16;
      if (label.length > maxLen) label = label.slice(0, maxLen - 1) + "…";
      ctx.shadowColor = "rgba(28,18,66,0.28)";
      ctx.shadowBlur = 3;
      ctx.fillText(label, r - 20, 0, Math.max(46, r - hubReserve - 8));
      ctx.restore();
    }
    ctx.restore();

    /* Vòng chốt nhỏ trang trí quanh rìa */
    ctx.save();
    ctx.translate(cx, cy);
    for (var p = 0; p < n; p++) {
      var pa = angle + p * arc;
      var px = Math.cos(pa) * (r - 2);
      var py = Math.sin(pa) * (r - 2);
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    }
    ctx.restore();
  }

  function pointerIndex(items, angle) {
    if (!items.length) return -1;
    var n = items.length;
    var arc = (Math.PI * 2) / n;
    /* Kim chỉ ở đỉnh (góc -PI/2). Tính góc tương ứng trên bánh xe đã xoay. */
    var norm = ((-Math.PI / 2 - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor(norm / arc) % n;
  }

  function kickPointer() {
    var ptr = document.getElementById("p3WheelPointer");
    if (!ptr || reducedMotion) return;
    ptr.classList.add("is-kick");
    clearTimeout(pointerKickTimer);
    pointerKickTimer = setTimeout(function () { ptr.classList.remove("is-kick"); }, 75);
  }

  function burstConfetti() {
    if (reducedMotion) return;
    var cv = document.getElementById("p3ConfettiCanvas");
    if (!cv) return;
    var rect = cv.parentElement.getBoundingClientRect();
    var w = rect.width || 600, h = rect.height || 420;
    cv.width = w;
    cv.height = h;
    var ctx = cv.getContext("2d");
    if (!ctx) return;
    var parts = [];
    var originX = w < 900 ? w / 2 : w * 0.28;
    var originY = h * 0.4;
    for (var i = 0; i < 65; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = 3 + Math.random() * 8;
      parts.push({
        x: originX,
        y: originY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 4,
        g: 0.24 + Math.random() * 0.08,
        s: 5 + Math.random() * 6,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.26,
        col: SLICE_COLORS[i % SLICE_COLORS.length],
        life: 1
      });
    }
    function step() {
      ctx.clearRect(0, 0, w, h);
      var alive = false;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.g;
        p.rot += p.vr;
        p.life -= 0.015;
        if (p.life > 0) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.col;
          ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.65);
          ctx.restore();
        }
      }
      if (alive) requestAnimationFrame(step);
      else ctx.clearRect(0, 0, w, h);
    }
    requestAnimationFrame(step);
  }

  function spin() {
    if (spinning) return;
    var lists = ensureLists();
    var list = currentList(lists);
    if (!list.items.length) return;
    var canvas = document.getElementById("p3WheelCanvas");
    var b = bridge();

    spinning = true;
    lastResult = null;
    var resBox = document.getElementById("p3ResultBox");
    if (resBox) resBox.hidden = true;
    var spinBtn = document.getElementById("p3SpinBtn");
    var hubBtn = document.getElementById("p3WheelHub");
    if (spinBtn) spinBtn.disabled = true;
    if (hubBtn) hubBtn.disabled = true;

    if (reducedMotion || list.items.length === 1) {
      var pickIdx = Math.floor(Math.random() * list.items.length);
      var arc = (Math.PI * 2) / list.items.length;
      wheelAngle = -Math.PI / 2 - (pickIdx + 0.5) * arc;
      drawWheel(canvas, list.items, wheelAngle);
      finishSpin(list, list.items[pickIdx]);
      return;
    }

    var startAngle = wheelAngle;
    var spins = 5 + Math.random() * 3;
    var targetDelta = spins * Math.PI * 2 + Math.random() * Math.PI * 2;
    var duration = 3600 + Math.random() * 700;
    var started = performance.now();
    lastSliceIdx = pointerIndex(list.items, wheelAngle);

    function easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }

    function frame(now) {
      var t = Math.min(1, (now - started) / duration);
      wheelAngle = startAngle + targetDelta * easeOutQuart(t);
      drawWheel(canvas, list.items, wheelAngle);
      var idx = pointerIndex(list.items, wheelAngle);
      if (idx !== lastSliceIdx) {
        lastSliceIdx = idx;
        kickPointer();
        if (b && b.playTick) b.playTick();
      }
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        var winIdx = pointerIndex(list.items, wheelAngle);
        finishSpin(list, list.items[winIdx]);
      }
    }
    requestAnimationFrame(frame);
  }

  function finishSpin(list, winner) {
    spinning = false;
    lastResult = { listId: list.id, listName: list.name, value: winner };
    var spinBtn = document.getElementById("p3SpinBtn");
    var hubBtn = document.getElementById("p3WheelHub");
    if (spinBtn) spinBtn.disabled = false;
    if (hubBtn) hubBtn.disabled = false;

    var resBox = document.getElementById("p3ResultBox");
    var resVal = document.getElementById("p3ResultVal");
    var resSub = document.getElementById("p3ResultSub");
    if (resSub) resSub.textContent = "Kết quả · " + list.name;
    if (resVal) resVal.textContent = winner;
    if (resBox) resBox.hidden = false;
    burstConfetti();
    var b = bridge();
    if (b && b.toast) b.toast("Chốt kèo: " + winner + "!");
  }

  function renderGacha() {
    var root = document.getElementById("gacha-root");
    if (!root) return;
    var lists = ensureLists();
    var list = currentList(lists);

    var tabsHtml = lists.map(function (l) {
      var active = l.id === list.id;
      return '<button type="button" class="p3-gtab' + (active ? " is-active" : "") + '" data-g-tab="' + esc(l.id) + '" aria-pressed="' + active + '">' + esc(l.name) + '</button>';
    }).join("") +
      '<button type="button" class="p3-gtab p3-gtab-add" data-g-act="new-list">+ Danh sách mới</button>';

    var itemsHtml = list.items.length
      ? list.items.map(function (it, idx) {
          var col = SLICE_COLORS[idx % SLICE_COLORS.length];
          return '<li class="p3-item-chip"><span class="p3-item-dot" style="background:' + col + '" aria-hidden="true"></span>' +
            '<span>' + esc(it) + '</span>' +
            '<button type="button" data-g-rm="' + idx + '" aria-label="Xoá ' + esc(it) + '">' +
            '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></li>';
        }).join("")
      : '<p class="p3-empty-note">Chưa có lựa chọn nào. Thêm ít nhất 2 mục để quay vui hơn nhé!</p>';

    var canDeleteList = lists.length > 1;
    var showRes = lastResult && lastResult.listId === list.id;

    root.innerHTML =
      '<div class="card card-soft p3-gacha-card">' +
      '<canvas class="p3-confetti-canvas" id="p3ConfettiCanvas" aria-hidden="true"></canvas>' +
      '<div class="p3-gacha-tabs" role="tablist" aria-label="Chủ đề vòng quay">' + tabsHtml + '</div>' +
      '<div class="p3-gacha-grid">' +
        '<div class="p3-wheel-col">' +
          '<div class="p3-wheel-stage">' +
            '<svg class="p3-wheel-pointer" id="p3WheelPointer" viewBox="0 0 36 40" aria-hidden="true"><path d="M18 39 3 11a15 15 0 1 1 30 0L18 39Z" fill="#ff6a3d" stroke="#fff" stroke-width="3"/><circle cx="18" cy="14" r="5" fill="#fff"/></svg>' +
            '<canvas class="p3-wheel-canvas" id="p3WheelCanvas"></canvas>' +
            '<button type="button" class="p3-wheel-hub" id="p3WheelHub" aria-label="Bấm để quay">' + (spinning ? "…" : "QUAY") + '</button>' +
          '</div>' +
          '<button type="button" class="cta-btn press p3-spin-btn" id="p3SpinBtn"' + (list.items.length ? "" : " disabled") + '>' +
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>' +
            'Quay ngay!</button>' +
          '<div class="p3-result-box" id="p3ResultBox"' + (showRes ? "" : " hidden") + ' aria-live="polite">' +
            '<small id="p3ResultSub">' + esc(showRes ? ("Kết quả · " + lastResult.listName) : "") + '</small>' +
            '<strong id="p3ResultVal">' + esc(showRes ? lastResult.value : "") + '</strong>' +
            '<div class="p3-result-actions">' +
              '<button type="button" class="p3-res-btn secondary" data-g-act="spin-again">Quay lại</button>' +
              '<button type="button" class="p3-res-btn primary" data-g-act="send-to-event">Thêm vào kèo →</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="p3-items-panel">' +
          '<div class="p3-items-head"><h3>' + esc(list.name) + '</h3><span class="p3-items-count">' + list.items.length + ' lựa chọn</span></div>' +
          '<div class="p3-util-row">' +
            '<button type="button" class="p3-mini-btn" data-g-act="load-members">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>' +
              'Nạp tên cả nhóm</button>' +
            (canDeleteList ? '<button type="button" class="p3-mini-btn danger" data-g-act="del-list">Xoá chủ đề</button>' : '') +
          '</div>' +
          '<form class="p3-add-item-form" id="p3AddItemForm">' +
            '<input type="text" id="p3NewItemInput" enterkeyhint="done" placeholder="Thêm món, địa điểm hoặc tên…" maxlength="60" />' +
            '<button type="submit">+ Thêm</button>' +
          '</form>' +
          '<ul class="p3-items-list">' + itemsHtml + '</ul>' +
        '</div>' +
      '</div></div>';

    var canvas = document.getElementById("p3WheelCanvas");
    drawWheel(canvas, list.items, wheelAngle);

    var spinBtn = document.getElementById("p3SpinBtn");
    var hubBtn = document.getElementById("p3WheelHub");
    if (spinBtn) spinBtn.addEventListener("click", spin);
    if (hubBtn) hubBtn.addEventListener("click", spin);

    var form = document.getElementById("p3AddItemForm");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var inp = document.getElementById("p3NewItemInput");
        var val = (inp.value || "").trim();
        if (!val) return;
        list.items.push(val);
        inp.value = "";
        var b = bridge();
        if (b && b.save) b.save();
        renderGacha();
        var nextInp = document.getElementById("p3NewItemInput");
        if (nextInp) nextInp.focus({ preventScroll: true });
      });
    }

    root.querySelectorAll("[data-g-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (spinning) return;
        activeListId = btn.getAttribute("data-g-tab");
        renderGacha();
      });
    });

    root.querySelectorAll("[data-g-rm]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (spinning) return;
        var idx = Number(btn.getAttribute("data-g-rm"));
        list.items.splice(idx, 1);
        var b = bridge();
        if (b && b.save) b.save();
        renderGacha();
      });
    });

    root.querySelectorAll("[data-g-act]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-g-act");
        var b = bridge();
        if (act === "spin-again") {
          spin();
        } else if (act === "load-members") {
          if (spinning || !b) return;
          var names = (b.getPeople() || []).map(function (p) { return p.name; }).filter(Boolean);
          if (!names.length) { if (b.toast) b.toast("Chưa có thành viên nào trong bảng."); return; }
          list.items = names;
          if (b.save) b.save();
          if (b.toast) b.toast("Đã nạp " + names.length + " thành viên vào vòng quay!");
          renderGacha();
        } else if (act === "new-list") {
          if (spinning || !b) return;
          b.openNewListDialog(function (name) {
            var newId = "list_" + Date.now();
            lists.push({ id: newId, name: name, items: [] });
            activeListId = newId;
            if (b.save) b.save();
            renderGacha();
          });
        } else if (act === "del-list") {
          if (spinning || lists.length <= 1 || !b) return;
          b.confirm("Xoá chủ đề vòng quay “" + list.name + "”?", function () {
            var idx = lists.indexOf(list);
            if (idx >= 0) lists.splice(idx, 1);
            activeListId = lists[0].id;
            if (b.save) b.save();
            renderGacha();
          });
        } else if (act === "send-to-event") {
          if (!lastResult || !b) return;
          b.addResultToEvent(lastResult.value);
        }
      });
    });
  }

  window.renderGacha = renderGacha;
  document.addEventListener("app:viewchange", function (e) {
    if (e && e.detail && e.detail.view === "gacha") {
      renderGacha();
      requestAnimationFrame(function () {
        var cv = document.getElementById("p3WheelCanvas");
        if (!cv || spinning) return;
        var lists = ensureLists();
        var list = currentList(lists);
        drawWheel(cv, list.items, wheelAngle);
      });
    }
  });
  window.addEventListener("resize", function () {
    var cv = document.getElementById("p3WheelCanvas");
    if (!cv || spinning) return;
    var lists = ensureLists();
    var list = currentList(lists);
    drawWheel(cv, list.items, wheelAngle);
  });
})();
