import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getReport } from "../lib/api";
import { notify } from "../lib/notify";
import { REPORT_FORMATS } from "../lib/exporters";
import { useLanguage } from "../lib/i18n/languageContext";
import { EmptyState, ErrorState, SkeletonGrid, Spinner, StatCard } from "./ui";

// Admin "Hesabat" page: pick a day / month / custom range, see a summary of what the team
// did in that period, and download the exact same data as PDF, Excel, Word or CSV.

const pad = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDate = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join(".") : "");
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const SECTIONS = ["woman", "men", "kids"];
const SECTION_LABELS = { woman: "Woman", men: "Men", kids: "Kids" };
const KIND_LABELS = { staff: "Staff", crew: "Crew" };
const SERIES = [
  { key: "moments", color: "bg-fuchsia-500" },
  { key: "comments", color: "bg-amber-500" },
  { key: "trainingOpens", color: "bg-sky-500" },
  { key: "trainingCompletions", color: "bg-emerald-500" },
];
// Past this many days the chart groups by month — 60+ thin daily bars stop being readable.
const MAX_DAILY_BARS = 62;

function formatDuration(seconds, s) {
  const total = Math.round((seconds || 0) / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? s.hours.replace("{h}", h).replace("{m}", m) : s.minutes.replace("{m}", m);
}

/** Resolves the picker state into an inclusive { from, to } plus human labels. */
function resolvePeriod({ mode, day, month, year, rangeFrom, rangeTo }, s) {
  if (mode === "monthly") {
    const from = `${year}-${pad(month + 1)}-01`;
    const to = toISO(new Date(year, month + 1, 0));
    return { from, to, label: `${s.months[month]} ${year}`, fileTag: `${year}-${pad(month + 1)}` };
  }
  if (mode === "range") {
    const label = rangeFrom === rangeTo ? fmtDate(rangeFrom) : `${fmtDate(rangeFrom)} – ${fmtDate(rangeTo)}`;
    return { from: rangeFrom, to: rangeTo, label, fileTag: `${rangeFrom}_${rangeTo}` };
  }
  return { from: day, to: day, label: fmtDate(day), fileTag: day };
}

/** Daily rows, or monthly buckets for long ranges — shared by the chart and the exports. */
function bucketize(daily, s) {
  if (!daily || daily.length <= MAX_DAILY_BARS) {
    return { monthly: false, buckets: (daily || []).map((d) => ({ ...d, label: fmtDate(d.day).slice(0, 5), fullLabel: fmtDate(d.day) })) };
  }
  const map = new Map();
  daily.forEach((d) => {
    const key = d.day.slice(0, 7);
    if (!map.has(key)) {
      const [y, m] = key.split("-").map(Number);
      map.set(key, { day: key, label: `${s.months[m - 1].slice(0, 3)} ${String(y).slice(2)}`, fullLabel: `${s.months[m - 1]} ${y}`, moments: 0, comments: 0, trainingOpens: 0, trainingCompletions: 0 });
    }
    const b = map.get(key);
    SERIES.forEach(({ key: k }) => (b[k] += d[k]));
  });
  return { monthly: true, buckets: [...map.values()] };
}

function ActivityChart({ buckets, s }) {
  const max = Math.max(1, ...buckets.map((b) => SERIES.reduce((sum, { key }) => sum + b[key], 0)));
  const labelEvery = Math.ceil(buckets.length / 12);
  return (
    <div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mb-4">
        {SERIES.map(({ key, color }) => (
          <span key={key} className="inline-flex items-center gap-1.5 text-[9px] uppercase tracking-widest text-zinc-500">
            <span className={`w-2.5 h-2.5 rounded-sm ${color}`} />
            {s.series[key]}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto">
        <div className="flex items-end gap-[3px] h-44 border-b border-zinc-200" style={{ minWidth: buckets.length * 14 }}>
          {buckets.map((b, i) => {
            const total = SERIES.reduce((sum, { key }) => sum + b[key], 0);
            const tooltip = [b.fullLabel, ...SERIES.map(({ key }) => `${s.series[key]}: ${b[key]}`)].join("\n");
            return (
              <div key={b.day} className="group flex-1 h-full flex flex-col justify-end min-w-[8px]" title={tooltip}>
                <div
                  className="bar-grow flex flex-col-reverse rounded-t-sm overflow-hidden transition-opacity group-hover:opacity-80"
                  style={{ height: `${(total / max) * 100}%`, animationDelay: `${Math.min(i * 15, 600)}ms` }}
                >
                  {SERIES.map(({ key, color }) => (b[key] > 0 ? <div key={key} className={color} style={{ flexGrow: b[key] }} /> : null))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex gap-[3px] mt-1" style={{ minWidth: buckets.length * 14 }}>
          {buckets.map((b, i) => (
            <span key={b.day} className="flex-1 min-w-[8px] text-[8px] text-zinc-400 text-center whitespace-nowrap overflow-visible">
              {i % labelEvery === 0 ? b.label : ""}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function SortableTh({ col, label, sort, setSort, align = "left" }) {
  const active = sort.key === col;
  return (
    <th scope="col" className={`px-3 py-2 font-bold text-${align}`}>
      <button
        type="button"
        onClick={() => setSort((prev) => ({ key: col, dir: prev.key === col && prev.dir === "desc" ? "asc" : "desc" }))}
        className={`inline-flex items-center gap-1 uppercase tracking-widest cursor-pointer hover:text-zinc-900 ${active ? "text-zinc-900" : ""}`}
      >
        {label}
        <i className={`fa-solid ${active ? (sort.dir === "desc" ? "fa-sort-down" : "fa-sort-up") : "fa-sort"} text-[8px] opacity-60`} />
      </button>
    </th>
  );
}

function SectionCard({ icon, title, right, children }) {
  return (
    <section className="bg-white border border-zinc-200 rounded-sm p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-900">
          <i className={`fa-solid ${icon} text-orange-600`} />
          {title}
        </h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function DownloadMenu({ onExport, exporting, disabled, s }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled || !!exporting}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="btn-shine inline-flex items-center gap-2 bg-orange-600 text-white px-5 py-3 text-[9px] font-bold uppercase tracking-widest hover:bg-orange-700 transition disabled:opacity-40 cursor-pointer"
      >
        {exporting ? <Spinner /> : <i className="fa-solid fa-download" />}
        {exporting ? s.downloading : s.download}
        <i className={`fa-solid fa-chevron-down text-[8px] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="menu" className="page-enter absolute right-0 mt-2 w-44 bg-white border border-zinc-200 shadow-xl rounded-sm z-20 overflow-hidden">
          {REPORT_FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onExport(f);
              }}
              className="flex items-center gap-3 w-full px-4 py-3 text-left text-[10px] uppercase tracking-widest text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
            >
              <i className={`fa-solid ${f.icon} ${f.color} w-4 text-center`} />
              {f.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminReportsPanel() {
  const { t } = useLanguage();
  const s = t.adminPanel.reports;
  const today = useMemo(() => new Date(), []);

  const [mode, setMode] = useState("daily");
  const [day, setDay] = useState(() => toISO(today));
  const [month, setMonth] = useState(today.getMonth());
  const [year, setYear] = useState(today.getFullYear());
  const [rangeFrom, setRangeFrom] = useState(() => toISO(addDays(today, -6)));
  const [rangeTo, setRangeTo] = useState(() => toISO(today));

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(null);
  const [sectionFilter, setSectionFilter] = useState("all");
  const [onlyActive, setOnlyActive] = useState(false);
  const [sort, setSort] = useState({ key: "completed", dir: "desc" });
  const requestId = useRef(0);

  const period = resolvePeriod({ mode, day, month, year, rangeFrom, rangeTo }, s);
  const invalidRange = !period.from || !period.to || period.from > period.to;

  const load = useCallback(async () => {
    if (invalidRange) return;
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const data = await getReport(period.from, period.to);
      if (id === requestId.current) setReport(data);
    } catch (err) {
      if (id === requestId.current) setError(err.message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [period.from, period.to, invalidRange]);

  useEffect(() => {
    load();
  }, [load]);

  const applyPreset = (preset) => {
    const now = new Date();
    if (preset === "today" || preset === "yesterday") {
      setMode("daily");
      setDay(toISO(preset === "today" ? now : addDays(now, -1)));
    } else if (preset === "last7") {
      setMode("range");
      setRangeFrom(toISO(addDays(now, -6)));
      setRangeTo(toISO(now));
    } else {
      const d = preset === "thisMonth" ? now : new Date(now.getFullYear(), now.getMonth() - 1, 1);
      setMode("monthly");
      setMonth(d.getMonth());
      setYear(d.getFullYear());
    }
  };

  // Only use data that belongs to the period currently picked — while a new period loads,
  // the previous numbers stay visible (dimmed) but are never exported under the new title.
  const current = report && report.period.from === period.from && report.period.to === period.to ? report : null;
  const shown = current || report;
  const summary = shown?.summary;

  const members = useMemo(() => {
    if (!shown) return [];
    const isActive = (m) => m.opened + m.completed + m.moments + m.comments > 0;
    const rows = shown.members.filter((m) => (sectionFilter === "all" || m.section === sectionFilter) && (!onlyActive || isActive(m)));
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir || a.name.localeCompare(b.name);
      return String(av || "").localeCompare(String(bv || ""), "az") * dir;
    });
  }, [shown, sectionFilter, onlyActive, sort]);

  const { monthly, buckets } = useMemo(() => bucketize(shown?.daily, s), [shown, s]);
  const hasActivity =
    !!summary &&
    summary.momentsSubmitted + summary.comments + summary.briefings + summary.trainingsCreated + summary.trainingOpens + summary.trainingCompletions + summary.newMembers > 0;

  const buildModel = () => {
    const c = s.cols;
    const st = s.stats;
    const filterNote = [sectionFilter !== "all" ? SECTION_LABELS[sectionFilter] : null, onlyActive ? s.onlyActive : null].filter(Boolean).join(", ");
    return {
      title: `${s.reportFor}: ${period.label}`,
      subtitle: `${s.generatedAt}: ${new Date().toLocaleString("az-AZ")}`,
      fileTag: period.fileTag,
      sections: [
        {
          title: s.summary,
          head: [s.metric, s.value],
          rows: [
            [st.totalMembers, summary.totalMembers],
            [st.newMembers, summary.newMembers],
            [st.momentsSubmitted, summary.momentsSubmitted],
            [st.momentsApproved, summary.momentsApproved],
            [st.momentsPending, summary.momentsPending],
            [st.momentLikes, summary.momentLikes],
            [st.comments, summary.comments],
            [st.briefings, summary.briefings],
            [st.trainingsCreated, summary.trainingsCreated],
            [st.trainingOpens, summary.trainingOpens],
            [st.trainingCompletions, summary.trainingCompletions],
            [st.timeSpent, formatDuration(summary.secondsSpent, s)],
            [st.activeLearners, `${summary.activeLearners} / ${summary.totalMembers}`],
          ],
        },
        {
          title: `${s.chartTitle} (${monthly ? s.chartMonthly : s.chartDaily})`,
          head: [s.date, ...SERIES.map(({ key }) => s.series[key])],
          rows: buckets.map((b) => [b.fullLabel, ...SERIES.map(({ key }) => b[key])]),
        },
        {
          title: filterNote ? `${s.membersTitle} (${filterNote})` : s.membersTitle,
          head: [c.name, c.role, c.section, c.kind, c.opened, c.completed, c.time, c.moments, c.comments],
          rows: members.map((m) => [m.name, m.role, SECTION_LABELS[m.section] || "—", KIND_LABELS[m.kind] || m.kind, m.opened, m.completed, formatDuration(m.secondsSpent, s), m.moments, m.comments]),
          empty: s.noMembers,
        },
        {
          title: s.trainingsTitle,
          head: [c.title, c.type, c.created, c.opened, c.completed, s.stats.completionRate],
          rows: shown.trainings.map((tr) => [
            tr.title,
            tr.fileType,
            fmtDate(tr.createdAt),
            tr.opened,
            tr.completed,
            `${tr.totalOpened ? Math.round((tr.totalCompleted / tr.totalOpened) * 100) : 0}%`,
          ]),
          empty: s.noTrainings,
        },
        {
          title: s.briefingsTitle,
          head: [c.title, c.created, c.reactions, c.comments],
          rows: shown.briefings.map((b) => [b.title, fmtDate(b.createdAt), b.reactions, b.comments]),
          empty: s.noBriefings,
        },
      ],
    };
  };

  const handleExport = async (format) => {
    if (!current) return;
    setExporting(format.id);
    try {
      await format.run(buildModel());
      notify(s.downloaded.replace("{format}", format.label), "success");
    } catch (err) {
      console.error("Hesabat ixrac xətası:", err);
      notify(s.downloadError + err.message, "error");
    } finally {
      setExporting(null);
    }
  };

  const tabClass = (active) =>
    `inline-flex items-center gap-2 px-4 py-2.5 text-[9px] font-bold uppercase tracking-widest border transition cursor-pointer ${
      active ? "bg-orange-600 border-orange-600 text-white" : "border-zinc-200 text-zinc-500 hover:border-orange-300 hover:text-orange-700"
    }`;
  const inputClass = "bg-transparent border border-zinc-200 px-3 py-2 text-[11px] text-zinc-900 outline-none focus:border-zinc-900 rounded-sm";
  const labelClass = "flex flex-col gap-1 text-[9px] uppercase tracking-widest text-zinc-400";

  return (
    <div className="space-y-6">
      {/* Header + period picker */}
      <div className="bg-white border border-zinc-200 p-4 md:p-6 rounded-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-4">
          <div>
            <h2 className="font-sync text-xs tracking-widest uppercase text-zinc-900 flex items-center gap-2">
              <i className="fa-solid fa-chart-line text-orange-600" />
              {s.title}
            </h2>
            <p className="text-[9px] uppercase tracking-widest text-zinc-400 mt-1">{s.desc}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={load}
              disabled={loading || invalidRange}
              title={s.refresh}
              aria-label={s.refresh}
              className="w-10 h-10 inline-flex items-center justify-center border border-zinc-200 text-zinc-500 hover:text-zinc-900 hover:border-zinc-400 transition disabled:opacity-40 cursor-pointer"
            >
              <i className={`fa-solid fa-rotate-right ${loading ? "fa-spin" : ""}`} />
            </button>
            <DownloadMenu onExport={handleExport} exporting={exporting} disabled={!current || loading} s={s} />
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist">
          {[
            ["daily", "fa-calendar-day", s.modeDaily],
            ["monthly", "fa-calendar", s.modeMonthly],
            ["range", "fa-calendar-week", s.modeRange],
          ].map(([id, icon, label]) => (
            <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)} className={tabClass(mode === id)}>
              <i className={`fa-solid ${icon}`} />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-4">
          {mode === "daily" && (
            <label className={labelClass}>
              {s.day}
              <input type="date" value={day} max={toISO(today)} onChange={(e) => e.target.value && setDay(e.target.value)} className={inputClass} />
            </label>
          )}
          {mode === "monthly" && (
            <>
              <label className={labelClass}>
                {s.month}
                <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className={inputClass}>
                  {s.months.map((name, i) => (
                    <option key={name} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                {s.year}
                <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={inputClass}>
                  {Array.from({ length: 5 }, (_, i) => today.getFullYear() - i).map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {mode === "range" && (
            <>
              <label className={labelClass}>
                {s.from}
                <input type="date" value={rangeFrom} max={rangeTo || undefined} onChange={(e) => e.target.value && setRangeFrom(e.target.value)} className={inputClass} />
              </label>
              <label className={labelClass}>
                {s.to}
                <input type="date" value={rangeTo} min={rangeFrom || undefined} onChange={(e) => e.target.value && setRangeTo(e.target.value)} className={inputClass} />
              </label>
            </>
          )}

          <div className="flex flex-wrap gap-1.5">
            {Object.entries(s.presets).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className="px-3 py-1.5 text-[9px] uppercase tracking-widest border border-dashed border-zinc-300 text-zinc-500 hover:border-orange-400 hover:text-orange-700 transition rounded-full cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-[10px] uppercase tracking-[0.2em] text-zinc-900 font-bold flex items-center gap-2">
          <i className="fa-regular fa-calendar-check text-orange-600" />
          {s.reportFor}: {period.label}
        </p>
        {invalidRange && (
          <p role="alert" className="text-[10px] tracking-wide text-red-600 flex items-center gap-2">
            <i className="fa-solid fa-circle-exclamation" />
            {s.invalidRange}
          </p>
        )}
      </div>

      {/* Body */}
      {error && !loading ? (
        <ErrorState title={s.loadError} message={error} onRetry={load} retryLabel={s.retry} />
      ) : !shown ? (
        <div className="space-y-4">
          <SkeletonGrid count={8} />
          <div className="skeleton h-56 rounded-sm" />
        </div>
      ) : (
        <div className={`space-y-6 transition-opacity ${loading ? "opacity-50 pointer-events-none" : ""}`} aria-busy={loading}>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            <StatCard icon="fa-users" accent="indigo" label={s.stats.totalMembers} value={summary.totalMembers} hint={`+${summary.newMembers} ${s.stats.newMembers.toLowerCase()}`} />
            <StatCard
              icon="fa-film"
              accent="fuchsia"
              label={s.stats.momentsSubmitted}
              value={summary.momentsSubmitted}
              hint={s.approvedPending.replace("{a}", summary.momentsApproved).replace("{p}", summary.momentsPending)}
            />
            <StatCard icon="fa-heart" accent="rose" label={s.stats.momentLikes} value={summary.momentLikes} />
            <StatCard icon="fa-comments" accent="amber" label={s.stats.comments} value={summary.comments} />
            <StatCard icon="fa-bullhorn" accent="orange" label={s.stats.briefings} value={summary.briefings} />
            <StatCard icon="fa-graduation-cap" accent="emerald" label={s.stats.trainingsCreated} value={summary.trainingsCreated} />
            <StatCard icon="fa-book-open" accent="sky" label={s.stats.trainingOpens} value={summary.trainingOpens} />
            <StatCard icon="fa-circle-check" accent="teal" label={s.stats.trainingCompletions} value={summary.trainingCompletions} />
            <StatCard icon="fa-clock" accent="violet" label={s.stats.timeSpent} value={formatDuration(summary.secondsSpent, s)} />
            <StatCard
              icon="fa-user-graduate"
              accent="cyan"
              label={s.stats.activeLearners}
              value={summary.activeLearners}
              hint={s.ofTotal.replace("{n}", summary.totalMembers)}
            />
          </div>

          <SectionCard icon="fa-chart-column" title={`${s.chartTitle} · ${monthly ? s.chartMonthly : s.chartDaily}`}>
            {hasActivity ? <ActivityChart buckets={buckets} s={s} /> : <EmptyState icon="fa-chart-simple" title={s.noActivity} hint={s.noActivityHint} />}
          </SectionCard>

          <SectionCard
            icon="fa-id-badge"
            title={s.membersTitle}
            right={
              <div className="flex flex-wrap items-center gap-2">
                {["all", ...SECTIONS].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSectionFilter(sec)}
                    className={`px-3 py-1.5 text-[9px] uppercase tracking-widest border rounded-full transition cursor-pointer ${
                      sectionFilter === sec ? "bg-zinc-900 border-zinc-900 text-white" : "border-zinc-200 text-zinc-500 hover:border-zinc-400"
                    }`}
                  >
                    {sec === "all" ? s.allSections : SECTION_LABELS[sec]}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1.5 text-[9px] uppercase tracking-widest text-zinc-500 cursor-pointer ml-1">
                  <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} className="accent-orange-600" />
                  {s.onlyActive}
                </label>
              </div>
            }
          >
            {members.length === 0 ? (
              <EmptyState icon="fa-user-slash" title={s.noMembers} />
            ) : (
              <div className="overflow-x-auto -mx-4 md:mx-0">
                <table className="w-full text-[11px] text-zinc-700 min-w-[720px]">
                  <thead className="text-[9px] text-zinc-400 border-b border-zinc-200">
                    <tr>
                      <SortableTh col="name" label={s.cols.name} sort={sort} setSort={setSort} />
                      <SortableTh col="role" label={s.cols.role} sort={sort} setSort={setSort} />
                      <SortableTh col="section" label={s.cols.section} sort={sort} setSort={setSort} />
                      <SortableTh col="opened" label={s.cols.opened} sort={sort} setSort={setSort} align="right" />
                      <SortableTh col="completed" label={s.cols.completed} sort={sort} setSort={setSort} align="right" />
                      <SortableTh col="secondsSpent" label={s.cols.time} sort={sort} setSort={setSort} align="right" />
                      <SortableTh col="moments" label={s.cols.moments} sort={sort} setSort={setSort} align="right" />
                      <SortableTh col="comments" label={s.cols.comments} sort={sort} setSort={setSort} align="right" />
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={`${m.kind}-${m.name}-${m.role}`} className="border-b border-zinc-100 hover:bg-zinc-50 transition">
                        <td className="px-3 py-2 font-medium text-zinc-900">
                          {m.name}
                          <span className="ml-2 text-[8px] uppercase tracking-widest text-zinc-400">{KIND_LABELS[m.kind]}</span>
                        </td>
                        <td className="px-3 py-2">{m.role}</td>
                        <td className="px-3 py-2">{SECTION_LABELS[m.section] || "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.opened}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.completed}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatDuration(m.secondsSpent, s)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.moments}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.comments}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <SectionCard icon="fa-graduation-cap" title={s.trainingsTitle}>
              {shown.trainings.length === 0 ? (
                <EmptyState icon="fa-book" title={s.noTrainings} />
              ) : (
                <ul className="divide-y divide-zinc-100">
                  {shown.trainings.map((tr) => {
                    const pct = tr.totalOpened ? Math.round((tr.totalCompleted / tr.totalOpened) * 100) : 0;
                    return (
                      <li key={`${tr.title}-${tr.createdAt}`} className="py-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-[11px] font-medium text-zinc-900 truncate">{tr.title}</p>
                          <span className="shrink-0 text-[9px] uppercase tracking-widest text-zinc-400">{fmtDate(tr.createdAt)}</span>
                        </div>
                        <div className="flex items-center gap-3 text-[10px] text-zinc-500">
                          <span><i className="fa-solid fa-book-open mr-1 text-sky-500" />{tr.opened}</span>
                          <span><i className="fa-solid fa-circle-check mr-1 text-emerald-500" />{tr.completed}</span>
                          <div className="flex-1 h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500 rounded-full transition-all duration-700" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="tabular-nums w-9 text-right" title={s.stats.completionRate}>{pct}%</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>

            <SectionCard icon="fa-bullhorn" title={s.briefingsTitle}>
              {shown.briefings.length === 0 ? (
                <EmptyState icon="fa-bullhorn" title={s.noBriefings} />
              ) : (
                <ul className="divide-y divide-zinc-100">
                  {shown.briefings.map((b) => (
                    <li key={`${b.title}-${b.createdAt}`} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-zinc-900 truncate">{b.title}</p>
                        <p className="text-[9px] uppercase tracking-widest text-zinc-400">{fmtDate(b.createdAt)}</p>
                      </div>
                      <div className="shrink-0 flex items-center gap-3 text-[10px] text-zinc-500">
                        <span title={s.cols.reactions}><i className="fa-solid fa-face-smile mr-1 text-amber-500" />{b.reactions}</span>
                        <span title={s.cols.comments}><i className="fa-solid fa-comment mr-1 text-sky-500" />{b.comments}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>

          <p className="text-[9px] tracking-wide text-zinc-400 flex items-center gap-2">
            <i className="fa-solid fa-circle-info" />
            {s.note}
          </p>
        </div>
      )}
    </div>
  );
}
