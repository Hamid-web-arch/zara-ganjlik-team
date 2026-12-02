import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listBriefings } from "../lib/api";
import { useAuthGuard } from "../hooks/useAuthGuard";
import { useLanguage } from "../lib/i18n/languageContext";
import { Reveal } from "../components/ui";

export default function BriefingsPage() {
  const { t } = useLanguage();
  const { authorized } = useAuthGuard();
  const [briefings, setBriefings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    listBriefings()
      .then(setBriefings)
      .catch((error) => {
        console.error("Breefinglər yüklənərkən xəta:", error);
        setFailed(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (authorized) load();
  }, [authorized, load]);

  if (!authorized) {
    return (
      <div className="fixed inset-0 bg-black flex justify-center items-center z-[9999]">
        <p className="text-[10px] tracking-[0.5em] uppercase text-white animate-pulse">{t.common.authenticating}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <div className="max-w-6xl mx-auto p-6 md:p-12">
        <div className="flex items-center justify-between mb-10 md:mb-12">
          <div>
            <h1 className="font-sync text-lg md:text-2xl font-bold tracking-tighter uppercase">{t.briefings.title}</h1>
            <p className="text-[9px] uppercase tracking-[0.4em] text-white/40 mt-1">{t.briefings.subtitle}</p>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-[9px] uppercase tracking-widest border border-white/10 px-4 py-2 hover:bg-white hover:text-black transition shrink-0"
          >
            <i className="fa-solid fa-arrow-left" />
            {t.common.back}
          </Link>
        </div>

        {loading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8" aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="space-y-3">
                <div className="aspect-video bg-white/5 rounded-sm animate-pulse" />
                <div className="h-2.5 w-2/3 bg-white/5 rounded animate-pulse" />
              </div>
            ))}
          </div>
        )}

        {!loading && failed && (
          <div role="alert" className="flex flex-col items-center gap-4 py-20 text-center">
            <i className="fa-solid fa-triangle-exclamation text-2xl text-red-400" />
            <p className="text-[10px] uppercase tracking-widest text-white/60">{t.briefings.loadError}</p>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-2 text-[9px] uppercase tracking-widest border border-white/20 px-5 py-2.5 hover:bg-white hover:text-black transition cursor-pointer"
            >
              <i className="fa-solid fa-rotate-right" />
              {t.briefings.retry}
            </button>
          </div>
        )}

        {!loading && !failed && briefings.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <i className="fa-solid fa-bullhorn text-2xl text-white/15" />
            <p className="text-white/30 text-[10px] uppercase tracking-widest">{t.briefings.empty}</p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
          {!loading && briefings.map((b, i) => (
            <Reveal key={b.id} delay={(i % 3) * 100}>
              <Link to={`/briefings/${b.id}`} className="group block">
                <div className="relative aspect-video bg-zinc-900 overflow-hidden rounded-sm border border-white/10 transition-all duration-500 group-hover:border-white/30 group-hover:-translate-y-1 group-hover:shadow-[0_20px_40px_-20px_rgba(255,255,255,0.15)]">
                  <video src={b.url} className="w-full h-full object-cover" muted preload="metadata" />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/30 transition-colors">
                    <i className="fa-solid fa-play text-white text-2xl opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </div>
                <p className="mt-3 text-[11px] tracking-wide text-white group-hover:text-white/70 transition-colors line-clamp-2">
                  {b.title}
                </p>
                <p className="text-[9px] uppercase tracking-widest text-white/30 mt-1 flex items-center gap-1.5">
                  <i className="fa-regular fa-calendar" />
                  {b.createdAt ? new Date(b.createdAt).toLocaleDateString() : ""}
                </p>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </div>
  );
}
