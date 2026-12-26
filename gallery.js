
      /* Chỉ tải trước ảnh gần trang hiện tại khi đường truyền cho phép. */
      function canPrefetchPhotos() {
        const net = navigator.connection;
        return !document.hidden && !net?.saveData && !['slow-2g','2g','3g'].includes(net?.effectiveType);
      }
      /* Trang Ảnh nhóm (đã gộp vào web chung): bọc IIFE để biến/hàm riêng,
         không đụng script của trang Lịch rảnh. */
      (function () {
      "use strict";

      /* ============================================================
         CẦU NỐI GOOGLE DRIVE (Apps Script)
         Sau khi deploy file photos-bridge.gs (Execute as = Me,
         Who has access = Anyone), dán link web app dạng
         https://script.google.com/macros/s/AKfyc.../exec
         vào BRIDGE_URL bên dưới. Để trống thì trang hiện trạng thái
         "chưa nối cầu nối" thay vì lỗi.
         ============================================================ */
      var BRIDGE_URL = "https://script.google.com/macros/s/AKfycbxCT2iRIqvCj_u7PUOUu7YYQxs1rzuYff14wVe7CYl-oCdFjzQpsz0RlA_2TjJ29ijBzQ/exec";
      var FOLDER_URL = "https://drive.google.com/drive/folders/1IA-XISM-hQT87vc4PGlJxoM0SoKNC9g9";

      var files = [];
      var current = -1;
      var uploading = false;
      var deleteArmed = false;
      var cbCounter = 0;

      var grid = document.getElementById("grid");
      var stateArea = document.getElementById("stateArea");
      var countLabel = document.getElementById("countLabel");
      var pickBtn = document.getElementById("pickBtn");
      var fileInput = document.getElementById("fileInput");
      var dropZone = document.getElementById("dropZone");
      var uploader = document.getElementById("uploader");
      var u432RingPg = document.getElementById("u432RingPg");
      var u432DocTag = document.getElementById("u432DocTag");
      var u432DocTagText = document.getElementById("u432DocTagText");
      var u432Name = document.getElementById("u432Name");
      var u432Live = document.getElementById("u432Live");
      var lightbox = document.getElementById("lightbox");
      var lbImg = document.getElementById("lbImg");
      var lbPreview = document.getElementById('lbPreview');
      var lbName = document.getElementById("lbName");
      var lbSub = document.getElementById("lbSub");
      var lbDownload = document.getElementById("lbDownload");
      var lbDelete = document.getElementById("lbDelete");
      var lbDeleteLabel = document.getElementById("lbDeleteLabel");
      var toastEl = document.getElementById("toast");
      var toastTimer = null;

      /* ---------- Âm thanh pop MP3 (giống hệt trang chính) ----------
         File MP3 nhúng sẵn trong trang (data URL), cùng một file âm thanh
         với trang chính, cùng khóa localStorage "lich-ranh-sound" nên
         bật/tắt ở trang nào cũng nhớ sang trang kia trên cùng máy. */
      var SOUND_KEY = "lich-ranh-sound";
      var soundEnabled = true;
      try { soundEnabled = window.localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) {}
      var CLICK_SOUND_URL = "./click.mp3";
      var clickAudio = null;
      function pop(force) {
        try { soundEnabled = window.localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) {}
        if (!force && !soundEnabled) return;
        try {
          if (!clickAudio) { clickAudio = new Audio(CLICK_SOUND_URL); clickAudio.preload = "auto"; }
          clickAudio.currentTime = 0;
          var p = clickAudio.play();
          if (p && p.catch) p.catch(function () {});
        } catch (e) { /* không có âm thanh cũng không sao */ }
      }
      function updateSoundBtn() {
        try { soundEnabled = window.localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) {}
        var b = document.getElementById("soundToggle");
        if (!b) return;
        var label = document.getElementById("soundToggleLabel");
        if (label) label.textContent = soundEnabled ? "Âm thanh: Bật" : "Âm thanh: Tắt";
        b.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
      }
      updateSoundBtn();

      /* ---------- Toast ---------- */
      function toast(msg, kind) {
        toastEl.textContent = msg;
        toastEl.className = "toast show" + (kind ? " " + kind : "");
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toastEl.className = "toast"; }, 3400);
      }

      /* ---------- JSONP gọi cầu nối ---------- */
      function jsonp(params) {
        return new Promise(function (resolve, reject) {
          var cbName = "__agcb" + (++cbCounter) + "_" + Date.now();
          var qs = [];
          Object.keys(params).forEach(function (k) {
            qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(params[k]));
          });
          qs.push("callback=" + cbName);
          var script = document.createElement("script");
          var timer = setTimeout(function () { cleanup(); reject(new Error("timeout")); }, 25000);
          function cleanup() {
            clearTimeout(timer);
            try { delete window[cbName]; } catch (e) { window[cbName] = undefined; }
            if (script.parentNode) script.parentNode.removeChild(script);
          }
          window[cbName] = function (data) { cleanup(); resolve(data); };
          script.onerror = function () { cleanup(); reject(new Error("network")); };
          script.src = BRIDGE_URL + (BRIDGE_URL.indexOf("?") >= 0 ? "&" : "?") + qs.join("&");
          document.head.appendChild(script);
        });
      }

      /* ---------- Trạng thái hiển thị ---------- */
      function showState(html) {
        stateArea.innerHTML = html || "";
        /* Card trạng thái (lỗi tải ảnh, chưa có ảnh, chờ nối Drive) chỉ
           thuộc về chế độ Lưới — ở chế độ Album ảnh thì giấu đi. */
        stateArea.hidden = phViewMode === "book" || !stateArea.innerHTML;
      }
      function showSkeleton() {
        showState("");
        grid.innerHTML = "";
        for (var i = 0; i < 8; i++) {
          var d = document.createElement("div");
          d.className = "skeleton";
          grid.appendChild(d);
        }
      }
      function showNotConnected() {
        grid.innerHTML = "";
        countLabel.textContent = "";
        pickBtn.disabled = true;
        document.getElementById("lede").textContent =
          "Bản xem trước trang ảnh của nhóm. Trang đang chờ nối với thư mục Drive “Ảnh nhóm Lăng nhăng” — nối xong là tải ảnh lên đây, ảnh hiện thành lưới, bấm vào xem to và tải về được.";
        showState(
          '<div class="state-card glass notice-card">' +
            '<h3><span class="notice-badge">Bản xem trước</span> Trang ảnh đã sẵn sàng, còn chờ nối Drive</h3>' +
            "<p>Giao diện trang ảnh đã xong. Chỉ còn một bước cuối: deploy cầu nối Apps Script " +
            "(file <code>photos-bridge.gs</code>) rồi dán link web app vào biến <code>BRIDGE_URL</code> " +
            "ở đầu phần script của trang này. Xong bước đó là tải ảnh lên đây sẽ chạy thẳng vào thư mục " +
            "“Ảnh nhóm Lăng nhăng”, ảnh hiện thành lưới, bấm vào xem to và có nút tải về — đúng như đã chốt.</p>" +
            '<div class="row"><a class="ghost-btn" href="' + FOLDER_URL + '" target="_blank" rel="noopener">Mở thư mục Drive xem trước</a></div>' +
          "</div>"
        );
      }
      function showError(msg) {
        grid.innerHTML = "";
        showState(
          '<div class="state-card glass">' +
            "<h3>Chưa tải được ảnh</h3>" +
            "<p>" + msg + "</p>" +
            '<div class="row"><button class="ghost-btn" type="button" id="retryBtn">Thử lại</button></div>' +
          "</div>"
        );
        document.getElementById("retryBtn").addEventListener("click", function () { pop(); loadList(); });
      }
      function showEmpty() {
        showState(
          '<div class="state-card glass">' +
            "<h3>Chưa có ảnh hay video nào</h3>" +
            "<p>Tải ảnh hoặc video đầu tiên lên cho cả nhóm xem nhé — file sẽ lưu vào thư mục Drive “Ảnh nhóm Lăng nhăng”. Video dưới 25MB nhé.</p>" +
          "</div>"
        );
      }

      /* ---------- Danh sách ảnh ---------- */
      let listVersion = 0;
      let lastGalleryRequest = 0;
      let deferredList = null;
      function rememberList(list) {
        try {
          sessionStorage.setItem('lr-album-list', JSON.stringify({at:Date.now(),folder:FOLDER_URL,list}));
        } catch (_) { /* Trình duyệt có thể giới hạn bộ nhớ cho tệp cục bộ. */ }
        try {
          document.dispatchEvent(new CustomEvent('app:photosloaded', { detail: list }));
        } catch (_) {}
      }
      function restoreList() {
        try {
          const saved = JSON.parse(sessionStorage.getItem('lr-album-list'));
          if (saved && saved.folder === FOLDER_URL && Date.now()-saved.at < 300000 && Array.isArray(saved.list) && saved.list.length) {
            files = saved.list;
            renderGrid();
            try { document.dispatchEvent(new CustomEvent('app:photosloaded', { detail: files })); } catch (_) {}
          }
        } catch (_) { /* Dùng danh sách mới từ Drive. */ }
      }
      function loadList() {
        if (!BRIDGE_URL) { showNotConnected(); return Promise.resolve(false); }
        const version = ++listVersion;
        lastGalleryRequest = Date.now();
        deferredList = null;
        if (!files.length) showSkeleton();
        return jsonp({ action: "list" }).then(function (res) {
          if (version !== listVersion) return false;
          if (!res || !res.ok) throw new Error((res && res.error) || "bad response");
          const updated = res.files || [];
          rememberList(updated);
          if (!files.length || JSON.stringify(files) !== JSON.stringify(updated)) {
            // Giữ nguyên thứ tự đến khi đóng ảnh, kể cả khi có tệp mới trên Drive.
            if (lbOpen) { deferredList = updated; return true; }
            files = updated;
            renderGrid();
          }
          return true;
        }).catch(function () {
          if (version !== listVersion) return false;
          if (files.length) { toast('Chưa làm mới được album. Bạn thử lại nhé.', 'err'); return false; }
          showError("Không nối được tới kho ảnh trên Drive. Kiểm tra mạng rồi bấm Thử lại nhé.");
          return false;
        });
      }

      function fmtSize(bytes) {
        if (!bytes && bytes !== 0) return "";
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
        return (bytes / (1024 * 1024)).toFixed(1).replace(".", ",") + " MB";
      }
      function fmtDate(iso) {
        try {
          var d = new Date(iso);
          return d.toLocaleDateString("vi-VN", { day: "numeric", month: "numeric", year: "numeric" }) +
            " · " + d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
        } catch (e) { return ""; }
      }

      // Lazy mặc định có thể tải trước hàng chục hàng. Chỉ nạp phần sắp cuộn tới.
      const tileObserver = window.IntersectionObserver && new IntersectionObserver(entries => {
        for (const entry of entries) {
          const image = entry.target;
          if (!entry.isIntersecting || !image.isConnected) continue;
          tileObserver.unobserve(image);
          image.fetchPriority = entry.boundingClientRect.top < innerHeight ? 'auto' : 'low';
          image.src = image.dataset.src;
        }
      }, {rootMargin:'180px 0px'});
      /* ---------- Phase 4: Metadata, Filters, Reactions & Polaroid Wall ---------- */
      var REACTIONS = ["😂", "❤️", "🔥", "💀"];
      var phFilterKind = "all"; /* all | photo | video */
      var phFilterMember = 0;
      var pendingUploadMeta = null;

      function appBridge() { return window.__appBridge || null; }
      function metaOf(fileId) {
        var b = appBridge();
        if (!b) return { caption: "", uploadedBy: null, category: "group", memberTags: [], reactions: {} };
        var all = b.getPhotoMeta() || {};
        return all[fileId] || { caption: "", uploadedBy: null, category: "group", memberTags: [], reactions: {} };
      }
      function currentUid() {
        var b = appBridge();
        if (!b) return 0;
        var me = b.currentUser();
        return me ? me.id : 0;
      }
      function refreshGalleryMetaUI() {
        var b = appBridge();
        var people = b ? (b.getPeople() || []) : [];
        /* Filter dropdown members */
        var mSel = document.getElementById("p4MemberFilter");
        if (mSel) {
          var prev = String(phFilterMember);
          mSel.innerHTML = '<option value="0">Mọi thành viên</option>' + people.map(function (p) {
            return '<option value="' + p.id + '"' + (String(p.id) === prev ? " selected" : "") + '>' + esc(p.name) + '</option>';
          }).join("");
        }
        if (files.length) renderGrid();
        if (lbOpen && current >= 0) renderLbMetaPanel(current);
      }
      window.refreshGalleryMetaUI = refreshGalleryMetaUI;

      /* Wire filter bar */
      document.querySelectorAll("[data-ph-filter]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          phFilterKind = btn.getAttribute("data-ph-filter");
          document.querySelectorAll("[data-ph-filter]").forEach(function (b) {
            b.classList.toggle("is-on", b.getAttribute("data-ph-filter") === phFilterKind);
          });
          renderGrid();
        });
      });
      var memberFilterSel = document.getElementById("p4MemberFilter");
      if (memberFilterSel) {
        memberFilterSel.addEventListener("change", function () {
          phFilterMember = Number(memberFilterSel.value || 0);
          renderGrid();
        });
      }

      function passesFilter(f) {
        var vid = (f.kind === "video" || (f.mimeType || "").indexOf("video/") === 0);
        var m = metaOf(f.id);
        if (phFilterKind === "video" && !vid) return false;
        if (phFilterKind === "photo" && vid) return false;
        if (phFilterMember > 0) {
          var tags = Array.isArray(m.memberTags) ? m.memberTags : [];
          if (m.uploadedBy !== phFilterMember && tags.indexOf(phFilterMember) === -1) return false;
        }
        return true;
      }

      function renderGrid() {
        if (tileObserver) tileObserver.disconnect();
        showState("");
        grid.innerHTML = "";
        grid.classList.add("p4-polaroid-grid");
        var ni = 0, nv = 0;
        files.forEach(function (f) { if (f.kind === "video" || (f.mimeType || "").indexOf("video/") === 0) nv++; else ni++; });
        var parts = [];
        if (ni) parts.push(ni + " ảnh");
        if (nv) parts.push(nv + " video");
        countLabel.textContent = parts.join(" · ");
        if (!files.length) { showEmpty(); buildBook(); return; }

        var shownCount = 0;
        var b = appBridge();
        var myId = currentUid();
        files.forEach(function (f, i) {
          if (!passesFilter(f)) return;
          shownCount++;
          var vid = (f.kind === "video" || (f.mimeType || "").indexOf("video/") === 0);
          var m = metaOf(f.id);
          var card = document.createElement("article");
          card.className = "p4-pol-card";
          card.dataset.fileIdx = String(i);

          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tile" + (vid ? " is-video" : "") + (lbOpen && current === i ? " away" : "");
          btn.setAttribute("aria-label", (vid ? "Xem video " : "Xem ảnh ") + (m.caption || f.name || ""));
          var img = document.createElement("img");
          img.decoding = 'async';
          if (tileObserver) {
            img.dataset.src = f.thumb || f.view;
            tileObserver.observe(img);
          } else {
            img.loading = 'lazy';
            img.src = f.thumb || f.view;
          }
          img.alt = m.caption || f.name || (vid ? "Video nhóm" : "Ảnh nhóm");
          btn.appendChild(img);
          if (vid) {
            var play = document.createElement("span");
            play.className = "tile-play";
            play.setAttribute("aria-hidden", "true");
            play.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
            btn.appendChild(play);
            var badge = document.createElement("span");
            badge.className = "tile-badge";
            badge.textContent = "VIDEO";
            btn.appendChild(badge);
          }
          btn.addEventListener("click", function () { pop(); openLightbox(i); });
          card.appendChild(btn);

          /* Polaroid body: Caption + Tags + Emoji Reactions */
          var body = document.createElement("div");
          body.className = "p4-pol-body";
          var capEl = document.createElement("div");
          capEl.className = "p4-pol-cap";
          capEl.textContent = m.caption || String(f.name || "Ảnh nhóm").replace(/\.[^.]+$/, "");
          body.appendChild(capEl);

          var tagsArr = Array.isArray(m.memberTags) ? m.memberTags : [];
          var tagIds = [];
          if (m.uploadedBy) tagIds.push(m.uploadedBy);
          tagsArr.forEach(function (pid) { if (tagIds.indexOf(pid) === -1) tagIds.push(pid); });
          if (tagIds.length && b) {
            var tRow = document.createElement("div");
            tRow.className = "p4-pol-tags";
            tagIds.slice(0, 3).forEach(function (pid) {
              var p = b.personById(pid);
              if (!p) return;
              var tg = document.createElement("span");
              tg.className = "p4-mini-tag" + (pid === m.uploadedBy ? " is-author" : "");
              tg.textContent = p.name;
              tRow.appendChild(tg);
            });
            if (tRow.childNodes.length) body.appendChild(tRow);
          }

          var rRow = document.createElement("div");
          rRow.className = "p4-react-row";
          var rx = m.reactions && typeof m.reactions === "object" ? m.reactions : {};
          REACTIONS.forEach(function (em) {
            var arr = Array.isArray(rx[em]) ? rx[em] : [];
            var rb = document.createElement("button");
            rb.type = "button";
            var on = myId && arr.indexOf(myId) !== -1;
            rb.className = "p4-react-btn" + (on ? " is-on" : "");
            rb.setAttribute("aria-pressed", String(!!on));
            rb.innerHTML = em + (arr.length ? " <span>" + arr.length + "</span>" : "");
            rb.addEventListener("click", function (ev) {
              ev.stopPropagation();
              pop();
              if (b) { b.togglePhotoReaction(f.id, em); renderGrid(); if (lbOpen && current === i) renderLbMetaPanel(i); }
            });
            rRow.appendChild(rb);
          });
          body.appendChild(rRow);
          card.appendChild(body);
          grid.appendChild(card);
        });
        if (!shownCount) {
          showState('<div class="state-card glass"><h3>Chưa có ảnh khớp bộ lọc</h3><p>Thử chuyển sang mục “Tất cả” hoặc gắn thẻ thêm thành viên cho ảnh nhé.</p></div>');
        }
        buildBook();
      }

      /* Sách và lưới dùng chung danh sách tệp — mặc định mở Album ảnh để đồng bộ với Album 3D. */
      var phViewMode = "book";
      try { var svMode = window.localStorage.getItem("ph-view-mode"); phViewMode = svMode === "grid" ? "grid" : "book"; } catch (e) {}
      var sbRoot = document.getElementById("sbRoot");
      var vtBook = document.getElementById("vtBook");
      var vtGrid = document.getElementById("vtGrid");
      var sbOpenBtn = document.getElementById("sbOpen");
      var sbItems = [];
      function bookPhotoURL(file) {
        const url = file.view || file.thumb;
        if (!/^https:\/\/drive\.google\.com\/thumbnail\?/.test(url)) return url;
        const size = navigator.connection?.saveData ? 480 : window.devicePixelRatio > 1.5 ? 960 : 720;
        return url.replace(/([?&]sz=w)1600(?=&|$)/, (_, key) => key + size);
      }
      function buildBook() {
        var items = files.map(function (f, i) {
          var vid = (f.kind === "video" || (f.mimeType || "").indexOf("video/") === 0);
          var m = metaOf(f.id);
          return {
            src: vid ? f.thumb : bookPhotoURL(f),
            createdTime: f.createdTime,
            thumb: f.thumb,
            title: f.name || "",
            caption: (m && m.caption) || "",
            place: f.createdTime ? fmtDate(f.createdTime).split(' · ')[0] : '',
            fileIndex: i,
            video: vid
          };
        });
        if (!items.length) {
          SAMPLE_ITEMS.forEach(function (sf) {
            items.push({ src: sf.thumb, thumb: sf.thumb, title: sf.name, caption: "", place: "Ảnh mẫu", fileIndex: -1, sample: true });
          });
        }
        sbItems = items;
        applyViewMode();
        if (window.__sb) window.__sb.setItems(items);
        else window.__sbPending = items;
        document.dispatchEvent(new CustomEvent("app:galleryupdated", { detail: { files: files.slice() } }));
        document.dispatchEvent(new CustomEvent("app:bookitems", {
          detail: {
            items: items.slice(),
            countText: countLabel ? countLabel.textContent : ""
          }
        }));
      }
      var isAlbumInViewport = false;
      if ("IntersectionObserver" in window) {
        var phSec = document.getElementById("view-photos");
        if (phSec) {
          new IntersectionObserver(function (entries) {
            isAlbumInViewport = !!(entries[0] && entries[0].isIntersecting);
            window.__sbActive = phViewMode === "book" && isAlbumInViewport;
            if (window.__sbActive && window.__sb) window.__sb.refresh();
          }, { threshold: 0.12 }).observe(phSec);
        }
      }
      function applyViewMode() {
        var bk = phViewMode === "book";
        var filterBar = document.getElementById("p4FilterBar");
        grid.hidden = bk;
        sbRoot.hidden = !bk;
        if (filterBar) filterBar.hidden = bk;
        window.__sbActive = bk && (isAlbumInViewport || document.body.classList.contains("ph-view"));
        stateArea.hidden = bk || !stateArea.innerHTML;
        if (vtBook) { vtBook.classList.toggle("active", bk); vtBook.setAttribute('aria-pressed', String(bk)); }
        if (vtGrid) { vtGrid.classList.toggle("active", !bk); vtGrid.setAttribute('aria-pressed', String(!bk)); }
      }
      function setViewMode(m) {
        phViewMode = m;
        try { window.localStorage.setItem("ph-view-mode", m); } catch (e) {}
        applyViewMode();
        if (m === "book" && window.__sb) window.__sb.refresh();
      }
      if (vtBook) vtBook.addEventListener("click", function () { setViewMode("book"); });
      if (vtGrid) vtGrid.addEventListener("click", function () { setViewMode("grid"); });
      function openBookItem(index) {
        var it = sbItems[index];
        if (!it) return;
        if (it.sample) { pop(); toast("Ảnh mẫu để xem thử hiệu ứng mở album ảnh — ảnh thật của nhóm sẽ nằm trên các trang này."); return; }
        if (it.fileIndex >= 0) { pop(); openLightbox(it.fileIndex); }
      }
      sbOpenBtn.addEventListener('click', function () { openBookItem(window.__sb.index()); });
      sbRoot.addEventListener('book:open', function (e) { openBookItem(e.detail); });
      document.addEventListener("app:viewchange", function () {
        window.__sbActive = phViewMode === "book" && (isAlbumInViewport || document.body.classList.contains("ph-view"));
        if (window.__sbActive && window.__sb) window.__sb.refresh();
      });

      /* Ảnh minh họa cho bản xem trước khi chưa có ảnh trong Drive. */
      function sampleURI(c1, c2, kind, sun) {
        var shapes = "";
        if (kind === "sea") shapes = '<path d="M0 520 Q150 470 300 520 T600 520 V768 H0 Z" fill="#7fb2e5" opacity="0.85"/><path d="M0 590 Q150 545 300 590 T600 590 V768 H0 Z" fill="#5b93d6" opacity="0.9"/>';
        else if (kind === "forest") shapes = '<path d="M0 768 L0 480 L120 300 L240 480 L330 340 L460 520 L540 420 L600 500 L600 768 Z" fill="#4e7a5a" opacity="0.9"/><path d="M0 768 L0 580 L180 440 L360 580 L480 480 L600 580 L600 768 Z" fill="#3c6247"/>';
        else if (kind === "city") shapes = '<g fill="#5a4a8a" opacity="0.9"><rect x="30" y="330" width="90" height="438"/><rect x="150" y="250" width="110" height="518"/><rect x="290" y="380" width="80" height="388"/><rect x="400" y="290" width="100" height="478"/><rect x="520" y="360" width="70" height="408"/></g><g fill="#ffe9a8"><rect x="180" y="300" width="16" height="20"/><rect x="215" y="350" width="16" height="20"/><rect x="430" y="340" width="16" height="20"/><rect x="60" y="390" width="16" height="20"/><rect x="320" y="430" width="14" height="18"/></g>';
        else if (kind === "balloon") shapes = '<g><ellipse cx="150" cy="230" rx="52" ry="64" fill="#ff8fab"/><path d="M118 282 L182 282 L168 330 L132 330 Z" fill="#a26769"/><ellipse cx="430" cy="170" rx="38" ry="48" fill="#ffb703"/><path d="M406 208 L454 208 L444 242 L416 242 Z" fill="#7f5539"/><ellipse cx="330" cy="330" rx="26" ry="33" fill="#8ecae6"/><path d="M314 356 L346 356 L339 380 L321 380 Z" fill="#606c38"/></g><path d="M0 768 L0 620 L200 540 L420 620 L600 560 L600 768 Z" fill="#84a98c" opacity="0.9"/>';
        else shapes = '<path d="M0 768 L0 500 L170 330 L320 480 L450 300 L600 470 L600 768 Z" fill="#8a7ca8" opacity="0.85"/><path d="M0 768 L0 600 L220 470 L400 590 L600 500 L600 768 Z" fill="#6d5a94"/>';
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="768" viewBox="0 0 600 768">'
          + '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>'
          + '<rect width="600" height="768" fill="url(#g)"/>'
          + (sun ? '<circle cx="' + sun[0] + '" cy="' + sun[1] + '" r="' + sun[2] + '" fill="#fff3b0" opacity="0.95"/>' : "")
          + shapes + "</svg>";
        return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      }
      var SAMPLE_ITEMS = [
        { pal: ["#ffd9a0", "#ff8fab"], kind: "hills", sun: [450, 180, 62] },
        { pal: ["#a8e6ff", "#ffe3f1"], kind: "sea", sun: [130, 150, 54] },
        { pal: ["#d8f3dc", "#95d5b2"], kind: "forest", sun: null },
        { pal: ["#cdb4f6", "#7b6fb8"], kind: "city", sun: [500, 130, 44] },
        { pal: ["#caf0f8", "#ffd6a5"], kind: "balloon", sun: null },
        { pal: ["#ffe5b4", "#e5989b"], kind: "hills", sun: [160, 200, 70] },
        { pal: ["#b8e0ff", "#a2d2ff"], kind: "sea", sun: [470, 140, 50] },
        { pal: ["#e0aaff", "#9d4edd"], kind: "hills", sun: [300, 170, 58] }
      ].map(function (sp, i) {
        var uri = sampleURI(sp.pal[0], sp.pal[1], sp.kind, sp.sun);
        return { thumb: uri, view: uri, name: "Ảnh mẫu " + (i + 1), kind: "image", sample: true };
      });
      buildBook(); /* dựng sách ngay (có ảnh mẫu) để bấm Album ảnh là xem được liền, dữ liệu Drive về sau sẽ tự thay */

      /* ---------- Trình xem ảnh (Lucian #061, đã đổi tên class/function cho khớp trang) ---------- */
      var lbView = document.getElementById("lbView");
      var lbImgWrap = document.getElementById("lbImgWrap");
      var lbScrim = document.getElementById("lbScrim");
      var lbCount = document.getElementById("lbCount");
      var lbClose = document.getElementById("lbClose");
      var lbVideo = document.getElementById("lbVideo");
      var lbRm = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
      var lbOpen = false, lbClosing = false, lbZ = 1, lbTx = 0, lbTy = 0;
      function tileByIdx(i) {
        return grid.querySelector('[data-file-idx="' + i + '"] .tile');
      }
      function lbRectOf(i) {
        var t = null;
        if (phViewMode === "book") { var sbB = document.getElementById("sbBook"); if (sbB) t = sbB; }
        if (!t) t = tileByIdx(i);
        if (!t) return { l: 0, t: 0, w: window.innerWidth, h: window.innerHeight };
        var r = t.getBoundingClientRect();
        return { l: r.left, t: r.top, w: r.width, h: r.height };
      }
      function isVideo(i) {
        var f = files[i];
        return !!(f && (f.kind === "video" || (f.mimeType || "").indexOf("video/") === 0));
      }
      // Giữ tối đa ba ảnh lớn trong bộ nhớ của trình xem, gồm ảnh đang mở.
      const nearby = new Map();
      let warmTimer = 0;
      function clearViewerImages(keepCurrent = false) {
        clearTimeout(warmTimer);
        lbImg.onload = lbImg.onerror = null;
        if (!keepCurrent || !lbImg.naturalWidth) lbImg.removeAttribute('src');
        lbImg.hidden = true;
        lbPreview.removeAttribute('src');
        lbPreview.hidden = true;
        lbImgWrap.removeAttribute('aria-busy');
      }
      function viewerURLs(i) {
        const n = files.length;
        return new Set([i,(i+1)%n,(i+n-1)%n].filter(j => !isVideo(j))
          .map(j => files[j].view || files[j].thumb).filter(Boolean));
      }
      function warmViewer(i) {
        if (!canPrefetchPhotos() || !lbOpen || lbClosing || current !== i) return;
        for (const url of viewerURLs(i)) {
          if (nearby.has(url)) continue;
          const im = new Image();
          im.fetchPriority = 'low';
          im.decoding = 'async';
          im.onerror = () => { if (nearby.get(url) === im) nearby.delete(url); };
          nearby.set(url,im);
          im.src = url;
        }
      }
      function showPhoto(i, f) {
        const full = f.view || f.thumb;
        const cached = nearby.get(full);
        const image = cached || new Image();
        image.id = 'lbImg';
        image.alt = f.name || 'Ảnh nhóm';
        image.decoding = 'async';
        image.fetchPriority = 'high';
        image.hidden = true;
        if (image !== lbImg) lbImg.replaceWith(image);
        lbImg = image;
        function ready() {
          if (lbImg !== image || current !== i) return;
          image.onload = image.onerror = null;
          image.hidden = false;
          nearby.set(full,image);
          lbPreview.hidden = true;
          lbImgWrap.removeAttribute('aria-busy');
          warmTimer = setTimeout(() => warmViewer(i), 180);
        }
        if (cached && cached.complete && cached.naturalWidth) { ready(); return; }
        const page = phViewMode === 'book' && sbRoot.querySelector(`[data-index="${i}"] .album-main`);
        const preview = page && page.naturalWidth ? page.src : f.thumb;
        if (preview && preview !== full) {
          lbPreview.src = preview;
          lbPreview.hidden = false;
        }
        lbImgWrap.setAttribute('aria-busy','true');
        image.onload = ready;
        image.onerror = () => {
          if (lbImg !== image || current !== i) return;
          nearby.delete(full);
          lbImgWrap.removeAttribute('aria-busy');
          toast('Chưa tải được ảnh lớn. Bạn thử mở lại nhé.', 'err');
        };
        if (!cached) image.src = full;
      }
      function renderLbMetaPanel(i) {
        var f = files[i];
        if (!f) return;
        var b = appBridge();
        var m = metaOf(f.id);
        var capIn = document.getElementById("p4LbCapIn");
        var rxRow = document.getElementById("p4LbReacts");
        var tagsRow = document.getElementById("p4LbTags");
        if (capIn) capIn.value = m.caption || "";
        if (rxRow) {
          rxRow.innerHTML = "";
          var rx = m.reactions && typeof m.reactions === "object" ? m.reactions : {};
          var myId = currentUid();
          REACTIONS.forEach(function (em) {
            var arr = Array.isArray(rx[em]) ? rx[em] : [];
            var rb = document.createElement("button");
            rb.type = "button";
            var on = myId && arr.indexOf(myId) !== -1;
            rb.className = "p4-react-btn" + (on ? " is-on" : "");
            rb.innerHTML = em + (arr.length ? " <span>" + arr.length + "</span>" : "");
            rb.addEventListener("click", function () {
              pop();
              if (b) { b.togglePhotoReaction(f.id, em); renderLbMetaPanel(i); renderGrid(); }
            });
            rxRow.appendChild(rb);
          });
        }
        if (tagsRow && b) {
          var people = b.getPeople() || [];
          var tags = Array.isArray(m.memberTags) ? m.memberTags : [];
          var author = m.uploadedBy ? b.personById(m.uploadedBy) : null;
          var authorHtml = author
            ? '<span class="p4-lb-author">Đăng bởi <strong>' + esc(author.name) + '</strong></span>'
            : '';
          tagsRow.innerHTML = authorHtml + '<span class="p4-tag-label">Thẻ thành viên:</span>' + people.map(function (p) {
            var on = tags.indexOf(p.id) !== -1;
            return '<button type="button" class="p4-pill-opt' + (on ? " is-on" : "") + '" data-lb-tag="' + p.id + '" aria-pressed="' + on + '">' + esc(p.name) + '</button>';
          }).join("");
          tagsRow.querySelectorAll("[data-lb-tag]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              pop();
              var pid = Number(btn.getAttribute("data-lb-tag"));
              var cur = metaOf(f.id);
              var arr = Array.isArray(cur.memberTags) ? cur.memberTags.slice() : [];
              var ix = arr.indexOf(pid);
              if (ix >= 0) arr.splice(ix, 1);
              else arr.push(pid);
              b.setPhotoMetaItem(f.id, { memberTags: arr });
              renderLbMetaPanel(i);
              renderGrid();
              if (typeof window.renderMembers === "function") window.renderMembers();
            });
          });
        }
      }
      var lbCapSaveBtn = document.getElementById("p4LbCapSave");
      if (lbCapSaveBtn) {
        lbCapSaveBtn.addEventListener("click", function () {
          var f = files[current];
          var b = appBridge();
          var capIn = document.getElementById("p4LbCapIn");
          if (!f || !b || !capIn) return;
          pop();
          b.setPhotoMetaItem(f.id, { caption: capIn.value.trim() });
          toast("Đã lưu caption!", "ok");
          renderGrid();
        });
      }

      function setLbMeta(i) {
        var f = files[i];
        var vid = isVideo(i);
        clearViewerImages(true);
        const keep = viewerURLs(i);
        for (const [url, image] of nearby) {
          if (keep.has(url) && image.hasAttribute('src')) continue;
          nearby.delete(url);
          if (!image.complete) image.removeAttribute('src');
        }
        /* Dung video cu truoc khi doi, tranh phat chong. */
        lbVideo.pause();
        lbVideo.removeAttribute("src");
        if (vid) {
          lbVideo.style.display = "block";
          lbVideo.poster = f.thumb;
          lbVideo.src = f.play || f.download;
          try { var pr = lbVideo.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
        } else {
          lbVideo.style.display = "none";
          showPhoto(i, f);
        }
        lightbox.classList.toggle("is-video", vid);
        lbName.textContent = f.name || "Ảnh nhóm";
        var sub = fmtDate(f.createdTime);
        var sz = fmtSize(f.size);
        lbSub.textContent = [sub, sz].filter(Boolean).join(" · ");
        lbCount.textContent = (i + 1) + " / " + files.length;
        lbDownload.href = f.download;
        renderLbMetaPanel(i);
      }
      function lbSetZoom(nz, ox, oy) {
        if (isVideo(current)) { lbZ = 1; lbTx = 0; lbTy = 0; lbImgWrap.style.transform = ""; lightbox.classList.remove("is-zoom"); return; }
        var W = lbView.clientWidth, H = lbView.clientHeight;
        if (nz > 1) { lbTx = Math.min(0, Math.max(W - W * nz, ox - (ox - lbTx) * nz / lbZ)); lbTy = Math.min(0, Math.max(H - H * nz, oy - (oy - lbTy) * nz / lbZ)); }
        else { lbTx = 0; lbTy = 0; }
        lbZ = nz;
        lbImgWrap.style.transform = "translate(" + lbTx + "px," + lbTy + "px) scale(" + lbZ + ")";
        lightbox.classList.toggle("is-zoom", lbZ > 1);
      }
      function lbMorph(from, to, done) {
        var full = { l: 0, t: 0, w: window.innerWidth, h: window.innerHeight };
        var a = from || full, b = to || full;
        if (lbRm) { done && done(); return; }
        lbView.animate([
          { left: a.l + "px", top: a.t + "px", width: a.w + "px", height: a.h + "px", borderRadius: from ? "18px" : "0px" },
          { left: b.l + "px", top: b.t + "px", width: b.w + "px", height: b.h + "px", borderRadius: to ? "18px" : "0px" }
        ], { duration: 290, easing: "cubic-bezier(.2,.8,.2,1)" }).onfinish = function () { done && done(); };
      }
      function openLightbox(i) {
        if (i < 0 || i >= files.length || lbOpen) return;
        lbOpen = true; current = i;
        deleteArmed = false;
        updateDeleteBtn();
        setLbMeta(i);
        lbSetZoom(1);
        lightbox.hidden = false;
        document.body.style.overflow = "hidden";
        lightbox.classList.add("is-open");
        var tile = tileByIdx(i);
        if (tile) tile.classList.add("away");
        lbMorph(lbRectOf(i), null, function () {
          lightbox.classList.add("is-ready");
          lbClose.focus({ preventScroll: true });
        });
      }
      function closeLightbox() {
        if (!lbOpen || lbClosing) return;
        lbClosing = true;
        var i = current;
        lightbox.classList.remove("is-ready", "is-zoom");
        lbSetZoom(1);
        lbView.style.transform = "";
        lightbox.style.removeProperty("--lb-so");
        lbScrim.style.opacity = "0";
        lbMorph(null, lbRectOf(i), function () {
          lbOpen = false; lbClosing = false;
          lightbox.classList.remove("is-open");
          lbScrim.style.opacity = "";
          lightbox.hidden = true;
          clearViewerImages();
          nearby.clear();
          lbVideo.pause();
          lbVideo.removeAttribute("src");
          document.body.style.overflow = "";
          current = -1;
          var tile = tileByIdx(i);
          if (tile) { tile.classList.remove("away"); tile.focus({ preventScroll: true }); }
          if (deferredList) {
            files = deferredList;
            deferredList = null;
            renderGrid();
          }
        });
      }
      function go(d) {
        if (!lbOpen || lbClosing || current < 0 || files.length < 2) return;
        var n = (current + d + files.length) % files.length;
        var prevTile = tileByIdx(current);
        if (prevTile) prevTile.classList.remove("away");
        current = n;
        var tile = tileByIdx(n);
        if (tile) tile.classList.add("away");
        deleteArmed = false;
        updateDeleteBtn();
        lbSetZoom(1);
        if (!lbRm) lbImgWrap.animate([{ transform: "translateX(" + (d * 28) + "px)", opacity: .65 }, { transform: "none", opacity: 1 }], { duration: 230, easing: "cubic-bezier(.2,.8,.2,1)" });
        setLbMeta(n);
      }
      function updateDeleteBtn() {
        lbDelete.classList.toggle("confirm", deleteArmed);
        lbDeleteLabel.textContent = deleteArmed ? "Chắc chắn xóa?" : (isVideo(current) ? "Xóa video" : "Xóa ảnh");
      }
      lbClose.addEventListener("click", function () { pop(); closeLightbox(); });
      document.getElementById("lbPrev").addEventListener("click", function () { pop(); go(-1); });
      document.getElementById("lbNext").addEventListener("click", function () { pop(); go(1); });
      lbDownload.addEventListener("click", function () { pop(); });
      lbScrim.addEventListener("click", function () { closeLightbox(); });
      document.addEventListener("keydown", function (e) {
        if (lightbox.hidden) return;
        if (e.key === "Escape") closeLightbox();
        else if (e.key === "ArrowLeft") go(-1);
        else if (e.key === "ArrowRight") go(1);
      });
      lbView.addEventListener("dblclick", function (e) {
        if (isVideo(current)) return;
        if (e.target.closest("button")) return;
        var r = lbView.getBoundingClientRect(), k = lbView.clientWidth / (r.width || 1);
        lbImgWrap.classList.remove("now");
        lbSetZoom(lbZ > 1 ? 1 : 2, (e.clientX - r.left) * k, (e.clientY - r.top) * k);
      });
      lbView.addEventListener("wheel", function (e) {
        if (!lbOpen) return;
        if (isVideo(current)) return;
        e.preventDefault();
        var r = lbView.getBoundingClientRect(), k = lbView.clientWidth / (r.width || 1);
        lbImgWrap.classList.add("now");
        lbSetZoom(Math.max(1, Math.min(3, lbZ * (e.deltaY < 0 ? 1.12 : 0.89))), (e.clientX - r.left) * k, (e.clientY - r.top) * k);
      }, { passive: false });
      var lbSx = 0, lbSy = 0, lbOx = 0, lbOy = 0, lbMode = "";
      lbView.addEventListener("pointerdown", function (e) {
        if (!lbOpen) return;
        if (isVideo(current)) return;
        lbSx = e.clientX; lbSy = e.clientY; lbOx = lbTx; lbOy = lbTy; lbMode = "wait";
        if (lbView.setPointerCapture) lbView.setPointerCapture(e.pointerId);
      });
      lbView.addEventListener("pointermove", function (e) {
        if (!lbMode) return;
        var r = lbView.getBoundingClientRect(), k = lbView.clientWidth / (r.width || 1);
        var dx = (e.clientX - lbSx) * k, dy = (e.clientY - lbSy) * k;
        if (lbMode === "wait" && Math.hypot(dx, dy) > 6) lbMode = lbZ > 1 ? "pan" : Math.abs(dy) > Math.abs(dx) ? "down" : "side";
        if (lbMode === "pan") {
          lbImgWrap.classList.add("now");
          var W = lbView.clientWidth, H = lbView.clientHeight;
          lbTx = Math.min(0, Math.max(W - W * lbZ, lbOx + dx)); lbTy = Math.min(0, Math.max(H - H * lbZ, lbOy + dy));
          lbImgWrap.style.transform = "translate(" + lbTx + "px," + lbTy + "px) scale(" + lbZ + ")";
        } else if (lbMode === "down") {
          var d = Math.max(0, dy);
          lbView.style.transform = "translateY(" + d + "px) scale(" + (1 - d / 1600) + ")";
          lightbox.style.setProperty("--lb-so", Math.max(0.2, 1 - d / 300).toFixed(2));
        } else if (lbMode === "side") {
          lbImgWrap.classList.add("now");
          lbImgWrap.style.transform = "translateX(" + dx * 0.5 + "px)";
        }
      });
      function lbUp(e) {
        if (!lbMode) return;
        var r = lbView.getBoundingClientRect(), k = lbView.clientWidth / (r.width || 1);
        var dx = (e.clientX - lbSx) * k, dy = (e.clientY - lbSy) * k, m = lbMode;
        lbMode = "";
        lbImgWrap.classList.remove("now");
        if (m === "down") {
          if (dy > 110) { closeLightbox(); return; }
          lbView.style.transition = "transform .4s cubic-bezier(.34,1.4,.64,1)";
          lbView.style.transform = "";
          lightbox.style.removeProperty("--lb-so");
          setTimeout(function () { lbView.style.transition = ""; }, 420);
        } else if (m === "side") {
          lbImgWrap.style.transform = "";
          if (Math.abs(dx) > 70) go(dx < 0 ? 1 : -1);
        }
      }
      lbView.addEventListener("pointerup", lbUp);
      lbView.addEventListener("pointercancel", lbUp);
      lbDelete.addEventListener("click", function () {
        pop();
        if (current < 0) return;
        if (!deleteArmed) {
          deleteArmed = true;
          updateDeleteBtn();
          setTimeout(function () { if (deleteArmed) { deleteArmed = false; updateDeleteBtn(); } }, 3500);
          return;
        }
        var f = files[current];
        deleteArmed = false;
        updateDeleteBtn();
        lbDelete.disabled = true;
        jsonp({ action: "delete", id: f.id }).then(function (res) {
          lbDelete.disabled = false;
          if (res && res.ok) {
            toast("Đã xóa ảnh. Ảnh vẫn lấy lại được trong thùng rác Drive trong 30 ngày.", "ok");
            rememberList(files.filter(item => item.id !== f.id));
            closeLightbox();
            loadList();
          } else {
            toast("Xóa chưa được, thử lại nhé.", "err");
          }
        }).catch(function () {
          lbDelete.disabled = false;
          toast("Xóa chưa được, thử lại nhé.", "err");
        });
      });

      /* ---------- Tải ảnh lên ---------- */
      pickBtn.addEventListener("click", function () {
        pop();
        if (!BRIDGE_URL) { toast("Trang đang chờ nối cầu nối Drive, chưa tải lên được.", "err"); return; }
        fileInput.click();
      });
      fileInput.addEventListener("change", function () {
        if (fileInput.files && fileInput.files.length) handleFiles(fileInput.files);
        fileInput.value = "";
      });
      dropZone.addEventListener("click", function (e) {
        if (uploading || e.target === fileInput || (e.target.closest && e.target.closest("#pickBtn"))) return;
        pop();
        if (!BRIDGE_URL) { toast("Trang đang chờ nối cầu nối Drive, chưa tải lên được.", "err"); return; }
        fileInput.click();
      });
      dropZone.addEventListener("keydown", function (e) {
        if ((e.key === "Enter" || e.key === " ") && !uploading) {
          e.preventDefault();
          pop();
          if (!BRIDGE_URL) { toast("Trang đang chờ nối cầu nối Drive, chưa tải lên được.", "err"); return; }
          fileInput.click();
        }
      });
      var u432Depth = 0;
      dropZone.addEventListener("dragenter", function (e) {
        e.preventDefault();
        u432Depth++;
        if (!uploading) uploader.classList.add("is-drag");
      });
      dropZone.addEventListener("dragover", function (e) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      });
      dropZone.addEventListener("dragleave", function () {
        u432Depth = Math.max(0, u432Depth - 1);
        if (!u432Depth) uploader.classList.remove("is-drag");
      });
      dropZone.addEventListener("drop", function (e) {
        e.preventDefault();
        u432Depth = 0;
        uploader.classList.remove("is-drag");
        if (!BRIDGE_URL) { toast("Trang đang chờ nối cầu nối Drive, chưa tải lên được.", "err"); return; }
        var dt = e.dataTransfer;
        if (dt && dt.files && dt.files.length) handleFiles(dt.files);
      });
      document.getElementById("refreshBtn").addEventListener("click", function () { pop(); loadList(); });

      /* Vòng tiến độ #432 chạy theo tiến độ thật (done/total), không giả lập. */
      function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
      var U432_COL = { jpg: "#0090FF", jpeg: "#0090FF", png: "#8E4EC6", webp: "#0090FF", gif: "#C27A12", heic: "#6B7280", heif: "#6B7280", bmp: "#6B7280" };
      function uploadStart(fileName) {
        var ext = (/\.([a-z0-9]+)$/i.exec(fileName || "") || [, "file"])[1].toLowerCase();
        u432DocTag.style.setProperty("--c", U432_COL[ext] || "#6B7280");
        u432DocTagText.textContent = ext.slice(0, 4).toUpperCase();
        uploader.classList.remove("is-done", "is-out", "is-err");
        uploader.classList.add("is-up");
        u432RingPg.style.strokeDashoffset = 289;
        u432Name.innerHTML = esc(fileName || "");
      }
      function setUploadProgress(done, total, label, fileName) {
        if (total <= 0) return;
        var pct = Math.round((done / total) * 100);
        u432RingPg.style.strokeDashoffset = (289 * (1 - done / total)).toFixed(1);
        if (fileName) {
          var ext = (/\.([a-z0-9]+)$/i.exec(fileName) || [, "file"])[1].toLowerCase();
          u432DocTag.style.setProperty("--c", U432_COL[ext] || "#6B7280");
          u432DocTagText.textContent = ext.slice(0, 4).toUpperCase();
        }
        u432Name.innerHTML = esc(fileName || "") + " <small>· " + pct + "%</small>";
        u432Live.textContent = label;
      }
      function uploadFinish(allOk) {
        if (allOk) uploader.classList.add("is-done");
        else uploader.classList.add("is-err");
        setTimeout(function () {
          uploader.classList.add("is-out");
          setTimeout(function () { uploader.classList.remove("is-up", "is-done", "is-out", "is-err"); }, 350);
        }, 1700);
      }

      function readAsBase64(blob) {
        return new Promise(function (resolve, reject) {
          var r = new FileReader();
          r.onload = function () {
            var s = String(r.result || "");
            var i = s.indexOf(",");
            resolve(i >= 0 ? s.slice(i + 1) : s);
          };
          r.onerror = reject;
          r.readAsDataURL(blob);
        });
      }

      /* Ảnh lớn thì thu nhỏ còn tối đa 2048px (JPEG) cho nhẹ; ảnh nhỏ giữ nguyên. */
      function prepareFile(file) {
        /* Video: gửi nguyên bản (không nén được như ảnh). */
        if (file.type.indexOf("video/") === 0 || /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.name)) {
          return readAsBase64(file).then(function (b64) {
            return { name: file.name, mimeType: file.type || "video/mp4", data: b64 };
          }, function () { return null; });
        }
        var MAX = 2048;
        var KEEP = 4 * 1024 * 1024;
        return new Promise(function (resolve) {
          var url = URL.createObjectURL(file);
          var img = new Image();
          img.onload = function () {
            var w = img.naturalWidth, h = img.naturalHeight;
            URL.revokeObjectURL(url);
            if (Math.max(w, h) <= MAX && file.size <= KEEP) {
              readAsBase64(file).then(function (b64) {
                resolve({ name: file.name, mimeType: file.type || "image/jpeg", data: b64 });
              }, function () { resolve(null); });
              return;
            }
            var scale = Math.min(1, MAX / Math.max(w, h));
            var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
            var canvas = document.createElement("canvas");
            canvas.width = cw; canvas.height = ch;
            try {
              canvas.getContext("2d").drawImage(img, 0, 0, cw, ch);
            canvas.toBlob(function (blob) {
              if (!blob) { resolve(null); return; }
              readAsBase64(blob).then(function (b64) {
                var name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
                resolve({ name: name, mimeType: "image/jpeg", data: b64 });
              }, function () { resolve(null); });
            }, "image/jpeg", 0.85);
            } catch (error) { resolve(null); }
          };
          img.onerror = function () {
            URL.revokeObjectURL(url);
            /* Không đọc được (vd HEIC) thì gửi nguyên bản, Drive tự xử lý. */
            readAsBase64(file).then(function (b64) {
              resolve({ name: file.name, mimeType: file.type || "image/jpeg", data: b64 });
            }, function () { resolve(null); });
          };
          img.src = url;
        });
      }

      function postToBridge(payload) {
        /* POST text/plain = simple request, không preflight.
           Phản hồi có thể không đọc được do chuyển hướng của Google,
           nên thành công được xác nhận bằng cách tải lại danh sách. */
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 120000);
        return fetch(BRIDGE_URL, {
          signal: controller.signal,
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(payload)
        }).then(function () { return true; }, function () { return false; }).finally(() => clearTimeout(timer));
      }

      function waitForFile(name, knownIds, tries, metaToApply) {
        return jsonp({ action: "list" }).then(function (res) {
          if (res && res.ok) {
            files = res.files || [];
            var matchedFile = files.find(function (f) { return f.name === name && !knownIds[f.id]; });
            if (matchedFile) {
              var b = appBridge();
              var uploaderId = (metaToApply && metaToApply.uploadedBy) || currentUid() || 0;
              var tagsToSave = (metaToApply && Array.isArray(metaToApply.memberTags)) ? metaToApply.memberTags.slice() : [];
              if (uploaderId && tagsToSave.indexOf(uploaderId) === -1 && !(metaToApply && metaToApply.fromOtherAlbum)) {
                tagsToSave.unshift(uploaderId);
              }
              if (b && ((metaToApply && metaToApply.caption) || uploaderId || tagsToSave.length)) {
                b.setPhotoMetaItem(matchedFile.id, {
                  caption: (metaToApply && metaToApply.caption) || "",
                  uploadedBy: uploaderId || null,
                  category: "group",
                  memberTags: tagsToSave,
                  reactions: {}
                });
              }
              rememberList(files);
              renderGrid();
              return true;
            }
          }
          if (tries > 0) {
            return new Promise(function (r) { setTimeout(r, 2500); }).then(function () {
              return waitForFile(name, knownIds, tries - 1, metaToApply);
            });
          }
          renderGrid();
          return false;
        }).catch(function () { return false; });
      }

      function handleFiles(fileList) {
        if (uploading) { toast("Đang tải dở, chờ xong đã nhé."); return; }
        var VIDEO_MAX = 25 * 1024 * 1024;
        var tooBig = [];
        var list = Array.prototype.slice.call(fileList).filter(function (f) {
          var isVid = f.type.indexOf("video/") === 0 || /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(f.name);
          var isImg = f.type.indexOf("image/") === 0 || /\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i.test(f.name);
          if (isVid && f.size > VIDEO_MAX) { tooBig.push(f.name); return false; }
          return isImg || isVid;
        });
        if (!list.length) {
          if (tooBig.length) toast("Video \u201c" + tooBig[0] + "\u201d nặng quá 25MB nên chưa tải được. Cắt ngắn hoặc nén lại rồi thử nhé.", "err");
          else toast("Chưa thấy file ảnh hay video nào trong số đã chọn.", "err");
          return;
        }
        if (tooBig.length) toast("Video \u201c" + tooBig.join("\u201d, \u201c") + "\u201d nặng quá 25MB nên bỏ qua.", "err");
        var myIdNow = currentUid();
        var metaSnapshot = pendingUploadMeta || {
          caption: "",
          uploadedBy: myIdNow || null,
          memberTags: myIdNow ? [myIdNow] : [],
          fromOtherAlbum: false
        };
        pendingUploadMeta = null;
        uploading = true;
        pickBtn.disabled = true;
        uploadStart(list[0].name);
        var knownIds = {};
        files.forEach(function (f) { knownIds[f.id] = true; });
        var done = 0, okCount = 0;
        var chain = Promise.resolve();
        list.forEach(function (file) {
          chain = chain.then(function () {
            setUploadProgress(done, list.length, "Đang tải " + (done + 1) + "/" + list.length + ": " + file.name, file.name);
            return prepareFile(file).then(function (payload) {
              if (!payload) return false;
              return postToBridge(payload).then(function () {
                return waitForFile(payload.name, knownIds, 8, metaSnapshot);
              });
            }).catch(() => false).then(function (ok) {
              done++;
              if (ok) { okCount++; knownIds = {}; files.forEach(function (f) { knownIds[f.id] = true; }); }
              setUploadProgress(done, list.length, "Đang tải " + Math.min(done + 1, list.length) + "/" + list.length + "…", file.name);
            });
          });
        });
        chain.then(function () {
          uploading = false;
          pickBtn.disabled = false;
          uploadFinish(okCount === list.length);
          if (okCount === list.length) toast("Đã tải lên " + okCount + " file vào Drive của nhóm.", "ok");
          else if (okCount > 0) toast("Tải được " + okCount + "/" + list.length + " file. Mấy file còn lại thử lại nhé.", "err");
          else toast("Chưa tải lên được. Kiểm tra mạng rồi thử lại nhé.", "err");
          loadList();
        });
      }

      /* Global bridges for Hội bạn & R3F 3D Album Book */
      window.__getBookItems = function () { return sbItems.slice(); };
      window.__openBookItem = openBookItem;
      window.__triggerGalleryRefresh = function () { if (refreshBtn) refreshBtn.click(); };
      window.__getGalleryFiles = function () { return files; };
      window.__ensureGalleryLoaded = function () {
        if (!window.calendarUser || !BRIDGE_URL) return;
        if (!galleryStarted) {
          galleryStarted = true;
          restoreList();
          loadList();
        }
      };
      window.__openGalleryPhotoById = function (fileId) {
        var openWhenReady = function () {
          var idx = files.findIndex(function (f) { return f.id === fileId; });
          if (idx >= 0) { pop(); openLightbox(idx); }
        };
        if (typeof window.switchAppView === "function") window.switchAppView("photos", true);
        else window.location.hash = "#anh-nhom";
        window.__ensureGalleryLoaded();
        setTimeout(openWhenReady, 220);
      };
      window.__uploadForMember = function (personId, fileList) {
        if (!BRIDGE_URL) { toast("Trang đang chờ nối Drive."); return; }
        var myIdNow = currentUid();
        pendingUploadMeta = {
          caption: "",
          uploadedBy: myIdNow || null,
          memberTags: [personId],
          fromOtherAlbum: !!(myIdNow && myIdNow !== personId)
        };
        handleFiles(fileList);
      };

      /* Tự động tải danh sách ảnh Drive một cách lazy khi đã vào trang hoặc cuộn gần tới Album 3D. */
      var galleryStarted = false;
      function startGallery() {
        refreshGalleryMetaUI();
        if (!window.calendarUser || galleryStarted || !document.body.classList.contains('entered')) return;
        galleryStarted = true;
        if (BRIDGE_URL) restoreList();
        loadList();
      }
      document.addEventListener('app:viewchange', function (e) {
        updateSoundBtn();
        if (e.detail?.view === 'photos' && galleryStarted && !uploading && !lbOpen &&
            Date.now() - lastGalleryRequest > 30000) loadList();
      });
      document.addEventListener('app:entered', function () {
        setTimeout(startGallery, 900);
      });
      if (document.body.classList.contains('entered')) {
        setTimeout(startGallery, 650);
      }
      if ("IntersectionObserver" in window) {
        var albumTrigger = document.getElementById("stage-album-book") || document.getElementById("view-photos");
        if (albumTrigger) {
          var galIo = new IntersectionObserver(function (entries) {
            if (entries[0] && entries[0].isIntersecting) {
              startGallery();
              if (galleryStarted) galIo.disconnect();
            }
          }, { rootMargin: "1400px 0px" });
          galIo.observe(albumTrigger);
        }
      }
      })();
    
