/* ============================================================
   Web Push Reminders — Nhắc điền lịch mỗi tối Chủ nhật 20:00 (giờ VN)
   Frontend chỉ chứa VAPID PUBLIC KEY (tuyệt đối không có private key).
   Worker riêng: lich-ranh-push.launemten.workers.dev (không đụng lich-ranh-sync).
   ============================================================ */
(function () {
  "use strict";

  var PUSH_API = window.__PUSH_API || "https://lich-ranh-push.launemten.workers.dev";
  var VAPID_PUBLIC_KEY = "BK4rrTrTwlra4lnMHybO2vvHs5pPIVQzk2PWZ8hlpTPy5G6bZiJVL9KcqrUNYINadqZ7HK-OTM3M06bJayn7mk0";
  var ASK_LATER_KEY = "lr-push-ask-later-until";
  var ASK_COOLDOWN_MS = 24 * 3600 * 1000;
  var lastSyncedSig = "";
  var modalEl = null;
  var autoPromptChecked = false;
  var isAutoMode = false;

  function isSupported() {
    return (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window
    );
  }

  function isIosDevice() {
    var ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function isStandalone() {
    try {
      return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    } catch (e) {
      return false;
    }
  }

  function b64uToUint8(base64String) {
    var padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = window.atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function currentIdentity() {
    var b = window.__appBridge;
    if (b && typeof b.currentUser === "function") {
      var p = b.currentUser();
      if (p) return { userId: String(p.id), userName: String(p.name || "") };
    }
    var uid = null, uname = "";
    try {
      uid = window.localStorage.getItem("lr-gate-uid");
      uname = window.localStorage.getItem("lr-gate-name") || window.calendarUser || "";
    } catch (e) {}
    return { userId: uid != null && uid !== "" ? String(uid) : null, userName: String(uname || "") };
  }

  async function getRegistration() {
    if (!isSupported()) return null;
    try {
      return await navigator.serviceWorker.ready;
    } catch (e) {
      return null;
    }
  }

  async function getSubscription() {
    var reg = await getRegistration();
    if (!reg || !reg.pushManager) return null;
    try {
      return await reg.pushManager.getSubscription();
    } catch (e) {
      return null;
    }
  }

  function updateMenuDot(isOn) {
    var btn = document.querySelector('.u408-it[data-act="push"]');
    if (!btn) return;
    var dot = btn.querySelector(".u408-push-dot");
    if (!dot) {
      dot = document.createElement("span");
      dot.className = "u408-push-dot";
      dot.setAttribute("aria-hidden", "true");
      btn.appendChild(dot);
    }
    dot.classList.toggle("is-on", !!isOn);
    btn.title = isOn ? "Đang bật nhắc tối Chủ nhật 20:00" : "Bật nhắc điền lịch tối Chủ nhật 20:00";
  }

  async function syncSubscriptionToServer(sub) {
    if (!sub) return { ok: false, offline: true };
    var id = currentIdentity();
    var json = sub.toJSON ? sub.toJSON() : sub;
    var res = await fetch(PUSH_API + "/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscription: { endpoint: json.endpoint, keys: json.keys },
        userId: id.userId,
        userName: id.userName
      })
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    lastSyncedSig = id.userId + "|" + id.userName + "|" + json.endpoint.slice(-16);
    return { ok: true };
  }

  async function refreshIdentitySync() {
    if (!isSupported() || Notification.permission !== "granted") {
      updateMenuDot(false);
      return;
    }
    var reg = await getRegistration();
    var sub = reg && reg.pushManager ? await reg.pushManager.getSubscription().catch(function () { return null; }) : null;
    if (!sub && reg && reg.pushManager) {
      try {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64uToUint8(VAPID_PUBLIC_KEY)
        });
      } catch (e) {
        sub = null;
      }
    }
    updateMenuDot(!!sub);
    if (!sub) return;
    var id = currentIdentity();
    var ep = sub.endpoint || "";
    var sig = id.userId + "|" + id.userName + "|" + ep.slice(-16);
    if (sig !== lastSyncedSig && (id.userId || id.userName)) {
      syncSubscriptionToServer(sub).catch(function () {});
    }
  }

  function isAppUnlockedAndEntered() {
    try {
      if (!document.body || !document.body.classList.contains("entered")) return false;
      if (document.getElementById("gate")) return false;
      if (document.body.classList.contains("gate-locked")) return false;
      var lb = document.getElementById("lightbox");
      if (lb && !lb.hidden) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  function shouldAutoPrompt() {
    if (autoPromptChecked || !isSupported()) return false;
    if (Notification.permission !== "default") return false;
    if (!isAppUnlockedAndEntered()) return false;
    try {
      var until = Number(window.localStorage.getItem(ASK_LATER_KEY) || "0");
      if (until && Date.now() < until) return false;
    } catch (e) {}
    return true;
  }

  function dismissForLater() {
    try { window.localStorage.setItem(ASK_LATER_KEY, String(Date.now() + ASK_COOLDOWN_MS)); } catch (e) {}
    closeModal();
  }

  async function maybeAutoPrompt() {
    if (!shouldAutoPrompt()) return;
    autoPromptChecked = true;
    var sub = await getSubscription();
    if (sub) {
      updateMenuDot(true);
      return;
    }
    if (!isAppUnlockedAndEntered()) { autoPromptChecked = false; return; }
    openPushDialog(true);
  }

  async function enablePush() {
    if (!isSupported()) {
      if (isIosDevice() && !isStandalone()) {
        throw new Error("Trên iPhone, hãy bấm Chia sẻ → Thêm vào MH chính trước rồi mở từ icon ngoài màn hình chính (iOS 16.4+).");
      }
      throw new Error("Trình duyệt này chưa hỗ trợ thông báo đẩy.");
    }
    var perm = await Notification.requestPermission();
    if (perm !== "granted") {
      throw new Error("Bạn chưa cho phép thông báo. Hãy bật lại quyền trong cài đặt trình duyệt / điện thoại.");
    }
    var reg = await getRegistration();
    if (!reg) throw new Error("Service Worker chưa sẵn sàng. Hãy tải lại trang rồi thử lại.");

    var sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64uToUint8(VAPID_PUBLIC_KEY)
      });
    }
    await syncSubscriptionToServer(sub);
    updateMenuDot(true);
    return sub;
  }

  async function disablePush() {
    var sub = await getSubscription();
    if (sub) {
      var ep = sub.endpoint;
      try { await sub.unsubscribe(); } catch (e) {}
      try {
        await fetch(PUSH_API + "/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: ep })
        });
      } catch (e) {}
    }
    lastSyncedSig = "";
    updateMenuDot(false);
  }

  async function sendTestPush() {
    var sub = await getSubscription();
    if (!sub) throw new Error("Bạn chưa bật thông báo trên máy này.");
    var res = await fetch(PUSH_API + "/api/push/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint })
    });
    if (!res.ok) {
      var data = {};
      try { data = await res.json(); } catch (e) {}
      if (res.status === 410) {
        updateMenuDot(false);
        throw new Error("Đăng ký thông báo đã hết hạn. Hãy tắt đi rồi bật lại nhé.");
      }
      throw new Error(data.error || ("Không gửi thử được (HTTP " + res.status + ")."));
    }
    return true;
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.hidden = true;
  }

  function buildModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement("div");
    modalEl.className = "pwa-push-backdrop";
    modalEl.hidden = true;
    modalEl.innerHTML =
      '<div class="pwa-push-card" role="dialog" aria-modal="true" aria-labelledby="pwaPushTitle">' +
        '<button type="button" class="pwa-push-x" aria-label="Đóng">×</button>' +
        '<div class="pwa-push-badge">🔔 Chủ nhật hằng tuần · 20:00</div>' +
        '<h2 id="pwaPushTitle" class="pwa-push-title">Nhắc điền lịch tuần sau</h2>' +
        '<p class="pwa-push-desc">Mỗi tối Chủ nhật lúc 20:00, Bé Ma sẽ nhắn riêng nếu bạn chưa điền ngày rảnh cho tuần tới.</p>' +
        '<div class="pwa-push-status" id="pwaPushStatus">Đang kiểm tra…</div>' +
        '<div class="pwa-push-msg" id="pwaPushMsg" role="status" aria-live="polite"></div>' +
        '<div class="pwa-push-actions">' +
          '<button type="button" class="cta-btn press pwa-push-main" id="pwaPushToggle">Bật nhắc lịch</button>' +
          '<button type="button" class="pwa-push-sec" id="pwaPushTest" hidden>Gửi thông báo thử</button>' +
          '<button type="button" class="pwa-push-later" id="pwaPushLater" hidden>Để sau</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modalEl);

    modalEl.addEventListener("click", function (e) {
      if (e.target === modalEl) {
        if (isAutoMode) dismissForLater();
        else closeModal();
      }
    });
    modalEl.querySelector(".pwa-push-x").addEventListener("click", function () {
      if (isAutoMode) dismissForLater();
      else closeModal();
    });
    modalEl.querySelector("#pwaPushLater").addEventListener("click", dismissForLater);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && modalEl && !modalEl.hidden) {
        if (isAutoMode) dismissForLater();
        else closeModal();
      }
    });

    modalEl.querySelector("#pwaPushToggle").addEventListener("click", async function () {
      var btn = modalEl.querySelector("#pwaPushToggle");
      var msg = modalEl.querySelector("#pwaPushMsg");
      msg.textContent = "";
      msg.className = "pwa-push-msg";
      btn.disabled = true;
      try {
        var sub = await getSubscription();
        if (sub && Notification.permission === "granted") {
          await disablePush();
          msg.textContent = "Đã tắt thông báo nhắc lịch trên máy này.";
        } else {
          await enablePush();
          try { window.localStorage.removeItem(ASK_LATER_KEY); } catch (e) {}
          isAutoMode = false;
          msg.textContent = "Đã bật! Tối Chủ nhật 20:00 Bé Ma sẽ nhắc nếu bạn chưa điền lịch.";
          msg.classList.add("is-ok");
        }
      } catch (err) {
        var text = (err && err.message) || "Không kết nối được máy chủ nhắc lịch.";
        if (/Failed to fetch|NetworkError|Load failed/i.test(text)) {
          text = "Chưa kết nối được máy chủ nhắc lịch (kiểm tra Worker lich-ranh-push trên Cloudflare).";
        }
        msg.textContent = text;
        msg.classList.add("is-err");
      } finally {
        btn.disabled = false;
        renderModalState();
      }
    });

    modalEl.querySelector("#pwaPushTest").addEventListener("click", async function () {
      var testBtn = modalEl.querySelector("#pwaPushTest");
      var msg = modalEl.querySelector("#pwaPushMsg");
      msg.textContent = "";
      msg.className = "pwa-push-msg";
      testBtn.disabled = true;
      try {
        await sendTestPush();
        msg.textContent = "Đã gửi thử! Chờ vài giây sẽ thấy Bé Ma báo trên điện thoại.";
        msg.classList.add("is-ok");
      } catch (err) {
        var text = (err && err.message) || "Không gửi thử được.";
        if (/Failed to fetch|NetworkError|Load failed/i.test(text)) {
          text = "Chưa kết nối được máy chủ nhắc lịch (kiểm tra Worker lich-ranh-push trên Cloudflare).";
        }
        msg.textContent = text;
        msg.classList.add("is-err");
      } finally {
        testBtn.disabled = false;
      }
    });

    return modalEl;
  }

  async function renderModalState() {
    var el = buildModal();
    var st = el.querySelector("#pwaPushStatus");
    var toggle = el.querySelector("#pwaPushToggle");
    var testBtn = el.querySelector("#pwaPushTest");
    var laterBtn = el.querySelector("#pwaPushLater");

    if (!isSupported()) {
      if (isIosDevice() && !isStandalone()) {
        st.textContent = "iPhone cần cài app ra màn hình chính trước (iOS 16.4+)";
        st.className = "pwa-push-status is-warn";
      } else {
        st.textContent = "Trình duyệt chưa hỗ trợ thông báo đẩy";
        st.className = "pwa-push-status is-warn";
      }
      toggle.hidden = true;
      testBtn.hidden = true;
      if (laterBtn) laterBtn.hidden = true;
      return;
    }

    toggle.hidden = false;
    var perm = Notification.permission;
    if (perm === "denied") {
      st.textContent = "Bạn đã chặn quyền thông báo trên máy này";
      st.className = "pwa-push-status is-err";
      toggle.textContent = "Thử bật lại";
      toggle.classList.remove("is-off");
      testBtn.hidden = true;
      if (laterBtn) laterBtn.hidden = true;
      updateMenuDot(false);
      return;
    }

    var sub = await getSubscription();
    if (sub && perm === "granted") {
      st.textContent = "Đang bật trên thiết bị này";
      st.className = "pwa-push-status is-on";
      toggle.textContent = "Tắt thông báo";
      toggle.classList.add("is-off");
      testBtn.hidden = false;
      if (laterBtn) laterBtn.hidden = true;
      updateMenuDot(true);
    } else {
      st.textContent = isAutoMode ? "Chỉ cần bấm 1 lần rồi chọn Cho phép" : "Đang tắt trên thiết bị này";
      st.className = isAutoMode ? "pwa-push-status is-on" : "pwa-push-status";
      toggle.textContent = isAutoMode ? "Cho phép thông báo ngay" : "Bật nhắc CN 20:00";
      toggle.classList.remove("is-off");
      testBtn.hidden = true;
      if (laterBtn) laterBtn.hidden = !isAutoMode;
      updateMenuDot(false);
    }
  }

  function openPushDialog(auto) {
    isAutoMode = !!auto;
    var el = buildModal();
    var msg = el.querySelector("#pwaPushMsg");
    if (msg) { msg.textContent = ""; msg.className = "pwa-push-msg"; }
    el.hidden = false;
    renderModalState();
  }

  window.__openPushDialog = function () { openPushDialog(false); };
  window.__refreshPushSync = refreshIdentitySync;

  function scheduleAutoCheck() {
    setTimeout(function () {
      refreshIdentitySync();
      maybeAutoPrompt();
    }, 1200);
  }

  window.addEventListener("load", function () {
    scheduleAutoCheck();
    if (document.body && window.MutationObserver) {
      var obs = new MutationObserver(function () {
        if (document.body.classList.contains("entered")) {
          scheduleAutoCheck();
          if (autoPromptChecked || (isSupported() && Notification.permission !== "default")) {
            obs.disconnect();
          }
        }
      });
      obs.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    }
  });
  document.addEventListener("app:viewchange", function () {
    setTimeout(function () {
      refreshIdentitySync();
      maybeAutoPrompt();
    }, 500);
  });
})();
