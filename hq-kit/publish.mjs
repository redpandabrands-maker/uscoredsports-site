#!/usr/bin/env node
// U Scored HQ publisher. Wraps a content fragment in the HQ template, encrypts it with the
// shared HQ password (StatiCrypt), and rebuilds the encrypted hub at /hq/.
//
// Password: env HQ_PASSWORD (ask the user each session; never write it to a file).
// Run from the repo root. Requires Node 18+ and npx (StatiCrypt v3 is fetched on demand).
//
//   node hq-kit/publish.mjs --list
//   node hq-kit/publish.mjs --area finance --slug cash-plan --title "Cash plan to year end" \
//        --summary "One line on what this is and the headline." --source "Finaloop, Data Doe" \
//        --content /tmp/hq-src/cash-plan.html
//   node hq-kit/publish.mjs --archive --area finance --slug cash-plan
//   node hq-kit/publish.mjs --init            (first-time hub creation only)

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

// ---- Content areas. Adding/renaming an area needs the user's explicit OK. ----
export const AREAS = [
  { id: 'sales',       name: 'Sales & Performance',     blurb: 'Revenue, units, profit, trends by product' },
  { id: 'advertising', name: 'Advertising & PPC',       blurb: 'Campaign performance, audits, ad strategy' },
  { id: 'inventory',   name: 'Inventory & Supply Chain', blurb: 'Stock, POs, shipments, reorder plans' },
  { id: 'finance',     name: 'Finance & Cash',          blurb: 'Cash flow, P&L, unit economics' },
  { id: 'product',     name: 'Products & Brand',        blurb: 'Catalog, launches, listings, brand, competitors' },
  { id: 'strategy',    name: 'Strategy & Planning',     blurb: 'Plans, decisions, goals, reviews' },
];
const MAX_LIVE_PER_AREA = 8;

const ROOT = process.cwd();
const KIT = path.join(ROOT, 'hq-kit');
const HQ = path.join(ROOT, 'hq');
const HUB = path.join(HQ, 'index.html');
const STATICRYPT = ['--yes', 'staticrypt@3'];
const BRAND = ['--template', path.join(KIT, 'password_template.html'),
  '--template-title', 'U Scored HQ', '--template-instructions', 'Team access only.',
  '--template-button', 'Open HQ', '--template-color-primary', '#03352e',
  '--template-color-secondary', '#f3ede6', '--template-remember', 'Remember me on this device',
  '--template-error', 'That password didn\'t work.', '--remember', '30'];

const args = process.argv.slice(2);
const flag = (k) => args.includes('--' + k);
const opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
const die = (m) => { console.error('✖ ' + m); process.exit(1); };
const esc = (s = '') => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
const fmtDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

if (!fs.existsSync(path.join(ROOT, '.staticrypt.json'))) die('Run from the repo root (missing .staticrypt.json).');
const PW = process.env.HQ_PASSWORD;
if (!PW) die('Set HQ_PASSWORD (ask the user for the HQ password).');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-'));
const run = (a) => execFileSync('npx', [...STATICRYPT, ...a], { cwd: ROOT, stdio: 'pipe', env: (({ STATICRYPT_PASSWORD, ...e }) => e)(process.env) });

function encrypt(srcFile, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  run([srcFile, '-p', PW, '-d', outDir, '--short', ...BRAND]);
}

function readManifest() {
  if (!fs.existsSync(HUB)) return null;
  const out = path.join(tmp, 'dec');
  try { run([HUB, '--decrypt', '-p', PW, '-d', out]); } catch { die('Wrong HQ password (could not unlock the existing hub). Nothing was changed.'); }
  const decFile = path.join(out, 'index.html');
  if (!fs.existsSync(decFile)) die('Wrong HQ password (could not unlock the existing hub). Nothing was changed.');
  const html = fs.readFileSync(decFile, 'utf8');
  const m = html.match(/<script type="application\/json" id="hq-manifest">([\s\S]*?)<\/script>/);
  if (!m) die('Hub has no manifest; refusing to continue.');
  return JSON.parse(m[1]);
}

function render(vars) {
  let t = fs.readFileSync(path.join(KIT, 'template.html'), 'utf8');
  for (const [k, v] of Object.entries(vars)) t = t.split('{{' + k + '}}').join(v);
  return t;
}

function buildHub(manifest) {
  const live = manifest.pages.filter((p) => !p.archived);
  const sections = AREAS.map((a) => {
    const pages = live.filter((p) => p.area === a.id).sort((x, y) => y.updated.localeCompare(x.updated));
    const tiles = pages.length
      ? `<div class="tiles">${pages.map((p) => `<a class="tile" href="/hq/${p.area}/${p.slug}.html"><h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p><span class="when">Updated ${fmtDate(p.updated)}</span></a>`).join('')}</div>`
      : `<p class="empty">Nothing published here yet.</p>`;
    return `<section class="area" id="${a.id}"><div class="area-head"><h2>${a.name}</h2><span class="muted">${a.blurb}</span></div>${tiles}</section>`;
  }).join('\n');
  const arch = manifest.pages.filter((p) => p.archived);
  const archive = arch.length
    ? `<details class="archive"><summary>Archive (${arch.length})</summary><div class="tiles" style="margin-top:14px">${arch.map((p) => `<a class="tile" href="/hq/${p.area}/${p.slug}.html"><h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p><span class="when">Archived · last updated ${fmtDate(p.updated)}</span></a>`).join('')}</div></details>`
    : '';
  const lastUpdated = live.length ? live.map((p) => p.updated).sort().pop() : manifest.created;
  const html = render({
    TITLE: 'Headquarters',
    CRUMB: 'U Scored Sports · Internal',
    META: `${live.length} published page${live.length === 1 ? '' : 's'} · last update <b>${fmtDate(lastUpdated)}</b>`,
    SUMMARY: '<p class="summary">Finished work from our Claude projects, organized by area. Each page is a snapshot. Check its date.</p>',
    CONTENT: sections + archive + `\n<script type="application/json" id="hq-manifest">${JSON.stringify(manifest)}</script>`,
    FOOTNOTE: 'Publishing point for finalized work only',
  });
  const src = path.join(tmp, 'hub', 'index.html');
  fs.mkdirSync(path.dirname(src), { recursive: true });
  fs.writeFileSync(src, html);
  encrypt(src, HQ);
}

