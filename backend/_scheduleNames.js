// Same folding rules as frontend/lib/scheduleParser.js's normalizeName — duplicated here
// (not imported) so the backend never reaches into /frontend, matching how /api already
// keeps its own thin re-export files pointing into /backend rather than the other way.
const AZ_FOLD = { ə: "e", ı: "i" };

function foldWord(word) {
  let s = word.toLowerCase();
  s = s.replace(/[əı]/g, (ch) => AZ_FOLD[ch]);
  s = s.normalize("NFD").replace(/[̀-ͯ]/g, "");
  s = s.replaceAll("gh", "g").replaceAll("sh", "s").replaceAll("ch", "c");
  s = s.replace(/[^a-z0-9]/g, "");
  return s.replaceAll("j", "c");
}

export function normalizeName(v) {
  return String(v ?? "")
    .trim()
    .split(/\s+/)
    .map(foldWord)
    .filter(Boolean)
    .sort()
    .join(" ");
}
