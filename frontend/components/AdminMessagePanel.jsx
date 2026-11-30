import { notify } from "../lib/notify";
import { useEffect, useState } from "react";
import { listMembers, sendAdminMessage } from "../lib/api";
import { useLanguage } from "../lib/i18n/languageContext";
import { TargetPicker } from "./AdminTrainingPanel";

export default function AdminMessagePanel() {
  const { t } = useLanguage();
  const s = t.adminPanel.messages;
  const [members, setMembers] = useState([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [targetSections, setTargetSections] = useState([]);
  const [targetRoles, setTargetRoles] = useState([]);
  const [targetMemberIds, setTargetMemberIds] = useState([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    Promise.all([listMembers("staff"), listMembers("crew")])
      .then(([staff, crew]) => setMembers([...staff, ...crew]))
      .catch((error) => console.error("İşçi siyahısı yüklənərkən xəta:", error));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) return notify(s.noContent);

    setSending(true);
    try {
      const { count } = await sendAdminMessage(subject.trim(), body.trim(), {
        sections: targetSections,
        roles: targetRoles,
        memberIds: targetMemberIds,
      });
      setSubject("");
      setBody("");
      setTargetSections([]);
      setTargetRoles([]);
      setTargetMemberIds([]);
      setMemberSearch("");
      notify(s.success.replace("{n}", count));
    } catch (error) {
      console.error("Mesaj göndərilərkən xəta:", error);
      notify(s.sendError + error.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white border border-zinc-200 p-4 md:p-8 rounded-sm space-y-10">
      <div className="border-b border-zinc-200 pb-4">
        <h2 className="font-sync text-xs tracking-widest uppercase text-zinc-900">{s.title}</h2>
        <p className="text-[9px] uppercase tracking-widest text-zinc-400 mt-1">{s.desc}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <input
          type="text"
          placeholder={s.subjectPh}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="w-full bg-transparent border-b border-zinc-200 py-3 text-[10px] tracking-[0.2em] outline-none focus:border-zinc-900 text-zinc-900 placeholder:text-zinc-400"
        />
        <textarea
          rows={5}
          placeholder={s.bodyPh}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="w-full bg-transparent border-b border-zinc-200 py-3 text-[10px] tracking-[0.2em] outline-none focus:border-zinc-900 text-zinc-900 resize-none"
        />

        <TargetPicker
          s={s}
          t={t}
          members={members}
          targetSections={targetSections}
          setTargetSections={setTargetSections}
          targetRoles={targetRoles}
          setTargetRoles={setTargetRoles}
          targetMemberIds={targetMemberIds}
          setTargetMemberIds={setTargetMemberIds}
          memberSearch={memberSearch}
          setMemberSearch={setMemberSearch}
          accent="cyan"
        />

        <button
          type="submit"
          disabled={sending}
          className="bg-cyan-600 text-white px-8 py-3 text-[9px] font-bold uppercase tracking-widest hover:bg-cyan-700 transition disabled:opacity-40"
        >
          {sending ? s.sending : s.send}
        </button>
      </form>
    </div>
  );
}
