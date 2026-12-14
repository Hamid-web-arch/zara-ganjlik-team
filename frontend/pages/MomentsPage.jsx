import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { listApprovedMoments, commentCounts as fetchCommentCounts } from "../lib/api";
import { useAuthGuard } from "../hooks/useAuthGuard";
import MomentCard from "../components/MomentCard";
import UploadMomentModal from "../components/UploadMomentModal";
import { useLanguage } from "../lib/i18n/languageContext";

const DEFAULT_AVATAR =
  "https://upload.wikimedia.org/wikipedia/commons/7/7c/Profile_avatar_placeholder_large.png";

export default function MomentsPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const s = t.momentsPage;
  const containerRef = useRef(null);
  const hasInteractedRef = useRef(false);
  const { authorized, profile } = useAuthGuard();
  const currentUser = profile
    ? { uid: profile.uid, name: profile.name || "Staff Member", image: profile.image || DEFAULT_AVATAR }
    : null;
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [commentCounts, setCommentCounts] = useState({});

  const loadApprovedVideos = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listApprovedMoments();
      setVideos(list);
      // Batched into one query instead of one per video (see api/[...route].js's
      // comments handler, videoIds param).
      setCommentCounts(list.length ? await fetchCommentCounts(list.map((v) => v.id)) : {});
    } catch (error) {
      console.error("Moments məlumatları çəkilərkən xəta:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authorized) loadApprovedVideos();
  }, [authorized, loadApprovedVideos]);

  const handleCommentCountChange = (videoId, count) => {
    setCommentCounts((prev) => ({ ...prev, [videoId]: count }));
  };

  if (!authorized) {
    return (
      <div className="fixed inset-0 bg-black flex justify-center items-center z-[9999]">
        <p className="text-[10px] tracking-[0.5em] uppercase text-white animate-pulse">{t.common.authenticating}</p>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[150] bg-black text-white overflow-hidden">
      <div className="absolute top-0 left-0 w-full z-50 flex justify-between items-end px-6 md:px-12 pt-8 pb-4 bg-gradient-to-b from-black/80 to-transparent">
        <div className="flex items-baseline gap-2">
          <h1 className="text-2xl md:text-3xl font-black tracking-[-0.15em] text-white">ZARA</h1>
          <span className="text-[10px] md:text-xs font-light tracking-[0.2em] uppercase opacity-70 text-white">
            {s.staffMoments}
          </span>
        </div>
        <div className="flex items-center gap-3 text-white">
          <button
            onClick={() => setUploadOpen(true)}
            className="flex items-center gap-2 rounded-sm bg-white px-4 py-2.5 md:px-5 text-[9px] md:text-[10px] font-bold uppercase tracking-widest text-black transition-all duration-200 hover:bg-white/85 active:scale-95 cursor-pointer"
          >
            <i className="fa-solid fa-plus text-[11px]" />
            <span>{s.newMoment}</span>
          </button>
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-2 rounded-sm border border-white/25 px-4 py-2.5 md:px-5 text-[9px] md:text-[10px] font-bold uppercase tracking-widest text-white transition-all duration-200 hover:border-white hover:bg-white hover:text-black active:scale-95 cursor-pointer"
          >
            <i className="fa-solid fa-arrow-left text-[11px]" />
            <span>{s.back}</span>
          </button>
        </div>
      </div>

      <div ref={containerRef} className="zara-container w-full h-full bg-black">
        {loading && (
          <div className="zara-card w-full h-full flex items-center justify-center bg-black text-white">
            <p className="text-[10px] tracking-widest font-light text-gray-400 uppercase animate-pulse">{s.loading}</p>
          </div>
        )}

        {!loading && videos.length === 0 && (
          <div className="zara-card w-full h-full flex items-center justify-center bg-black text-white">
            <p className="text-[10px] tracking-widest font-light text-gray-400 uppercase">{s.empty}</p>
          </div>
        )}

        {!loading &&
          videos.map((video) => (
            <MomentCard
              key={video.id}
              video={video}
              containerRef={containerRef}
              hasInteractedRef={hasInteractedRef}
              currentUser={currentUser}
              commentCount={commentCounts[video.id]}
              onCommentCountChange={handleCommentCountChange}
            />
          ))}
      </div>

      <UploadMomentModal open={uploadOpen} onClose={() => setUploadOpen(false)} onUploaded={loadApprovedVideos} />
    </div>
  );
}
