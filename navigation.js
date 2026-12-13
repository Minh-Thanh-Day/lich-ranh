
      /* Chuyển 2 trang trong web gộp (Lịch rảnh <-> Ảnh nhóm) không tải lại
         trang: đổi hidden của 2 vùng, đổi .is-active trên menu dọc, đổi
         tiêu đề + hash. Màn chào không bao giờ hiện lại khi chuyển trang. */
      (function () {
        var main = document.querySelector("main");
        var photosView = document.getElementById("view-photos");
        var dock = document.getElementById("sideDock");
        if (!main || !photosView || !dock) return;
        var linkLich = dock.querySelector('[data-view-link="lich"]');
        var linkPhotos = dock.querySelector('[data-view-link="photos"]');
        var headText = dock.querySelector(".dock-head-text");
        var TITLES = { lich: "Lịch rảnh công khai", photos: "Ảnh nhóm Lăng nhăng" };
        var current = null;
        function viewFromHash() { return window.location.hash === "#anh-nhom" ? "photos" : "lich"; }
        function apply(view, push) {
          if (view === current) return;
          current = view;
          var isPhotos = view === "photos";
          var lb = document.getElementById("lightbox");
          if (isPhotos) {
            var cp = document.getElementById("calPickPanel");
            if (cp && !cp.hidden) { var cc = document.getElementById("calPickClose"); if (cc) cc.click(); }
          }
          if (lb && !lb.hidden) document.body.style.overflow = isPhotos ? "hidden" : "";
          main.hidden = isPhotos;
          photosView.hidden = !isPhotos;
          document.body.classList.toggle("ph-view", isPhotos);
          if (linkLich) {
            linkLich.setAttribute('aria-label', 'Lịch rảnh');
            linkLich.classList.toggle("is-active", !isPhotos);
            if (!isPhotos) linkLich.setAttribute("aria-current", "page"); else linkLich.removeAttribute("aria-current");
          }
          if (linkPhotos) {
            linkPhotos.setAttribute('aria-label', 'Ảnh nhóm');
            linkPhotos.classList.toggle("is-active", isPhotos);
            if (isPhotos) linkPhotos.setAttribute("aria-current", "page"); else linkPhotos.removeAttribute("aria-current");
          }
          if (headText) {
            var strong = headText.querySelector("strong");
            var small = headText.querySelector("small");
            if (strong) strong.textContent = isPhotos ? "Ảnh nhóm" : "Lịch rảnh";
            if (small) small.textContent = isPhotos ? "Ảnh của cả nhóm" : "Bảng lịch của cả nhóm";
          }
          document.title = isPhotos ? TITLES.photos : TITLES.lich;
          if (push) {
            try { window.history.pushState(null, "", isPhotos ? "#anh-nhom" : "#lich-ranh"); } catch (e) {}
          }
          window.scrollTo(0, 0);
          document.dispatchEvent(new CustomEvent("app:viewchange", { detail: { view: view } }));
        }
        if (linkLich) linkLich.addEventListener("click", function (e) { e.preventDefault(); apply("lich", true); });
        if (linkPhotos) linkPhotos.addEventListener("click", function (e) { e.preventDefault(); apply("photos", true); });
        window.addEventListener("hashchange", function () { apply(viewFromHash(), false); });
        window.addEventListener("popstate", function () { apply(viewFromHash(), false); });
        apply(viewFromHash(), false);
      })();
    