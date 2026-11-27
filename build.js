#!/usr/bin/env node
// Builds walkthrough.html from steps.json, settings.json, and the files in src/.
// Usage: node build.js
// The output is one self-contained file. It needs no internet connection.

const fs = require("fs");
const path = require("path");

const root = __dirname;
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

function fail(msg) {
  console.error("\nBuild stopped: " + msg + "\n");
  process.exit(1);
}

let settings, data;
try { settings = JSON.parse(read("settings.json")); } catch (e) { fail("settings.json is not valid JSON. " + e.message); }
try { data = JSON.parse(read("steps.json")); } catch (e) { fail("steps.json is not valid JSON. " + e.message); }

// ---------- Validation ----------
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const seen = new Set();
function checkId(id, where) {
  if (typeof id !== "string" || !ID_RE.test(id)) fail(`${where} has an invalid id "${id}". Use lowercase letters, numbers, and hyphens.`);
  if (seen.has(id)) fail(`The id "${id}" is used more than once. Every id must be unique.`);
  seen.add(id);
}
function checkText(obj, where, required) {
  if (obj == null) { if (required) fail(`${where} is missing.`); return; }
  if (typeof obj.text !== "string" || !obj.text.trim()) fail(`${where} needs a "text" value.`);
  if (typeof obj.draft !== "boolean") fail(`${where} needs "draft": true or false.`);
}
function checkNoDashes(value, where) {
  if (value.indexOf(String.fromCharCode(0x2014)) !== -1) fail(`${where} contains an em dash. House style does not allow them.`);
}

if (!Array.isArray(data.steps) || data.steps.length === 0) fail("steps.json must have a non-empty \"steps\" list.");

data.steps.forEach((s, i) => {
  const where = `Step ${i + 1} (${s.title || "untitled"})`;
  checkId(s.id, where);
  if (!s.title) fail(`${where} needs a title.`);
  if (s.status !== "ready" && s.status !== "coming-soon") fail(`${where} needs "status": "ready" or "coming-soon".`);
  if (s.status === "coming-soon") return;
  checkText(s.why, `${where} "why"`, true);
  checkText(s.before, `${where} "before"`, true);
  checkText(s.doneWhen, `${where} "doneWhen"`, true);
  if (!Array.isArray(s.checklist) || s.checklist.length === 0) fail(`${where} needs at least one checklist item.`);
  s.checklist.forEach((c, j) => {
    const cw = `${where}, checklist item ${j + 1}`;
    checkId(c.id, cw);
    if (!c.title) fail(`${cw} needs a title.`);
    checkText(c.detail, `${cw} "detail"`, false);
    checkText(c.next, `${cw} "next"`, false);
    (c.prompts || []).forEach((p, k) => {
      const pw = `${cw}, prompt ${k + 1}`;
      checkId(p.id, pw);
      if (!p.title || !p.text) fail(`${pw} needs a title and text.`);
      if (typeof p.draft !== "boolean") fail(`${pw} needs "draft": true or false.`);
    });
  });
  (s.tools || []).forEach((t, k) => {
    if (!t.label) fail(`${where}, tool ${k + 1} needs a label.`);
    if (t.url && !/^https?:\/\//.test(t.url)) fail(`${where}, tool "${t.label}" has a link that does not start with http.`);
  });
});
checkNoDashes(JSON.stringify(data), "steps.json");

// ---------- Assemble ----------
const c = settings.colors || {};
const cssVars = ":root{" + Object.keys(c).map((k) =>
  "--" + k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()) + ":" + c[k]).join(";") + "}";

const safeJson = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c").replace(new RegExp("\\u2028", "g"), "\\u2028").replace(new RegExp("\\u2029", "g"), "\\u2029");
const escHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const payload = {
  settings: { title: settings.title, tagline: settings.tagline, storageKey: settings.storageKey },
  steps: data.steps,
  builtAt: new Date().toISOString().slice(0, 10)
};

let html = read("src/template.html");
html = html
  .split("{{TITLE}}").join(escHtml(settings.title))
  .split("{{THEME_COLOR}}").join(escHtml(c.accent || "#1f5f5b"))
  .replace("/*{{CSS_VARS}}*/", () => cssVars)
  .replace("/*{{CSS}}*/", () => read("src/styles.css"))
  .replace("{{DATA_JSON}}", () => safeJson(payload))
  .replace("//{{APP_JS}}", () => read("src/app.js"));

fs.writeFileSync(path.join(root, "walkthrough.html"), html);
const ready = data.steps.filter((s) => s.status === "ready").length;
console.log(`Built walkthrough.html: ${data.steps.length} steps (${ready} ready, ${data.steps.length - ready} coming soon).`);
