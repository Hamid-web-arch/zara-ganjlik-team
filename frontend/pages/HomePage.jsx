import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getSettings, listMembers } from "../lib/api";
import TeamSwiper from "../components/TeamSwiper";
import { useLanguage } from "../lib/i18n/languageContext";
import LanguageSwitcher from "../components/LanguageSwitcher";
import { BackToTop, CountUp, Reveal, ScrollProgressBar } from "../components/ui";
import NewYearEffects from "../components/NewYearEffects";

const DEFAULT_HERO_IMAGE = "https://images.unsplash.com/photo-1441986300917-64674bd600d8";
const DEFAULT_ENERGY_VIDEO = "https://vjs.zencdn.net/v/oceans.mp4";

// Store section names, not brand copy, so they stay the same word in every language.
const SECTIONS = ["Woman", "Men", "Kids"];
const SECTION_ICONS = { Woman: "fa-person-dress", Men: "fa-person", Kids: "fa-child-reaching" };
// One icon per "6 basics" card and per core-value card, in the same order as the copy.
const BASICS_ICONS = ["fa-face-smile", "fa-handshake-angle", "fa-shirt", "fa-door-open", "fa-cash-register", "fa-user-tie"];
const CORE_ICONS = ["fa-arrow-trend-up", "fa-comments", "fa-bolt", "fa-scale-balanced"];

