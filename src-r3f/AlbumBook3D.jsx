import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import {
  createContactShadowTexture,
  createPaperEdgeTexture,
  createSimpleBackTexture,
  makeCanvasTexture,
  paintAlbumCoverCanvas
} from "./bookTextures.js";

const _vNormal = new THREE.Vector3();
const _vWorldPos = new THREE.Vector3();
const _vToCam = new THREE.Vector3();
const normalMatrix = new THREE.Matrix3();

function smoothRange(p, a, b) {
  if (p <= a) return 0;
  if (p >= b) return 1;
  const t = (p - a) / (b - a);
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function cleanDisplayCaption(item, idx) {
  if (!item) return "";
  if (item.caption && String(item.caption).trim()) return String(item.caption).trim();
  const base = String(item.title || "")
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .trim();
  if (
    !base ||
    /^[\d_\-.\s()]+$/.test(base) ||
    /^(img|dsc|vid|pxl|mvimg|screenshot|image|video|photo|received|att)[-_0-9a-z]*$/i.test(base) ||
    base.startsWith("IMG_") ||
    base.startsWith("VID_")
  ) {
    return item.video ? `Video kỷ niệm #${idx + 1}` : `Kỷ niệm hội Lăng nhăng #${idx + 1}`;
  }
  return base;
}

function PhotobookPageCard({ item, pageIndex, side, onOpenPhoto, onFlipDir }) {
  if (!item) {
    return (
      <div className={`r3f-photo-page r3f-photo-page--${side} is-end-page`}>
        <div className="r3f-photo-end-card">
          <span className="r3f-photo-end-star">✦ ♥ ✦</span>
          <strong>Hẹn chuyến đi tiếp theo!</strong>
          <p>Tải thêm ảnh hoặc video mới để nối dài cuốn photobook của cả hội nhé.</p>
          <button
            type="button"
            className="r3f-photo-action-pill"
            onClick={(e) => {
              e.stopPropagation();
              if (typeof window.__openAlbumModal === "function") window.__openAlbumModal("upload");
            }}
          >
            + Tải ảnh kỷ niệm lên
          </button>
        </div>
      </div>
    );
  }

  const label = cleanDisplayCaption(item, pageIndex);
  const pageNum = String(pageIndex + 1).padStart(2, "0");

  return (
    <div className={`r3f-photo-page r3f-photo-page--${side}`}>
      <div className="r3f-photo-page-top">
        <span className="r3f-photo-book-tag">✦ ALBUM HỘI LĂNG NHĂNG</span>
        <span className="r3f-photo-sticker">{pageIndex % 2 === 0 ? "★" : "♥"}</span>
      </div>

      <div
        className={`r3f-polaroid-frame ${item.video ? "is-video" : ""}`}
        role="button"
        tabIndex={0}
        aria-label={`Xem ${item.video ? "video" : "ảnh"} trang ${pageIndex + 1}: ${label}`}
        onClick={(e) => {
          e.stopPropagation();
          onOpenPhoto(pageIndex);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenPhoto(pageIndex);
          }
        }}
      >
        <span className="r3f-washi-tape" aria-hidden="true" />
        <div className="r3f-polaroid-media">
          <img
            className="r3f-polaroid-blur"
            src={item.thumb || item.src}
            alt=""
            decoding="async"
            draggable={false}
          />
          <img
            className="r3f-polaroid-img"
            src={item.src || item.thumb}
            alt={label}
            decoding="async"
            draggable={false}
            onError={(e) => {
              if (item.thumb && e.currentTarget.src !== item.thumb) {
                e.currentTarget.src = item.thumb;
              }
            }}
          />
          {item.video && (
            <span className="r3f-video-badge" aria-hidden="true">
              ▶ Video
            </span>
          )}
        </div>
        <div className="r3f-polaroid-caption">
          <strong>{label}</strong>
          <span>{item.place || "Kỷ niệm nhóm"}</span>
        </div>
      </div>

      <div className="r3f-photo-page-foot">
        {side === "left" ? (
          <>
            <button
              type="button"
              className="r3f-corner-flip-btn"
              onClick={(e) => {
                e.stopPropagation();
                onFlipDir(-1);
              }}
              title="Lật về trang trước"
            >
              ‹ Trang trước
            </button>
            <span className="r3f-page-no">Trang {pageNum}</span>
          </>
        ) : (
          <>
            <span className="r3f-page-no">Trang {pageNum}</span>
            <button
              type="button"
              className="r3f-corner-flip-btn"
              onClick={(e) => {
                e.stopPropagation();
                onFlipDir(1);
              }}
              title="Lật sang trang sau"
            >
              Trang sau ›
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function AlbumBook3D({ scrollStore, isMobile, onHudChange }) {
  const { camera, size } = useThree();

  const pageW = isMobile ? 2.16 : 2.50;
  const pageH = isMobile ? 3.04 : 3.10;
  const pixelW = isMobile ? 340 : 500;
  const pixelH = isMobile ? 478 : 620;
  const distanceFactor = (pageW / pixelW) * 400;

  const coverW = pageW + 0.10;
  const coverH = pageH + 0.12;
  const coverThick = 0.055;
  const blockThick = 0.17;
  const perSpread = isMobile ? 1 : 2;

  const [items, setItems] = useState(() =>
    typeof window.__getBookItems === "function" ? window.__getBookItems() : []
  );
  const [summaryText, setSummaryText] = useState("");
  const [spreadStart, setSpreadStart] = useState(0);
  const [manualCoverClosed, setCoverClosed] = useState(true);
  // A deliberate cover action takes priority until the next approach.
  const coverOverride = useRef(null);
  const setManualCoverClosed = useCallback((closed) => {
    coverOverride.current = closed;
    setCoverClosed(closed);
  }, []);
  const coverSurface = useRef(null);
  const coverArt = useRef(null);

  /* Trạng thái tờ trang 3D đang lật trực tiếp trên cuốn sách R3F */
  const [flipUI, setFlipUI] = useState(null);
  const flipAnimRef = useRef(null);
  const dragRef = useRef(null);

  const outerRef = useRef(null);
  const bookGroupRef = useRef(null);
  const frontPivotRef = useRef(null);
  const spinePivotRef = useRef(null);
  const leftBlockRef = useRef(null);
  const rightBlockRef = useRef(null);
  const shadowRef = useRef(null);
  const flipPivotRef = useRef(null);

  const leftAnchorRef = useRef(null);
  const rightAnchorRef = useRef(null);
  const flipFrontAnchorRef = useRef(null);
  const flipBackAnchorRef = useRef(null);

  const leftDomRef = useRef(null);
  const rightDomRef = useRef(null);
  const flipFrontDomRef = useRef(null);
  const flipBackDomRef = useRef(null);

  const openAmtRef = useRef(0);
  const activeInStageRef = useRef(false);

  const coverCanvasObj = useMemo(
    () =>
      makeCanvasTexture(1152, 1404, (ctx, w, h) => {
        paintAlbumCoverCanvas(ctx, w, h, "Kỷ niệm cả hội trên Google Drive");
      }),
    []
  );

  const textures = useMemo(() => {
    return {
      frontCover: coverCanvasObj.tex,
      backCover: createSimpleBackTexture("#bba4f9", "#9477ea"),
      paperEdge: createPaperEdgeTexture(),
      shadow: createContactShadowTexture()
    };
  }, [coverCanvasObj]);

  /* Cập nhật danh sách ảnh/video thật từ Google Drive ngay khi gallery.js tải hoặc upload mới */
  useEffect(() => {
    function syncFromGallery(e) {
      const nextItems =
        (e && e.detail && e.detail.items) ||
        (typeof window.__getBookItems === "function" ? window.__getBookItems() : []);
      const nextSummary =
        (e && e.detail && e.detail.countText) ||
        (document.getElementById("countLabel")?.textContent || "");
      setItems(nextItems);
      setSummaryText(nextSummary);
    }
    syncFromGallery();
    document.addEventListener("app:bookitems", syncFromGallery);
    return () => document.removeEventListener("app:bookitems", syncFromGallery);
  }, []);

  // Keep Drive images in the DOM: cross-origin thumbnails cannot always
  // be uploaded to a WebGL texture. Sorting a copy preserves page order.
  const coverPhotos = useMemo(() => items
    .filter(it => !it.video && !it.sample && (it.thumb || it.src))
    .sort((a,b) => (Date.parse(b.createdTime) || 0) - (Date.parse(a.createdTime) || 0))
    .slice(0,2), [items]);

  useEffect(() => {
    const label =
      summaryText ||
      (items.length && !items[0]?.sample
        ? `${items.length} kỷ niệm đã lưu trên Google Drive`
        : "Kỷ niệm cả hội trên Google Drive");
    const defs = document.getElementById("mascot")?.closest("defs");
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="660" height="480" viewBox="0 0 330 240">' +
      defs?.outerHTML + '<use href="#mascot"/></svg>';
    const art = [];
    let active = true;
    function draw() {
      if (!active) return;
      const {ctx,canvas,tex} = coverCanvasObj;
      paintAlbumCoverCanvas(ctx,canvas.width,canvas.height,label,art);
      tex.needsUpdate = true;
      scrollStore.current.invalidate?.();
    }
    const img = new Image();
    img.onload = () => { art[0] = img; draw(); };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    document.fonts.ready.then(draw);
    return () => { active = false; };
  }, [items, summaryText, coverCanvasObj, scrollStore]);

  /* Giữ chỉ số trang chẵn đẹp khi xoay ngang/dọc */
  useEffect(() => {
    setSpreadStart((prev) => Math.max(0, prev - (prev % perSpread)));
  }, [perSpread]);

  const totalSpreads = Math.max(1, Math.ceil(items.length / perSpread));

  const startFlipTo = useCallback(
    (targetStart, explicitDir) => {
      if (!items.length) return;
      const cleanTarget = Math.max(
        0,
        Math.min((totalSpreads - 1) * perSpread, targetStart - (targetStart % perSpread))
      );
      if (manualCoverClosed) {
        setManualCoverClosed(false);
        setSpreadStart(cleanTarget);
        return;
      }
      if (cleanTarget === spreadStart && !flipAnimRef.current) return;

      const curBase = flipAnimRef.current ? flipAnimRef.current.toStart : spreadStart;
      if (cleanTarget === curBase) return;

      const dir = explicitDir || (cleanTarget > curBase ? 1 : -1);
      if (flipAnimRef.current) {
        setSpreadStart(curBase);
      }

      const nextFlip = {
        dir,
        fromStart: curBase,
        toStart: cleanTarget,
        t: 0,
        targetT: 1,
        dragging: false,
        speed: 2.35
      };
      flipAnimRef.current = nextFlip;
      setFlipUI({
        dir,
        fromStart: curBase,
        toStart: cleanTarget
      });
    },
    [items.length, manualCoverClosed, perSpread, spreadStart, totalSpreads]
  );

  const stepFlip = useCallback(
    (dir) => {
      if (manualCoverClosed) {
        if (dir > 0) setManualCoverClosed(false);
        return;
      }
      if (!items.length) return;
      const curBase = flipAnimRef.current ? flipAnimRef.current.toStart : spreadStart;
      const curIdx = Math.floor(curBase / perSpread);
      if (dir < 0 && curIdx <= 0) {
        setManualCoverClosed(true);
        return;
      }
      if (dir > 0 && curIdx >= totalSpreads - 1) {
        startFlipTo(0, 1);
        return;
      }
      startFlipTo((curIdx + dir) * perSpread, dir);
    },
    [items.length, manualCoverClosed, perSpread, spreadStart, startFlipTo, totalSpreads]
  );

  const openPhotoAt = useCallback((idx) => {
    if (dragRef.current && dragRef.current.moved) return;
    if (typeof window.__openBookItem === "function") {
      window.__openBookItem(idx);
    }
  }, []);

  /* Cho phép thanh HUD bên ngoài và phím mũi tên điều khiển lật trang 3D trực tiếp */
  useEffect(() => {
    window.__r3fAlbumApi = {
      prev: () => stepFlip(-1),
      next: () => stepFlip(1),
      goTo: (idx) => {
        if (idx < 0) {
          setManualCoverClosed(true);
        } else {
          startFlipTo(idx);
        }
      }
    };

    function onKeyDown(e) {
      if (!activeInStageRef.current) return;
      const lb = document.getElementById("lightbox");
      if (lb && !lb.hidden) return;
      if (document.querySelector(".backdrop, .r3f-photo-modal.is-open")) return;
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        (e.target && e.target.closest && e.target.closest("input,select,textarea,[contenteditable]"))
      ) {
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        stepFlip(e.key === "ArrowLeft" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [startFlipTo, stepFlip]);

  /* Báo trạng thái trang hiện tại ra thanh công cụ nổi bên dưới cuốn sách 3D */
  useEffect(() => {
    scrollStore.current.invalidate?.();
    if (typeof onHudChange === "function") {
      const activeStart = flipUI ? flipUI.toStart : spreadStart;
      onHudChange({
        items,
        summaryText,
        spreadStart: activeStart,
        perSpread,
        onCover: manualCoverClosed
      });
    }
  }, [items, summaryText, spreadStart, flipUI, perSpread, manualCoverClosed, onHudChange, scrollStore]);

  /* Hỗ trợ kéo/vuốt tay trực tiếp trên trang sách 3D để lật trang bám ngón 1:1 */
  useEffect(() => {
    function onPointerMove(e) {
      const d = dragRef.current;
      if (!d || d.released || d.id !== e.pointerId) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (!d.started) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          dragRef.current = null;
          return;
        }
        const dir = dx < 0 ? 1 : -1;
        if (d.cover && dir < 0) {
          dragRef.current = null;
          return;
        }
        d.surface.setPointerCapture(e.pointerId);
        d.started = true;
        d.moved = true;
        d.dir = dir;
      }
      if (d.cover) {
        d.progress = THREE.MathUtils.clamp(-dx / d.span, 0, 1);
        scrollStore.current.invalidate?.();
        return;
      }
      if (!flipAnimRef.current?.dragging) {
        const dir = d.dir;
        const curIdx = Math.floor(spreadStart / perSpread);
        if (dir < 0 && curIdx === 0) {
          setManualCoverClosed(true);
          dragRef.current = null;
          return;
        }
        const nextIdx = (curIdx + dir + totalSpreads) % totalSpreads;
        const nextFlip = {
          dir,
          fromStart: spreadStart,
          toStart: nextIdx * perSpread,
          t: 0,
          targetT: 0,
          dragging: true,
          speed: 2.6
        };
        flipAnimRef.current = nextFlip;
        setFlipUI({
          dir,
          fromStart: spreadStart,
          toStart: nextIdx * perSpread
        });
      }
      if (flipAnimRef.current && flipAnimRef.current.dragging) {
        const spanPx = d.span;
        const prog = Math.max(0.01, Math.min(0.99, (-dx * d.dir) / spanPx));
        flipAnimRef.current.t = prog;
        scrollStore.current.invalidate?.();
      }
    }

    function onPointerUp(e) {
      const d = dragRef.current;
      if (!d || (e.type !== "blur" && d.id !== e.pointerId)) return;
      if (d.cover) {
        dragRef.current = null;
        const quickSwipe = e.timeStamp - d.startTime < 260 && d.progress > .15;
        if (e.type === "pointerup" && (d.progress > .32 || quickSwipe)) {
          setManualCoverClosed(false);
        }
        scrollStore.current.invalidate?.();
        return;
      }
      // Keep click suppression through pointerup without starting another drag.
      d.released = true;
      setTimeout(() => {
        if (dragRef.current === d) dragRef.current = null;
      }, 40);
      const fa = flipAnimRef.current;
      if (fa && fa.dragging) {
        fa.dragging = false;
        // Invert smoothstep so release starts at the exact dragged angle.
        fa.t = .5 - Math.sin(Math.asin(1 - 2 * fa.t) / 3);
        const commit = e.type === "pointerup" && fa.t > 0.24;
        fa.targetT = commit ? 1 : 0;
        fa.commit = commit;
        fa.speed = 3.1;
        scrollStore.current.invalidate?.();
      }
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("blur", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("blur", onPointerUp);
    };
  }, [isMobile, manualCoverClosed, perSpread, spreadStart, totalSpreads]);

  const beginPointerDrag = (e) => {
    if (!e.isPrimary || (e.button != null && e.button !== 0)) return;
    if (flipAnimRef.current) return;
    const cover = e.currentTarget === coverSurface.current;
    if (cover) e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      cover, progress: 0, startTime: e.timeStamp,
      surface: e.currentTarget,
      span: Math.max(1,e.currentTarget.getBoundingClientRect().width * .82),
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      started: false,
      moved: false,
      dir: 0
    };
  };

  useFrame(({gl, invalidate}, delta) => {
    const outer = outerRef.current;
    const bookGrp = bookGroupRef.current;
    const frontPivot = frontPivotRef.current;
    const spinePivot = spinePivotRef.current;
    if (!outer || !bookGrp || !frontPivot || !spinePivot) return;

    const p = scrollStore.current.album;
    gl.shadowMap.autoUpdate = p > 0.01 && p < 1;
    // Let the cover settle before opening it with the next stretch of scroll.
    const enterP = smoothRange(p, 0.01, 0.22);
    const exitP = smoothRange(p, 0.78, 1.0);
    const draggingCover = dragRef.current?.cover && dragRef.current.started;
    if (p <= .22 && !draggingCover) coverOverride.current = null;
    const scrollOpen = smoothRange(p, .31, .49);
    const auto = coverOverride.current === null;
    const closed = auto ? scrollOpen < .5 : coverOverride.current;
    if (!draggingCover && closed !== manualCoverClosed) setCoverClosed(closed);
    const desiredOpen = draggingCover ? dragRef.current.progress :
      (auto ? scrollOpen : closed ? 0 : enterP) * (1 - exitP * .25);
    delta = delta > .1 ? 1/60 : Math.min(delta, 0.05);
    const damp = 1 - Math.exp(-delta * (draggingCover ? 32 : 13));
    openAmtRef.current = lerp(openAmtRef.current, desiredOpen, damp);
    const openAmt = openAmtRef.current;

    const visibleBook = p > 0.01 && exitP < 0.995;
    activeInStageRef.current = p > 0.22 && exitP < 0.45;
    if (coverSurface.current) {
      coverSurface.current.hidden = !activeInStageRef.current || !manualCoverClosed;
    }
    outer.visible = visibleBook;
    if (coverArt.current) coverArt.current.hidden = !visibleBook || openAmt > (isMobile ? .25 : .51);

    if (!visibleBook) {
      if (leftDomRef.current) leftDomRef.current.style.display = "none";
      if (rightDomRef.current) rightDomRef.current.style.display = "none";
      if (flipFrontDomRef.current) flipFrontDomRef.current.style.display = "none";
      if (flipBackDomRef.current) flipBackDomRef.current.style.display = "none";
      return;
    }

    /* Cập nhật tiến độ lật trang 3D tương tác */
    const fa = flipAnimRef.current;
    if ((fa && !fa.dragging) || Math.abs(desiredOpen-openAmt) > 0.0001) invalidate();
    if (fa && !fa.dragging) {
      const target = fa.targetT == null ? 1 : fa.targetT;
      const step = delta * (fa.speed || 2.4);
      if (Math.abs(target - fa.t) <= step) {
        fa.t = target;
        const committed = target > 0.5;
        const nextSpread = committed ? fa.toStart : fa.fromStart;
        flipAnimRef.current = null;
        setSpreadStart(nextSpread);
        setFlipUI(null);
      } else {
        /* Đường cong mượt ease-out kết hợp cơ học giấy */
        fa.t += Math.sign(target - fa.t) * step * (0.65 + 0.75 * Math.sin(fa.t * Math.PI));
        fa.t = Math.max(0, Math.min(1, fa.t));
      }
    }

    const vFovRad = (camera.fov * Math.PI) / 180;
    const visH = 2 * Math.tan(vFovRad * 0.5) * camera.position.z;
    const visW = visH * (size.width / Math.max(1, size.height));

    let fitScale = 1;
    let offsetX = 0;
    if (isMobile) {
      const fitW = (visW * 0.92) / (pageW + 0.16);
      const heightLimit = Math.min(.68, Math.max(.42, 1-290/size.height));
      const fitH = (visH * heightLimit) / (pageH + 0.18);
      fitScale = Math.min(1.05, fitW, fitH);
      bookGrp.position.x = -pageW * 0.5;
    } else {
      const hasLeftDock = size.width >= 1024;
      offsetX = hasLeftDock ? Math.min(0.22, visW * 0.03) : 0;
      const fitW = (visW * (hasLeftDock ? 0.84 : 0.92)) / (pageW * 2 + 0.24);
      const fitH = (visH * (hasLeftDock ? 0.76 : 0.70)) / (pageH + 0.20);
      const openScale = Math.min(1.06, fitW, fitH);
      fitScale = lerp(openScale * 0.84, openScale, Math.max(enterP * 0.5, openAmt));
      bookGrp.position.x = -coverW * 0.5 * (1 - openAmt);
    }

    const enterY = lerp(isMobile ? -1.45 : -1.55, isMobile ? 0.06 : 0.04, enterP);
    const posY = enterY + exitP * (visH * 0.9);
    const posZ = lerp(-1.15, 0.0, enterP) - exitP * 0.55;

    const flatReading = smoothRange(p, 0.28, 0.44) * (1 - exitP);
    const rotX = lerp(0.24, 0.0, flatReading) + exitP * 0.16;
    const rotY = lerp(-0.38, 0.0, flatReading) + exitP * 0.14;
    const rotZ = lerp(0.065, 0.0, flatReading);

    outer.position.set(offsetX, posY, posZ);
    outer.rotation.set(rotX, rotY, rotZ);
    outer.scale.setScalar(fitScale);

    const maxOpenAngle = isMobile ? Math.PI * 1.98 : Math.PI * 0.985;
    frontPivot.rotation.y = -openAmt * maxOpenAngle;
    if (isMobile) {
      frontPivot.position.z = -openAmt * (blockThick + coverThick * 1.5);
    } else {
      frontPivot.position.z = 0;
    }
    spinePivot.rotation.y = -openAmt * Math.PI * 0.48;

    if (leftBlockRef.current) {
      leftBlockRef.current.visible = !isMobile && openAmt > 0.46;
      leftBlockRef.current.scale.z = 0.2 + openAmt * 0.8;
    }
    if (shadowRef.current) {
      shadowRef.current.scale.x = isMobile ? 0.56 : 0.54 + openAmt * 0.48;
      shadowRef.current.position.x = isMobile ? 0 : -coverW * 0.5 * (1 - openAmt);
    }

    /* Xoay tờ lá sách 3D đang lật (dir = +1: từ phải 0 sang trái -180°; dir = -1: từ trái -180° về phải 0°) */
    const curFlip = flipAnimRef.current;
    if (flipPivotRef.current) {
      if (curFlip && openAmt > 0.3) {
        flipPivotRef.current.visible = true;
        const rawProg = curFlip.t;
        const eased = curFlip.dragging
          ? rawProg
          : rawProg * rawProg * (3 - 2 * rawProg);
        const rightToLeftFrac = curFlip.dir === 1 ? eased : 1 - eased;
        const maxLeafAngle = isMobile ? Math.PI / 2 : maxOpenAngle;
        flipPivotRef.current.rotation.y = -rightToLeftFrac * maxLeafAngle;
      } else {
        flipPivotRef.current.visible = false;
      }
    }

    const interactiveNow = !manualCoverClosed && openAmt > 0.5 && exitP < 0.45;

    /* Kiểm tra hướng mặt trước/sau & cắt che phủ chuẩn xác cho 4 mặt trang HTML 3D */
    function updateFaceVisibility(anchorRef, domRef, minOpen = 0.05) {
      if (!domRef.current || !anchorRef.current) return false;
      if (openAmt < minOpen) {
        domRef.current.style.display = "none";
        return false;
      }
      anchorRef.current.updateWorldMatrix(true, false);
      normalMatrix.getNormalMatrix(anchorRef.current.matrixWorld);
      anchorRef.current.getWorldPosition(_vWorldPos);
      _vNormal.set(0, 0, 1).applyNormalMatrix(normalMatrix);
      _vToCam.subVectors(camera.position, _vWorldPos).normalize();
      const dot = _vNormal.dot(_vToCam);
      if (dot <= 0.003) {
        domRef.current.style.display = "none";
        return false;
      }
      domRef.current.style.display = "block";
      domRef.current.style.pointerEvents = interactiveNow && !curFlip ? "auto" : "none";
      return true;
    }

    /* 1. Trang nền Trái (Desktop 2 trang) */
    if (!isMobile) updateFaceVisibility(leftAnchorRef, leftDomRef, 0.45);

    /* 2. Trang nền Phải */
    if (updateFaceVisibility(rightAnchorRef, rightDomRef, 0.04)) {
      const coverTheta = openAmt * maxOpenAngle;
      const coverCos = coverTheta < Math.PI * 0.5 ? Math.cos(coverTheta) * 1.04 : 0;
      const clipLeft = Math.max(0, Math.min(100, coverCos * 100));
      rightDomRef.current.style.clipPath =
        clipLeft > 0.8 ? `inset(0 0 0 ${clipLeft.toFixed(1)}%)` : "none";
    }

    /* 3. Hai mặt của Tờ Giấy 3D Đang Lật */
    if (curFlip) {
      updateFaceVisibility(flipFrontAnchorRef, flipFrontDomRef, 0.3);
      if (!isMobile) {
        updateFaceVisibility(flipBackAnchorRef, flipBackDomRef, 0.3);
      } else if (flipBackDomRef.current) {
        flipBackDomRef.current.style.display = "none";
      }
    } else {
      if (flipFrontDomRef.current) flipFrontDomRef.current.style.display = "none";
      if (flipBackDomRef.current) flipBackDomRef.current.style.display = "none";
    }
  });

  /* Tính đúng ảnh nào nằm trên trang nền Trái, trang nền Phải, mặt Trước & mặt Sau của tờ đang lật */
  let baseLeftIdx = spreadStart;
  let baseRightIdx = isMobile ? spreadStart : spreadStart + 1;
  let leafFrontIdx = baseRightIdx;
  let leafBackIdx = baseLeftIdx;

  if (flipUI) {
    if (isMobile) {
      if (flipUI.dir === 1) {
        /* Lật tới trên mobile: tờ trên là ảnh cũ (fromStart), tờ dưới lộ ra là ảnh mới (toStart) */
        leafFrontIdx = flipUI.fromStart;
        baseRightIdx = flipUI.toStart;
      } else {
        /* Lật lùi trên mobile: tờ kéo từ trái về phải là ảnh mới (toStart), tờ dưới là ảnh cũ (fromStart) */
        leafFrontIdx = flipUI.toStart;
        baseRightIdx = flipUI.fromStart;
      }
    } else if (flipUI.dir === 1) {
      /* Lật sang trang sau (2 trang): nền trái = cũ trái, nền phải = mới phải; tờ lật mặt trước = cũ phải, mặt sau = mới trái */
      baseLeftIdx = flipUI.fromStart;
      baseRightIdx = flipUI.toStart + 1;
      leafFrontIdx = flipUI.fromStart + 1;
      leafBackIdx = flipUI.toStart;
    } else {
      /* Lật về trang trước (2 trang): nền trái = mới trái, nền phải = cũ phải; tờ lật mặt sau = cũ trái, mặt trước = mới phải */
      baseLeftIdx = flipUI.toStart;
      baseRightIdx = flipUI.fromStart + 1;
      leafBackIdx = flipUI.fromStart;
      leafFrontIdx = flipUI.toStart + 1;
    }
  }

  const spineRadius = blockThick * 0.5 + coverThick;

  return (
    <group ref={outerRef}>
      {/* Bóng đổ studio mềm dưới quyển Album 3D */}
      <mesh ref={shadowRef} position={[0, -0.08, -blockThick - 0.16]}>
        <planeGeometry args={[coverW * 2.35, coverH * 1.3]} />
        <meshBasicMaterial
          map={textures.shadow}
          transparent
          opacity={0.72}
          depthWrite={false}
        />
      </mesh>

      <group ref={bookGroupRef}>
        <Html transform distanceFactor={distanceFactor} pointerEvents="none"
          position={[coverW/2,0,blockThick/2+coverThick]} zIndexRange={[25,23]}>
          <div ref={coverSurface} hidden className="album-cover-drag"
            aria-label="Kéo sang trái để mở album ảnh" role="group"
            style={{width:pixelW*coverW/pageW,height:pixelH*coverH/pageH}}
            onPointerDown={beginPointerDrag}/>
        </Html>
        {/* Bìa sau màu tím pastel */}
        <mesh
          position={[coverW * 0.5, 0, -blockThick * 0.5 - coverThick * 0.5]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[coverW, coverH, coverThick]} />
          <meshStandardMaterial attach="material-0" color="#b29af7" roughness={0.58} />
          <meshStandardMaterial attach="material-1" color="#8a6de6" roughness={0.56} />
          <meshStandardMaterial attach="material-2" color="#b29af7" roughness={0.58} />
          <meshStandardMaterial attach="material-3" color="#b29af7" roughness={0.58} />
          <meshStandardMaterial attach="material-4" color="#fbf7ef" roughness={0.86} />
          <meshStandardMaterial attach="material-5" map={textures.backCover} roughness={0.58} />
        </mesh>

        {/* Khối giấy kem bên phải */}
        <mesh
          ref={rightBlockRef}
          position={[pageW * 0.5 + 0.02, 0, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[pageW, pageH, blockThick]} />
          <meshStandardMaterial attach="material-0" map={textures.paperEdge} roughness={0.88} />
          <meshStandardMaterial attach="material-1" color="#fbf7ef" roughness={0.88} />
          <meshStandardMaterial attach="material-2" map={textures.paperEdge} roughness={0.88} />
          <meshStandardMaterial attach="material-3" map={textures.paperEdge} roughness={0.88} />
          <meshStandardMaterial attach="material-4" color="#fbf7ef" roughness={0.84} />
          <meshStandardMaterial attach="material-5" color="#fbf7ef" roughness={0.88} />
        </mesh>

        {/* Trang Ảnh Nền Phải (Ảnh thật từ Google Drive hiện ngay khi bìa sách mở!) */}
        <group
          ref={rightAnchorRef}
          position={[pageW * 0.5 + 0.02, 0, blockThick * 0.5 + 0.006]}
        >
          <Html
            transform
            distanceFactor={distanceFactor}
            wrapperClass="r3f-book-html-wrap"
            zIndexRange={[22, 0]}
          >
            <div
              ref={rightDomRef}
              className="r3f-album-page-wrap"
              style={{ width: `${pixelW}px`, height: `${pixelH}px` }}
              onPointerDown={beginPointerDrag}
            >
              <PhotobookPageCard
                item={items[baseRightIdx]}
                pageIndex={baseRightIdx}
                side="right"
                onOpenPhoto={openPhotoAt}
                onFlipDir={stepFlip}
              />
            </div>
          </Html>
        </group>

        {/* Gáy sách cong 3D */}
        <group ref={spinePivotRef}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry
              args={[spineRadius, spineRadius, coverH, 20, 1, false, Math.PI * 0.5, Math.PI]}
            />
            <meshStandardMaterial color="#8b6ee7" roughness={0.55} metalness={0.05} />
          </mesh>
        </group>

        {/* Bản lề bìa trước và trang ảnh bên trái */}
        <group ref={frontPivotRef}>
          <Html transform pointerEvents="none" distanceFactor={coverW / 384 * 400}
            position={[coverW / 2,0,blockThick / 2 + coverThick + .001]} zIndexRange={[23,23]}>
            <div ref={coverArt} hidden aria-hidden="true" style={{width:384,height:468,
              pointerEvents:"none",transform:"scaleY(" + (coverH * 384 / (coverW * 468)) + ")"}}>
              {coverPhotos.map((photo,i) => (
                <img key={photo.thumb || photo.src} src={photo.thumb || photo.src} alt="" draggable={false}
                  onError={e => {
                    const img=e.currentTarget;
                    if (photo.src && img.getAttribute("src") !== photo.src) img.src=photo.src;
                    else img.hidden=true;
                  }}
                  style={{position:"absolute",left:i ? 211 : 111,top:91,width:76,height:76,
                    border:"5px solid white",borderBottomWidth:14,boxSizing:"border-box",
                    borderRadius:7,objectFit:"cover",background:"white",transform:i ? "rotate(.2rad)" : "rotate(-.2rad)"}}/>
              ))}
              <svg viewBox="0 0 330 240" style={{position:"absolute",left:136,top:98,width:126,height:104,
                background:"#fffaff",borderRadius:24,padding:10,boxSizing:"border-box"}}>
                <use href="#mascot"/>
              </svg>
            </div>
          </Html>
          <mesh
            position={[coverW * 0.5, 0, blockThick * 0.5 + coverThick * 0.5]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[coverW, coverH, coverThick]} />
            <meshStandardMaterial attach="material-0" color="#b59ef8" roughness={0.56} />
            <meshStandardMaterial attach="material-1" color="#8b6ee7" roughness={0.55} />
            <meshStandardMaterial attach="material-2" color="#b59ef8" roughness={0.56} />
            <meshStandardMaterial attach="material-3" color="#b59ef8" roughness={0.56} />
            <meshBasicMaterial attach="material-4" map={textures.frontCover} toneMapped={false} />
            <meshStandardMaterial attach="material-5" color="#fbf7ef" roughness={0.84} />
          </mesh>

          <mesh
            ref={leftBlockRef}
            position={[pageW * 0.5 + 0.02, 0, 0]}
            receiveShadow
          >
            <boxGeometry args={[pageW, pageH, blockThick]} />
            <meshStandardMaterial attach="material-0" map={textures.paperEdge} roughness={0.88} />
            <meshStandardMaterial attach="material-1" color="#fbf7ef" roughness={0.88} />
            <meshStandardMaterial attach="material-2" map={textures.paperEdge} roughness={0.88} />
            <meshStandardMaterial attach="material-3" map={textures.paperEdge} roughness={0.88} />
            <meshStandardMaterial attach="material-4" color="#fbf7ef" roughness={0.88} />
            <meshStandardMaterial attach="material-5" color="#fbf7ef" roughness={0.84} />
          </mesh>

          {!isMobile && (
            <group
              ref={leftAnchorRef}
              position={[pageW * 0.5 + 0.02, 0, -(blockThick * 0.5 + 0.006)]}
              rotation={[0, Math.PI, 0]}
            >
              <Html
                transform
                distanceFactor={distanceFactor}
                wrapperClass="r3f-book-html-wrap"
                zIndexRange={[22, 0]}
              >
                <div
                  ref={leftDomRef}
                  className="r3f-album-page-wrap"
                  style={{ width: `${pixelW}px`, height: `${pixelH}px` }}
                  onPointerDown={beginPointerDrag}
                >
                  <PhotobookPageCard
                    item={items[baseLeftIdx]}
                    pageIndex={baseLeftIdx}
                    side="left"
                    onOpenPhoto={openPhotoAt}
                    onFlipDir={stepFlip}
                  />
                </div>
              </Html>
            </group>
          )}
        </group>

        {/* Tờ trang sách 3D lật tương tác mang theo ảnh thật ở cả mặt trước và mặt sau */}
        {/* Limit perspective enlargement without changing the hinge or page width. */}
        <group position={[0,0,blockThick * .5 + .012]} scale={[1,1,.12]}>
        <group ref={flipPivotRef} visible={false}>
          <mesh position={[pageW * 0.5 + 0.02, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[pageW, pageH, 0.008]} />
            <meshStandardMaterial color="#fbf7ef" roughness={0.82} />
          </mesh>

          <group
            ref={flipFrontAnchorRef}
            position={[pageW * 0.5 + 0.02, 0, 0.006]}
          >
            <Html
              transform
              distanceFactor={distanceFactor}
              wrapperClass="r3f-book-html-wrap"
              zIndexRange={[25, 24]}
            >
              <div
                ref={flipFrontDomRef}
                className="r3f-album-page-wrap is-turning-leaf"
                style={{ width: `${pixelW}px`, height: `${pixelH}px` }}
              >
                <PhotobookPageCard
                  item={items[leafFrontIdx]}
                  pageIndex={leafFrontIdx}
                  side="right"
                  onOpenPhoto={openPhotoAt}
                  onFlipDir={stepFlip}
                />
              </div>
            </Html>
          </group>

          {!isMobile && (
            <group
              ref={flipBackAnchorRef}
              position={[pageW * 0.5 + 0.02, 0, -0.006]}
              rotation={[0, Math.PI, 0]}
            >
              <Html
                transform
                distanceFactor={distanceFactor}
                wrapperClass="r3f-book-html-wrap"
                zIndexRange={[25, 24]}
              >
                <div
                  ref={flipBackDomRef}
                  className="r3f-album-page-wrap is-turning-leaf"
                  style={{ width: `${pixelW}px`, height: `${pixelH}px` }}
                >
                  <PhotobookPageCard
                    item={items[leafBackIdx]}
                    pageIndex={leafBackIdx}
                    side="left"
                    onOpenPhoto={openPhotoAt}
                    onFlipDir={stepFlip}
                  />
                </div>
              </Html>
            </group>
          )}
        </group>
        </group>
      </group>
    </group>
  );
}
