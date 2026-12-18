/* ============================================================
   PHASE 4 — Hội bạn: Thẻ thành viên Sticker ID Card & Tủ ảnh cá nhân
   Đồng bộ 100% với Cloudflare KV & Google Drive qua window.__appBridge
   ============================================================ */
(function () {
  "use strict";

  var albumPersonId = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function bridge() { return window.__appBridge || null; }

  function birthdayInfo(dob) {
    var s = String(dob || "").replace(/\D/g, "");
    if (s.length !== 8) return null;
    var day = parseInt(s.slice(0, 2), 10);
    var month = parseInt(s.slice(2, 4), 10);
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var next = new Date(now.getFullYear(), month - 1, day);
    if (next.getTime() < today.getTime()) {
      next = new Date(now.getFullYear() + 1, month - 1, day);
    }
    var diff = Math.round((next.getTime() - today.getTime()) / 86400000);
    var shortDate = String(day).padStart(2, "0") + "/" + String(month).padStart(2, "0");
    return { days: diff, date: shortDate, isToday: diff === 0 };
  }

  function taggedPhotosOf(personId) {
    var b = bridge();
    if (!b) return [];
    var files = typeof window.__getGalleryFiles === "function" ? (window.__getGalleryFiles() || []) : [];
    var meta = b.getPhotoMeta() || {};
    return files.filter(function (f) {
      var m = meta[f.id];
      if (!m) return false;
      if (m.uploadedBy === personId) return true;
      return Array.isArray(m.memberTags) && m.memberTags.indexOf(personId) !== -1;
    });
  }

  function avatarMarkup(person, idx, cls) {
    var b = bridge();
    var col = b ? b.colorFor(person, idx) : { solid: "#6c4cf1" };
    if (person.avatar) {
      return '<img class="' + cls + '" src="' + esc(person.avatar) + '" alt="' + esc(person.name) + '" />';
    }
    var init = (person.name || "?").trim().charAt(0).toUpperCase();
    return '<span class="' + cls + '" style="background:' + col.solid + '">' + esc(init) + '</span>';
  }

  function renderMembers() {
    var root = document.getElementById("members-root");
    var b = bridge();
    if (!root || !b) return;
    var people = b.getPeople() || [];
    var me = b.currentUser();

    /* Tìm sinh nhật sắp tới gần nhất */
    var nearest = null;
    people.forEach(function (p) {
      var info = birthdayInfo(p.dob);
      if (!info) return;
      if (!nearest || info.days < nearest.days) {
        nearest = { name: p.name, days: info.days, date: info.date, isToday: info.isToday };
      }
    });

    var bdayBanner = nearest
      ? '<span class="p4-bday-banner">' +
        (nearest.isToday
          ? 'Hôm nay sinh nhật ' + esc(nearest.name) + '!'
          : 'Sinh nhật gần nhất: ' + esc(nearest.name) + ' · ' + nearest.date + ' (còn ' + nearest.days + ' ngày)') +
        '</span>'
      : '';

    var html = '<div class="p4-members-bar">' +
      bdayBanner +
      '<span class="spacer"></span>' +
      '<button type="button" class="cta-btn press" data-m-act="add-member">+ Thêm thành viên</button>' +
      '</div>';

    if (!people.length) {
      html += '<div class="card card-soft empty-box"><p class="big">Chưa có thành viên nào</p><p>Bấm “+ Thêm thành viên” để tạo thẻ đầu tiên cho hội nhé.</p></div>';
      root.innerHTML = html;
      return;
    }

    html += '<div class="p4-members-grid">';
    people.forEach(function (person, idx) {
      var col = b.colorFor(person, idx);
      var isMe = me && me.id === person.id;
      var bd = birthdayInfo(person.dob);
      var count = taggedPhotosOf(person.id).length;
      var ff = person.funFacts || {};
      var factsHtml = "";
      if (ff.role) factsHtml += '<span class="p4-fact-chip">Vai trò: <strong>' + esc(ff.role) + '</strong></span>';
      if (ff.favFood) factsHtml += '<span class="p4-fact-chip">Món ruột: <strong>' + esc(ff.favFood) + '</strong></span>';
      if (ff.usuallyFree) factsHtml += '<span class="p4-fact-chip">Hay rảnh: <strong>' + esc(ff.usuallyFree) + '</strong></span>';

      html += '<article class="p4-id-card">' +
        '<div class="p4-id-ribbon" style="background:' + col.solid + '">' +
          '<span class="p4-id-stamp">MEMBER ID</span>' +
          (isMe ? '<span class="p4-id-stamp">Bạn</span>' : '') +
        '</div>' +
        '<div class="p4-id-body">' +
          '<div class="p4-id-avatar-row">' +
            '<button type="button" class="p4-id-av-btn" data-m-avatar="' + person.id + '" title="Đổi ảnh & màu" aria-label="Đổi ảnh và màu của ' + esc(person.name) + '">' + avatarMarkup(person, idx, "p4-id-av") + '</button>' +
            (bd ? '<span class="p4-bday-chip' + (bd.isToday ? " is-today" : "") + '">' + (bd.isToday ? "Hôm nay sinh nhật!" : (bd.date + " · còn " + bd.days + " ngày")) + '</span>' : '') +
          '</div>' +
          '<div><h3 class="p4-id-name">' + esc(person.name) + '</h3>' +
            (person.nickname ? '<p class="p4-id-nick">Biệt danh: ' + esc(person.nickname) + '</p>' : '') +
          '</div>' +
          (person.mood ? '<p class="p4-id-mood">' + esc(person.mood) + '</p>' : '') +
          (factsHtml ? '<div class="p4-facts">' + factsHtml + '</div>' : '') +
          '<div class="p4-id-actions">' +
            '<button type="button" class="p4-btn-album" data-m-album="' + person.id + '">Tủ ảnh (' + count + ')</button>' +
            '<button type="button" class="p4-btn-edit" data-m-edit="' + person.id + '">Sửa hồ sơ</button>' +
          '</div>' +
        '</div></article>';
    });
    html += '</div>';
    root.innerHTML = html;

    root.querySelector('[data-m-act="add-member"]').addEventListener("click", function () {
      b.openPersonDialog("add", null);
    });
    root.querySelectorAll("[data-m-album]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openMemberAlbum(Number(btn.getAttribute("data-m-album")));
      });
    });
    root.querySelectorAll("[data-m-edit]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = b.personById(Number(btn.getAttribute("data-m-edit")));
        if (p) b.openPersonDialog("edit", p);
      });
    });
    root.querySelectorAll("[data-m-avatar]").forEach(function (el) {
      el.addEventListener("click", function () {
        var p = b.personById(Number(el.getAttribute("data-m-avatar")));
        if (p) b.openAvatarDialog(p, b.getPeople().indexOf(p));
      });
    });
  }

  function closeMemberAlbum() {
    albumPersonId = null;
    var host = document.getElementById("p4-album-root");
    if (host) host.innerHTML = "";
    document.body.style.overflow = "";
  }

  function openMemberAlbum(personId) {
    albumPersonId = personId;
    var b = bridge();
    if (!b) return;
    /* Đảm bảo danh sách ảnh từ Drive đã nạp để tủ ảnh cá nhân luôn có dữ liệu thật */
    if (typeof window.__ensureGalleryLoaded === "function") {
      window.__ensureGalleryLoaded();
    }
    renderMemberAlbum();
  }

  function renderMemberAlbum() {
    var host = document.getElementById("p4-album-root");
    var b = bridge();
    if (!host || !b || albumPersonId == null) return;
    var person = b.personById(albumPersonId);
    if (!person) { closeMemberAlbum(); return; }
    var idx = b.getPeople().indexOf(person);
    var allPhotos = taggedPhotosOf(person.id);
    var meta = b.getPhotoMeta() || {};

    var gridHtml = allPhotos.length
      ? '<div class="p4-album-grid">' + allPhotos.map(function (f) {
          var m = meta[f.id] || {};
          var cap = m.caption || String(f.name || "Ảnh").replace(/\.[^.]+$/, "");
          return '<button type="button" class="p4-album-item" data-ma-open="' + esc(f.id) + '">' +
            '<div class="p4-album-frame"><img src="' + esc(f.thumb || f.view || "") + '" alt="' + esc(cap) + '" loading="lazy" /></div>' +
            '<span class="p4-album-cap">' + esc(cap) + '</span>' +
            '</button>';
        }).join("") + '</div>'
      : '<div class="p4-album-empty">Chưa có ảnh hay video nào của <strong>' + esc(person.name) + '</strong>. Bấm nút tải ảnh bên trên để thêm vào tủ nhé!</div>';

    host.innerHTML =
      '<div class="p4-album-backdrop" id="p4AlbumBd">' +
      '<div class="p4-album-sheet" role="dialog" aria-modal="true" aria-label="Tủ ảnh của ' + esc(person.name) + '">' +
        '<div class="p4-album-head">' +
          avatarMarkup(person, idx, "p4-id-av") +
          '<div class="p4-album-head-meta">' +
            '<h2>Tủ ảnh của ' + esc(person.name) + '</h2>' +
            '<p>' + allPhotos.length + ' ảnh/video đã lưu' + (person.mood ? ' · ' + esc(person.mood) : '') + '</p>' +
          '</div>' +
          '<button type="button" class="p4-album-close" id="p4AlbumClose" aria-label="Đóng">' +
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="p4-album-toolbar">' +
          '<span class="p4-album-count">Tất cả (' + allPhotos.length + ')</span>' +
          '<span class="spacer"></span>' +
          '<label class="btn-accent press" style="cursor:pointer">+ Up ảnh vào tủ' +
            '<input type="file" id="p4AlbumFileIn" accept="image/*,video/*" multiple class="sr-only" /></label>' +
        '</div>' +
        gridHtml +
      '</div></div>';

    document.body.style.overflow = "hidden";
    document.getElementById("p4AlbumBd").addEventListener("click", function (e) {
      if (e.target.id === "p4AlbumBd") closeMemberAlbum();
    });
    document.getElementById("p4AlbumClose").addEventListener("click", closeMemberAlbum);
    host.querySelectorAll("[data-ma-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var fid = btn.getAttribute("data-ma-open");
        closeMemberAlbum();
        if (typeof window.__openGalleryPhotoById === "function") {
          window.__openGalleryPhotoById(fid);
        }
      });
    });
    var fin = document.getElementById("p4AlbumFileIn");
    if (fin) {
      fin.addEventListener("change", function () {
        if (!fin.files || !fin.files.length) return;
        if (typeof window.__uploadForMember === "function") {
          b.toast("Đang tải ảnh lên tủ của " + person.name + "…");
          window.__uploadForMember(person.id, fin.files);
        } else {
          b.toast("Mở tab Ảnh nhóm trước rồi thử lại nhé.");
        }
        fin.value = "";
      });
    }
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && albumPersonId != null) closeMemberAlbum();
  });
  document.addEventListener("app:viewchange", function (e) {
    if (e && e.detail && e.detail.view === "members") {
      if (typeof window.__ensureGalleryLoaded === "function") window.__ensureGalleryLoaded();
      renderMembers();
    }
  });
  document.addEventListener("app:photosloaded", function () {
    renderMembers();
    if (albumPersonId != null) renderMemberAlbum();
  });

  window.renderMembers = renderMembers;
})();
