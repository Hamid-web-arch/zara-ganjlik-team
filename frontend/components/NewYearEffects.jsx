import { useEffect, useMemo, useRef, useState } from "react";
import { getSettings } from "../lib/api";
import { useLanguage } from "../lib/i18n/languageContext";

const BULB_COLORS = ["#ff4d4d", "#4dff88", "#ffd24d", "#4dc3ff", "#ff4dd2"];
const SPARKLE_GLYPHS = ["✨", "⭐", "❄"];
const SNOW_GLYPHS = ["❄", "❅", "❆"];
// Set once a real hat image is saved into public/ (e.g. "/images/santa-hat.png") — until
// then SantaHat renders nothing rather than another hand-drawn placeholder.
const HAT_SRC = "/images/santa-hat.png";

// Flood-fills near-white pixels connected to the image's own border out to transparent,
// leaving any white that's enclosed by non-white pixels (e.g. the hat's fur trim) alone —
// a flat color-key threshold would eat into that fur too, since it's nearly as pale as the
// backdrop. Runs once per image load on an offscreen canvas; same-origin (served from our
// own public/) so it never taints the canvas.
function removeWhiteBackground(img, threshold = 18) {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const visited = new Uint8Array(width * height);

  const isNearWhite = (idx) => {
    const o = idx * 4;
    return data[o] > 255 - threshold && data[o + 1] > 255 - threshold && data[o + 2] > 255 - threshold;
  };

  const queue = [];
  const pushIfWhite = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = y * width + x;
    if (visited[idx] || !isNearWhite(idx)) return;
    visited[idx] = 1;
    queue.push(idx);
  };

  for (let x = 0; x < width; x++) {
    pushIfWhite(x, 0);
    pushIfWhite(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    pushIfWhite(0, y);
    pushIfWhite(width - 1, y);
  }

  while (queue.length) {
    const idx = queue.pop();
    data[idx * 4 + 3] = 0;
    const x = idx % width;
    const y = (idx - x) / width;
    pushIfWhite(x + 1, y);
    pushIfWhite(x - 1, y);
    pushIfWhite(x, y + 1);
    pushIfWhite(x, y - 1);
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/png");
}

function useWhiteKeyedSrc(src) {
  const [keyedSrc, setKeyedSrc] = useState(null);

  useEffect(() => {
    if (!src) {
      setKeyedSrc(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      try {
        setKeyedSrc(removeWhiteBackground(img));
      } catch (error) {
        console.error("Papaq şəklinin fonu silinərkən xəta:", error);
        setKeyedSrc(src); // shows the original (with its white box) rather than nothing
      }
    };
    img.onerror = () => setKeyedSrc(null);
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  return keyedSrc;
}

function Snowfall() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 8 + Math.random() * 14,
        duration: 8 + Math.random() * 10,
        delay: -Math.random() * 18,
        opacity: 0.4 + Math.random() * 0.6,
        glyph: SNOW_GLYPHS[i % SNOW_GLYPHS.length],
      })),
    []
  );
  return flakes.map((f) => (
    <span
      key={f.id}
      className="absolute top-0 ny-snowflake"
      style={{
        left: `${f.left}%`,
        fontSize: f.size,
        opacity: f.opacity,
        animationDuration: `${f.duration}s`,
        animationDelay: `${f.delay}s`,
      }}
    >
      {f.glyph}
    </span>
  ));
}

// A one-shot pass every ~22s (the keyframe spends most of its cycle parked off-screen),
// instead of random emoji scattered around — reads as a deliberate little event rather
// than background clutter. Two separately-animated layers: the outer div flies across
// (slow), the inner span bobs/tilts (fast) — nested elements compose their own transforms
// independently, so the bounce doesn't fight the horizontal travel. The twinkling dots
// trailing behind are plain children of the flying div, so they travel with it for free.
function SantaSleigh() {
  return (
    <div className="absolute top-24 left-0 ny-sleigh whitespace-nowrap flex items-end gap-1.5">
      <span className="text-xs ny-bulb" style={{ animationDelay: "0.1s" }}>✨</span>
      <span className="text-base ny-bulb" style={{ animationDelay: "0.4s" }}>✨</span>
      <span className="text-[10px] ny-bulb" style={{ animationDelay: "0.7s" }}>⭐</span>
      <span className="inline-block ny-sleigh-bob text-3xl md:text-4xl">🦌🦌🛷🎅</span>
    </div>
  );
}

