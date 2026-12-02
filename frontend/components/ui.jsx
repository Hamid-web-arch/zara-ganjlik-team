import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useCountUp, useInView, useScrollProgress } from "../hooks/useMotion";

// Shared building blocks for consistent states and motion across the site and admin
// panel, kept in one file instead of one tiny file per component. Icons are Font Awesome
// (already loaded globally in index.html), so every icon here is just a class name.

/** Fades/slides its children in the first time they scroll into view. */
export function Reveal({ as: Tag = "div", delay = 0, variant = "up", className = "", children, ...rest }) {
  const [ref, inView] = useInView();
  // The stagger delay is only wanted for the entrance; once it has played, drop it so the
  // element's own hover transitions (background, colour...) aren't delayed too.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!inView || !delay) return;
    const timer = setTimeout(() => setSettled(true), delay + 1000);
    return () => clearTimeout(timer);
  }, [inView, delay]);
  return (
    <Tag
      ref={ref}
      className={`reveal reveal-${variant} ${inView ? "is-visible" : ""} ${className}`}
      style={delay && !settled ? { transitionDelay: `${delay}ms` } : undefined}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** A number that counts up from 0 once it scrolls into view. */
export function CountUp({ value, decimals = 0, prefix = "", suffix = "", className = "" }) {
  const [ref, inView] = useInView({ threshold: 0.4 });
  const current = useCountUp(value, { start: inView });
  const text = current.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {prefix}
      {text}
      {suffix}
    </span>
  );
}

/** Wraps routed pages so each navigation fades the new page in (and starts at the top,
 * unless the URL points at an in-page #anchor). */
export function PageTransition({ children }) {
  const location = useLocation();
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);
  return (
    <div key={location.pathname} className="page-enter">
      {children}
    </div>
  );
}

/** Thin bar at the very top of the viewport showing how far down the page you are. */
export function ScrollProgressBar({ className = "bg-white" }) {
  const progress = useScrollProgress();
  return (
    <div className="fixed top-0 left-0 right-0 h-[2px] z-[150] pointer-events-none" aria-hidden="true">
      <div className={`h-full origin-left ${className}`} style={{ transform: `scaleX(${progress})` }} />
    </div>
  );
}

/** Floating "back to top" button that appears after scrolling down a bit. */
export function BackToTop({ label = "Yuxarı", dark = false }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 600);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label={label}
      title={label}
      className={`fixed bottom-6 right-6 z-[90] w-11 h-11 rounded-full flex items-center justify-center shadow-lg border transition-all duration-300 hover:-translate-y-1 cursor-pointer ${
        dark ? "bg-white text-black border-white/10" : "bg-black text-white border-white/20"
      } ${visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"}`}
    >
      <i className="fa-solid fa-arrow-up text-xs" />
    </button>
  );
}

// ---------- admin-panel states ----------

export function Spinner({ className = "" }) {
  return <i className={`fa-solid fa-circle-notch fa-spin ${className}`} aria-hidden="true" />;
}

export function LoadingState({ label }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-16 text-zinc-400">
      <Spinner className="text-xl" />
      <p className="text-[9px] uppercase tracking-[0.3em]">{label}</p>
    </div>
  );
}

/** Skeleton blocks shown while data loads — keeps the layout from jumping. */
export function SkeletonGrid({ count = 4, className = "h-24" }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`skeleton rounded-sm ${className}`} />
      ))}
    </div>
  );
}

export function EmptyState({ icon = "fa-inbox", title, hint }) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-2 py-12 px-4 border border-dashed border-zinc-200 rounded-sm">
      <i className={`fa-solid ${icon} text-2xl text-zinc-300`} aria-hidden="true" />
      <p className="text-[10px] uppercase tracking-[0.2em] text-zinc-500 font-bold">{title}</p>
      {hint && <p className="text-[10px] tracking-wide text-zinc-400">{hint}</p>}
    </div>
  );
}

export function ErrorState({ title, message, onRetry, retryLabel }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center text-center gap-3 py-12 px-4 border border-red-200 bg-red-50/50 rounded-sm">
      <i className="fa-solid fa-triangle-exclamation text-2xl text-red-500" aria-hidden="true" />
      <p className="text-[10px] uppercase tracking-[0.2em] text-red-600 font-bold">{title}</p>
      {message && <p className="text-[10px] tracking-wide text-zinc-500">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex items-center gap-2 text-[9px] uppercase tracking-widest border border-zinc-300 px-4 py-2 hover:bg-zinc-900 hover:text-white transition cursor-pointer"
        >
          <i className="fa-solid fa-rotate-right" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

// Literal class names per accent so Tailwind's scanner keeps them in the build.
const ACCENTS = {
  violet: "bg-violet-50 text-violet-600",
  rose: "bg-rose-50 text-rose-600",
  sky: "bg-sky-50 text-sky-600",
  fuchsia: "bg-fuchsia-50 text-fuchsia-600",
  amber: "bg-amber-50 text-amber-600",
  emerald: "bg-emerald-50 text-emerald-600",
  cyan: "bg-cyan-50 text-cyan-600",
  teal: "bg-teal-50 text-teal-600",
  indigo: "bg-indigo-50 text-indigo-600",
  orange: "bg-orange-50 text-orange-600",
  zinc: "bg-zinc-100 text-zinc-600",
};

/** Summary number with an icon; `value` may be a number (animated) or preformatted text. */
export function StatCard({ icon, label, value, hint, accent = "zinc", suffix = "", decimals = 0 }) {
  return (
    <div className="hover-lift bg-white border border-zinc-200 rounded-sm p-3 sm:p-4 flex flex-col sm:flex-row items-start gap-2 sm:gap-3 min-w-0">
      <span className={`shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center ${ACCENTS[accent] || ACCENTS.zinc}`}>
        <i className={`fa-solid ${icon}`} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[9px] uppercase tracking-[0.15em] text-zinc-400 leading-tight">{label}</p>
        <p className="text-xl font-bold text-zinc-900 mt-1 leading-none">
          {typeof value === "number" ? <CountUp value={value} suffix={suffix} decimals={decimals} /> : value}
        </p>
        {hint && <p className="text-[9px] tracking-wide text-zinc-400 mt-1 truncate">{hint}</p>}
      </div>
    </div>
  );
}
