(function setupFooterLinks() {
    var footer = document.getElementById("siteFooter");
    if (!footer) return;

    function syncActiveFooterLink() {
      var hash = (window.location.hash || "#lich-ranh").toLowerCase();
      if (hash === "#so-anh") hash = "#anh-nhom";
      if (hash === "#gacha-section") hash = "#vong-quay";
      var links = footer.querySelectorAll("a[data-footer-view]");
      for (var i = 0; i < links.length; i++) {
        var a = links[i];
        var isCurrent = (a.getAttribute("href") || "").toLowerCase() === hash;
        if (isCurrent) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      }
    }

    footer.addEventListener("click", function (e) {
      var a = e.target.closest("a");
      if (!a) return;
      var view = a.getAttribute("data-footer-view");
      var action = a.getAttribute("data-footer-action");
      if (view && typeof window.switchAppView === "function") {
        e.preventDefault();
        window.switchAppView(view, true);
        syncActiveFooterLink();
        return;
      }
      if (action) {
        e.preventDefault();
        if (action === "calpick") {
          if (typeof window.switchAppView === "function") window.switchAppView("lich", true);
          var pickBtn = document.getElementById("calPickBtn");
          if (pickBtn) pickBtn.click();
        } else {
          var dockBtn = document.querySelector('#sideDock [data-dock-action="' + action + '"]');
          if (dockBtn) dockBtn.click();
        }
      }
    });

    window.addEventListener("hashchange", syncActiveFooterLink);
    document.addEventListener("app:viewchange", syncActiveFooterLink);
    syncActiveFooterLink();
  })();