function CornerTree() {
  return (
    <div className="absolute bottom-6 right-4 md:right-8">
      <div className="relative inline-block text-5xl md:text-6xl leading-none">
        🎄
        <span className="absolute -top-1 left-1 text-xs ny-bulb" style={{ animationDelay: "0s" }}>
          ✨
        </span>
        <span className="absolute top-4 -right-1 text-[10px] ny-bulb" style={{ animationDelay: "0.5s" }}>
          ⭐
        </span>
        <span className="absolute bottom-3 -left-2 text-[10px] ny-bulb" style={{ animationDelay: "1s" }}>
          ✨
        </span>
      </div>
    </div>
  );
}

// A draped garland instead of a flat row: each bulb's own vertical offset follows a sine
// wave, so the string actually sags between "nails" like a real one would.
function Garland() {
  const bulbs = useMemo(
    () =>
      Array.from({ length: 20 }, (_, i) => {
        const t = i / 19;
        return {
          id: i,
          color: BULB_COLORS[i % BULB_COLORS.length],
          delay: i * 0.1,
          dip: Math.round(Math.sin(t * Math.PI * 4) * 6 + 8),
        };
      }),
    []
  );
  return (
    <div className="absolute top-0 left-0 w-full flex justify-between px-3 pt-1">
      {bulbs.map((b) => (
        <span
          key={b.id}
          className="w-2.5 h-2.5 rounded-full ny-bulb shrink-0"
          style={{
            backgroundColor: b.color,
            boxShadow: `0 0 6px 2px ${b.color}`,
            marginTop: `${b.dip}px`,
            animationDelay: `${b.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

// Stars/snowflakes bursting outward from one point and fading — classier than falling
// colored rectangles, and reads clearly as a one-time "ta-da" on page load.
function SparkleBurst() {
  const sparkles = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2;
        const distance = 40 + Math.random() * 70;
        return {
          id: i,
          glyph: SPARKLE_GLYPHS[i % SPARKLE_GLYPHS.length],
          dx: Math.cos(angle) * distance,
          dy: Math.sin(angle) * distance,
          delay: Math.random() * 0.3,
          size: 14 + Math.random() * 12,
        };
      }),
    []
  );
  return (
    <div className="absolute top-1/3 left-1/2">
      {sparkles.map((sp) => (
        <span
          key={sp.id}
          className="absolute ny-sparkle"
          style={{
            fontSize: sp.size,
            animationDelay: `${sp.delay}s`,
            "--ny-dx": `${sp.dx}px`,
            "--ny-dy": `${sp.dy}px`,
          }}
        >
          {sp.glyph}
        </span>
      ))}
    </div>
  );
}

// Separate circles with gaps between them read as scattered salt grains, not snow — the
// classic CSS "goo/metaball" fix: pack many overlapping circles tightly, blur them into one
// another, then crank contrast back up to snap the blurred halos into one continuous, soft-
// edged mass. `drop-shadow` is chained onto the same filter so the shadow falls on the
// merged shape as a whole, not per-circle. Sized in `em` (scales with the parent's own
// font-size) when `unit` is "em" — needed for the title, since a percentage `height`
// against an inline-block whose own height is "auto" doesn't resolve as you'd expect and
// blew an earlier SVG attempt up into a giant oval. The bottom drift uses `unit: "px"`.
//
// `scattered` drains the clumps toward whichever edge they're already closest to — like
// sand pouring sideways out of an hourglass: the ones near the middle travel (and fade)
// the most, the ones already near the left/right edges barely move. Pure CSS transition on
// a toggled inline style, so it reverses smoothly when `scattered` goes back to false.
function SnowClumps({ count, base, jitter, unit = "em", edge = "top", overlap = 0.5, scattered = false, scatterDistance = 70 }) {
  const clumps = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const leftPct = count === 1 ? 50 : (i / (count - 1)) * 100;
        return { id: i, leftPct, size: base + Math.random() * jitter, heightMul: 0.55 + Math.random() * 0.35, dir: leftPct < 50 ? -1 : 1 };
      }),
    [count, base, jitter]
  );
  const blur = unit === "em" ? "0.07em" : "7px";
  const shadowOffset = unit === "em" ? "0.05em" : "4px";
  const shadowBlur = unit === "em" ? "0.08em" : "7px";
  return (
    <div
      className="absolute inset-0"
      style={{ filter: `blur(${blur}) contrast(24) drop-shadow(0 ${shadowOffset} ${shadowBlur} rgba(20,60,110,0.35))` }}
    >
      {clumps.map((c) => {
        const closeness = 50 - Math.abs(50 - c.leftPct); // 0 at the edges, 50 at dead center
        const scatterPx = scattered ? c.dir * scatterDistance * (closeness / 50) : 0;
        return (
          <span
            key={c.id}
            className="absolute rounded-full bg-[#f6fbff] transition-all duration-700 ease-in"
            style={{
              left: `${c.leftPct}%`,
              width: `${c.size}${unit}`,
              height: `${c.size * c.heightMul}${unit}`,
              [edge]: `-${c.size * overlap}${unit}`,
              transform: `translateX(-50%) translateX(${scatterPx}px)`,
              opacity: scattered ? 1 - closeness / 60 : 1,
            }}
          />
        );
      })}
    </div>
  );
}

// Renders nothing until HAT_SRC actually exists on disk (img.onerror -> null) — no crude
// placeholder in the meantime. Its white product-photo background is removed client-side.
function SantaHat({ src }) {
  const keyedSrc = useWhiteKeyedSrc(src);
  if (!keyedSrc) return null;
  return (
    <img
      src={keyedSrc}
      alt=""
      className="absolute -top-[48%] -left-[10%] w-[28%] min-w-[30px] max-w-[70px] -rotate-[15deg] pointer-events-none select-none"
      style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,0.4))" }}
    />
  );
}

// Stacks many 1-layer-at-a-time `text-shadow`s directly on the text itself, each offset a
// little further up — since a text-shadow is an exact copy of the glyph silhouette, this
// traces each letter's own top contour precisely (the gaps between letters, serif notches,
// everything) instead of a separate shape guessing at the text's width/height. Sized in
// `em` so a handful of layers always reads as a thin cap, never a disproportionate blob.
function buildSnowTextShadow(levels, emStep) {
  const shadows = [];
  for (let i = 1; i <= levels; i++) shadows.push(`0 -${(i * emStep).toFixed(3)}em 0 #f6fbff`);
  return shadows.join(", ");
}

// Grows from 0 to `max` one layer at a time while `active`, resetting to 0 the instant it
// isn't — the "snow settling onto the letters over time" look, replayed every time it
// resets after a hover/touch scatter.
function useGrowingLevel(active, max, stepMs) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!active) {
      setLevel(0);
      return;
    }
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setLevel(i);
      if (i >= max) clearInterval(id);
    }, stepMs);
    return () => clearInterval(id);
  }, [active, max, stepMs]);
  return level;
}

