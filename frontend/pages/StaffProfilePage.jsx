import { notify, confirmAsync } from "../lib/notify";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { updateMember, uploadToCloudinary, forgotPassword, changePassword, updateInetCredentials, listTrainings, listApprovedMoments } from "../lib/api";
import { validateImageFile } from "../lib/fileValidation";
import { useAuthGuard } from "../hooks/useAuthGuard";
import { useAuth } from "../lib/authState";
import StaffSchedule from "../components/StaffSchedule";
import StaffNextShift from "../components/StaffNextShift";
import StaffTrainings from "../components/StaffTrainings";
import { useLanguage } from "../lib/i18n/languageContext";
import EyeToggleButton from "../components/EyeToggleButton";

const DEFAULT_AVATAR =
  "https://upload.wikimedia.org/wikipedia/commons/7/7c/Profile_avatar_placeholder_large.png";

// "2 ay", "3 il" etc. next to the join date — a day/month-granularity estimate, not an
// exact calendar diff, which is plenty for a profile page.
function formatTenure(createdAt, units) {
  const start = new Date(createdAt).getTime();
  if (Number.isNaN(start)) return null;
  const totalDays = Math.floor((Date.now() - start) / 86400000);
  if (totalDays < 1) return null;
  if (totalDays < 30) return `${totalDays} ${totalDays === 1 ? units.day : units.days}`;
  const months = Math.floor(totalDays / 30);
  if (months < 12) return `${months} ${months === 1 ? units.month : units.months}`;
  const years = Math.floor(totalDays / 365);
  return `${years} ${years === 1 ? units.year : units.years}`;
}

