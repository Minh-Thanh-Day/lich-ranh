/* Điều hướng 1 trang duy nhất (Single-Page R3F 3D Books):
   - Nhấn "Lịch rảnh": cuộn mượt đến đúng trạng thái mở hoàn toàn của Quyển Lịch 3D.
   - Nhấn "Ảnh nhóm": cuộn mượt đến đúng trạng thái mở hoàn toàn của Quyển Album 3D.
   - Nhấn "Vòng quay" / "Hội bạn": cuộn mượt đến khu vực tương ứng ở cuối trang.
   - Không tải lại trang, không nhảy đột ngột, tự sáng mục menu theo vị trí cuộn. */
(function () {
  "use strict";

  if (window.gsap && window.ScrollToPlugin) {
    window.gsap.registerPlugin(window.ScrollToPlugin);
  }

  var calStage = document.getElementById("stage-calendar-book") || document.getElementById("sec-lich-ranh");
  var albumStage = document.getElementById("stage-album-book") || document.getElementById("view-photos");
  var gachaView = document.getElementById("view-gacha");
  var membersView = document.getElementById("view-members");
  var dock = document.getElementById("sideDock");
  if (!calStage || !albumStage || !dock) return;

  if (gachaView) gachaView.hidden = false;
  if (membersView) membersView.hidden = false;

  var linkLich = dock.querySelector('[data-view-link="lich"]');
  var linkGacha = dock.querySelector('[data-view-link="gacha"]');
  var linkPhotos = dock.querySelector('[data-view-link="photos"]');
  var linkMembers = dock.querySelector('[data-view-link="members"]');
  var headText = dock.querySelector(".dock-head-text");

  var META = {
    lich: {
      title: "Lịch rảnh công khai — Lằng nhằng không lăng nhăng",
      hash: "#lich-ranh",
      strong: "Lịch rảnh",
      small: "Lịch tuần của nhóm"
    },
    photos: {
      title: "Album Ảnh nhóm — Lằng nhằng không lăng nhăng",
      hash: "#anh-nhom",
      strong: "Ảnh nhóm",
      small: "Album 3D của cả nhóm"
    },
    gacha: {
      title: "Vòng quay Gacha — Lằng nhằng",
      hash: "#vong-quay",
      strong: "Vòng quay",
      small: "Ăn gì – Đi đâu – Ai khao?"
    },
    members: {
      title: "Hội bạn — Lằng nhằng",
      hash: "#hoi-ban",
      strong: "Hội bạn",
      small: "Thẻ thành viên & tủ ảnh"
    }
  };

  var current = null;
  var programmaticScrolling = false;
  var scrollTween = null;

  function viewFromHash() {
    var h = (window.location.hash || "").toLowerCase();
    if (h === "#anh-nhom" || h === "#so-anh") return "photos";
    if (h === "#vong-quay" || h === "#gacha-section") return "gacha";
    if (h === "#hoi-ban") return "members";
    return "lich";
  }

  function setLinkState(el, active, label) {
    if (!el) return;
    el.setAttribute("aria-label", active ? label + " — phần đang xem" : label);
    el.classList.toggle("is-active", active);
    if (active) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  }

  function syncActiveUI(view, updateHistory, pushHistory) {
    if (!META[view]) view = "lich";
    var changed = view !== current;
    current = view;

    var isPhotos = view === "photos";
    var isGacha = view === "gacha";
    var isMembers = view === "members";

    document.body.classList.toggle("ph-view", isPhotos);
    document.body.classList.toggle("gacha-view", isGacha);
    document.body.classList.toggle("members-view", isMembers);

    setLinkState(linkLich, view === "lich", "Lịch rảnh");
    setLinkState(linkGacha, isGacha, "Vòng quay");
    setLinkState(linkPhotos, isPhotos, "Ảnh nhóm");
    setLinkState(linkMembers, isMembers, "Hội bạn");

    var m = META[view];
    if (headText) {
      var strong = headText.querySelector("strong");
      var small = headText.querySelector("small");
      if (strong) strong.textContent = m.strong;
      if (small) small.textContent = m.small;
    }
    document.title = m.title;

    if (updateHistory) {
      try {
        if (pushHistory) window.history.pushState(null, "", m.hash);
        else if (window.location.hash !== m.hash) window.history.replaceState(null, "", m.hash);
      } catch (e) {}
    }

    if (changed) {
      document.dispatchEvent(new CustomEvent("app:viewchange", { detail: { view: view } }));
    }
  }

  function absTop(node) {
    if (!node) return 0;
    return (window.scrollY || window.pageYOffset || 0) + node.getBoundingClientRect().top;
  }

  /* Tính đúng toạ độ Y để sách 3D mở phẳng 100% ở giữa màn hình */
  function targetScrollYForView(view) {
    var vh = window.innerHeight || 800;
    if (document.body.classList.contains("no-webgl-books")) {
      var fbEl =
        view === "photos"
          ? albumStage
          : view === "gacha"
            ? gachaView
            : view === "members"
              ? membersView
              : document.getElementById("sec-lich-ranh");
      return Math.max(0, Math.round(absTop(fbEl) - 18));
    }

    if (view === "lich") {
      return Math.max(0, Math.round(absTop(calStage) + (calStage.offsetHeight - vh) * 0.52));
    }

    if (view === "photos") {
      /* Khớp chính xác vùng mở phẳng 56% của ScrollTrigger r3fAlbumBookTrigger (start: top bottom-=120, end: bottom top+=80) */
      var aTop = absTop(albumStage);
      var aHeight = albumStage.offsetHeight || vh * 2.3;
      var aStart = aTop - (vh - 120);
      var aEnd = aTop + aHeight - 80;
      return Math.max(0, Math.round(aStart + (aEnd - aStart) * 0.56));
    }

    if (view === "gacha" && gachaView) {
      return Math.max(0, Math.round(absTop(gachaView) - 18));
    }

    if (view === "members" && membersView) {
      return Math.max(0, Math.round(absTop(membersView) - 18));
    }

    return 0;
  }

  function scrollToView(view, pushHistory) {
    if (!META[view]) view = "lich";

    if (view !== "lich") {
      var cp = document.getElementById("calPickPanel");
      if (cp && !cp.hidden) {
        var cc = document.getElementById("calPickClose");
        if (cc) cc.click();
      }
    }

    syncActiveUI(view, true, !!pushHistory);

    var destY = targetScrollYForView(view);
    var curY = window.scrollY || window.pageYOffset || 0;
    var dist = Math.abs(destY - curY);
    if (dist < 6) return;

    var reduced =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      window.scrollTo(0, destY);
      return;
    }

    if (window.gsap && window.ScrollToPlugin) {
      if (scrollTween) scrollTween.kill();
      programmaticScrolling = true;
      var dur = Math.min(1.5, Math.max(0.7, dist / 2400));
      scrollTween = window.gsap.to(window, {
        scrollTo: { y: destY, autoKill: true },
        duration: dur,
        ease: "power2.inOut",
        onComplete: function () {
          programmaticScrolling = false;
          scrollTween = null;
          syncActiveUI(view, false, false);
        },
        onInterrupt: function () {
          programmaticScrolling = false;
          scrollTween = null;
        }
      });
    } else {
      try {
        window.scrollTo({ top: destY, behavior: "smooth" });
      } catch (e) {
        window.scrollTo(0, destY);
      }
    }
  }

  var spyRaf = 0;
  function detectSectionOnScroll() {
    spyRaf = 0;
    if (programmaticScrolling || !document.body.classList.contains("entered")) return;

    var probeY = (window.scrollY || window.pageYOffset || 0) + (window.innerHeight || 800) * 0.42;
    var albumStart = absTop(albumStage);
    var gachaStart = gachaView ? absTop(gachaView) : Infinity;
    var membersStart = membersView ? absTop(membersView) : Infinity;

    var detected = "lich";
    if (probeY >= membersStart - 80) detected = "members";
    else if (probeY >= gachaStart - 80) detected = "gacha";
    else if (probeY >= albumStart + 60) detected = "photos";

    if (detected !== current) {
      syncActiveUI(detected, true, false);
    }
  }

  function onScrollSpy() {
    if (!spyRaf) spyRaf = requestAnimationFrame(detectSectionOnScroll);
  }

  if (linkLich) linkLich.addEventListener("click", function (e) { e.preventDefault(); scrollToView("lich", true); });
  if (linkGacha) linkGacha.addEventListener("click", function (e) { e.preventDefault(); scrollToView("gacha", true); });
  if (linkPhotos) linkPhotos.addEventListener("click", function (e) { e.preventDefault(); scrollToView("photos", true); });
  if (linkMembers) linkMembers.addEventListener("click", function (e) { e.preventDefault(); scrollToView("members", true); });

  var calPickGrid = document.getElementById("calPickGrid");
  if (calPickGrid) {
    calPickGrid.addEventListener("click", function (e) {
      if (e.target && e.target.closest("button") && current !== "lich") {
        scrollToView("lich", true);
      }
    });
  }

  window.addEventListener("scroll", onScrollSpy, { passive: true });
  window.addEventListener("resize", onScrollSpy, { passive: true });
  window.addEventListener("popstate", function () {
    scrollToView(viewFromHash(), false);
  });

  window.switchAppView = function (view, push) {
    scrollToView(view, push !== false);
  };

  var initialHash = (window.location.hash || "").toLowerCase();
  var initialView = viewFromHash();
  syncActiveUI(initialView, false, false);

  function jumpInitialHashIfNeeded() {
    if (
      initialHash === "#anh-nhom" ||
      initialHash === "#so-anh" ||
      initialHash === "#vong-quay" ||
      initialHash === "#hoi-ban"
    ) {
      setTimeout(function () {
        scrollToView(initialView, false);
      }, 280);
    }
  }

  if (document.body.classList.contains("entered")) {
    jumpInitialHashIfNeeded();
  } else {
    document.addEventListener("app:entered", jumpInitialHashIfNeeded, { once: true });
  }
})();
