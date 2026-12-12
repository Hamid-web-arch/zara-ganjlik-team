import { sql } from "./_db.js";
import { requireAuth, requireAdmin, requirePermission, hashPassword } from "./_auth.js";
import { normalizeName } from "./_scheduleNames.js";
import { sendEmail } from "./_email.js";

// Every data resource (members, moments, comments, briefings, settings, schedule) is
// routed through this one catch-all file instead of one file per resource/action —
// /api/members/staff, /api/moments/<id>, /api/settings/hero etc. all land here, split out
// to a handler function per resource below.
//
// sql.unsafe(...) below is used only for this one static, hard-coded column list (never
// for request-derived values) — it's not a column the driver's tagged template can bind
// as a parameter, since it names columns rather than supplying a value.
const MEMBER_COLUMNS = `id, kind, name, role, id_code as "idCode", email, access_level as "accessLevel", image, section, permissions`;

// Refuses to demote/delete the last admin — there'd be no account left able to reach the
// admin panel to undo it (the only other way back in is a local DB script).
async function wouldRemoveLastAdmin(id, kind) {
  const [target] = await sql`select access_level from members where id = ${id}::uuid and kind = ${kind}`;
  if (!target || target.access_level !== "admin") return false;
  const [{ count }] = await sql`select count(*)::int as count from members where access_level = 'admin'`;
  return count <= 1;
}

// A member sees/receives a training if they match ANY of its target's lists, or if the
// target is entirely empty (meaning "everyone").
function matchesTarget(member, target) {
  const { memberIds = [], roles = [], sections = [] } = target || {};
  if (memberIds.length === 0 && roles.length === 0 && sections.length === 0) return true;
  if (member.id && memberIds.includes(member.id)) return true;
  if (member.role && roles.includes(member.role)) return true;
  if (member.section && sections.includes(member.section)) return true;
  return false;
}

export default async function handler(req, res) {
  // Vercel's bracket catch-all ([...route].js) turned out not to reliably match more
  // than one path segment on this (non-framework) project, so the routing is done
  // explicitly instead: vercel.json rewrites /api/<anything> to
  // /api/router?path=<anything>, and the segments are split out here.
  const segments = String(req.query.path || "").split("/").filter(Boolean);
  const [resource, ...rest] = segments;
  try {
    switch (resource) {
      case "members":
        return await membersHandler(req, res, rest);
      case "moments":
        return await momentsHandler(req, res, rest);
      case "comments":
        return await commentsHandler(req, res, rest);
      case "briefings":
        return await briefingsHandler(req, res, rest);
      case "settings":
        return await settingsHandler(req, res, rest);
      case "schedule":
        return await scheduleHandler(req, res);
      case "trainings":
        return await trainingsHandler(req, res, rest);
      case "messages":
        return await messagesHandler(req, res);
      case "reports":
        return await reportsHandler(req, res);
      default:
        return res.status(404).json({ error: "Not found" });
    }
  } catch (error) {
    console.error(`API xətası (${resource}):`, error);
    return res.status(500).json({ error: "Server xətası baş verdi." });
  }
}

// ---------- members (staff/crew/owner, one table distinguished by `kind`) ----------
// "owner" is a third kind for admin accounts the public homepage should never list — it
// only ever queries "staff" and "crew" (see src/pages/HomePage.jsx), so an "owner" row is
// invisible there by construction, not by filtering.
const MEMBER_KINDS = ["staff", "crew", "owner"];