export default function HomePage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState(SECTIONS[0]);
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("site-theme") === "dark";
    } catch {
      return false;
    }
  });
  const [heroTitle, setHeroTitle] = useState("Ganjlik 6615");
  const [heroImage, setHeroImage] = useState(DEFAULT_HERO_IMAGE);
  const [energyVideo, setEnergyVideo] = useState(DEFAULT_ENERGY_VIDEO);
  const showcaseVideoRef = useRef(null);
  const [teamCounts, setTeamCounts] = useState({ crew: 0, staff: 0 });

  // Public lists (the team directory below reads them signed out too) — just counted here
  // for the animated "by the numbers" strip.
  useEffect(() => {
    Promise.all([listMembers("crew"), listMembers("staff")])
      .then(([crew, staff]) => setTeamCounts({ crew: crew.length, staff: staff.length }))
      .catch((error) => console.error("Komanda sayı yüklənərkən xəta:", error));
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 50);
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("site-theme", dark ? "dark" : "light");
    } catch {
      // ignore (private browsing, storage disabled, etc.)
    }
  }, [dark]);

  useEffect(() => {
    getSettings("hero")
      .then((data) => {
        if (data?.title) setHeroTitle(data.title);
        if (data?.image) setHeroImage(data.image);
      })
      .catch((error) => console.error("Hero ayarları yüklənərkən xəta:", error));
  }, []);

  useEffect(() => {
    getSettings("energy")
      .then((data) => {
        if (data?.videoUrl) setEnergyVideo(data.videoUrl);
      })
      .catch((error) => console.error("Video ayarları yüklənərkən xəta:", error));
  }, []);

  useEffect(() => {
    const video = showcaseVideoRef.current;
    if (!video) return;
    video.load();
  }, [energyVideo]);

  useEffect(() => {
    const video = showcaseVideoRef.current;
    if (!video) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <div>
      <NewYearEffects />
      <ScrollProgressBar className={dark ? "bg-white" : "bg-black mix-blend-difference"} />
      <BackToTop label={t.footer.backToTop} dark={dark} />
      <header
        className={`fixed top-0 left-0 w-full z-[100] transition-all duration-500 border-b border-solid px-6 md:px-12 ${
          scrolled
            ? dark
              ? "bg-zinc-950 border-zinc-800 py-4"
              : "bg-white border-gray-200 py-4"
            : "bg-transparent border-transparent py-8"
        }`}
      >
        <nav
          className={`flex justify-between items-center transition-all duration-500 ${
            scrolled ? (dark ? "text-white" : "text-black") : "text-white mix-blend-difference"
          }`}
        >
          <h1 className="text-xl font-black tracking-tighter">
            GNC. <span className="font-light italic text-sm tracking-normal">Ganjlik Mall</span>
          </h1>

          <div className="flex items-center gap-8">
            <ul className="hidden md:flex gap-10">
              <li>
                <a
                  href="#team-section"
                  className="text-[10px] uppercase tracking-[0.4em] font-light hover:opacity-50 transition"
                >
                  {t.nav.staff}
                </a>
              </li>
              <li>
                <Link
                  to="/moments"
                  className="text-[10px] uppercase tracking-[0.4em] font-light hover:opacity-50 transition"
                >
                  {t.nav.moments}
                </Link>
              </li>
            </ul>

            <div className="hidden md:block w-[1px] h-4 bg-white/30" />

            <LanguageSwitcher />

            <button
              type="button"
              onClick={() => setDark((v) => !v)}
              className="hidden md:block hover:opacity-50 transition cursor-pointer text-xs"
              title={dark ? t.nav.lightMode : t.nav.darkMode}
              aria-label={dark ? t.nav.lightMode : t.nav.darkMode}
            >
              <i className={`fa-solid ${dark ? "fa-sun" : "fa-moon"}`} />
            </button>

            <div className="hidden md:block w-[1px] h-4 bg-white/30" />

            <div className="flex gap-6">
              <Link to="/auth" className="text-[10px] uppercase tracking-[0.4em] font-bold hover:opacity-50 transition">
                {t.nav.login}
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden text-base px-1 -mr-1"
              aria-label={t.nav.menu}
              aria-expanded={mobileMenuOpen}
            >
              <i className={`fa-solid ${mobileMenuOpen ? "fa-xmark" : "fa-bars"}`} />
            </button>
          </div>
        </nav>

      </header>

      {/* Rendered with its own solid background (not inside <header>) so it stays
          legible regardless of the header's transparent/white scroll state. */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed top-0 left-0 w-full z-[99] bg-black text-white pt-24 pb-8 px-6 flex flex-col gap-6 border-b border-white/10">
          <a
            href="#team-section"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-3 text-[11px] uppercase tracking-[0.4em] font-light"
          >
            <i className="fa-solid fa-users w-4 text-center text-white/50" />
            {t.nav.staff}
          </a>
          <Link
            to="/moments"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-3 text-[11px] uppercase tracking-[0.4em] font-light"
          >
            <i className="fa-solid fa-film w-4 text-center text-white/50" />
            {t.nav.moments}
          </Link>
          <Link
            to="/auth"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-3 text-[11px] uppercase tracking-[0.4em] font-light"
          >
            <i className="fa-solid fa-right-to-bracket w-4 text-center text-white/50" />
            {t.nav.login}
          </Link>
          <button
            type="button"
            onClick={() => setDark((v) => !v)}
            className="flex items-center gap-3 text-[11px] uppercase tracking-[0.4em] font-light"
          >
            <i className={`fa-solid ${dark ? "fa-sun" : "fa-moon"} w-4 text-center text-white/50`} />
            {dark ? t.nav.lightMode : t.nav.darkMode}
          </button>
        </div>
      )}

      {/* HERO SECTION */}
      <section className="relative h-dvh flex items-center justify-center overflow-hidden">
        <img src={heroImage} className="absolute w-full h-full object-cover opacity-40 animate-infinite-zoom" alt="" />

        <div className="relative z-10 text-center px-4 animate-entrance">
          <span className="text-[10px] uppercase tracking-[0.6em] mb-6 block text-white/60">{t.hero.eyebrow}</span>
          <h1 className="text-6xl md:text-[120px] font-black leading-none uppercase tracking-tighter text-white">
            <span>{heroTitle}</span> <br />
            <span className="text-outline font-fashion italic lowercase tracking-normal font-light">{t.hero.team}</span>
          </h1>
          <p className="mt-8 text-gray-400 font-light text-sm md:text-base max-w-lg mx-auto leading-relaxed uppercase tracking-widest">
            {t.hero.subtitle}
          </p>
        </div>

        <a
          href="#team-stats"
          className="absolute bottom-10 left-1/2 -translate-x-1/2 animate-bounce opacity-40 hover:opacity-90 transition-opacity text-white flex flex-col items-center gap-2"
        >
          <span className="text-[9px] uppercase tracking-widest">{t.hero.scroll}</span>
          <i className="fa-solid fa-chevron-down text-[10px]" />
        </a>
      </section>

      {/* TEAM BY THE NUMBERS — animated counters */}
      <section id="team-stats" className={`py-16 md:py-20 px-6 border-b ${dark ? "bg-zinc-950 text-white border-zinc-900" : "bg-white text-black border-gray-100"}`}>
        <div className="max-w-6xl mx-auto">
          <Reveal className="text-center mb-10">
            <span className={`text-[10px] uppercase tracking-[0.5em] block ${dark ? "text-zinc-500" : "text-gray-500"}`}>{t.stats.eyebrow}</span>
            <h2 className="text-3xl md:text-4xl font-black uppercase tracking-tighter mt-2">{t.stats.title}</h2>
          </Reveal>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-6">
            {[
              { icon: "fa-users", value: teamCounts.crew + teamCounts.staff, label: t.stats.members },
              { icon: "fa-people-group", value: teamCounts.crew, label: t.stats.crew },
              { icon: "fa-user-tie", value: teamCounts.staff, label: t.stats.staff },
              { icon: "fa-store", value: SECTIONS.length, label: t.stats.sections },
            ].map((stat, i) => (
              <Reveal
                key={stat.label}
                delay={i * 100}
                className={`hover-lift group p-6 md:p-8 rounded-sm border text-center ${dark ? "bg-zinc-900 border-zinc-800" : "bg-gray-50 border-gray-100"}`}
              >
                <i className={`fa-solid ${stat.icon} text-xl mb-4 block transition-transform duration-500 group-hover:scale-125 ${dark ? "text-zinc-500" : "text-gray-400"}`} />
                <CountUp value={stat.value} className="block text-4xl md:text-5xl font-black tracking-tighter" />
                <span className={`mt-2 block text-[10px] uppercase tracking-[0.3em] font-bold ${dark ? "text-zinc-500" : "text-gray-600"}`}>{stat.label}</span>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* VIDEO SECTION */}
      <section className="py-24 bg-black overflow-hidden">
        <div className="max-w-[1400px] mx-auto px-6">
          <div className="relative h-[70vh] bg-gradient-to-br from-zinc-800 via-zinc-900 to-black group overflow-hidden rounded-sm border border-white/10">
            <div
              className="absolute inset-0 opacity-25 pointer-events-none"
              style={{
                backgroundImage: "radial-gradient(rgba(255,255,255,0.25) 1px, transparent 1px)",
                backgroundSize: "28px 28px",
              }}
            />

            <video
              ref={showcaseVideoRef}
              muted
              loop
              playsInline
              preload="none"
              className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-70 transition-opacity duration-1000"
            >
              <source src={energyVideo} type="video/mp4" />
              {t.video.unsupported}
            </video>

            <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/40 pointer-events-none" />

            <div className="absolute inset-0 flex flex-col justify-center items-center text-center p-10 z-10">
              <span className="text-[10px] uppercase tracking-[0.8em] text-white/60 mb-6 block">
                {t.video.essence}
              </span>

              <Reveal as="h2" className="text-6xl md:text-9xl font-fashion italic text-white tracking-tighter">
                {t.video.energy} <span className="text-outline">{t.video.energyOutline}</span>
              </Reveal>

              <Reveal className="mt-12" variant="zoom">
                <button
                  onClick={() => navigate("/moments")}
                  className="relative group/btn overflow-hidden px-16 py-4 border border-white/30 text-white text-[10px] uppercase tracking-[0.5em] transition-all duration-500 hover:border-white hover:text-black cursor-pointer"
                >
                  <span className="relative z-10 inline-flex items-center gap-3">
                    <i className="fa-solid fa-play text-[8px]" />
                    {t.video.explore}
                    <i className="fa-solid fa-arrow-right text-[8px] transition-transform duration-500 group-hover/btn:translate-x-1" />
                  </span>
                  <div className="absolute inset-0 bg-white translate-y-full group-hover/btn:translate-y-0 transition-transform duration-500 ease-out" />
                </button>
              </Reveal>
            </div>
          </div>
        </div>
      </section>

      {/* Store Philosophy */}
      <section className={`py-24 px-6 ${dark ? "bg-zinc-950 text-white" : "bg-white text-black"}`}>
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-16 items-center">
          <Reveal variant="left" className="space-y-6">
            <h2 className="text-4xl font-black uppercase tracking-tighter leading-none">
              {t.philosophy.title} <span className="font-fashion italic font-light lowercase text-5xl">{t.philosophy.titleAccent}</span>
            </h2>
            <p
              className={`font-light leading-relaxed border-l-2 pl-6 ${
                dark ? "text-zinc-400 border-white" : "text-gray-600 border-black"
              }`}
            >
              {t.philosophy.text}
            </p>

            <div className="grid grid-cols-2 gap-4 pt-6">
              <div className={`hover-lift p-6 rounded-sm border ${dark ? "bg-zinc-900 border-zinc-800" : "bg-gray-50 border-gray-100"}`}>
                <i className={`fa-solid fa-trophy mb-3 block ${dark ? "text-zinc-500" : "text-gray-400"}`} />
                <span className="block text-3xl font-bold">
                  #<CountUp value={1} />
                </span>
                <span className={`text-[10px] uppercase tracking-widest font-bold ${dark ? "text-zinc-500" : "text-gray-600"}`}>
                  {t.philosophy.statTeam}
                </span>
              </div>
              <div className={`hover-lift p-6 rounded-sm border ${dark ? "bg-zinc-900 border-zinc-800" : "bg-gray-50 border-gray-100"}`}>
                <i className={`fa-solid fa-clock mb-3 block ${dark ? "text-zinc-500" : "text-gray-400"}`} />
                <span className="block text-3xl font-bold">
                  <CountUp value={24} suffix="/7" />
                </span>
                <span className={`text-[10px] uppercase tracking-widest font-bold ${dark ? "text-zinc-500" : "text-gray-600"}`}>
                  {t.philosophy.statActive}
                </span>
              </div>
            </div>
          </Reveal>

          <Reveal variant="right" className="relative group">
            <div className="absolute inset-0 border-[10px] border-black/5 -m-4 group-hover:m-0 transition-all duration-500" />
            <img
              src={DEFAULT_HERO_IMAGE}
              loading="lazy"
              decoding="async"
              className="w-full h-[400px] object-cover transition duration-700 shadow-2xl"
              alt=""
            />
          </Reveal>
        </div>
      </section>

      {/* Professional Standards & Values */}
      <section className={`py-24 ${dark ? "bg-zinc-950 text-zinc-50" : "bg-[#fafafa] text-[#1a1a1a]"}`}>
        <div className="max-w-[1400px] mx-auto px-8">
          <div
            className={`flex flex-col md:flex-row justify-between items-center md:items-end mb-10 md:mb-20 border-b pb-6 md:pb-10 text-center md:text-left w-full px-4 md:px-0 ${
              dark ? "border-zinc-800" : "border-gray-200"
            }`}
          >
            <Reveal className="max-w-2xl w-full">
              <span className={`text-xs uppercase tracking-[0.3em] mb-2 md:mb-4 block italic ${dark ? "text-zinc-500" : "text-gray-600"}`}>
                {t.basics.eyebrow}
              </span>
              <h2 className="text-4xl md:text-7xl font-['Playfair_Display'] font-light tracking-tighter uppercase leading-none mb-4 md:mb-0">
                {t.basics.title}
              </h2>
            </Reveal>
            <p className={`text-xs md:text-sm max-w-xs mx-auto md:mx-0 mt-2 md:mt-0 leading-relaxed uppercase ${dark ? "text-zinc-500" : "text-gray-600"}`}>
              {t.basics.subtitle}
            </p>
          </div>

          <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-[1px] border ${dark ? "bg-zinc-800 border-zinc-800" : "bg-gray-200 border-gray-200"}`}>
            {t.basics.cards.map((card, i) => (
              <Reveal
                key={card.n}
                delay={(i % 3) * 120}
                className={`group p-8 md:p-12 h-auto md:h-[350px] flex flex-col justify-between transition-all duration-700 ease-in-out cursor-default ${
                  dark ? "bg-zinc-900 hover:bg-white" : "bg-white hover:bg-black"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <span
                      className={`text-[10px] font-bold tracking-widest transition-colors uppercase ${
                        dark ? "text-zinc-500 group-hover:text-zinc-500" : "text-gray-600 group-hover:text-gray-500"
                      }`}
                    >
                      {card.n}
                    </span>
                    <span
                      className={`w-10 h-10 shrink-0 rounded-full border flex items-center justify-center transition-all duration-500 group-hover:rotate-[360deg] ${
                        dark ? "border-zinc-700 text-zinc-400 group-hover:border-black/20 group-hover:text-black" : "border-gray-200 text-gray-500 group-hover:border-white/30 group-hover:text-white"
                      }`}
                    >
                      <i className={`fa-solid ${BASICS_ICONS[i] || "fa-star"} text-sm`} />
                    </span>
                  </div>
                  <h3
                    className={`text-xl md:text-2xl mt-4 md:mt-6 uppercase tracking-tight transition-colors font-medium ${
                      dark ? "text-white group-hover:text-black" : "group-hover:text-white"
                    }`}
                  >
                    {card.title}
                  </h3>
                </div>
                <div className="overflow-hidden mt-4 md:mt-0">
                  <p
                    className={`text-sm leading-relaxed transform translate-y-0 md:translate-y-20 group-hover:translate-y-0 transition-all duration-500 ${
                      dark ? "text-zinc-400 group-hover:text-zinc-700" : "text-gray-600 group-hover:text-gray-300"
                    } ${card.italic ? "italic" : ""}`}
                  >
                    {card.text}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Core Values - sticky stack */}
      <section className={`py-24 px-6 md:px-16 font-sans relative overflow-hidden ${dark ? "bg-zinc-950" : "bg-white"}`}>
        <div className={`absolute top-10 left-10 w-32 h-[1px] ${dark ? "bg-white/5" : "bg-black/5"}`} />
        <div className="absolute bottom-10 right-10 flex gap-2">
          <div className={`w-3 h-3 rounded-full ${dark ? "bg-white/10" : "bg-black/10"}`} />
          <div className={`w-3 h-3 rounded-full ${dark ? "bg-white/10" : "bg-black/10"}`} />
          <div className={`w-3 h-3 rounded-full ${dark ? "bg-white/10" : "bg-black/10"}`} />
        </div>

        <div className="max-w-[1200px] mx-auto flex flex-col lg:flex-row gap-20 items-start relative z-10">
          <div className="lg:w-1/3 lg:sticky lg:top-20">
            <Reveal variant="left" className="relative">
              <h2 className={`text-6xl font-light tracking-tighter leading-[0.8] uppercase ${dark ? "text-white" : "text-black"}`}>
                {t.coreValues.title}
                <br />
                <span className="font-serif italic lowercase text-gray-500 tracking-normal">{t.coreValues.titleAccent}</span>
              </h2>

              <div className="mt-12 space-y-8">
                <div className="flex items-center gap-4">
                  <div className={`h-[1px] w-20 ${dark ? "bg-white" : "bg-black"}`} />
                  <div className={`w-2 h-2 border rotate-45 ${dark ? "border-white" : "border-black"}`} />
                </div>
                <p className={`text-[11px] uppercase tracking-[0.25em] leading-relaxed max-w-[220px] ${dark ? "text-white" : "text-black"}`}>
                  {t.coreValues.subtitle}
                </p>
              </div>
            </Reveal>
          </div>

          <div
            className="lg:w-2/3 w-full h-[500px] overflow-y-scroll pr-4 relative scrollbar-hide"
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
          >
            {[
              { ...t.coreValues.cards[0], bg: "bg-black", top: "top-0", z: "z-10", shadow: "shadow-2xl" },
              { ...t.coreValues.cards[1], bg: "bg-[#1a1a1a]", top: "top-6", z: "z-20", shadow: "shadow-[-10px_-20px_40px_rgba(0,0,0,0.2)] border border-white/5" },
              { ...t.coreValues.cards[2], bg: "bg-[#222222]", top: "top-12", z: "z-30", shadow: "shadow-[-10px_-20px_50px_rgba(0,0,0,0.3)] border border-white/5" },
              { ...t.coreValues.cards[3], bg: "bg-[#2a2a2a]", top: "top-18", z: "z-40", shadow: "shadow-[-10px_-20px_60px_rgba(0,0,0,0.4)] border border-white/5" },
            ].map((card, i) => (
              <div key={card.n} className={`sticky ${card.top} ${card.z} mb-6 h-[240px]`}>
                <div
                  className={`${card.bg} text-white w-full h-full p-10 flex flex-col justify-between rounded-[2rem] ${card.shadow} transition-transform duration-500 hover:scale-[0.98]`}
                >
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-medium tracking-[0.5em] text-gray-500 uppercase font-mono">
                      {card.n}
                    </span>
                    <span className="w-9 h-9 rounded-full border border-white/15 flex items-center justify-center text-white/60">
                      <i className={`fa-solid ${CORE_ICONS[i] || "fa-star"} text-xs`} />
                    </span>
                  </div>
                  <div>
                    <h3 className="text-2xl font-light tracking-widest uppercase mb-3">{card.title}</h3>
                    <p className="text-[12px] text-gray-400 leading-relaxed max-w-md">{card.text}</p>
                  </div>
                </div>
              </div>
            ))}

            <div className="sticky top-24 z-50 h-[240px]">
              <div className="bg-white text-black w-full h-full p-10 flex flex-col justify-between rounded-[2rem] shadow-[-10px_-30px_70px_rgba(0,0,0,0.15)] border border-black/5 transition-transform duration-500 hover:scale-[0.98]">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-bold tracking-[0.5em] text-black uppercase font-mono">
                    {t.coreValues.excellence.n}
                  </span>
                  <span className="w-9 h-9 rounded-full bg-black flex items-center justify-center text-white">
                    <i className="fa-solid fa-crown text-xs" />
                  </span>
                </div>
                <div>
                  <h3 className="text-2xl font-light tracking-widest uppercase mb-3">{t.coreValues.excellence.title}</h3>
                  <p className="text-[12px] text-gray-600 leading-relaxed max-w-md font-medium">
                    {t.coreValues.excellence.text}
                  </p>
                </div>
              </div>
            </div>

            <div className="h-[120px]" />
          </div>
        </div>
      </section>

      {/* THE STAFF */}
      <section id="team-section" className="py-24 bg-black overflow-hidden select-none">
        <div className="max-w-7xl mx-auto px-6 space-y-10">
          <Reveal className="space-y-1">
            <span className="text-[8px] uppercase tracking-[0.6em] text-white/30 flex items-center gap-2">
              <i className="fa-solid fa-address-book" />
              {t.staff.teamDirectory}
            </span>
          </Reveal>

          <div className="flex flex-wrap gap-3">
            {SECTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setActiveSection(sec)}
                aria-pressed={activeSection === sec}
                className={`inline-flex items-center gap-2 px-6 md:px-8 py-3 text-[10px] uppercase tracking-[0.3em] font-bold border transition duration-300 hover:-translate-y-0.5 cursor-pointer ${
                  activeSection === sec
                    ? "bg-white text-black border-white"
                    : "border-white/20 text-white/50 hover:border-white/50 hover:text-white"
                }`}
              >
                <i className={`fa-solid ${SECTION_ICONS[sec]}`} />
                {sec}
              </button>
            ))}
          </div>

          <div className="space-y-20">
            <div className="relative group/row">
              <div className="mb-8 space-y-1">
                <Reveal as="h2" variant="left" className="font-sync text-xl md:text-2xl font-bold tracking-tighter text-white uppercase">
                  {t.staff.theCrew}
                </Reveal>
              </div>
              <TeamSwiper
                collectionName="crew"
                section={activeSection.toLowerCase()}
                swiperClass="crewSwiper"
                prevClass="crew-prev"
                nextClass="crew-next"
              />
            </div>

            <div className="relative group/row">
              <div className="mt-10 mb-8 space-y-1">
                <Reveal as="h2" variant="left" className="font-sync text-xl md:text-2xl font-bold tracking-tighter text-white uppercase">
                  {t.staff.theStaff}
                </Reveal>
                <p className="text-[8px] uppercase tracking-[0.5em] text-white/20">{t.staff.members}</p>
              </div>
              <TeamSwiper
                collectionName="staff"
                section={activeSection.toLowerCase()}
                swiperClass="staffSwiper"
                prevClass="staff-prev"
                nextClass="staff-next"
              />
            </div>
          </div>
        </div>
      </section>

      {/* MOMENTS (static gallery) */}
      <section id="moments" className={`py-32 px-6 md:px-20 ${dark ? "bg-zinc-950 text-white" : "bg-white text-black"}`}>
        <div className="max-w-7xl mx-auto">
          <div className={`flex flex-col md:flex-row justify-between items-baseline mb-16 border-b pb-10 ${dark ? "border-white/10" : "border-black/5"}`}>
            <Reveal as="h2" variant="left" className="text-5xl font-black uppercase tracking-tighter italic font-fashion">
              {t.moments.title}
            </Reveal>
            <p className={`text-[10px] uppercase tracking-[0.4em] mt-4 md:mt-0 ${dark ? "text-zinc-500" : "text-gray-600"}`}>
              {t.moments.edition}
            </p>
          </div>

          <Reveal variant="zoom" className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <Link to="/briefings" className="md:col-span-7 group relative overflow-hidden moment-card block">
              <img
                src="https://images.unsplash.com/photo-1515168833906-d2a3b82b302a"
                loading="lazy"
                decoding="async"
                className="w-full h-[600px] object-cover transition duration-1000 scale-100 group-hover:scale-105"
                alt=""
              />
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20">
                <span className="text-white text-[10px] uppercase tracking-[0.5em] font-bold inline-flex items-center gap-3">
                  <i className="fa-solid fa-bullhorn" />
                  {t.moments.viewBriefings}
                  <i className="fa-solid fa-arrow-right" />
                </span>
              </div>
              <div className="absolute bottom-8 left-8 text-white moment-info">
                <span className="text-[10px] uppercase tracking-widest bg-black px-3 py-1">{t.moments.morningBriefing}</span>
              </div>
            </Link>

            <div className="md:col-span-5 flex flex-col gap-6">
              <div className="group relative overflow-hidden moment-card h-[288px]">
                <img
                  src="https://images.unsplash.com/photo-1492724441997-5dc865305da7"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover scale-100 group-hover:scale-105 transition duration-1000"
                  alt=""
                />
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20">
                  <span className="text-white text-[10px] uppercase tracking-[0.5em] font-bold">
                    {t.moments.newCollection}
                  </span>
                </div>
              </div>
              <div className="group relative overflow-hidden moment-card h-[288px]">
                <img
                  src="https://images.unsplash.com/photo-1504384308090-c894fdcc538d"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover scale-100 group-hover:scale-105 transition duration-1000"
                  alt=""
                />
                <div className="absolute bottom-8 right-8 text-white moment-info">
                  <span className="text-[9px] uppercase tracking-widest opacity-60 italic leading-none">
                    <i className="fa-solid fa-location-dot mr-2 not-italic" />
                    40.4000° N, 49.8500° E
                  </span>
                </div>
              </div>
            </div>

            <div className={`md:col-span-12 group relative overflow-hidden h-[500px] mt-4 ${dark ? "bg-zinc-900" : "bg-gray-100"}`}>
              <img
                src="https://picsum.photos/id/445/1200/600"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover scale-100 group-hover:scale-105 transition duration-[2000ms] opacity-60 group-hover:opacity-100"
                alt="Store Interior"
              />
              <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors duration-700 flex flex-col items-center justify-center text-white">
                <h3 className="text-4xl md:text-7xl font-fashion italic opacity-0 group-hover:opacity-100 transition-all duration-1000 translate-y-10 group-hover:translate-y-0">
                  {t.moments.atmosphere}
                </h3>
                <p className="text-[10px] uppercase tracking-[0.5em] mt-4 opacity-0 group-hover:opacity-60 transition-all duration-1000">
                  {t.moments.experience}
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* FOOTER */}
      <footer
        className={`pt-24 pb-12 px-6 md:px-20 border-t ${
          dark ? "bg-zinc-950 text-white border-zinc-800" : "bg-white text-black border-gray-100"
        }`}
      >
        <div className="max-w-7xl mx-auto">
          <Reveal className="grid grid-cols-1 md:grid-cols-3 gap-12 md:gap-16 mb-20">
            <div className="space-y-6">
              <div className="flex flex-col">
                <span className="text-2xl font-black tracking-tighter uppercase leading-none">{t.footer.teamName}</span>
                <span className="text-[10px] uppercase tracking-[0.3em] font-light mt-2">{t.footer.storeLine}</span>
              </div>
              <p className={`flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] ${dark ? "text-zinc-400" : "text-gray-600"}`}>
                <i className="fa-solid fa-location-dot w-4 text-center" />
                {t.footer.location}
              </p>
            </div>

            <div className="space-y-6">
              <h4 className={`text-[10px] uppercase tracking-[0.4em] font-bold italic ${dark ? "text-zinc-500" : "text-gray-600"}`}>
                {t.footer.navigation}
              </h4>
              <div className="flex flex-col gap-4">
                <a
                  href="#"
                  className="group inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] font-medium hover:opacity-50 transition"
                >
                  <i className="fa-solid fa-arrow-up w-4 text-center transition-transform group-hover:-translate-y-0.5" />
                  {t.footer.topOfPage}
                </a>
                <a href="#team-section" className="group inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] font-medium hover:opacity-50 transition">
                  <i className="fa-solid fa-users w-4 text-center" />
                  {t.nav.staff}
                </a>
                <a href="#moments" className="group inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] font-medium hover:opacity-50 transition">
                  <i className="fa-solid fa-box-archive w-4 text-center" />
                  {t.footer.archive}
                </a>
              </div>
            </div>

            <div className="space-y-6">
              <h4 className={`text-[10px] uppercase tracking-[0.4em] font-bold italic ${dark ? "text-zinc-500" : "text-gray-600"}`}>
                {t.footer.quickLinks}
              </h4>
              <div className="flex flex-col gap-4">
                <Link to="/moments" className="group inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] font-medium hover:opacity-50 transition">
                  <i className="fa-solid fa-film w-4 text-center" />
                  {t.nav.moments}
                  <i className="fa-solid fa-arrow-right text-[8px] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                </Link>
                <Link to="/briefings" className="group inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] font-medium hover:opacity-50 transition">
                  <i className="fa-solid fa-bullhorn w-4 text-center" />
                  {t.footer.briefings}
                  <i className="fa-solid fa-arrow-right text-[8px] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                </Link>
                <Link to="/auth" className="group inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] font-medium hover:opacity-50 transition">
                  <i className="fa-solid fa-right-to-bracket w-4 text-center" />
                  {t.footer.login}
                  <i className="fa-solid fa-arrow-right text-[8px] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                </Link>
              </div>
            </div>
          </Reveal>

          <div className={`flex flex-col md:flex-row justify-between items-center pt-10 border-t gap-6 ${dark ? "border-zinc-800" : "border-gray-100"}`}>
            <div className={`text-[9px] uppercase tracking-[0.5em] font-light ${dark ? "text-zinc-500" : "text-gray-600"}`}>
              {t.footer.poweredBy}{" "}
              <a
                href="https://hamid-agabayov.vercel.app/"
                target="_blank"
                rel="noreferrer"
                className={`font-bold hover:underline ${dark ? "text-white" : "text-black"}`}
              >
                Həmid Ağabəyov
              </a>
            </div>

            <div className="flex flex-col items-end opacity-20 hover:opacity-100 transition duration-1000">
              <div className="flex gap-[2px] h-6 items-end">
                <div className={`w-[1px] h-full ${dark ? "bg-white" : "bg-black"}`} />
                <div className={`w-[2px] h-full ${dark ? "bg-white" : "bg-black"}`} />
                <div className={`w-[1px] h-4 ${dark ? "bg-white" : "bg-black"}`} />
                <div className={`w-[3px] h-full ${dark ? "bg-white" : "bg-black"}`} />
                <div className={`w-[1px] h-5 ${dark ? "bg-white" : "bg-black"}`} />
                <div className={`w-[2px] h-full ${dark ? "bg-white" : "bg-black"}`} />
                <div className={`w-[1px] h-3 ${dark ? "bg-white" : "bg-black"}`} />
                <div className={`w-[1px] h-full ${dark ? "bg-white" : "bg-black"}`} />
              </div>
              <span className="text-[7px] tracking-[0.2em] mt-1 font-mono">032026-GNC-ZARA</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
