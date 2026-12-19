/* ============================================================
   Interactive 3D Bé Ma Mascot holding Spiral Calendar
   Pure zero-dependency WebGL 3D vinyl-toy renderer + Spring Physics
   - Cursor eye-tracking & gentle lean
   - Drag to spin 360° in 3D with spring return on release
   - Click/tap: squash-jump, fast wave, flip calendar page face,
     burst hearts/sparkles, play click.mp3, show fun Vietnamese bubble
   - Graceful fallback to interactive SVG if WebGL unavailable
   ============================================================ */
(function () {
  "use strict";

  var reducedMq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  function mountMascot3D(stage) {
  if (!stage) return;
  var bubbleEl = stage.querySelector(".mascot-bubble");
  var burstLayer = stage.querySelector(".mascot-burst-layer");
  var isSplash = stage.id === "splashMascotStage";

  var QUIPS = [
    "Hôm nay ai rảnh không nè?",
    "Lên kèo đi chơi thôi cả hội!",
    "Điền lịch mau kẻo trôi tuần!",
    "Quay Gacha chọn món đi!",
    "Nhớ ghé tủ ảnh nhóm nha!",
    "Đừng để dự án mãi là ma!",
    "Bấm hoài coi chừng rớt mũ á!",
    "Hôm nay ai khao trà sữa đây?",
    "Chốt kèo lẹ kẻo hết cuối tuần!",
    "Mũ phù thủy tím đẹp không nè?",
    "Chấm tim cho ảnh mới đi bạn ơi!",
    "Ê, đừng quên sinh nhật hội nha!",
    "Rảnh 1 tiếng cũng đi được á!",
    "Kéo tui xoay vòng cũng vui lắm!",
    "Ăn gì khó thì để Gacha lo!",
    "Lướt sách ảnh xem kỷ niệm đi!",
    "Đi chơi nhớ chụp nhiều ảnh nha!",
    "Vibe hôm nay: rủ rê không ngừng!",
    "Hội lăng lăng mãi đỉnh nha!",
    "Đợi xíu xem ai trùng lịch nè!"
  ];
  var lastQuipIdx = -1;
  var bubbleTimer = 0;

  function pickFresh(list, storageKey) {
    if (!list || !list.length) return "";
    if (list.length === 1) return list[0];
    var prev = "";
    if (storageKey) {
      try { prev = window.localStorage.getItem(storageKey) || ""; } catch (_) {}
    }
    var pool = list.filter(function (item) { return item !== prev; });
    if (!pool.length) pool = list;
    var chosen = pool[Math.floor(Math.random() * pool.length)];
    if (storageKey) {
      try { window.localStorage.setItem(storageKey, chosen); } catch (_) {}
    }
    return chosen;
  }

  function nextQuip() {
    var idx = Math.floor(Math.random() * QUIPS.length);
    if (QUIPS.length > 1 && idx === lastQuipIdx) idx = (idx + 1) % QUIPS.length;
    lastQuipIdx = idx;
    return QUIPS[idx];
  }

  function playPop() {
    try {
      if (window.localStorage.getItem("lich-ranh-sound") === "0") return;
      var a = new Audio("./click.mp3");
      a.volume = 0.55;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
    } catch (_) {}
  }

  function showBubble(text, durationMs) {
    if (!bubbleEl) return;
    bubbleEl.textContent = text;
    bubbleEl.classList.add("is-show");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { bubbleEl.classList.remove("is-show"); }, durationMs || 2500);
  }

  function normGreetingKey(s) {
    return String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  }
  function resolveVisitorName() {
    try {
      var b = window.__appBridge;
      if (b && typeof b.currentUser === "function") {
        var me = b.currentUser();
        if (me && me.name) return me.name;
      }
      if (window.calendarUser) return String(window.calendarUser);
      var saved = window.localStorage.getItem("lr-gate-name");
      if (saved) return saved;
    } catch (_) {}
    return "";
  }
  function timeGreetingPool(displayName) {
    var h = new Date().getHours();
    if (h >= 5 && h < 11) {
      return [
        "Chào buổi sáng " + displayName + "! Nạp cà phê lên kèo thôi!",
        "Sáng tươi nha " + displayName + ", hôm nay có rảnh khum?"
      ];
    }
    if (h >= 11 && h < 14) {
      return [
        "Trưa rồi " + displayName + " ơi, ăn gì quay Gacha đi!",
        "Chào buổi trưa " + displayName + "! Nghỉ tay xem lịch chút nào!"
      ];
    }
    if (h >= 14 && h < 18) {
      return [
        "Chiều chill nha " + displayName + "! Tối nay đi đâu không?",
        displayName + " ơi, làm ly trà sữa rồi điền lịch nào!"
      ];
    }
    if (h >= 18 && h < 23) {
      return [
        "Tối vui nha " + displayName + "! Cả hội đang hóng kèo nè!",
        "Chào buổi tối " + displayName + ", vào xem ảnh mới đi!"
      ];
    }
    return [
      "Cú đêm " + displayName + " ơi, thức khuya quá nha!",
      displayName + " điền lịch xong đi ngủ sớm đi nè!"
    ];
  }
  function buildPersonalGreeting(name) {
    var clean = String(name || "").trim();
    if (!clean) {
      return pickFresh([
        "Chào mừng đến với hội lăng lăng!",
        "Hội lăng lăng xin chào, vào thôi nào!",
        "Mũ tím sẵn sàng, bấm vào trang chính đi!",
        "Chào bạn nhé! Có kèo mới đang đợi nè!",
        "Lăng lăng điểm danh nào, vô thôi!"
      ], "lr-last-splash-greet");
    }
    var k = normGreetingKey(clean);
    var generic = [
      "Chào " + clean + " nha! Lên kèo thôi nào!",
      "Yay! " + clean + " ghé chơi rồi nè!",
      "Hello " + clean + ", tuần này rảnh hôm nào?",
      clean + " tới rồi! Cả hội đang chờ kèo á!",
      "Mừng " + clean + " về nhà hội lăng lăng!",
      clean + " ơi, ghé tủ ảnh xem có gì mới chưa?",
      "Ơ " + clean + " đây rồi! Quay Gacha đi nào!"
    ];
    var custom = {
      second: [
        "Chào " + clean + " nha! Hôm nay đi chơi khum?",
        "Yay! " + clean + " tới rồi nè, lên kèo thôi!",
        clean + " ơi, tuần này có lịch rảnh chưa?",
        "Chốt kèo đi " + clean + ", cả hội chờ á!",
        "Bé Ma vẫy tay chào " + clean + " nhé!",
        clean + " về tới hội lăng lăng rồi nè!"
      ],
      sheep: [
        "Chào " + clean + " nha! Hôm nay đi chơi khum?",
        "Yay! " + clean + " tới rồi nè, lên kèo thôi!",
        clean + " ơi, tuần này có lịch rảnh chưa?",
        "Chốt kèo đi " + clean + ", cả hội chờ á!",
        "Bé Ma vẫy tay chào " + clean + " nhé!",
        clean + " về tới hội lăng lăng rồi nè!"
      ],
      princess: [
        "Chào công chúa " + clean + " nha! Rảnh chưa nè?",
        clean + " ơi, vào điền lịch đi chơi nào!",
        "Hôm nay " + clean + " muốn đi đâu nè?",
        "Bé Ma tung tim chào " + clean + " nhé!",
        clean + " ghé rồi! Mở sách ảnh xem đi!",
        "Mừng " + clean + " trở lại hội lăng lăng!"
      ],
      minthành: [
        "Yo " + clean + "! Hôm nay chốt kèo gì đây?",
        "Chào " + clean + " nha! Cả hội đang chờ nè!",
        clean + " ơi, quay Gacha xem ăn gì đi!",
        "Lên lịch lẹ đi " + clean + " kẻo trôi tuần!",
        "Bé Ma chào " + clean + " nhé! Quẩy thôi!",
        clean + " về tới hội lăng lăng rồi!"
      ],
      minthanh: [
        "Yo " + clean + "! Hôm nay chốt kèo gì đây?",
        "Chào " + clean + " nha! Cả hội đang chờ nè!",
        clean + " ơi, quay Gacha xem ăn gì đi!",
        "Lên lịch lẹ đi " + clean + " kẻo trôi tuần!",
        "Bé Ma chào " + clean + " nhé! Quẩy thôi!",
        clean + " về tới hội lăng lăng rồi!"
      ],
      thevinh: [
        "Chào " + clean + " nha! Vào chọn lịch đi chơi!",
        clean + " tới rồi! Quay Gacha thử chưa?",
        "Ê " + clean + ", tuần này rảnh buổi nào nè?",
        clean + " ơi, vào check tủ ảnh nhóm đi!",
        "Bé Ma múa mũ tím chào " + clean + "!",
        "Mừng " + clean + " về hội lăng lăng!"
      ],
      sonn: [
        "Chào " + clean + " nha! Rảnh là hú cả hội liền!",
        clean + " ơi, tuần này có kèo chưa nè?",
        "Yo " + clean + "! Ghé sách ảnh xem kỷ niệm đi!",
        clean + " tới rồi, chốt địa điểm thôi!",
        "Bé Ma chào " + clean + " nhé! Vui hết nấc!",
        "Mừng " + clean + " về lại hội lăng lăng!"
      ]
    };
    var pool = (custom[k] ? custom[k].concat(generic) : generic).concat(timeGreetingPool(clean));
    return pickFresh(pool, "lr-last-greet-" + (k || "guest"));
  }

  function spawnBurst() {
    if (!burstLayer || reducedMq.matches) return;
    var icons = [
      '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="#ff8db0" stroke="#35295d" stroke-width="1.8" d="M12 20s-7.5-4.8-9-9.5C2 6.8 4.8 4 8 4c1.9 0 3.3 1 4 2.4C12.7 5 14.1 4 16 4c3.2 0 6 2.8 5 6.5C19.5 15.2 12 20 12 20Z"/></svg>',
      '<svg viewBox="-17 -18 34 36" width="15" height="15"><path fill="#ffd95a" stroke="#35295d" stroke-width="2.4" stroke-linejoin="round" d="M0-15Q2-3 12 0Q2 2 0 15Q-2 3-12 0Q-2-3 0-15Z"/></svg>',
      '<svg viewBox="0 0 24 24" width="13" height="13"><circle cx="12" cy="12" r="7" fill="#a890ff" stroke="#35295d" stroke-width="2"/></svg>'
    ];
    for (var i = 0; i < 8; i++) {
      var el = document.createElement("span");
      el.className = "mascot-particle";
      el.innerHTML = icons[i % icons.length];
      burstLayer.appendChild(el);
      var ang = (-Math.PI * 0.92) + (i / 7) * (Math.PI * 0.84) + (Math.random() - 0.5) * 0.25;
      var dist = 58 + Math.random() * 44;
      var dx = Math.cos(ang) * dist;
      var dy = Math.sin(ang) * dist - 14;
      var rot = (Math.random() - 0.5) * 140;
      (function (node) {
        var anim = node.animate([
          { transform: "translate(0, 0) scale(0.4) rotate(0deg)", opacity: 0 },
          { transform: "translate(" + (dx * 0.55).toFixed(1) + "px, " + (dy * 0.55).toFixed(1) + "px) scale(1.1) rotate(" + (rot * 0.5).toFixed(1) + "deg)", opacity: 1, offset: 0.28 },
          { transform: "translate(" + dx.toFixed(1) + "px, " + (dy + 16).toFixed(1) + "px) scale(0.6) rotate(" + rot.toFixed(1) + "deg)", opacity: 0 }
        ], { duration: 760 + Math.random() * 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
        anim.onfinish = function () { node.remove(); };
      })(el);
    }
  }

  /* ---- Interaction spring state (shared by WebGL and fallback) ---- */
  var state = {
    rotY: 0, rotX: 0, vRotY: 0, vRotX: 0,
    targetY: 0, targetX: 0,
    lookX: 0, lookY: 0,
    cursorX: 0, cursorY: 0,
    dragging: false,
    moved: false,
    dragStartX: 0, dragStartY: 0,
    dragStartRY: 0, dragStartRX: 0,
    jumpY: 0, vJumpY: 0,
    happyT: 0,
    greetSpin: 0,
    greetSpinTarget: 0,
    welcomed: false,
    blink: 1, nextBlink: 2.8, blinkPhase: -1,
    calMode: 1, /* 1 = today's live date (default), 0 = check & heart grid */
    calFlip: 0,
    calFlipTarget: 0
  };

  function triggerInteract() {
    playPop();
    state.vJumpY = 5.4;
    state.happyT = 1.6;
    state.vRotY += 3.2;
    state.calMode = (state.calMode + 1) % 2;
    state.calFlipTarget += Math.PI * 2;
    if (typeof updateCalendarTexture === "function") updateCalendarTexture();
    spawnBurst();
    showBubble(nextQuip());
    wakeLoop();
  }

  stage.addEventListener("pointerdown", function (e) {
    if (e.button !== 0) return;
    stage.classList.remove("is-kbd-focus");
    state.dragging = true;
    state.moved = false;
    state.dragStartX = e.clientX;
    state.dragStartY = e.clientY;
    state.dragStartRY = state.rotY;
    state.dragStartRX = state.rotX;
    stage.classList.add("is-dragging");
    try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    wakeLoop();
  });
  stage.addEventListener("pointermove", function (e) {
    if (!state.dragging) return;
    var dx = e.clientX - state.dragStartX;
    var dy = e.clientY - state.dragStartY;
    if (Math.hypot(dx, dy) > 6) state.moved = true;
    state.rotY = state.dragStartRY + dx * 0.014;
    state.rotX = Math.max(-0.58, Math.min(0.58, state.dragStartRX + dy * 0.01));
    state.vRotY = 0;
    state.vRotX = 0;
  });
  function endDrag(e) {
    if (!state.dragging) return;
    state.dragging = false;
    stage.classList.remove("is-dragging");
    try { stage.releasePointerCapture(e.pointerId); } catch (_) {}
    if (!state.moved && e.type === "pointerup") {
      triggerInteract();
    }
    wakeLoop();
  }
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      triggerInteract();
    }
  });
  stage.addEventListener("keyup", function (e) {
    if (e.key === "Tab") stage.classList.add("is-kbd-focus");
  });
  stage.addEventListener("blur", function () {
    stage.classList.remove("is-kbd-focus");
  });
  window.addEventListener("pointermove", function (e) {
    if (reducedMq.matches || state.dragging) return;
    var r = stage.getBoundingClientRect();
    if (!r.width) return;
    var cx = r.left + r.width * 0.36; /* Bé Ma's head center */
    var cy = r.top + r.height * 0.44;
    state.cursorX = Math.max(-1, Math.min(1, (e.clientX - cx) / 280));
    state.cursorY = Math.max(-1, Math.min(1, (e.clientY - cy) / 240));
    wakeLoop();
  }, { passive: true });

  /* ---- WebGL init (with SVG fallback) ---- */
  var canvas = document.createElement("canvas");
  canvas.className = "hero-mascot-canvas";
  canvas.setAttribute("aria-hidden", "true");
  var gl = null;
  try {
    gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false }) ||
         canvas.getContext("experimental-webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
  } catch (_) {}

  var updateCalendarTexture = null;
  var wakeLoop = function () {};

  if (!gl) {
    /* Graceful CSS 3D fallback on original SVG (only shown when WebGL truly unavailable) */
    stage.classList.add("is-fallback");
    var svgFallback = stage.querySelector(".hero-mascot, svg");
    var rafFb = 0;
    wakeLoop = function () {
      if (rafFb) return;
      rafFb = requestAnimationFrame(stepFallback);
    };
    function stepFallback() {
      rafFb = 0;
      if (svgFallback && !reducedMq.matches) {
        var dy = state.jumpY > 0.01 ? -state.jumpY * 14 : 0;
        svgFallback.style.transform =
          "perspective(600px) translateY(" + dy.toFixed(1) + "px) rotateY(" + (state.rotY * 26).toFixed(1) + "deg) rotateX(" + (-state.rotX * 22).toFixed(1) + "deg) rotate(4deg)";
        state.rotY *= 0.88;
        state.rotX *= 0.88;
        state.jumpY = Math.max(0, state.jumpY + state.vJumpY * 0.016);
        state.vJumpY -= 16 * 0.016;
        if (Math.abs(state.rotY) > 0.01 || state.jumpY > 0.01) rafFb = requestAnimationFrame(stepFallback);
      }
    }
    return;
  }

  stage.classList.add("is-webgl");
  stage.insertBefore(canvas, stage.firstChild);

  /* ---- Tiny Column-Major Matrix Helpers ---- */
  function matId() {
    return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  }
  function matMul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }
  function mTranslate(x, y, z) {
    var m = matId(); m[12] = x; m[13] = y; m[14] = z; return m;
  }
  function mScale(x, y, z) {
    var m = matId(); m[0] = x; m[5] = y; m[10] = z; return m;
  }
  function mRotX(a) {
    var c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]);
  }
  function mRotY(a) {
    var c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]);
  }
  function mRotZ(a) {
    var c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]);
  }
  function mPerspective(fovRad, aspect, near, far) {
    var f = 1 / Math.tan(fovRad / 2);
    var nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }
  function mNormal3(m) {
    var a00 = m[0], a01 = m[1], a02 = m[2];
    var a10 = m[4], a11 = m[5], a12 = m[6];
    var a20 = m[8], a21 = m[9], a22 = m[10];
    var b01 = a22 * a11 - a12 * a21;
    var b11 = -a22 * a10 + a12 * a20;
    var b21 = a21 * a10 - a11 * a20;
    var det = a00 * b01 + a01 * b11 + a02 * b21 || 1;
    var inv = 1 / det;
    return new Float32Array([
      b01 * inv,
      (-a22 * a01 + a02 * a21) * inv,
      (a12 * a01 - a02 * a11) * inv,
      b11 * inv,
      (a22 * a00 - a02 * a20) * inv,
      (-a12 * a00 + a02 * a10) * inv,
      b21 * inv,
      (-a21 * a00 + a01 * a20) * inv,
      (a11 * a00 - a01 * a10) * inv
    ]);
  }

  /* ---- Shaders: Soft Sculpted Vinyl Clay + Subtle Rim + Inverted-Hull Outline ---- */
  var VS_MAIN = [
    "attribute vec3 aPos;",
    "attribute vec3 aNorm;",
    "attribute vec2 aUv;",
    "uniform mat4 uProj;",
    "uniform mat4 uView;",
    "uniform mat4 uModel;",
    "uniform mat3 uNormMat;",
    "varying vec3 vNorm;",
    "varying vec3 vWorldPos;",
    "varying vec2 vUv;",
    "void main() {",
    "  vec4 wp = uModel * vec4(aPos, 1.0);",
    "  vWorldPos = wp.xyz;",
    "  vNorm = normalize(uNormMat * aNorm);",
    "  vUv = aUv;",
    "  gl_Position = uProj * uView * wp;",
    "}"
  ].join("\n");

  var FS_MAIN = [
    "precision mediump float;",
    "varying vec3 vNorm;",
    "varying vec3 vWorldPos;",
    "varying vec2 vUv;",
    "uniform vec3 uColor;",
    "uniform vec3 uBottomTint;",
    "uniform float uUseTex;",
    "uniform sampler2D uTex;",
    "uniform float uSpec;",
    "uniform float uShininess;",
    "uniform float uRim;",
    "uniform float uAlpha;",
    "uniform float uIsShadow;",
    "uniform float uUnlit;",
    "void main() {",
    "  if (uIsShadow > 0.5) {",
    "    float d = length(vUv - vec2(0.5)) * 2.0;",
    "    float a = pow(max(0.0, 1.0 - d), 1.8) * uAlpha;",
    "    gl_FragColor = vec4(uColor, a);",
    "    return;",
    "  }",
    "  vec3 base = uUseTex > 0.5 ? texture2D(uTex, vUv).rgb : mix(uBottomTint, uColor, smoothstep(-0.78, 0.72, vWorldPos.y));",
    "  if (uUnlit > 0.5) {",
    "    gl_FragColor = vec4(base, uAlpha);",
    "    return;",
    "  }",
    "  vec3 N = normalize(vNorm);",
    "  vec3 V = normalize(vec3(0.0, 0.05, 5.25) - vWorldPos);",
    "  vec3 L1 = normalize(vec3(0.52, 0.74, 0.68));",
    "  vec3 L2 = normalize(vec3(-0.7, 0.25, 0.45));",
    "  float ndl = max(dot(N, L1), 0.0);",
    "  float ndl2 = max(dot(N, L2), 0.0);",
    "  float hemi = N.y * 0.5 + 0.5;",
    "  vec3 amb = mix(vec3(0.76, 0.72, 0.92), vec3(1.0, 0.99, 1.0), hemi) * 0.66;",
    "  vec3 diff = vec3(1.0, 0.985, 0.96) * (pow(ndl, 0.85) * 0.44) + vec3(0.86, 0.82, 1.0) * (ndl2 * 0.14);",
    "  vec3 H = normalize(L1 + V);",
    "  float spec = pow(max(dot(N, H), 0.0), uShininess) * uSpec;",
    "  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.7) * uRim;",
    "  vec3 col = base * (amb + diff) + vec3(1.0) * spec + vec3(0.95, 0.92, 1.0) * rim;",
    "  gl_FragColor = vec4(col, uAlpha);",
    "}"
  ].join("\n");

  var VS_OUTLINE = [
    "attribute vec3 aPos;",
    "attribute vec3 aNorm;",
    "uniform mat4 uProj;",
    "uniform mat4 uView;",
    "uniform mat4 uModel;",
    "uniform float uOutW;",
    "void main() {",
    "  vec3 p = aPos + normalize(aNorm) * uOutW;",
    "  gl_Position = uProj * uView * uModel * vec4(p, 1.0);",
    "}"
  ].join("\n");

  var FS_OUTLINE = [
    "precision mediump float;",
    "uniform vec3 uOutCol;",
    "void main() { gl_FragColor = vec4(uOutCol, 1.0); }"
  ].join("\n");

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  function makeProg(vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    return p;
  }

  var progMain = makeProg(VS_MAIN, FS_MAIN);
  var progOut = makeProg(VS_OUTLINE, FS_OUTLINE);

  var uMain = {
    aPos: gl.getAttribLocation(progMain, "aPos"),
    aNorm: gl.getAttribLocation(progMain, "aNorm"),
    aUv: gl.getAttribLocation(progMain, "aUv"),
    uProj: gl.getUniformLocation(progMain, "uProj"),
    uView: gl.getUniformLocation(progMain, "uView"),
    uModel: gl.getUniformLocation(progMain, "uModel"),
    uNormMat: gl.getUniformLocation(progMain, "uNormMat"),
    uColor: gl.getUniformLocation(progMain, "uColor"),
    uBottomTint: gl.getUniformLocation(progMain, "uBottomTint"),
    uUseTex: gl.getUniformLocation(progMain, "uUseTex"),
    uTex: gl.getUniformLocation(progMain, "uTex"),
    uSpec: gl.getUniformLocation(progMain, "uSpec"),
    uShininess: gl.getUniformLocation(progMain, "uShininess"),
    uRim: gl.getUniformLocation(progMain, "uRim"),
    uAlpha: gl.getUniformLocation(progMain, "uAlpha"),
    uIsShadow: gl.getUniformLocation(progMain, "uIsShadow"),
    uUnlit: gl.getUniformLocation(progMain, "uUnlit")
  };
  var uOut = {
    aPos: gl.getAttribLocation(progOut, "aPos"),
    aNorm: gl.getAttribLocation(progOut, "aNorm"),
    uProj: gl.getUniformLocation(progOut, "uProj"),
    uView: gl.getUniformLocation(progOut, "uView"),
    uModel: gl.getUniformLocation(progOut, "uModel"),
    uOutW: gl.getUniformLocation(progOut, "uOutW"),
    uOutCol: gl.getUniformLocation(progOut, "uOutCol")
  };

  function uploadMesh(pos, norm, uv, idx) {
    var bPos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bPos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    var bNorm = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bNorm);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(norm), gl.STATIC_DRAW);
    var bUv = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bUv);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
    var bIdx = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bIdx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    return { pos: bPos, norm: bNorm, uv: bUv, idx: bIdx, count: idx.length };
  }

  /* ---- Smooth procedural normals computation ---- */
  function computeNormals(pos, idx) {
    var norm = new Array(pos.length).fill(0);
    for (var i = 0; i < idx.length; i += 3) {
      var a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
      var ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      var vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      var nx = uy * vz - uz * vy;
      var ny = uz * vx - ux * vz;
      var nz = ux * vy - uy * vx;
      norm[a] += nx; norm[a + 1] += ny; norm[a + 2] += nz;
      norm[b] += nx; norm[b + 1] += ny; norm[b + 2] += nz;
      norm[c] += nx; norm[c + 1] += ny; norm[c + 2] += nz;
    }
    for (var k = 0; k < norm.length; k += 3) {
      var l = Math.hypot(norm[k], norm[k + 1], norm[k + 2]) || 1;
      norm[k] /= l; norm[k + 1] /= l; norm[k + 2] /= l;
    }
    return norm;
  }

  /* 1. Sphere */
  function buildSphere(lat, lon) {
    var pos = [], norm = [], uv = [], idx = [];
    for (var i = 0; i <= lat; i++) {
      var phi = (i / lat) * Math.PI;
      var sp = Math.sin(phi), cp = Math.cos(phi);
      for (var j = 0; j <= lon; j++) {
        var th = (j / lon) * Math.PI * 2;
        var ct = Math.cos(th), st = Math.sin(th);
        var x = sp * ct, y = cp, z = sp * st;
        pos.push(x, y, z);
        norm.push(x, y, z);
        uv.push(j / lon, i / lat);
      }
    }
    var stride = lon + 1;
    for (var ii = 0; ii < lat; ii++) {
      for (var jj = 0; jj < lon; jj++) {
        var a = ii * stride + jj, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    return uploadMesh(pos, norm, uv, idx);
  }

  /* 2. Bé Ma Ghost Body — plump dome head + gentle 5-wave scalloped skirt! */
  function buildGhostBody() {
    var lat = 30, lon = 42;
    var pos = [], uv = [], idx = [];
    for (var i = 0; i <= lat; i++) {
      var v = i / lat; /* 0 = crown top, 1 = bottom center */
      var y, r;
      if (v <= 0.42) {
        /* Plump marshmallow dome */
        var ph = (v / 0.42) * (Math.PI / 2);
        y = 0.24 + Math.cos(ph) * 0.62;
        r = Math.sin(ph) * 0.56;
      } else if (v <= 0.86) {
        /* Smooth torso flaring subtly into wavy ghost skirt */
        var tv = (v - 0.42) / 0.44;
        y = 0.24 - tv * 0.94;
        r = 0.56 + tv * 0.14 + Math.sin(tv * Math.PI) * 0.03;
      } else {
        /* Tuck softly underneath to seal bottom cleanly */
        var bv = (v - 0.86) / 0.14;
        y = -0.70 - Math.sin(bv * Math.PI * 0.5) * 0.08;
        r = 0.70 * (1 - bv * bv);
      }
      var waveFade = v < 0.45 ? 0 : (v < 0.88 ? Math.pow((v - 0.45) / 0.43, 1.35) : Math.max(0, 1 - (v - 0.88) / 0.12));
      for (var j = 0; j <= lon; j++) {
        var th = (j / lon) * Math.PI * 2;
        var waveR = 1 + Math.cos(th * 5 + 0.35) * 0.095 * waveFade;
        var waveY = Math.sin(th * 5 + 0.6) * 0.095 * waveFade;
        var rr = r * waveR;
        var x = rr * Math.cos(th);
        var z = rr * Math.sin(th) * 0.88; /* slightly cuddly oval front-to-back */
        pos.push(x, y + waveY, z);
        uv.push(j / lon, v);
      }
    }
    var stride = lon + 1;
    for (var ii = 0; ii < lat; ii++) {
      for (var jj = 0; jj < lon; jj++) {
        var a = ii * stride + jj, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    return uploadMesh(pos, computeNormals(pos, idx), uv, idx);
  }

  /* 3. Torus (for 3 yellow spiral binding rings!) */
  function buildTorus(R, r, segU, segV) {
    var pos = [], norm = [], uv = [], idx = [];
    for (var i = 0; i <= segU; i++) {
      var u = (i / segU) * Math.PI * 2;
      var cu = Math.cos(u), su = Math.sin(u);
      for (var j = 0; j <= segV; j++) {
        var v = (j / segV) * Math.PI * 2;
        var cv = Math.cos(v), sv = Math.sin(v);
        var x = (R + r * cv) * cu;
        var y = (R + r * cv) * su;
        var z = r * sv;
        pos.push(x, y, z);
        norm.push(cv * cu, cv * su, sv);
        uv.push(i / segU, j / segV);
      }
    }
    var stride = segV + 1;
    for (var ii = 0; ii < segU; ii++) {
      for (var jj = 0; jj < segV; jj++) {
        var a = ii * stride + jj, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    return uploadMesh(pos, norm, uv, idx);
  }

  /* 4. Rounded extruded slab (calendar body & front page!) */
  function roundedOutline(w, h, rad, seg) {
    var pts = [];
    var hw = w / 2, hh = h / 2;
    var corners = [
      [hw - rad, hh - rad, 0, Math.PI / 2],
      [-hw + rad, hh - rad, Math.PI / 2, Math.PI],
      [-hw + rad, -hh + rad, Math.PI, Math.PI * 1.5],
      [hw - rad, -hh + rad, Math.PI * 1.5, Math.PI * 2]
    ];
    for (var c = 0; c < 4; c++) {
      var cc = corners[c];
      for (var s = 0; s <= seg; s++) {
        var a = cc[2] + (s / seg) * (cc[3] - cc[2]);
        pts.push([cc[0] + Math.cos(a) * rad, cc[1] + Math.sin(a) * rad]);
      }
    }
    return pts;
  }
  function buildRoundedSlab(w, h, depth, rad) {
    var ring = roundedOutline(w, h, rad, 5);
    var n = ring.length, hd = depth / 2;
    var pos = [], norm = [], uv = [], idx = [];
    /* Front face */
    var fi = 0;
    pos.push(0, 0, hd); norm.push(0, 0, 1); uv.push(0.5, 0.5);
    for (var i = 0; i < n; i++) {
      pos.push(ring[i][0], ring[i][1], hd);
      norm.push(0, 0, 1);
      uv.push(ring[i][0] / w + 0.5, 0.5 - ring[i][1] / h);
    }
    for (var i2 = 0; i2 < n; i2++) {
      idx.push(fi, fi + 1 + i2, fi + 1 + ((i2 + 1) % n));
    }
    /* Back face */
    var bi = pos.length / 3;
    pos.push(0, 0, -hd); norm.push(0, 0, -1); uv.push(0.5, 0.5);
    for (var j = 0; j < n; j++) {
      pos.push(ring[j][0], ring[j][1], -hd);
      norm.push(0, 0, -1);
      uv.push(0.5 - ring[j][0] / w, 0.5 - ring[j][1] / h);
    }
    for (var j2 = 0; j2 < n; j2++) {
      idx.push(bi, bi + 1 + ((j2 + 1) % n), bi + 1 + j2);
    }
    /* Side wall */
    var si = pos.length / 3;
    for (var k = 0; k < n; k++) {
      var p0 = ring[k], p1 = ring[(k + 1) % n];
      var dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      var nl = Math.hypot(dx, dy) || 1;
      var nx = dy / nl, ny = -dx / nl;
      pos.push(p0[0], p0[1], hd, p0[0], p0[1], -hd, p1[0], p1[1], hd, p1[0], p1[1], -hd);
      norm.push(nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0);
      uv.push(0, 0, 0, 1, 1, 0, 1, 1);
      var b0 = si + k * 4;
      idx.push(b0, b0 + 1, b0 + 2, b0 + 2, b0 + 1, b0 + 3);
    }
    return uploadMesh(pos, norm, uv, idx);
  }
  function buildFrontPlane(w, h, rad) {
    var ring = roundedOutline(w, h, rad, 5);
    var n = ring.length;
    var pos = [0, 0, 0], norm = [0, 0, 1], uv = [0.5, 0.5], idx = [];
    for (var i = 0; i < n; i++) {
      pos.push(ring[i][0], ring[i][1], 0);
      norm.push(0, 0, 1);
      uv.push(ring[i][0] / w + 0.5, 0.5 - ring[i][1] / h);
    }
    for (var j = 0; j < n; j++) idx.push(0, 1 + j, 1 + ((j + 1) % n));
    return uploadMesh(pos, norm, uv, idx);
  }

  /* 5. Puffy 3D Heart */
  function buildHeart() {
    var seg = 32, rings = 5;
    var outline = [];
    for (var i = 0; i < seg; i++) {
      var t = (i / seg) * Math.PI * 2;
      var x = 16 * Math.pow(Math.sin(t), 3) / 17.5;
      var y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17.5;
      outline.push([x, y]);
    }
    var pos = [], uv = [], idx = [];
    /* Front hemisphere (+Z) and back hemisphere (-Z) */
    for (var side = 0; side < 2; side++) {
      var sz = side === 0 ? 1 : -1;
      var base = pos.length / 3;
      pos.push(0, 0.04, sz * 0.36); uv.push(0.5, 0.5);
      for (var r = 1; r <= rings; r++) {
        var f = r / rings;
        var z = sz * 0.36 * Math.cos(f * Math.PI * 0.5);
        for (var j = 0; j < seg; j++) {
          pos.push(outline[j][0] * f, outline[j][1] * f, z);
          uv.push(outline[j][0] * f * 0.5 + 0.5, 0.5 - outline[j][1] * f * 0.5);
        }
      }
      for (var j2 = 0; j2 < seg; j2++) {
        var next = (j2 + 1) % seg;
        /* Heart parametric curve runs clockwise, so invert winding to face outward */
        if (side === 0) idx.push(base, base + 1 + next, base + 1 + j2);
        else idx.push(base, base + 1 + j2, base + 1 + next);
      }
      for (var r2 = 1; r2 < rings; r2++) {
        var rStart = base + 1 + (r2 - 1) * seg;
        var rNext = base + 1 + r2 * seg;
        for (var k = 0; k < seg; k++) {
          var kn = (k + 1) % seg;
          if (side === 0) idx.push(rStart + k, rStart + kn, rNext + k, rStart + kn, rNext + kn, rNext + k);
          else idx.push(rStart + k, rNext + k, rStart + kn, rStart + kn, rNext + k, rNext + kn);
        }
      }
    }
    return uploadMesh(pos, computeNormals(pos, idx), uv, idx);
  }

  /* 6. Puffed 3D 4-Point Sparkle Star */
  function buildSparkle() {
    var pts = [], seg = 8;
    for (var i = 0; i < seg; i++) {
      var a = (i / seg) * Math.PI * 2;
      var rad = i % 2 === 0 ? 1.0 : 0.34;
      pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
    }
    var pos = [0, 0, 0.28], uv = [0.5, 0.5], idx = [];
    for (var j = 0; j < seg; j++) { pos.push(pts[j][0], pts[j][1], 0); uv.push(0.5, 0.5); }
    for (var k = 0; k < seg; k++) idx.push(0, 1 + k, 1 + ((k + 1) % seg));
    var b = pos.length / 3;
    pos.push(0, 0, -0.28); uv.push(0.5, 0.5);
    for (var j2 = 0; j2 < seg; j2++) { pos.push(pts[j2][0], pts[j2][1], 0); uv.push(0.5, 0.5); }
    for (var k2 = 0; k2 < seg; k2++) idx.push(b, b + 1 + ((k2 + 1) % seg), b + 1 + k2);
    return uploadMesh(pos, computeNormals(pos, idx), uv, idx);
  }

  /* 6b. Cute 3D Purple Witch Hat Brim & Bent Cone */
  function buildWitchBrim() {
    var segP = 12, segT = 36;
    var pos = [], uv = [], idx = [];
    for (var i = 0; i <= segP; i++) {
      var phi = (i / segP) * Math.PI * 2;
      var cp = Math.cos(phi), sp = Math.sin(phi);
      for (var j = 0; j <= segT; j++) {
        var th = (j / segT) * Math.PI * 2;
        var rr = 0.34 + 0.32 * cp;
        var wave = Math.max(0, (rr - 0.28) / 0.38);
        var curl = wave * wave * 0.065 + wave * Math.sin(th * 3 + 0.5) * 0.032;
        var x = rr * Math.cos(th);
        var z = rr * Math.sin(th);
        var y = 0.045 * sp + curl;
        pos.push(x, y, z);
        uv.push(j / segT, i / segP);
      }
    }
    var stride = segT + 1;
    for (var ii = 0; ii < segP; ii++) {
      for (var jj = 0; jj < segT; jj++) {
        var a = ii * stride + jj, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    return uploadMesh(pos, computeNormals(pos, idx), uv, idx);
  }
  function buildWitchCone() {
    var segV = 18, segT = 30;
    var pos = [], uv = [], idx = [];
    for (var i = 0; i <= segV; i++) {
      var v = i / segV;
      var cx = -Math.pow(v, 1.95) * 0.26;
      var cy = v * 0.68 - Math.pow(v, 3.0) * 0.08;
      var cz = -Math.pow(v, 2.05) * 0.14;
      var r = Math.max(0.002, 0.37 * Math.pow(1 - v, 0.86) + Math.sin(v * Math.PI) * 0.025);
      for (var j = 0; j <= segT; j++) {
        var th = (j / segT) * Math.PI * 2;
        var x = cx + r * Math.cos(th);
        var z = cz + r * Math.sin(th);
        pos.push(x, cy, z);
        uv.push(j / segT, v);
      }
    }
    var stride = segT + 1;
    for (var ii = 0; ii < segV; ii++) {
      for (var jj = 0; jj < segT; jj++) {
        var a = ii * stride + jj, b = a + 1, c = a + stride, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    return uploadMesh(pos, computeNormals(pos, idx), uv, idx);
  }

  /* 7. Ground Contact Shadow Quad */
  function buildQuad() {
    return uploadMesh(
      [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1],
      [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
      [0, 0, 1, 0, 1, 1, 0, 1],
      [0, 2, 1, 0, 3, 2]
    );
  }

  /* ---- Dynamic Crisp Calendar Front Texture (512x460 Canvas2D -> WebGL) ---- */
  var calCanvas = document.createElement("canvas");
  calCanvas.width = 512; calCanvas.height = 460;
  var calCtx = calCanvas.getContext("2d");
  var calTex = gl.createTexture();

  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  updateCalendarTexture = function () {
    var c = calCtx;
    c.clearRect(0, 0, 512, 460);
    /* Crisp white paper base */
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 512, 460);

    /* Purple header band */
    var grad = c.createLinearGradient(0, 0, 80, 134);
    grad.addColorStop(0, "#a993ff");
    grad.addColorStop(1, "#6b47ee");
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 134);

    /* Header glossy subtle sheen near top */
    c.strokeStyle = "rgba(255,255,255,0.28)";
    c.lineWidth = 6;
    c.lineCap = "round";
    c.beginPath(); c.moveTo(46, 22); c.lineTo(466, 22); c.stroke();

    /* Dark violet punched holes under the 3 yellow spiral rings */
    [118, 256, 394].forEach(function (hx) {
      c.fillStyle = "#35295d";
      c.beginPath(); c.arc(hx, 30, 18, 0, Math.PI * 2); c.fill();
    });

    /* Crisp bold live month title */
    var now = new Date();
    var mText = "THÁNG " + (now.getMonth() + 1);
    c.fillStyle = "#ffffff";
    c.font = "800 58px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(mText, 256, 92);

    if (state.calMode === 0) {
      /* Classic cute grid matching original mascot illustration */
      var cols = [54, 198, 342];
      var rows = [176, 300];
      c.fillStyle = "#dfd7ff";
      for (var r = 0; r < 2; r++) {
        for (var col = 0; col < 3; col++) {
          rrect(c, cols[col], rows[r], 116, 98, 22);
          c.fill();
        }
      }
      /* Pink heart on top-right tile */
      c.save();
      c.translate(400, 226);
      c.fillStyle = "#ff8da8";
      c.strokeStyle = "#35295d";
      c.lineWidth = 9;
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(0, 32);
      c.bezierCurveTo(-48, 2, -46, -42, -14, -36);
      c.bezierCurveTo(-4, -34, 0, -24, 0, -22);
      c.bezierCurveTo(0, -24, 4, -34, 14, -36);
      c.bezierCurveTo(46, -42, 48, 2, 0, 32);
      c.fill(); c.stroke();
      c.restore();

      /* Bold purple checkmark across bottom-middle tile */
      c.strokeStyle = "#6b47ee";
      c.lineWidth = 24;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(198, 348);
      c.lineTo(240, 392);
      c.lineTo(318, 304);
      c.stroke();
    } else {
      /* Live today's date mode (default; click toggles to grid) */
      var dayNum = String(now.getDate());
      var weekdays = ["CHỦ NHẬT", "THỨ HAI", "THỨ BA", "THỨ TƯ", "THỨ NĂM", "THỨ SÁU", "THỨ BẢY"];
      c.fillStyle = "#6c4cf1";
      c.font = "800 212px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(dayNum, 256, 266);

      c.fillStyle = "#f24d73";
      c.font = "800 52px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
      c.fillText(weekdays[now.getDay()] + " · RẢNH!", 256, 394, 456);
    }

    gl.bindTexture(gl.TEXTURE_2D, calTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, calCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  updateCalendarTexture();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { updateCalendarTexture(); });
  }

  /* Build meshes once */
  var MESH = {
    sphere: buildSphere(14, 18),
    ghost: buildGhostBody(),
    ring: buildTorus(0.115, 0.044, 18, 12),
    board: buildRoundedSlab(1.16, 1.12, 0.16, 0.16),
    paper: buildRoundedSlab(1.06, 1.02, 0.09, 0.12),
    front: buildFrontPlane(1.04, 1.00, 0.11),
    heart: buildHeart(),
    sparkle: buildSparkle(),
    witchBrim: buildWitchBrim(),
    witchCone: buildWitchCone(),
    hatBand: buildTorus(0.355, 0.048, 28, 12),
    shadow: buildQuad()
  };

  /* Helper to draw a mesh with optional subtle toon outline */
  var projMat = matId(), viewMat = mTranslate(0, -0.16, -5.52);
  var OUT_COL = [0.22, 0.17, 0.40]; /* #382b66 matching original illustration ink */

  function bindMesh(progLoc, mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pos);
    gl.enableVertexAttribArray(progLoc.aPos);
    gl.vertexAttribPointer(progLoc.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.norm);
    gl.enableVertexAttribArray(progLoc.aNorm);
    gl.vertexAttribPointer(progLoc.aNorm, 3, gl.FLOAT, false, 0, 0);
    if (progLoc.aUv >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uv);
      gl.enableVertexAttribArray(progLoc.aUv);
      gl.vertexAttribPointer(progLoc.aUv, 2, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
  }

  function drawPart(mesh, model, opts) {
    /* Optional subtle inverted-hull outline pass for adorable vinyl-toy clarity */
    if (opts.outline && opts.outline > 0) {
      gl.useProgram(progOut);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      bindMesh(uOut, mesh);
      gl.uniformMatrix4fv(uOut.uProj, false, projMat);
      gl.uniformMatrix4fv(uOut.uView, false, viewMat);
      gl.uniformMatrix4fv(uOut.uModel, false, model);
      gl.uniform1f(uOut.uOutW, opts.outline);
      gl.uniform3fv(uOut.uOutCol, OUT_COL);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
      gl.cullFace(gl.BACK);
    }

    gl.useProgram(progMain);
    if (opts.noCull) gl.disable(gl.CULL_FACE);
    else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
    bindMesh(uMain, mesh);
    gl.uniformMatrix4fv(uMain.uProj, false, projMat);
    gl.uniformMatrix4fv(uMain.uView, false, viewMat);
    gl.uniformMatrix4fv(uMain.uModel, false, model);
    gl.uniformMatrix3fv(uMain.uNormMat, false, mNormal3(model));
    gl.uniform3fv(uMain.uColor, opts.color || [1, 1, 1]);
    gl.uniform3fv(uMain.uBottomTint, opts.bottom || opts.color || [1, 1, 1]);
    gl.uniform1f(uMain.uUseTex, opts.tex ? 1 : 0);
    if (opts.tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, opts.tex);
      gl.uniform1i(uMain.uTex, 0);
    }
    gl.uniform1f(uMain.uSpec, opts.spec != null ? opts.spec : 0.25);
    gl.uniform1f(uMain.uShininess, opts.shine != null ? opts.shine : 26);
    gl.uniform1f(uMain.uRim, opts.rim != null ? opts.rim : 0.28);
    gl.uniform1f(uMain.uAlpha, opts.alpha != null ? opts.alpha : 1);
    gl.uniform1f(uMain.uIsShadow, opts.shadow ? 1 : 0);
    gl.uniform1f(uMain.uUnlit, opts.unlit ? 1 : 0);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  function resize() {
    var r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.max(1, Math.round(r.width * dpr));
    var h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    projMat = mPerspective(0.60, w / h, 0.5, 30);
  }
  resize();
  window.addEventListener("resize", resize);

  /* ---- Main animation loop ---- */
  var vis = true, raf = 0, lastTime = 0, clock = 0;

  function renderFrame(t) {
    resize();
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    var idleBob = Math.sin(t * 2.1) * 0.055;
    var happyAmt = Math.min(1, state.happyT);
    var squash = 1 + Math.sin(state.jumpY * 2.2) * 0.05 - happyAmt * Math.sin(t * 18) * 0.025;
    var stretchX = 1 / Math.sqrt(Math.max(0.75, squash));

    /* Soft contact shadow beneath Bé Ma + calendar */
    var shadowScale = Math.max(0.55, 1 - state.jumpY * 0.25);
    gl.depthMask(false);
    var shM = matMul(mTranslate(0.08, -0.96, 0.0), mScale(1.38 * shadowScale, 1, 0.72 * shadowScale));
    drawPart(MESH.shadow, shM, {
      color: [0.34, 0.25, 0.65],
      alpha: Math.max(0.08, 0.24 - state.jumpY * 0.06),
      shadow: true,
      noCull: true
    });
    gl.depthMask(true);

    /* Root group transform (drag orbit + cursor lean + welcome 360° spin + jump) */
    var rootM = matMul(mTranslate(0.0, idleBob + state.jumpY * 0.44, 0.0), mRotY(state.rotY + state.greetSpin));
    rootM = matMul(rootM, mRotX(state.rotX));

    /* ---- Bé Ma Ghost ---- */
    var ghostM = matMul(rootM, mTranslate(-0.46, 0.0, 0.06));
    ghostM = matMul(ghostM, mRotZ(Math.sin(t * 1.45) * 0.035));
    ghostM = matMul(ghostM, mScale(stretchX, squash, stretchX));

    drawPart(MESH.ghost, ghostM, {
      color: [1.0, 0.995, 1.0],
      bottom: [0.85, 0.82, 1.0],
      spec: 0.28,
      shine: 22,
      rim: 0.36,
      outline: 0.032
    });

    /* ---- Cute 3D Purple Witch Hat with Golden Band & Mini Pink Heart Charm ---- */
    var hatM = matMul(ghostM, mTranslate(-0.04, 0.72, -0.01));
    hatM = matMul(hatM, mRotZ(0.14 + Math.sin(t * 2.1 + 0.4) * 0.025));
    hatM = matMul(hatM, mRotX(-0.08));

    drawPart(MESH.witchBrim, hatM, {
      color: [0.48, 0.32, 0.93],
      bottom: [0.29, 0.17, 0.70],
      spec: 0.28,
      shine: 28,
      rim: 0.34,
      outline: 0.024
    });
    drawPart(MESH.witchCone, matMul(hatM, mTranslate(0, 0.01, 0)), {
      color: [0.54, 0.38, 0.96],
      bottom: [0.30, 0.18, 0.73],
      spec: 0.30,
      shine: 30,
      rim: 0.36,
      outline: 0.024
    });
    /* Golden ribbon band around cone base */
    var bandM = matMul(hatM, mTranslate(0, 0.075, 0));
    bandM = matMul(bandM, mRotX(Math.PI / 2));
    bandM = matMul(bandM, mScale(1.0, 1.0, 0.82));
    drawPart(MESH.hatBand, bandM, {
      color: [1.0, 0.85, 0.34],
      bottom: [0.95, 0.68, 0.14],
      spec: 0.65,
      shine: 44,
      rim: 0.24,
      outline: 0.018
    });
    /* Tiny glossy candy-pink heart charm pinned on front of the hat band */
    var charmM = matMul(hatM, mTranslate(0.06, 0.11, 0.39));
    charmM = matMul(charmM, mRotZ(-0.12));
    charmM = matMul(charmM, mScale(0.115, 0.115, 0.115));
    drawPart(MESH.heart, charmM, {
      color: [1.0, 0.60, 0.78],
      bottom: [0.96, 0.40, 0.62],
      spec: 0.68,
      shine: 46,
      rim: 0.28,
      outline: 0.018
    });

    /* Subtle eye tracking offset along front face */
    var ex = state.lookX * 0.055;
    var ey = -state.lookY * 0.04;
    var eyeScaleY = 0.128 * state.blink;
    var faceBase = matMul(ghostM, mRotZ(-0.08));

    /* Left & Right glossy plum eyes + white catchlights */
    [-0.175, 0.175].forEach(function (sx) {
      var eyeM = matMul(faceBase, mTranslate(sx + ex, 0.25 + ey, 0.475));
      eyeM = matMul(eyeM, mScale(0.072, Math.max(0.014, eyeScaleY), 0.048));
      drawPart(MESH.sphere, eyeM, {
        color: [0.18, 0.13, 0.32],
        bottom: [0.16, 0.11, 0.30],
        spec: 0.85,
        shine: 60,
        rim: 0.12
      });
      if (state.blink > 0.55) {
        var hlM = matMul(faceBase, mTranslate(sx + ex + 0.022, 0.295 + ey, 0.515));
        hlM = matMul(hlM, mScale(0.024, 0.028, 0.016));
        drawPart(MESH.sphere, hlM, { color: [1, 1, 1], unlit: true });
      }
    });

    /* Rosy blush cheeks */
    [-0.31, 0.31].forEach(function (sx) {
      var chM = matMul(faceBase, mTranslate(sx + ex * 0.35, 0.12 + ey * 0.2, 0.425));
      chM = matMul(chM, mScale(0.11, 0.064, 0.036));
      drawPart(MESH.sphere, chM, {
        color: [1.0, 0.67, 0.77],
        bottom: [1.0, 0.60, 0.73],
        spec: 0.08,
        rim: 0.14
      });
    });

    /* Happy smile mouth */
    var mOpen = 0.072 + happyAmt * 0.032 * (0.5 + 0.5 * Math.sin(t * 16));
    var mouthM = matMul(faceBase, mTranslate(ex * 0.5, 0.095 + ey * 0.3, 0.488));
    mouthM = matMul(mouthM, mScale(0.095, mOpen, 0.042));
    drawPart(MESH.sphere, mouthM, {
      color: [1.0, 0.50, 0.60],
      bottom: [0.92, 0.36, 0.49],
      spec: 0.16,
      rim: 0.1,
      outline: 0.018
    });

    /* Waving Left Arm (viewer's left) */
    var waveFreq = happyAmt > 0.05 ? 14.5 : 3.2;
    var waveAmp = happyAmt > 0.05 ? 0.48 : 0.20;
    var leftArm = matMul(ghostM, mTranslate(-0.56, -0.02, 0.04));
    leftArm = matMul(leftArm, mRotZ(0.85 + Math.sin(t * waveFreq) * waveAmp));
    leftArm = matMul(leftArm, mTranslate(-0.20, 0.0, 0.0));
    leftArm = matMul(leftArm, mScale(0.24, 0.135, 0.135));
    drawPart(MESH.sphere, leftArm, {
      color: [1, 0.995, 1],
      bottom: [0.85, 0.82, 1.0],
      spec: 0.26,
      rim: 0.34,
      outline: 0.032
    });

    /* ---- 3D Spiral Calendar (open & unobstructed beside Bé Ma!) ---- */
    var calSpin = state.calFlip;
    var calM = matMul(rootM, mTranslate(0.68, -0.04, 0.02));
    calM = matMul(calM, mRotZ(-0.14 + Math.sin(t * 1.9 + 0.8) * 0.025));
    calM = matMul(calM, mRotY(-0.16 + calSpin));

    /* Thick purple hardcover board */
    drawPart(MESH.board, matMul(calM, mTranslate(0, 0, -0.055)), {
      color: [0.50, 0.36, 0.93],
      bottom: [0.35, 0.22, 0.78],
      spec: 0.26,
      shine: 28,
      rim: 0.30,
      outline: 0.028
    });
    /* White stacked paper block */
    drawPart(MESH.paper, matMul(calM, mTranslate(0, -0.01, 0.055)), {
      color: [1.0, 1.0, 1.0],
      bottom: [0.89, 0.86, 0.98],
      spec: 0.12,
      rim: 0.2,
      outline: 0.02
    });
    /* Dynamic crisp Canvas2D-textured front calendar page! */
    drawPart(MESH.front, matMul(calM, mTranslate(0, -0.01, 0.104)), {
      tex: calTex,
      spec: 0.08,
      shine: 20,
      rim: 0.1
    });
    /* 3 thick glossy yellow 3D spiral binding rings! */
    [-0.29, 0.0, 0.29].forEach(function (rx) {
      var ringM = matMul(calM, mTranslate(rx, 0.50, 0.06));
      ringM = matMul(ringM, mRotY(Math.PI / 2));
      drawPart(MESH.ring, ringM, {
        color: [1.0, 0.85, 0.34],
        bottom: [0.95, 0.68, 0.14],
        spec: 0.65,
        shine: 44,
        rim: 0.24,
        outline: 0.022
      });
    });

    /* Right Arm gently reaching toward the calendar edge (zero overlap over page content) */
    var rightArm = matMul(ghostM, mTranslate(0.54, -0.08, 0.28));
    rightArm = matMul(rightArm, mRotY(-0.35));
    rightArm = matMul(rightArm, mRotZ(-0.22 + happyAmt * 0.08 * Math.sin(t * 14)));
    rightArm = matMul(rightArm, mScale(0.24, 0.125, 0.135));
    drawPart(MESH.sphere, rightArm, {
      color: [1, 0.995, 1],
      bottom: [0.86, 0.83, 1.0],
      spec: 0.26,
      rim: 0.34,
      outline: 0.03
    });

    /* ---- Floating 3D Puffy Pink Heart above the Calendar ---- */
    var hBob = Math.sin(t * 2.5) * 0.075 + happyAmt * 0.16;
    var hM = matMul(rootM, mTranslate(0.56, 0.84 + hBob, 0.24));
    hM = matMul(hM, mRotZ(-0.18 + Math.sin(t * 1.8) * 0.09));
    hM = matMul(hM, mRotY(Math.sin(t * 1.4) * 0.28));
    hM = matMul(hM, mScale(0.24 + happyAmt * 0.05, 0.24 + happyAmt * 0.05, 0.24));
    drawPart(MESH.heart, hM, {
      color: [1.0, 0.62, 0.78],
      bottom: [0.98, 0.44, 0.65],
      spec: 0.62,
      shine: 44,
      rim: 0.30,
      outline: 0.022
    });

    /* ---- Two Floating Golden 4-Point Sparkle Stars ---- */
    var s1M = matMul(rootM, mTranslate(-1.24, 0.62 + Math.sin(t * 2.8 + 0.5) * 0.055, 0.22));
    s1M = matMul(s1M, mRotZ(t * 0.35));
    s1M = matMul(s1M, mScale(0.16, 0.16, 0.16));
    drawPart(MESH.sparkle, s1M, {
      color: [1.0, 0.90, 0.36],
      bottom: [0.98, 0.76, 0.20],
      spec: 0.72,
      shine: 42,
      rim: 0.24,
      outline: 0.018
    });

    var s2M = matMul(rootM, mTranslate(1.36, -0.46 + Math.sin(t * 2.4 + 2.0) * 0.055, 0.26));
    s2M = matMul(s2M, mRotZ(-t * 0.3));
    s2M = matMul(s2M, mScale(0.145, 0.145, 0.145));
    drawPart(MESH.sparkle, s2M, {
      color: [1.0, 0.90, 0.36],
      bottom: [0.98, 0.76, 0.20],
      spec: 0.72,
      shine: 42,
      rim: 0.24,
      outline: 0.018
    });
  }

  function step(now) {
    raf = 0;
    if (!stage.isConnected) {
      if (isSplash) {
        try { var lc = gl.getExtension("WEBGL_lose_context"); if (lc) lc.loseContext(); } catch (_) {}
      }
      return;
    }
    /* When splash screen is open, only animate splash 3D Bé Ma to save GPU */
    if (!isSplash && document.getElementById("splash")) return;
    if (!vis || document.hidden) return;
    if (!lastTime) lastTime = now;
    var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (!reducedMq.matches) {
      clock += dt;

      /* Snappy spring lean toward mouse cursor when not dragging (2 sub-steps for rock-solid speed) */
      if (!state.dragging) {
        state.targetY = state.cursorX * 0.30;
        state.targetX = state.cursorY * 0.18;
        var k = 190, damp = 17.5, sDt = dt * 0.5;
        for (var si = 0; si < 2; si++) {
          state.vRotY += ((state.targetY - state.rotY) * k - state.vRotY * damp) * sDt;
          state.vRotX += ((state.targetX - state.rotX) * k - state.vRotX * damp) * sDt;
          state.rotY += state.vRotY * sDt;
          state.rotX += state.vRotX * sDt;
        }
      }

      /* Fast responsive eye tracking */
      state.lookX += (state.cursorX - state.lookX) * Math.min(1, dt * 28);
      state.lookY += (state.cursorY - state.lookY) * Math.min(1, dt * 28);

      /* Welcome joyful 360° spin */
      if (Math.abs(state.greetSpinTarget - state.greetSpin) > 0.002) {
        state.greetSpin += (state.greetSpinTarget - state.greetSpin) * Math.min(1, dt * 5.8);
      } else {
        state.greetSpin = state.greetSpinTarget;
      }

      /* Jump spring physics */
      if (state.jumpY > 0 || state.vJumpY > 0) {
        state.jumpY += state.vJumpY * dt;
        state.vJumpY -= 19.5 * dt;
        if (state.jumpY <= 0) {
          state.jumpY = 0;
          if (state.vJumpY < -1.5) state.vJumpY = -state.vJumpY * 0.28;
          else state.vJumpY = 0;
        }
      }

      /* Happy decay & calendar flip smoothing */
      state.happyT = Math.max(0, state.happyT - dt);
      state.calFlip += (state.calFlipTarget - state.calFlip) * Math.min(1, dt * 9.5);

      /* Natural blink every 3–5.5s */
      state.nextBlink -= dt;
      if (state.nextBlink <= 0 && state.blinkPhase < 0) state.blinkPhase = 0;
      if (state.blinkPhase >= 0) {
        state.blinkPhase += dt / 0.16;
        if (state.blinkPhase >= 1) {
          state.blink = 1;
          state.blinkPhase = -1;
          state.nextBlink = 3.0 + Math.random() * 2.5;
        } else {
          state.blink = 1 - Math.sin(state.blinkPhase * Math.PI) * 0.88;
        }
      }
    }

    renderFrame(clock);

    if (!reducedMq.matches || state.jumpY > 0.001 || Math.abs(state.calFlipTarget - state.calFlip) > 0.01) {
      raf = requestAnimationFrame(step);
    }
  }

  wakeLoop = function () {
    if (!raf && vis && !document.hidden) {
      lastTime = performance.now();
      raf = requestAnimationFrame(step);
    }
  };

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) {
      vis = es[0].isIntersecting;
      if (vis) wakeLoop();
    }).observe(stage);
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) wakeLoop();
  });
  var lastGreetedName = "";

  function playWelcomeGreeting(force) {
    if (state.welcomed && !force) return;
    if (!stage.isConnected) return;
    state.welcomed = true;
    var visitor = resolveVisitorName();
    lastGreetedName = visitor;
    state.vJumpY = 7.2;
    state.happyT = 2.6;
    if (!reducedMq.matches) state.greetSpinTarget += Math.PI * 2;
    playPop();
    spawnBurst();
    setTimeout(function () { if (stage.isConnected) spawnBurst(); }, 340);
    showBubble(buildPersonalGreeting(visitor), 4200);
    wakeLoop();
  }

  function refreshGreeting(reason) {
    if (isSplash || !stage.isConnected) return;
    var b = window.__appBridge;
    var me = b && typeof b.currentUser === "function" ? b.currentUser() : null;
    if (!me || !me.name) return;
    var liveName = me.name;
    var bubbleShowing = bubbleEl && bubbleEl.classList.contains("is-show");
    if (reason === "rename" && liveName !== lastGreetedName) {
      lastGreetedName = liveName;
      state.vJumpY = 5.6;
      state.happyT = 1.9;
      spawnBurst();
      showBubble("Đã đổi tên thành " + liveName + " nha!", 3600);
      wakeLoop();
    } else if (state.welcomed && liveName !== lastGreetedName && bubbleShowing) {
      lastGreetedName = liveName;
      showBubble(buildPersonalGreeting(liveName), 4000);
    }
  }
  if (!isSplash) {
    window.__refreshMascotGreeting = refreshGreeting;
  }

  function waitForLiveUserThenGreet(triesLeft) {
    if (!stage.isConnected || document.getElementById("splash")) return;
    var b = window.__appBridge;
    var me = b && typeof b.currentUser === "function" ? b.currentUser() : null;
    if (me || triesLeft <= 0) {
      playWelcomeGreeting(false);
      return;
    }
    setTimeout(function () { waitForLiveUserThenGreet(triesLeft - 1); }, 100);
  }

  function scheduleWelcome() {
    if (isSplash) {
      setTimeout(function () {
        if (stage.isConnected && document.getElementById("splash")) {
          playWelcomeGreeting(false);
        }
      }, 480);
      return;
    }
    if (document.getElementById("splash")) return;
    setTimeout(function () { waitForLiveUserThenGreet(18); }, 320);
  }

  document.addEventListener("app:viewchange", function () {
    if (!isSplash) wakeLoop();
  });
  document.addEventListener("app:entered", function () {
    wakeLoop();
    if (!isSplash) {
      setTimeout(function () { waitForLiveUserThenGreet(18); }, 320);
    }
  });
  if (reducedMq.addEventListener) {
    reducedMq.addEventListener("change", function () { renderFrame(0); });
  }

  /* Render first crisp frame immediately, then animate + greet once per visit */
  renderFrame(0.6);
  wakeLoop();
  scheduleWelcome();
  }

  mountMascot3D(document.getElementById("splashMascotStage"));
  var sharedHeroStage = document.getElementById("heroMascotStage");
  mountMascot3D(sharedHeroStage);

  /* Di chuyển duy nhất 1 Bé Ma 3D WebGL sang header của tab đang mở (chỉ 1 WebGL context!) */
  function syncHeroMascotMount(view) {
    if (!sharedHeroStage) return;
    var v = view;
    if (!v) {
      if (document.body.classList.contains("gacha-view")) v = "gacha";
      else if (document.body.classList.contains("ph-view")) v = "photos";
      else if (document.body.classList.contains("members-view")) v = "members";
      else v = "lich";
    }
    var target = null;
    if (v === "gacha") target = document.querySelector("#view-gacha header.hero");
    else if (v === "photos") target = document.querySelector("#view-photos .wrap");
    else if (v === "members") target = document.querySelector("#view-members header.hero");
    else target = document.querySelector("main > header.hero");
    if (target && sharedHeroStage.parentNode !== target) {
      target.insertBefore(sharedHeroStage, target.firstChild);
    }
  }
  syncHeroMascotMount();
  document.addEventListener("app:viewchange", function (e) {
    syncHeroMascotMount(e && e.detail ? e.detail.view : null);
  });
  window.addEventListener("hashchange", function () { setTimeout(syncHeroMascotMount, 30); });
})();
