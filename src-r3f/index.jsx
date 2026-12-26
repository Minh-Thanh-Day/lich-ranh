import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import { CalendarBook3D } from "./CalendarBook3D.jsx";
import { AlbumBook3D } from "./AlbumBook3D.jsx";

function ResponsiveCamera({ isMobile }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.fov = isMobile ? 38 : 32;
    camera.position.set(0, 0, isMobile ? 8.2 : 7.6);
    camera.updateProjectionMatrix();
  }, [camera, isMobile]);
  return null;
}

function AlbumFloatingHud({ hud, visible, isMobile }) {
  if (!hud || !visible) return null;
  const { items = [], summaryText = "", spreadStart = 0, perSpread = 2, onCover = false } = hud;
  const total = items.length;
  const last = Math.min(spreadStart + perSpread, total);
  const pageText = onCover
    ? `Trang bìa · ${summaryText || `${total} mục`}`
    : total
      ? `Trang ${spreadStart + 1}${last > spreadStart + 1 ? `–${last}` : ""} / ${total}${
          summaryText ? ` · ${summaryText}` : ""
        }`
      : "Đang tải ảnh nhóm…";

  const maxThumbs = Math.min(total, isMobile ? 5 : 9);
  const startThumb = Math.max(
    0,
    Math.min(spreadStart - Math.floor(maxThumbs / 2), Math.max(0, total - maxThumbs))
  );
  const thumbIndices = [];
  for (let i = startThumb; i < startThumb + maxThumbs; i++) {
    thumbIndices.push(i);
  }

  return (
    <div className="r3f-album-hud" aria-label="Điều khiển cuốn Album 3D">
      <div className="r3f-album-topbar">
        <span className="r3f-album-status">{pageText}</span>
        <div className="r3f-album-actions">
          <button
            type="button"
            className="r3f-hud-pill is-primary"
            onClick={() => window.__openAlbumModal && window.__openAlbumModal("upload")}
          >
            + Tải ảnh / video
          </button>
          <button
            type="button"
            className="r3f-hud-pill"
            onClick={() => window.__openAlbumModal && window.__openAlbumModal("grid")}
          >
            Tất cả &amp; Lọc
          </button>
          <a
            className="r3f-hud-pill"
            href="https://drive.google.com/drive/folders/1IA-XISM-hQT87vc4PGlJxoM0SoKNC9g9"
            target="_blank"
            rel="noopener"
          >
            Drive
          </a>
          <button
            type="button"
            className="r3f-hud-pill"
            onClick={() =>
              window.__triggerGalleryRefresh && window.__triggerGalleryRefresh()
            }
            title="Làm mới danh sách ảnh từ Google Drive"
          >
            ↻
          </button>
        </div>
      </div>

      <button
        type="button"
        className="r3f-side-paddle is-left"
        onClick={() => window.__r3fAlbumApi && window.__r3fAlbumApi.prev()}
        aria-label="Lật về trang trước"
      >
        ‹
      </button>
      <button
        type="button"
        className="r3f-side-paddle is-right"
        onClick={() => window.__r3fAlbumApi && window.__r3fAlbumApi.next()}
        aria-label="Lật sang trang sau"
      >
        ›
      </button>

      {total > 0 && (
        <div className="r3f-album-filmstrip" role="group" aria-label="Chọn trang trong Album 3D">
          <button
            type="button"
            className={`r3f-film-thumb is-cover ${onCover ? "is-active" : ""}`}
            onClick={() => window.__r3fAlbumApi && window.__r3fAlbumApi.goTo(-1)}
          >
            Bìa
          </button>
          {thumbIndices.map((idx) => {
            const it = items[idx];
            const isActive = !onCover && idx >= spreadStart && idx < spreadStart + perSpread;
            return (
              <button
                key={idx}
                type="button"
                className={`r3f-film-thumb ${isActive ? "is-active" : ""}`}
                onClick={() => window.__r3fAlbumApi && window.__r3fAlbumApi.goTo(idx)}
                aria-label={`Đến trang ${idx + 1}`}
              >
                <img src={it.thumb || it.src} alt="" decoding="async" loading="lazy" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const MOBILE_BP = 720;

function ScrollyBooksApp() {
  const [isMobile, setIsMobile] = useState(() => (window.innerWidth || 1280) < MOBILE_BP);
  const [albumHud, setAlbumHud] = useState(null);
  const [showAlbumHud, setShowAlbumHud] = useState(false);

  const scrollStore = useRef({
    cal: 0, album: 0
  });

  const handleAlbumHudChange = useCallback((nextHud) => {
    setAlbumHud(nextHud);
  }, []);

  useEffect(() => {
    function onResize() {
      setIsMobile((window.innerWidth || 1280) < MOBILE_BP);
    }
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const gsapRef = window.gsap;
    const ScrollTriggerRef = window.ScrollTrigger;
    const albumStageEl = document.getElementById("stage-album-book");
    if (!gsapRef || !ScrollTriggerRef || !albumStageEl) return;

    gsapRef.registerPlugin(ScrollTriggerRef);
    if (window.ScrollToPlugin) {
      gsapRef.registerPlugin(window.ScrollToPlugin);
    }

    const stCal = ScrollTriggerRef.create({
      trigger: "#stage-calendar-book", start: "top top", end: "bottom bottom",
      onUpdate: self => {
        scrollStore.current.cal = self.progress;
        scrollStore.current.invalidate?.();
      }
    });
    scrollStore.current.cal = stCal.progress;
    // Move the heading ahead of the rising cover, including on reverse scroll.
    const heading = gsapRef.fromTo(albumStageEl.querySelector(".scrolly-bridge-head"),
      { y: 0 },
      {
        y: () => -window.innerHeight * .52,
        ease: "none",
        scrollTrigger: {
          trigger: albumStageEl, start: "top 125%", end: "top 67%",
          scrub: true, invalidateOnRefresh: true
        }
      });
    const stAlbum = ScrollTriggerRef.create({
      id: "r3fAlbumBookTrigger",
      trigger: albumStageEl,
      start: "top bottom-=120",
      end: "bottom top+=80",
      scrub: 0.35,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        scrollStore.current.album = self.progress;
        scrollStore.current.invalidate?.();
        const visAlb = self.progress > 0.32 && self.progress < 0.80;
        setShowAlbumHud((prev) => (prev === visAlb ? prev : visAlb));

      }
    });

    const refresh = () => ScrollTriggerRef.refresh();
    const calendarObserver = new ResizeObserver(refresh);
    calendarObserver.observe(document.getElementById("stage-calendar-book"));
    document.addEventListener("app:entered", refresh);
    window.__scrolly3dRefresh = refresh;

    return () => {

      document.removeEventListener("app:entered", refresh);
      calendarObserver.disconnect();
      stCal.kill();
      heading.scrollTrigger.kill();
      heading.revert();
      stAlbum.kill();
    };
  }, []);

  return (
    <>
      <Canvas
        shadows="percentage"
        frameloop="demand"
        dpr={isMobile ? [1,1.5] : 1}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05
        }}
        camera={{ position: [0, 0, 7.6], fov: 32, near: 0.1, far: 40 }}
        style={{ pointerEvents: "none" }}
        onCreated={({invalidate}) => {
          scrollStore.current.invalidate = invalidate;
          invalidate();
          const loading = document.getElementById("scrolly3dLoading");
          if (loading) loading.classList.add("is-ready");
        }}
      >
        <ResponsiveCamera isMobile={isMobile} />

        <ambientLight intensity={Math.PI * 0.48} color="#faf7ff" />
        <hemisphereLight
          args={["#ffffff", "#e5dcff", Math.PI * 0.24]}
          position={[0, 4, 3]}
        />
        <directionalLight
          position={[2.8, 4.0, 5.5]}
          intensity={Math.PI * 0.46}
          color="#fffaf2"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={1}
          shadow-camera-far={16}
          shadow-camera-left={-5}
          shadow-camera-right={5}
          shadow-camera-top={4}
          shadow-camera-bottom={-4}
          shadow-bias={-0.0008}
        />
        <directionalLight
          position={[-3.4, 1.8, 3.2]}
          intensity={Math.PI * 0.2}
          color="#d9ccff"
        />



        {/* Quyển 2: Album Ảnh Nhóm 3D — ảnh thật Drive hiện ngay trên trang 3D & lật tương tác */}
        <CalendarBook3D scrollStore={scrollStore} isMobile={isMobile} />
        <AlbumBook3D
          scrollStore={scrollStore}
          isMobile={isMobile}
          onHudChange={handleAlbumHudChange}
        />
      </Canvas>

      <AlbumFloatingHud hud={albumHud} visible={showAlbumHud} isMobile={isMobile} />
    </>
  );
}

function mountR3FBooks() {
  const host = document.getElementById("scrolly3dStage");
  const loading = document.getElementById("scrolly3dLoading");
  const reduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let hasWebGL = false;
  try {
    const testCv = document.createElement("canvas");
    hasWebGL = !reduced && !!testCv.getContext("webgl2");
  } catch (_) {
    hasWebGL = false;
  }

  window.__openAlbumModal = function (mode) {
    const modal = document.getElementById("r3fPhotoOverlay");
    const upSec = document.getElementById("r3fOverlayUploadPane");
    const gridSec = document.getElementById("r3fOverlayGridPane");
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
    if (upSec) upSec.hidden = mode !== "upload";
    if (gridSec) gridSec.hidden = mode !== "grid";
    if (mode === "grid") {
      const vtGrid = document.getElementById("vtGrid");
      if (vtGrid) vtGrid.click();
    }
  };
  window.__closeAlbumModal = function () {
    const modal = document.getElementById("r3fPhotoOverlay");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  };

  if (!host || reduced || !hasWebGL) {
    document.body.classList.add("no-webgl-books");
    if (loading) loading.classList.add("is-ready");
    return;
  }
  const root = createRoot(host);
  root.render(<ScrollyBooksApp />);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mountR3FBooks);
} else {
  mountR3FBooks();
}
