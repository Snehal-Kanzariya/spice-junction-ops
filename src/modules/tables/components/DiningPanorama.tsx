"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { STATUS_LABEL, type DiningTable } from "../types";

/*
 * A 360° "look around" view of one dining area (Indoor, Patio, Private Dining).
 *
 * The section's photo is repeated around the inside of a 3D cylinder
 * (alternate copies are mirrored so the joins line up), and the camera sits in
 * the middle. Each table in the section gets a pin, coloured by its status.
 *
 * Turn the view by: dragging, scrolling the page, moving the mouse to the left
 * or right edge, or the arrow buttons. It also drifts slowly when idle.
 * Hovering a table card on the floor turns the view to face that table.
 */

export interface PanoramaPhoto {
  src: string;
  /** width / height of the photo */
  aspect: number;
  /** copies around the circle (even number): wider photos need fewer */
  panels: number;
}

const AUTO_SPEED = 5; // degrees per second when idle
const IDLE_MS = 2500;

const norm = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

export function DiningPanorama({
  photo,
  areaName,
  tables,
  focus,
  selectedIds = [],
  onTableTap,
}: {
  photo: PanoramaPhoto;
  areaName: string;
  tables: DiningTable[];
  focus: { id: number; n: number } | null;
  selectedIds?: number[];
  onTableTap: (t: DiningTable) => void;
}) {
  const PANELS = photo.panels;
  const STEP = 360 / PANELS;
  const viewerRef = useRef<HTMLDivElement>(null);
  const cylRef = useRef<HTMLDivElement>(null);
  const angle = useRef(0);
  const target = useRef<number | null>(null);
  const edgeSpeed = useRef(0);
  const lastInput = useRef(0);
  const drag = useRef<{ x: number; start: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const reducedMotion = useRef(false);

  const [size, setSize] = useState({ w: 900, h: 380 });
  const [facingId, setFacingId] = useState<number | null>(null);

  // Geometry: each photo copy is one flat panel; panels form a cylinder of radius R.
  const H = size.h;
  const W = H * photo.aspect;
  const R = W / 2 / Math.tan(Math.PI / PANELS);

  // Pins: one per table, spread evenly around the room.
  const pins = useMemo(
    () => tables.map((t, i) => ({ table: t, deg: (i * 360) / Math.max(tables.length, 1) })),
    [tables]
  );
  const pinsRef = useRef(pins);
  pinsRef.current = pins;

  // Size the viewer to its container.
  useLayoutEffect(() => {
    const el = viewerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      setSize({ w, h: Math.round(Math.min(440, Math.max(320, w * 0.45))) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Animation loop
  useEffect(() => {
    reducedMotion.current = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0;
    let last = performance.now();
    let lastFacing: number | null = null;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (!drag.current) {
        if (target.current !== null) {
          const diff = target.current - angle.current;
          if (Math.abs(diff) < 0.05 || reducedMotion.current) {
            angle.current = target.current;
            target.current = null;
          } else angle.current += diff * Math.min(1, dt * 7);
        } else if (edgeSpeed.current !== 0) {
          angle.current += edgeSpeed.current * dt;
        } else if (!reducedMotion.current && now - lastInput.current > IDLE_MS) {
          angle.current += AUTO_SPEED * dt;
        }
      }

      if (cylRef.current) {
        cylRef.current.style.transform = `translateZ(${R}px) rotateY(${angle.current}deg)`;
      }

      // Which table is straight ahead?
      let best: number | null = null;
      let bestGap = 999;
      for (const p of pinsRef.current) {
        const gap = Math.abs(norm(angle.current + p.deg));
        if (gap < bestGap) {
          bestGap = gap;
          best = p.table.id;
        }
      }
      if (best !== lastFacing) {
        lastFacing = best;
        setFacingId(best);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [R, PANELS]);

  // Turning the view as the page scrolls (only while the view is on screen).
  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      lastY = y;
      const el = viewerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      target.current = null;
      angle.current -= dy * 0.2;
      lastInput.current = performance.now();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Turn to face a table when asked (e.g. its card on the floor is hovered).
  useEffect(() => {
    if (!focus) return;
    const pin = pinsRef.current.find((p) => p.table.id === focus.id);
    if (!pin) return;
    target.current = angle.current + norm(-pin.deg - angle.current);
    lastInput.current = performance.now();
  }, [focus]);

  const turn = (deg: number) => {
    target.current = (target.current ?? angle.current) + deg;
    lastInput.current = performance.now();
  };

  // ---- pointer: drag to look around; mouse near the edges pans
  const degPerPx = 360 / (PANELS * W);
  function onPointerDown(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest(".pano-ui")) return;
    drag.current = { x: e.clientX, start: angle.current, moved: false };
    target.current = null;
    edgeSpeed.current = 0;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    lastInput.current = performance.now();
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 6) d.moved = true;
      angle.current = d.start - dx * degPerPx; // the room follows the finger
      return;
    }
    if (e.pointerType !== "mouse" || !viewerRef.current) return;
    const r = viewerRef.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    // Near the left edge look left, near the right edge look right.
    edgeSpeed.current = x < 0.15 ? -((0.15 - x) / 0.15) * 70 : x > 0.85 ? ((x - 0.85) / 0.15) * 70 : 0;
  }
  function onPointerUp() {
    if (drag.current?.moved) {
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
    }
    drag.current = null;
  }
  function onPointerLeave() {
    edgeSpeed.current = 0;
  }

  const facing = tables.find((t) => t.id === facingId) ?? null;

  return (
    <div
      className="pano"
      ref={viewerRef}
      style={{ height: H, perspective: `${R}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
      role="region"
      aria-label={`${areaName}, 360 degree view`}
    >
      <div className="pano-cyl" ref={cylRef} style={{ transform: `translateZ(${R}px) rotateY(0deg)` }}>
        {Array.from({ length: PANELS }, (_, i) => (
          <div
            key={i}
            className="pano-panel"
            style={{
              width: W + 1.5,
              height: H,
              marginLeft: -(W + 1.5) / 2,
              marginTop: -H / 2,
              transform: `rotateY(${i * STEP}deg) translateZ(${-R}px)`,
            }}
          >
            <div className={`pano-photo ${i % 2 ? "mirrored" : ""}`} style={{ backgroundImage: `url(${photo.src})` }} />
          </div>
        ))}

        {pins.map(({ table: t, deg }) => (
          <button
            key={t.id}
            className={`pano-pin status-${t.status} ${t.id === facingId ? "is-facing" : ""} ${
              selectedIds.includes(t.id) ? "is-selected" : ""
            } ${t.groupId ? "is-merged" : ""}`}
            style={{ transform: `rotateY(${deg}deg) translateZ(${-R + 2}px) translateY(${H * 0.1}px)` }}
            onClick={() => !suppressClick.current && onTableTap(t)}
            aria-label={`Table ${t.number}, ${t.capacity} seats, ${STATUS_LABEL[t.status]}`}
          >
            <span className="pin-dot">{t.number}</span>
            <span className="pin-label">
              {t.capacity} seats · {STATUS_LABEL[t.status]}
            </span>
            <span className="pin-stem" aria-hidden />
          </button>
        ))}
      </div>

      {/* Overlays (not part of the 3D room) */}
      <div className="pano-shade" aria-hidden />
      <div className="pano-ui pano-top">
        <span className="pano-badge">360°</span>
        <span className="pano-hint">Drag, scroll or hover the edges to look around</span>
      </div>
      <button className="pano-ui pano-arrow left" onClick={() => turn(-45)} aria-label="Look left">
        ‹
      </button>
      <button className="pano-ui pano-arrow right" onClick={() => turn(45)} aria-label="Look right">
        ›
      </button>
      {facing && (
        <div className="pano-ui pano-facing">
          <span className={`facing-dot status-${facing.status}`} aria-hidden />
          <span>
            Facing <strong>Table {facing.number}</strong> · {facing.capacity} seats · {STATUS_LABEL[facing.status]}
          </span>
          <button className="btn btn-primary facing-open" onClick={() => onTableTap(facing)}>
            {facing.status === "occupied" ? "Open Table" : facing.status === "cleaning" ? "Update" : "Seat Guests"}
          </button>
        </div>
      )}
    </div>
  );
}
