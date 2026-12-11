import { useEffect, useMemo, useState } from "react";
import { getSettings } from "../lib/api";
import { useLanguage } from "../lib/i18n/languageContext";

const BULB_COLORS = ["#ff4d4d", "#4dff88", "#ffd24d", "#4dc3ff", "#ff4dd2"];
const SPARKLE_GLYPHS = ["✨", "⭐", "❄"];
const SNOW_GLYPHS = ["❄", "❅", "❆"];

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
