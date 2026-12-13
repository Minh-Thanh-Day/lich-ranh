
      /* Chu nhay theo chuot cho tieu de trang anh — Lucian UX/UI #205 (xem ghi chu CSS o tren). */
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
            while (p && p !== el) { if (p.classList && (p.classList.contains("accent") || p.classList.contains("title-accent"))) { inAccent = true; break; } p = p.parentNode; }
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
          var L = spans.map(function (s) { return { el: s, x: 0, y: 0, v: 0 }; });
          var px = null, raf = 0;
          function measure() {
            var r = el.getBoundingClientRect();
            L.forEach(function (l) {
              var b = l.el.getBoundingClientRect();
              l.x = b.left + b.width / 2 - r.left;
            });
          }
          function g(d, s) { return Math.exp(-(d * d) / (2 * s * s)); }
          function tick() {
            raf = 0;
            if (!el.isConnected) return;
            var moving = false;
            L.forEach(function (l) {
              var tgt = 0;
              if (px != null) tgt -= amp * g(l.x - px, SIG);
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
          function local(e) { var r = el.getBoundingClientRect(); return e.clientX - r.left; }
          el.addEventListener('pointerenter', measure);
          el.addEventListener("pointermove", function (e) { px = local(e); kick(); });
          el.addEventListener("pointerleave", function () { px = null; kick(); });
        }
        var title = document.querySelector("#view-photos h1");
        if (title) ripple(title);
      })();
    