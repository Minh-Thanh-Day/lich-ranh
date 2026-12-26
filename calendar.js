
      "use strict";

      /* ---------------- State (in-memory for this visit) ---------------- */
      var DAYS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
      var DAYS_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
      var WEEKDAYS_VI = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
      var QUICK_NOTES = ["Cả ngày", "Sáng", "Chiều", "Tối", "19h–22h"];
      var PALETTE = [
        { solid: "#6c4cf1", soft: "#ece7ff", ink: "#4a2fd6" },
        { solid: "#ff6a3d", soft: "#ffe7dc", ink: "#c7431d" },
        { solid: "#1faf7a", soft: "#d9f5e7", ink: "#0d7a54" },
        { solid: "#f2b01e", soft: "#fff3cf", ink: "#9a6d05" },
        { solid: "#3d8bff", soft: "#dcecff", ink: "#1c5fc0" },
        { solid: "#ef5da8", soft: "#ffe0f0", ink: "#b92c77" },
        { solid: "#0ea5b7", soft: "#d8f4f8", ink: "#0b6b78" },
        { solid: "#e11d48", soft: "#ffe0e7", ink: "#9f1239" },
        { solid: "#65a30d", soft: "#ecfccb", ink: "#3f6212" },
        { solid: "#c026d3", soft: "#fae8ff", ink: "#86198f" },
        { solid: "#b45309", soft: "#fdeed3", ink: "#78350f" },
        { solid: "#475569", soft: "#e2e8f0", ink: "#1e293b" }
      ];
      var BG_PRESETS = [
        { name: "Tím nhạt", value: "linear-gradient(160deg, #efeaff 0%, #d9ccff 100%)" },
        { name: "Cam đào", value: "linear-gradient(160deg, #ffe9de 0%, #ffd3bd 100%)" },
        { name: "Xanh bạc hà", value: "linear-gradient(160deg, #dcf7e8 0%, #bdeeda 100%)" },
        { name: "Xanh da trời", value: "linear-gradient(160deg, #dcecff 0%, #c2ddff 100%)" },
        { name: "Hồng phấn", value: "linear-gradient(160deg, #ffe3f0 0%, #ffd0e6 100%)" },
        { name: "Vàng nắng", value: "linear-gradient(160deg, #fff4d1 0%, #ffe9a6 100%)" }
      ];

      var nextId = 100;
      function uid() { return nextId++; }

      var state = {
        people: [
          { id: 1, name: "Ánh", avatar: null },
          { id: 2, name: "Hương", avatar: null },
          { id: 3, name: "Thành", avatar: null },
          { id: 4, name: "Vinh", avatar: null }
        ],
        months: [],
        activeMonth: null,
        monthsCollapsed: false,
        cells: {},   /* monthKey -> { "personId:day": note } */
        budgets: {}, /* weekKey (ngày thứ 2 của tuần, YYYY-MM-DD) -> { personId: amount } */
        events: [],   /* { id, title, startDate, endDate, note, places: [{id, personId, place}], votes: {personId: "go"|"no"} } */
        background: { mode: "default", value: null } /* nền chung của cả nhóm: {mode: "default"|"photo"|"color", value: null|dataURL JPEG|màu/gradient CSS} */
      };
      (function seedMonths() {
        var now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1;
        for (var i = 0; i < 16; i++) {
          state.months.push(y + "-" + String(m).padStart(2, "0"));
          m++; if (m > 12) { m = 1; y++; }
        }
        state.activeMonth = state.months[0];
      })();

      /* ---------------- Lịch tháng + tuần (xem theo lịch thật) ----------------
         selectedDay chỉ là góc xem trên máy này, không lưu chung nên bấm
         ngày không tốn lượt ghi KV. Tháng thì vẫn lưu chung như trước. */
      var selectedDay = null;
      var calViewMonth = null; /* tháng phần lịch đang xem: tự do mọi tháng/năm, độc lập với tháng của bảng */
      var calPeekDay = null; /* ngày được bấm xem trong tháng lịch chưa có trong bảng */
      var calSyncBoardMonth = null; /* tháng bảng lần sync gần nhất: bảng đổi tháng thì lịch đi theo */
      var justTappedDay = null; /* ngày vừa bấm: để nút ngày đó nảy anim-pop sau khi vẽ lại */
      var justVotedKey = null; /* vote vừa bấm ("eventId:personId:go|no"): chỉ nút đó nảy anim-pop sau khi vẽ lại */
      var lxLastMonth = null; /* tháng đã vẽ lần trước: chỉ đổi tháng mới chạy lại anim-month */
      var lxLastEventsKey = null; /* danh sách sự kiện đã vẽ: chỉ thêm/bớt sự kiện mới chạy lại anim-card */

      /* ---------------- Phase 2 state ---------------- */
      var P2_SLOTS = [
        { key: "sang", label: "Sáng" },
        { key: "chieu", label: "Chiều" },
        { key: "toi", label: "Tối" }
      ];
      var P2_BRUSHES = ["Cả ngày", "Sáng", "Chiều", "Tối", ""];
      var quickPaint = { on: false, brush: "Cả ngày" };
      var memoryPhotoIndex = -1;
      var memoryPhotoKey = null;
      var p2ToastTimer = null;

      function p2Toast(msg) {
        var el = document.getElementById("p2-toast");
        if (!el) return;
        el.textContent = msg;
        el.classList.add("is-show");
        if (p2ToastTimer) clearTimeout(p2ToastTimer);
        p2ToastTimer = setTimeout(function () { el.classList.remove("is-show"); }, 2600);
      }

      /* Tách ghi chú lịch rảnh cũ & mới thành tập buổi { sang, chieu, toi, flex, extra }. */
      function parseSlots(note) {
        var raw = String(note || "").trim();
        var res = { sang: false, chieu: false, toi: false, flex: false, extra: "" };
        if (!raw) return res;
        var extraParts = [];
        var mainText = raw;
        if (raw.indexOf("|") !== -1) {
          var segs = raw.split("|");
          mainText = segs[0].trim();
          extraParts.push(segs.slice(1).join("|").trim());
        }
        var lower = raw.toLowerCase();
        if (lower.indexOf("cả ngày") !== -1 || lower.indexOf("ca ngay") !== -1 || lower.indexOf("full") !== -1) {
          res.sang = res.chieu = res.toi = true;
        } else {
          if (/(^|[\s,·/|+-])(sáng|sang)(?=$|[\s,·/|+-])/i.test(lower)) res.sang = true;
          if (/(^|[\s,·/|+-])(chiều|chieu)(?=$|[\s,·/|+-])/i.test(lower)) res.chieu = true;
          if (/(^|[\s,·/|+-])(tối|toi|đêm|dem)(?=$|[\s,·/|+-])/i.test(lower)) res.toi = true;

          /* Nhận diện khoảng giờ như 19h–22h, 8:00-11:00, sau 18h, trước 12h */
          var rangeRe = /(\d{1,2})\s*(?:h|:|giờ)?\s*(?:\d{2})?\s*(?:[-–—~]|đến|to)\s*(\d{1,2})/gi;
          var rm, matchedHour = false;
          while ((rm = rangeRe.exec(lower)) !== null) {
            var h1 = parseInt(rm[1], 10), h2 = parseInt(rm[2], 10);
            if (h1 >= 0 && h1 <= 24 && h2 >= 0 && h2 <= 24 && h2 >= h1) {
              matchedHour = true;
              if (h1 < 12 && h2 > 5) res.sang = true;
              if (h1 < 18 && h2 > 12) res.chieu = true;
              if (h2 >= 18 || h1 >= 18) res.toi = true;
            }
          }
          if (!matchedHour) {
            var afterM = lower.match(/sau\s*(\d{1,2})\s*(?:h|:|giờ)?/i);
            if (afterM) {
              var ah = parseInt(afterM[1], 10);
              if (ah < 12) { res.sang = res.chieu = res.toi = true; }
              else if (ah < 18) { res.chieu = res.toi = true; }
              else { res.toi = true; }
            }
            var beforeM = lower.match(/trước\s*(\d{1,2})\s*(?:h|:|giờ)?/i);
            if (beforeM) {
              var bh = parseInt(beforeM[1], 10);
              if (bh <= 12) res.sang = true;
              else if (bh <= 18) { res.sang = res.chieu = true; }
              else { res.sang = res.chieu = res.toi = true; }
            }
          }
        }
        if (!res.sang && !res.chieu && !res.toi) res.flex = true;
        /* Tìm phần chữ tự do (bỏ tên buổi nếu đã parse) để điền lại vào ô ghi chú trong popover */
        if (extraParts.length) {
          res.extra = extraParts.filter(Boolean).join(" ").trim();
        } else {
          var isOnlySlots = /^(cả ngày|ca ngay|sáng|chiều|tối|đêm|sang|chieu|toi|dem|[\s,·/|+-])+$/i.test(mainText);
          if (!isOnlySlots) res.extra = mainText;
        }
        return res;
      }

      function formatSlotsNote(slots, extraText) {
        var extra = String(extraText || "").trim();
        var picked = [];
        if (slots.sang) picked.push("Sáng");
        if (slots.chieu) picked.push("Chiều");
        if (slots.toi) picked.push("Tối");
        if (picked.length === 3) {
          return extra ? ("Cả ngày | " + extra) : "Cả ngày";
        }
        if (picked.length > 0) {
          var label = picked.join(" · ");
          return extra ? (label + " | " + extra) : label;
        }
        return extra;
      }

      function slotNamesLabel(slotArr) {
        if (slotArr.length === 3) return "Cả ngày";
        return slotArr.map(function (k) {
          return k === "sang" ? "Sáng" : k === "chieu" ? "Chiều" : "Tối";
        }).join(" · ");
      }

      function normNameKey(s) {
        return String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      }
      function currentUserPerson() {
        var i;
        if (window.calendarUserId != null) {
          var byId = personById(Number(window.calendarUserId));
          if (byId) return byId;
        }
        try {
          var savedDob = window.localStorage.getItem("lr-gate-dob");
          if (savedDob) {
            var dobKey = String(savedDob).replace(/\D/g, "");
            for (i = 0; i < state.people.length; i++) {
              if (state.people[i].dob && String(state.people[i].dob).replace(/\D/g, "") === dobKey) {
                return state.people[i];
              }
            }
          }
        } catch (e) {}
        var u = window.calendarUser;
        if (!u) return null;
        var key = normNameKey(u);
        for (i = 0; i < state.people.length; i++) {
          if (normNameKey(state.people[i].name) === key) return state.people[i];
        }
        return null;
      }

      /* Ngày lễ, Tết Việt Nam — đã kiểm chứng theo lịch nghỉ chính thức
         (Thông báo 11483/TB-BNV cho Tết 2027; lịch âm–dương các báo Tuổi Trẻ,
         thientue.vn). kind: "tet" = Tết, "holiday" = ngày nghỉ lễ,
         "folk" = ngày lễ dân gian. Phủ tới 4/2028 để thêm tháng sau vẫn có. */
      var HOLIDAYS = {
        "2026-11-24": { name: "Ngày Văn hóa Việt Nam", short: "Văn hóa VN", kind: "holiday" },
        "2027-01-01": { name: "Tết Dương lịch", short: "Tết DL", kind: "holiday" },
        "2027-01-30": { name: "Ông Công Ông Táo", short: "Ông Táo", kind: "folk" },
        "2027-02-04": { name: "28 Tết", short: "28 Tết", kind: "tet" },
        "2027-02-05": { name: "Giao thừa", short: "Giao thừa", kind: "tet" },
        "2027-02-06": { name: "Mùng 1 Tết", short: "Mùng 1", kind: "tet" },
        "2027-02-07": { name: "Mùng 2 Tết", short: "Mùng 2", kind: "tet" },
        "2027-02-08": { name: "Mùng 3 Tết", short: "Mùng 3", kind: "tet" },
        "2027-02-09": { name: "Mùng 4 Tết", short: "Mùng 4", kind: "tet" },
        "2027-02-10": { name: "Mùng 5 Tết", short: "Mùng 5", kind: "tet" },
        "2027-02-20": { name: "Rằm tháng Giêng", short: "Rằm", kind: "folk" },
        "2027-04-16": { name: "Giỗ Tổ Hùng Vương", short: "Giỗ Tổ", kind: "holiday" },
        "2027-04-30": { name: "Giải phóng miền Nam", short: "30/4", kind: "holiday" },
        "2027-05-01": { name: "Quốc tế Lao động", short: "1/5", kind: "holiday" },
        "2027-06-09": { name: "Tết Đoan Ngọ", short: "Đoan Ngọ", kind: "folk" },
        "2027-09-02": { name: "Quốc khánh", short: "Quốc khánh", kind: "holiday" },
        "2027-09-15": { name: "Tết Trung thu", short: "Trung thu", kind: "folk" },
        "2027-11-24": { name: "Ngày Văn hóa Việt Nam", short: "Văn hóa VN", kind: "holiday" },
        "2028-01-01": { name: "Tết Dương lịch", short: "Tết DL", kind: "holiday" },
        "2028-01-19": { name: "Ông Công Ông Táo", short: "Ông Táo", kind: "folk" },
        "2028-01-25": { name: "Giao thừa", short: "Giao thừa", kind: "tet" },
        "2028-01-26": { name: "Mùng 1 Tết", short: "Mùng 1", kind: "tet" },
        "2028-01-27": { name: "Mùng 2 Tết", short: "Mùng 2", kind: "tet" },
        "2028-01-28": { name: "Mùng 3 Tết", short: "Mùng 3", kind: "tet" },
        "2028-02-09": { name: "Rằm tháng Giêng", short: "Rằm", kind: "folk" },
        "2028-04-04": { name: "Giỗ Tổ Hùng Vương", short: "Giỗ Tổ", kind: "holiday" }
      };
      /* Lễ dương lịch cố định, năm nào cũng có — dùng cho các năm ngoài
         khoảng dữ liệu chi tiết ở trên (lễ âm lịch như Tết, Giỗ Tổ chỉ có
         sẵn tới 4/2028). */
      var FIXED_HOLIDAYS = {
        "01-01": { name: "Tết Dương lịch", short: "Tết DL", kind: "holiday" },
        "04-30": { name: "Giải phóng miền Nam", short: "30/4", kind: "holiday" },
        "05-01": { name: "Quốc tế Lao động", short: "1/5", kind: "holiday" },
        "09-02": { name: "Quốc khánh", short: "Quốc khánh", kind: "holiday" },
        "11-24": { name: "Ngày Văn hóa Việt Nam", short: "Văn hóa VN", kind: "holiday" }
      };
      function holidayOf(dateKey) { return HOLIDAYS[dateKey] || FIXED_HOLIDAYS[dateKey.slice(5)] || null; }
      function dateKeyOf(d) {
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      }
      function todayKey() { return dateKeyOf(new Date()); }
      function mondayOf(d) {
        var m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
        return m;
      }
      function defaultDayFor(monthKey) {
        var now = new Date();
        var cur = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
        if (monthKey === cur) return dateKeyOf(now);
        return monthKey + "-01";
      }
      /* Lịch rảnh lưu theo ngày thật: cells[tháng]["người:YYYY-MM-DD"].
         Mỗi tuần trong tháng có lịch riêng — đổi tuần là bảng điền đổi theo. */
      function cellNoteOn(personId, dateKey) {
        var m = state.cells[dateKey.slice(0, 7)] || {};
        return m[personId + ":" + dateKey] || "";
      }
      function setCellNoteOn(personId, dateKey, note) {
        var mk = dateKey.slice(0, 7);
        if (!state.cells[mk]) state.cells[mk] = {};
        var key = personId + ":" + dateKey;
        if (note) state.cells[mk][key] = note;
        else delete state.cells[mk][key];
      }
      function weekDatesOf(dateKey) {
        var d = parseDateKey(dateKey);
        if (!d) return [];
        var monday = mondayOf(d);
        var out = [];
        for (var i = 0; i < 7; i++) out.push(dateKeyOf(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)));
        return out;
      }
      /* Dữ liệu cũ lưu theo thứ trong tuần ("người:0..6") nên mọi tuần
         trong tháng đều giống nhau — đó là lỗi anh vừa gặp. Chuyển mỗi
         ô cũ thành 1 ô ngày thật, rơi vào tuần mặc định của tháng đó
         (tuần chứa hôm nay nếu là tháng hiện tại, không thì tuần chứa
         mùng 1). Chỉ đổi trong bộ nhớ; lần lưu chung tiếp theo của
         người dùng mới ghi dạng mới lên server. */
      function migrateCellsToDates() {
        Object.keys(state.cells).forEach(function (mk) {
          var bucket = state.cells[mk];
          Object.keys(bucket).forEach(function (ck) {
            var parts = ck.split(":");
            if (parts.length !== 2 || !/^[0-6]$/.test(parts[1])) return;
            var pid = parts[0], wd = Number(parts[1]), note = bucket[ck];
            delete bucket[ck];
            var anchor = parseDateKey(defaultDayFor(mk));
            if (!anchor) return;
            var monday = mondayOf(anchor);
            var d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + wd);
            var dk = dateKeyOf(d), targetMk = dk.slice(0, 7);
            if (!state.cells[targetMk]) state.cells[targetMk] = {};
            if (!state.cells[targetMk][pid + ":" + dk]) state.cells[targetMk][pid + ":" + dk] = note;
          });
        });
      }
      /* Tháng đã có bao nhiêu người điền lịch rảnh: "none" = chưa ai điền,
         "partial" = mới có vài người, "full" = tất cả mọi người đều đã điền
         ít nhất 1 ô. Chỉ tính ô lịch rảnh, không tính tiền. */
      function monthFillStatus(monthKey) {
        var total = state.people.length;
        if (total === 0) return { status: "none", filled: 0, total: 0 };
        var filled = 0;
        var bucket = state.cells[monthKey] || {};
        var filledIds = new Set(Object.keys(bucket).filter(k => bucket[k] !== "").map(k => k.split(":")[0]));
        state.people.forEach(function (p) {
          if (filledIds.has(String(p.id))) filled++;
        });
        if (filled === 0) return { status: "none", filled: 0, total: total };
        return { status: filled === total ? "full" : "partial", filled: filled, total: total };
      }
      function weekLabel(monday) {
        var end = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
        var s = monday.getDate() + "/" + (monday.getMonth() + 1);
        var e = end.getDate() + "/" + (end.getMonth() + 1) + "/" + end.getFullYear();
        if (monday.getFullYear() !== end.getFullYear()) s += "/" + monday.getFullYear();
        return s + " – " + e;
      }
      function calendarHTML() {
        /* Bảng đổi tháng thì lịch đi theo; còn lại lịch xem tự do, không
           đụng vào tháng của bảng. */
        if (state.activeMonth !== calSyncBoardMonth) {
          calSyncBoardMonth = state.activeMonth;
          calViewMonth = state.activeMonth;
          calPeekDay = null;
        }
        var viewKey = calViewMonth || state.activeMonth || todayKey().slice(0, 7);
        var parts = viewKey.split("-");
        var y = Number(parts[0]), mo = Number(parts[1]);
        var currentWeek = weekDatesOf(selectedDay || todayKey());
        var lead = ((new Date(y, mo - 1, 1).getDay()) + 6) % 7; /* Thứ 2 = 0 */
        var daysInMonth = new Date(y, mo, 0).getDate();
        var today = todayKey();
        var html = '<section class="card card-soft calendar-card" aria-label="Lịch tháng ' + monthLabel(viewKey) + '">';
        html += '<div class="cal-head"><h2>Tháng ' + monthLabel(viewKey) + '</h2><span class="cal-hint">' + (state.months.indexOf(viewKey) >= 0 ? 'Chọn ngày để xem tuần' : 'Tháng chưa có trong bảng') + '</span></div>';
        html += '<div class="cal-grid">';
        DAYS_SHORT.forEach(function (s2) { html += '<span class="cal-dow">' + s2 + "</span>"; });
        var i;
        for (i = 0; i < lead; i++) html += '<span class="cal-blank"></span>';
        for (var d = 1; d <= daysInMonth; d++) {
          var key = viewKey + "-" + String(d).padStart(2, "0");
          var wd = ((new Date(y, mo - 1, d).getDay()) + 6) % 7;
          var hol = holidayOf(key);
          var hasNote = state.people.some(function (pp) { return cellNoteOn(pp.id, key) !== ""; });
          var cls = "cal-day press";
          if (currentWeek.includes(key)) cls += " in-week";
          if (key === today) cls += " today";
          if (key === selectedDay || key === calPeekDay) cls += " selected";
          if (key === justTappedDay) cls += " anim-pop";
          if (hol) cls += " hol-" + hol.kind;
          html += '<button type="button" class="' + cls + '" data-action="day" data-date="' + key + '" aria-label="' + DAYS[wd] + ", ngày " + d + (hol ? ", " + esc(hol.name) : "") + '"><span class="cal-num">' + d + "</span>";
          if (hol) html += '<span class="cal-hol" title="' + esc(hol.name) + '">' + esc(hol.short) + "</span>";
          else if (hasNote) html += '<span class="cal-dot"></span>';
          html += "</button>";
        }
        var trail = (7 - ((lead + daysInMonth) % 7)) % 7;
        for (i = 0; i < trail; i++) html += '<span class="cal-blank"></span>';
        html += "</div>";
        var prevKey = monthKeyOffset(viewKey, -1), nextKey = monthKeyOffset(viewKey, 1);
        html += '<div class="cal-nav">' +
          '<button type="button" class="cal-nav-btn press" data-action="cal-prev">‹ ' + monthLabel(prevKey) + "</button>" +
          '<button type="button" class="cal-nav-btn press cal-today-btn" data-action="cal-today">Hôm nay</button>' +
          '<button type="button" class="cal-nav-btn press" data-action="cal-next">' + monthLabel(nextKey) + " ›</button>" +
          "</div></section>";
        return html;
      }
      function monthKeyOffset(monthKey, delta) {
        var pp = monthKey.split("-");
        var dt = new Date(Number(pp[0]), Number(pp[1]) - 1 + delta, 1);
        return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0");
      }
      function weekHTML() {
        if (!selectedDay) return "";
        var sel = parseDateKey(selectedDay);
        if (!sel) return "";
        var monday = mondayOf(sel);
        var today = todayKey();
        var html = '<section class="card card-soft week-card" aria-label="Tuần của ngày đã chọn">';
        html += "<h2>Tuần " + weekLabel(monday) + "</h2>";
        html += '<div class="week-days">';
        for (var i = 0; i < 7; i++) {
          var d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
          var key = dateKeyOf(d);
          var wd = (d.getDay() + 6) % 7;
          var hol = holidayOf(key);
          var free = state.people.map(function (p) {
            return { person: p, note: cellNoteOn(p.id, key) };
          }).filter(function (x) { return x.note !== ""; });
          var cls = "week-day press";
          if (key === selectedDay) cls += " selected";
          if (key === justTappedDay) cls += " anim-pop";
          if (key === today) cls += " today";
          if (hol) cls += " hol-" + hol.kind;
          if (state.people.length > 0 && free.length === state.people.length) cls += " all-free";
          html += '<button type="button" class="' + cls + '" data-action="day" data-date="' + key + '" aria-label="' + DAYS[wd] + ", ngày " + d.getDate() + "/" + (d.getMonth() + 1) + (hol ? ", " + esc(hol.name) : "") + '">';
          html += '<span class="wd-name">' + DAYS_SHORT[wd] + "</span>";
          html += '<span class="wd-date">' + d.getDate() + "/" + (d.getMonth() + 1) + "</span>";
          if (hol) html += '<span class="wd-hol">' + esc(hol.name) + "</span>";
          if (free.length === 0) {
            html += '<span class="wd-free none">Chưa ai rảnh</span>';
          } else {
            html += '<span class="wd-free">' + free.map(function (x) { return esc(x.person.name) + ": " + esc(x.note); }).join("<br>") + "</span>";
          }
          if (state.people.length > 0 && free.length === state.people.length) html += '<span class="wd-all">Cả nhóm rảnh</span>';
          html += "</button>";
        }
        html += "</div></section>";
        return html;
      }

      /* ---------------- Helpers ---------------- */
      function esc(s) {
        return String(s == null ? "" : s)
          .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
      }
      function paletteFor(i) { return PALETTE[i % PALETTE.length]; }
      /* Màu riêng của từng người: person.color là mã hex (vd "#ff6a3d").
         Chưa chọn thì dùng màu mặc định theo vị trí trong bảng. */
      function mixColor(hex, target, t) {
        function ch(s, i) { return parseInt(s.substr(i, 2), 16); }
        var h = hex.replace("#", ""), g = target.replace("#", "");
        var r = Math.round(ch(h, 0) + (ch(g, 0) - ch(h, 0)) * t);
        var gg = Math.round(ch(h, 2) + (ch(g, 2) - ch(h, 2)) * t);
        var b = Math.round(ch(h, 4) + (ch(g, 4) - ch(h, 4)) * t);
        function hx(n) { var s = n.toString(16); return s.length === 1 ? "0" + s : s; }
        return "#" + hx(r) + hx(gg) + hx(b);
      }
      function colorFor(person, idx) {
        if (person && typeof person.color === "string" && /^#[0-9a-fA-F]{6}$/.test(person.color)) {
          var solid = person.color.toLowerCase();
          return { solid: solid, soft: mixColor(solid, "#ffffff", 0.85), ink: mixColor(solid, "#000000", 0.45) };
        }
        return paletteFor(idx);
      }
      function monthLabel(key) {
        var parts = key.split("-");
        return Number(parts[1]) + "/" + parts[0];
      }
      var moneyFmt = new Intl.NumberFormat("vi-VN");
      function formatMoney(n) { return moneyFmt.format(n) + "đ"; }
      function parseDateKey(key) {
        var p = key.split("-").map(Number);
        if (!p[0] || !p[1] || !p[2]) return null;
        return new Date(p[0], p[1] - 1, p[2]);
      }
      function formatDateKey(key) {
        var d = parseDateKey(key);
        if (!d) return key;
        return WEEKDAYS_VI[d.getDay()] + ", " + d.getDate() + "/" + (d.getMonth() + 1) + "/" + d.getFullYear();
      }
      function tripDays(start, end) {
        var a = parseDateKey(start), b = parseDateKey(end);
        if (!a || !b) return null;
        var days = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
        return days > 0 ? days : null;
      }
      function personById(id) {
        for (var i = 0; i < state.people.length; i++) if (state.people[i].id === id) return state.people[i];
        return null;
      }

      /* Xoá một người cùng toàn bộ lịch rảnh, tiền và vote của người đó
         (dùng chung cho nút thùng rác cũ và nút "Xoá người" trong hộp thoại ảnh). */
      function removePersonById(id) {
        var dp = personById(id);
        if (!dp) return;
        openConfirm("Xoá " + dp.name + " khỏi bảng, cùng toàn bộ lịch rảnh và tiền của " + dp.name + "?", function () {
          state.people = state.people.filter(function (p) { return p.id !== id; });
          Object.keys(state.cells).forEach(function (mk) {
            Object.keys(state.cells[mk]).forEach(function (ck) {
              if (ck.split(":")[0] === String(id)) delete state.cells[mk][ck];
            });
          });
          Object.keys(state.budgets).forEach(function (mk) { delete state.budgets[mk][id]; });
          state.events.forEach(function (ev) {
            ev.places = ev.places.filter(function (p) { return p.personId !== id; });
            delete ev.votes[id];
          });
          scheduleSave(); renderAll();
        });
      }
      /* Khoá tuần của bảng đang xem: ngày thứ 2 của tuần chứa selectedDay.
         Tiền lưu theo khoá này nên mỗi tuần có một số tiền riêng, giống
         lịch rảnh đã lưu theo ngày thật. */
      function activeWeekKey() {
        if (!selectedDay) return null;
        var d = parseDateKey(selectedDay);
        return d ? dateKeyOf(mondayOf(d)) : null;
      }
      /* Dữ liệu cũ lưu tiền theo tháng ("YYYY-MM") nên mọi tuần trong
         tháng đều hiện cùng một số tiền — đó chính là lỗi tiền bị dính
         từ tuần này sang tuần khác. Chuyển mỗi khoản cũ vào tuần mặc
         định của tháng đó (tuần chứa hôm nay nếu là tháng hiện tại,
         không thì tuần chứa mùng 1), giống cách migrateCellsToDates
         đã làm với lịch rảnh. Chỉ đổi trong bộ nhớ; lần lưu chung tiếp
         theo của người dùng mới ghi dạng mới lên server. */
      function migrateBudgetsToWeeks() {
        Object.keys(state.budgets).forEach(function (mk) {
          if (!/^\d{4}-\d{2}$/.test(mk)) return;
          var bucket = state.budgets[mk];
          delete state.budgets[mk];
          var anchor = parseDateKey(defaultDayFor(mk));
          if (!anchor || !bucket) return;
          var wk = dateKeyOf(mondayOf(anchor));
          if (!state.budgets[wk]) state.budgets[wk] = {};
          Object.keys(bucket).forEach(function (pid) {
            if (!Object.prototype.hasOwnProperty.call(state.budgets[wk], pid)) state.budgets[wk][pid] = bucket[pid];
          });
        });
      }
      function budgetOf(personId, weekKeyOverride) {
        var wk = weekKeyOverride || activeWeekKey();
        var m = (wk && state.budgets[wk]) || {};
        return Object.prototype.hasOwnProperty.call(m, personId) ? m[personId] : null;
      }

      var ICON_PENCIL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
      var ICON_TRASH = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>';
      var ICON_X = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
      var ICON_CHEVRON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';

      function avatarHTML(person, idx, sizeClass) {
        var color = colorFor(person, idx);
        if (person.avatar) {
          return '<img class="avatar ' + sizeClass + '" src="' + esc(person.avatar) + '" alt="" />';
        }
        var initial = person.name.trim().charAt(0).toUpperCase() || "?";
        return '<span class="avatar ' + sizeClass + '" style="background-color:' + color.solid + '" aria-hidden="true">' + esc(initial) + "</span>";
      }
      function personNameHTML(person, idx) {
        return '<div class="person-row">' +
          '<button type="button" class="avatar-btn press" data-action="avatar" data-id="' + person.id + '" aria-label="Đổi ảnh của ' + esc(person.name) + '" title="Đổi ảnh">' + avatarHTML(person, idx, "avatar-44") + "</button>" +
          '<span class="person-name">' + esc(person.name) + "</span>" +
          "</div>";
      }
      function dayCellHTML(person, idx, dateKey, compact) {
        var note = cellNoteOn(person.id, dateKey);
        var color = colorFor(person, idx);
        var d = parseDateKey(dateKey);
        var wd = d ? (d.getDay() + 6) % 7 : 0;
        var label = esc(person.name) + ", " + DAYS[wd] + " " + (d ? d.getDate() + "/" + (d.getMonth() + 1) : "") + (note ? ": " + esc(note) : ": chưa điền");
        if (note) {
          return '<button type="button" class="day-cell press' + (compact ? " compact" : "") + '" style="background-color:' + color.soft + ";color:" + color.ink + '" data-action="cell" data-id="' + person.id + '" data-date="' + dateKey + '" aria-label="' + label + '"><span>' + esc(note) + "</span></button>";
        }
        return '<button type="button" class="day-cell empty press' + (compact ? " compact" : "") + '" data-action="cell" data-id="' + person.id + '" data-date="' + dateKey + '" aria-label="' + label + '"><span>+</span></button>';
      }

      /* ---------------- Board rendering ---------------- */
      function renderBoard() {
        var root = document.getElementById("app");
        var html = "";
        /* Ngày đã chọn luôn thuộc tháng đang xem; đổi tháng thì chọn lại
           (tháng hiện tại thì chọn hôm nay, tháng khác thì chọn mùng 1). */
        if (!selectedDay || !state.activeMonth || selectedDay.slice(0, 7) !== state.activeMonth) {
          selectedDay = state.activeMonth ? defaultDayFor(state.activeMonth) : null;
        }

        if (state.months.length === 0) {
          html += '<div class="card card-soft empty-box"><p class="big">Chưa có tháng nào</p><p>Thêm tháng đầu tiên để cả nhóm bắt đầu điền lịch rảnh.</p><p><button type="button" class="cta-btn press" data-action="add-month">+ Thêm tháng đầu tiên</button></p></div>';
          root.innerHTML = html;
          justTappedDay = null;
          lxLastMonth = state.activeMonth || null;
          return;
        }

        html += '<div class="' + (state.activeMonth !== lxLastMonth ? "anim-month" : "") + '" key="' + state.activeMonth + '">';
        html += '<div class="board-layout">';
        html += calendarHTML();

        /* Board card: bảng điền là của TUẦN đang chọn (selectedDay),
           mỗi tuần có lịch riêng. */
        var week = weekDatesOf(selectedDay);
        var weekMonday = mondayOf(parseDateKey(selectedDay));
        html += '<section class="card board' + (quickPaint.on ? " is-painting" : "") + '" aria-label="Bảng lịch rảnh tuần ' + weekLabel(weekMonday) + '">';
        html += '<div class="p2-week-head"><h2 class="board-week-title">Tuần ' + weekLabel(weekMonday) + '</h2>' +
          '<div class="p2-week-controls">' +
          '<div class="p2-quick-inline" role="toolbar" aria-label="Công cụ điền lịch nhanh">' +
          '<button type="button" class="p2-tool-btn' + (quickPaint.on ? " is-on" : "") + '" data-action="toggle-paint" aria-pressed="' + (quickPaint.on ? "true" : "false") + '">' +
          '<span class="p2-switch-dot" aria-hidden="true"></span>' +
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.6 3.6 5.8 5.8L8.2 21.6H2.4v-5.8L14.6 3.6Z"/><path d="M12 6.2 17.8 12"/></svg>' +
          'Tô nhanh' + (quickPaint.on ? ": Bật" : "") + '</button>' +
          '<button type="button" class="p2-tool-btn" data-action="copy-prev-week" title="Chép lịch rảnh tuần trước">' +
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="3"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
          'Chép tuần trước</button>' +
          '</div>' +
          '<div class="p2-week-nav">' +
          '<button type="button" class="p2-wk-btn" data-action="week-prev" aria-label="Tuần trước">‹ Tuần trước</button>' +
          '<button type="button" class="p2-wk-btn is-today" data-action="cal-today">Hôm nay</button>' +
          '<button type="button" class="p2-wk-btn" data-action="week-next" aria-label="Tuần sau">Tuần sau ›</button>' +
          '</div></div></div>';

        if (quickPaint.on) {
          html += '<div class="p2-brushes" role="radiogroup" aria-label="Chọn cọ tô">' +
            '<span class="p2-brushes-hint">Chọn cọ:</span>' +
            P2_BRUSHES.map(function (b) {
              var label = b || "Tẩy xoá";
              var sel = quickPaint.brush === b;
              return '<button type="button" class="p2-brush' + (sel ? " is-selected" : "") + '" data-action="pick-brush" data-brush="' + esc(b) + '" role="radio" aria-checked="' + (sel ? "true" : "false") + '">' + esc(label) + '</button>';
            }).join("") +
            '</div>';
        }
        if (state.people.length === 0) {
          html += '<div class="empty-box" style="margin-top:0"><p class="big">Chưa có ai trong bảng</p><p>Thêm người đầu tiên để bắt đầu điền lịch.</p></div>';
        } else {
          /* Desktop: 7 cột là 7 ngày thật của tuần đang chọn. */
          html += '<div class="board-desktop"><table class="grid"><thead><tr><th class="name-col">Tên</th>';
          week.forEach(function (dk) {
            var dd = parseDateKey(dk);
            html += "<th>" + DAYS[(dd.getDay() + 6) % 7] + '<span class="th-date">' + dd.getDate() + "/" + (dd.getMonth() + 1) + "</span></th>";
          });
          html += '<th class="budget-col">Tiền</th></tr></thead><tbody>';
          state.people.forEach(function (person, idx) {
            var budget = budgetOf(person.id);
            html += "<tr>";
            html += '<td><div class="person-cell">' + personNameHTML(person, idx) + "</div></td>";
            week.forEach(function (dk) { html += "<td>" + dayCellHTML(person, idx, dk, false) + "</td>"; });
            html += "<td>" + (budget != null
              ? '<button type="button" class="budget-btn filled press" data-action="budget" data-id="' + person.id + '" aria-label="Tiền của ' + esc(person.name) + '">' + formatMoney(budget) + "</button>"
              : '<button type="button" class="budget-btn unfilled press" data-action="budget" data-id="' + person.id + '" aria-label="Tiền của ' + esc(person.name) + '">+ Điền</button>') + "</td>";
            html += "</tr>";
          });
          html += "</tbody></table></div>";

          /* Mobile */
          html += '<div class="board-mobile">';
          state.people.forEach(function (person, idx) {
            var budget = budgetOf(person.id);
            html += '<div class="person-block">' + personNameHTML(person, idx);
            html += '<div class="week-grid">';
            week.forEach(function (dk) {
              var dd = parseDateKey(dk);
              html += '<span class="day-head">' + DAYS_SHORT[(dd.getDay() + 6) % 7] + "<br>" + dd.getDate() + "/" + (dd.getMonth() + 1) + "</span>";
            });
            week.forEach(function (dk) { html += dayCellHTML(person, idx, dk, true); });
            html += "</div>";
            html += '<button type="button" class="budget-btn-row press ' + (budget != null ? "filled" : "unfilled") + '" data-action="budget" data-id="' + person.id + '" aria-label="Tiền của ' + esc(person.name) + '"><span>Tiền</span><span>' + (budget != null ? formatMoney(budget) : "+ Điền") + "</span></button>";
            html += "</div>";
          });
          html += "</div>";
        }
        html += '<button type="button" class="add-person-btn press" data-action="add-person">+ Thêm người</button>';
        html += "</section>";
        html += "</div>";

        /* Summary cards */
        html += '<div class="summary-grid">';
        html += '<section class="card card-soft summary-card" aria-label="Ngày cả nhóm cùng rảnh"><h2>Ngày cả nhóm cùng rảnh</h2>';
        var matches = analyzeWeekMatches();
        var totalPeople = state.people.length;
        if (totalPeople < 2) {
          html += '<p class="dim-text">Cần ít nhất 2 người trong bảng để tìm ngày rảnh chung.</p>';
        } else if (!matches.full.length && !matches.mismatch.length && !matches.near.length) {
          html += '<p class="dim-text">Chưa có ngày nào trùng buổi trong tuần này. Mọi người tô thêm giờ rảnh là thấy ngay!</p>';
        } else {
          if (matches.full.length) {
            html += '<p class="p2-match-group-title">Cả nhóm trùng buổi (' + totalPeople + '/' + totalPeople + ')</p>';
            matches.full.forEach(function (item) {
              var slotText = item.overlap.length ? slotNamesLabel(item.overlap) : "Linh hoạt";
              html += '<div class="shared-day"><div class="p2-match-top">' +
                '<p class="day-name">' + esc(formatDateKey(item.dateKey)) + '</p>' +
                '<span class="p2-slot-badge">' + esc(slotText) + ' · ' + totalPeople + '/' + totalPeople + '</span></div>' +
                '<p class="notes">' + item.notes.map(function (n) { return esc(n.person.name) + ": " + esc(n.note); }).join(" · ") + '</p>' +
                '<button type="button" class="p2-make-event-btn" data-action="make-event" data-date="' + item.dateKey + '" data-slot="' + esc(slotText) + '">Tạo kèo ngay →</button>' +
                '</div>';
            });
          }
          if (matches.mismatch.length) {
            html += '<p class="p2-match-group-title">Đủ người nhưng lệch buổi</p>';
            matches.mismatch.forEach(function (item) {
              html += '<div class="shared-day is-mismatch"><div class="p2-match-top">' +
                '<p class="day-name">' + esc(formatDateKey(item.dateKey)) + '</p>' +
                '<span class="p2-slot-badge">Lệch buổi · ' + totalPeople + '/' + totalPeople + '</span></div>' +
                '<p class="notes">' + item.notes.map(function (n) { return esc(n.person.name) + ": " + esc(n.note); }).join(" · ") + '</p>' +
                '</div>';
            });
          }
          if (matches.near.length) {
            html += '<p class="p2-match-group-title">Gần đủ nhóm (' + (totalPeople - 1) + '/' + totalPeople + ')</p>';
            matches.near.forEach(function (item) {
              var slotText2 = item.overlap.length ? slotNamesLabel(item.overlap) : "Linh hoạt";
              var missNames = item.missing.map(function (p) { return esc(p.name); }).join(", ");
              html += '<div class="shared-day is-near"><div class="p2-match-top">' +
                '<p class="day-name">' + esc(formatDateKey(item.dateKey)) + '</p>' +
                '<span class="p2-slot-badge">' + esc(slotText2) + ' · ' + item.notes.length + '/' + totalPeople + '</span></div>' +
                '<p class="notes">' + item.notes.map(function (n) { return esc(n.person.name) + ": " + esc(n.note); }).join(" · ") + '</p>' +
                '<p class="p2-missing-line">Thiếu: ' + missNames + '</p>' +
                '<button type="button" class="p2-make-event-btn" data-action="make-event" data-date="' + item.dateKey + '" data-slot="' + esc(slotText2) + '">Tạo kèo ngay →</button>' +
                '</div>';
            });
          }
        }
        html += "</section>";

        html += '<section class="card card-soft summary-card" aria-label="Tổng tiền"><h2>Tiền tuần ' + weekLabel(weekMonday) + "</h2>";
        var entries = state.people.filter(function (p) { return budgetOf(p.id) != null; });
        if (entries.length === 0) {
          html += '<p class="dim-text">Chưa ai điền tiền. Bấm vào ô tiền ở hàng của mình để điền số tiền.</p>';
        } else {
          var total = entries.reduce(function (sum, p) { return sum + budgetOf(p.id); }, 0);
          html += '<p class="total-money">' + formatMoney(total) + '</p><p style="font-size:0.875rem;color:var(--dim);margin:0">Tổng của cả nhóm</p>';
          html += '<ul class="budget-lines">';
          entries.forEach(function (p) {
            html += '<li><span class="who">' + esc(p.name) + '</span><span class="amt">' + formatMoney(budgetOf(p.id)) + "</span></li>";
          });
          html += "</ul>";
        }
        html += "</section></div>";

        root.innerHTML = html + "</div>";
        justTappedDay = null;
        lxLastMonth = state.activeMonth;
        document.dispatchEvent(new CustomEvent("app:calendarbook"));
      }

      /* Phân tích trùng buổi thông minh trong tuần đang xem */
      function computeSlotOverlap(parsedList) {
        var constrained = parsedList.filter(function (p) { return !p.flex; });
        if (constrained.length === 0) return ["sang", "chieu", "toi"]; /* ai cũng linh hoạt */
        var overlap = [];
        ["sang", "chieu", "toi"].forEach(function (k) {
          if (constrained.every(function (p) { return !!p[k]; })) overlap.push(k);
        });
        return overlap;
      }

      function analyzeWeekMatches() {
        var out = { full: [], mismatch: [], near: [] };
        var total = state.people.length;
        if (total < 2 || !selectedDay) return out;
        weekDatesOf(selectedDay).forEach(function (dk) {
          var notes = [];
          var missing = [];
          state.people.forEach(function (person) {
            var note = cellNoteOn(person.id, dk);
            if (note) notes.push({ person: person, note: note, parsed: parseSlots(note) });
            else missing.push(person);
          });
          if (notes.length === total) {
            var ov = computeSlotOverlap(notes.map(function (n) { return n.parsed; }));
            if (ov.length > 0) out.full.push({ dateKey: dk, notes: notes, overlap: ov, missing: [] });
            else out.mismatch.push({ dateKey: dk, notes: notes, overlap: [], missing: [] });
          } else if (total >= 3 && notes.length === total - 1) {
            var ov2 = computeSlotOverlap(notes.map(function (n) { return n.parsed; }));
            if (ov2.length > 0) out.near.push({ dateKey: dk, notes: notes, overlap: ov2, missing: missing });
          }
        });
        return out;
      }

      /* Giữ hàm sharedDays() tương thích */
      function sharedDays() {
        return analyzeWeekMatches().full;
      }

      /* Widget Polaroid "Kỷ niệm ngẫu nhiên" (lấy từ Drive nhóm hoặc ảnh mẫu khi chưa nạp) */
      function memoryPool() {
        var real = typeof window.__getGalleryFiles === "function" ? (window.__getGalleryFiles() || []).filter(function (f) {
          return !(f.kind === "video" || (f.mimeType || "").indexOf("video/") === 0);
        }) : [];
        if (real.length) return { items: real, isSample: false };
        var samples = typeof window.__getGallerySamples === "function" ? (window.__getGallerySamples() || []) : [];
        return { items: samples, isSample: true };
      }

      function pickMemoryPhoto(forceShuffle) {
        var pool = memoryPool();
        if (!pool.items.length) return null;
        if (forceShuffle || memoryPhotoIndex < 0 || memoryPhotoIndex >= pool.items.length || (memoryPhotoKey && pool.items[memoryPhotoIndex].id !== memoryPhotoKey && !pool.isSample)) {
          if (pool.items.length === 1) {
            memoryPhotoIndex = 0;
          } else {
            var next = memoryPhotoIndex;
            for (var t = 0; t < 6 && next === memoryPhotoIndex; t++) {
              next = Math.floor(Math.random() * pool.items.length);
            }
            memoryPhotoIndex = next;
          }
          memoryPhotoKey = pool.items[memoryPhotoIndex].id || null;
        }
        return { file: pool.items[memoryPhotoIndex], isSample: pool.isSample, count: pool.items.length };
      }

      function memoryWidgetHTML() {
        var picked = pickMemoryPhoto(false);
        var html = '<section class="card card-soft p2-memory-card" aria-label="Kỷ niệm ngẫu nhiên">' +
          '<div class="p2-memory-head"><h3>Kỷ niệm ngẫu nhiên</h3>' +
          '<button type="button" class="p2-shuffle-btn" data-action="shuffle-memory" aria-label="Đổi ảnh ngẫu nhiên">↻ Đổi ảnh</button></div>';
        if (!picked) {
          html += '<button type="button" class="p2-polaroid" data-action="open-memory">' +
            '<div class="p2-polaroid-frame"><div class="p2-polaroid-empty">Mở Ảnh nhóm để lưu kỷ niệm của cả hội nhé!</div></div>' +
            '<div class="p2-polaroid-cap">Ảnh nhóm Lăng nhăng</div></button>';
        } else {
          var f = picked.file;
          var src = f.thumb || f.view || "";
          var title = f.name ? String(f.name).replace(/\.[^.]+$/, "") : "Ảnh kỷ niệm";
          var meta = picked.isSample ? "Ảnh xem trước · Bấm mở Ảnh nhóm" : (f.createdTime ? new Date(f.createdTime).toLocaleDateString("vi-VN") : "Ảnh trên Drive nhóm");
          html += '<button type="button" class="p2-polaroid" data-action="open-memory" data-photo-id="' + esc(f.id || "") + '" data-sample="' + (picked.isSample ? "1" : "0") + '">' +
            '<div class="p2-polaroid-frame"><img src="' + esc(src) + '" alt="' + esc(title) + '" loading="lazy" /></div>' +
            '<div class="p2-polaroid-cap">' + esc(title) + '</div>' +
            '<div class="p2-polaroid-meta">' + esc(meta) + '</div>' +
            '</button>';
        }
        html += '</section>';
        return html;
      }

      /* ---------------- Phase 3: Countdown + Crown/Check SVGs ---------------- */
      var ICON_CLOCK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
      var ICON_CROWN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 7l4.5 4L12 5l4.5 6L21 7l-2 11H5L3 7z"/></svg>';
      var ICON_THUMB = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>';
      var ICON_CHECK_SM = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

      function countdownInfo(startDate, endDate) {
        var now = new Date();
        var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        var s = parseDateKey(startDate);
        var e = parseDateKey(endDate || startDate);
        if (!s || !e) return null;
        var diffStart = Math.round((s.getTime() - today.getTime()) / 86400000);
        var diffEnd = Math.round((e.getTime() - today.getTime()) / 86400000);
        if (diffEnd < 0) return { label: "Đã hoàn thành", cls: "is-done" };
        if (diffStart <= 0 && diffEnd >= 0) return { label: diffStart === 0 ? "Hôm nay đi!" : "Đang đi chơi!", cls: "is-live" };
        if (diffStart <= 3) return { label: "Còn " + diffStart + " ngày nữa!", cls: "is-soon" };
        return { label: "Còn " + diffStart + " ngày nữa", cls: "is-upcoming" };
      }

      /* ---------------- Events rendering ---------------- */
      function renderEvents() {
        var root = document.getElementById("events-root");
        var eventsKey = state.events.map(function (e) { return e.id; }).join(",");
        var eventsChanged = eventsKey !== lxLastEventsKey;
        if (state.events.length === 0) {
          root.innerHTML = '<div class="card card-soft empty-box"><p class="big">Chưa có chuyến đi nào</p><p>Bấm “+ Thêm sự kiện” để lên kế hoạch chuyến đi đầu tiên cho cả nhóm.</p></div>';
          lxLastEventsKey = "";
          return;
        }
        var me = currentUserPerson();
        var myVoteId = me ? me.id : (state.people.length ? state.people[0].id : 0);
        var html = '<div class="events-grid">';
        state.events.forEach(function (event, i) {
          var days = tripDays(event.startDate, event.endDate);
          var cd = countdownInfo(event.startDate, event.endDate);
          var goCount = 0, noCount = 0;
          Object.keys(event.votes).forEach(function (pid) {
            if (event.votes[pid] === "go") goCount++;
            if (event.votes[pid] === "no") noCount++;
          });
          html += '<article class="card card-soft event-card' + (eventsChanged ? " anim-card" : "") + '" style="--i:' + i + '">';
          html += '<div class="event-top"><div class="grow">';
          if (cd) html += '<span class="p3-countdown ' + cd.cls + '">' + ICON_CLOCK + esc(cd.label) + '</span>';
          html += "<h3>" + esc(event.title) + "</h3>";
          html += '<p class="event-dates"><span>' + esc(formatDateKey(event.startDate)) + " → " + esc(formatDateKey(event.endDate)) + "</span>";
          if (days != null) html += '<span class="days-pill' + (eventsChanged ? " anim-iconpop" : "") + '">' + days + " ngày</span>";
          html += "</p>";
          if (event.note) html += '<p class="event-note">' + esc(event.note) + "</p>";
          html += "</div>";
          html += '<button type="button" class="icon-btn press" data-action="remove-event" data-id="' + event.id + '" aria-label="Xoá sự kiện ' + esc(event.title) + '">' + ICON_TRASH + "</button>";
          html += "</div>";

          /* Places + Vote địa điểm (đã bỏ dòng chữ trống theo yêu cầu) */
          var places = Array.isArray(event.places) ? event.places : [];
          var maxVotes = 0;
          places.forEach(function (p) {
            var vLen = Array.isArray(p.votes) ? p.votes.length : 0;
            if (vLen > maxVotes) maxVotes = vLen;
          });
          html += '<div class="places-wrap"><p class="event-block-title">Mọi người muốn đi đâu</p>';
          if (places.length > 0) {
            html += '<ul class="places-list">';
            places.forEach(function (p) {
              var suggester = personById(p.personId);
              var pVotes = Array.isArray(p.votes) ? p.votes : [];
              var isTop = maxVotes > 0 && pVotes.length === maxVotes;
              var iVoted = myVoteId && pVotes.indexOf(myVoteId) !== -1;
              html += '<li class="place-chip' + (isTop ? " is-top" : "") + '">' +
                (isTop ? '<span class="p3-crown" title="Nhiều phiếu nhất">' + ICON_CROWN + '</span>' : '') +
                '<span>' + esc(p.place) + '<span class="by">· ' + esc(suggester ? suggester.name : "Người đã xoá") + "</span></span>" +
                '<button type="button" class="p3-place-vote' + (iVoted ? " is-voted" : "") + '" data-action="vote-place" data-event="' + event.id + '" data-id="' + p.id + '" aria-pressed="' + iVoted + '" aria-label="Vote cho ' + esc(p.place) + '">' + ICON_THUMB + '<span>' + pVotes.length + '</span></button>' +
                '<button type="button" data-action="remove-place" data-event="' + event.id + '" data-id="' + p.id + '" aria-label="Xoá gợi ý ' + esc(p.place) + '">' + ICON_X + "</button></li>";
            });
            html += "</ul>";
          }
          html += '<button type="button" class="add-place-btn press" data-action="add-place" data-id="' + event.id + '">+ Gợi ý địa điểm</button></div>';

          /* Votes (Đi / Không đi) */
          html += '<div class="votes-wrap"><div class="votes-head"><p class="event-block-title">Ai đi chuyến này?</p><span class="spacer"></span>' +
            '<span class="count-pill count-go">Đi: ' + goCount + '</span><span class="count-pill count-no">Không đi: ' + noCount + "</span></div>";
          if (state.people.length === 0) {
            html += '<p class="places-empty">Chưa có ai trong bảng để vote.</p>';
          } else {
            html += '<ul class="vote-list">';
            state.people.forEach(function (person, idx) {
              var choice = event.votes[person.id] || null;
              html += "<li>" + avatarHTML(person, idx, "avatar-32") +
                '<span class="who">' + esc(person.name) + "</span>" +
                '<button type="button" class="vote-btn press' + (choice === "go" ? " go-on" + (justVotedKey === event.id + ":" + person.id + ":go" ? " anim-pop" : "") : "") + '" data-action="vote" data-event="' + event.id + '" data-id="' + person.id + '" data-choice="go" aria-pressed="' + (choice === "go") + '" aria-label="' + esc(person.name) + ' đồng ý đi">✓ Đi</button>' +
                '<button type="button" class="vote-btn press' + (choice === "no" ? " no-on" + (justVotedKey === event.id + ":" + person.id + ":no" ? " anim-pop" : "") : "") + '" data-action="vote" data-event="' + event.id + '" data-id="' + person.id + '" data-choice="no" aria-pressed="' + (choice === "no") + '" aria-label="' + esc(person.name) + ' không đi">✕ Không đi</button></li>';
            });
            html += "</ul>";
          }
          html += "</div>";

          /* Checklist đồ cần mang */
          var checklist = Array.isArray(event.checklist) ? event.checklist : [];
          var doneCount = checklist.filter(function (c) { return !!c.done; }).length;
          var pct = checklist.length ? (doneCount / checklist.length) : 0;
          html += '<div class="p3-checklist-wrap"><div class="p3-cl-head"><p class="event-block-title">Checklist đồ cần mang</p>' +
            (checklist.length ? '<span class="p3-cl-progress-label">' + doneCount + '/' + checklist.length + ' món đã xong</span>' : '') + '</div>';
          if (checklist.length) {
            html += '<div class="p3-cl-bar" aria-hidden="true"><span style="transform:scaleX(' + pct.toFixed(3) + ')"></span></div>';
            html += '<ul class="p3-cl-list">';
            checklist.forEach(function (item) {
              var assignee = item.assigneeId ? personById(item.assigneeId) : null;
              html += '<li class="p3-cl-item' + (item.done ? " is-done" : "") + '">' +
                '<button type="button" class="p3-cl-check" data-action="toggle-cl" data-event="' + event.id + '" data-id="' + item.id + '" aria-pressed="' + (!!item.done) + '" aria-label="Đánh dấu ' + esc(item.text) + '">' + (item.done ? ICON_CHECK_SM : '') + '</button>' +
                '<span class="p3-cl-text">' + esc(item.text) + '</span>' +
                (assignee ? '<span class="p3-cl-assignee">' + esc(assignee.name) + '</span>' : '') +
                '<button type="button" class="p3-cl-del" data-action="del-cl" data-event="' + event.id + '" data-id="' + item.id + '" aria-label="Xoá ' + esc(item.text) + '">' + ICON_X + '</button>' +
                '</li>';
            });
            html += '</ul>';
          }
          var assigneeOpts = '<option value="">Ai mang?</option>' + state.people.map(function (p) {
            return '<option value="' + p.id + '">' + esc(p.name) + '</option>';
          }).join("");
          html += '<form class="p3-cl-add-row" data-cl-form="' + event.id + '">' +
            '<input type="text" class="p3-cl-input" name="text" enterkeyhint="done" placeholder="VD: Loa, bài Uno, máy ảnh…" maxlength="80" />' +
            '<select class="p3-cl-sel" name="assignee" aria-label="Người phụ trách">' + assigneeOpts + '</select>' +
            '<button type="submit" class="p3-cl-add-btn">+ Thêm</button>' +
            '</form></div>';

          html += "</article>";
        });
        html += "</div>";
        root.innerHTML = html;
        lxLastEventsKey = eventsKey;
        justVotedKey = null;
        document.dispatchEvent(new CustomEvent("app:calendarbook"));
      }

      function syncIdentityToGlobals(forcedPerson) {
        var me = forcedPerson || currentUserPerson();
        if (!me) return null;
        window.calendarUserId = me.id;
        window.calendarUser = me.name;
        try {
          if (window.localStorage.getItem("lr-gate-uid") !== String(me.id)) {
            window.localStorage.setItem("lr-gate-uid", String(me.id));
          }
          if (window.localStorage.getItem("lr-gate-name") !== me.name) {
            window.localStorage.setItem("lr-gate-name", me.name);
          }
          if (forcedPerson && me.dob && /^\d{8}$/.test(String(me.dob).replace(/\D/g, ""))) {
            var dobStr = String(me.dob).replace(/\D/g, "");
            if (window.localStorage.getItem("lr-gate-dob") !== dobStr) {
              window.localStorage.setItem("lr-gate-dob", dobStr);
            }
          }
        } catch (e) {}
        return me;
      }

      function renderAll() {
        syncIdentityToGlobals();
        renderBoard();
        renderEvents();
        if (typeof window.renderGacha === "function") window.renderGacha();
        if (typeof window.renderMembers === "function") window.renderMembers();
        if (typeof window.refreshGalleryMetaUI === "function") window.refreshGalleryMetaUI();
        if (typeof window.__syncAccountUI === "function") window.__syncAccountUI();
        if (typeof window.__refreshMascotGreeting === "function") window.__refreshMascotGreeting("sync");
      }

      /* ---------------- Shared background (nền chung của cả nhóm) ----------------
         state.background = { mode: "default" | "photo" | "color", value }.
         - default: ảnh nhóm nhúng sẵn trong file (img gốc của .bg-wrap).
         - photo: ảnh do cả nhóm tải lên, lưu dạng data URL JPEG trong state.
         - color: màu trơn hoặc gradient pastel (chuỗi CSS background).
         Lớp phủ pastel .bg-wash luôn nằm trên mọi nền nên chữ vẫn đọc rõ. */
      function validBackground(bg) {
        if (!bg || typeof bg !== "object") return null;
        if (bg.mode === "default") return { mode: "default", value: null };
        if (bg.mode === "photo" && typeof bg.value === "string" && bg.value.indexOf("data:image/") === 0) {
          return { mode: "photo", value: bg.value };
        }
        if (bg.mode === "color" && typeof bg.value === "string" &&
            /^(#[0-9a-fA-F]{3,8}|(linear|radial)-gradient\(|rgba?\(|hsla?\()/.test(bg.value)) {
          return { mode: "color", value: bg.value };
        }
        return null;
      }
      function applyBackground() {
        var wrap = document.querySelector(".bg-wrap");
        if (!wrap) return;
        var img = wrap.querySelector("img");
        var bg = validBackground(state.background) || { mode: "default", value: null };
        if (bg.mode === "photo") {
          if (img) { img.src = bg.value; img.style.display = ""; }
          wrap.style.background = "";
        } else if (bg.mode === "color") {
          if (img) img.style.display = "none";
          wrap.style.background = bg.value;
        } else {
          if (img) { img.removeAttribute('src'); img.style.display = 'none'; }
          wrap.style.background = "";
        }
      }

      /* ---------------- Shared sync (Cloudflare Worker + KV) ----------------
         API_BASE là URL thật của Worker (dạng https://...workers.dev).
         Lúc chưa thay placeholder thì SYNC_ENABLED = false và trang chạy
         hoàn toàn offline như bản tĩnh cũ. */
      var API_BASE = "https://lich-ranh-sync.launemten.workers.dev";
      var SYNC_ENABLED = typeof API_BASE === "string" && API_BASE.indexOf("https://") === 0;

      function applyRemoteState(remote) {
        if (!validCalendar(remote)) return false;
        state.people = remote.people;
        /* Gắn tự động ngày sinh gốc vào 5 thành viên cũ nếu KV chưa lưu trường dob */
        if (window.__LEGACY_DOBS) {
          var dobByNorm = {};
          Object.keys(window.__LEGACY_DOBS).forEach(function (dk) { dobByNorm[normNameKey(window.__LEGACY_DOBS[dk])] = dk; });
          state.people.forEach(function (p) {
            if (!p.dob && dobByNorm[normNameKey(p.name)]) p.dob = dobByNorm[normNameKey(p.name)];
          });
        }
        state.months = remote.months;
        state.activeMonth = remote.activeMonth && remote.months.indexOf(remote.activeMonth) !== -1
          ? remote.activeMonth : (remote.months[0] || null);
        state.monthsCollapsed = !!remote.monthsCollapsed;
        state.cells = remote.cells || {};
        migrateCellsToDates(); /* dữ liệu cũ (theo thứ) -> theo ngày thật */
        state.budgets = remote.budgets || {};
        migrateBudgetsToWeeks(); /* dữ liệu cũ (theo tháng) -> theo tuần */
        state.events = remote.events || [];
        state.gacha = remote.gacha && Array.isArray(remote.gacha.lists) && remote.gacha.lists.length ? remote.gacha : null;
        state.photoMeta = remote.photoMeta && typeof remote.photoMeta === "object" && !Array.isArray(remote.photoMeta) ? remote.photoMeta : {};
        state.background = validBackground(remote.background) || { mode: "default", value: null };
        /* Tránh trùng id khi thêm người/sự kiện/địa điểm/checklist mới. */
        var maxId = 0;
        state.people.forEach(function (p) { if (p.id > maxId) maxId = p.id; });
        state.events.forEach(function (ev) {
          if (ev.id > maxId) maxId = ev.id;
          (ev.places || []).forEach(function (pl) { if (pl.id > maxId) maxId = pl.id; });
          (ev.checklist || []).forEach(function (cl) { if (cl && cl.id > maxId) maxId = cl.id; });
        });
        nextId = Math.max(nextId, maxId + 1);
        syncIdentityToGlobals();
        applyBackground();
        return true;
      }

      let version = 0, revision = 0, pending = false, editable = false;
      let writing = false, reading = false, conflict = false, saveTimer;
      const retry = document.getElementById('sync-retry');
      const download = document.getElementById('draft-export');
      const discard = document.getElementById('draft-discard');

      function validCalendar(data) {
        const record = x => x && typeof x === 'object' && !Array.isArray(x);
        const buckets = x => x == null || (record(x) && Object.values(x).every(record));
        return record(data) && Array.isArray(data.people) && Array.isArray(data.months)
          && data.people.every(p => p && Number.isSafeInteger(p.id) && typeof p.name === 'string')
          && data.months.every(m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m))
          && buckets(data.cells) && buckets(data.budgets)
          && (data.events == null || (Array.isArray(data.events) && data.events.every(e =>
            e && typeof e.title === 'string' && typeof e.startDate === 'string' && typeof e.endDate === 'string'
            && Array.isArray(e.places) && e.places.every(record) && record(e.votes))));
      }

      function setEditable(value) {
        editable = value;
        document.querySelectorAll('#app,#events-root,#gacha-root,#members-root,#add-event-btn,[data-dock-action="bg"],#change-bg-btn,#monthsMenu,#calPickPanel')
          .forEach(el => { el.inert = !value; });
        document.dispatchEvent(new CustomEvent("app:calendarbook"));
      }

      function statusMessage(kind, text) {
        const el = document.getElementById('sync-status');
        el.className = 'sync-status is-' + kind;
        el.textContent = text;
        document.getElementById('sync-actions').hidden = kind !== 'error';
        download.hidden = discard.hidden = !pending;
        retry.hidden = conflict;
        document.dispatchEvent(new CustomEvent("app:calendarbook"));
      }

      function draftKey() {
        var uidKey = window.calendarUserId != null ? ("id:" + window.calendarUserId) : null;
        var dobKey = null;
        try { dobKey = window.localStorage.getItem("lr-gate-dob"); } catch (_) {}
        return 'lr-draft:' + API_BASE + ':' + (dobKey ? ("dob:" + dobKey) : (uidKey || window.calendarUser));
      }
      function storeDraft() {
        try {
          if (pending) sessionStorage.setItem(draftKey(), JSON.stringify({ version, state }));
          else sessionStorage.removeItem(draftKey());
          return true;
        } catch (_) {
          try { sessionStorage.removeItem(draftKey()); } catch (_) {}
          return false;
        }
      }
      function draftStatus() {
        const saved = storeDraft();
        statusMessage('error', (conflict ? 'Lịch chung đã thay đổi. ' : 'Chưa đồng bộ. ') +
          (saved ? 'Bản nháp chỉ lưu trong tab này.' : 'Hãy tải bản nháp trước khi rời trang.'));
      }

      async function requestCalendar(body) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), body ? 20000 : 8000);
        try {
          const response = await fetch(API_BASE + '/api/state', {
            signal: controller.signal, cache: 'no-store',
            ...(body ? { method: 'PUT', headers: {'Content-Type':'application/json'}, body } : {})
          });
          if (!response.ok) throw new Error('HTTP ' + response.status);
          const data = await response.json();
          if (!data || !Number.isFinite(Number(data.updatedAt ?? 0))) throw new Error('Invalid version');
          if (!body && !validCalendar(data.state)) throw new Error('Invalid calendar');
          return data;
        } finally { clearTimeout(timeout); }
      }

      async function loadFromServer() {
        if (!window.calendarUser) return false;
        try {
          const draft = JSON.parse(sessionStorage.getItem(draftKey()));
          if (draft && Number.isFinite(draft.version) && applyRemoteState(draft.state)) {
            version = draft.version;
            pending = true;
            renderAll();
            setEditable(true);
            draftStatus();
            saveTimer = setTimeout(saveToServer, 800);
            return true;
          }
        } catch (_) {}
        if (!SYNC_ENABLED) {
          renderAll();
          setEditable(true);
          statusMessage('off', 'Chỉ lưu trong tab này');
          return true;
        }
        return pollServer();
      }

      function scheduleSave() {
        if (!editable) return;
        revision++;
        pending = true;
        clearTimeout(saveTimer);
        if (conflict || !SYNC_ENABLED || !navigator.onLine) return draftStatus();
        if (storeDraft()) statusMessage('syncing', 'Đang lưu…');
        else statusMessage('error', 'Không lưu được nháp trong tab. Đang gửi lên máy chủ…');
        saveTimer = setTimeout(saveToServer, 800);
      }

      async function saveToServer() {
        if (writing || !pending || conflict || !SYNC_ENABLED || !navigator.onLine) return;
        clearTimeout(saveTimer);
        writing = true;
        const sent = revision;
        try {
          const remote = await requestCalendar();
          if (sent !== revision) return;
          if (Number(remote.updatedAt || 0) < version) throw new Error('Stale replica');
          // Worker nhận cả bảng. Không tự ghi đè một phiên bản mới hơn.
          if (Number(remote.updatedAt || 0) !== version) {
            if (JSON.stringify(remote.state) !== JSON.stringify(state)) {
              conflict = true;
              draftStatus();
              return;
            }
            version = Number(remote.updatedAt || 0);
          } else {
            const result = await requestCalendar(JSON.stringify({ state }));
            if (result.updatedAt == null) throw new Error('Missing version');
            version = Number(result.updatedAt);
          }
          pending = sent !== revision;
          storeDraft();
          if (!pending) statusMessage('saved', 'Đã lưu chung');
        } catch (_) { draftStatus(); }
        finally {
          writing = false;
          if (sent !== revision) {
            clearTimeout(saveTimer);
            saveTimer = setTimeout(saveToServer, 400);
          }
        }
      }

      async function pollServer() {
        if (!window.calendarUser || !SYNC_ENABLED || reading || writing || dialogRoot.firstChild) return;
        if (pending) return saveToServer();
        const before = revision;
        reading = true;
        try {
          const data = await requestCalendar();
          if (revision !== before || pending || dialogRoot.firstChild) return;
          const updated = Number(data.updatedAt || 0);
          if (!editable || updated > version) {
            if (!applyRemoteState(data.state)) throw new Error('Invalid calendar');
            version = updated;
            renderAll();
            setEditable(true);
          }
          statusMessage('saved', 'Đã đồng bộ');
          return true;
        } catch (_) {
          if (revision === before) statusMessage('error', editable ? 'Chưa cập nhật được lịch chung.' : 'Chưa tải được lịch chung. Kiểm tra mạng rồi thử lại.');
          return false;
        } finally { reading = false; }
      }

      retry.onclick = pollServer;
      download.onclick = () => {
        const link = document.createElement('a');
        link.download = 'lich-ranh-' + todayKey() + '.json';
        link.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type:'application/json'}));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      };
      discard.onclick = async () => {
        if (writing || !confirm('Bỏ các thay đổi chưa đồng bộ và dùng lịch chung?')) return;
        writing = true;
        setEditable(false);
        try {
          const data = await requestCalendar();
          if (!applyRemoteState(data.state)) throw new Error('Invalid calendar');
          version = Number(data.updatedAt || 0);
          renderAll();
          pending = conflict = false;
          storeDraft();
          statusMessage('saved', 'Đã tải lịch chung');
        } catch (_) { draftStatus(); }
        finally { writing = false; setEditable(true); }
      };
      function refreshCalendar() {
        if (!document.hidden && (pending || !document.body.classList.contains('ph-view'))) pollServer();
      }
      setInterval(refreshCalendar, 30000);
      window.addEventListener('online', refreshCalendar);
      document.addEventListener('visibilitychange', refreshCalendar);


      /* ---------------- Dialogs ---------------- */
      var dialogRoot = document.getElementById("dialog-root");
      var formError = null;

      function openDialog(title, bodyHTML) {
        /* Nếu hộp thoại cũ vừa bấm đóng (hiệu ứng đóng 320ms còn chạy) mà
           mở ngay hộp thoại mới thì phải huỷ hẹn giờ xoá của nó, không thì
           320ms sau nó xoá mất hộp thoại mới vừa mở. */
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        dialogClosing = false;
        dialogRoot.innerHTML =
          '<div class="backdrop anim-backdrop" id="backdrop">' +
          '<div class="dialog anim-dialog" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
          "<h2>" + esc(title) + "</h2>" + bodyHTML + "</div></div>";
        var backdrop = document.getElementById("backdrop");
        backdrop.addEventListener("click", function (e) { if (e.target === backdrop) closeDialog(); });
        var first = dialogRoot.querySelector("input, select");
        if (first) { try { first.focus(); } catch (e) {} }
      }
      var dialogClosing = false;
      var closeTimer = null;
      function closeDialog() {
        if (dialogClosing) return;
        var backdrop = document.getElementById("backdrop");
        if (backdrop) {
          dialogClosing = true;
          backdrop.classList.add("lx-dialog-closing");
          closeTimer = setTimeout(function () { dialogClosing = false; closeTimer = null; dialogRoot.innerHTML = ""; }, 320);
        } else { dialogRoot.innerHTML = ""; }
        formError = null; avatarDraft = null; bgDraft = null;
      }
      function errorHTML() {
        return formError ? '<p class="form-error">' + esc(formError) + "</p>" : "";
      }
      function setError(msg) {
        formError = msg;
        var el = dialogRoot.querySelector(".form-error-slot");
        if (el) el.innerHTML = errorHTML();
      }

      /* Origin-aware Multi-Slot Popover (Desktop bám sát ô ngày, Mobile dạng bottom sheet) */
      var p2PopRoot = document.getElementById("p2-popover-root");
      var p2PopOpen = false;
      function closeCellPopover() {
        if (!p2PopRoot || !p2PopOpen) return;
        p2PopOpen = false;
        var bd = p2PopRoot.querySelector(".p2-pop-backdrop");
        var pop = p2PopRoot.querySelector(".p2-popover");
        if (bd) bd.classList.remove("is-open");
        if (pop) {
          pop.classList.remove("is-open");
          pop.classList.add("is-closing");
        }
        setTimeout(function () {
          if (!p2PopOpen && p2PopRoot) p2PopRoot.innerHTML = "";
        }, 160);
      }

      function openCellPopover(person, dateKey, anchorEl) {
        if (!p2PopRoot) { openCellDialog(person, dateKey); return; }
        var note = cellNoteOn(person.id, dateKey);
        var parsed = parseSlots(note);
        var sel = {
          sang: parsed.sang,
          chieu: parsed.chieu,
          toi: parsed.toi
        };
        var extraVal = parsed.extra || "";
        var allOn = sel.sang && sel.chieu && sel.toi;

        function chipsHTML() {
          return (
            '<button type="button" class="p2-slot-chip' + (sel.sang && !allOn ? " is-on" : "") + '" data-slot-key="sang" aria-pressed="' + (sel.sang && !allOn) + '">Sáng</button>' +
            '<button type="button" class="p2-slot-chip' + (sel.chieu && !allOn ? " is-on" : "") + '" data-slot-key="chieu" aria-pressed="' + (sel.chieu && !allOn) + '">Chiều</button>' +
            '<button type="button" class="p2-slot-chip' + (sel.toi && !allOn ? " is-on" : "") + '" data-slot-key="toi" aria-pressed="' + (sel.toi && !allOn) + '">Tối</button>' +
            '<button type="button" class="p2-slot-chip' + (allOn ? " is-on" : "") + '" data-slot-key="all" aria-pressed="' + allOn + '">Cả ngày</button>'
          );
        }

        p2PopOpen = true;
        p2PopRoot.innerHTML =
          '<div class="p2-pop-backdrop" id="p2PopBd"></div>' +
          '<div class="p2-popover" id="p2Pop" role="dialog" aria-modal="true" aria-label="Chọn giờ rảnh">' +
          '<h3 class="p2-pop-title">' + esc(person.name) + " · " + esc(formatDateKey(dateKey)) + '</h3>' +
          '<span class="p2-pop-sub">Chọn nhanh 1 hoặc nhiều buổi</span>' +
          '<div class="p2-slot-grid" id="p2SlotGrid">' + chipsHTML() + '</div>' +
          '<label class="p2-pop-sub" for="p2-cell-extra" style="margin-bottom:0">Ghi chú giờ chi tiết (không bắt buộc)</label>' +
          '<input id="p2-cell-extra" class="field" type="text" enterkeyhint="done" value="' + esc(extraVal) + '" placeholder="Ví dụ: 19h–22h, sau 17h" />' +
          '<div class="p2-pop-actions">' +
          (note ? '<button type="button" class="btn-delete-text" id="p2-pop-clear">Xoá giờ</button>' : '') +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn-cancel" id="p2-pop-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save" id="p2-pop-save">Lưu</button>' +
          '</div></div>';

        var pop = document.getElementById("p2Pop");
        var bd = document.getElementById("p2PopBd");
        if (pop && anchorEl && window.matchMedia("(min-width: 640px)").matches) {
          var r = anchorEl.getBoundingClientRect();
          var pw = Math.min(332, window.innerWidth - 24);
          var ph = pop.offsetHeight || 280;
          var left = Math.max(12, Math.min(r.left + r.width / 2 - pw / 2, window.innerWidth - pw - 12));
          var placeBelow = r.bottom + ph + 16 <= window.innerHeight;
          var top = placeBelow ? (r.bottom + 8) : Math.max(12, r.top - ph - 8);
          pop.style.left = Math.round(left) + "px";
          pop.style.top = Math.round(top) + "px";
          var ox = Math.max(0, Math.min(pw, r.left + r.width / 2 - left));
          var oy = placeBelow ? 0 : ph;
          pop.style.setProperty("--pop-ox", Math.round(ox) + "px");
          pop.style.setProperty("--pop-oy", Math.round(oy) + "px");
        }

        requestAnimationFrame(function () {
          if (bd) bd.classList.add("is-open");
          if (pop) pop.classList.add("is-open");
        });

        function refreshChips() {
          allOn = sel.sang && sel.chieu && sel.toi;
          var grid = document.getElementById("p2SlotGrid");
          if (!grid) return;
          grid.querySelectorAll("[data-slot-key]").forEach(function (btn) {
            var k = btn.getAttribute("data-slot-key");
            var on = k === "all" ? allOn : (!!sel[k] && !allOn);
            btn.classList.toggle("is-on", on);
            btn.setAttribute("aria-pressed", String(on));
          });
        }

        p2PopRoot.querySelector("#p2SlotGrid").addEventListener("click", function (e) {
          var btn = e.target.closest("[data-slot-key]");
          if (!btn) return;
          var k = btn.getAttribute("data-slot-key");
          if (k === "all") {
            if (allOn) { sel.sang = sel.chieu = sel.toi = false; }
            else { sel.sang = sel.chieu = sel.toi = true; }
          } else {
            if (allOn) {
              sel.sang = sel.chieu = sel.toi = false;
              sel[k] = true;
            } else {
              sel[k] = !sel[k];
            }
          }
          refreshChips();
        });

        function savePop() {
          var extra = (document.getElementById("p2-cell-extra").value || "").trim();
          var val = formatSlotsNote(sel, extra);
          setCellNoteOn(person.id, dateKey, val);
          closeCellPopover();
          scheduleSave();
          renderBoard();
        }
        bd.addEventListener("click", closeCellPopover);
        document.getElementById("p2-pop-cancel").addEventListener("click", closeCellPopover);
        document.getElementById("p2-pop-save").addEventListener("click", savePop);
        document.getElementById("p2-cell-extra").addEventListener("keydown", function (e) {
          if (e.key === "Enter") { e.preventDefault(); savePop(); }
        });
        var clearBtn = document.getElementById("p2-pop-clear");
        if (clearBtn) clearBtn.addEventListener("click", function () {
          setCellNoteOn(person.id, dateKey, "");
          closeCellPopover();
          scheduleSave();
          renderBoard();
        });
      }

      function copyLastWeekForMe(weekKeyOverride) {
        var me = currentUserPerson();
        if (!me) {
          if (!state.people.length) { p2Toast("Chưa có thành viên nào trong bảng."); return; }
          /* Nếu chưa khớp tên tự động thì mở hộp chọn người */
          var picks = state.people.map(function (p, idx) {
            return '<button type="button" class="person-pick press" data-cp-id="' + p.id + '" style="background:' + colorFor(p, idx).soft + ';color:' + colorFor(p, idx).ink + '">' + esc(p.name) + '</button>';
          }).join("");
          openDialog("Chép lịch tuần trước cho ai?",
            '<p style="margin:0 0 0.75rem;color:var(--dim);font-size:0.9rem">Chọn tên của bạn để chép lịch từ tuần trước sang tuần đang xem.</p>' +
            '<div class="person-pick-row">' + picks + '</div>' +
            '<div class="dialog-actions end"><button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button></div>');
          document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
          dialogRoot.querySelectorAll("[data-cp-id]").forEach(function (b) {
            b.addEventListener("click", function () {
              var p = personById(Number(b.getAttribute("data-cp-id")));
              closeDialog();
              if (p) runCopyLastWeek(p, weekKeyOverride);
            });
          });
          return;
        }
        runCopyLastWeek(me, weekKeyOverride);
      }

      function runCopyLastWeek(person, weekKeyOverride) {
        var baseDay = weekKeyOverride || selectedDay;
        if (!baseDay) return;
        var curDates = weekDatesOf(baseDay);
        var curMon = parseDateKey(curDates[0]);
        var prevDates = [];
        for (var i = 0; i < 7; i++) {
          prevDates.push(dateKeyOf(new Date(curMon.getFullYear(), curMon.getMonth(), curMon.getDate() - 7 + i)));
        }
        var hasPrev = prevDates.some(function (dk) { return cellNoteOn(person.id, dk) !== ""; });
        if (!hasPrev) {
          p2Toast("Tuần trước " + person.name + " chưa điền lịch nào để chép.");
          return;
        }
        var hasCur = curDates.some(function (dk) { return cellNoteOn(person.id, dk) !== ""; });
        var doCopy = function () {
          var copied = 0;
          for (var j = 0; j < 7; j++) {
            var prevNote = cellNoteOn(person.id, prevDates[j]);
            setCellNoteOn(person.id, curDates[j], prevNote);
            if (prevNote) copied++;
          }
          scheduleSave();
          renderBoard();
          p2Toast("Đã chép " + copied + " ngày rảnh từ tuần trước cho " + person.name + "!");
        };
        if (hasCur) {
          openDialog("Ghi đè lịch tuần này?",
            '<p style="line-height:1.6;margin:0">Tuần này <strong>' + esc(person.name) + '</strong> đã có sẵn dữ liệu. Bạn muốn thay bằng lịch tuần trước không?</p>' +
            '<div class="dialog-actions end">' +
            '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
            '<button type="button" class="btn-save press" id="dlg-ok">Chép đè</button></div>');
          document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
          document.getElementById("dlg-ok").addEventListener("click", function () { closeDialog(); doCopy(); });
        } else {
          doCopy();
        }
      }

      function openCellDialog(person, dateKey) {
        formError = null;
        var note = cellNoteOn(person.id, dateKey);
        var quick = QUICK_NOTES.map(function (q) {
          return '<button type="button" class="quick-chip press" data-quick="' + esc(q) + '">' + esc(q) + "</button>";
        }).join("");
        openDialog(person.name + " · " + formatDateKey(dateKey),
          '<label class="field-label" for="cell-note">Giờ rảnh — ' + formatDateKey(dateKey) + '</label>' +
          '<input id="cell-note" class="field" type="text" value="' + esc(note) + '" placeholder="Ví dụ: 19h–22h hoặc Cả ngày" />' +
          '<div class="quick-row">' + quick + "</div>" +
          '<div class="form-error-slot">' + errorHTML() + "</div>" +
          '<div class="dialog-actions">' +
          (note ? '<button type="button" class="btn-delete-text" id="dlg-clear">Xoá giờ</button>' : "") +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save press" id="dlg-save">Lưu</button></div>');
        dialogRoot.querySelectorAll("[data-quick]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            document.getElementById("cell-note").value = btn.getAttribute("data-quick");
          });
        });
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-save").addEventListener("click", function () {
          var val = document.getElementById("cell-note").value.trim();
          setCellNoteOn(person.id, dateKey, val);
          closeDialog(); scheduleSave(); renderBoard();
        });
        var clearBtn = document.getElementById("dlg-clear");
        if (clearBtn) clearBtn.addEventListener("click", function () {
          setCellNoteOn(person.id, dateKey, "");
          closeDialog(); scheduleSave(); renderBoard();
        });
      }

      function openBudgetDialog(person, weekKeyOverride) {
        formError = null;
        var weekKey = weekKeyOverride || activeWeekKey();
        var current = budgetOf(person.id, weekKey);
        var weekMonday = weekKey ? parseDateKey(weekKey) : null;
        var budgetLabel = "Số tiền cho tuần " + (weekMonday ? weekLabel(weekMonday) : "") + " (VNĐ)";
        var budgetSpans = "";
        for (var bi = 0; bi < budgetLabel.length; bi++) {
          budgetSpans += '<span style="transition-delay:' + (bi * 30) + 'ms">' + esc(budgetLabel.charAt(bi)) + '</span>';
        }
        openDialog("Tiền của " + person.name,
          '<!-- From Uiverse.io by liyaxu123 - https://uiverse.io/liyaxu123/warm-eel-62 -->' +
          '<div class="uiverse-rename"><input id="budget-amount" class="uiverse-rename-input" type="text" inputmode="numeric" value="' + (current != null ? moneyFmt.format(current) : "") + '" required />' +
          '<label>' + budgetSpans + '</label></div>' +
          '<div class="form-error-slot"></div>' +
          '<div class="dialog-actions">' +
          (current != null ? '<button type="button" class="btn-delete-text" id="dlg-clear">Xoá tiền</button>' : "") +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save press" id="dlg-save">Lưu</button></div>');
        var input = document.getElementById("budget-amount");
        input.addEventListener("input", function () {
          var digits = input.value.replace(/[^\d]/g, "");
          input.value = digits === "" ? "" : moneyFmt.format(Number(digits));
        });
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-save").addEventListener("click", function () {
          var digits = input.value.replace(/[^\d]/g, "");
          if (digits === "") { setError("Bạn nhập số tiền trước khi lưu nhé."); return; }
          if (!weekKey) { setError("Bạn chọn một ngày trong tuần trước khi lưu nhé."); return; }
          if (!state.budgets[weekKey]) state.budgets[weekKey] = {};
          state.budgets[weekKey][person.id] = Number(digits);
          closeDialog(); scheduleSave(); renderBoard();
        });
        var clearBtn = document.getElementById("dlg-clear");
        if (clearBtn) clearBtn.addEventListener("click", function () {
          if (weekKey && state.budgets[weekKey]) delete state.budgets[weekKey][person.id];
          closeDialog(); scheduleSave(); renderBoard();
        });
      }

      function openPersonDialog(mode, person) {
        formError = null;
        var ff = (person && person.funFacts) || {};
        openDialog(mode === "add" ? "Thêm thành viên mới" : "Sửa hồ sơ · " + person.name,
          '<label class="field-label" for="person-name">Tên hiển thị</label>' +
          '<input id="person-name" class="field" type="text" value="' + (person ? esc(person.name) : "") + '" placeholder="Ví dụ: Minh Anh" />' +
          '<div class="date-grid">' +
            '<div><label class="field-label" for="person-nick">Biệt danh</label>' +
            '<input id="person-nick" class="field" type="text" value="' + (person && person.nickname ? esc(person.nickname) : "") + '" placeholder="Ví dụ: Bé Mèo" maxlength="30" /></div>' +
            '<div><label class="field-label" for="person-dob">Ngày sinh (8 số)</label>' +
            '<input id="person-dob" class="field" type="text" inputmode="numeric" maxlength="8" value="' + (person && person.dob ? esc(String(person.dob).replace(/\D/g, "")) : "") + '" placeholder="15082007" /></div>' +
          '</div>' +
          '<label class="field-label" for="person-mood" style="margin-top:0.85rem">Mood / Bio ngắn</label>' +
          '<input id="person-mood" class="field" type="text" value="' + (person && person.mood ? esc(person.mood) : "") + '" placeholder="Ví dụ: Đang cháy túi nhưng vẫn đi" maxlength="80" />' +
          '<div class="date-grid">' +
            '<div><label class="field-label" for="person-role">Vai trò</label>' +
            '<input id="person-role" class="field" type="text" value="' + esc(ff.role || "") + '" placeholder="VD: Trùm kèo" maxlength="30" /></div>' +
            '<div><label class="field-label" for="person-food">Món ruột</label>' +
            '<input id="person-food" class="field" type="text" value="' + esc(ff.favFood || "") + '" placeholder="VD: Lẩu Thái" maxlength="30" /></div>' +
          '</div>' +
          '<label class="field-label" for="person-free" style="margin-top:0.85rem">Khung giờ hay rảnh</label>' +
          '<input id="person-free" class="field" type="text" value="' + esc(ff.usuallyFree || "") + '" placeholder="VD: Tối cuối tuần" maxlength="40" />' +
          '<div class="form-error-slot"></div>' +
          '<div class="dialog-actions' + (mode === "add" ? ' end' : '') + '">' +
          (mode !== "add" && person ? '<button type="button" class="btn-accent press" id="dlg-avatar">Ảnh & màu</button><span class="spacer"></span>' : '') +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save press" id="dlg-save">' + (mode === "add" ? "Thêm thành viên" : "Lưu hồ sơ") + '</button></div>');
        var avDlgBtn = document.getElementById("dlg-avatar");
        if (avDlgBtn && person) {
          avDlgBtn.addEventListener("click", function () {
            closeDialog();
            openAvatarDialog(person, state.people.indexOf(person));
          });
        }
        var dobEl = document.getElementById("person-dob");
        dobEl.addEventListener("input", function () { dobEl.value = dobEl.value.replace(/\D/g, "").slice(0, 8); });
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-save").addEventListener("click", function () {
          var name = document.getElementById("person-name").value.trim();
          var nick = document.getElementById("person-nick").value.trim();
          var dob = dobEl.value.replace(/\D/g, "");
          var mood = document.getElementById("person-mood").value.trim();
          var role = document.getElementById("person-role").value.trim();
          var favFood = document.getElementById("person-food").value.trim();
          var usuallyFree = document.getElementById("person-free").value.trim();
          if (!name) { setError("Bạn nhập tên trước khi lưu nhé."); return; }
          if (dob.length > 0 && dob.length !== 8) { setError("Ngày sinh cần đủ 8 số (DDMMYYYY) hoặc để trống."); return; }
          if (dob.length === 8) {
            var dn = parseInt(dob.slice(0, 2), 10), mn = parseInt(dob.slice(2, 4), 10), yn = parseInt(dob.slice(4, 8), 10);
            var probe = new Date(yn, mn - 1, dn);
            if (!(mn >= 1 && mn <= 12 && dn >= 1 && dn <= 31 && yn >= 1900 && probe.getFullYear() === yn && probe.getMonth() === mn - 1 && probe.getDate() === dn)) {
              setError("Ngày sinh chưa hợp lệ, bạn kiểm tra lại nhé.");
              return;
            }
          }
          var funFacts = { role: role, favFood: favFood, usuallyFree: usuallyFree };
          var meBefore = mode !== "add" && person ? currentUserPerson() : null;
          var isEditingMe = !!(meBefore && person && meBefore.id === person.id);
          var prevName = person ? person.name : "";
          if (mode === "add") {
            state.people.push({ id: uid(), name: name, avatar: null, dob: dob, nickname: nick, mood: mood, funFacts: funFacts });
          } else {
            person.name = name;
            person.nickname = nick;
            person.dob = dob;
            person.mood = mood;
            person.funFacts = funFacts;
            if (isEditingMe) syncIdentityToGlobals(person);
          }
          closeDialog(); scheduleSave(); renderAll();
          if (isEditingMe && prevName !== name && typeof window.__refreshMascotGreeting === "function") {
            window.__refreshMascotGreeting("rename");
          }
        });
      }

      function openMonthDialog() {
        formError = null;
        openDialog("Thêm tháng",
          '<label class="field-label" for="new-month">Chọn tháng</label>' +
          '<input id="new-month" class="field" type="month" value="" />' +
          '<div class="form-error-slot"></div>' +
          '<div class="dialog-actions end">' +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save press" id="dlg-save">Thêm</button></div>');
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-save").addEventListener("click", function () {
          var val = document.getElementById("new-month").value;
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(val)) { setError("Bạn chọn một tháng hợp lệ nhé."); return; }
          if (state.months.indexOf(val) !== -1) { setError("Tháng này đã có trong bảng rồi."); return; }
          state.months.push(val);
          state.months.sort();
          state.activeMonth = val;
          closeDialog(); scheduleSave(); renderBoard();
        });
      }

      function openConfirm(message, run) {
        openDialog("Xác nhận xoá",
          '<p style="line-height:1.65;margin:0">' + esc(message) + "</p>" +
          '<div class="dialog-actions end">' +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-danger-solid press" id="dlg-ok">Xoá</button></div>');
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-ok").addEventListener("click", function () { closeDialog(); run(); });
      }

      function openEventDialog(prefill) {
        formError = null;
        var pf = prefill && typeof prefill === "object" && !(prefill instanceof Event) ? prefill : {};
        openDialog("Thêm sự kiện lớn",
          '<label class="field-label" for="event-title">Tên chuyến đi</label>' +
          '<input id="event-title" class="field" type="text" value="' + esc(pf.title || "") + '" placeholder="Ví dụ: Đi Đà Lạt xả hơi" />' +
          '<div class="date-grid"><div>' +
          '<label class="field-label" for="event-start">Ngày đi</label>' +
          '<input id="event-start" class="field" type="date" value="' + esc(pf.startDate || "") + '" />' +
          '</div><div>' +
          '<label class="field-label" for="event-end">Ngày về</label>' +
          '<input id="event-end" class="field" type="date" value="' + esc(pf.endDate || "") + '" />' +
          "</div></div>" +
          '<label class="field-label" for="event-note" style="margin-top:1rem">Ghi chú (không bắt buộc)</label>' +
          '<input id="event-note" class="field" type="text" value="' + esc(pf.note || "") + '" placeholder="Ví dụ: Thuê xe 7 chỗ, ở gần chợ đêm" />' +
          '<div class="form-error-slot"></div>' +
          '<div class="dialog-actions end">' +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save press" id="dlg-save">Thêm sự kiện</button></div>');
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-save").addEventListener("click", function () {
          var title = document.getElementById("event-title").value.trim();
          var start = document.getElementById("event-start").value;
          var end = document.getElementById("event-end").value;
          var note = document.getElementById("event-note").value.trim();
          if (!title) { setError("Bạn đặt tên cho chuyến đi trước nhé."); return; }
          if (!start || !end) { setError("Bạn chọn ngày đi và ngày về nhé."); return; }
          if (end < start) { setError("Ngày về phải sau ngày đi nhé bạn."); return; }
          state.events.push({ id: uid(), title: title, startDate: start, endDate: end, note: note, places: [], votes: {}, checklist: [] });
          closeDialog(); scheduleSave(); renderEvents();
        });
      }

      function openPlaceDialog(event) {
        formError = null;
        var selectedId = state.people.length ? state.people[0].id : 0;
        var picks = state.people.map(function (person, idx) {
          var active = person.id === selectedId;
          return '<button type="button" class="person-pick press' + (active ? " active" : "") + '" data-pick="' + person.id + '"' +
            (active ? ' style="background-color:' + colorFor(person, idx).solid + '"' : "") + ">" + esc(person.name) + "</button>";
        }).join("");
        openDialog("Muốn đi đâu — " + event.title,
          '<p class="field-label">Người gợi ý</p>' +
          '<div class="person-pick-row">' + picks + "</div>" +
          '<label class="field-label" for="place-name" style="margin-top:1rem">Địa điểm muốn đi</label>' +
          '<input id="place-name" class="field" type="text" value="" placeholder="Ví dụ: Đà Lạt, Vũng Tàu, đảo Phú Quý…" />' +
          '<div class="form-error-slot"></div>' +
          '<div class="dialog-actions end">' +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save press" id="dlg-save">Thêm địa điểm</button></div>');
        dialogRoot.querySelectorAll("[data-pick]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            selectedId = Number(btn.getAttribute("data-pick"));
            dialogRoot.querySelectorAll("[data-pick]").forEach(function (b) {
              var pid = Number(b.getAttribute("data-pick"));
              var pIdx = state.people.findIndex(function (p) { return p.id === pid; });
              if (pid === selectedId) {
                b.classList.add("active");
                b.style.backgroundColor = colorFor(state.people[pIdx], pIdx).solid;
              } else {
                b.classList.remove("active");
                b.style.backgroundColor = "";
              }
            });
          });
        });
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-save").addEventListener("click", function () {
          var place = document.getElementById("place-name").value.trim();
          if (!place) { setError("Bạn ghi địa điểm muốn đi trước nhé."); return; }
          if (!selectedId) { setError("Chưa có người nào trong bảng để gợi ý."); return; }
          event.places.push({ id: uid(), personId: selectedId, place: place, votes: [selectedId] });
          closeDialog(); scheduleSave(); renderEvents();
        });
      }

      /* Avatar: pick a photo, center-crop to a square, downscale to <=512px */
      var avatarDraft = null;
      var bgDraft = null; /* nền đang chọn trong hộp thoại Đổi nền, chưa lưu */
      /* Color picker — Lucian UX/UI Prompt #479, MIT (xem ghi chu CSS o tren).
         root: phan tu .u479 trong dialog; startHex: mau ban dau; onPick(hex):
         goi moi khi mau doi (keo/go/bam) — chi doi xem truoc, chua ve lai bang;
         onCommit(): goi khi tha tay/bam xong — luc do moi ve lai bang. */
      function initColorPicker(root, startHex, onPick, onCommit) {
        var sv = root.querySelector(".u479-sv"), hue = root.querySelector(".u479-hue");
        var hs = sv.querySelector(".u479-h"), hh = hue.querySelector(".u479-h"), pv = root.querySelector(".u479-pv");
        var hxw = root.querySelector(".u479-hx"), hx = hxw.querySelector("input");
        var T = { s: "Độ đậm ", v: ", độ sáng " };
        var H = 0, S = 0, V = 0;
        function hsv2rgb(h, s, v) {
          var f = function (n) { var k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
          return [f(5), f(3), f(1)].map(function (x) { return Math.round(x * 255); });
        }
        function rgb2hsv(r, g, b) {
          r /= 255; g /= 255; b /= 255;
          var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
          if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
          return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
        }
        function hex(rgb) { return rgb.map(function (x) { return ("0" + x.toString(16)).slice(-2); }).join("").toUpperCase(); }
        function lum(rgb) { var c = rgb.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
        function draw(fromInput, silent) {
          var rgb = hsv2rgb(H, S, V), h6 = hex(rgb), c = "#" + h6;
          root.style.setProperty("--u479-c", c);
          sv.style.setProperty("--u479-hc", "#" + hex(hsv2rgb(H, 1, 1)));
          hs.style.setProperty("--u479-x", S.toFixed(4)); hs.style.setProperty("--u479-y", (1 - V).toFixed(4));
          hh.style.setProperty("--u479-x", (H / 360).toFixed(4));
          hh.style.setProperty("--u479-c", "#" + hex(hsv2rgb(H, 1, 1)));
          var L = lum(rgb);
          pv.style.setProperty("--u479-fg", (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? "#16151B" : "#FFFFFF");
          if (!fromInput) hx.value = h6;
          hs.setAttribute("aria-valuetext", T.s + Math.round(S * 100) + "%" + T.v + Math.round(V * 100) + "%");
          hh.setAttribute("aria-valuenow", String(Math.round(H)));
          if (!silent && onPick) onPick(c);
        }
        function setHex(h6, fromInput, silent) {
          var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h6);
          if (!m) return false;
          var s = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
          var hsv = rgb2hsv(parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16));
          if (hsv[1] > 0 && hsv[2] > 0) H = hsv[0];
          S = hsv[1]; V = hsv[2];
          draw(fromInput, silent);
          return true;
        }
        function dragger(area, handle, apply, onEnd) {
          var on = false, x0 = 0, y0 = 0;
          function at(e) { var r = area.getBoundingClientRect(); apply(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))); draw(); }
          area.addEventListener("pointerdown", function (e) {
            if (e.button !== 0) return;
            on = true; x0 = e.clientX; y0 = e.clientY;
            handle.classList.add("is-press");
            try { area.setPointerCapture(e.pointerId); } catch (er) {}
            at(e);
            handle.focus({ preventScroll: true });
            e.preventDefault();
          });
          area.addEventListener("pointermove", function (e) {
            if (!on) return;
            if (Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 3) handle.classList.add("is-drag");
            at(e);
          });
          function end() { if (!on) return; on = false; handle.classList.remove("is-press", "is-drag"); if (onEnd) onEnd(); }
          area.addEventListener("pointerup", end);
          area.addEventListener("pointercancel", end);
          area.addEventListener("lostpointercapture", end);
        }
        dragger(sv, hs, function (x, y) { S = x; V = 1 - y; }, onCommit);
        dragger(hue, hh, function (x) { H = Math.min(359.9, x * 360); }, onCommit);
        function keys(e) {
          var k = e.shiftKey ? 10 : 1, d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] }[e.key];
          if (!d && e.key !== "Home" && e.key !== "End") return null;
          e.preventDefault();
          return d || (e.key === "Home" ? [-1000, -1000] : [1000, 1000]);
        }
        hs.addEventListener("keydown", function (e) {
          var d = keys(e); if (!d) return;
          S = Math.max(0, Math.min(1, S + d[0] / 100)); V = Math.max(0, Math.min(1, V + d[1] / 100)); draw();
          if (onCommit) onCommit();
        });
        hh.addEventListener("keydown", function (e) {
          var d = keys(e); if (!d) return;
          H = Math.max(0, Math.min(359, H + d[0] + d[1])); draw();
          if (onCommit) onCommit();
        });
        hx.addEventListener("input", function () { hxw.classList.remove("is-bad"); if (/^#?[0-9a-f]{6}$/i.test(hx.value.trim())) setHex(hx.value.trim(), true); });
        function commit() {
          if (setHex(hx.value.trim(), false)) { if (onCommit) onCommit(); }
          else { hxw.classList.remove("is-bad"); void hxw.offsetWidth; hxw.classList.add("is-bad"); draw(); }
        }
        hx.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); commit(); } });
        hx.addEventListener("blur", commit);
        setHex(startHex, false, true);
        return {
          setHex: function (h6) { setHex(h6, false, true); },
          getHex: function () { return "#" + hex(hsv2rgb(H, S, V)); }
        };
      }

      function openAvatarDialog(person, idx) {
        formError = null;
        avatarDraft = null;
        var curColor = colorFor(person, idx);
        openDialog("Ảnh và màu của " + person.name,
          '<div class="avatar-center"><span id="avatar-preview">' + avatarHTML(person, idx, "avatar-96") + "</span>" +
          "<p>Chọn một ảnh từ máy của bạn. Ảnh được cắt vuông ở giữa và thu nhỏ lại, rồi hiện cạnh tên của bạn ở khắp bảng.</p>" +
          '<label class="btn-accent press">Chọn ảnh từ máy' +
          '<input id="avatar-file" class="sr-only" type="file" accept="image/*" aria-label="Chọn ảnh cho ' + esc(person.name) + '" /></label></div>' +
          '<p class="field-label" style="margin-top:1rem">Màu của bạn</p>' +
          '<!-- Lucian UX/UI Prompt #479 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#479 -->' +
          '<div class="ux u479" id="colorPicker">' +
          '<section class="u479-c">' +
          '<div class="u479-sv"><span class="u479-h" role="slider" tabindex="0" aria-label="Độ đậm và độ sáng"></span></div>' +
          '<div class="u479-hue"><span class="u479-h" role="slider" tabindex="0" aria-label="Màu sắc" aria-valuemin="0" aria-valuemax="360"></span></div>' +
          '<div class="u479-row">' +
          '<span class="u479-pv" role="img" aria-label="Xem trước">Aa</span>' +
          '<label class="u479-hx"><span aria-hidden="true">#</span><input type="text" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Mã màu HEX"></label>' +
          "</div>" +
          "</section>" +
          "</div>" +
          '<button type="button" class="btn-delete-text" id="dlg-default-color"' + (person.color ? "" : ' style="display:none"') + '>Về màu mặc định</button>' +
          '<div class="dialog-actions person-manage-row">' +
          '<button type="button" class="btn-cancel press" id="dlg-rename">' + ICON_PENCIL + ' Đổi tên</button>' +
          '<button type="button" class="btn-delete-text press" id="dlg-remove-person">' + ICON_TRASH + ' Xoá người</button></div>' +
          '<div class="form-error-slot"></div>' +
          '<div class="dialog-actions">' +
          (person.avatar ? '<button type="button" class="btn-delete-text" id="dlg-clear">Xoá ảnh</button>' : "") +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save press" id="dlg-save" disabled>Lưu ảnh</button></div>');
        document.getElementById("avatar-file").addEventListener("change", function (e) {
          var file = e.target.files && e.target.files[0];
          e.target.value = "";
          if (!file) return;
          fileToAvatarDataUrl(file).then(function (dataUrl) {
            avatarDraft = dataUrl;
            document.getElementById("avatar-preview").innerHTML =
              '<img class="avatar avatar-96 anim-pop" src="' + dataUrl + '" alt="Ảnh mới của ' + esc(person.name) + '" />';
            document.getElementById("dlg-save").disabled = false;
            setError(null);
          }).catch(function () {
            setError("Chưa đọc được ảnh này, bạn thử chọn ảnh khác nhé.");
          });
        });
        /* Màu: chọn là đổi ngay (ảnh thì vẫn bấm Lưu ảnh mới đổi). */
        function refreshAvatarPreview() {
          var pv = document.getElementById("avatar-preview");
          if (!pv) return;
          if (avatarDraft) {
            pv.innerHTML = '<img class="avatar avatar-96 anim-pop" src="' + avatarDraft + '" alt="Ảnh mới của ' + esc(person.name) + '" />';
          } else {
            pv.innerHTML = avatarHTML(person, idx, "avatar-96");
            var av = pv.querySelector(".avatar-96");
            if (av) av.classList.add("anim-pop");
          }
        }
        /* Màu: kéo, gõ HEX hay bấm màu gợi ý đều đổi ngay (ảnh thì vẫn bấm
           Lưu ảnh mới đổi). Chỉ vẽ lại bảng khi thả tay/bấm xong, không vẽ
           theo từng khung lúc kéo để khỏi giật. */
        function applyPickedColor(hex) {
          person.color = hex;
          refreshAvatarPreview();
          var db = document.getElementById("dlg-default-color");
          if (db) db.style.display = "";
        }
        var colorPicker = initColorPicker(document.getElementById("colorPicker"), curColor.solid,
          applyPickedColor,
          function () { scheduleSave(); renderAll(); });
        var defColorBtn = document.getElementById("dlg-default-color");
        if (defColorBtn) defColorBtn.addEventListener("click", function () {
          delete person.color;
          colorPicker.setHex(colorFor(person, idx).solid);
          refreshAvatarPreview();
          defColorBtn.style.display = "none";
          scheduleSave(); renderAll();
        });
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-rename").addEventListener("click", function () {
          closeDialog();
          openPersonDialog("rename", person);
        });
        document.getElementById("dlg-remove-person").addEventListener("click", function () {
          closeDialog();
          removePersonById(person.id);
        });
        document.getElementById("dlg-save").addEventListener("click", function () {
          if (!avatarDraft) return;
          person.avatar = avatarDraft;
          closeDialog(); scheduleSave(); renderAll();
        });
        var clearBtn = document.getElementById("dlg-clear");
        if (clearBtn) clearBtn.addEventListener("click", function () {
          person.avatar = null;
          closeDialog(); scheduleSave(); renderAll();
        });
      }
      function fileToAvatarDataUrl(file) {
        return new Promise(function (resolve, reject) {
          var objectUrl = URL.createObjectURL(file);
          var img = new Image();
          img.onload = function () {
            try {
              var side = Math.min(img.naturalWidth, img.naturalHeight);
              if (!side) throw new Error("empty");
              var size = Math.min(512, side);
              var canvas = document.createElement("canvas");
              canvas.width = size; canvas.height = size;
              var ctx = canvas.getContext("2d");
              if (!ctx) throw new Error("no ctx");
              ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
              resolve(canvas.toDataURL("image/jpeg", 0.85));
            } catch (err) { reject(err); }
            finally { URL.revokeObjectURL(objectUrl); }
          };
          img.onerror = function () { URL.revokeObjectURL(objectUrl); reject(new Error("load failed")); };
          img.src = objectUrl;
        });
      }

      /* Background: pick a pastel preset or upload a photo (kept full-frame,
         downscaled so the longest side is <=1600px), saved shared like avatars. */
      function openBackgroundDialog() {
        formError = null;
        bgDraft = null;
        var current = validBackground(state.background) || { mode: "default", value: null };
        var swatches = BG_PRESETS.map(function (p, i) {
          var sel = current.mode === "color" && current.value === p.value;
          return '<button type="button" class="bg-swatch press' + (sel ? " selected" : "") + '" data-bg="' + i + '" style="background:' + p.value + '" aria-label="' + esc(p.name) + '" title="' + esc(p.name) + '"></button>';
        }).join("");
        openDialog("Đổi nền",
          '<p class="field-label">Nền pastel có sẵn</p>' +
          '<div class="bg-swatch-grid">' + swatches + "</div>" +
          '<div class="bg-upload-row">' +
          '<label class="btn-accent press">Tải ảnh lên làm nền' +
          '<input id="bg-file" class="sr-only" type="file" accept="image/*" aria-label="Chọn ảnh nền" /></label>' +
          '<p style="margin:0.75rem 0 0;text-align:center;font-size:0.875rem;color:var(--dim);line-height:1.65">Ảnh được thu nhỏ còn tối đa 1600px rồi lưu chung cho cả nhóm cùng thấy.</p></div>' +
          '<div id="bg-preview" class="bg-preview" style="display:none"></div>' +
          '<div class="form-error-slot"></div>' +
          '<div class="dialog-actions">' +
          (current.mode !== "default" ? '<button type="button" class="btn-delete-text" id="dlg-default">Về nền mặc định</button>' : "") +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
          '<button type="button" class="btn-save press" id="dlg-save" disabled>Lưu nền</button></div>');
        var preview = document.getElementById("bg-preview");
        var saveBtn = document.getElementById("dlg-save");
        function showPreview() {
          if (!bgDraft) { preview.style.display = "none"; preview.innerHTML = ""; return; }
          preview.style.display = "";
          if (bgDraft.mode === "photo") {
            preview.innerHTML = '<img src="' + bgDraft.value + '" alt="Ảnh nền mới" />';
          } else {
            preview.innerHTML = '<div class="bg-preview-color" style="background:' + bgDraft.value + '"></div>';
          }
        }
        dialogRoot.querySelectorAll("[data-bg]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            bgDraft = { mode: "color", value: BG_PRESETS[Number(btn.getAttribute("data-bg"))].value };
            dialogRoot.querySelectorAll("[data-bg]").forEach(function (b) { b.classList.remove("selected"); });
            btn.classList.add("selected");
            showPreview();
            saveBtn.disabled = false;
            setError(null);
          });
        });
        document.getElementById("bg-file").addEventListener("change", function (e) {
          var file = e.target.files && e.target.files[0];
          e.target.value = "";
          if (!file) return;
          fileToBackgroundDataUrl(file).then(function (dataUrl) {
            bgDraft = { mode: "photo", value: dataUrl };
            dialogRoot.querySelectorAll("[data-bg]").forEach(function (b) { b.classList.remove("selected"); });
            showPreview();
            saveBtn.disabled = false;
            setError(null);
          }).catch(function () {
            setError("Chưa đọc được ảnh này, bạn thử chọn ảnh khác nhé.");
          });
        });
        document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
        document.getElementById("dlg-save").addEventListener("click", function () {
          if (!bgDraft) return;
          state.background = bgDraft;
          applyBackground();
          closeDialog(); renderAll(); scheduleSave();
        });
        var defaultBtn = document.getElementById("dlg-default");
        if (defaultBtn) defaultBtn.addEventListener("click", function () {
          state.background = { mode: "default", value: null };
          applyBackground();
          closeDialog(); renderAll(); scheduleSave();
        });
      }
      function fileToBackgroundDataUrl(file) {
        return new Promise(function (resolve, reject) {
          var objectUrl = URL.createObjectURL(file);
          var img = new Image();
          img.onload = function () {
            try {
              var w = img.naturalWidth, h = img.naturalHeight;
              if (!w || !h) throw new Error("empty");
              var scale = Math.min(1, 1600 / Math.max(w, h));
              var canvas = document.createElement("canvas");
              canvas.width = Math.round(w * scale);
              canvas.height = Math.round(h * scale);
              var ctx = canvas.getContext("2d");
              if (!ctx) throw new Error("no ctx");
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL("image/jpeg", 0.8));
            } catch (err) { reject(err); }
            finally { URL.revokeObjectURL(objectUrl); }
          };
          img.onerror = function () { URL.revokeObjectURL(objectUrl); reject(new Error("load failed")); };
          img.src = objectUrl;
        });
      }

      /* ---------------- Âm thanh khi bấm nút ----------------
         File MP3 nhúng sẵn trong trang (data URL), không file ngoài,
         trang giữ tự chứa. Âm thanh chỉ phát trong thao tác bấm của
         người dùng (đúng chính sách autoplay), không phát khi tải trang.
         Bật/tắt chỉ lưu trên máy này (localStorage), không lưu
         chung lên server, không gửi PUT khi bấm bật/tắt. */
      var SOUND_KEY = "lich-ranh-sound";
      var soundEnabled = true;
      try { soundEnabled = window.localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) {}
      var CLICK_SOUND_URL = "./click.mp3";
      var clickAudio = null;
      function playClick(force) {
        try { soundEnabled = window.localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) {}
        if (!force && !soundEnabled) return;
        try {
          if (!clickAudio) { clickAudio = new Audio(CLICK_SOUND_URL); clickAudio.preload = "auto"; }
          clickAudio.currentTime = 0;
          var p = clickAudio.play();
          if (p && p.catch) p.catch(function () {});
        } catch (e) {}
      }
      function updateSoundBtn() {
        var welcomeSound = document.getElementById('welcome-sound');
        if (welcomeSound) welcomeSound.setAttribute('aria-pressed', String(soundEnabled));
        var dockSound = document.querySelector('[data-dock-action="sound"]');
        if (dockSound) {
          dockSound.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
          dockSound.classList.toggle("is-off", !soundEnabled);
          dockSound.classList.toggle("is-on", soundEnabled);
        }
        var b = document.getElementById("sound-toggle-btn");
        if (!b) return;
        var label = document.getElementById("sound-toggle-label");
        if (label) label.textContent = soundEnabled ? "Âm thanh: Bật" : "Âm thanh: Tắt";
        b.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
        b.classList.toggle("sound-off", !soundEnabled);
      }
      function toggleSound() {
        try { soundEnabled = window.localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) {}
        soundEnabled = !soundEnabled;
        try { window.localStorage.setItem(SOUND_KEY, soundEnabled ? "1" : "0"); } catch (e) {}
        updateSoundBtn();
      }
      /* Bắt sự kiện tập trung: mọi nút (kể cả nút do JS vẽ lại sau này)
         đều kêu 1 lần khi bấm. Nhãn "Tải ảnh lên" cũng là nút bấm;
         click giả lập trên input file ẩn bên trong thì bỏ qua để
         không kêu 2 lần. Nút bật/tắt âm thanh luôn kêu để người bấm
         nghe được phản hồi cả hai chiều. */
      document.addEventListener("click", function (e) {
        if (e.target && e.target.tagName === "INPUT") return;
        if (e.target && e.target.closest && e.target.closest("#view-photos")) return; /* trang Ảnh nhóm có tiếng pop riêng */
        var t = e.target && e.target.closest ? e.target.closest("button, label.btn-accent, a[data-view-link]") : null;
        if (!t) return;
        playClick(t.id === "sound-toggle-btn" || t.getAttribute("data-dock-action") === "sound");
      });
      var soundBtnEl = document.getElementById("sound-toggle-btn") || document.querySelector('[data-dock-action="sound"]');
      if (soundBtnEl) soundBtnEl.addEventListener("click", toggleSound);
      var welcomeSound = document.getElementById('welcome-sound');
      if (welcomeSound) welcomeSound.addEventListener('click', toggleSound);
      updateSoundBtn();

      /* ---------- Menu chọn tháng (Lucian #045) ---------- */
      var monthsMenu = document.getElementById("monthsMenu");
      function monthsHam() { return document.getElementById("monthsMenuBtn"); }
      var monthsSheet = document.getElementById("monthsMenuSheet");
      var monthsList = document.getElementById("monthsMenuList");
      var monthsRemoveBtn = document.getElementById("monthsMenuRemove");
      var monthsOpen = false;
      function monthsOrigin() {
        var h = monthsHam();
        if (!h) return;
        var r = h.getBoundingClientRect();
        var w = Math.min(400, window.innerWidth - 32);
        var left = Math.max(16, Math.min(r.left, window.innerWidth - w - 16));
        var top = Math.max(16, Math.min(r.bottom + 8, window.innerHeight - 220));
        monthsSheet.style.setProperty("--px", left + "px");
        monthsSheet.style.setProperty("--py", top + "px");
      }
      function buildMonthMenu() {
        monthsList.innerHTML = "";
        state.months.forEach(function (key, i) {
          var li = document.createElement("li");
          var a = document.createElement("a");
          var fill = monthFillStatus(key);
          a.className = "u045-ln" + (fill.status === "partial" ? " partial" : fill.status === "full" ? " full" : "");
          a.href = "#";
          a.style.setProperty("--i", i);
          a.setAttribute("data-action", "month");
          a.setAttribute("data-month", key);
          if (fill.status === "full") a.title = "Cả " + fill.total + " người đã điền lịch tháng này";
          else if (fill.status === "partial") a.title = "Đã có " + fill.filled + "/" + fill.total + " người điền lịch tháng này";
          if (key === state.activeMonth) a.setAttribute("aria-current", "page");
          var em = document.createElement("em");
          em.textContent = String(i + 1).padStart(2, "0");
          var span = document.createElement("span");
          span.textContent = monthLabel(key);
          a.appendChild(em);
          a.appendChild(span);
          a.addEventListener("click", function (e) {
            e.preventDefault();
            playClick(false);
            setMonthsMenu(false);
            var h = monthsHam();
            if (h) h.focus();
          });
          li.appendChild(a);
          monthsList.appendChild(li);
        });
        monthsRemoveBtn.style.display = (state.activeMonth && state.months.length > 1) ? "" : "none";
      }
      function setMonthsMenu(v) {
        monthsOpen = v;
        if (v) { buildMonthMenu(); var c = document.getElementById("monthsMenuClose"); if (c) c.focus(); }
        monthsOrigin();
        monthsMenu.classList.toggle("is-open", v);
        document.body.classList.toggle("months-menu-open", v);
        var h = monthsHam();
        if (h) {
          h.setAttribute("aria-expanded", String(v));
          h.setAttribute("aria-label", v ? "Đóng danh sách tháng" : "Mở danh sách tháng");
        }
        monthsSheet.setAttribute("aria-hidden", String(!v));
        Array.prototype.forEach.call(document.querySelector("main").children, function (el) {
          if (el !== monthsMenu && el.id !== "app") el.inert = v;
        });
        Array.prototype.forEach.call(monthsMenu.querySelectorAll("a, button"), function (el) {
          el.tabIndex = v ? 0 : -1;
        });
      }
      /* Panel chọn tháng / ngày trên menu dọc: gộp chọn tháng, chọn năm,
         lưới ngày + nút Hôm nay. Chọn tháng/năm chỉ đổi tháng lịch đang
         xem (calViewMonth); bấm ngày thì theo đúng hành vi của phần lịch:
         tháng có trong bảng thì bảng đi theo, chưa có thì chỉ xem. */
      var calPickPanel = document.getElementById("calPickPanel");
      var calPickGrid = document.getElementById("calPickGrid");
      var calPickNote = document.getElementById("calPickNote");
      var calPickBtn = document.getElementById("calPickBtn");
      var calPickOpen = false;
      function buildCalPick() {
        var viewKey = calViewMonth || state.activeMonth || todayKey().slice(0, 7);
        var vp = viewKey.split("-");
        var vy = Number(vp[0]), vm = Number(vp[1]);
        var mSel = document.getElementById("cal-month-sel");
        var ySel = document.getElementById("cal-year-sel");
        var mh = "";
        for (var sm = 1; sm <= 12; sm++) mh += '<option value="' + sm + '"' + (sm === vm ? " selected" : "") + ">Tháng " + sm + "</option>";
        mSel.innerHTML = mh;
        var y0 = Math.min(2024, vy), y1 = Math.max(2032, vy), yh = "";
        for (var sy = y0; sy <= y1; sy++) yh += '<option value="' + sy + '"' + (sy === vy ? " selected" : "") + ">" + sy + "</option>";
        ySel.innerHTML = yh;
        var lead = ((new Date(vy, vm - 1, 1).getDay()) + 6) % 7;
        var daysInMonth = new Date(vy, vm, 0).getDate();
        var today = todayKey();
        var g = "";
        DAYS_SHORT.forEach(function (ds) { g += '<span class="calpick-dow">' + ds + "</span>"; });
        var i2;
        for (i2 = 0; i2 < lead; i2++) g += '<span class="calpick-blank"></span>';
        for (var d2 = 1; d2 <= daysInMonth; d2++) {
          var k2 = viewKey + "-" + String(d2).padStart(2, "0");
          var hol2 = holidayOf(k2);
          var cls2 = "calpick-day";
          if (k2 === today) cls2 += " today";
          if (k2 === selectedDay || k2 === calPeekDay) cls2 += " selected";
          if (hol2) cls2 += " hol-" + hol2.kind;
          g += '<button type="button" class="' + cls2 + '" data-action="day" data-date="' + k2 + '" aria-label="Ngày ' + d2 + "/" + vm + "/" + vy + (hol2 ? ", " + esc(hol2.name) : "") + '"' + (hol2 ? ' title="' + esc(hol2.name) + '"' : "") + ">" + d2 + "</button>";
        }
        calPickGrid.innerHTML = g;
        var rmBtn = document.getElementById("calPickRemove");
        if (rmBtn) rmBtn.style.display = (state.activeMonth && state.months.length > 1) ? "" : "none";
        calPickNote.textContent = state.months.indexOf(viewKey) !== -1
          ? "Tháng " + monthLabel(viewKey) + " đang có trong bảng — bấm ngày để xem tuần đó."
          : "Tháng " + monthLabel(viewKey) + " chưa có trong bảng — bấm ngày chỉ để xem trên lịch.";
      }
      function calPickPos() {
        var dock = document.getElementById("sideDock");
        if (!dock || !calPickPanel) return;
        if (window.matchMedia('(max-width: 1023px), (max-height: 480px)').matches) {
          calPickPanel.style.left = calPickPanel.style.top = '';
          return;
        }
        var r = dock.getBoundingClientRect();
        calPickPanel.style.left = (r.right + 12) + "px";
        var h = calPickPanel.offsetHeight || 430;
        var top = Math.max(12, Math.min(r.top, window.innerHeight - h - 12));
        calPickPanel.style.top = top + "px";
      }
      window.addEventListener('resize', function () { if (calPickOpen) calPickPos(); });
      function setCalPick(v) {
        calPickOpen = v;
        if (!calPickPanel) return;
        if (v) { buildCalPick(); calPickPanel.hidden = false; calPickPos(); }
        else calPickPanel.hidden = true;
        if (calPickBtn) { calPickBtn.setAttribute("aria-expanded", String(v)); calPickBtn.classList.toggle("is-on", v); }
      }
      if (calPickBtn) calPickBtn.addEventListener("click", function () { setCalPick(!calPickOpen); });
      var calPickClose = document.getElementById("calPickClose");
      if (calPickClose) calPickClose.addEventListener("click", function () { setCalPick(false); });
      var calPickToday = document.getElementById("calPickToday");
      if (calPickToday) calPickToday.addEventListener("click", function () { setCalPick(false); });
      ["calPickAdd", "calPickRemove"].forEach(function (cid) {
        var cb = document.getElementById(cid);
        if (cb) cb.addEventListener("click", function () { setCalPick(false); });
      });
      if (calPickGrid) calPickGrid.addEventListener("click", function (e) {
        if (e.target.closest("[data-action='day']")) setCalPick(false);
      });
      document.addEventListener("click", function (e) {
        if (!calPickOpen) return;
        if (calPickPanel.contains(e.target)) return;
        if (calPickBtn && calPickBtn.contains(e.target)) return;
        setCalPick(false);
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && calPickOpen) setCalPick(false);
      });

      /* Pop-up nho: bam ra ngoai thi dong; cuon trang thi dong. */
      document.addEventListener("click", function (e) {
        if (!monthsOpen) return;
        if (monthsMenu.contains(e.target)) return;
        var h = monthsHam();
        if (h && h.contains(e.target)) return;
        setMonthsMenu(false);
      });
      window.addEventListener("scroll", function () { if (monthsOpen) setMonthsMenu(false); }, { passive: true });
      document.getElementById("monthsMenuAdd").addEventListener("click", function () { setMonthsMenu(false); });
      monthsRemoveBtn.addEventListener("click", function () { setMonthsMenu(false); });
      /* Nut ham nam trong #app (bi ve lai) nen bat phim o document thay vi o #monthsMenu. */
      document.addEventListener("change", function (e) {
        if (!e.target || (e.target.id !== "cal-month-sel" && e.target.id !== "cal-year-sel")) return;
        var baseKey2 = calViewMonth || state.activeMonth || todayKey().slice(0, 7);
        var bp = baseKey2.split("-");
        var mSel = document.getElementById("cal-month-sel");
        var ySel = document.getElementById("cal-year-sel");
        var nm = mSel ? Number(mSel.value) : Number(bp[1]);
        var ny = ySel ? Number(ySel.value) : Number(bp[0]);
        calViewMonth = ny + "-" + String(nm).padStart(2, "0");
        calPeekDay = null;
        renderBoard();
        if (calPickOpen) buildCalPick();
      });
      document.addEventListener("keydown", function (e) {
        if (!monthsOpen) return;
        if (e.key === "Escape") { e.preventDefault(); setMonthsMenu(false); var h = monthsHam(); if (h) h.focus(); return; }
        if (e.key !== "Tab") return;
        var h = monthsHam();
        var list = Array.prototype.slice.call(monthsMenu.querySelectorAll("a, button"));
        var i = list.indexOf(document.activeElement);
        if (i < 0) return;
        e.preventDefault();
        list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length].focus();
      });
      setMonthsMenu(false);

      /* ---------------- Actions (event delegation) ---------------- */
      document.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-action]");
        if (!btn) return;
        var action = btn.getAttribute("data-action");
        var id = Number(btn.getAttribute("data-id") || 0);

        if (action === "months-menu") {
          setMonthsMenu(!monthsOpen);
        } else if (action === "months-close") {
          setMonthsMenu(false);
          var h = monthsHam();
          if (h) h.focus();
        } else if (action === "month") {
          var newMonth = btn.getAttribute("data-month");
          if (newMonth !== state.activeMonth) {
            state.activeMonth = newMonth;
            selectedDay = defaultDayFor(state.activeMonth);
          }
          state.monthsCollapsed = true; /* bấm tháng nào thì thu gọn các tháng lại */
          scheduleSave(); renderBoard();
        } else if (action === "day") {
          var dateStr = btn.getAttribute("data-date");
          var dd = parseDateKey(dateStr);
          if (dd) {
            var mk = dateStr.slice(0, 7);
            if (mk !== state.activeMonth && state.months.indexOf(mk) !== -1) {
              state.activeMonth = mk;
              state.monthsCollapsed = true;
              selectedDay = dateStr;
              justTappedDay = dateStr;
              scheduleSave(); renderBoard();
            } else if (mk !== state.activeMonth) {
              /* Ngày thuộc tháng lịch đang xem nhưng tháng đó chưa có trong
                 bảng: chỉ đánh dấu xem, bảng giữ nguyên. */
              calPeekDay = dateStr;
              justTappedDay = dateStr;
              renderBoard();
            } else {
              selectedDay = dateStr;
              justTappedDay = dateStr;
              renderBoard();
            }
          }
        } else if (action === "cal-prev" || action === "cal-next") {
          var baseKey = calViewMonth || state.activeMonth || todayKey().slice(0, 7);
          calViewMonth = monthKeyOffset(baseKey, action === "cal-next" ? 1 : -1);
          calPeekDay = null;
          renderBoard();
        } else if (action === "cal-today") {
          var tKey = todayKey();
          calViewMonth = tKey.slice(0, 7);
          if (state.months.indexOf(calViewMonth) !== -1) {
            state.activeMonth = calViewMonth;
            state.monthsCollapsed = true;
            selectedDay = tKey;
            calPeekDay = null;
          } else {
            calPeekDay = tKey;
          }
          justTappedDay = tKey;
          scheduleSave(); renderBoard();
        } else if (action === "add-month") {
          openMonthDialog();
        } else if (action === "remove-month") {
          var key = state.activeMonth;
          openConfirm("Xoá " + monthLabel(key) + " cùng toàn bộ lịch rảnh và tiền của tháng này?", function () {
            state.months = state.months.filter(function (k) { return k !== key; });
            delete state.cells[key];
            delete state.budgets[key]; /* dạng cũ theo tháng, nếu còn sót */
            /* Tiền nay lưu theo tuần: xoá mọi khoản của các tuần có
               ngày nằm trong tháng vừa xoá. */
            Object.keys(state.budgets).forEach(function (wk) {
              if (weekDatesOf(wk).some(function (dk) { return dk.slice(0, 7) === key; })) delete state.budgets[wk];
            });
            if (state.activeMonth === key) state.activeMonth = state.months[0] || null;
            scheduleSave(); renderBoard();
          });
        } else if (action === "week-prev" || action === "week-next") {
          var wkBase = parseDateKey(selectedDay || todayKey()) || new Date();
          var wkShifted = new Date(wkBase.getFullYear(), wkBase.getMonth(), wkBase.getDate() + (action === "week-next" ? 7 : -7));
          var wkNewDate = dateKeyOf(wkShifted);
          var wkNewMk = wkNewDate.slice(0, 7);
          if (state.months.indexOf(wkNewMk) === -1) {
            state.months.push(wkNewMk);
            state.months.sort();
          }
          state.activeMonth = wkNewMk;
          calViewMonth = wkNewMk;
          selectedDay = wkNewDate;
          calPeekDay = null;
          renderBoard();
        } else if (action === "toggle-paint") {
          quickPaint.on = !quickPaint.on;
          renderBoard();
          p2Toast(quickPaint.on ? "Chế độ Tô nhanh đã bật — chạm hoặc kéo để tô!" : "Đã tắt Tô nhanh.");
        } else if (action === "pick-brush") {
          quickPaint.brush = btn.getAttribute("data-brush") || "";
          renderBoard();
        } else if (action === "copy-prev-week") {
          copyLastWeekForMe(btn.getAttribute("data-week") || null);
        } else if (action === "make-event") {
          var mDate = btn.getAttribute("data-date") || "";
          var mSlot = btn.getAttribute("data-slot") || "";
          openEventDialog({
            startDate: mDate,
            endDate: mDate,
            note: mSlot ? ("Chốt buổi " + mSlot) : ""
          });
        } else if (action === "shuffle-memory") {
          pickMemoryPhoto(true);
          renderBoard();
        } else if (action === "open-memory") {
          var pid = btn.getAttribute("data-photo-id");
          var isSample = btn.getAttribute("data-sample") === "1";
          if (!isSample && pid && typeof window.__openGalleryPhotoById === "function") {
            window.__openGalleryPhotoById(pid);
          } else {
            window.location.hash = "#anh-nhom";
          }
        } else if (action === "cell") {
          if (quickPaint.on) return; /* Tô nhanh xử lý qua pointerdown/drag */
          var person = personById(id);
          if (person) openCellPopover(person, btn.getAttribute("data-date"), btn);
        } else if (action === "budget") {
          var bp = personById(id);
          if (bp) openBudgetDialog(bp, btn.getAttribute("data-week") || null);
        } else if (action === "avatar") {
          var ap = personById(id);
          if (ap) openAvatarDialog(ap, state.people.indexOf(ap));
        } else if (action === "rename") {
          var rp = personById(id);
          if (rp) openPersonDialog("rename", rp);
        } else if (action === "remove-person") {
          removePersonById(id);
        } else if (action === "add-person") {
          openPersonDialog("add", null);
        } else if (action === "remove-event") {
          var ev = null;
          state.events.forEach(function (x) { if (x.id === id) ev = x; });
          if (ev) openConfirm("Xoá sự kiện “" + ev.title + "” cùng các gợi ý địa điểm và vote của nó?", function () {
            state.events = state.events.filter(function (x) { return x.id !== id; });
            scheduleSave(); renderEvents();
          });
        } else if (action === "add-place") {
          var ev2 = null;
          state.events.forEach(function (x) { if (x.id === id) ev2 = x; });
          if (ev2) openPlaceDialog(ev2);
        } else if (action === "vote-place") {
          var vpEvId = Number(btn.getAttribute("data-event"));
          var vpMe = currentUserPerson();
          var vpUid = vpMe ? vpMe.id : (state.people.length ? state.people[0].id : 0);
          if (!vpUid) { p2Toast("Cần ít nhất 1 thành viên để vote địa điểm."); return; }
          state.events.forEach(function (x) {
            if (x.id === vpEvId) {
              (x.places || []).forEach(function (pl) {
                if (pl.id === id) {
                  if (!Array.isArray(pl.votes)) pl.votes = [];
                  var ix = pl.votes.indexOf(vpUid);
                  if (ix >= 0) pl.votes.splice(ix, 1);
                  else pl.votes.push(vpUid);
                }
              });
            }
          });
          scheduleSave(); renderEvents();
        } else if (action === "toggle-cl") {
          var clEvId = Number(btn.getAttribute("data-event"));
          state.events.forEach(function (x) {
            if (x.id === clEvId && Array.isArray(x.checklist)) {
              x.checklist.forEach(function (cl) { if (cl.id === id) cl.done = !cl.done; });
            }
          });
          scheduleSave(); renderEvents();
        } else if (action === "del-cl") {
          var dclEvId = Number(btn.getAttribute("data-event"));
          state.events.forEach(function (x) {
            if (x.id === dclEvId && Array.isArray(x.checklist)) {
              x.checklist = x.checklist.filter(function (cl) { return cl.id !== id; });
            }
          });
          scheduleSave(); renderEvents();
        } else if (action === "remove-place") {
          var evId = Number(btn.getAttribute("data-event"));
          state.events.forEach(function (x) {
            if (x.id === evId) x.places = x.places.filter(function (p) { return p.id !== id; });
          });
          scheduleSave(); renderEvents();
        } else if (action === "vote") {
          var evId2 = Number(btn.getAttribute("data-event"));
          var choice = btn.getAttribute("data-choice");
          state.events.forEach(function (x) {
            if (x.id === evId2) {
              if (x.votes[id] === choice) delete x.votes[id];
              else x.votes[id] = choice;
            }
          });
          justVotedKey = evId2 + ":" + id + ":" + choice;
          scheduleSave(); renderEvents();
        }
      });

      document.getElementById("add-event-btn").addEventListener("click", function () { openEventDialog(); });
      var bgBtnEl = document.getElementById("change-bg-btn") || document.querySelector('[data-dock-action="bg"]');
      if (bgBtnEl) bgBtnEl.addEventListener("click", openBackgroundDialog);
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          if (p2PopOpen) closeCellPopover();
          else if (dialogRoot.innerHTML) closeDialog();
        }
      });

      /* ---------------- Quick Paint pointer dragging ---------------- */
      var p2Dragging = false;
      var p2DragPid = null;
      var p2LastPainted = null;
      function p2ApplyBrush(cellBtn, isFirst) {
        if (!quickPaint.on || !cellBtn) return;
        var pid = Number(cellBtn.getAttribute("data-id") || 0);
        var dk = cellBtn.getAttribute("data-date");
        if (!pid || !dk) return;
        var key = pid + ":" + dk;
        if (key === p2LastPainted) return;
        p2LastPainted = key;
        var cur = cellNoteOn(pid, dk);
        var next = quickPaint.brush;
        /* Chạm lẻ 1 ô trùng đúng cọ -> tự gỡ cho tiện; khi kéo quét -> tô đè đều tay. */
        if (isFirst && next && cur === next) next = "";
        setCellNoteOn(pid, dk, next);
        playClick(false);
        /* Cập nhật nhanh UI trực tiếp để kéo cực mượt */
        var person = personById(pid);
        var pIdx = state.people.indexOf(person);
        if (person) {
          var color = colorFor(person, pIdx);
          if (next) {
            cellBtn.classList.remove("empty");
            cellBtn.style.backgroundColor = color.soft;
            cellBtn.style.color = color.ink;
            cellBtn.innerHTML = "<span>" + esc(next) + "</span>";
          } else {
            cellBtn.classList.add("empty");
            cellBtn.style.backgroundColor = "";
            cellBtn.style.color = "";
            cellBtn.innerHTML = "<span>+</span>";
          }
        }
        scheduleSave();
      }
      document.addEventListener("pointerdown", function (e) {
        if (!quickPaint.on || !e.isPrimary || e.button > 0) return;
        var cell = e.target && e.target.closest ? e.target.closest(".board.is-painting .day-cell") : null;
        if (!cell) return;
        p2Dragging = true;
        p2DragPid = e.pointerId;
        p2LastPainted = null;
        p2ApplyBrush(cell, true);
      });
      document.addEventListener("pointermove", function (e) {
        if (!p2Dragging || e.pointerId !== p2DragPid) return;
        var el = document.elementFromPoint(e.clientX, e.clientY);
        var cell = el && el.closest ? el.closest(".board.is-painting .day-cell") : null;
        if (cell) p2ApplyBrush(cell, false);
      });
      function p2EndDrag() {
        if (!p2Dragging) return;
        p2Dragging = false;
        p2DragPid = null;
        p2LastPainted = null;
        renderBoard(); /* tính lại trùng buổi + chấm tròn trên lịch tháng */
      }
      window.addEventListener("pointerup", p2EndDrag);
      window.addEventListener("pointercancel", p2EndDrag);

      /* Thêm món vào Checklist đồ cần mang ngay trong thẻ Kèo */
      document.addEventListener("submit", function (e) {
        var form = e.target && e.target.closest ? e.target.closest("[data-cl-form]") : null;
        if (!form) return;
        e.preventDefault();
        var evId = Number(form.getAttribute("data-cl-form") || 0);
        var txtEl = form.querySelector('input[name="text"]');
        var selEl = form.querySelector('select[name="assignee"]');
        var text = txtEl ? txtEl.value.trim() : "";
        if (!text) return;
        var assigneeId = selEl && selEl.value ? Number(selEl.value) : null;
        state.events.forEach(function (ev) {
          if (ev.id === evId) {
            if (!Array.isArray(ev.checklist)) ev.checklist = [];
            ev.checklist.push({ id: uid(), text: text, assigneeId: assigneeId, done: false });
          }
        });
        scheduleSave(); renderEvents();
      });

      /* Cầu nối sạch cho Vòng quay Gacha (gacha.js) */
      window.__gachaBridge = {
        getGacha: function () { return state.gacha || null; },
        setGacha: function (g) { state.gacha = g; },
        getPeople: function () { return state.people; },
        save: function () { scheduleSave(); },
        playTick: function () { playClick(false); },
        toast: function (msg) { p2Toast(msg); },
        confirm: function (msg, cb) { openConfirm(msg, cb); },
        openNewListDialog: function (onCreate) {
          formError = null;
          openDialog("Tạo chủ đề vòng quay mới",
            '<label class="field-label" for="gacha-list-name">Tên chủ đề</label>' +
            '<input id="gacha-list-name" class="field" type="text" placeholder="Ví dụ: Uống gì chiều nay?" maxlength="40" />' +
            '<div class="form-error-slot"></div>' +
            '<div class="dialog-actions end">' +
            '<button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button>' +
            '<button type="button" class="btn-save press" id="dlg-save">Tạo chủ đề</button></div>');
          document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
          document.getElementById("dlg-save").addEventListener("click", function () {
            var name = document.getElementById("gacha-list-name").value.trim();
            if (!name) { setError("Bạn đặt tên cho chủ đề trước nhé."); return; }
            closeDialog();
            onCreate(name);
          });
        },
        addResultToEvent: function (value) {
          if (!state.events.length) {
            openEventDialog({ title: value, note: "Chốt từ vòng quay Gacha" });
            return;
          }
          var picks = state.events.map(function (ev) {
            return '<button type="button" class="person-pick press" data-ge-id="' + ev.id + '" style="background:#ece7ff;color:#4a2fd6">' + esc(ev.title) + '</button>';
          }).join("");
          openDialog("Thêm “" + value + "” vào kèo nào?",
            '<p style="margin:0 0 0.75rem;color:var(--dim);font-size:0.9rem">Chọn chuyến đi để thêm vào mục gợi ý địa điểm, hoặc tạo kèo mới.</p>' +
            '<div class="person-pick-row">' + picks + '</div>' +
            '<div class="dialog-actions"><button type="button" class="btn-accent press" id="dlg-new-ev">+ Tạo kèo mới</button><span class="spacer"></span><button type="button" class="btn-cancel press" id="dlg-cancel">Huỷ</button></div>');
          document.getElementById("dlg-cancel").addEventListener("click", closeDialog);
          document.getElementById("dlg-new-ev").addEventListener("click", function () {
            closeDialog();
            if (typeof window.switchAppView === "function") window.switchAppView("lich", true);
            setTimeout(function () { openEventDialog({ title: value, note: "Chốt từ vòng quay Gacha" }); }, 60);
          });
          dialogRoot.querySelectorAll("[data-ge-id]").forEach(function (b) {
            b.addEventListener("click", function () {
              var evId = Number(b.getAttribute("data-ge-id"));
              var me = currentUserPerson();
              var pid = me ? me.id : (state.people.length ? state.people[0].id : 0);
              state.events.forEach(function (ev) {
                if (ev.id === evId) {
                  if (!Array.isArray(ev.places)) ev.places = [];
                  ev.places.push({ id: uid(), personId: pid, place: value, votes: pid ? [pid] : [] });
                }
              });
              closeDialog(); scheduleSave(); renderEvents();
              if (typeof window.switchAppView === "function") window.switchAppView("lich", true);
              setTimeout(function () {
                var er = document.getElementById("events-root");
                if (er) er.scrollIntoView({ behavior: "smooth", block: "start" });
              }, 80);
              p2Toast("Đã thêm “" + value + "” vào gợi ý địa điểm!");
            });
          });
        }
      };

      /* Cầu nối chuyên biệt cho Quyển Sách Lịch 3D (React Three Fiber):
         - Mỗi trang của quyển sách 3D là 1 tuần trong tháng
         - Chỉ giữ đúng 3 phần: Tiêu đề bên trên + Bảng lịch rảnh tuần (nguyên mẫu) + Kèo đi chơi cuối tuần ở dưới */
      function getMonthWeeksList(monthKey) {
        var mk = monthKey || state.activeMonth || todayKey().slice(0, 7);
        var parts = mk.split("-");
        var y = Number(parts[0]), m = Number(parts[1]);
        if (!y || !m) return [];
        var firstDay = new Date(y, m - 1, 1);
        var lastDay = new Date(y, m, 0);
        var curMon = mondayOf(firstDay);
        var out = [];
        while (curMon <= lastDay) {
          out.push(dateKeyOf(curMon));
          curMon = new Date(curMon.getFullYear(), curMon.getMonth(), curMon.getDate() + 7);
        }
        return out;
      }

      function openBookEventDetailDialog(evId) {
        var ev = null;
        state.events.forEach(function (x) { if (x.id === evId) ev = x; });
        if (!ev) { openEventDialog(); return; }
        var goCount = 0, noCount = 0;
        Object.keys(ev.votes || {}).forEach(function (pid) {
          if (ev.votes[pid] === "go") goCount++;
          if (ev.votes[pid] === "no") noCount++;
        });
        var voteRows = state.people.map(function (person, idx) {
          var choice = (ev.votes && ev.votes[person.id]) || null;
          return "<li>" + avatarHTML(person, idx, "avatar-32") +
            '<span class="who">' + esc(person.name) + "</span>" +
            '<button type="button" class="vote-btn press' + (choice === "go" ? " go-on" : "") + '" data-action="vote" data-event="' + ev.id + '" data-id="' + person.id + '" data-choice="go">✓ Đi</button>' +
            '<button type="button" class="vote-btn press' + (choice === "no" ? " no-on" : "") + '" data-action="vote" data-event="' + ev.id + '" data-id="' + person.id + '" data-choice="no">✕ Không đi</button></li>';
        }).join("");
        var checklist = Array.isArray(ev.checklist) ? ev.checklist : [];
        var clRows = checklist.map(function (item) {
          var assignee = item.assigneeId ? personById(item.assigneeId) : null;
          return '<li class="p3-cl-item' + (item.done ? " is-done" : "") + '">' +
            '<button type="button" class="p3-cl-check" data-action="toggle-cl" data-event="' + ev.id + '" data-id="' + item.id + '">' + (item.done ? ICON_CHECK_SM : "") + "</button>" +
            '<span class="p3-cl-text">' + esc(item.text) + "</span>" +
            (assignee ? '<span class="p3-cl-assignee">' + esc(assignee.name) + "</span>" : "") +
            '<button type="button" class="p3-cl-del" data-action="del-cl" data-event="' + ev.id + '" data-id="' + item.id + '">' + ICON_X + "</button></li>";
        }).join("");
        var assigneeOpts = '<option value="">Ai mang?</option>' + state.people.map(function (p) {
          return '<option value="' + p.id + '">' + esc(p.name) + "</option>";
        }).join("");
        openDialog("Kèo đi chơi · " + ev.title,
          '<p style="margin:0 0 0.5rem;color:var(--dim);font-size:0.88rem">' + esc(formatDateKey(ev.startDate)) + " → " + esc(formatDateKey(ev.endDate)) + (ev.note ? " · " + esc(ev.note) : "") + "</p>" +
          '<div class="votes-wrap"><div class="votes-head"><p class="event-block-title">Ai đi chuyến này?</p><span class="spacer"></span>' +
          '<span class="count-pill count-go">Đi: ' + goCount + '</span><span class="count-pill count-no">Không đi: ' + noCount + '</span></div>' +
          '<ul class="vote-list">' + voteRows + "</ul></div>" +
          '<div class="p3-cl-wrap" style="margin-top:0.85rem"><p class="event-block-title">Checklist đồ cần mang</p>' +
          (clRows ? '<ul class="p3-cl-list">' + clRows + "</ul>" : "") +
          '<form class="p3-cl-add-row" data-cl-form="' + ev.id + '">' +
          '<input type="text" class="p3-cl-input" name="text" placeholder="VD: Loa, bài Uno, máy ảnh…" maxlength="80" />' +
          '<select class="p3-cl-sel" name="assignee">' + assigneeOpts + "</select>" +
          '<button type="submit" class="p3-cl-add-btn">+ Thêm</button></form></div>' +
          '<div class="dialog-actions" style="margin-top:1rem">' +
          '<button type="button" class="btn-delete-text" data-action="remove-event" data-id="' + ev.id + '" onclick="setTimeout(function(){var b=document.getElementById(\'backdrop\');},10)">Xoá sự kiện</button>' +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn-save press" id="dlg-ok-ev">Đóng</button></div>');
        var okB = document.getElementById("dlg-ok-ev");
        if (okB) okB.addEventListener("click", closeDialog);
      }

      function renderBookKeoCardHTML(weekDates) {
        var wkStart = weekDates[0];
        var wkEnd = weekDates[6];
        var chosenEv = null;
        for (var i = 0; i < state.events.length; i++) {
          var ev = state.events[i];
          if (ev.startDate <= wkEnd && ev.endDate >= wkStart) { chosenEv = ev; break; }
        }
        if (!chosenEv && state.events.length > 0) chosenEv = state.events[0];

        if (!chosenEv) {
          return (
            '<section class="r3f-keo-card" aria-label="Kèo đi chơi cuối tuần cả hội">' +
              '<div class="r3f-keo-top">' +
                '<span class="r3f-keo-badge">⏰ Sắp diễn ra</span>' +
                '<button type="button" class="r3f-keo-add-btn press" data-r3f-new-event="' + esc(wkDatesWeekend(weekDates)) + '">+ Thêm sự kiện</button>' +
              '</div>' +
              '<h3 class="r3f-keo-title">Kèo đi chơi cuối tuần cả hội</h3>' +
              '<p class="r3f-keo-sub">Vote địa điểm · Chốt ngân sách · Lưu vào lịch chung</p>' +
              '<div class="r3f-keo-chips">' +
                '<button type="button" class="r3f-keo-chip is-accent" data-r3f-new-event="' + esc(wkDatesWeekend(weekDates)) + '">+ Lên kèo tuần này ngay</button>' +
              '</div>' +
            '</section>'
          );
        }

        var cd = countdownInfo(chosenEv.startDate, chosenEv.endDate);
        var me = currentUserPerson();
        var myId = me ? me.id : (state.people.length ? state.people[0].id : 0);
        var myVote = myId && chosenEv.votes ? chosenEv.votes[myId] : null;
        var goCount = 0, noCount = 0;
        Object.keys(chosenEv.votes || {}).forEach(function (pid) {
          if (chosenEv.votes[pid] === "go") goCount++;
          if (chosenEv.votes[pid] === "no") noCount++;
        });
        var places = Array.isArray(chosenEv.places) ? chosenEv.places : [];
        var maxV = 0;
        places.forEach(function (pl) {
          var vl = Array.isArray(pl.votes) ? pl.votes.length : 0;
          if (vl > maxV) maxV = vl;
        });

        var chipsHTML = places.slice(0, 4).map(function (pl) {
          var pVotes = Array.isArray(pl.votes) ? pl.votes : [];
          var iVoted = myId && pVotes.indexOf(myId) !== -1;
          var isTop = maxV > 0 && pVotes.length === maxV;
          return '<button type="button" class="r3f-keo-chip' + (isTop ? " is-top" : "") + (iVoted ? " is-voted" : "") + '" data-action="vote-place" data-event="' + chosenEv.id + '" data-id="' + pl.id + '" title="Bấm để vote địa điểm">' +
            (isTop ? "👑 " : "") + esc(pl.place) + ' <b>(' + pVotes.length + ')</b></button>';
        }).join("");

        chipsHTML += '<button type="button" class="r3f-keo-chip is-ghost" data-action="add-place" data-id="' + chosenEv.id + '">+ Địa điểm</button>';
        chipsHTML += '<button type="button" class="r3f-keo-chip is-ghost" data-r3f-open-ev="' + chosenEv.id + '">Checklist &amp; Vote (' + goCount + ' đi)</button>';

        return (
          '<section class="r3f-keo-card" aria-label="Kèo đi chơi cuối tuần cả hội">' +
            '<div class="r3f-keo-top">' +
              '<span class="r3f-keo-badge">' + ICON_CLOCK + ' ' + esc(cd ? cd.label : "Sắp diễn ra") + '</span>' +
              '<div class="r3f-keo-top-actions">' +
                (myId ? (
                  '<button type="button" class="r3f-mini-vote' + (myVote === "go" ? " is-go" : "") + '" data-action="vote" data-event="' + chosenEv.id + '" data-id="' + myId + '" data-choice="go">✓ Đi (' + goCount + ')</button>' +
                  '<button type="button" class="r3f-mini-vote' + (myVote === "no" ? " is-no" : "") + '" data-action="vote" data-event="' + chosenEv.id + '" data-id="' + myId + '" data-choice="no">✕ (' + noCount + ')</button>'
                ) : '') +
                '<button type="button" class="r3f-keo-add-btn press" data-r3f-new-event="' + esc(wkDatesWeekend(weekDates)) + '">+ Kèo mới</button>' +
              '</div>' +
            '</div>' +
            '<h3 class="r3f-keo-title">' + esc(chosenEv.title) + '</h3>' +
            '<p class="r3f-keo-sub">' + esc(formatDateKey(chosenEv.startDate)) + ' → ' + esc(formatDateKey(chosenEv.endDate)) + (chosenEv.note ? ' · ' + esc(chosenEv.note) : ' · Vote địa điểm · Chốt lịch chung') + '</p>' +
            '<div class="r3f-keo-chips">' + chipsHTML + '</div>' +
          '</section>'
        );
      }

      function wkDatesWeekend(weekDates) {
        return weekDates[5] || weekDates[0] || todayKey();
      }

      function renderWeekBookPageHTML(mondayKey) {
        var monDate = parseDateKey(mondayKey) || mondayOf(new Date());
        var normMonKey = dateKeyOf(mondayOf(monDate));
        var week = weekDatesOf(normMonKey);
        var weekMon = mondayOf(monDate);
        var me = currentUserPerson();
        var meId = me ? me.id : null;

        var html = '<div class="r3f-book-week-page"' + (!editable ? " inert" : "") + '>';

        html += '<section class="card board' + (quickPaint.on ? " is-painting" : "") + '" aria-label="Bảng lịch rảnh tuần ' + weekLabel(weekMon) + '">';
        html += '<div class="p2-week-head"><h2 class="board-week-title">Tuần ' + weekLabel(weekMon) + '</h2>' +
          '<div class="p2-week-controls">' +
            '<div class="p2-quick-inline" role="toolbar" aria-label="Công cụ điền lịch nhanh">' +
              '<button type="button" class="p2-tool-btn' + (quickPaint.on ? " is-on" : "") + '" data-action="toggle-paint" aria-pressed="' + (quickPaint.on ? "true" : "false") + '">' +
                '<span class="p2-switch-dot" aria-hidden="true"></span>' +
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.6 3.6 5.8 5.8L8.2 21.6H2.4v-5.8L14.6 3.6Z"/><path d="M12 6.2 17.8 12"/></svg>' +
                'Tô nhanh' + (quickPaint.on ? ": Bật" : "") + '</button>' +
              '<button type="button" class="p2-tool-btn" data-action="copy-prev-week" data-week="' + normMonKey + '" title="Chép lịch rảnh tuần trước">' +
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="3"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
                'Chép tuần trước</button>' +
            '</div>' +
            '<div class="p2-week-nav">' +
              '<button type="button" class="p2-wk-btn" data-r3f-week-step="-1" aria-label="Lật về tuần trước">‹ Tuần trước</button>' +
              '<button type="button" class="p2-wk-btn is-today" data-r3f-week-step="today">Hôm nay</button>' +
              '<button type="button" class="p2-wk-btn" data-r3f-week-step="1" aria-label="Lật sang tuần sau">Tuần sau ›</button>' +
            '</div>' +
          '</div></div>';

        if (quickPaint.on) {
          html += '<div class="p2-brushes" role="radiogroup" aria-label="Chọn cọ tô">' +
            '<span class="p2-brushes-hint">Chọn cọ:</span>' +
            P2_BRUSHES.map(function (b) {
              var label = b || "Tẩy xoá";
              var sel = quickPaint.brush === b;
              return '<button type="button" class="p2-brush' + (sel ? " is-selected" : "") + '" data-action="pick-brush" data-brush="' + esc(b) + '" role="radio" aria-checked="' + (sel ? "true" : "false") + '">' + esc(label) + '</button>';
            }).join("") +
          '</div>';
        }

        if (state.people.length === 0) {
          html += '<div class="empty-box" style="margin-top:0"><p class="big">Chưa có ai trong bảng</p><p>Thêm người đầu tiên để bắt đầu điền lịch.</p></div>';
        } else {
          html += '<div class="board-desktop"><table class="grid"><thead><tr><th class="name-col">Tên</th>';
          week.forEach(function (dk) {
            var dd = parseDateKey(dk);
            html += "<th>" + DAYS[(dd.getDay() + 6) % 7] + '<span class="th-date">' + dd.getDate() + "/" + (dd.getMonth() + 1) + "</span></th>";
          });
          html += '<th class="budget-col">Tiền</th></tr></thead><tbody>';
          state.people.forEach(function (person, idx) {
            var budget = budgetOf(person.id, normMonKey);
            var isMe = meId != null && person.id === meId;
            var pRowHTML = '<div class="person-row">' +
              '<button type="button" class="avatar-btn press" data-action="avatar" data-id="' + person.id + '" aria-label="Đổi ảnh của ' + esc(person.name) + '" title="Đổi ảnh">' + avatarHTML(person, idx, "avatar-44") + "</button>" +
              '<span class="person-name">' + esc(person.name) + (isMe ? '<span class="gate-me-badge">Bạn</span>' : '') + "</span></div>";
            html += '<tr class="' + (isMe ? "gate-me-row" : "") + '">';
            html += '<td><div class="person-cell">' + pRowHTML + "</div></td>";
            week.forEach(function (dk) { html += "<td>" + dayCellHTML(person, idx, dk, false) + "</td>"; });
            html += "<td>" + (budget != null
              ? '<button type="button" class="budget-btn filled press" data-action="budget" data-week="' + normMonKey + '" data-id="' + person.id + '" aria-label="Tiền của ' + esc(person.name) + '">' + formatMoney(budget) + "</button>"
              : '<button type="button" class="budget-btn unfilled press" data-action="budget" data-week="' + normMonKey + '" data-id="' + person.id + '" aria-label="Tiền của ' + esc(person.name) + '">+ Điền</button>') + "</td>";
            html += "</tr>";
          });
          html += "</tbody></table></div>";

          html += '<div class="board-mobile">';
          state.people.forEach(function (person, idx) {
            var budget = budgetOf(person.id, normMonKey);
            var isMe = meId != null && person.id === meId;
            var pRowHTML = '<div class="person-row">' +
              '<button type="button" class="avatar-btn press" data-action="avatar" data-id="' + person.id + '" aria-label="Đổi ảnh của ' + esc(person.name) + '" title="Đổi ảnh">' + avatarHTML(person, idx, "avatar-44") + "</button>" +
              '<span class="person-name">' + esc(person.name) + (isMe ? '<span class="gate-me-badge">Bạn</span>' : '') + "</span></div>";
            html += '<div class="person-block' + (isMe ? " gate-me-row" : "") + '">' + pRowHTML;
            html += '<div class="week-grid">';
            week.forEach(function (dk) {
              var dd = parseDateKey(dk);
              html += '<span class="day-head">' + DAYS_SHORT[(dd.getDay() + 6) % 7] + "<br>" + dd.getDate() + "/" + (dd.getMonth() + 1) + "</span>";
            });
            week.forEach(function (dk) { html += dayCellHTML(person, idx, dk, true); });
            html += "</div>";
            html += '<button type="button" class="budget-btn-row press ' + (budget != null ? "filled" : "unfilled") + '" data-action="budget" data-week="' + normMonKey + '" data-id="' + person.id + '" aria-label="Tiền của ' + esc(person.name) + '"><span>Tiền</span><span>' + (budget != null ? formatMoney(budget) : "+ Điền") + "</span></button>";
            html += "</div>";
          });
          html += "</div>";
        }
        html += '<button type="button" class="add-person-btn press" data-action="add-person">+ Thêm người</button>';
        html += "</section>";

        /* 3. Phần Kèo đi chơi cuối tuần cả hội ở dưới có sẵn của trang sách (như Ảnh 3) */
        html += renderBookKeoCardHTML(week);
        html += "</div>";
        return html;
      }

      document.addEventListener("click", function (e) {
        var newEvBtn = e.target && e.target.closest ? e.target.closest("[data-r3f-new-event]") : null;
        if (newEvBtn) {
          var defDate = newEvBtn.getAttribute("data-r3f-new-event") || todayKey();
          openEventDialog({ startDate: defDate, endDate: defDate });
          return;
        }
        var openEvBtn = e.target && e.target.closest ? e.target.closest("[data-r3f-open-ev]") : null;
        if (openEvBtn) {
          openBookEventDetailDialog(Number(openEvBtn.getAttribute("data-r3f-open-ev") || 0));
        }
      });

      window.__calendarBookBridge = {
        getActiveMonth: function () { return state.activeMonth || todayKey().slice(0, 7); },
        getMonthWeeks: function (mk) { return getMonthWeeksList(mk); },
        getSelectedMonday: function () { return activeWeekKey() || dateKeyOf(mondayOf(new Date())); },
        syncActiveWeek: function (mondayKey) {
          if (!mondayKey) return;
          var mk = state.activeMonth || mondayKey.slice(0, 7);
          var wk = weekDatesOf(mondayKey);
          var matchInActive = wk.find(function (d) { return d.slice(0, 7) === mk; });
          var targetDay = matchInActive || wk[3] || mondayKey;
          var targetMk = targetDay.slice(0, 7);
          if (state.months.indexOf(targetMk) === -1) {
            state.months.push(targetMk);
            state.months.sort();
          }
          state.activeMonth = targetMk;
          calViewMonth = targetMk;
          selectedDay = targetDay;
          calPeekDay = null;
          // Week navigation in the WebGL book does not need another copy
          // of the month grid and summaries in the hidden fallback.
          document.dispatchEvent(new CustomEvent("app:calendarbook"));
        },
        shiftMonthAndGetWeeks: function (dir) {
          var cur = state.activeMonth || todayKey().slice(0, 7);
          var nextMk = monthKeyOffset(cur, dir);
          if (state.months.indexOf(nextMk) === -1) {
            state.months.push(nextMk);
            state.months.sort();
          }
          state.activeMonth = nextMk;
          calViewMonth = nextMk;
          selectedDay = defaultDayFor(nextMk);
          calPeekDay = null;
          renderBoard();
          return getMonthWeeksList(nextMk);
        },
        goTodayAndGetState: function () {
          var tKey = todayKey();
          var mk = tKey.slice(0, 7);
          if (state.months.indexOf(mk) === -1) {
            state.months.push(mk);
            state.months.sort();
          }
          state.activeMonth = mk;
          calViewMonth = mk;
          selectedDay = tKey;
          calPeekDay = null;
          renderBoard();
          return { monthKey: mk, weeks: getMonthWeeksList(mk), mondayKey: dateKeyOf(mondayOf(parseDateKey(tKey))) };
        },
        renderWeekPageHTML: renderWeekBookPageHTML
      };

      /* Cầu nối chung cho members.js & gallery.js (photoMeta, reactions, member profiles) */
      window.__appBridge = {
        getPeople: function () { return state.people; },
        personById: function (id) { return personById(id); },
        colorFor: function (person, idx) { return colorFor(person, idx); },
        currentUser: function () { return currentUserPerson(); },
        getPhotoMeta: function () {
          if (!state.photoMeta || typeof state.photoMeta !== "object") state.photoMeta = {};
          return state.photoMeta;
        },
        setPhotoMetaItem: function (fileId, patch) {
          if (!fileId) return;
          if (!state.photoMeta || typeof state.photoMeta !== "object") state.photoMeta = {};
          var prev = state.photoMeta[fileId] || { caption: "", category: "group", memberTags: [], reactions: {} };
          Object.keys(patch).forEach(function (k) { prev[k] = patch[k]; });
          state.photoMeta[fileId] = prev;
          scheduleSave();
        },
        togglePhotoReaction: function (fileId, emoji) {
          if (!fileId) return;
          if (!state.photoMeta || typeof state.photoMeta !== "object") state.photoMeta = {};
          var me = currentUserPerson();
          var uid2 = me ? me.id : (state.people.length ? state.people[0].id : 0);
          if (!uid2) return;
          var item = state.photoMeta[fileId] || { caption: "", category: "group", memberTags: [], reactions: {} };
          if (!item.reactions || typeof item.reactions !== "object") item.reactions = {};
          var arr = Array.isArray(item.reactions[emoji]) ? item.reactions[emoji] : [];
          var ix = arr.indexOf(uid2);
          if (ix >= 0) arr.splice(ix, 1);
          else arr.push(uid2);
          item.reactions[emoji] = arr;
          state.photoMeta[fileId] = item;
          scheduleSave();
        },
        openAvatarDialog: function (p, idx) { openAvatarDialog(p, idx); },
        openPersonDialog: function (mode, p) { openPersonDialog(mode, p); },
        toast: function (msg) { p2Toast(msg); }
      };

      /* Làm mới widget Polaroid khi Drive tải xong ảnh (đã bỏ widget nên không cần vẽ lại) */

      /* ---------------- Splash / màn hình giới thiệu ----------------
         Màn chào chỉ hiện 1 lần khi vào web: bấm "Vào trang chính" là
         ghi sessionStorage "splash-seen", các lần tải lại / chuyển qua lại
         giữa 2 trang trong cùng phiên thì bỏ qua (xem script ngay sau #splash). Nút "Vào trang chính" làm mờ dần rồi gỡ khỏi DOM.
         Trang chính vẫn tải và đồng bộ bình thường ở nền trong lúc
         màn chào đang hiện. Nền màn chào lấy theo nền chung hiện tại
         (ảnh nhóm mặc định, ảnh tải lên, hoặc màu pastel). */
      function syncSplashBackground() {
        var splashImg = document.getElementById("splash-bg-img");
        var splash = document.getElementById("splash");
        if (!splashImg || !splash) return;
        var wrap = document.querySelector(".bg-wrap");
        var img = wrap && wrap.querySelector("img");
        if (img && img.style.display !== "none" && img.getAttribute("src")) {
          splashImg.src = img.getAttribute("src");
          splashImg.style.display = "";
          splash.style.background = "";
        } else if (wrap && wrap.style.background) {
          splashImg.style.display = "none";
          splash.style.background = wrap.style.background;
        }
      }
      function enterMain() {
        var splash = document.getElementById("splash");
        if (!splash || splash.classList.contains("is-hidden")) return;
        try { window.sessionStorage.setItem("splash-seen", "1"); } catch (e) {}
        splash.classList.add("is-hidden");
        document.body.classList.add("entered");
        document.dispatchEvent(new Event('app:entered'));
        document.body.style.overflow = "";
        /* Màn chào trượt xong (~1,2s) thì bỏ mặt nạ của tiêu đề để chữ nổi theo chuột không bị cắt. */
        setTimeout(function () { var t = document.querySelector("h1.title"); if (t) t.classList.add("lx-unmasked"); }, 1200);
        setTimeout(function () { if (splash.parentNode) splash.parentNode.removeChild(splash); }, 460);
      }
      var enterBtn = document.getElementById("enter-main-btn");
      if (enterBtn) enterBtn.addEventListener("click", enterMain);

      /* Chữ nổi lên theo chuột — Lucian UX/UI Prompt #205 (Rippling letter logo), MIT.
         Chữ nào gần con trỏ thì bay lên (lò xo riêng từng chữ), chữ kế bên bay ít
         hơn theo đường cong Gauss, màu nở dần sang tím khi bay cao. Áp cho tiêu đề
         chính + tiêu đề "Sự kiện lớn đi chơi" (các tiêu đề trong bảng vẽ lại mỗi
         lần bấm nên chưa áp). Bỏ nút "Send a wave" và thanh trượt của bản gốc. */
      (function () {
        var rm = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
        if (rm || !matchMedia('(min-width:768px) and (hover:hover) and (pointer:fine)').matches) return;
        var SIG = 34;
        function splitLetters(el) {
          var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
          var nodes = [];
          while (walker.nextNode()) nodes.push(walker.currentNode);
          var letters = [];
          nodes.forEach(function (node) {
            var text = node.nodeValue;
            if (!text) return;
            var inAccent = false, p = node.parentNode;
            while (p && p !== el) {
              if (p.classList && (p.classList.contains("accent") || p.classList.contains("title-accent") || p.classList.contains("marked"))) { inAccent = true; break; }
              if (el.classList && el.classList.contains("splash-title") && p.parentNode === el && p.tagName === "SPAN") { inAccent = true; break; }
              p = p.parentNode;
            }
            var parts = (window.Intl && Intl.Segmenter)
              ? Array.from(new Intl.Segmenter("vi", { granularity: "grapheme" }).segment(text), function (s) { return s.segment; })
              : Array.from(text);
            var frag = document.createDocumentFragment();
            parts.forEach(function (ch) {
              if (ch.trim() === "") { frag.appendChild(document.createTextNode(ch)); return; }
              var s = document.createElement("span");
              s.className = "u205-l" + (inAccent ? " in-accent" : "");
              s.textContent = ch;
              frag.appendChild(s);
              letters.push(s);
            });
            node.parentNode.replaceChild(frag, node);
          });
          return letters;
        }
        function ripple(el) {
          var spans = splitLetters(el);
          if (!spans.length) return;
          var fs = parseFloat(window.getComputedStyle(el).fontSize) || 24;
          var amp = Math.round(fs * 0.17);
          var L = spans.map(function (s) { return { el: s, x: 0, y0: 0, y: 0, v: 0 }; });
          var px = null, py = null, raf = 0;
          function measure() {
            var r = el.getBoundingClientRect();
            L.forEach(function (l) {
              var b = l.el.getBoundingClientRect();
              l.x = b.left + b.width / 2 - r.left;
              l.y0 = b.top + b.height / 2 - r.top;
            });
          }
          function g(d, s) { return Math.exp(-(d * d) / (2 * s * s)); }
          function tick() {
            raf = 0;
            if (!el.isConnected) return;
            var moving = false;
            L.forEach(function (l) {
              var tgt = 0;
              if (px != null) {
                var dy = py != null ? (l.y0 - py) : 0;
                var yFactor = py != null ? (Math.abs(dy) < fs * 0.72 ? 1 : 0) : 1;
                tgt -= amp * g(l.x - px, SIG) * yFactor;
              }
              l.v += (tgt - l.y) * 0.16;
              l.v *= 0.8;
              l.y += l.v;
              if (Math.abs(l.v) > 0.02 || Math.abs(tgt - l.y) > 0.05) moving = true;
              var t = Math.min(1, Math.max(0, -l.y / (amp * 1.5)));
              l.el.style.setProperty("--y", l.y.toFixed(2) + "px");
              l.el.style.setProperty("--sy", (1 + Math.max(-0.08, Math.min(0.14, -l.v * 0.02))).toFixed(3));
              l.el.style.setProperty("--t", t.toFixed(3));
            });
            if (moving) raf = requestAnimationFrame(tick);
          }
          function kick() { if (!raf) raf = requestAnimationFrame(tick); }
          function local(e) { var r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
          el.addEventListener('pointerenter', measure);
          el.addEventListener("pointermove", function (e) { var pt = local(e); px = pt.x; py = pt.y; kick(); });
          el.addEventListener("pointerleave", function () { px = null; py = null; kick(); });
        }
        var title = document.querySelector("h1.title");
        var evHead = document.querySelector(".events-head h2");
        var splashTitle = document.querySelector(".splash-title");
        if (title) ripple(title);
        if (evHead) ripple(evHead);
        if (splashTitle) ripple(splashTitle);
      })();
      /* Khoá cuộn trang chính trong lúc màn chào đang hiện; mở lại khi vào trang chính. */
      if (document.getElementById("splash")) document.body.style.overflow = "hidden";
      if (document.body.classList.contains("splash-skipped")) {
        setTimeout(function () { var t = document.querySelector("h1.title"); if (t) t.classList.add("lx-unmasked"); }, 400);
      }
      syncSplashBackground();

      setEditable(false);
      loadFromServer().then(function () {
        applyBackground();
        syncSplashBackground(); /* nền chung mới tải về cũng hiện lên màn chào */
        /* Đã biết nền đúng (mới nhất từ server) thì mới cho ảnh nền hiện ra,
           mờ dần vào — không còn cảnh nền cũ hiện trước rồi mới đổi nền mới. */
        document.body.classList.remove("bg-loading");
      });

