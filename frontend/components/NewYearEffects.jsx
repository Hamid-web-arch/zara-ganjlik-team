import { useEffect, useMemo, useState } from "react";
import { getSettings } from "../lib/api";
import { useLanguage } from "../lib/i18n/languageContext";

const BULB_COLORS = ["#ff4d4d", "#4dff88", "#ffd24d", "#4dc3ff", "#ff4dd2"];
const CONFETTI_COLORS = ["#ff4d4d", "#4dff88", "#ffd24d", "#4dc3ff", "#ff4dd2", "#ffffff"];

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
      ❄
    </span>
  ));
}

function FloatingIcons({ emoji, count }) {
  const icons = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        left: 5 + Math.random() * 90,
        top: 8 + Math.random() * 78,
        size: 20 + Math.random() * 16,
        duration: 4 + Math.random() * 4,
        delay: -Math.random() * 6,
      })),
    [count]
  );
  return icons.map((ic) => (
    <span
      key={ic.id}
      className="absolute ny-float"
      style={{
        left: `${ic.left}%`,
        top: `${ic.top}%`,
        fontSize: ic.size,
        animationDuration: `${ic.duration}s`,
        animationDelay: `${ic.delay}s`,
      }}
    >
      {emoji}
    </span>
  ));
}

function GarlandLights() {
  const bulbs = useMemo(
    () => Array.from({ length: 24 }, (_, i) => ({ id: i, color: BULB_COLORS[i % BULB_COLORS.length], delay: i * 0.12 })),
    []
  );
  return (
    <div className="absolute top-0 left-0 w-full flex justify-between px-3 pt-1.5">
      {bulbs.map((b) => (
        <span
          key={b.id}
          className="w-2.5 h-2.5 rounded-full ny-bulb"
          style={{ backgroundColor: b.color, boxShadow: `0 0 6px 2px ${b.color}`, animationDelay: `${b.delay}s` }}
        />
      ))}
    </div>
  );
}

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        duration: 2.5 + Math.random() * 1.5,
        delay: Math.random() * 0.6,
        rotate: Math.random() * 360,
      })),
    []
  );
  return pieces.map((p) => (
    <span
      key={p.id}
      className="absolute top-0 w-2 h-3 ny-confetti"
      style={{
        left: `${p.left}%`,
        backgroundColor: p.color,
        animationDuration: `${p.duration}s`,
        animationDelay: `${p.delay}s`,
        "--ny-rotate": `${p.rotate}deg`,
      }}
    />
  ));
}

function daysUntilNewYear() {
  const now = new Date();
  const isNewYearsDay = now.getMonth() === 0 && now.getDate() === 1;
  const target = new Date(now.getFullYear() + (isNewYearsDay ? 0 : 1), 0, 1);
  return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
}

function CountdownBanner({ s }) {
  const days = daysUntilNewYear();
  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-black/70 text-white text-[9px] md:text-[10px] uppercase tracking-widest px-4 py-2 rounded-full backdrop-blur-sm border border-white/20 whitespace-nowrap">
      🎄 {days <= 0 ? s.happyNewYear : s.daysLeft.replace("{n}", days)}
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
      {settings.lights && <GarlandLights />}
      {settings.snow && <Snowfall />}
      {settings.elves && <FloatingIcons emoji="🧝" count={6} />}
      {settings.gifts && <FloatingIcons emoji="🎁" count={6} />}
      {settings.confetti && <Confetti />}
      {settings.countdown && <CountdownBanner s={s} />}
    </div>
  );
}
