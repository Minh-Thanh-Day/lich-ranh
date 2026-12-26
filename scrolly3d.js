/* ============================================================================
   3D SCROLLYTELLING BOOKS ENGINE (Three.js 0.183.2 + GSAP ScrollTrigger)
   - Một Canvas WebGL cố định duy nhất (#scrolly3dCanvas, pointer-events: none)
   - Quyển 1: Sổ Lịch Rảnh 3D (bìa vải tím lavender, gáy sách cong, khối giấy dày,
     3 tờ lịch uốn cong lật theo tiến độ cuộn, mở ngang khớp vào bảng lịch thật)
   - Quyển 2: Album Kỷ Niệm 3D (bìa cứng tím pastel, viền tinh tế, sticker sao/tim,
     4 trang giấy kem photobook uốn cong lật theo cuộn, tự nạp ảnh & caption thật
     từ Google Drive một cách lazy + an toàn CORS, mở ra Album ảnh nhóm thật)
   - Hỗ trợ cuộn xuôi & cuộn ngược mượt mà, tối ưu mobile dọc, tự tắt render khi
     cả 2 sách đã giao quyền cho DOM thật để tiết kiệm tối đa GPU/pin.
   ============================================================================ */
import * as THREE from "./vendor/three/three.module.min.js";

(function () {
  "use strict";

  var loadingEl = document.getElementById("scrolly3dLoading");
  var stageEl = document.getElementById("scrolly3dStage");
  var canvasEl = document.getElementById("scrolly3dCanvas");
  var calRunwayEl = document.getElementById("sec-cal-scroll-runway");
  var albumRunwayEl = document.getElementById("sec-album-scroll-runway");
  var calShellEl = document.querySelector(".book-spread-shell--calendar");
  var albumShellEl = document.querySelector(".book-spread-shell--album");
  var introEl = document.getElementById("sec-intro");
  var introBtn = document.getElementById("introScrollBtn");
  var calHintText = document.getElementById("calRunwayText");
  var albumHintText = document.getElementById("albumRunwayText");

  function hideLoading() {
    if (loadingEl) loadingEl.classList.add("is-ready");
  }

  function enableFallbackMode() {
    document.body.classList.add("no-webgl-books");
    if (calShellEl) calShellEl.style.opacity = "1";
    if (albumShellEl) albumShellEl.style.opacity = "1";
    hideLoading();
  }

  /* Nút gợi ý cuộn xuống mở quyển lịch ở phần mở đầu */
  if (introBtn) {
    introBtn.addEventListener("click", function () {
      if (typeof window.switchAppView === "function") {
        window.switchAppView("lich", true);
      } else {
        var target = document.getElementById("sec-lich-ranh");
        if (target) target.scrollIntoView({ behavior: "smooth" });
      }
    });
  }

  var reducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || !stageEl || !canvasEl || !calRunwayEl || !albumRunwayEl) {
    enableFallbackMode();
    return;
  }

  var gsapRef = window.gsap;
  var ScrollTriggerRef = window.ScrollTrigger;
  if (!gsapRef || !ScrollTriggerRef) {
    enableFallbackMode();
    return;
  }
  gsapRef.registerPlugin(ScrollTriggerRef);
  if (window.ScrollToPlugin) {
    gsapRef.registerPlugin(window.ScrollToPlugin);
  }

  /* ---------- Khởi tạo duy nhất 1 WebGLRenderer với xử lý dự phòng an toàn ---------- */
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance"
    });
  } catch (err) {
    enableFallbackMode();
    return;
  }

  var isMobileViewport = function () {
    return (window.innerWidth || 1280) < 1024;
  };

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 0, 7.6);

  /* ---------- Ánh sáng Studio dịu mềm, tôn chất liệu bìa vải & độ cong trang giấy ---------- */
  var ambientLight = new THREE.AmbientLight(0xf9f6ff, 1.48);
  scene.add(ambientLight);

  var hemiLight = new THREE.HemisphereLight(0xffffff, 0xe4dbff, 0.72);
  hemiLight.position.set(0, 4, 3);
  scene.add(hemiLight);

  var keyLight = new THREE.DirectionalLight(0xfffaf2, 1.42);
  keyLight.position.set(2.8, 3.8, 5.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 16.0;
  keyLight.shadow.camera.left = -4.5;
  keyLight.shadow.camera.right = 4.5;
  keyLight.shadow.camera.top = 3.8;
  keyLight.shadow.camera.bottom = -3.8;
  keyLight.shadow.bias = -0.0008;
  keyLight.shadow.radius = 3.5;
  scene.add(keyLight);

  var rimLight = new THREE.DirectionalLight(0xd9ccff, 0.62);
  rimLight.position.set(-3.4, 1.6, 3.2);
  scene.add(rimLight);

  var maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1);

  /* ============================================================================
     TIỆN ÍCH VẼ TEXTURE CANVAS SẮC NÉT CHO BÌA SÁCH & TRANG GIẤY
     ============================================================================ */
  function roundRectPath(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawStar(ctx, cx, cy, r, fill, stroke) {
    ctx.save();
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var rad = i % 2 === 0 ? r : r * 0.42;
      var a = (i * Math.PI) / 4 - Math.PI / 2;
      var px = cx + Math.cos(a) * rad;
      var py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHeart(ctx, cx, cy, size, fill) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.34);
    ctx.bezierCurveTo(-size * 0.55, -size * 0.12, -size * 0.52, -size * 0.62, 0, -size * 0.24);
    ctx.bezierCurveTo(size * 0.52, -size * 0.62, size * 0.55, -size * 0.12, 0, size * 0.34);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  }

  function makeCanvasTex(w, h, painter) {
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    var ctx = cv.getContext("2d");
    painter(ctx, w, h);
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    return { tex: tex, canvas: cv, ctx: ctx };
  }

  /* Texture vân các lớp giấy xếp chồng nơi mép sách */
  var paperEdgeTex = makeCanvasTex(128, 256, function (ctx, w, h) {
    ctx.fillStyle = "#f6f1e7";
    ctx.fillRect(0, 0, w, h);
    for (var y = 0; y < h; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? "rgba(182, 168, 148, 0.30)" : "rgba(255, 255, 255, 0.65)";
      ctx.fillRect(0, y, w, 1.4);
    }
  }).tex;
  paperEdgeTex.wrapS = THREE.RepeatWrapping;
  paperEdgeTex.wrapT = THREE.RepeatWrapping;
  paperEdgeTex.repeat.set(1, 2);

  /* Texture bóng đổ tiếp xúc mềm mại dưới quyển sách */
  var contactShadowTex = makeCanvasTex(256, 256, function (ctx, w, h) {
    var g = ctx.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, w * 0.48);
    g.addColorStop(0, "rgba(38, 24, 92, 0.34)");
    g.addColorStop(0.52, "rgba(48, 32, 108, 0.16)");
    g.addColorStop(1, "rgba(48, 32, 108, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }).tex;

  /* ============================================================================
     VẼ BÌA & CÁC TRANG GIẤY CHO QUYỂN 1: QUYỂN LỊCH RẢNH 3D
     ============================================================================ */
  function createCalendarCoverTex() {
    var now = new Date();
    var monthLabel = "THÁNG " + (now.getMonth() + 1) + " · " + now.getFullYear();
    return makeCanvasTex(640, 840, function (ctx, w, h) {
      var bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#8f73f8");
      bg.addColorStop(0.52, "#6f50ea");
      bg.addColorStop(1, "#5536cf");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      /* Dải gáy sách bên trái */
      var spineGrad = ctx.createLinearGradient(0, 0, 56, 0);
      spineGrad.addColorStop(0, "rgba(32, 18, 88, 0.44)");
      spineGrad.addColorStop(0.7, "rgba(255, 255, 255, 0.12)");
      spineGrad.addColorStop(1, "rgba(32, 18, 88, 0.18)");
      ctx.fillStyle = spineGrad;
      ctx.fillRect(0, 0, 56, h);

      /* Khung viền dập nổi tinh tế */
      ctx.strokeStyle = "rgba(255, 245, 214, 0.56)";
      ctx.lineWidth = 3;
      roundRectPath(ctx, 72, 36, w - 106, h - 72, 28);
      ctx.stroke();

      ctx.setLineDash([7, 7]);
      ctx.strokeStyle = "rgba(255, 245, 214, 0.34)";
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, 84, 48, w - 130, h - 96, 22);
      ctx.stroke();
      ctx.setLineDash([]);

      /* Nhãn trên cùng */
      roundRectPath(ctx, 184, 92, 304, 42, 21);
      ctx.fillStyle = "rgba(255, 255, 255, 0.20)";
      ctx.fill();
      ctx.fillStyle = "#fff7dc";
      ctx.font = "700 20px 'Be Vietnam Pro', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SỔ LỊCH NHÓM · " + monthLabel, 336, 120);

      /* Minh hoạ tờ lịch nhỏ dễ thương ở giữa bìa */
      ctx.save();
      ctx.translate(336, 305);
      ctx.rotate(-0.035);
      roundRectPath(ctx, -138, -116, 276, 228, 28);
      ctx.fillStyle = "rgba(36, 20, 96, 0.24)";
      ctx.fill();

      roundRectPath(ctx, -142, -124, 276, 228, 28);
      ctx.fillStyle = "#ffffff";
      ctx.fill();

      /* Thanh đầu cuốn lịch */
      ctx.save();
      roundRectPath(ctx, -142, -124, 276, 66, 26);
      ctx.clip();
      var topCal = ctx.createLinearGradient(-142, -124, 134, -58);
      topCal.addColorStop(0, "#a78eff");
      topCal.addColorStop(1, "#7454ee");
      ctx.fillStyle = topCal;
      ctx.fillRect(-142, -124, 276, 70);
      ctx.restore();

      /* 3 khoen lò xo vàng */
      [-74, -4, 66].forEach(function (rx) {
        roundRectPath(ctx, rx - 10, -142, 20, 38, 10);
        ctx.fillStyle = "#ffd966";
        ctx.fill();
        ctx.strokeStyle = "#4d359e";
        ctx.lineWidth = 3;
        ctx.stroke();
      });

      /* Lưới ô lịch bên trong minh hoạ */
      var cellColors = ["#ece7ff", "#d9f5e7", "#ffe8d9", "#ece7ff", "#fff3cf", "#d9f5e7"];
      for (var r = 0; r < 2; r++) {
        for (var c = 0; c < 3; c++) {
          var cx = -104 + c * 74;
          var cy = -34 + r * 58;
          roundRectPath(ctx, cx, cy, 56, 42, 11);
          ctx.fillStyle = cellColors[r * 3 + c];
          ctx.fill();
        }
      }
      drawHeart(ctx, 72, -12, 24, "#ff87ab");
      ctx.strokeStyle = "#6c4cf1";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-24, 46);
      ctx.lineTo(-10, 59);
      ctx.lineTo(14, 32);
      ctx.stroke();
      ctx.restore();

      /* Tên nhóm nổi bật */
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 54px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
      ctx.fillText("Lằng nhằng", 336, 540);

      ctx.fillStyle = "#ffe58f";
      ctx.font = "800 44px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
      ctx.fillText("không lăng nhăng", 336, 594);

      /* Gạch chân vàng mềm */
      ctx.strokeStyle = "#ffd65c";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(176, 614);
      ctx.quadraticCurveTo(336, 602, 496, 615);
      ctx.stroke();

      ctx.fillStyle = "rgba(245, 240, 255, 0.92)";
      ctx.font = "600 22px 'Be Vietnam Pro', sans-serif";
      ctx.fillText("Bảng lịch rảnh trong tuần & Kèo đi chơi", 336, 668);

      roundRectPath(ctx, 214, 706, 244, 44, 22);
      ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 19px 'Be Vietnam Pro', sans-serif";
      ctx.fillText("Cuộn trang để mở sổ ↓", 336, 734);

      drawStar(ctx, 134, 188, 16, "#ffe074");
      drawStar(ctx, 536, 442, 18, "#ffe074");
      drawHeart(ctx, 146, 456, 22, "#ff9ebb");
    }).tex;
  }

  function createCalendarBackTex() {
    return makeCanvasTex(640, 840, function (ctx, w, h) {
      var bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#6c4de6");
      bg.addColorStop(1, "#5033c4");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255, 245, 214, 0.36)";
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, 44, 40, w - 88, h - 80, 26);
      ctx.stroke();
    }).tex;
  }

  function createCalendarPageTex(variant) {
    return makeCanvasTex(600, 790, function (ctx, w, h) {
      ctx.fillStyle = "#fcfbff";
      ctx.fillRect(0, 0, w, h);

      /* Bóng gáy giấy dịu */
      var g = ctx.createLinearGradient(0, 0, 44, 0);
      g.addColorStop(0, "rgba(74, 54, 142, 0.11)");
      g.addColorStop(1, "rgba(74, 54, 142, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 44, h);

      /* Lưới chấm sổ tay mảnh */
      ctx.fillStyle = "rgba(130, 112, 220, 0.13)";
      for (var y = 44; y < h - 36; y += 28) {
        for (var x = 44; x < w - 36; x += 28) {
          ctx.fillRect(x, y, 2, 2);
        }
      }

      /* Tiêu đề trang lịch */
      roundRectPath(ctx, 42, 38, 186, 30, 15);
      ctx.fillStyle = "#ece7ff";
      ctx.fill();
      ctx.fillStyle = "#6c4cf1";
      ctx.font = "700 15px 'Be Vietnam Pro', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(variant % 2 === 0 ? "● Bảng lịch cả nhóm" : "● Tháng & Sự kiện nhóm", 58, 58);

      ctx.fillStyle = "#2b2350";
      ctx.font = "800 33px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
      var headings = [
        "Lịch rảnh tuần này",
        "Ngày cả hội trùng lịch",
        "Kế hoạch lên kèo mới",
        "Tháng đi chơi rực rỡ",
        " Sổ hẹn hội Lăng nhăng"
      ];
      ctx.fillText(headings[variant % headings.length], 42, 106);

      if (variant % 2 === 0) {
        /* Vẽ bảng lịch 5 thành viên trực quan */
        var members = [
          { name: "Second", col: "#8b6ef6", pills: ["", "Tối", "", "Cả ngày", "Cả ngày"] },
          { name: "princess", col: "#ff85a8", pills: ["", "", "Tối", "Tối", "Cả ngày"] },
          { name: "MinThành", col: "#25b57e", pills: ["Tối", "", "", "Cả ngày", "Tối"] },
          { name: "The_vInH", col: "#f2a922", pills: ["", "", "Chiều", "Cả ngày", "Cả ngày"] },
          { name: "Sonn", col: "#4a90e2", pills: ["", "Tối", "", "Cả ngày", "Cả ngày"] }
        ];
        var days = ["T4", "T5", "T6", "T7", "CN"];
        roundRectPath(ctx, 38, 134, w - 76, 420, 22);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#e7e1fa";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = "#7a7299";
        ctx.font = "700 15px 'Be Vietnam Pro', sans-serif";
        ctx.fillText("Thành viên", 56, 168);
        days.forEach(function (d, di) {
          ctx.textAlign = "center";
          ctx.fillText(d, 224 + di * 66, 168);
        });

        members.forEach(function (m, mi) {
          var ry = 192 + mi * 68;
          ctx.fillStyle = m.col;
          ctx.beginPath();
          ctx.arc(68, ry + 18, 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "800 15px 'Baloo 2', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(m.name.charAt(0).toUpperCase(), 68, ry + 23);

          ctx.fillStyle = "#2b2350";
          ctx.font = "700 16px 'Be Vietnam Pro', sans-serif";
          ctx.textAlign = "left";
          ctx.fillText(m.name, 94, ry + 23);

          m.pills.forEach(function (p, pi) {
            var cx = 196 + pi * 66;
            roundRectPath(ctx, cx, ry, 56, 38, 11);
            if (p === "Cả ngày") {
              ctx.fillStyle = "#dcf6e8";
              ctx.fill();
              ctx.fillStyle = "#0e7c56";
              ctx.font = "700 11px 'Be Vietnam Pro', sans-serif";
              ctx.textAlign = "center";
              ctx.fillText("Cả ngày", cx + 28, ry + 23);
            } else if (p) {
              ctx.fillStyle = "#ffe9dc";
              ctx.fill();
              ctx.fillStyle = "#c4511c";
              ctx.font = "700 12px 'Be Vietnam Pro', sans-serif";
              ctx.textAlign = "center";
              ctx.fillText(p, cx + 28, ry + 23);
            } else {
              ctx.fillStyle = "#f4f1fc";
              ctx.fill();
              ctx.fillStyle = "#b4acd4";
              ctx.font = "600 16px 'Be Vietnam Pro', sans-serif";
              ctx.textAlign = "center";
              ctx.fillText("+", cx + 28, ry + 24);
            }
          });
        });

        /* Thẻ gợi ý ngày trùng lịch bên dưới */
        roundRectPath(ctx, 38, 578, w - 76, 152, 22);
        ctx.fillStyle = "#f3efff";
        ctx.fill();
        ctx.fillStyle = "#5b3fd4";
        ctx.textAlign = "left";
        ctx.font = "800 20px 'Baloo 2', sans-serif";
        ctx.fillText("★ Thứ 7 & Chủ nhật: Cả nhóm 5/5 cùng rảnh!", 60, 622);
        ctx.fillStyle = "#6c6390";
        ctx.font = "500 16px 'Be Vietnam Pro', sans-serif";
        ctx.fillText("Chốt địa điểm đi ăn & chụp ảnh kỷ niệm cuối tuần.", 60, 656);
        roundRectPath(ctx, 60, 676, 168, 34, 17);
        ctx.fillStyle = "#6c4cf1";
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 14px 'Be Vietnam Pro', sans-serif";
        ctx.fillText("+ Tạo sự kiện đi chơi", 80, 698);
      } else {
        /* Trang bên phải: Lịch tháng mini + thẻ sự kiện */
        roundRectPath(ctx, 38, 134, w - 76, 336, 22);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#e7e1fa";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = "#2b2350";
        ctx.font = "800 21px 'Baloo 2', sans-serif";
        ctx.textAlign = "left";
        ctx.fillText("Lịch tháng của hội", 62, 174);

        var wd = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
        wd.forEach(function (d, i) {
          ctx.fillStyle = i >= 5 ? "#e05282" : "#7c749e";
          ctx.font = "700 14px 'Be Vietnam Pro', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(d, 84 + i * 68, 210);
        });

        for (var day = 1; day <= 28; day++) {
          var col = (day - 1) % 7;
          var row = Math.floor((day - 1) / 7);
          var dx = 84 + col * 68;
          var dy = 246 + row * 52;
          var active = day === 19 || day === 20 || day === 27;
          if (active) {
            roundRectPath(ctx, dx - 22, dy - 22, 44, 38, 12);
            ctx.fillStyle = day === 20 ? "#6c4cf1" : "#ece6ff";
            ctx.fill();
          }
          ctx.fillStyle = day === 20 ? "#ffffff" : active ? "#5d3fd6" : "#3a3164";
          ctx.font = "700 16px 'Be Vietnam Pro', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(String(day), dx, dy + 3);
        }

        /* Thẻ sự kiện nhóm */
        roundRectPath(ctx, 38, 496, w - 76, 234, 22);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#e7e1fa";
        ctx.lineWidth = 2;
        ctx.stroke();

        roundRectPath(ctx, 62, 520, 148, 28, 14);
        ctx.fillStyle = "#fff3cf";
        ctx.fill();
        ctx.fillStyle = "#9a6d05";
        ctx.font = "700 13px 'Be Vietnam Pro', sans-serif";
        ctx.textAlign = "left";
        ctx.fillText("⏰ Sắp diễn ra", 76, 539);

        ctx.fillStyle = "#2b2350";
        ctx.font = "800 24px 'Baloo 2', sans-serif";
        ctx.fillText("Kèo đi chơi cuối tuần cả hội", 62, 582);

        ctx.fillStyle = "#6e6592";
        ctx.font = "500 16px 'Be Vietnam Pro', sans-serif";
        ctx.fillText("Vote địa điểm · Chốt ngân sách · Lưu vào lịch chung", 62, 616);

        ["Trà sữa & Boardgame", "Lẩu nướng tối T7", "Chụp Photobooth"].forEach(function (pl, idx) {
          roundRectPath(ctx, 62 + idx * 158, 646, 148, 40, 14);
          ctx.fillStyle = idx === 0 ? "#ece6ff" : "#f7f5fc";
          ctx.fill();
          ctx.fillStyle = "#5238c0";
          ctx.font = "700 12px 'Be Vietnam Pro', sans-serif";
          ctx.fillText(pl, 74 + idx * 158, 670);
        });
      }
    }).tex;
  }

  /* ============================================================================
     VẼ BÌA & CÁC TRANG PHOTOBOOK CHO QUYỂN 2: ALBUM ẢNH NHÓM TÍM PASTEL 3D
     (Tự động cập nhật ảnh & caption thật từ Google Drive khi dữ liệu sẵn sàng)
     ============================================================================ */
  function paintAlbumCover(ctx, w, h, photoCount, coverImg) {
    /* Nền tím pastel / lilac mềm mại kiểu cuốn photobook kỷ niệm */
    var bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#d7c8ff");
    bg.addColorStop(0.52, "#b59ef8");
    bg.addColorStop(1, "#9477ea");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    /* Gáy vải tím đậm hơn nhẹ ở mép trái */
    var spine = ctx.createLinearGradient(0, 0, 62, 0);
    spine.addColorStop(0, "rgba(76, 52, 152, 0.42)");
    spine.addColorStop(0.75, "rgba(255, 255, 255, 0.22)");
    spine.addColorStop(1, "rgba(76, 52, 152, 0.14)");
    ctx.fillStyle = spine;
    ctx.fillRect(0, 0, 62, h);

    /* Họa tiết chấm ánh sáng rất dịu */
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.beginPath();
    ctx.arc(490, 140, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(170, 680, 110, 0, Math.PI * 2);
    ctx.fill();

    /* Khung viền bìa tinh tế màu kem ánh vàng */
    ctx.strokeStyle = "rgba(255, 251, 242, 0.78)";
    ctx.lineWidth = 3;
    roundRectPath(ctx, 76, 38, w - 112, h - 76, 28);
    ctx.stroke();

    ctx.setLineDash([6, 8]);
    ctx.strokeStyle = "rgba(255, 251, 242, 0.50)";
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, 90, 52, w - 140, h - 104, 22);
    ctx.stroke();
    ctx.setLineDash([]);

    /* Nhãn kỷ niệm phía trên */
    roundRectPath(ctx, 196, 88, 284, 40, 20);
    ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
    ctx.fill();
    ctx.fillStyle = "#3f2c80";
    ctx.font = "700 18px 'Be Vietnam Pro', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PHOTOBOOK · KỶ NIỆM NHÓM", 338, 114);

    /* Khung ảnh Polaroid dán trên bìa cuốn album */
    ctx.save();
    ctx.translate(338, 326);
    ctx.rotate(-0.04);
    roundRectPath(ctx, -148, -142, 296, 300, 18);
    ctx.fillStyle = "rgba(56, 36, 120, 0.20)";
    ctx.fill();

    roundRectPath(ctx, -152, -148, 296, 300, 16);
    ctx.fillStyle = "#fffdf8";
    ctx.fill();

    /* Vùng ảnh trong khung Polaroid */
    ctx.save();
    roundRectPath(ctx, -132, -128, 256, 212, 10);
    ctx.clip();
    if (coverImg) {
      var iw = coverImg.naturalWidth || coverImg.width || 1;
      var ih = coverImg.naturalHeight || coverImg.height || 1;
      var sc = Math.max(256 / iw, 212 / ih);
      var dw = iw * sc;
      var dh = ih * sc;
      ctx.drawImage(coverImg, -dw * 0.5, -22 - dh * 0.5, dw, dh);
    } else {
      var pg = ctx.createLinearGradient(-132, -128, 124, 84);
      pg.addColorStop(0, "#ffe4ef");
      pg.addColorStop(0.5, "#e2d6ff");
      pg.addColorStop(1, "#cde8ff");
      ctx.fillStyle = pg;
      ctx.fillRect(-132, -128, 256, 212);

      /* Đồi mây pastel & mặt trời nhỏ xinh khi chờ ảnh Drive */
      ctx.fillStyle = "#fff4b8";
      ctx.beginPath();
      ctx.arc(64, -70, 26, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(138, 112, 236, 0.36)";
      ctx.beginPath();
      ctx.arc(-50, 74, 110, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "rgba(108, 76, 241, 0.46)";
      ctx.beginPath();
      ctx.arc(60, 86, 105, Math.PI, 0);
      ctx.fill();

      drawHeart(ctx, 0, -18, 42, "#ff8eb2");
      drawStar(ctx, -64, -56, 14, "#ffd966");
    }
    ctx.restore();

    /* Băng keo washi pastel dán góc trên Polaroid */
    ctx.save();
    ctx.rotate(0.08);
    roundRectPath(ctx, -54, -162, 108, 24, 6);
    ctx.fillStyle = "rgba(255, 224, 168, 0.84)";
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#4c3b84";
    ctx.font = "700 20px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Hội Lăng nhăng ♥", -4, 122);
    ctx.restore();

    /* Tiêu đề cuốn Album */
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 52px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
    ctx.fillText("Album Ảnh Nhóm", 338, 574);

    ctx.fillStyle = "#35256b";
    ctx.font = "800 34px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
    ctx.fillText("Lằng nhằng không lăng nhăng", 338, 622);

    var countStr =
      photoCount > 0
        ? photoCount + " kỷ niệm đã lưu trên Google Drive"
        : "Lưu giữ mọi chuyến đi chơi của cả hội";
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.font = "600 20px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(countStr, 338, 672);

    roundRectPath(ctx, 206, 706, 264, 44, 22);
    ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
    ctx.fill();
    ctx.fillStyle = "#35256b";
    ctx.font = "700 18px 'Be Vietnam Pro', sans-serif";
    ctx.fillText("Cuộn tiếp để lật trang ảnh ↓", 338, 734);

    /* Sticker sao & trái tim trang trí */
    drawStar(ctx, 134, 174, 18, "#fff0a6");
    drawStar(ctx, 534, 470, 20, "#fff0a6");
    drawStar(ctx, 514, 184, 13, "#ffffff");
    drawHeart(ctx, 142, 478, 24, "#ff99bb");
    drawHeart(ctx, 526, 650, 20, "#ffb3cc");
  }

  function paintAlbumInnerPage(ctx, w, h, slotA, slotB, pageNum) {
    /* Giấy kem nhẹ chuẩn photobook */
    ctx.fillStyle = "#fbf7ef";
    ctx.fillRect(0, 0, w, h);

    /* Bóng gáy sách dịu */
    var g = ctx.createLinearGradient(0, 0, 44, 0);
    g.addColorStop(0, "rgba(86, 64, 136, 0.11)");
    g.addColorStop(1, "rgba(86, 64, 136, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 44, h);

    /* Viền khung mảnh bên trong trang giấy kem */
    ctx.strokeStyle = "rgba(186, 166, 224, 0.34)";
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, 28, 26, w - 56, h - 52, 18);
    ctx.stroke();

    ctx.fillStyle = "#8a7bb8";
    ctx.font = "700 14px 'Be Vietnam Pro', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("✦ SỔ ẢNH KỶ NIỆM · HỘI LĂNG NHĂNG", 48, 56);
    ctx.textAlign = "right";
    ctx.fillText("Trang " + pageNum, w - 48, 56);

    function drawPolaroidSlot(slot, cx, cy, pw, ph, tilt, tapeColor, fallbackPal) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      /* Đổ bóng khung Polaroid */
      roundRectPath(ctx, -pw * 0.5 + 4, -ph * 0.5 + 7, pw, ph, 14);
      ctx.fillStyle = "rgba(62, 46, 112, 0.12)";
      ctx.fill();

      roundRectPath(ctx, -pw * 0.5, -ph * 0.5, pw, ph, 14);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#ece5d8";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      var imgW = pw - 32;
      var imgH = ph - 78;
      var imgX = -imgW * 0.5;
      var imgY = -ph * 0.5 + 16;

      ctx.save();
      roundRectPath(ctx, imgX, imgY, imgW, imgH, 8);
      ctx.clip();
      if (slot && slot.img) {
        var iw = slot.img.naturalWidth || slot.img.width || 1;
        var ih = slot.img.naturalHeight || slot.img.height || 1;
        var sc = Math.max(imgW / iw, imgH / ih);
        var dw = iw * sc;
        var dh = ih * sc;
        ctx.drawImage(slot.img, -dw * 0.5, imgY + imgH * 0.5 - dh * 0.5, dw, dh);
      } else {
        var fg = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
        fg.addColorStop(0, fallbackPal[0]);
        fg.addColorStop(1, fallbackPal[1]);
        ctx.fillStyle = fg;
        ctx.fillRect(imgX, imgY, imgW, imgH);

        ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
        ctx.beginPath();
        ctx.arc(imgX + imgW * 0.76, imgY + imgH * 0.28, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(116, 88, 222, 0.24)";
        ctx.beginPath();
        ctx.moveTo(imgX, imgY + imgH);
        ctx.quadraticCurveTo(imgX + imgW * 0.35, imgY + imgH * 0.52, imgX + imgW * 0.72, imgY + imgH);
        ctx.fill();

        ctx.fillStyle = "rgba(108, 76, 241, 0.32)";
        ctx.beginPath();
        ctx.moveTo(imgX + imgW * 0.28, imgY + imgH);
        ctx.quadraticCurveTo(imgX + imgW * 0.68, imgY + imgH * 0.48, imgX + imgW, imgY + imgH);
        ctx.fill();
      }
      ctx.restore();

      /* Băng keo washi dán đầu bức ảnh */
      ctx.save();
      ctx.rotate(-tilt * 0.6);
      roundRectPath(ctx, -44, -ph * 0.5 - 10, 88, 20, 5);
      ctx.fillStyle = tapeColor;
      ctx.fill();
      ctx.restore();

      /* Caption & ngày chụp thật từ dữ liệu ảnh nhóm */
      var title = (slot && (slot.caption || slot.title)) || "Khoảnh khắc cả hội đi chơi";
      if (title.length > 30) title = title.slice(0, 29) + "…";
      var sub = (slot && slot.date) || "Album Lăng nhăng";

      ctx.fillStyle = "#35295d";
      ctx.font = "700 17px 'Baloo 2', 'Be Vietnam Pro', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(title, 0, ph * 0.5 - 32);

      ctx.fillStyle = "#8a7fae";
      ctx.font = "500 13px 'Be Vietnam Pro', sans-serif";
      ctx.fillText(sub, 0, ph * 0.5 - 13);

      ctx.restore();
    }

    var pals = [
      ["#ffdce8", "#d7c9ff"],
      ["#d4f0ff", "#e5d4ff"],
      ["#fff0cb", "#ffd6e6"],
      ["#d9f6e8", "#cfe4ff"]
    ];

    drawPolaroidSlot(
      slotA,
      w * 0.48,
      244,
      432,
      292,
      pageNum % 2 === 0 ? -0.03 : 0.028,
      "rgba(211, 194, 255, 0.82)",
      pals[pageNum % pals.length]
    );

    drawPolaroidSlot(
      slotB,
      w * 0.53,
      572,
      416,
      280,
      pageNum % 2 === 0 ? 0.032 : -0.025,
      "rgba(255, 218, 178, 0.82)",
      pals[(pageNum + 1) % pals.length]
    );

    /* Sticker sao & tim trang trí trên trang giấy kem */
    drawStar(ctx, 74, 412, 14, "#ffd96a");
    drawHeart(ctx, w - 68, 404, 20, "#ff97b8");
    drawStar(ctx, w - 76, 736, 12, "#b59df8");
  }

  /* ============================================================================
     DỰNG MÔ HÌNH QUYỂN SÁCH BÌA CỨNG 3D THẬT (HÌNH HỌC + VẬT LIỆU + GIẤY UỐN CONG)
     ============================================================================ */
  function createHardcoverBook(opts) {
    var pageW = opts.pageW || 2.18;
    var pageH = opts.pageH || 2.86;
    var coverW = pageW + 0.10;
    var coverH = pageH + 0.12;
    var coverThick = 0.055;
    var blockThick = 0.17;
    var sheetCount = opts.sheets.length;

    /* bookGroup đặt bản lề gáy sách tại x = 0; outerGroup giúp căn tâm mượt khi đóng/mở */
    var outerGroup = new THREE.Group();
    var bookGroup = new THREE.Group();
    outerGroup.add(bookGroup);

    var coverSideMat = new THREE.MeshStandardMaterial({
      color: opts.coverColor,
      roughness: 0.62,
      metalness: 0.05
    });
    var spineMat = new THREE.MeshStandardMaterial({
      color: opts.spineColor,
      roughness: 0.58,
      metalness: 0.06
    });
    var endpaperMat = new THREE.MeshStandardMaterial({
      color: opts.paperColor || 0xfcf9f2,
      roughness: 0.86,
      metalness: 0.0
    });
    var paperEdgeMat = new THREE.MeshStandardMaterial({
      map: paperEdgeTex,
      color: opts.paperColor || 0xfaf6ec,
      roughness: 0.88,
      metalness: 0.0
    });

    /* 1. Bóng đổ mềm dưới sách */
    var shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(coverW * 2.35, coverH * 1.32),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );
    shadowPlane.position.set(0, -0.08, -blockThick - 0.18);
    outerGroup.add(shadowPlane);

    /* 2. Bìa sau (nằm bên phải bản lề gáy sách x = 0 .. +coverW) */
    var backCoverMats = [
      coverSideMat,
      spineMat,
      coverSideMat,
      coverSideMat,
      endpaperMat,
      new THREE.MeshStandardMaterial({
        map: opts.backCoverTex,
        roughness: 0.58,
        metalness: 0.04
      })
    ];
    var backCover = new THREE.Mesh(
      new THREE.BoxGeometry(coverW, coverH, coverThick),
      backCoverMats
    );
    backCover.position.set(coverW * 0.5, 0, -blockThick * 0.5 - coverThick * 0.5);
    backCover.castShadow = true;
    backCover.receiveShadow = true;
    bookGroup.add(backCover);

    /* 3. Khối giấy bên phải (nằm trên bìa sau, mặt trên hiển thị trang phải khi mở) */
    var rightSpreadTopMat = new THREE.MeshStandardMaterial({
      map: opts.rightSpreadTex,
      roughness: 0.80,
      metalness: 0.0
    });
    var rightBlockMats = [
      paperEdgeMat,
      endpaperMat,
      paperEdgeMat,
      paperEdgeMat,
      rightSpreadTopMat,
      endpaperMat
    ];
    var rightBlock = new THREE.Mesh(
      new THREE.BoxGeometry(pageW, pageH, blockThick),
      rightBlockMats
    );
    rightBlock.position.set(pageW * 0.5 + 0.02, 0, 0);
    rightBlock.castShadow = true;
    rightBlock.receiveShadow = true;
    bookGroup.add(rightBlock);

    /* 4. Gáy sách cong 3D nối bìa trước và bìa sau */
    var spineRadius = blockThick * 0.5 + coverThick;
    var spineGeo = new THREE.CylinderGeometry(
      spineRadius,
      spineRadius,
      coverH,
      20,
      1,
      false,
      Math.PI * 0.5,
      Math.PI
    );
    var spineMesh = new THREE.Mesh(spineGeo, spineMat);
    spineMesh.castShadow = true;
    spineMesh.receiveShadow = true;
    var spinePivot = new THREE.Group();
    spinePivot.add(spineMesh);
    bookGroup.add(spinePivot);

    /* 5. Nhóm bản lề Bìa trước (xoay quanh trục Y tại x = 0 từ 0 -> -175 độ) */
    var frontPivot = new THREE.Group();
    frontPivot.position.set(0, 0, 0);
    bookGroup.add(frontPivot);

    var frontCoverOuterMat = new THREE.MeshStandardMaterial({
      map: opts.frontCoverTex,
      roughness: 0.54,
      metalness: 0.05
    });
    /* Mặt trong bìa trước (BoxGeometry face -Z) khi xoay mở -180 độ quanh trục Y đã tự xuôi chiều UV trái->phải */
    var leftSpreadInnerMat = new THREE.MeshStandardMaterial({
      map: opts.leftSpreadTex,
      roughness: 0.80,
      metalness: 0.0
    });

    var frontCoverMats = [
      coverSideMat,
      spineMat,
      coverSideMat,
      coverSideMat,
      frontCoverOuterMat,
      leftSpreadInnerMat
    ];
    var frontCover = new THREE.Mesh(
      new THREE.BoxGeometry(coverW, coverH, coverThick),
      frontCoverMats
    );
    frontCover.position.set(coverW * 0.5, 0, blockThick * 0.5 + coverThick * 0.5);
    frontCover.castShadow = true;
    frontCover.receiveShadow = true;
    frontPivot.add(frontCover);

    /* Khối giấy mỏng tích tụ dần bên trái khi các trang được lật sang */
    var leftStackMats = [
      paperEdgeMat,
      endpaperMat,
      paperEdgeMat,
      paperEdgeMat,
      endpaperMat,
      leftSpreadInnerMat
    ];
    var leftBlock = new THREE.Mesh(
      new THREE.BoxGeometry(pageW, pageH, blockThick * 0.45),
      leftStackMats
    );
    leftBlock.position.set(pageW * 0.5 + 0.02, 0, blockThick * 0.5 - 0.015);
    leftBlock.scale.z = 0.04;
    leftBlock.receiveShadow = true;
    frontPivot.add(leftBlock);

    /* 6. Các tờ giấy rời có độ uốn cong vật lý 3D khi lật */
    var segX = 20;
    var sheets = [];
    for (var s = 0; s < sheetCount; s++) {
      var shSpec = opts.sheets[s];
      var geoFront = new THREE.PlaneGeometry(pageW, pageH, segX, 1);
      var geoBack = new THREE.PlaneGeometry(pageW, pageH, segX, 1);

      /* Đảo chiều UV ngang cho mặt sau tờ giấy để khi lật sang trái không bị ngược chữ/ảnh */
      var backPos = geoBack.attributes.position;
      var backUv = geoBack.attributes.uv;
      for (var vi = 0; vi < backUv.count; vi++) {
        backUv.setX(vi, 1 - backUv.getX(vi));
      }
      backUv.needsUpdate = true;

      var matFront = new THREE.MeshStandardMaterial({
        map: shSpec.front,
        roughness: 0.78,
        metalness: 0.0,
        side: THREE.FrontSide
      });
      var matBack = new THREE.MeshStandardMaterial({
        map: shSpec.back,
        roughness: 0.78,
        metalness: 0.0,
        side: THREE.BackSide
      });

      var meshFront = new THREE.Mesh(geoFront, matFront);
      var meshBack = new THREE.Mesh(geoBack, matBack);
      meshFront.castShadow = true;
      meshFront.receiveShadow = true;
      meshBack.receiveShadow = true;

      var sheetGroup = new THREE.Group();
      sheetGroup.add(meshFront);
      sheetGroup.add(meshBack);
      bookGroup.add(sheetGroup);

      sheets.push({
        index: s,
        group: sheetGroup,
        geoFront: geoFront,
        geoBack: geoBack,
        matFront: matFront,
        matBack: matBack,
        lastTurn: -1
      });
    }

    var allMaterials = [];
    outerGroup.traverse(function (obj) {
      if (obj.isMesh && obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach(function (m) {
            if (allMaterials.indexOf(m) === -1) allMaterials.push(m);
          });
        } else if (allMaterials.indexOf(obj.material) === -1) {
          allMaterials.push(obj.material);
        }
      }
    });

    /* Uốn cong đỉnh lưới 3D cho từng trang giấy theo tiến độ lật t (0 = bên phải, 1 = đã lật sang trái) */
    function deformSheet(sheet, t) {
      var clamped = Math.max(0, Math.min(1, t));
      if (Math.abs(clamped - sheet.lastTurn) < 0.0008) return;
      sheet.lastTurn = clamped;

      var lift = Math.sin(clamped * Math.PI);
      var baseTheta = -clamped * Math.PI * 0.972;
      var zRestRight = blockThick * 0.5 + 0.004 + (sheetCount - 1 - sheet.index) * 0.0035;
      var zRestLeft = -blockThick * 0.24 + sheet.index * 0.004;
      var zBase = zRestRight * (1 - clamped) + zRestLeft * clamped;

      var posF = sheet.geoFront.attributes.position;
      var posB = sheet.geoBack.attributes.position;
      var count = posF.count;

      for (var i = 0; i < count; i++) {
        /* PlaneGeometry mặc định x trong [-pageW/2, +pageW/2]; chuyển sang u trong [0, 1] từ gáy sách ra mép giấy */
        var colIdx = i % (segX + 1);
        var u = colIdx / segX;
        var r = 0.018 + u * pageW;

        /* Độ vồng tự nhiên ở gần gáy sách + độ uốn cong mềm của tờ giấy đang lật trong không trung */
        var gutterArch = Math.sin(u * Math.PI) * 0.032;
        var flipWave = lift * (Math.sin(u * Math.PI) * 0.26 - Math.pow(u, 1.55) * 0.11);
        var localAngle = baseTheta + lift * Math.sin(u * Math.PI * 0.85) * 0.22;

        var wx = Math.cos(localAngle) * r;
        var wz = -Math.sin(localAngle) * r + zBase + gutterArch + flipWave + lift * 0.05;

        posF.setX(i, wx);
        posF.setZ(i, wz + 0.0012);

        posB.setX(i, wx);
        posB.setZ(i, wz - 0.0012);
      }

      posF.needsUpdate = true;
      posB.needsUpdate = true;
      sheet.geoFront.computeVertexNormals();
      sheet.geoBack.computeVertexNormals();
    }

    var currentAlpha = 1;
    function setOpacity(alpha) {
      var a = Math.max(0, Math.min(1, alpha));
      if (Math.abs(a - currentAlpha) < 0.002) return;
      currentAlpha = a;
      var needTransparent = a < 0.998;
      for (var i = 0; i < allMaterials.length; i++) {
        var m = allMaterials[i];
        if (m.map === contactShadowTex) {
          m.opacity = 0.72 * a;
          continue;
        }
        m.transparent = needTransparent;
        m.opacity = a;
      }
    }

    /* Cập nhật toàn bộ trạng thái cơ học quyển sách từ 1 hàm duy nhất (hỗ trợ scrub xuôi & ngược) */
    function setPose(state) {
      var openP = Math.max(0, Math.min(1, state.coverOpen || 0));
      var pageTurns = state.pageTurns || [];

      /* Căn tâm ngang mượt mà: khi đóng (openP=0) căn giữa bìa (-coverW/2), khi mở (openP=1) căn giữa 2 trang (0) */
      bookGroup.position.x = -coverW * 0.5 * (1 - openP);

      /* Mở bìa trước & xoay nhẹ gáy sách theo cơ học sách thật */
      frontPivot.rotation.y = -openP * Math.PI * 0.974;
      spinePivot.rotation.y = -openP * Math.PI * 0.48;

      /* Điều chỉnh độ dày khối giấy phải & trái tương ứng số tờ đã lật */
      var turnedSum = 0;
      for (var i = 0; i < sheets.length; i++) {
        var pt = pageTurns[i] || 0;
        turnedSum += pt;
        /* Chỉ hiển thị các tờ giấy rời khi bìa đã hé mở để không xuyên qua bìa đóng */
        sheets[i].group.visible = openP > 0.03;
        deformSheet(sheets[i], pt);
      }
      var fracTurned = sheets.length ? turnedSum / sheets.length : 0;
      rightBlock.scale.z = Math.max(0.28, 1 - fracTurned * 0.45);
      leftBlock.scale.z = Math.max(0.05, 0.08 + fracTurned * 0.92);
      leftBlock.visible = openP > 0.12;

      /* Bóng đổ dưới sách mở rộng tự nhiên từ 1 trang sang 2 trang */
      shadowPlane.scale.x = 0.54 + openP * 0.48;
      shadowPlane.position.x = 0;

      outerGroup.position.set(state.x || 0, state.y || 0, state.z || 0);
      outerGroup.rotation.set(state.rotX || 0, state.rotY || 0, state.rotZ || 0);
      var sc = state.scale == null ? 1 : state.scale;
      outerGroup.scale.setScalar(sc);
      setOpacity(state.opacity == null ? 1 : state.opacity);
      outerGroup.visible = (state.opacity == null ? 1 : state.opacity) > 0.006;
    }

    return {
      root: outerGroup,
      pageW: pageW,
      pageH: pageH,
      sheets: sheets,
      setPose: setPose
    };
  }

  /* ============================================================================
     KHỞI TẠO QUYỂN 1 (LỊCH RẢNH 3D) & QUYỂN 2 (ALBUM ẢNH NHÓM 3D)
     ============================================================================ */
  var calBook = createHardcoverBook({
    pageW: 2.18,
    pageH: 2.84,
    coverColor: 0x6f50ea,
    spineColor: 0x4f32be,
    paperColor: 0xfdfcff,
    frontCoverTex: createCalendarCoverTex(),
    backCoverTex: createCalendarBackTex(),
    leftSpreadTex: createCalendarPageTex(0),
    rightSpreadTex: createCalendarPageTex(1),
    sheets: [
      { front: createCalendarPageTex(0), back: createCalendarPageTex(1) },
      { front: createCalendarPageTex(2), back: createCalendarPageTex(3) },
      { front: createCalendarPageTex(4), back: createCalendarPageTex(1) }
    ]
  });
  scene.add(calBook.root);

  /* Các CanvasTexture động của Quyển 2 (Album ảnh nhóm) để cập nhật ảnh thật từ Drive */
  var albumCoverCanvas = makeCanvasTex(640, 840, function (ctx, w, h) {
    paintAlbumCover(ctx, w, h, 0, null);
  });
  var albumBackTex = makeCanvasTex(640, 840, function (ctx, w, h) {
    var bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#bba4f9");
    bg.addColorStop(1, "#9477ea");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255, 251, 242, 0.52)";
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, 44, 40, w - 88, h - 80, 26);
    ctx.stroke();
  }).tex;

  var albumPageCanvases = [];
  for (var ap = 0; ap < 6; ap++) {
    (function (pageIdx) {
      albumPageCanvases.push(
        makeCanvasTex(600, 790, function (ctx, w, h) {
          paintAlbumInnerPage(ctx, w, h, null, null, pageIdx + 1);
        })
      );
    })(ap);
  }

  var albumBook = createHardcoverBook({
    pageW: 2.18,
    pageH: 2.84,
    coverColor: 0xb49df8,
    spineColor: 0x8a6de6,
    paperColor: 0xfbf7ef,
    frontCoverTex: albumCoverCanvas.tex,
    backCoverTex: albumBackTex,
    leftSpreadTex: albumPageCanvases[4].tex,
    rightSpreadTex: albumPageCanvases[5].tex,
    sheets: [
      { front: albumPageCanvases[0].tex, back: albumPageCanvases[1].tex },
      { front: albumPageCanvases[2].tex, back: albumPageCanvases[3].tex },
      { front: albumPageCanvases[1].tex, back: albumPageCanvases[4].tex },
      { front: albumPageCanvases[3].tex, back: albumPageCanvases[5].tex }
    ]
  });
  scene.add(albumBook.root);

  /* ============================================================================
     LAZY-LOAD ẢNH & CAPTION THẬT TỪ GOOGLE DRIVE LÊN CÁC TRANG SÁCH 3D ALBUM
     (Giới hạn tối đa 6 thumbnail nhỏ sz=w420, an toàn CORS 100%, không khoá luồng)
     ============================================================================ */
  var lastGallerySig = "";
  function compactThumbUrl(raw) {
    var u = String(raw || "");
    if (!u) return "";
    if (u.indexOf("drive.google.com/thumbnail") !== -1) {
      if (/([?&]sz=w)\d+/.test(u)) return u.replace(/([?&]sz=w)\d+/, "$1420");
      return u + (u.indexOf("?") === -1 ? "?sz=w420" : "&sz=w420");
    }
    return u;
  }

  function loadCorsSafeImage(url) {
    return new Promise(function (resolve) {
      if (!url) {
        resolve(null);
        return;
      }
      /* Google Drive thumbnail redirect không trả header Access-Control-Allow-Origin cho WebGL canvas;
         bỏ qua fetch crossOrigin trực tiếp tới domain ngoài để tránh báo lỗi CORS đỏ trên Console,
         trong khi giao diện Album thật bên dưới vẫn hiển thị trực tiếp 100% thẻ <img>/<video> từ Drive. */
      var isSameOriginOrData =
        url.indexOf("data:") === 0 ||
        url.indexOf("blob:") === 0 ||
        url.indexOf("./") === 0 ||
        url.indexOf("/") === 0 ||
        url.indexOf(window.location.origin) === 0;
      if (!isSameOriginOrData) {
        resolve(null);
        return;
      }
      var img = new Image();
      img.decoding = "async";
      var done = false;
      var finish = function (res) {
        if (done) return;
        done = true;
        resolve(res);
      };
      var timer = setTimeout(function () {
        finish(null);
      }, 3500);
      img.onload = function () {
        clearTimeout(timer);
        finish(img);
      };
      img.onerror = function () {
        clearTimeout(timer);
        finish(null);
      };
      img.src = url;
    });
  }

  function cleanPhotoTitle(rawName, idx) {
    var base = String(rawName || "").replace(/\.[a-z0-9]{2,5}$/i, "").trim();
    if (
      !base ||
      /^[\d_\-.\s()]+$/.test(base) ||
      /^(img|dsc|vid|pxl|mvimg|screenshot|image|video|photo|received|att)[-_0-9a-z]*$/i.test(base) ||
      base.indexOf("IMG_") === 0 ||
      base.indexOf("VID_") === 0
    ) {
      var niceLabels = [
        "Kỷ niệm đi chơi cả hội",
        "Khoảnh khắc vui hết nấc",
        "Chuyến đi đáng nhớ",
        "Hội Lăng nhăng tụ họp",
        "Nụ cười cuối tuần",
        "Thanh xuân cùng hội bạn"
      ];
      return niceLabels[idx % niceLabels.length];
    }
    return base;
  }

  function shortDateStr(iso) {
    if (!iso) return "Ảnh kỷ niệm nhóm";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "Ảnh kỷ niệm nhóm";
    return (
      String(d.getDate()).padStart(2, "0") +
      "/" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "/" +
      d.getFullYear()
    );
  }

  function syncAlbum3DWithRealFiles(fileList) {
    var list = Array.isArray(fileList) ? fileList : [];
    var sig =
      list.length +
      ":" +
      list
        .slice(0, 6)
        .map(function (f) {
          return (f.id || f.name || "") + ":" + (f.caption || "");
        })
        .join("|");
    if (sig === lastGallerySig) return;
    lastGallerySig = sig;

    var picks = list.slice(0, 6).map(function (f, idx) {
      return {
        url: compactThumbUrl(f.thumb || f.view || ""),
        title: cleanPhotoTitle(f.name, idx),
        caption: (f.caption || "").trim(),
        date: shortDateStr(f.createdTime),
        img: null
      };
    });

    function repaintAllAlbumCanvases() {
      paintAlbumCover(
        albumCoverCanvas.ctx,
        albumCoverCanvas.canvas.width,
        albumCoverCanvas.canvas.height,
        list.length,
        picks[0] ? picks[0].img : null
      );
      albumCoverCanvas.tex.needsUpdate = true;

      for (var i = 0; i < albumPageCanvases.length; i++) {
        var slotA = picks[(i * 2) % Math.max(1, picks.length)] || null;
        var slotB = picks[(i * 2 + 1) % Math.max(1, picks.length)] || slotA;
        var pc = albumPageCanvases[i];
        paintAlbumInnerPage(pc.ctx, pc.canvas.width, pc.canvas.height, slotA, slotB, i + 1);
        pc.tex.needsUpdate = true;
      }
      requestRender();
    }

    /* Vẽ ngay tiêu đề, số lượng ảnh & ngày chụp thật trước khi chờ mạng tải ảnh */
    repaintAllAlbumCanvases();

    /* Nạp tuần tự tối đa 6 thumbnail nhẹ để không tạo đột biến băng thông */
    Promise.all(
      picks.map(function (p) {
        return loadCorsSafeImage(p.url).then(function (img) {
          p.img = img;
        });
      })
    ).then(function () {
      repaintAllAlbumCanvases();
    });
  }

  document.addEventListener("app:galleryupdated", function (e) {
    var files = e && e.detail && e.detail.files;
    if (files) syncAlbum3DWithRealFiles(files);
  });
  if (typeof window.__getGalleryFiles === "function") {
    var initialFiles = window.__getGalleryFiles();
    if (initialFiles && initialFiles.length) {
      syncAlbum3DWithRealFiles(initialFiles);
    }
  }

  /* ============================================================================
     TÍNH TOÁN BỐ CỤC RESPONSIVE & ĐỒNG BỘ CUỘN TRANG GSAP SCROLLTRIGGER
     ============================================================================ */
  var layoutMetrics = {
    desktopOffsetX: 0.18,
    closedScale: 1.0,
    openScale: 1.0
  };

  function updateViewportAndLayout() {
    var vw = Math.max(320, window.innerWidth || 1280);
    var vh = Math.max(360, window.innerHeight || 800);
    var mobile = vw < 1024;
    var dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(vw, vh, false);

    camera.aspect = vw / vh;
    camera.fov = mobile ? 38 : 33;
    camera.position.z = mobile ? 8.1 : 7.5;
    camera.updateProjectionMatrix();

    /* Kích thước thế giới 3D nhìn thấy tại mặt phẳng z = 0 */
    var vFovRad = (camera.fov * Math.PI) / 180;
    var visibleH = 2 * Math.tan(vFovRad * 0.5) * camera.position.z;
    var visibleW = visibleH * camera.aspect;

    var fullOpenBookW = calBook.pageW * 2 + 0.24;
    var singleCoverW = calBook.pageW + 0.18;
    var bookH = calBook.pageH + 0.20;

    if (mobile) {
      /* Điện thoại màn hình dọc: đảm bảo sách khi mở ngang 2 trang vẫn nằm gọn 91% chiều rộng màn hình */
      layoutMetrics.desktopOffsetX = 0;
      var fitOpenW = (visibleW * 0.91) / fullOpenBookW;
      var fitOpenH = (visibleH * 0.68) / bookH;
      layoutMetrics.openScale = Math.min(1.0, fitOpenW, fitOpenH);

      var fitClosedW = (visibleW * 0.72) / singleCoverW;
      var fitClosedH = (visibleH * 0.52) / bookH;
      layoutMetrics.closedScale = Math.min(1.05, fitClosedW, fitClosedH);
    } else {
      /* Máy tính: bù nhẹ trục X sang phải để cân đối với thanh menu #sideDock bên trái */
      layoutMetrics.desktopOffsetX = Math.min(0.24, visibleW * 0.032);
      var dFitW = (visibleW * 0.76) / fullOpenBookW;
      var dFitH = (visibleH * 0.76) / bookH;
      layoutMetrics.openScale = Math.min(1.14, dFitW, dFitH);
      layoutMetrics.closedScale = Math.min(1.02, dFitH * 0.88);
    }
  }

  function smoothRange(p, a, b) {
    if (p <= a) return 0;
    if (p >= b) return 1;
    var t = (p - a) / (b - a);
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  var scrollProgress = {
    cal: 0,
    album: 0,
    inAlbumZone: false
  };

  var rafPending = 0;
  var canvasHidden = false;

  function applySceneFromScroll() {
    var mobile = isMobileViewport();
    var p1 = scrollProgress.cal;
    var p2 = scrollProgress.album;

    /* ---------------- GIAI ĐOẠN 1 & 2: QUYỂN LỊCH 3D ---------------- */
    var calEnter = smoothRange(p1, 0.0, 0.22);
    var calOpen = smoothRange(p1, 0.14, 0.42);
    var calSheet1 = smoothRange(p1, 0.26, 0.50);
    var calSheet2 = smoothRange(p1, 0.40, 0.64);
    var calSheet3 = smoothRange(p1, 0.52, 0.76);
    var calDockFade = 1 - smoothRange(p1, 0.74, 0.94);

    /* Khi người dùng đã cuộn xuống vùng Album, ẩn hẳn Quyển Lịch 3D */
    var calOpacity = p2 > 0.02 ? 0 : calDockFade;
    var calStartY = mobile ? -0.88 : -0.96;
    var calMidY = mobile ? -0.04 : -0.03;
    var calEndY = mobile ? -0.10 : -0.08;

    var calY =
      p1 < 0.26
        ? lerp(calStartY, calMidY, smoothRange(p1, 0.0, 0.26))
        : lerp(calMidY, calEndY, smoothRange(p1, 0.26, 1.0));

    calBook.setPose({
      x: layoutMetrics.desktopOffsetX,
      y: calY,
      z: lerp(-0.35, 0.25, calEnter) + smoothRange(p1, 0.74, 0.96) * 0.22,
      rotX: lerp(-0.26, -0.05, calOpen) * (1 - smoothRange(p1, 0.70, 0.94)),
      rotY: lerp(0.30, 0.0, smoothRange(p1, 0.04, 0.40)),
      rotZ: lerp(-0.055, 0.0, smoothRange(p1, 0.04, 0.38)),
      scale: lerp(layoutMetrics.closedScale * 0.92, layoutMetrics.openScale, calOpen),
      coverOpen: calOpen,
      pageTurns: [calSheet1, calSheet2, calSheet3],
      opacity: calOpacity
    });

    /* Khung DOM lịch thật chỉ hiện lên khi Quyển Lịch 3D đã lật xong các trang để không bị chồng 2 lớp */
    if (calShellEl) {
      var domCalVis = smoothRange(p1, 0.72, 0.94);
      var calRecede = 1 - smoothRange(p2, 0.06, 0.30) * 0.35;
      calShellEl.style.opacity = String(domCalVis * calRecede);
    }

    if (calHintText) {
      if (p1 < 0.16) calHintText.textContent = "Cuộn xuống để mở bìa sổ lịch rảnh…";
      else if (p1 < 0.74) calHintText.textContent = "Các trang lịch tuần đang lật mở theo nhịp cuộn…";
      else calHintText.textContent = "Sổ lịch đã mở hoàn toàn — mời bạn chọn ngày & điền lịch!";
    }

    /* ---------------- GIAI ĐOẠN 3 & 4: QUYỂN ALBUM ẢNH NHÓM 3D ---------------- */
    var albAppear = smoothRange(p2, 0.03, 0.22);
    var albOpen = smoothRange(p2, 0.18, 0.44);
    var albSheet1 = smoothRange(p2, 0.28, 0.48);
    var albSheet2 = smoothRange(p2, 0.38, 0.58);
    var albSheet3 = smoothRange(p2, 0.48, 0.68);
    var albSheet4 = smoothRange(p2, 0.58, 0.78);
    var albDockFade = 1 - smoothRange(p2, 0.76, 0.95);
    var albOpacity = albAppear * albDockFade;

    var albY = lerp(mobile ? 0.64 : 0.72, mobile ? -0.05 : -0.04, smoothRange(p2, 0.03, 0.34));

    albumBook.setPose({
      x:
        layoutMetrics.desktopOffsetX +
        lerp(mobile ? 0.18 : 0.36, 0, smoothRange(p2, 0.03, 0.36)),
      y: albY,
      z: lerp(-1.05, 0.24, smoothRange(p2, 0.03, 0.36)) + smoothRange(p2, 0.76, 0.96) * 0.20,
      rotX: lerp(0.24, -0.05, albOpen) * (1 - smoothRange(p2, 0.72, 0.94)),
      rotY: lerp(-0.42, 0.0, smoothRange(p2, 0.05, 0.44)),
      rotZ: lerp(0.075, 0.0, smoothRange(p2, 0.05, 0.40)),
      scale: lerp(layoutMetrics.closedScale * 0.88, layoutMetrics.openScale, albOpen),
      coverOpen: albOpen,
      pageTurns: [albSheet1, albSheet2, albSheet3, albSheet4],
      opacity: albOpacity
    });

    if (albumShellEl) {
      var domAlbVis = smoothRange(p2, 0.74, 0.95);
      albumShellEl.style.opacity = String(domAlbVis);
    }

    if (albumHintText) {
      if (p2 < 0.20) albumHintText.textContent = "Quyển Album kỷ niệm tím pastel đang tiến gần…";
      else if (p2 < 0.76) albumHintText.textContent = "Đang lật mở từng trang ảnh kỷ niệm của cả hội…";
      else albumHintText.textContent = "Album đã mở rộng — xem album ảnh, tải ảnh mới hoặc lọc video!";
    }

    /* Tắt hoàn toàn vẽ Canvas khi cả 2 quyển sách 3D đều có opacity = 0 (đang thao tác DOM thật) */
    var anyBookVisible = calBook.root.visible || albumBook.root.visible;
    if (!anyBookVisible) {
      if (!canvasHidden) {
        renderer.clear();
        canvasEl.style.visibility = "hidden";
        canvasHidden = true;
      }
      return;
    }
    if (canvasHidden) {
      canvasEl.style.visibility = "visible";
      canvasHidden = false;
    }
    renderer.render(scene, camera);
  }

  function requestRender() {
    if (rafPending) return;
    rafPending = requestAnimationFrame(function () {
      rafPending = 0;
      applySceneFromScroll();
    });
  }

  /* ---------- Thiết lập GSAP ScrollTrigger đồng bộ 2 chiều với vị trí cuộn ---------- */
  function setupScrollTriggers() {
    /* Trigger 1: Từ đầu phần giới thiệu qua hết đường băng Quyển Lịch 3D */
    ScrollTriggerRef.create({
      id: "bookCalendarScroll",
      trigger: introEl || calRunwayEl,
      start: "top top",
      endTrigger: calRunwayEl,
      end: "bottom top+=320",
      scrub: 0.42,
      invalidateOnRefresh: true,
      onUpdate: function (self) {
        scrollProgress.cal = self.progress;
        requestRender();
      }
    });

    /* Trigger 2: Đường băng chuyển cảnh & mở Quyển Album Ảnh Nhóm 3D */
    ScrollTriggerRef.create({
      id: "bookAlbumScroll",
      trigger: albumRunwayEl,
      start: "top bottom-=80",
      end: "bottom top+=320",
      scrub: 0.42,
      invalidateOnRefresh: true,
      onUpdate: function (self) {
        scrollProgress.album = self.progress;
        requestRender();
      }
    });
  }

  updateViewportAndLayout();
  setupScrollTriggers();
  applySceneFromScroll();
  hideLoading();

  /* Tự động tính lại ScrollTrigger khi bảng lịch hoặc lưới ảnh thay đổi chiều cao DOM */
  var refreshTimer = 0;
  function scheduleTriggerRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      updateViewportAndLayout();
      ScrollTriggerRef.refresh();
      requestRender();
    }, 180);
  }

  window.addEventListener("resize", scheduleTriggerRefresh, { passive: true });
  document.addEventListener("app:entered", function () {
    setTimeout(scheduleTriggerRefresh, 120);
    setTimeout(scheduleTriggerRefresh, 750);
  });
  document.addEventListener("app:galleryupdated", scheduleTriggerRefresh);

  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function () {
      scheduleTriggerRefresh();
    });
    var mainEl = document.querySelector("main");
    if (mainEl) ro.observe(mainEl);
  }

  window.__scrolly3dRefresh = scheduleTriggerRefresh;
})();
