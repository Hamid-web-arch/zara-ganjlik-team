#!/usr/bin/env node
// Local dev server that replaces `vercel dev` entirely: serves the Vite frontend and the
// /api/* backend together on one port, with no Vercel CLI, login, or version dependency.
// It polyfills the handful of request/response helpers Vercel's Node runtime normally adds
// (req.query, req.cookies, req.body, res.status().json()) so backend/*.js runs unchanged,
// and mirrors vercel.json's rewrite (/api/:path* -> /api/router?path=:path*) by hand.
//
// Run: node backend/dev-server.mjs

import fs from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

function loadEnvLocal() {
  const envPath = path.join(projectRoot, ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
}
loadEnvLocal();

const { createServer: createViteServer } = await import("vite");
const { default: authHandler } = await import("./auth.js");
const { default: routerHandler } = await import("./router.js");
const { default: cloudinarySignatureHandler } = await import("./cloudinary-signature.js");

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    cookies[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return cookies;
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return {};
  }
}

function enhanceResponse(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(body));
  };
  return res;
}

async function handleApi(req, res, url) {
  req.cookies = parseCookies(req.headers.cookie);
  req.query = Object.fromEntries(url.searchParams);
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) req.body = await readJsonBody(req);
  enhanceResponse(res);

  try {
    if (url.pathname === "/api/auth") return await authHandler(req, res);
    if (url.pathname === "/api/cloudinary-signature") return await cloudinarySignatureHandler(req, res);
    // Everything else mirrors vercel.json: /api/<rest> -> router handler with path=<rest>.
    req.query.path = url.pathname.replace(/^\/api\//, "");
    return await routerHandler(req, res);
  } catch (error) {
    console.error("Dev server xətası:", error);
    res.status(500).json({ error: "Server xətası baş verdi." });
  }
}

const vite = await createViteServer({ root: projectRoot, server: { middlewareMode: true }, appType: "spa" });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    await handleApi(req, res, url);
    return;
  }
  vite.middlewares(req, res);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n  Hazırdır: http://localhost:${PORT}\n`);
});