// Reuses the .ny-sparkle keyframe (built for the confetti burst) but scattered along the
// top edge instead of from one center point, and with ❄ instead of stars — remounted via
// `key` on every hover/touch so the burst replays each time.
function SnowBurst() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        dx: (Math.random() - 0.5) * 90,
        dy: -(20 + Math.random() * 55),
        delay: Math.random() * 0.15,
        size: 8 + Math.random() * 9,
      })),
    []
  );
  return flakes.map((f) => (
    <span
      key={f.id}
      className="absolute top-0 ny-sparkle pointer-events-none select-none"
      style={{
        left: `${f.left}%`,
        fontSize: f.size,
        animationDelay: `${f.delay}s`,
        "--ny-dx": `${f.dx}px`,
        "--ny-dy": `${f.dy}px`,
      }}
    >
      ❄
    </span>
  ));
}

// Wraps the hero title with a Santa hat + snow that gradually settles onto the letters'
// own top contour — hovering (mouse) or touching (phone) melts it off (with a burst of
// flakes), and it builds back up over ~1s once the pointer's been away for a few seconds.
// Only active when New Year mode + the snow effect are both on; otherwise just the title.
export function SnowCapTitle({ children }) {
  const [settings, setSettings] = useState(null);
  const [dispersed, setDispersed] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const timeoutRef = useRef(null);
  const snowActive = Boolean(settings?.enabled && settings?.snow) && !dispersed;
  const level = useGrowingLevel(snowActive, 7, 130);

  useEffect(() => {
    getSettings("newYear")
      .then(setSettings)
      .catch((error) => console.error("Yeni il ayarları yüklənərkən xəta:", error));
  }, []);

  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  if (!settings?.enabled || !settings?.snow) return children;

  const scatter = () => {
    setDispersed(true);
    setBurstKey((k) => k + 1);
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setDispersed(false), 3500);
  };

  return (
    <span
      className="relative inline-block"
      style={{ textShadow: buildSnowTextShadow(level, 0.03), transition: "text-shadow 0.15s linear" }}
      onMouseEnter={scatter}
      onTouchStart={scatter}
    >
      {children}
      <SantaHat src={HAT_SRC} />
      {dispersed && <SnowBurst key={burstKey} />}
    </span>
  );
}