export default function StaffProfilePage() {
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const s = t.staffProfile;
  const { profile: authProfile, collectionName } = useAuthGuard();
  const { logout } = useAuth();
  const [profile, setProfile] = useState(null);
  const [trainingStats, setTrainingStats] = useState(null); // { done, total } once loaded
  const [momentsStats, setMomentsStats] = useState(null); // { count, likes } once loaded
  const [uploading, setUploading] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [inetEmail, setInetEmail] = useState("");
  const [inetPassword, setInetPassword] = useState("");
  const [showInetPassword, setShowInetPassword] = useState(false);
  const [savingInet, setSavingInet] = useState(false);
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("profile-theme") === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("profile-theme", dark ? "dark" : "light");
    } catch {
      // ignore (private browsing, storage disabled, etc.)
    }
  }, [dark]);

  // Local, editable copy of the auth-resolved profile — handleUpload below mutates it
  // optimistically after a successful image upload, which the hook's own value can't do.
  useEffect(() => {
    if (authProfile) setProfile(authProfile);
  }, [authProfile]);

  // listTrainings() already resolves to just this member's own targeted list (with
  // myProgress attached per item) — StaffTrainings fetches the same thing for its own
  // detailed view, this just needs the completed/total counts for the summary card.
  useEffect(() => {
    if (!authProfile) return;
    listTrainings()
      .then((list) => setTrainingStats({ done: list.filter((tr) => tr.myProgress?.completed).length, total: list.length }))
      .catch((error) => console.error("Fəaliyyət xülasəsi üçün təlimlər yüklənərkən xəta:", error));
  }, [authProfile]);

  // listApprovedMoments() is the same list the public Moments feed reads — filtered down
  // to this member's own submissions here, matched by name (set from the member's own
  // name at submission time, same as profile.name, so no fuzzy matching is needed).
  useEffect(() => {
    if (!authProfile) return;
    listApprovedMoments()
      .then((list) => {
        const mine = list.filter((m) => m.authorName === authProfile.name);
        setMomentsStats({ count: mine.length, likes: mine.reduce((sum, m) => sum + (m.likedBy?.length || 0), 0) });
      })
      .catch((error) => console.error("Fəaliyyət xülasəsi üçün Moments yüklənərkən xəta:", error));
  }, [authProfile]);

  // Only re-sync the INET fields when the signed-in member actually changes (not on every
  // unrelated profile update, e.g. an avatar change), so it never clobbers an in-progress edit.
  useEffect(() => {
    if (authProfile) {
      setInetEmail(authProfile.inetEmail || "");
      setInetPassword(authProfile.inetPassword || "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authProfile?.uid]);

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!collectionName || !profile) {
      notify(s.notify.notReady);
      return;
    }
    const validationError = validateImageFile(file);
    if (validationError) {
      notify(validationError);
      e.target.value = "";
      return;
    }

    // No "uploading, please wait" notice here: the upload starts immediately and the
    // input is disabled while it runs.
    setUploading(true);

    try {
      const rawUrl = await uploadToCloudinary(file, "avatar");
      // Phone cameras often save photos as HEIC, which Chrome/Firefox can't render in
      // an <img> tag — f_auto lets Cloudinary serve a format the viewer's browser supports.
      const imageUrl = rawUrl.replace("/upload/", "/upload/f_auto,q_auto/");
      await updateMember(collectionName, profile.uid, { image: imageUrl });
      setProfile((prev) => ({ ...prev, image: imageUrl }));
      notify(s.notify.imageUpdated);
    } catch (error) {
      console.error("Xəta detalları:", error);
      notify(s.notify.imageFailed);
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveImage = async () => {
    if (!collectionName || !profile) {
      notify(s.notify.notReady);
      return;
    }
    if (!(await confirmAsync(s.removePhotoConfirm))) return;

    setUploading(true);
    try {
      await updateMember(collectionName, profile.uid, { image: null });
      setProfile((prev) => ({ ...prev, image: null }));
      notify(s.notify.imageRemoved);
    } catch (error) {
      console.error("Xəta detalları:", error);
      notify(s.notify.imageRemoveFailed);
    } finally {
      setUploading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!profile?.email) return;
    try {
      await forgotPassword(profile.email);
      notify(s.notify.resetSent);
    } catch (error) {
      console.error("Şifrə sıfırlama xətası:", error);
      notify(s.notify.resetFailed);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) return notify(s.notify.tooShort);
    if (newPassword !== confirmPassword) return notify(s.notify.mismatch);

    setChangingPassword(true);
    try {
      await changePassword(currentPassword, newPassword);
      notify(s.notify.passwordChanged);
      setShowChangePassword(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (error) {
      notify(error.message || s.notify.passwordChangeFailed);
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSaveInet = async (e) => {
    e.preventDefault();
    setSavingInet(true);
    try {
      const { profile: updated } = await updateInetCredentials(inetEmail.trim(), inetPassword);
      setProfile((prev) => ({ ...prev, inetEmail: updated.inetEmail, inetPassword: updated.inetPassword }));
      notify(s.notify.inetSaved);
    } catch (error) {
      console.error("INET məlumatları saxlanılarkən xəta:", error);
      notify(s.notify.inetSaveFailed);
    } finally {
      setSavingInet(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/auth");
    } catch (error) {
      console.error("Çıxış zamanı xəta:", error);
      notify(s.notify.logoutFailed);
    }
  };

  const outlineBtn = dark
    ? "border-white/20 hover:bg-white hover:text-black"
    : "border-black/20 hover:bg-black hover:text-white";
  const dim40 = dark ? "text-white/40" : "text-gray-400";
  const dimHover = dark ? "text-white/40 hover:text-white" : "text-gray-400 hover:text-black";

  return (
    <div className={`min-h-screen transition-colors ${dark ? "bg-black text-white" : "bg-white text-black"}`}>
      <div className="max-w-4xl mx-auto p-8 pt-20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-12">
          <h1 className="font-fashion text-4xl tracking-tighter">{s.myProfile}</h1>
          <div className="flex items-center flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setDark((v) => !v)}
              className={`flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] font-bold transition cursor-pointer ${dimHover}`}
              title={dark ? s.lightMode : s.darkMode}
              aria-label={dark ? s.lightMode : s.darkMode}
            >
              <i className={`fa-solid ${dark ? "fa-sun" : "fa-moon"}`} />
            </button>
            <Link
              to="/"
              className={`text-[9px] uppercase tracking-[0.3em] border px-6 py-3 transition inline-block ${outlineBtn}`}
            >
              {s.backHome}
            </Link>
            <button
              onClick={handleLogout}
              className={`text-[9px] uppercase tracking-[0.3em] border px-6 py-3 transition ${outlineBtn}`}
            >
              {s.logout}
            </button>
          </div>
        </div>

        <div
          className={`p-10 rounded-sm flex flex-col md:flex-row items-center gap-10 border ${
            dark ? "glass-card border-white/10" : "bg-gray-50 border-gray-200"
          }`}
        >
          <div className="relative group">
            <div
              className={`w-40 h-40 rounded-full overflow-hidden border ${
                dark ? "border-white/10 bg-zinc-900" : "border-gray-200 bg-gray-100"
              }`}
            >
              <img
                src={profile?.image || DEFAULT_AVATAR}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                alt={s.myProfile}
              />
            </div>
            {/* Visible by default — :hover doesn't exist on touch, so gating this on
                hover alone (as before) made it undiscoverable on mobile. */}
            <label
              className={`absolute bottom-0 right-0 p-2 rounded-full cursor-pointer opacity-100 md:opacity-0 md:group-hover:opacity-100 transition ${
                dark ? "bg-white text-black" : "bg-black text-white"
              }`}
            >
              <input
                type="file"
                accept="image/*"
                onChange={handleUpload}
                disabled={uploading}
                className="hidden"
              />
              <span className="text-[8px] font-bold">{s.edit}</span>
            </label>
            {profile?.image && (
              <button
                type="button"
                onClick={handleRemoveImage}
                disabled={uploading}
                title={s.removePhoto}
                className={`absolute top-0 right-0 p-2 rounded-full cursor-pointer opacity-100 md:opacity-0 md:group-hover:opacity-100 transition disabled:opacity-40 ${
                  dark ? "bg-white/10 text-white hover:bg-red-500" : "bg-black/10 text-black hover:bg-red-500 hover:text-white"
                }`}
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>

          <div className="flex-1 w-full space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
              <div>
                <label className={`text-[8px] uppercase tracking-[0.2em] ${dim40}`}>{s.fullName}</label>
                <p className="text-sm tracking-widest mt-1">
                  {profile ? profile.name || "N/A" : t.common.loading}
                </p>
              </div>
              <div>
                <label className={`text-[8px] uppercase tracking-[0.2em] ${dim40}`}>{s.role}</label>
                <p className="text-sm tracking-widest mt-1 uppercase">
                  {profile ? profile.role || "N/A" : t.common.loading}
                </p>
              </div>
              <div>
                <label className={`text-[8px] uppercase tracking-[0.2em] ${dim40}`}>{s.idCode}</label>
                <p className="text-sm tracking-widest mt-1">
                  {profile ? profile.idCode || "-" : t.common.loading}
                </p>
              </div>
              <div>
                <label className={`text-[8px] uppercase tracking-[0.2em] ${dim40}`}>{s.email}</label>
                <p className="text-sm tracking-widest mt-1">
                  {profile ? profile.email : t.common.loading}
                </p>
              </div>
              {profile?.section && (
                <div>
                  <label className={`text-[8px] uppercase tracking-[0.2em] ${dim40}`}>{s.section}</label>
                  <p className="text-sm tracking-widest mt-1">
                    {t.adminPanel.members.sectionOptions[profile.section] || profile.section}
                  </p>
                </div>
              )}
              {profile?.createdAt && (
                <div>
                  <label className={`text-[8px] uppercase tracking-[0.2em] ${dim40}`}>{s.memberSince}</label>
                  <p className="text-sm tracking-widest mt-1">
                    {new Date(profile.createdAt).toLocaleDateString(language)}
                    {formatTenure(profile.createdAt, s.tenureUnits) && (
                      <span className={`ml-2 text-[10px] ${dim40}`}>({formatTenure(profile.createdAt, s.tenureUnits)})</span>
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {((trainingStats && trainingStats.total > 0) || (momentsStats && momentsStats.count > 0)) && (
          <div
            className={`mt-12 p-8 border rounded-sm ${
              dark ? "border-white/5 bg-white/5" : "border-gray-200 bg-gray-50"
            }`}
          >
            <h2 className="text-[10px] uppercase tracking-[0.3em] mb-5">{s.activity.heading}</h2>
            {trainingStats && trainingStats.total > 0 && (
              <>
                <p className="text-sm tracking-widest mb-3">
                  {s.activity.trainingsCompleted
                    .replace("{done}", trainingStats.done)
                    .replace("{total}", trainingStats.total)}
                </p>
                <div className={`h-1.5 rounded-full overflow-hidden ${dark ? "bg-white/10" : "bg-gray-200"}`}>
                  <div
                    className={`h-full rounded-full transition-all duration-700 ${dark ? "bg-white" : "bg-black"}`}
                    style={{ width: `${Math.round((trainingStats.done / trainingStats.total) * 100)}%` }}
                  />
                </div>
              </>
            )}
            {momentsStats && momentsStats.count > 0 && (
              <p className={`text-sm tracking-widest ${trainingStats && trainingStats.total > 0 ? "mt-5" : ""}`}>
                {s.activity.momentsSubmitted.replace("{count}", momentsStats.count)}
                {momentsStats.likes > 0 && ` · ${s.activity.momentsLikes.replace("{likes}", momentsStats.likes)}`}
              </p>
            )}
          </div>
        )}

        {profile && <StaffNextShift employeeName={profile.name} dark={dark} />}
        {profile && <StaffSchedule employeeName={profile.name} dark={dark} />}
        {profile && <StaffTrainings dark={dark} />}

        <div
          className={`mt-12 p-8 border rounded-sm space-y-6 ${
            dark ? "border-white/5 bg-white/5" : "border-gray-200 bg-gray-50"
          }`}
        >
          <h2 className="text-[10px] uppercase tracking-[0.3em] mb-6">{s.security}</h2>

          {!showChangePassword ? (
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => setShowChangePassword(true)}
                className={`text-[9px] uppercase tracking-[0.3em] border px-6 py-3 transition ${outlineBtn}`}
              >
                {s.changePassword}
              </button>
              <button
                onClick={handleResetPassword}
                className={`text-[9px] uppercase tracking-[0.3em] border px-6 py-3 transition ${outlineBtn}`}
              >
                {s.resetPassword}
              </button>
            </div>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-5 max-w-sm">
              <div className="relative">
                <input
                  type={showCurrentPassword ? "text" : "password"}
                  placeholder={s.currentPasswordPh}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={`w-full bg-transparent border-b py-3 pr-7 text-[11px] tracking-[0.2em] outline-none transition-colors ${
                    dark
                      ? "border-white/10 focus:border-white placeholder:text-white/30"
                      : "border-gray-300 focus:border-black placeholder:text-gray-400"
                  }`}
                />
                <EyeToggleButton
                  visible={showCurrentPassword}
                  onToggle={() => setShowCurrentPassword((v) => !v)}
                  className={dimHover}
                />
              </div>
              <div className="relative">
                <input
                  type={showNewPassword ? "text" : "password"}
                  placeholder={s.newPasswordPh}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={`w-full bg-transparent border-b py-3 pr-7 text-[11px] tracking-[0.2em] outline-none transition-colors ${
                    dark
                      ? "border-white/10 focus:border-white placeholder:text-white/30"
                      : "border-gray-300 focus:border-black placeholder:text-gray-400"
                  }`}
                />
                <EyeToggleButton
                  visible={showNewPassword}
                  onToggle={() => setShowNewPassword((v) => !v)}
                  className={dimHover}
                />
              </div>
              <div className="relative">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder={s.confirmPasswordPh}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={`w-full bg-transparent border-b py-3 pr-7 text-[11px] tracking-[0.2em] outline-none transition-colors ${
                    dark
                      ? "border-white/10 focus:border-white placeholder:text-white/30"
                      : "border-gray-300 focus:border-black placeholder:text-gray-400"
                  }`}
                />
                <EyeToggleButton
                  visible={showConfirmPassword}
                  onToggle={() => setShowConfirmPassword((v) => !v)}
                  className={dimHover}
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={changingPassword}
                  className={`text-[9px] uppercase tracking-[0.3em] px-6 py-3 transition disabled:opacity-40 ${
                    dark ? "bg-white text-black hover:bg-gray-200" : "bg-black text-white hover:bg-gray-800"
                  }`}
                >
                  {changingPassword ? s.changing : s.save}
                </button>
                <button
                  type="button"
                  onClick={() => setShowChangePassword(false)}
                  className={`text-[9px] uppercase tracking-[0.3em] border px-6 py-3 transition ${outlineBtn}`}
                >
                  {t.common.cancel}
                </button>
              </div>
            </form>
          )}
        </div>

        <div
          className={`mt-12 p-8 border rounded-sm space-y-6 ${
            dark ? "border-white/5 bg-white/5" : "border-gray-200 bg-gray-50"
          }`}
        >
          <div>
            <h2 className="text-[10px] uppercase tracking-[0.3em]">{s.inet.title}</h2>
            <p className={`text-[9px] mt-2 ${dim40}`}>{s.inet.desc}</p>
          </div>
          <form onSubmit={handleSaveInet} autoComplete="off" className="space-y-5 max-w-sm">
            <input
              type="text"
              name="inet-email-note"
              placeholder={s.inet.emailPh}
              value={inetEmail}
              onChange={(e) => setInetEmail(e.target.value)}
              autoComplete="off"
              data-lpignore="true"
              data-1p-ignore
              className={`w-full bg-transparent border-b py-3 text-[11px] tracking-[0.2em] outline-none transition-colors ${
                dark
                  ? "border-white/10 focus:border-white placeholder:text-white/30"
                  : "border-gray-300 focus:border-black placeholder:text-gray-400"
              }`}
            />
            <div className="relative">
              <input
                type={showInetPassword ? "text" : "password"}
                name="inet-password-note"
                placeholder={s.inet.passwordPh}
                value={inetPassword}
                onChange={(e) => setInetPassword(e.target.value)}
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore
                className={`w-full bg-transparent border-b py-3 pr-7 text-[11px] tracking-[0.2em] outline-none transition-colors ${
                  dark
                    ? "border-white/10 focus:border-white placeholder:text-white/30"
                    : "border-gray-300 focus:border-black placeholder:text-gray-400"
                }`}
              />
              <EyeToggleButton
                visible={showInetPassword}
                onToggle={() => setShowInetPassword((v) => !v)}
                className={dimHover}
              />
            </div>
            <button
              type="submit"
              disabled={savingInet}
              className={`text-[9px] uppercase tracking-[0.3em] px-6 py-3 transition disabled:opacity-40 ${
                dark ? "bg-white text-black hover:bg-gray-200" : "bg-black text-white hover:bg-gray-800"
              }`}
            >
              {savingInet ? s.inet.saving : s.save}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
