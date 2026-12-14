import { useEffect, useState } from "react";
import { getSchedule } from "../lib/api";
import { normalizeName } from "../lib/scheduleParser";
import { useLanguage } from "../lib/i18n/languageContext";

const DAY_KEYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatHourRange(hours) {
  const nums = hours.map((h) => h.hour);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  return `${pad2(min)}:00–${pad2(max + 1)}:00`;
}

// Same "does this day actually involve work" logic as StaffSchedule's row rendering —
// kept in sync with it so a vacation/off/absent day is never reported as an upcoming shift.
function findUpcomingShift(schedule, startIdx) {
  for (let offset = 0; offset < 7; offset++) {
    const key = DAY_KEYS[(startIdx + offset) % 7];
    const day = schedule.days?.[key];
    const hasHours = (day?.hours?.length || 0) > 0;
    const workedButUndetailed = !hasHours && Number(day?.total) > 0;
    if (hasHours || workedButUndetailed) return { key, offset, day, hasHours };
  }
  return null;
}

// A quick "when do I next work" glance above the full weekly grid (StaffSchedule) — that
// component already explains a missing/not-yet-uploaded schedule, so this renders nothing
// in those cases rather than repeating the message.
export default function StaffNextShift({ employeeName, dark = true }) {
  const { t } = useLanguage();
  const s = t.staffProfile.nextShift;
  const sSchedule = t.staffSchedule;
  const [schedule, setSchedule] = useState(undefined); // undefined = loading, null = not found

  useEffect(() => {
    if (!employeeName) return;
    getSchedule()
      .then((data) => setSchedule(data ? data.byEmployee?.[normalizeName(employeeName)] || null : null))
      .catch((error) => {
        console.error("Növbəti növbə üçün qrafik yüklənərkən xəta:", error);
        setSchedule(null);
      });
  }, [employeeName]);

  if (!schedule) return null;

  const todayIdx = (new Date().getDay() + 6) % 7; // JS Sunday=0 → our Monday=0..Sunday=6
  const upcoming = findUpcomingShift(schedule, todayIdx);
  const dim40 = dark ? "text-white/40" : "text-gray-400";

  return (
    <div className={`mt-12 p-8 border rounded-sm ${dark ? "border-white/5 bg-white/5" : "border-gray-200 bg-gray-50"}`}>
      <h2 className="text-[10px] uppercase tracking-[0.3em] mb-4">{s.heading}</h2>
      {upcoming ? (
        <p className="text-sm tracking-widest">
          <span className="uppercase">
            {upcoming.offset === 0 ? s.today : upcoming.offset === 1 ? s.tomorrow : sSchedule.days[upcoming.key]}
          </span>
          {": "}
          {upcoming.hasHours ? formatHourRange(upcoming.day.hours) : sSchedule.noBreakdown}
        </p>
      ) : (
        <p className={`text-sm tracking-widest ${dim40}`}>{s.noUpcoming}</p>
      )}
    </div>
  );
}
