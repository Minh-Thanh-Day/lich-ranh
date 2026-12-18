/* Chuyển 4 trang trong web gộp (Lịch rảnh <-> Vòng quay <-> Ảnh nhóm <-> Hội bạn)
   không tải lại trang: đổi hidden, đổi .is-active trên menu dọc, đổi tiêu đề + hash. */
(function () {
  var main = document.querySelector("main");
  var gachaView = document.getElementById("view-gacha");
  var photosView = document.getElementById("view-photos");
  var membersView = document.getElementById("view-members");
  var dock = document.getElementById("sideDock");
  if (!main || !photosView || !dock) return;

  var linkLich = dock.querySelector('[data-view-link="lich"]');
  var linkGacha = dock.querySelector('[data-view-link="gacha"]');
  var linkPhotos = dock.querySelector('[data-view-link="photos"]');
  var linkMembers = dock.querySelector('[data-view-link="members"]');
  var headText = dock.querySelector(".dock-head-text");

  var META = {
    lich: { title: "Lịch rảnh công khai", hash: "#lich-ranh", strong: "Lịch rảnh", small: "Bảng lịch của cả nhóm" },
    gacha: { title: "Vòng quay Gacha — Lăng nhăng", hash: "#vong-quay", strong: "Vòng quay", small: "Ăn gì – Đi đâu – Ai khao?" },
    photos: { title: "Ảnh nhóm Lăng nhăng", hash: "#anh-nhom", strong: "Ảnh nhóm", small: "Sổ ảnh của cả nhóm" },
    members: { title: "Hội bạn — Lăng nhăng", hash: "#hoi-ban", strong: "Hội bạn", small: "Thẻ thành viên & tủ ảnh" }
  };

  var current = null;
  function viewFromHash() {
    var h = (window.location.hash || "").toLowerCase();
    if (h === "#anh-nhom" || h === "#so-anh") return "photos";
    if (h === "#vong-quay" || h === "#gacha-section") return "gacha";
    if (h === "#hoi-ban") return "members";
    return "lich";
  }

  function setLinkState(el, active, label) {
    if (!el) return;
    el.setAttribute("aria-label", label);
    el.classList.toggle("is-active", active);
    if (active) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  }

  function apply(view, push) {
    if (!META[view]) view = "lich";
    if (view === current) return;
    current = view;

    var isPhotos = view === "photos";
    var isGacha = view === "gacha";
    var isMembers = view === "members";
    if (isPhotos || isGacha || isMembers) {
      var cp = document.getElementById("calPickPanel");
      if (cp && !cp.hidden) { var cc = document.getElementById("calPickClose"); if (cc) cc.click(); }
    }
    var lb = document.getElementById("lightbox");
    if (lb && !lb.hidden) document.body.style.overflow = isPhotos ? "hidden" : "";

    main.hidden = view !== "lich";
    if (gachaView) gachaView.hidden = !isGacha;
    photosView.hidden = !isPhotos;
    if (membersView) membersView.hidden = !isMembers;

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
    if (push) {
      try { window.history.pushState(null, "", m.hash); } catch (e) {}
    }
    window.scrollTo(0, 0);
    document.dispatchEvent(new CustomEvent("app:viewchange", { detail: { view: view } }));
  }

  if (linkLich) linkLich.addEventListener("click", function (e) { e.preventDefault(); apply("lich", true); });
  if (linkGacha) linkGacha.addEventListener("click", function (e) { e.preventDefault(); apply("gacha", true); });
  if (linkPhotos) linkPhotos.addEventListener("click", function (e) { e.preventDefault(); apply("photos", true); });
  if (linkMembers) linkMembers.addEventListener("click", function (e) { e.preventDefault(); apply("members", true); });
  window.addEventListener("hashchange", function () { apply(viewFromHash(), false); });
  window.addEventListener("popstate", function () { apply(viewFromHash(), false); });
  window.switchAppView = apply;
  apply(viewFromHash(), false);
})();
