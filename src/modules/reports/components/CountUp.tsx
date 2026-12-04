"use client";

import { useEffect, useState } from "react";
import { rupees } from "../format";

/** Counts a rupee amount up from zero when it first appears (instant for reduced motion). */
export function CountUp({ paise, ms = 900 }: { paise: number; ms?: number }) {
  const [shown, setShown] = useState(paise);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShown(paise);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(paise * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paise, ms]);
  return <>{rupees(shown)}</>;
}
