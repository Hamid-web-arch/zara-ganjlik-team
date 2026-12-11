import { notify } from "../lib/notify";
import { useEffect, useState } from "react";
import { getSettings, putSettings } from "../lib/api";
import { useLanguage } from "../lib/i18n/languageContext";

const DEFAULTS = { enabled: false, snow: true, elves: true, gifts: true, lights: true, countdown: true, confetti: true };

// Every individual effect toggle, in the order they're shown — new ones just get appended
// here and to DEFAULTS above, nothing else has to change.
const EFFECTS = ["snow", "elves", "gifts", "lights", "countdown", "confetti"];

export default function NewYearSettingsPanel() {
  const { t } = useLanguage();
  const s = t.adminPanel.newYear;
  const [settings, setSettings] = useState(DEFAULTS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSettings("newYear")
      .then((data) => setSettings(data ? { ...DEFAULTS, ...data } : DEFAULTS))
      .catch((error) => console.error("Yeni il ayarları yüklənərkən xəta:", error));
  }, []);

  const toggle = (key) => setSettings((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleSave = async () => {
    setSaving(true);
    try {
      await putSettings("newYear", settings);
      notify(s.saved);
    } catch (error) {
      console.error("Yeni il ayarları yadda saxlanarkən xəta:", error);
      notify(s.saveError + error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-zinc-200 p-6 md:p-8 rounded-sm space-y-8">
      <div>
        <h2 className="text-[20px] uppercase tracking-widest text-zinc-900 font-bold mb-1">{s.title}</h2>
        <p className="text-[9px] uppercase tracking-widest text-zinc-400">{s.desc}</p>
      </div>

      <label className="flex items-start gap-4 bg-emerald-50 border border-emerald-200 rounded-sm p-5 cursor-pointer">
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={() => toggle("enabled")}
          className="mt-0.5 w-5 h-5 accent-emerald-600 cursor-pointer"
        />
        <span>
          <span className="block text-sm font-bold text-zinc-900">{s.masterLabel}</span>
          <span className="block text-[10px] text-zinc-500 mt-1">{s.masterHint}</span>
        </span>
      </label>

      <div className="space-y-3">
        <p className="text-[9px] uppercase tracking-widest text-zinc-400">{s.effects}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {EFFECTS.map((key) => (
            <label
              key={key}
              className={`flex items-start gap-3 border rounded-sm p-4 cursor-pointer transition ${
                settings.enabled ? "border-zinc-200 hover:border-emerald-300" : "border-zinc-100 opacity-50"
              }`}
            >
              <input
                type="checkbox"
                checked={settings[key]}
                onChange={() => toggle(key)}
                disabled={!settings.enabled}
                className="mt-0.5 w-4 h-4 accent-emerald-600 cursor-pointer disabled:cursor-not-allowed"
              />
              <span>
                <span className="block text-[11px] font-bold text-zinc-900">{s[key]}</span>
                <span className="block text-[9px] text-zinc-500 mt-0.5">{s[`${key}Hint`]}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="bg-emerald-600 text-white px-12 py-4 text-[9px] font-bold uppercase tracking-widest hover:bg-emerald-700 transition disabled:opacity-40"
      >
        {saving ? s.saving : s.save}
      </button>
    </div>
  );
}
