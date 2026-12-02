import { useEffect, useRef, useState } from "react";

// Small, dependency-free motion helpers shared by the public site and the admin panel.
// Everything here honours the OS "reduce motion" setting: with it on, elements are shown
// in their final state straight away and counters jump to their final value.

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function readReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.(REDUCED_QUERY).matches;
}

/** True when the user asked their OS for less motion; updates live if they change it. */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(readReducedMotion);
  useEffect(() => {
    const mq = window.matchMedia?.(REDUCED_QUERY);
    if (!mq) return;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * Returns [ref, inView]. `inView` flips to true the first time the element scrolls into
 * view and then stays true (reveal-once), so content never disappears again on scroll-up.
 */
export function useInView({ threshold = 0.15, rootMargin = "0px 0px -8% 0px" } = {}) {
  const ref = useRef(null);
  const [inView, setInView] = useState(() => readReducedMotion() || typeof IntersectionObserver === "undefined");

  useEffect(() => {
    if (inView) return;
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold, rootMargin }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView, threshold, rootMargin]);

  return [ref, inView];
}

/** Animates from 0 to `target` (ease-out) once `start` is true. */
export function useCountUp(target, { start = true, duration = 1400 } = {}) {
  const reduced = usePrefersReducedMotion();
  const [value, setValue] = useState(0);
  const end = Number(target) || 0;

  useEffect(() => {
    if (!start) return;
    if (reduced || end === 0) {
      setValue(end);
      return;
    }
    let frame;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(end * eased);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [end, start, duration, reduced]);

  return value;
}

/** 0–1 scroll progress through the whole page, for a thin progress bar. */
export function useScrollProgress() {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return progress;
}
