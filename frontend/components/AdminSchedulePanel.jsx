import { notify, confirmAsync } from "../lib/notify";
import { useEffect, useRef, useState } from "react";
import { getSchedule, putSchedule, listMembers } from "../lib/api";
import { normalizeName, parseScheduleWorkbook } from "../lib/scheduleParser";
import { exportScheduleXlsx, exportSchedulePdf, exportScheduleDocx, exportScheduleJpeg } from "../lib/exporters";
import { useLanguage } from "../lib/i18n/languageContext";

const DAY_KEYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const HOURS = Array.from({ length: 16 }, (_, i) => 6 + i); // 06:00–21:00, matches StaffSchedule.jsx

function emptyDay() {
  return { hours: {}, total: "", note: "" };
}
function emptyDays() {
  return Object.fromEntries(DAY_KEYS.map((k) => [k, emptyDay()]));
}

// The stored shape ({hours: [{hour, code}], total, note}) vs. the editor's own shape
// (hours keyed by hour number, for O(1) cell lookups) — converted at the load/save boundary.
function toEditableDay(day) {
  const hours = {};
  (day?.hours || []).forEach(({ hour, code }) => {
    hours[hour] = code;
  });
  return { hours, total: day?.total ?? "", note: day?.note ?? "" };
}
function fromEditableDay(day) {
  const hours = Object.entries(day.hours)
    .filter(([, code]) => String(code || "").trim() !== "")
    .map(([hour, code]) => ({ hour: Number(hour), code: String(code).trim() }))
    .sort((a, b) => a.hour - b.hour);
  return { hours, total: String(day.total ?? "").trim(), note: String(day.note ?? "").trim() || null };
}

// Builds the full grid's in-memory state from the member list + the stored schedule:
// grid[employeeKey][dayKey] = editable day, weeklyTotals[employeeKey] = string. Passing an
// empty byEmployee (e.g. {} from "Create New") gives every member a blank week.
function buildGrid(members, byEmployee) {
  const grid = {};
  const weeklyTotals = {};
  members.forEach((m) => {
    const entry = byEmployee?.[m.key];
    const dayMap = {};
    DAY_KEYS.forEach((dk) => {
      dayMap[dk] = toEditableDay(entry?.days?.[dk]);
    });
    grid[m.key] = dayMap;
    weeklyTotals[m.key] = entry?.weeklyTotal ?? "";
  });
  return { grid, weeklyTotals };
}