async function membersHandler(req, res, [kind, id]) {
  if (!MEMBER_KINDS.includes(kind)) return res.status(400).json({ error: "kind staff, crew və ya owner olmalıdır." });

  if (req.method === "GET") {
    // staff/crew stay public (the homepage's team directory reads them signed out) — only
    // the owner/"General Admin" list needs to stay invisible to anyone but an admin.
    if (kind === "owner" && !requireAdmin(req, res)) return;
    const rows = await sql`select ${sql.unsafe(MEMBER_COLUMNS)} from members where kind = ${kind} order by created_at desc`;
    return res.status(200).json(rows);
  }

  if (req.method === "POST") {
    // Creating a new General Admin is itself a General-Admin-only action; creating a
    // regular crew/staff member just needs that section's permission.
    let actor;
    if (kind === "owner") {
      actor = requireAdmin(req, res);
      if (!actor) return;
      if (actor.kind !== "owner") return res.status(403).json({ error: "Yalnız General Admin yeni General Admin hesabı yarada bilər." });
    } else {
      actor = requirePermission(req, res, kind);
      if (!actor) return;
    }
    const { name, role, idCode, email, password, accessLevel, section } = req.body || {};
    if (!name || !role || !idCode || !email || !password) {
      return res.status(400).json({ error: "Bütün sahələr tələb olunur." });
    }
    if (accessLevel === "admin" && actor.kind !== "owner") {
      return res.status(403).json({ error: "Yalnız General Admin admin icazəsi verə bilər." });
    }
    const passwordHash = await hashPassword(password);
    const level = accessLevel === "admin" ? "admin" : "user";
    try {
      const [row] = await sql`
        insert into members (kind, name, role, id_code, email, password_hash, access_level, section)
        values (${kind}, ${name}, ${role}, ${idCode}, ${email}, ${passwordHash}, ${level}, ${section || null})
        returning ${sql.unsafe(MEMBER_COLUMNS)}
      `;
      return res.status(201).json(row);
    } catch (error) {
      if (error.code === "23505") return res.status(409).json({ error: "Bu email artıq istifadə olunur." });
      throw error;
    }
  }

  if (req.method === "PATCH") {
    const user = requireAuth(req, res);
    if (!user) return;
    const isOwner = user.kind === "owner";
    const isAdmin = user.accessLevel === "admin";
    const isSelf = user.id === id && user.kind === kind;
    const body = req.body || {};

    if (isAdmin) {
      const [target] = await sql`select access_level from members where id = ${id}::uuid and kind = ${kind}`;
      if (!target) return res.status(404).json({ error: "Üzv tapılmadı." });

      // Only the General Admin may touch another admin-level account at all (including
      // granting admin to someone, or editing a fellow manager) — this is what "admins
      // can't edit/delete each other" actually means in code.
      const touchesAdmin = kind === "owner" || target.access_level === "admin" || body.accessLevel === "admin";
      if (touchesAdmin && !isOwner) {
        return res.status(403).json({ error: "Yalnız General Admin admin hesablarını redaktə edə bilər." });
      }
      if (!isOwner && !requirePermission(req, res, kind)) return;

      const { name, role, idCode, email, accessLevel, image, section, permissions } = body;
      if (accessLevel && accessLevel !== "admin" && (await wouldRemoveLastAdmin(id, kind))) {
        return res.status(400).json({ error: "Sonuncu admin hesabını adi istifadəçiyə endirmək olmaz." });
      }
      // Only the General Admin may hand out section permissions.
      const nextPermissions = isOwner && Array.isArray(permissions) ? permissions : undefined;
      const [row] = await sql`
        update members set
          name = coalesce(${name}, name),
          role = coalesce(${role}, role),
          id_code = coalesce(${idCode}, id_code),
          email = coalesce(${email}, email),
          access_level = coalesce(${accessLevel}, access_level),
          image = coalesce(${image}, image),
          section = coalesce(${section}, section),
          permissions = coalesce(${nextPermissions}, permissions),
          updated_at = now()
        where id = ${id}::uuid and kind = ${kind}
        returning ${sql.unsafe(MEMBER_COLUMNS)}
      `;
      if (!row) return res.status(404).json({ error: "Üzv tapılmadı." });
      return res.status(200).json(row);
    }

    // A non-admin may only ever touch their own image — this is what stops a staff
    // member from granting themselves accessLevel: admin via a crafted request.
    if (isSelf && Object.keys(body).every((k) => k === "image")) {
      const [row] = await sql`
        update members set image = ${body.image}, updated_at = now() where id = ${id}::uuid and kind = ${kind}
        returning ${sql.unsafe(MEMBER_COLUMNS)}
      `;
      if (!row) return res.status(404).json({ error: "Üzv tapılmadı." });
      return res.status(200).json(row);
    }

    return res.status(403).json({ error: "Bu əməliyyat üçün icazəniz yoxdur." });
  }

  if (req.method === "DELETE") {
    const user = requireAuth(req, res);
    if (!user) return;
    const [target] = await sql`select access_level from members where id = ${id}::uuid and kind = ${kind}`;
    if (!target) return res.status(404).json({ error: "Üzv tapılmadı." });

    const isOwner = user.kind === "owner";
    const touchesAdmin = kind === "owner" || target.access_level === "admin";
    if (touchesAdmin && !isOwner) {
      return res.status(403).json({ error: "Yalnız General Admin admin hesablarını silə bilər." });
    }
    if (!isOwner && !requirePermission(req, res, kind)) return;

    if (await wouldRemoveLastAdmin(id, kind)) {
      return res.status(400).json({ error: "Sonuncu admin hesabını silmək olmaz." });
    }
    const [row] = await sql`delete from members where id = ${id}::uuid and kind = ${kind} returning id`;
    if (!row) return res.status(404).json({ error: "Üzv tapılmadı." });
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

// ---------- moments ----------
// Everyone who can act on a pending moment: the General Admin plus any admin specifically
// granted the "moments" permission — same audience requirePermission(req, res, "moments")
// already lets through, just resolved to email addresses instead of checking one actor.
async function notifyAdminsNewMoment(authorName, caption) {
  try {
    const admins = await sql`
      select email from members
      where kind = 'owner' or (access_level = 'admin' and 'moments' = any(permissions))
    `;
    if (admins.length === 0) return;
    const baseUrl = process.env.PUBLIC_URL || "https://zara-react.vercel.app";
    await sendEmail({
      to: admins.map((a) => a.email),
      subject: "Yeni Moments paylaşımı təsdiq gözləyir",
      html: `
        <p><strong>${authorName || "Bir işçi"}</strong> yeni bir foto/video paylaşdı və təsdiqlənməni gözləyir.</p>
        ${caption ? `<p>Mətn: ${caption}</p>` : ""}
        <p><a href="${baseUrl}/admin">Admin paneldə bax</a></p>
      `,
    });
  } catch (error) {
    // A notification failure shouldn't fail the submission itself — the moment is
    // already saved and will still show up in the admin panel's pending list.
    console.error("Admin bildiriş e-poçtu göndərilmədi:", error);
  }
}

async function momentsHandler(req, res, [id]) {
  if (req.method === "GET" && !id) {
    if (req.query.status === "approved") {
      if (!requireAuth(req, res)) return;
      const rows = await sql`
        select id, url, caption, status, liked_by as "likedBy",
               author_name as "authorName", author_image as "authorImage", created_at as "createdAt"
        from approved_moments where status = 'approved' order by created_at desc
      `;
      return res.status(200).json(rows);
    }
    if (!requirePermission(req, res, "moments")) return;
    const all = await sql`
      select id, url, caption, status, liked_by as "likedBy",
             author_name as "authorName", author_image as "authorImage", created_at as "createdAt"
      from approved_moments order by created_at desc
    `;
    return res.status(200).json({
      pending: all.filter((m) => m.status === "pending"),
      approved: all.filter((m) => m.status === "approved"),
    });
  }

  if (req.method === "POST" && !id) {
    const user = requireAuth(req, res);
    if (!user) return;
    const { url, caption } = req.body || {};
    if (!url) return res.status(400).json({ error: "Video URL tələb olunur." });
    const [author] = await sql`select name, image from members where id = ${user.id}::uuid`;
    const [row] = await sql`
      insert into approved_moments (url, caption, author_id, author_name, author_image)
      values (${url}, ${caption || "Zara Ganjlik Moment"}, ${user.id}::uuid, ${author?.name || null}, ${author?.image || null})
      returning id, url, caption, status, liked_by as "likedBy",
                author_name as "authorName", author_image as "authorImage", created_at as "createdAt"
    `;
    await notifyAdminsNewMoment(author?.name, caption);
    return res.status(201).json(row);
  }

  if (req.method === "PATCH" && id) {
    const user = requireAuth(req, res);
    if (!user) return;
    const { action } = req.body || {};

    if (action === "approve") {
      if (!requirePermission(req, res, "moments")) return;
      const [row] = await sql`update approved_moments set status = 'approved' where id = ${id}::uuid returning id`;
      if (!row) return res.status(404).json({ error: "Tapılmadı." });
      return res.status(200).json({ success: true });
    }

    if (action === "like" || action === "unlike") {
      const [row] =
        action === "like"
          ? await sql`
              update approved_moments set liked_by = array_append(liked_by, ${user.id}::uuid)
              where id = ${id}::uuid and not (${user.id}::uuid = any(liked_by))
              returning liked_by as "likedBy"
            `
          : await sql`
              update approved_moments set liked_by = array_remove(liked_by, ${user.id}::uuid)
              where id = ${id}::uuid
              returning liked_by as "likedBy"
            `;
      if (!row) {
        const [existing] = await sql`select liked_by as "likedBy" from approved_moments where id = ${id}::uuid`;
        if (!existing) return res.status(404).json({ error: "Tapılmadı." });
        return res.status(200).json(existing);
      }
      return res.status(200).json(row);
    }

    return res.status(400).json({ error: "Naməlum əməliyyat." });
  }

  if (req.method === "DELETE" && id) {
    if (!requirePermission(req, res, "moments")) return;
    const [row] = await sql`delete from approved_moments where id = ${id}::uuid returning id`;
    if (!row) return res.status(404).json({ error: "Tapılmadı." });
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

// ---------- comments ----------
async function commentsHandler(req, res, [id]) {
  if (req.method === "GET" && !id) {
    if (!requireAuth(req, res)) return;

    if (req.query.videoIds) {
      // Batched comment counts for the moments feed (one query instead of one per video).
      const ids = String(req.query.videoIds).split(",").filter(Boolean);
      const rows = ids.length
        ? await sql`select video_id as "videoId", count(*)::int as count from comments where video_id = any(${ids}::uuid[]) group by video_id`
        : [];
      const counts = Object.fromEntries(ids.map((vid) => [vid, 0]));
      rows.forEach((r) => (counts[r.videoId] = r.count));
      return res.status(200).json(counts);
    }

    if (!req.query.videoId) return res.status(400).json({ error: "videoId tələb olunur." });
    const rows = await sql`
      select id, video_id as "videoId", parent_id as "parentId", text,
             author_id as "authorUid", author_name as "authorName", author_image as "authorImage",
             created_at as "createdAt"
      from comments where video_id = ${req.query.videoId}::uuid order by created_at asc
    `;
    return res.status(200).json(rows);
  }

  if (req.method === "POST" && !id) {
    const user = requireAuth(req, res);
    if (!user) return;
    const { videoId, parentId, text } = req.body || {};
    if (!videoId || !text?.trim()) return res.status(400).json({ error: "videoId və mətn tələb olunur." });

    const [member] = await sql`select name, image from members where id = ${user.id}::uuid`;

    const [row] = await sql`
      insert into comments (video_id, parent_id, text, author_id, author_name, author_image)
      values (${videoId}::uuid, ${parentId || null}::uuid, ${text.trim()}, ${user.id}::uuid,
              ${member?.name || "Staff Member"}, ${member?.image || null})
      returning id, video_id as "videoId", parent_id as "parentId", text,
                author_id as "authorUid", author_name as "authorName", author_image as "authorImage",
                created_at as "createdAt"
    `;
    return res.status(201).json(row);
  }

  if (req.method === "DELETE" && id) {
    const user = requireAuth(req, res);
    if (!user) return;
    const [comment] = await sql`select author_id as "authorId" from comments where id = ${id}::uuid`;
    if (!comment) return res.status(404).json({ error: "Tapılmadı." });
    if (user.accessLevel !== "admin" && comment.authorId !== user.id) {
      return res.status(403).json({ error: "Bu şərhi silmək icazəniz yoxdur." });
    }
    // Replies cascade automatically (comments.parent_id has ON DELETE CASCADE).
    await sql`delete from comments where id = ${id}::uuid`;
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

// ---------- briefings ----------
async function briefingsHandler(req, res, [id]) {
  if (req.method === "GET") {
    if (!requireAuth(req, res)) return;
    if (id) {
      const [row] = await sql`select id, title, description, url, reactions, created_at as "createdAt" from briefings where id = ${id}::uuid`;
      if (!row) return res.status(404).json({ error: "Tapılmadı." });
      return res.status(200).json(row);
    }
    const rows = await sql`select id, title, description, url, reactions, created_at as "createdAt" from briefings order by created_at desc`;
    return res.status(200).json(rows);
  }

  if (req.method === "POST" && !id) {
    if (!requirePermission(req, res, "briefings")) return;
    const { title, description, url } = req.body || {};
    if (!title?.trim() || !url) return res.status(400).json({ error: "Başlıq və video tələb olunur." });
    const [row] = await sql`
      insert into briefings (title, description, url) values (${title.trim()}, ${description?.trim() || ""}, ${url})
      returning id, title, description, url, reactions, created_at as "createdAt"
    `;
    return res.status(201).json(row);
  }

  // Any signed-in member reacting to a briefing — WhatsApp-style, one emoji per person,
  // clicking the same emoji again removes it.
  if (req.method === "PATCH" && id) {
    const user = requireAuth(req, res);
    if (!user) return;
    const { emoji } = req.body || {};
    if (!emoji) return res.status(400).json({ error: "emoji tələb olunur." });

    const [current] = await sql`select reactions from briefings where id = ${id}::uuid`;
    if (!current) return res.status(404).json({ error: "Tapılmadı." });

    const [row] =
      current.reactions[user.id] === emoji
        ? await sql`update briefings set reactions = reactions - ${user.id}::text where id = ${id}::uuid returning reactions`
        : await sql`
            update briefings set reactions = reactions || jsonb_build_object(${user.id}::text, ${emoji}::text)
            where id = ${id}::uuid
            returning reactions
          `;
    return res.status(200).json(row);
  }

  if (req.method === "DELETE" && id) {
    if (!requirePermission(req, res, "briefings")) return;
    const [row] = await sql`delete from briefings where id = ${id}::uuid returning id`;
    if (!row) return res.status(404).json({ error: "Tapılmadı." });
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

// ---------- settings (hero, energy) ----------
async function settingsHandler(req, res, [key]) {
  if (!key) return res.status(400).json({ error: "Settings key tələb olunur." });

  if (req.method === "GET") {
    const [row] = await sql`select value from settings where key = ${key}`;
    return res.status(200).json(row?.value ?? null);
  }

  if (req.method === "PUT") {
    // The settings key doubles as the admin-panel section id ("hero" / "energy").
    if (!requirePermission(req, res, key)) return;
    const value = req.body || {};
    const json = JSON.stringify(value);
    await sql`
      insert into settings (key, value) values (${key}, ${json}::jsonb)
      on conflict (key) do update set value = ${json}::jsonb, updated_at = now()
    `;
    return res.status(200).json(value);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

// A schedule entry "exists" for an employee once at least one day carries real content —
// not just the blank placeholder every member gets when a new week starts empty.
function hasScheduleContent(entry) {
  if (!entry?.days) return false;
  return Object.values(entry.days).some(
    (day) => (day?.hours?.length || 0) > 0 || Boolean(day?.note) || (day?.total !== null && day?.total !== undefined && day?.total !== "")
  );
}

// Emails only the employees named in `notifyKeys` — the ones this particular save actually
// targeted (an Excel import's matched rows, one edited row, or every row on "save all") —
// never every employee the merged byEmployee happens to carry over from previous saves.
async function notifyScheduleUpdated(byEmployee, notifyKeys) {
  try {
    const keys = Array.isArray(notifyKeys) ? notifyKeys.filter(Boolean) : [];
    const targetKeys = keys.filter((key) => hasScheduleContent(byEmployee[key]));
    if (targetKeys.length === 0) return;
    const members = await sql`select name, email from members where kind in ('staff', 'crew')`;
    const emailByKey = new Map(members.map((m) => [normalizeName(m.name), m.email]));
    const baseUrl = process.env.PUBLIC_URL || "https://zara-react.vercel.app";
    await Promise.all(
      targetKeys.map((key) => {
        const email = emailByKey.get(key);
        if (!email) return null;
        return sendEmail({
          to: email,
          subject: "İş qrafikiniz yeniləndi",
          html: `<p>Bu həftə üçün iş qrafikiniz yeniləndi.</p><p><a href="${baseUrl}/staff-profile">Profilinizdə baxın</a></p>`,
        });
      })
    );
  } catch (error) {
    // Same reasoning as notifyAdminsNewMoment — a failed notification shouldn't fail the
    // schedule save itself, it's already saved and visible in the employee's profile either way.
    console.error("Qrafik bildiriş e-poçtu göndərilmədi:", error);
  }
}

// ---------- work schedule ----------
async function scheduleHandler(req, res) {
  if (req.method === "GET") {
    if (!requireAuth(req, res)) return;
    const [row] = await sql`select week_label as "weekLabel", by_employee as "byEmployee" from work_schedule where id = 'current'`;
    return res.status(200).json(row || null);
  }

  if (req.method === "PUT") {
    const actor = requirePermission(req, res, "schedule");
    if (!actor) return;
    const { weekLabel, byEmployee, notifyKeys } = req.body || {};
    let nextByEmployee = byEmployee || {};
    let finalWeekLabel = weekLabel || "";
    let notifyTargets = Array.isArray(notifyKeys) ? notifyKeys.filter(Boolean) : [];

    // The General Admin (and any schedule-admin not tied to one department) keeps
    // unrestricted write access. A department manager (actor has a `section`) can only
    // ever affect their own section's employees — enforced here, not just hidden in the
    // UI, so a crafted request can't touch another department's week.
    if (actor.kind !== "owner") {
      const [actorRow] = await sql`select section from members where id = ${actor.id}::uuid`;
      if (actorRow?.section) {
        const members = await sql`select name, section from members where kind in ('staff', 'crew')`;
        const sectionByName = new Map(members.map((m) => [normalizeName(m.name), m.section]));
        const [fresh] = await sql`select week_label as "weekLabel", by_employee as "byEmployee" from work_schedule where id = 'current'`;
        const merged = { ...(fresh?.byEmployee || {}) };
        for (const [key, value] of Object.entries(nextByEmployee)) {
          if (sectionByName.get(key) === actorRow.section) merged[key] = value;
        }
        nextByEmployee = merged;
        // A department manager editing just their own section shouldn't be able to blank
        // out the shared week label another section already set.
        finalWeekLabel = weekLabel?.trim() || fresh?.weekLabel || "";
        // Same section fence as the merge above — a scoped actor's notifyKeys can't reach
        // outside their own department either.
        notifyTargets = notifyTargets.filter((key) => sectionByName.get(key) === actorRow.section);
      }
    }

    const json = JSON.stringify(nextByEmployee);
    await sql`
      insert into work_schedule (id, week_label, by_employee) values ('current', ${finalWeekLabel}, ${json}::jsonb)
      on conflict (id) do update set week_label = ${finalWeekLabel}, by_employee = ${json}::jsonb, uploaded_at = now()
    `;
    await notifyScheduleUpdated(nextByEmployee, notifyTargets);
    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

// ---------- messages (admin → staff/crew one-off email broadcast) ----------
async function messagesHandler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!requirePermission(req, res, "messages")) return;

  const { subject, body, target } = req.body || {};
  if (!subject?.trim() || !body?.trim()) {
    return res.status(400).json({ error: "Mövzu və mətn tələb olunur." });
  }

  const candidates = await sql`select email, role, section from members where kind in ('staff', 'crew')`;
  const recipients = candidates.filter((m) => matchesTarget(m, target));
  if (recipients.length === 0) return res.status(400).json({ error: "Seçilən meyarlara uyğun işçi tapılmadı." });

  await Promise.all(
    recipients.map((m) =>
      sendEmail({
        to: m.email,
        subject: subject.trim(),
        html: `<p>${body.trim().replace(/\n/g, "<br/>")}</p>`,
      })
    )
  );

  return res.status(200).json({ success: true, count: recipients.length });
}

// ---------- trainings (documents/videos admins assign to staff/crew, with progress
// tracking and an optional quiz) ----------
const TRAINING_COLUMNS = `id, title, description, file_url as "fileUrl", file_name as "fileName", file_type as "fileType", target, quiz, created_at as "createdAt"`;

async function notifyTargetedMembersNewTraining(title, target) {
  try {
    const candidates = await sql`select email, role, section from members where kind in ('staff', 'crew')`;
    const recipients = candidates.filter((m) => matchesTarget(m, target));
    if (recipients.length === 0) return;
    const baseUrl = process.env.PUBLIC_URL || "https://zara-react.vercel.app";
    await Promise.all(
      recipients.map((m) =>
        sendEmail({
          to: m.email,
          subject: "Yeni təlim əlavə olundu",
          html: `<p>Sizə yeni bir təlim təyin olundu: <strong>${title}</strong></p><p><a href="${baseUrl}/staff-profile">Profilinizdə baxın</a></p>`,
        })
      )
    );
  } catch (error) {
    // Same reasoning as notifyAdminsNewMoment — a failed notification shouldn't fail the
    // training itself, it's already saved and visible to targeted members either way.
    console.error("Təlim bildiriş e-poçtu göndərilmədi:", error);
  }
}

async function trainingsHandler(req, res, [id]) {
  if (req.method === "GET" && !id) {
    const user = requireAuth(req, res);
    if (!user) return;
    const canManage = user.accessLevel === "admin" && (user.kind === "owner" || user.permissions.includes("trainings"));

    if (canManage) {
      const trainings = await sql`select ${sql.unsafe(TRAINING_COLUMNS)} from trainings order by created_at desc`;
      const stats = await sql`
        select training_id as "trainingId", count(*)::int as "openedCount",
               count(*) filter (where completed)::int as "completedCount"
        from training_progress group by training_id
      `;
      const statsById = Object.fromEntries(stats.map((s) => [s.trainingId, s]));
      return res.status(200).json(
        trainings.map((t) => ({
          ...t,
          openedCount: statsById[t.id]?.openedCount || 0,
          completedCount: statsById[t.id]?.completedCount || 0,
        }))
      );
    }

    const [member] = await sql`select id, role, section from members where id = ${user.id}::uuid`;
    const trainings = await sql`select ${sql.unsafe(TRAINING_COLUMNS)} from trainings order by created_at desc`;
    const progress = await sql`
      select training_id as "trainingId", opened_at as "openedAt", seconds_spent as "secondsSpent", completed
      from training_progress where member_id = ${user.id}::uuid
    `;
    const progressById = Object.fromEntries(progress.map((p) => [p.trainingId, p]));
    const visible = trainings
      .filter((t) => matchesTarget(member, t.target))
      .map(({ target: _target, ...t }) => ({ ...t, myProgress: progressById[t.id] || null }));
    return res.status(200).json(visible);
  }

  if (req.method === "GET" && id) {
    const user = requireAuth(req, res);
    if (!user) return;
    const [training] = await sql`select ${sql.unsafe(TRAINING_COLUMNS)} from trainings where id = ${id}::uuid`;
    if (!training) return res.status(404).json({ error: "Tapılmadı." });

    const canManage = user.accessLevel === "admin" && (user.kind === "owner" || user.permissions.includes("trainings"));
    if (canManage) {
      const progress = await sql`
        select tp.member_id as "memberId", m.name, m.role, m.section, m.kind,
               tp.opened_at as "openedAt", tp.seconds_spent as "secondsSpent", tp.completed,
               tp.quiz_answers as "quizAnswers", tp.quiz_score as "quizScore",
               tp.quiz_seconds_spent as "quizSecondsSpent", tp.quiz_submitted_at as "quizSubmittedAt"
        from training_progress tp join members m on m.id = tp.member_id
        where tp.training_id = ${id}::uuid
        order by tp.opened_at desc
      `;
      const candidates = await sql`select id, name, role, section, kind from members where kind in ('staff', 'crew')`;
      const targetedMembers = candidates.filter((m) => matchesTarget(m, training.target));
      return res.status(200).json({ ...training, progress, targetedMembers });
    }

    const [member] = await sql`select id, role, section from members where id = ${user.id}::uuid`;
    if (!matchesTarget(member, training.target)) return res.status(403).json({ error: "Bu təlimə icazəniz yoxdur." });
    const [myProgress] = await sql`
      select opened_at as "openedAt", seconds_spent as "secondsSpent", completed
      from training_progress where training_id = ${id}::uuid and member_id = ${user.id}::uuid
    `;
    const { target: _target, ...publicTraining } = training;
    return res.status(200).json({ ...publicTraining, myProgress: myProgress || null });
  }

  if (req.method === "POST" && !id) {
    const admin = requirePermission(req, res, "trainings");
    if (!admin) return;
    const { title, description, fileUrl, fileName, fileType, target, quiz } = req.body || {};
    if (!title?.trim() || !fileUrl || !fileName || !fileType) {
      return res.status(400).json({ error: "Başlıq və fayl tələb olunur." });
    }
    const targetJson = JSON.stringify(target || {});
    const quizJson = quiz ? JSON.stringify(quiz) : null;
    const [row] = await sql`
      insert into trainings (title, description, file_url, file_name, file_type, target, quiz, created_by)
      values (${title.trim()}, ${description?.trim() || ""}, ${fileUrl}, ${fileName}, ${fileType},
              ${targetJson}::jsonb, ${quizJson}::jsonb, ${admin.id}::uuid)
      returning ${sql.unsafe(TRAINING_COLUMNS)}
    `;
    await notifyTargetedMembersNewTraining(row.title, target);
    return res.status(201).json(row);
  }

  if (req.method === "DELETE" && id) {
    if (!requirePermission(req, res, "trainings")) return;
    const [row] = await sql`delete from trainings where id = ${id}::uuid returning id`;
    if (!row) return res.status(404).json({ error: "Tapılmadı." });
    return res.status(200).json({ success: true });
  }

  // A member marking their own progress on a training they can see — not admin-only,
  // since every staff/crew member calls this for the trainings assigned to them.
  if (req.method === "PATCH" && id) {
    const user = requireAuth(req, res);
    if (!user) return;
    const { action, secondsSpent } = req.body || {};

    if (action === "open") {
      await sql`
        insert into training_progress (training_id, member_id)
        values (${id}::uuid, ${user.id}::uuid)
        on conflict (training_id, member_id) do nothing
      `;
      return res.status(200).json({ success: true });
    }

    if (action === "complete") {
      // Sanity-capped so a stray client bug can't inflate a session into days of "time spent".
      const extra = Math.max(0, Math.min(Number(secondsSpent) || 0, 24 * 60 * 60));
      await sql`
        insert into training_progress (training_id, member_id, seconds_spent, completed, updated_at)
        values (${id}::uuid, ${user.id}::uuid, ${extra}, true, now())
        on conflict (training_id, member_id)
        do update set seconds_spent = training_progress.seconds_spent + ${extra}, completed = true, updated_at = now()
      `;
      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: "Naməlum əməliyyat." });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

// ---------- reports (admin "Hesabat" page: activity summary for a chosen period) ----------
// One GET returns everything the page and its PDF/XLSX/DOCX/CSV exports need, so the
// screen and the downloaded file are always built from the exact same numbers.
//
// Days are Baku-local calendar days: `from`/`to` are inclusive YYYY-MM-DD dates turned
// into [from 00:00, to+1 00:00) in Asia/Baku, so "today" means the store's today, not UTC's.
const REPORT_TZ = "Asia/Baku";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REPORT_DAYS = 1100; // ~3 years — keeps one request bounded

async function reportsHandler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!requirePermission(req, res, "reports")) return;

  const { from, to } = req.query;
  if (!ISO_DATE.test(String(from || "")) || !ISO_DATE.test(String(to || ""))) {
    return res.status(400).json({ error: "from və to tarixləri YYYY-MM-DD formatında olmalıdır." });
  }
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  // Round-tripping catches impossible dates like 2026-02-31 that Date.parse may roll over.
  const isRealDate = (ms, text) => !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === text;
  if (!isRealDate(fromMs, from) || !isRealDate(toMs, to)) return res.status(400).json({ error: "Yanlış tarix." });
  if (fromMs > toMs) return res.status(400).json({ error: "Başlanğıc tarixi son tarixdən sonra ola bilməz." });
  if ((toMs - fromMs) / 86400000 + 1 > MAX_REPORT_DAYS) {
    return res.status(400).json({ error: "Seçilən aralıq çox böyükdür (maksimum 3 il)." });
  }

  // Both bounds are computed once in SQL and passed as parameters to every query below,
  // so all numbers share exactly the same window.
  const [{ start, end }] = await sql`
    select (${from}::date)::timestamp at time zone ${REPORT_TZ} as start,
           (${to}::date + 1)::timestamp at time zone ${REPORT_TZ} as "end"
  `;

  const [summaryRows, dailyMoments, dailyComments, dailyOpens, dailyCompletions, members, trainings, briefings] = await Promise.all([
    sql`
      select
        (select count(*) from members where kind in ('staff', 'crew'))::int as "totalMembers",
        (select count(*) from members where kind in ('staff', 'crew') and created_at >= ${start} and created_at < ${end})::int as "newMembers",
        (select count(*) from approved_moments where created_at >= ${start} and created_at < ${end})::int as "momentsSubmitted",
        (select count(*) from approved_moments where status = 'approved' and created_at >= ${start} and created_at < ${end})::int as "momentsApproved",
        (select count(*) from approved_moments where status = 'pending' and created_at >= ${start} and created_at < ${end})::int as "momentsPending",
        (select coalesce(sum(cardinality(liked_by)), 0) from approved_moments where created_at >= ${start} and created_at < ${end})::int as "momentLikes",
        (select count(*) from comments where created_at >= ${start} and created_at < ${end})::int as "comments",
        (select count(*) from briefings where created_at >= ${start} and created_at < ${end})::int as "briefings",
        (select count(*) from trainings where created_at >= ${start} and created_at < ${end})::int as "trainingsCreated",
        (select count(*) from training_progress where opened_at >= ${start} and opened_at < ${end})::int as "trainingOpens",
        (select count(*) from training_progress where completed and updated_at >= ${start} and updated_at < ${end})::int as "trainingCompletions",
        (select coalesce(sum(seconds_spent), 0) from training_progress where completed and updated_at >= ${start} and updated_at < ${end})::int as "secondsSpent",
        (select count(distinct member_id) from training_progress where opened_at >= ${start} and opened_at < ${end})::int as "activeLearners"
    `,
    sql`select to_char((created_at at time zone ${REPORT_TZ})::date, 'YYYY-MM-DD') as day, count(*)::int as n
        from approved_moments where created_at >= ${start} and created_at < ${end} group by 1`,
    sql`select to_char((created_at at time zone ${REPORT_TZ})::date, 'YYYY-MM-DD') as day, count(*)::int as n
        from comments where created_at >= ${start} and created_at < ${end} group by 1`,
    sql`select to_char((opened_at at time zone ${REPORT_TZ})::date, 'YYYY-MM-DD') as day, count(*)::int as n
        from training_progress where opened_at >= ${start} and opened_at < ${end} group by 1`,
    sql`select to_char((updated_at at time zone ${REPORT_TZ})::date, 'YYYY-MM-DD') as day, count(*)::int as n
        from training_progress where completed and updated_at >= ${start} and updated_at < ${end} group by 1`,
    // Every staff/crew member, active or not — an admin looking at a report usually wants
    // to see who did nothing in the period just as much as who did the most.
    sql`
      select m.name, m.role, m.section, m.kind,
        (select count(*) from training_progress tp where tp.member_id = m.id and tp.opened_at >= ${start} and tp.opened_at < ${end})::int as opened,
        (select count(*) from training_progress tp where tp.member_id = m.id and tp.completed and tp.updated_at >= ${start} and tp.updated_at < ${end})::int as completed,
        (select coalesce(sum(tp.seconds_spent), 0) from training_progress tp where tp.member_id = m.id and tp.completed and tp.updated_at >= ${start} and tp.updated_at < ${end})::int as "secondsSpent",
        (select count(*) from approved_moments am where am.author_id = m.id and am.created_at >= ${start} and am.created_at < ${end})::int as moments,
        (select count(*) from comments c where c.author_id = m.id and c.created_at >= ${start} and c.created_at < ${end})::int as comments
      from members m
      where m.kind in ('staff', 'crew')
      order by m.name
    `,
    // Trainings that were created in the period or had any activity in it.
    sql`
      select t.title, t.file_type as "fileType", t.created_at as "createdAt",
        count(tp.member_id) filter (where tp.opened_at >= ${start} and tp.opened_at < ${end})::int as opened,
        count(tp.member_id) filter (where tp.completed and tp.updated_at >= ${start} and tp.updated_at < ${end})::int as completed,
        -- All-time totals, so the completion rate is always completed-of-opened by the same
        -- people (period-only counts can exceed 100% when someone opened it earlier).
        count(tp.member_id)::int as "totalOpened",
        count(tp.member_id) filter (where tp.completed)::int as "totalCompleted"
      from trainings t left join training_progress tp on tp.training_id = t.id
      group by t.id
      having (t.created_at >= ${start} and t.created_at < ${end})
          or count(tp.member_id) filter (where (tp.opened_at >= ${start} and tp.opened_at < ${end})
                                            or (tp.completed and tp.updated_at >= ${start} and tp.updated_at < ${end})) > 0
      order by t.created_at desc
    `,
    sql`
      select title, created_at as "createdAt",
        (select count(*) from jsonb_object_keys(reactions))::int as reactions,
        (select count(*) from comments c where c.video_id = b.id)::int as comments
      from briefings b where created_at >= ${start} and created_at < ${end}
      order by created_at desc
    `,
  ]);

  const byDay = (rows) => Object.fromEntries(rows.map((r) => [r.day, r.n]));
  const series = { moments: byDay(dailyMoments), comments: byDay(dailyComments), opens: byDay(dailyOpens), completions: byDay(dailyCompletions) };
  const daily = [];
  for (let ms = fromMs; ms <= toMs; ms += 86400000) {
    const day = new Date(ms).toISOString().slice(0, 10);
    daily.push({
      day,
      moments: series.moments[day] || 0,
      comments: series.comments[day] || 0,
      trainingOpens: series.opens[day] || 0,
      trainingCompletions: series.completions[day] || 0,
    });
  }

  return res.status(200).json({
    period: { from, to },
    generatedAt: new Date().toISOString(),
    summary: summaryRows[0],
    daily,
    members,
    trainings,
    briefings,
  });
}
