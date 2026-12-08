import { useEffect, useMemo, useRef, useState } from "react";
import { getSettings } from "../lib/api";
import { useLanguage } from "../lib/i18n/languageContext";

const BULB_COLORS = ["#ff4d4d", "#4dff88", "#ffd24d", "#4dc3ff", "#ff4dd2"];
const SPARKLE_GLYPHS = ["✨", "⭐", "❄"];
const SNOW_GLYPHS = ["❄", "❅", "❆"];
// Set once a real hat image is saved into public/ (e.g. "/images/santa-hat.png") — until
// then SantaHat renders nothing rather than another hand-drawn placeholder.
const HAT_SRC = "";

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

// No real asset yet (a hand-drawn SVG attempt looked bad against real photography) — renders
// nothing until a proper image is supplied, rather than shipping another crude placeholder.
function SantaHat({ src }) {
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      className="absolute -top-[48%] -left-[10%] w-[28%] min-w-[30px] max-w-[70px] -rotate-[15deg] pointer-events-none select-none"
      style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,0.4))" }}
    />
  );
}

// A soft, rounded snow-drift silhouette sitting on the text's top edge. Plain white blended
// straight into the (also white) hero title, so this is tinted a touch icy-blue and carries
// its own drop-shadow to read as a separate object resting on top of the letters, not as
// part of the type. Fades out (via `dispersed`) instead of just vanishing on scatter.
function SnowCap({ dispersed }) {
  return (
    <svg
      viewBox="0 0 200 26"
      preserveAspectRatio="none"
      className={`absolute left-0 w-full transition-opacity duration-500 pointer-events-none select-none ${
        dispersed ? "opacity-0" : "opacity-100"
      }`}
      style={{ top: "-10%", height: "26%", filter: "drop-shadow(0 2px 2px rgba(20,60,110,0.35))" }}
      aria-hidden="true"
    >
      <path
        d="M0,26 L0,16 C4,8 10,8 14,14 C18,6 26,6 30,13 C34,5 44,5 48,12 C53,4 64,4 68,11 C73,4 84,4 88,11 C93,4 104,4 108,11 C113,4 124,4 128,11 C133,4 144,4 148,11 C153,4 163,4 167,11 C172,5 181,5 185,12 C189,6 196,7 200,15 L200,26 Z"
        fill="#f3faff"
      />
    </svg>
  );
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

// Wraps the hero title with a Santa hat + a cap of snow sitting on top — hovering (mouse)
// or touching (phone) scatters the snow into flakes, which settle back a few seconds later.
// Only active when New Year mode + the snow effect are both on; otherwise just the title.
export function SnowCapTitle({ children }) {
  const [settings, setSettings] = useState(null);
  const [dispersed, setDispersed] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const timeoutRef = useRef(null);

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
    timeoutRef.current = setTimeout(() => setDispersed(false), 4000);
  };

  return (
    <span className="relative inline-block" onMouseEnter={scatter} onTouchStart={scatter}>
      {children}
      <SantaHat src={HAT_SRC} />
      <SnowCap dispersed={dispersed} />
      {dispersed && <SnowBurst key={burstKey} />}
    </span>
  );
}

// Snow piled along the bottom edge of the Hero section, like a drift on the ground. Leans
// side to side as the cursor moves (a continuous sway, not a one-shot scatter like the
// title's snow cap) — tracked on `window` and fully pointer-events-none, so it can never
// block clicks on the scroll indicator or anything else underneath it.
export function HeroSnowDrift() {
  const [settings, setSettings] = useState(null);
  const [tilt, setTilt] = useState(0);

  useEffect(() => {
    getSettings("newYear")
      .then(setSettings)
      .catch((error) => console.error("Yeni il ayarları yüklənərkən xəta:", error));
  }, []);

  useEffect(() => {
    if (!settings?.enabled || !settings?.snow) return;
    const handleMove = (e) => setTilt((e.clientX / window.innerWidth - 0.5) * 14);
    window.addEventListener("mousemove", handleMove);
    return () => window.removeEventListener("mousemove", handleMove);
  }, [settings]);

  if (!settings?.enabled || !settings?.snow) return null;

  return (
    <div className="absolute bottom-0 left-0 w-full h-14 md:h-20 pointer-events-none overflow-visible" aria-hidden="true">
      <svg
        viewBox="0 0 400 60"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 w-full h-full transition-transform duration-300 ease-out"
        style={{ transform: `rotate(${tilt}deg)`, transformOrigin: "bottom center", filter: "drop-shadow(0 -2px 6px rgba(20,60,110,0.3))" }}
      >
        <path
          d="M0,60 L0,30 C20,10 40,22 60,14 C80,6 100,20 120,12 C140,4 160,18 180,10 C200,3 220,16 240,9 C260,2 280,15 300,8 C320,2 340,14 360,7 C375,3 390,12 400,20 L400,60 Z"
          fill="#f3faff"
        />
      </svg>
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