// Shared by all three tabs: staff+crew, deduplicated by normalized name, optionally
// filtered to one department (`scope`) — a section-scoped manager (see AdminSchedulePanel
// below) only ever sees/writes their own section's people, in every tab, including what an
// uploaded Excel file is allowed to match against.
async function loadScopedMembers(scope) {
  const [staff, crew] = await Promise.all([listMembers("staff"), listMembers("crew")]);
  const seen = new Set();
  const list = [];
  [...staff, ...crew].forEach((m) => {
    const name = (m.name || "").trim();
    const key = normalizeName(name);
    if (!name || seen.has(key)) return;
    if (scope && m.section !== scope) return;
    seen.add(key);
    list.push({ key, name, role: m.role || "", section: m.section || "" });
  });
  list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

// A filled hour cell gets a visible blue highlight + bold dark text so a glance down the
// column shows who's actually scheduled; an empty one stays a quiet gray instead of the
// same pale gray-on-gray for both states (hard to read either way otherwise).
function hourCellClass(hasValue) {
  const base = "w-11 text-center text-[10px] font-bold uppercase py-2 border rounded-sm outline-none transition-colors disabled:opacity-100";
  return hasValue
    ? `${base} bg-sky-50 text-sky-900 border-sky-300 focus:border-sky-900 focus:bg-sky-100`
    : `${base} bg-zinc-50 text-zinc-400 border-zinc-300 focus:border-zinc-900 focus:bg-white`;
}

const SIDE_FIELD_CLASS =
  "text-[10px] font-medium text-zinc-900 py-2 bg-zinc-50 border border-zinc-300 rounded-sm focus:border-zinc-900 focus:bg-white outline-none transition-colors disabled:opacity-100";

// Groups the many raw role codes (SHO, SHC, Cashier, J/cashier, CASHİER, SRK, VC, WD,
// SDAM, SDM, SOPM, SOPAM, SOPSS, SGM...) into the handful of teams the real Excel roster
// color-codes by manager/department — matches that file's spirit without hard-coding every
// exact abbreviation (new ones keep working, just falling into "other").
function roleBucket(role) {
  // Strip combining marks after NFD so "CASHİER" (Turkish dotted İ) folds the same as
  // "Cashier" instead of comparing as a different word.
  const r = String(role || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  if (!r) return "other";
  if (r.includes("cashier")) return "cashier";
  if (r === "srk") return "stockroom";
  if (r === "shc") return "support";
  if (r === "sho" || r === "sales assistant") return "floor";
  if (["sgm", "sdm", "sopm", "sopam", "sopss", "vc", "wd", "sdam"].includes(r) || r.includes("manager")) return "management";
  return "other";
}

const ROLE_COLORS = {
  floor: { dot: "bg-sky-500", text: "text-sky-700" },
  support: { dot: "bg-teal-500", text: "text-teal-700" },
  cashier: { dot: "bg-amber-500", text: "text-amber-700" },
  stockroom: { dot: "bg-orange-500", text: "text-orange-700" },
  management: { dot: "bg-violet-500", text: "text-violet-700" },
  other: { dot: "bg-zinc-300", text: "text-zinc-500" },
};
const ROLE_LEGEND = [
  { bucket: "floor", label: "SHO / Sales assistant" },
  { bucket: "support", label: "SHC" },
  { bucket: "cashier", label: "Cashier / J-cashier" },
  { bucket: "stockroom", label: "SRK" },
  { bucket: "management", label: "VC / SDM / SGM..." },
];

function tabClass(active) {
  return active
    ? "border border-sky-600 bg-sky-600 text-white text-[9px] font-bold tracking-widest px-4 py-2 uppercase transition cursor-pointer"
    : "border border-zinc-200 bg-transparent text-zinc-400 text-[9px] font-bold tracking-widest px-4 py-2 uppercase transition hover:border-zinc-400 cursor-pointer";
}

function UploadTab({ s, onSaved, scope }) {
  const [file, setFile] = useState(null);
  const [weekLabel, setWeekLabel] = useState("");
  const [uploading, setUploading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      notify(s.noFile);
      return;
    }

    setUploading(true);
    try {
      const [XLSX, scopedMembers] = await Promise.all([import("xlsx"), loadScopedMembers(scope)]);
      const employeeNames = scopedMembers.map((m) => ({ key: m.key, displayName: m.name }));

      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: "array" });
      const { byEmployee, conflicts } = parseScheduleWorkbook(XLSX, workbook, employeeNames);
      const matchedCount = Object.keys(byEmployee).length;

      const undetailedCount = Object.values(byEmployee).filter((entry) =>
        Object.values(entry.days).some((day) => (day.hours?.length || 0) === 0 && Number(day.total) > 0)
      ).length;

      await putSchedule(weekLabel.trim(), byEmployee, Object.keys(byEmployee));
      await onSaved();
      setFile(null);

      let message = s.success.replace("{m}", matchedCount).replace("{t}", employeeNames.length);
      if (undetailedCount > 0) {
        message += `\n\n${s.warnUndetailed.replace("{n}", undetailedCount)}`;
      }
      if (conflicts.length > 0) {
        const names = conflicts.map((c) => c.name).join(", ");
        message += `\n\n${s.warnConflicts.replace("{n}", conflicts.length).replace("{names}", names)}`;
      }
      notify(message);
    } catch (error) {
      console.error("Qrafik yüklənərkən xəta:", error);
      notify(s.saveError ? s.saveError + error.message : error.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col md:flex-row gap-4 items-start md:items-end">
      <div className="flex-1 space-y-2 w-full">
        <label className="text-[9px] uppercase tracking-widest text-zinc-400 block">{s.weekLabel}</label>
        <input
          type="text"
          value={weekLabel}
          onChange={(e) => setWeekLabel(e.target.value)}
          placeholder="13.07 - 19.07.2026"
          className="w-full bg-transparent border-b border-zinc-200 py-3 text-[10px] tracking-widest outline-none focus:border-zinc-900 transition-all text-zinc-900"
        />
      </div>
      <div className="flex-1 space-y-2 w-full">
        <label className="text-[9px] uppercase tracking-widest text-zinc-400 block">{s.excelFile}</label>
        <input
          type="file"
          accept=".xlsx,.xls"
          onChange={(e) => setFile(e.target.files[0] || null)}
          className="w-full bg-zinc-50 border border-zinc-200 py-3 px-4 text-[9px] outline-none cursor-pointer text-zinc-700"
        />
      </div>
      <button
        type="submit"
        disabled={uploading}
        className="bg-sky-600 text-white px-8 py-3 text-[9px] font-bold uppercase tracking-widest hover:bg-sky-700 transition disabled:opacity-40 whitespace-nowrap"
      >
        {uploading ? s.uploading : s.upload}
      </button>
    </form>
  );
}

function ManualEditorTab({ s, scheduleData, loadingSchedule, onSaved, scope }) {
  const { t } = useLanguage();
  const es = s.editor;
  const dayNames = t.staffSchedule.days;

  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [selected, setSelected] = useState("");
  const [weekLabel, setWeekLabel] = useState("");
  const weekLabelTouched = useRef(false);
  const [days, setDays] = useState(emptyDays);
  const [weeklyTotal, setWeeklyTotal] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(() => new Set());
  const [fillFrom, setFillFrom] = useState(HOURS[0]);
  const [fillTo, setFillTo] = useState(HOURS[HOURS.length - 1]);
  const [fillCode, setFillCode] = useState("");
  const cellRefs = useRef({});

  useEffect(() => {
    loadScopedMembers(scope)
      .then(setMembers)
      .catch((error) => console.error("İşçi siyahısı yüklənərkən xəta:", error))
      .finally(() => setLoadingMembers(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  useEffect(() => {
    if (scheduleData && !weekLabelTouched.current) setWeekLabel(scheduleData.weekLabel || "");
  }, [scheduleData]);

  const loadEmployee = (key) => {
    const entry = scheduleData?.byEmployee?.[key];
    const nextDays = emptyDays();
    DAY_KEYS.forEach((dk) => {
      nextDays[dk] = toEditableDay(entry?.days?.[dk]);
    });
    setDays(nextDays);
    setWeeklyTotal(entry?.weeklyTotal ?? "");
    setChecked(new Set());
    setDirty(false);
    setSelected(key);
  };

  const handleSelectEmployee = async (key) => {
    if (dirty && selected) {
      if (!(await confirmAsync(es.unsavedConfirm))) return;
    }
    if (!key) {
      setSelected("");
      return;
    }
    loadEmployee(key);
  };

  const setCell = (dayKey, hour, code) => {
    setDays((prev) => ({ ...prev, [dayKey]: { ...prev[dayKey], hours: { ...prev[dayKey].hours, [hour]: code } } }));
    setDirty(true);
  };
  const setDayField = (dayKey, field, value) => {
    setDays((prev) => ({ ...prev, [dayKey]: { ...prev[dayKey], [field]: value } }));
    setDirty(true);
  };

  const toggleChecked = (dayKey) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(dayKey)) next.delete(dayKey);
      else next.add(dayKey);
      return next;
    });
  };
  const toggleCheckAll = () => {
    setChecked((prev) => (prev.size === DAY_KEYS.length ? new Set() : new Set(DAY_KEYS)));
  };

  const applyFill = () => {
    if (checked.size === 0) {
      notify(es.selectDaysFirst);
      return;
    }
    const from = Math.min(fillFrom, fillTo);
    const to = Math.max(fillFrom, fillTo);
    setDays((prev) => {
      const next = { ...prev };
      checked.forEach((dayKey) => {
        const hours = { ...next[dayKey].hours };
        for (let h = from; h <= to; h++) hours[h] = fillCode;
        next[dayKey] = { ...next[dayKey], hours };
      });
      return next;
    });
    setDirty(true);
  };

  const clearSelected = () => {
    if (checked.size === 0) {
      notify(es.selectDaysFirst);
      return;
    }
    setDays((prev) => {
      const next = { ...prev };
      checked.forEach((dayKey) => {
        next[dayKey] = emptyDay();
      });
      return next;
    });
    setDirty(true);
  };

  const clearAll = () => {
    setDays(emptyDays());
    setWeeklyTotal("");
    setDirty(true);
  };

  const handleKeyNav = (e, dayIdx, hourIdx) => {
    const moves = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
    const move = moves[e.key];
    if (!move) return;
    const nextDay = dayIdx + move[0];
    const nextHour = hourIdx + move[1];
    const target = cellRefs.current[`${nextDay}-${nextHour}`];
    if (!target) return;
    e.preventDefault();
    target.focus();
    target.select?.();
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const fresh = await getSchedule(); // merge onto the latest snapshot, not a possibly-stale one
      const byEmployee = { ...(fresh?.byEmployee || {}) };
      const employeeDays = {};
      DAY_KEYS.forEach((dk) => {
        employeeDays[dk] = fromEditableDay(days[dk]);
      });
      byEmployee[selected] = { days: employeeDays, weeklyTotal: String(weeklyTotal ?? "").trim() || null };
      const label = weekLabel.trim() || fresh?.weekLabel || "";
      await putSchedule(label, byEmployee, [selected]);
      setDirty(false);
      notify(es.saved);
      onSaved();
    } catch (error) {
      console.error("Qrafik yadda saxlanarkən xəta:", error);
      notify(es.saveError + error.message);
    } finally {
      setSaving(false);
    }
  };

  if (loadingMembers || loadingSchedule) {
    return <p className="text-[10px] uppercase tracking-widest text-zinc-400 animate-pulse">{es.loading}</p>;
  }

  if (members.length === 0) {
    return <p className="text-[10px] uppercase tracking-widest text-zinc-400">{es.noEmployees}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row gap-4 md:items-end">
        <div className="flex-1 space-y-2 w-full">
          <label className="text-[9px] uppercase tracking-widest text-zinc-400 block">{es.pickEmployee}</label>
          <select
            value={selected}
            onChange={(e) => handleSelectEmployee(e.target.value)}
            className="w-full bg-transparent border-b border-zinc-200 py-3 text-[10px] tracking-widest outline-none focus:border-zinc-900 transition-all text-zinc-900"
          >
            <option value="">{es.pickPlaceholder}</option>
            {members.map((m) => (
              <option key={m.key} value={m.key}>
                {m.name}
                {m.role ? ` — ${m.role}` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1 space-y-2 w-full">
          <label className="text-[9px] uppercase tracking-widest text-zinc-400 block">{es.weekLabel}</label>
          <input
            type="text"
            value={weekLabel}
            onChange={(e) => {
              weekLabelTouched.current = true;
              setWeekLabel(e.target.value);
            }}
            placeholder="13.07 - 19.07.2026"
            className="w-full bg-transparent border-b border-zinc-200 py-3 text-[10px] tracking-widest outline-none focus:border-zinc-900 transition-all text-zinc-900"
          />
        </div>
        <div className="flex-1 space-y-2 w-full">
          <label className="text-[9px] uppercase tracking-widest text-zinc-400 block">{es.weeklyTotal}</label>
          <input
            type="text"
            value={weeklyTotal}
            onChange={(e) => {
              setWeeklyTotal(e.target.value);
              setDirty(true);
            }}
            className="w-full bg-transparent border-b border-zinc-200 py-3 text-[10px] tracking-widest outline-none focus:border-zinc-900 transition-all text-zinc-900"
          />
        </div>
      </div>

      {!selected ? (
        <p className="text-[10px] uppercase tracking-widest text-zinc-300 py-8 text-center">{es.pickPlaceholder}</p>
      ) : (
        <>
          <p className="text-[9px] text-zinc-400 tracking-wide">{es.hint}</p>

          {/* Quick-fill toolbar: check the day rows below, then paint a code across an
              hour range for all of them at once — the Excel-like "fill handle" shortcut
              a manager actually wants instead of typing every cell by hand. */}
          <div className="flex flex-wrap items-end gap-3 bg-zinc-50 border border-zinc-200 p-4 rounded-sm">
            <div className="space-y-1">
              <label className="text-[8px] uppercase tracking-widest text-zinc-400 block">{es.fillFrom}</label>
              <select
                value={fillFrom}
                onChange={(e) => setFillFrom(Number(e.target.value))}
                className="bg-white border border-zinc-200 text-[10px] px-2 py-2 outline-none"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[8px] uppercase tracking-widest text-zinc-400 block">{es.fillTo}</label>
              <select
                value={fillTo}
                onChange={(e) => setFillTo(Number(e.target.value))}
                className="bg-white border border-zinc-200 text-[10px] px-2 py-2 outline-none"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[8px] uppercase tracking-widest text-zinc-400 block">{es.fillCode}</label>
              <input
                type="text"
                value={fillCode}
                onChange={(e) => setFillCode(e.target.value)}
                maxLength={6}
                className="w-20 bg-white border border-zinc-200 text-[10px] px-2 py-2 outline-none uppercase"
              />
            </div>
            <button
              type="button"
              onClick={applyFill}
              className="bg-sky-600 text-white text-[9px] font-bold uppercase tracking-widest px-4 py-2 hover:bg-sky-700 transition cursor-pointer"
            >
              {es.apply}
            </button>
            <button
              type="button"
              onClick={clearSelected}
              className="border border-zinc-300 text-zinc-600 text-[9px] font-bold uppercase tracking-widest px-4 py-2 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition cursor-pointer"
            >
              {es.clearSelected}
            </button>
            <button
              type="button"
              onClick={clearAll}
              className="ml-auto border border-zinc-300 text-zinc-500 text-[9px] font-bold uppercase tracking-widest px-4 py-2 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition cursor-pointer"
            >
              {es.clearAll}
            </button>
          </div>

          <div className="overflow-x-auto border border-zinc-200 rounded-sm">
            <table className="w-full text-left border-collapse min-w-[1100px]">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-[9px] uppercase tracking-[0.15em] text-zinc-600">
                  <th className="p-2 text-center">
                    <input
                      type="checkbox"
                      checked={checked.size === DAY_KEYS.length}
                      onChange={toggleCheckAll}
                      title={es.selectAll}
                      className="cursor-pointer"
                    />
                  </th>
                  <th className="p-2 pr-4 whitespace-nowrap sticky left-0 bg-zinc-50">{es.day}</th>
                  {HOURS.map((h) => (
                    <th key={h} className="p-1 text-center font-normal w-11">
                      {String(h).padStart(2, "0")}
                    </th>
                  ))}
                  <th className="p-2 text-center w-16">{es.total}</th>
                  <th className="p-2 text-left w-40">{es.note}</th>
                </tr>
              </thead>
              <tbody>
                {DAY_KEYS.map((dayKey, dayIdx) => {
                  const day = days[dayKey];
                  const filledCount = Object.values(day.hours).filter((c) => String(c || "").trim() !== "").length;
                  return (
                    <tr key={dayKey} className="border-b border-zinc-100">
                      <td className="p-2 text-center">
                        <input
                          type="checkbox"
                          checked={checked.has(dayKey)}
                          onChange={() => toggleChecked(dayKey)}
                          className="cursor-pointer"
                        />
                      </td>
                      <td className="p-2 pr-4 text-[10px] font-semibold text-zinc-900 whitespace-nowrap sticky left-0 bg-white">
                        {dayNames[dayKey]}
                      </td>
                      {HOURS.map((h, hourIdx) => (
                        <td key={h} className="p-0.5">
                          <input
                            ref={(el) => {
                              cellRefs.current[`${dayIdx}-${hourIdx}`] = el;
                            }}
                            type="text"
                            value={day.hours[h] || ""}
                            onChange={(e) => setCell(dayKey, h, e.target.value)}
                            onKeyDown={(e) => handleKeyNav(e, dayIdx, hourIdx)}
                            onFocus={(e) => e.target.select()}
                            maxLength={4}
                            className={hourCellClass(String(day.hours[h] || "").trim() !== "")}
                          />
                        </td>
                      ))}
                      <td className="p-1">
                        <input
                          type="text"
                          value={day.total}
                          onChange={(e) => setDayField(dayKey, "total", e.target.value)}
                          placeholder={filledCount > 0 ? String(filledCount) : ""}
                          className={`w-14 text-center ${SIDE_FIELD_CLASS}`}
                        />
                      </td>
                      <td className="p-1">
                        <input
                          type="text"
                          list="moments-schedule-note-presets"
                          value={day.note}
                          onChange={(e) => setDayField(dayKey, "note", e.target.value)}
                          placeholder={es.notePh}
                          className={`w-36 px-2 ${SIDE_FIELD_CLASS}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <datalist id="moments-schedule-note-presets">
              <option value="off" />
              <option value="vacation" />
              <option value="sick leave" />
              <option value="ld" />
              <option value="absent" />
            </datalist>
          </div>
          <p className="text-[8px] text-zinc-400 tracking-wide">{es.noteHint}</p>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="bg-sky-600 text-white px-10 py-3 text-[9px] font-bold uppercase tracking-widest hover:bg-sky-700 transition disabled:opacity-40"
            >
              {saving ? es.saving : es.save}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Excel-like full-sheet editor: every employee is a row, one day tab is visible at a
// time (16 hour columns, same as the single-employee editor), and Save writes every
// employee's whole week at once — the "create a new schedule from scratch" surface the
// Upload tab's file dialog used to be the only way to reach.
function GridEditorTab({ s, scheduleData, loadingSchedule, onSaved, scope, readOnly = false, tableRef }) {
  const { t } = useLanguage();
  const es = s.editor;
  const dayNames = t.staffSchedule.days;

  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [weekLabel, setWeekLabel] = useState("");
  const weekLabelTouched = useRef(false);
  const [activeDay, setActiveDay] = useState(DAY_KEYS[0]);
  const [grid, setGrid] = useState({});
  const [weeklyTotals, setWeeklyTotals] = useState({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(() => new Set());
  const [fillFrom, setFillFrom] = useState(HOURS[0]);
  const [fillTo, setFillTo] = useState(HOURS[HOURS.length - 1]);
  const [fillCode, setFillCode] = useState("");
  // Only meaningful when `scope` is null (the owner's Tam Cədvəl, or the always-unscoped
  // Overview tab) — a scoped manager already only ever sees their own one section, so the
  // filter row stays hidden for them instead of offering buttons that do nothing new.
  const [sectionFilter, setSectionFilter] = useState("");
  const cellRefs = useRef({});
  const initializedRef = useRef(false);

  useEffect(() => {
    loadScopedMembers(scope)
      .then(setMembers)
      .catch((error) => console.error("İşçi siyahısı yüklənərkən xəta:", error))
      .finally(() => setLoadingMembers(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  const visibleMembers = sectionFilter ? members.filter((m) => m.section === sectionFilter) : members;

  // Built once members + the stored schedule are both in hand. Deliberately not re-run on
  // every scheduleData refresh after that (Save already applies local state directly) —
  // re-deriving here would discard whatever's in progress on another day's tab.
  useEffect(() => {
    if (initializedRef.current || loadingMembers || loadingSchedule || members.length === 0) return;
    const { grid: nextGrid, weeklyTotals: nextTotals } = buildGrid(members, scheduleData?.byEmployee);
    setGrid(nextGrid);
    setWeeklyTotals(nextTotals);
    if (!weekLabelTouched.current) setWeekLabel(scheduleData?.weekLabel || "");
    initializedRef.current = true;
  }, [loadingMembers, loadingSchedule, members, scheduleData]);

  const handleCreateNew = async () => {
    if (dirty && !(await confirmAsync(es.newConfirm))) return;
    const { grid: blankGrid, weeklyTotals: blankTotals } = buildGrid(members, {});
    setGrid(blankGrid);
    setWeeklyTotals(blankTotals);
    weekLabelTouched.current = true;
    setWeekLabel("");
    setChecked(new Set());
    setDirty(true);
  };

  const setCell = (empKey, hour, code) => {
    setGrid((prev) => ({
      ...prev,
      [empKey]: {
        ...prev[empKey],
        [activeDay]: { ...prev[empKey][activeDay], hours: { ...prev[empKey][activeDay].hours, [hour]: code } },
      },
    }));
    setDirty(true);
  };
  const setDayField = (empKey, field, value) => {
    setGrid((prev) => ({
      ...prev,
      [empKey]: { ...prev[empKey], [activeDay]: { ...prev[empKey][activeDay], [field]: value } },
    }));
    setDirty(true);
  };
  const setWeeklyTotal = (empKey, value) => {
    setWeeklyTotals((prev) => ({ ...prev, [empKey]: value }));
    setDirty(true);
  };

  const toggleChecked = (empKey) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(empKey)) next.delete(empKey);
      else next.add(empKey);
      return next;
    });
  };
  const toggleCheckAll = () => {
    setChecked((prev) => (prev.size === visibleMembers.length ? new Set() : new Set(visibleMembers.map((m) => m.key))));
  };

  const applyFill = () => {
    if (checked.size === 0) {
      notify(es.selectRowsFirst);
      return;
    }
    const from = Math.min(fillFrom, fillTo);
    const to = Math.max(fillFrom, fillTo);
    setGrid((prev) => {
      const next = { ...prev };
      checked.forEach((empKey) => {
        const day = next[empKey][activeDay];
        const hours = { ...day.hours };
        for (let h = from; h <= to; h++) hours[h] = fillCode;
        next[empKey] = { ...next[empKey], [activeDay]: { ...day, hours } };
      });
      return next;
    });
    setDirty(true);
  };

  const clearSelected = () => {
    if (checked.size === 0) {
      notify(es.selectRowsFirst);
      return;
    }
    setGrid((prev) => {
      const next = { ...prev };
      checked.forEach((empKey) => {
        next[empKey] = { ...next[empKey], [activeDay]: emptyDay() };
      });
      return next;
    });
    setDirty(true);
  };

  // Rows are employees here (not days, as in the single-employee tab) — Up/Down walks
  // the employee column, Left/Right the hour columns, same Excel-style feel either way.
  const handleKeyNav = (e, empIdx, hourIdx) => {
    const moves = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
    const move = moves[e.key];
    if (!move) return;
    const target = cellRefs.current[`${empIdx + move[0]}-${hourIdx + move[1]}`];
    if (!target) return;
    e.preventDefault();
    target.focus();
    target.select?.();
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const fresh = await getSchedule(); // merge onto the latest snapshot, not a possibly-stale one
      const byEmployee = { ...(fresh?.byEmployee || {}) };
      members.forEach((m) => {
        const employeeDays = {};
        DAY_KEYS.forEach((dk) => {
          employeeDays[dk] = fromEditableDay(grid[m.key][dk]);
        });
        byEmployee[m.key] = { days: employeeDays, weeklyTotal: String(weeklyTotals[m.key] ?? "").trim() || null };
      });
      const label = weekLabel.trim() || fresh?.weekLabel || "";
      await putSchedule(label, byEmployee, members.map((m) => m.key));
      setDirty(false);
      notify(es.savedAll);
      onSaved();
    } catch (error) {
      console.error("Qrafik yadda saxlanarkən xəta:", error);
      notify(es.saveError + error.message);
    } finally {
      setSaving(false);
    }
  };

  if (loadingMembers || loadingSchedule || !initializedRef.current) {
    return <p className="text-[10px] uppercase tracking-widest text-zinc-400 animate-pulse">{es.loading}</p>;
  }

  if (members.length === 0) {
    return <p className="text-[10px] uppercase tracking-widest text-zinc-400">{es.noEmployees}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row gap-4 md:items-end">
        <div className="flex-1 space-y-2 w-full">
          <label className="text-[9px] uppercase tracking-widest text-zinc-400 block">{es.weekLabel}</label>
          <input
            type="text"
            value={weekLabel}
            disabled={readOnly}
            onChange={(e) => {
              weekLabelTouched.current = true;
              setWeekLabel(e.target.value);
            }}
            placeholder="13.07 - 19.07.2026"
            className="w-full bg-transparent border-b border-zinc-200 py-3 text-[10px] tracking-widest outline-none focus:border-zinc-900 transition-all text-zinc-900 disabled:text-zinc-400"
          />
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={handleCreateNew}
            className="border border-sky-600 text-sky-600 text-[9px] font-bold uppercase tracking-widest px-6 py-3 hover:bg-sky-600 hover:text-white transition cursor-pointer whitespace-nowrap"
          >
            {es.createNew}
          </button>
        )}
      </div>

      <p className="text-[9px] text-zinc-400 tracking-wide">{readOnly ? es.overviewDesc : es.gridDesc}</p>

      <div className="flex flex-wrap gap-2 select-none">
        {DAY_KEYS.map((dayKey) => (
          <button
            key={dayKey}
            type="button"
            onClick={() => setActiveDay(dayKey)}
            className={tabClass(activeDay === dayKey)}
          >
            {dayNames[dayKey]}
          </button>
        ))}
      </div>

      {/* Reading ~15-20 rows at once across all three sections is hard to scan — these
          filter the table only (never what gets saved), so everyone sees one section at a
          time if they want to. Hidden for an already-scoped manager (see `scope` above),
          who only ever has one section's rows here anyway. */}
      {!scope && (
        <div className="flex flex-wrap gap-2 select-none">
          <button type="button" onClick={() => setSectionFilter("")} className={tabClass(sectionFilter === "")}>
            {es.allSections}
          </button>
          <button
            type="button"
            onClick={() => setSectionFilter("woman")}
            className={tabClass(sectionFilter === "woman")}
          >
            SRA
          </button>
          <button type="button" onClick={() => setSectionFilter("men")} className={tabClass(sectionFilter === "men")}>
            CRO
          </button>
          <button
            type="button"
            onClick={() => setSectionFilter("kids")}
            className={tabClass(sectionFilter === "kids")}
          >
            NIN
          </button>
        </div>
      )}

      {/* Legend for the colored dot next to each employee's name below — groups the many
          raw role codes into the handful of teams the real Excel roster color-codes. */}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {ROLE_LEGEND.map(({ bucket, label }) => (
          <span key={bucket} className="flex items-center gap-1.5 text-[8px] uppercase tracking-widest text-zinc-400">
            <span className={`inline-block w-2 h-2 rounded-full ${ROLE_COLORS[bucket].dot}`} />
            {label}
          </span>
        ))}
      </div>

      {/* Quick-fill toolbar: check employee rows below, then paint a code across an hour
          range for all of them at once, on the currently active day. */}
      {!readOnly && (
        <div className="flex flex-wrap items-end gap-3 bg-zinc-50 border border-zinc-200 p-4 rounded-sm">
          <div className="space-y-1">
            <label className="text-[8px] uppercase tracking-widest text-zinc-400 block">{es.fillFrom}</label>
            <select
              value={fillFrom}
              onChange={(e) => setFillFrom(Number(e.target.value))}
              className="bg-white border border-zinc-200 text-[10px] px-2 py-2 outline-none"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[8px] uppercase tracking-widest text-zinc-400 block">{es.fillTo}</label>
            <select
              value={fillTo}
              onChange={(e) => setFillTo(Number(e.target.value))}
              className="bg-white border border-zinc-200 text-[10px] px-2 py-2 outline-none"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[8px] uppercase tracking-widest text-zinc-400 block">{es.fillCode}</label>
            <input
              type="text"
              value={fillCode}
              onChange={(e) => setFillCode(e.target.value)}
              maxLength={6}
              className="w-20 bg-white border border-zinc-200 text-[10px] px-2 py-2 outline-none uppercase"
            />
          </div>
          <button
            type="button"
            onClick={applyFill}
            className="bg-sky-600 text-white text-[9px] font-bold uppercase tracking-widest px-4 py-2 hover:bg-sky-700 transition cursor-pointer"
          >
            {es.apply}
          </button>
          <button
            type="button"
            onClick={clearSelected}
            className="border border-zinc-300 text-zinc-600 text-[9px] font-bold uppercase tracking-widest px-4 py-2 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition cursor-pointer"
          >
            {es.clearSelected}
          </button>
        </div>
      )}

      <div ref={tableRef} className="overflow-x-auto border border-zinc-200 rounded-sm">
        <table className="w-full text-left border-collapse min-w-[1300px]">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50 text-[9px] uppercase tracking-[0.15em] text-zinc-600">
                {!readOnly && (
                  <th className="p-2 text-center">
                    <input
                      type="checkbox"
                      checked={checked.size === visibleMembers.length}
                      onChange={toggleCheckAll}
                      title={es.selectAll}
                      className="cursor-pointer"
                    />
                  </th>
                )}
              <th className="p-2 pr-4 whitespace-nowrap sticky left-0 bg-zinc-50">{es.employee}</th>
              {HOURS.map((h) => (
                <th key={h} className="p-1 text-center font-normal w-11">
                  {String(h).padStart(2, "0")}
                </th>
              ))}
              <th className="p-2 text-center w-16">{es.total}</th>
              <th className="p-2 text-left w-40">{es.note}</th>
              <th className="p-2 text-center w-20">{es.weeklyTotal}</th>
            </tr>
          </thead>
          <tbody>
            {visibleMembers.map((m, empIdx) => {
              const day = grid[m.key][activeDay];
              const filledCount = Object.values(day.hours).filter((c) => String(c || "").trim() !== "").length;
              return (
                <tr key={m.key} className="border-b border-zinc-100">
                  {!readOnly && (
                    <td className="p-2 text-center">
                      <input
                        type="checkbox"
                        checked={checked.has(m.key)}
                        onChange={() => toggleChecked(m.key)}
                        className="cursor-pointer"
                      />
                    </td>
                  )}
                  <td className="p-2 pr-4 text-[10px] font-semibold text-zinc-900 whitespace-nowrap sticky left-0 bg-white">
                    <span className={`inline-block w-2 h-2 rounded-full mr-1.5 align-middle ${ROLE_COLORS[roleBucket(m.role)].dot}`} />
                    {m.name}
                    {m.role ? <span className={`font-normal ${ROLE_COLORS[roleBucket(m.role)].text}`}> — {m.role}</span> : null}
                  </td>
                  {HOURS.map((h, hourIdx) => (
                    <td key={h} className="p-0.5">
                      <input
                        ref={(el) => {
                          cellRefs.current[`${empIdx}-${hourIdx}`] = el;
                        }}
                        type="text"
                        value={day.hours[h] || ""}
                        disabled={readOnly}
                        onChange={(e) => setCell(m.key, h, e.target.value)}
                        onKeyDown={(e) => handleKeyNav(e, empIdx, hourIdx)}
                        onFocus={(e) => e.target.select()}
                        maxLength={4}
                        className={hourCellClass(String(day.hours[h] || "").trim() !== "")}
                      />
                    </td>
                  ))}
                  <td className="p-1">
                    <input
                      type="text"
                      value={day.total}
                      disabled={readOnly}
                      onChange={(e) => setDayField(m.key, "total", e.target.value)}
                      placeholder={filledCount > 0 ? String(filledCount) : ""}
                      className={`w-14 text-center ${SIDE_FIELD_CLASS}`}
                    />
                  </td>
                  <td className="p-1">
                    <input
                      type="text"
                      list="moments-schedule-note-presets"
                      value={day.note}
                      disabled={readOnly}
                      onChange={(e) => setDayField(m.key, "note", e.target.value)}
                      placeholder={es.notePh}
                      className={`w-36 px-2 ${SIDE_FIELD_CLASS}`}
                    />
                  </td>
                  <td className="p-1">
                    <input
                      type="text"
                      value={weeklyTotals[m.key] ?? ""}
                      disabled={readOnly}
                      onChange={(e) => setWeeklyTotal(m.key, e.target.value)}
                      className={`w-16 text-center ${SIDE_FIELD_CLASS}`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <datalist id="moments-schedule-note-presets">
          <option value="off" />
          <option value="vacation" />
          <option value="sick leave" />
          <option value="ld" />
          <option value="absent" />
        </datalist>
      </div>
      {!readOnly && <p className="text-[8px] text-zinc-400 tracking-wide">{es.noteHint}</p>}

      {!readOnly && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="bg-sky-600 text-white px-10 py-3 text-[9px] font-bold uppercase tracking-widest hover:bg-sky-700 transition disabled:opacity-40"
          >
            {saving ? es.saving : es.save}
          </button>
        </div>
      )}
    </div>
  );
}

// Export dropdown: four lazy-loaded formats, all built from whatever is currently stored
// (the Overview tab's unfiltered, read-only view) — never unsaved in-progress edits.
function ExportMenu({ es, allMembers, scheduleData, dayNames, tableRef }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setOpen(false);
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      console.error("Qrafik ixrac edilərkən xəta:", error);
      notify(es.exportError + error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        className="border border-sky-600 text-sky-600 text-[9px] font-bold uppercase tracking-widest px-6 py-3 hover:bg-sky-600 hover:text-white transition cursor-pointer disabled:opacity-40 whitespace-nowrap"
      >
        {busy ? es.exporting : es.export}
      </button>
      {open && (
        <div className="absolute right-0 mt-1 bg-white border border-zinc-200 shadow-lg z-10 min-w-[160px]">
          <button
            type="button"
            onClick={() => run(() => exportScheduleXlsx(allMembers, scheduleData, dayNames))}
            className="block w-full text-left px-4 py-3 text-[9px] uppercase tracking-widest hover:bg-zinc-50 cursor-pointer"
          >
            Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => run(() => exportSchedulePdf(allMembers, scheduleData, dayNames))}
            className="block w-full text-left px-4 py-3 text-[9px] uppercase tracking-widest hover:bg-zinc-50 cursor-pointer"
          >
            PDF (.pdf)
          </button>
          <button
            type="button"
            onClick={() => run(() => exportScheduleDocx(allMembers, scheduleData, dayNames))}
            className="block w-full text-left px-4 py-3 text-[9px] uppercase tracking-widest hover:bg-zinc-50 cursor-pointer"
          >
            Word (.docx)
          </button>
          <button
            type="button"
            onClick={() => run(() => exportScheduleJpeg(tableRef.current, scheduleData?.weekLabel))}
            disabled={!tableRef.current}
            className="block w-full text-left px-4 py-3 text-[9px] uppercase tracking-widest hover:bg-zinc-50 cursor-pointer disabled:opacity-40"
          >
            Şəkil (.jpg){es.exportJpegHint ? <span className="block text-zinc-400 normal-case tracking-normal">{es.exportJpegHint}</span> : null}
          </button>
        </div>
      )}
    </div>
  );
}

export default function AdminSchedulePanel({ profile }) {
  const { t } = useLanguage();
  const s = t.adminPanel.schedule;
  const es = s.editor;
  const [tab, setTab] = useState("upload");
  const [scheduleData, setScheduleData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [allMembers, setAllMembers] = useState([]);
  const overviewTableRef = useRef(null);

  // The owner always sees/writes every section; a department manager (section set on
  // their own member row) is scoped to just that one in the Upload/Tam Cədvəl/Tək İşçi
  // tabs — enforced again server-side in scheduleHandler, this is just what the UI offers.
  const myScope = profile?.kind === "owner" ? null : profile?.section || null;
  const scopeLabel = myScope ? t.adminPanel.members.sectionOptions?.[myScope] || myScope : null;

  const refresh = () => {
    setLoading(true);
    return getSchedule()
      .then((data) => setScheduleData(data || { weekLabel: "", byEmployee: {} }))
      .catch((error) => console.error("Qrafik yüklənərkən xəta:", error))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    refresh();
    loadScopedMembers(null)
      .then(setAllMembers)
      .catch((error) => console.error("İşçi siyahısı yüklənərkən xəta:", error));
  }, []);

  const employeeCount = Object.keys(scheduleData?.byEmployee || {}).length;

  return (
    <div className="bg-white border border-zinc-200 p-4 md:p-8 rounded-sm">
      <div className="border-b border-zinc-200 pb-4 mb-6">
        <h2 className="font-sync text-xs tracking-widest uppercase text-zinc-900">{s.title}</h2>
        <p className="text-[9px] uppercase tracking-widest text-zinc-400 mt-1">{s.desc}</p>
        {scheduleData && (
          <p className="text-[9px] text-zinc-500 mt-2">
            {s.current} <span className="text-zinc-900">{scheduleData.weekLabel || s.untitledWeek}</span> —{" "}
            {s.foundFor.replace("{n}", employeeCount)}
          </p>
        )}
        {scopeLabel && (
          <p className="text-[9px] mt-2 inline-block bg-amber-50 text-amber-700 border border-amber-200 px-3 py-1 rounded-sm">
            {s.yourSection.replace("{section}", scopeLabel)}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 mb-6 select-none">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab("upload")} className={tabClass(tab === "upload")}>
            {s.tabUpload}
          </button>
          <button type="button" onClick={() => setTab("grid")} className={tabClass(tab === "grid")}>
            {s.tabGrid}
          </button>
          <button type="button" onClick={() => setTab("manual")} className={tabClass(tab === "manual")}>
            {s.tabManual}
          </button>
          <button type="button" onClick={() => setTab("overview")} className={tabClass(tab === "overview")}>
            {s.tabOverview}
          </button>
        </div>
        {(tab === "grid" || tab === "overview") && (
          <ExportMenu es={es} allMembers={allMembers} scheduleData={scheduleData} dayNames={t.staffSchedule.days} tableRef={overviewTableRef} />
        )}
      </div>

      {tab === "upload" && <UploadTab s={s} onSaved={refresh} scope={myScope} />}
      {tab === "grid" && (
        <GridEditorTab
          s={s}
          scheduleData={scheduleData}
          loadingSchedule={loading}
          onSaved={refresh}
          scope={myScope}
          tableRef={overviewTableRef}
        />
      )}
      {tab === "manual" && (
        <ManualEditorTab s={s} scheduleData={scheduleData} loadingSchedule={loading} onSaved={refresh} scope={myScope} />
      )}
      {tab === "overview" && (
        <GridEditorTab
          s={s}
          scheduleData={scheduleData}
          loadingSchedule={loading}
          onSaved={refresh}
          scope={null}
          readOnly
          tableRef={overviewTableRef}
        />
      )}
    </div>
  );
}