// Snow piled along the bottom edge of the Hero section. Hovering (desktop) or tapping
// (mobile) drains it to the sides like sand pouring out of an hourglass — it resettles a
// few seconds later. The invisible hit-zone that listens for that is a separate, short
// strip kept below the scroll-indicator link's own area, so it can be pointer-events-auto
// without stealing that link's clicks; the clumps themselves stay pointer-events-none.
export function HeroSnowDrift() {
  const [settings, setSettings] = useState(null);
  const [scattered, setScattered] = useState(false);
  const [grown, setGrown] = useState(false);
  const timeoutRef = useRef(null);
  const ready = Boolean(settings?.enabled && settings?.snow);

  useEffect(() => {
    getSettings("newYear")
      .then(setSettings)
      .catch((error) => console.error("Yeni il ayarları yüklənərkən xəta:", error));
  }, []);

  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  // One tick after mount so the transition (not the initial render) carries the growth —
  // "snow piling up on the ground" instead of just appearing fully formed.
  useEffect(() => {
    if (!ready) {
      setGrown(false);
      return;
    }
    const id = setTimeout(() => setGrown(true), 50);
    return () => clearTimeout(id);
  }, [ready]);

  if (!ready) return null;

  const scatter = () => {
    setScattered(true);
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setScattered(false), 3200);
  };

  return (
    <div className="absolute bottom-0 left-0 w-full h-0 overflow-visible" aria-hidden="true">
      <div
        className="pointer-events-none transition-all duration-[1800ms] ease-out"
        style={{ transform: grown ? "scaleY(1)" : "scaleY(0)", transformOrigin: "bottom", opacity: grown ? 1 : 0 }}
      >
        <SnowClumps count={26} base={38} jitter={20} unit="px" edge="bottom" overlap={0.45} scattered={scattered} />
      </div>
      <div
        className="absolute bottom-0 left-0 w-full h-10 pointer-events-auto cursor-pointer"
        onMouseEnter={scatter}
        onTouchStart={scatter}
        onClick={scatter}
      />
    </div>
  );
}

function daysUntilNewYear() {
  const now = new Date();
  const isNewYearsDay = now.getMonth() === 0 && now.getDate() === 1;
  const target = new Date(now.getFullYear() + (isNewYearsDay ? 0 : 1), 0, 1);
  return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
}

// Deliberately the most visually loud piece — glowing gradient card, pop-in entrance, a
// recurring shine sweep — the one effect the site owner specifically wanted to stand out.
function CountdownBanner({ s }) {
  const days = daysUntilNewYear();
  return (
    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 md:left-auto md:right-6 md:translate-x-0 ny-countdown-pop">
      <div className="relative bg-gradient-to-br from-red-600 via-rose-600 to-emerald-700 rounded-2xl px-6 py-4 shadow-2xl border-2 border-amber-300/70 ny-countdown-glow overflow-hidden max-w-[220px]">
        <span className="absolute inset-0 ny-countdown-shine" />
        <p className="relative text-white font-black text-sm md:text-base text-center leading-snug drop-shadow">
          🎄 {days <= 0 ? s.happyNewYear : s.daysLeft.replace("{n}", days)}
        </p>
      </div>
    </div>
  );
}

// Reads the admin-toggled settings (same getSettings/putSettings store as hero/energy) and
// layers the enabled festive effects over the whole page as a fixed, click-through overlay
// — never blocks interaction with the real content underneath.
export default function NewYearEffects() {
  const { t } = useLanguage();
  const s = t.adminPanel.newYear;
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    getSettings("newYear")
      .then(setSettings)
      .catch((error) => console.error("Yeni il ayarları yüklənərkən xəta:", error));
  }, []);

  if (!settings?.enabled) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[90] overflow-hidden" aria-hidden="true">
      {settings.lights && <Garland />}
      {settings.snow && <Snowfall />}
      {settings.elves && <SantaSleigh />}
      {settings.gifts && <CornerTree />}
      {settings.confetti && <SparkleBurst />}
      {settings.countdown && <CountdownBanner s={s} />}
    </div>
  );
}