// ---------------- commands ----------------
let manifest = readManifest();

if (flag('init')) {
  if (manifest) die('Hub already exists.');
  buildHub({ created: today(), pages: [] });
  console.log('✔ Created encrypted hub at hq/index.html');
  process.exit(0);
}
if (!manifest) die('No hub yet. Run with --init first.');

if (flag('rotate')) {
  // Change the shared password: decrypt every HQ page with HQ_PASSWORD, re-encrypt with HQ_NEW_PASSWORD.
  const NEW = process.env.HQ_NEW_PASSWORD;
  if (!NEW) die('Set HQ_NEW_PASSWORD.');
  const files = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const f = path.join(d, e.name); e.isDirectory() ? walk(f) : f.endsWith('.html') && files.push(f); });
  walk(HQ);
  for (const f of files) {
    const out = path.join(tmp, 'rot', path.relative(HQ, path.dirname(f)));
    run([f, '--decrypt', '-p', PW, '-d', out]);
    const dec = path.join(out, path.basename(f));
    if (!fs.existsSync(dec)) die('Could not decrypt ' + f + '; nothing changed for it.');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    execFileSync('npx', [...STATICRYPT, dec, '-p', NEW, '-d', path.dirname(f), '--short', ...BRAND], { cwd: ROOT, stdio: 'pipe' });
  }
  console.log(`✔ Re-encrypted ${files.length} HQ page(s) with the new password.`);
  process.exit(0);
}

if (flag('list')) {
  for (const a of AREAS) {
    const ps = manifest.pages.filter((p) => p.area === a.id);
    console.log(`\n${a.name} [${a.id}]`);
    if (!ps.length) console.log('  (empty)');
    for (const p of ps) console.log(`  ${p.archived ? '[archived] ' : ''}${p.slug}: "${p.title}" (updated ${p.updated})`);
  }
  process.exit(0);
}

const area = opt('area'), slug = opt('slug');
if (!AREAS.find((a) => a.id === area)) die(`--area must be one of: ${AREAS.map((a) => a.id).join(', ')}`);
if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) die('--slug must be lowercase-words-with-dashes');
const existing = manifest.pages.find((p) => p.area === area && p.slug === slug);

if (flag('archive')) {
  if (!existing) die('No such page.');
  existing.archived = true;
  buildHub(manifest);
  console.log(`✔ Archived ${area}/${slug}`);
  process.exit(0);
}

const title = opt('title'), summary = opt('summary'), contentFile = opt('content'), source = opt('source') || '';
if (!title || !summary || !contentFile) die('Need --title, --summary and --content.');
if (summary.length > 220) die('--summary should be one or two sentences (≤220 chars).');
if (!fs.existsSync(contentFile)) die('Content file not found.');
if (path.resolve(contentFile).startsWith(ROOT + path.sep)) die('Keep the content fragment OUTSIDE the repo (e.g. /tmp/hq-src/). Plaintext must never be committed.');
const live = manifest.pages.filter((p) => p.area === area && !p.archived);
if (!existing && live.length >= MAX_LIVE_PER_AREA) die(`${area} already has ${MAX_LIVE_PER_AREA} live pages. Update or archive one instead of adding more.`);

const a = AREAS.find((x) => x.id === area);
const date = today();
const page = render({
  TITLE: esc(title),
  CRUMB: `<a href="/hq/">HQ</a> / <a href="/hq/#${area}">${a.name}</a>`,
  META: `Updated <b>${fmtDate(date)}</b>${source ? ` · Source: ${esc(source)}` : ''}`,
  SUMMARY: `<p class="summary">${esc(summary)}</p>`,
  CONTENT: fs.readFileSync(contentFile, 'utf8'),
  FOOTNOTE: `Snapshot as of ${fmtDate(date)}`,
});
const src = path.join(tmp, 'page', `${slug}.html`);
fs.mkdirSync(path.dirname(src), { recursive: true });
fs.writeFileSync(src, page);
encrypt(src, path.join(HQ, area));

if (existing) Object.assign(existing, { title, summary, updated: date, archived: false });
else manifest.pages.push({ area, slug, title, summary, updated: date, created: date });
buildHub(manifest);
console.log(`✔ ${existing ? 'Updated' : 'Published'} hq/${area}/${slug}.html and refreshed the hub.\n  URL: https://uscoredsports.com/hq/${area}/${slug}.html`);
