#!/usr/bin/env node
// One-off sync against "New Op.Time Table 30.11.26-06.12.26.xlsx": adds employees present
// in the file but missing from the DB, removes ones no longer in it, and fixes six role
// labels that drifted. Section/kind for the new rows were inferred from their position in
// the file (same contiguous block as already-known neighbors) — see the chat transcript
// for the reasoning. Run once: node backend/scripts/sync-roster-20261130.mjs

import fs from "node:fs";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { neon } from "@neondatabase/serverless";

function loadEnvLocal() {
  const text = fs.readFileSync(new URL("../../.env.local", import.meta.url), "utf8");
  for (const line of text.split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
}
loadEnvLocal();
const sql = neon(process.env.DATABASE_URL);

function emailFor(name) {
  const slug = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ə/g, "e")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ç/g, "c")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/[^a-z\s]/g, "")
    .trim()
    .split(/\s+/)
    .join(".");
  return `${slug}@ganjlik.staff`;
}
function idCode() {
  return `GNC-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}
function tempPassword() {
  return `Zara-${crypto.randomBytes(4).toString("hex")}!1`;
}

const TO_ADD = [
  { name: "Nadir Janmirzoyev", role: "SOPAM", kind: "crew", section: "woman" },
  { name: "Aygun Abdullayeva", role: "Cashier", kind: "staff", section: "woman" },
  { name: "Sayyad Mammadov", role: "Cashier", kind: "staff", section: "woman" },
  { name: "Musherref Rehimova", role: "SHC", kind: "staff", section: "woman" },
  { name: "Turan Bennayev", role: "SHO", kind: "staff", section: "woman" },
  { name: "Ebru Ezizli", role: "SHO", kind: "staff", section: "woman" },
  { name: "Ayshen Veliyeva", role: "SHO", kind: "staff", section: "woman" },
  { name: "Sema Elekberli", role: "SHC", kind: "staff", section: "woman" },
  { name: "Meryem Huseynova", role: "SHC", kind: "staff", section: "woman" },
  { name: "Qocabey Nurmemmedov", role: "SHC", kind: "staff", section: "woman" },
  { name: "Nail Pireliyev", role: "SHC", kind: "staff", section: "woman" },
  { name: "Orxan Sadiqli", role: "SHO", kind: "staff", section: "men" },
  { name: "Turkan Nesirova", role: "SHO", kind: "staff", section: "men" },
  { name: "Hesen Talibov", role: "SHC", kind: "staff", section: "men" },
  { name: "Mulazim Muradov", role: "SHO", kind: "staff", section: "men" },
  { name: "Kamil Muxtarzade", role: "VC", kind: "crew", section: "kids" },
  { name: "Nezrin Quliyeva", role: "SHC", kind: "staff", section: "kids" },
  { name: "Aysun Ehmedli", role: "SHC", kind: "staff", section: "kids" },
  { name: "Resul Ekberli", role: "SHC", kind: "staff", section: "kids" },
  { name: "Gültac Əfəndiyeva", role: "SRK", kind: "staff", section: null },
  { name: "Tamerlan Braslaslavski", role: "SRK", kind: "staff", section: null },
];

const TO_REMOVE = [
  "Shermin Novruzova",
  "Zohra Qafarli",
  "Necibe Qaziyeva",
  "Aybeniz Bekirova",
  "Fidan Maharramova",
  "Metanet Memmedova",
  "Sema Memmedova",
  "Ilahe Sxeliyeva",
  "Yusif Davidov",
  "Elmin Aliyev",
  "Islam Qurbanli",
  "Gultadzh Efendiyeva",
  "Polad Cabbarli",
  "Nigar Mustafayeva",
  "Aysu Salmanova",
  "Dilber Rustemova",
];

const ROLE_FIXES = [
  { name: "Narmina Aslanova", role: "SDM" },
  { name: "Xelil Memmedov", role: "SOPM" },
  { name: "Ravid Zerbeliyev", role: "SHO" },
  { name: "Həmid Ağabəyov", role: "SHO" },
  { name: "Gunel Abishova", role: "CASHİER" },
  { name: "Aynur Nagiyeva", role: "SHO" },
];

console.log("--- Adding ---");
for (const emp of TO_ADD) {
  const email = emailFor(emp.name);
  const hash = await bcrypt.hash(tempPassword(), 10);
  try {
    await sql`
      insert into members (kind, name, role, id_code, email, password_hash, access_level, section)
      values (${emp.kind}, ${emp.name}, ${emp.role}, ${idCode()}, ${email}, ${hash}, 'user', ${emp.section})
    `;
    console.log(`added: ${emp.name} (${email})`);
  } catch (error) {
    console.error(`FAILED to add ${emp.name}: ${error.message}`);
  }
}

console.log("\n--- Removing ---");
for (const name of TO_REMOVE) {
  const [row] = await sql`delete from members where name = ${name} and kind in ('staff','crew') returning name`;
  console.log(row ? `removed: ${row.name}` : `NOT FOUND (skipped): ${name}`);
}

console.log("\n--- Fixing roles ---");
for (const fix of ROLE_FIXES) {
  const [row] = await sql`update members set role = ${fix.role}, updated_at = now() where name = ${fix.name} returning name, role`;
  console.log(row ? `updated: ${row.name} -> ${row.role}` : `NOT FOUND (skipped): ${fix.name}`);
}

console.log("\nDone.");
