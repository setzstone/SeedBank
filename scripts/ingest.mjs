// SeedBank ingest. Runs in GitHub Actions when a "grain" issue gets the "approved" label.
// Reads the issue body (an issue-form render), validates the share code (an SS1 code from Cymatist or Synthesist, or a
// Ferro code), pulls the attached images down and resizes them, then appends the grain to grains.json.
import { inflateRawSync } from 'node:zlib';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import '../ferro.js';
const Ferro = globalThis.FerroCode;

const body = process.env.ISSUE_BODY || '';
const fail = (msg) => { writeFileSync('.ingest-error', msg); console.error(msg); process.exit(1); };

// ── 1. Parse the issue form. Fields render as "### Label\n\nvalue".
function field(label) {
  const m = body.match(new RegExp(`### ${label}\\s*\\n+([\\s\\S]*?)(?=\\n### |$)`));
  return m ? m[1].trim().replace(/^_No response_$/, '') : '';
}
// Text that ends up on the page: one line unless it is the notes, no control characters, held to a length.
const line = (s, max) => String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
const para = (s, max) => String(s || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max).trim();

const codeRaw = field('Share code').replace(/^```\w*\n?|```$/g, '').trim();
const ss1 = (codeRaw.match(/SS1:[A-Za-z0-9_-]+/) || [])[0];
const ferro = ss1 ? null : Ferro.read(codeRaw);
if (!ss1 && !ferro.ok) fail(/^no Ferro code/.test(ferro.error) ? 'no share code found in the issue' : 'the Ferro code did not read: ' + ferro.error);

const SOURCES = ['Cymatist', 'Synthesist'];
const sourceField = field('Found in');
const source = ferro ? 'Ferro' : (SOURCES.includes(sourceField) ? sourceField : 'Cymatist');
const video = (field('Video \\(optional\\)').match(/https?:\/\/\S+/) || [''])[0];
const nameField = field('Name'), byField = field('Found by'), notesField = field('Notes \\(optional\\)');
// Attachments only: GitHub's own hosts, whatever the text around the link says.
const GH_HOST = /(^|\.)(github\.com|githubusercontent\.com)$/;
const imageUrls = [...field('Screenshots').matchAll(/https?:\/\/[^\s)"'<>]+/g)].map(m => m[0])
  .filter(u => { try { return process.env.ALLOW_ANY_HOST || GH_HOST.test(new URL(u).hostname); } catch { return false; } });
if (!imageUrls.length) fail('no screenshots attached');

// ── 2. Decode and validate the code.
let rec;
if (ferro) {
  // A Ferro code carries the dials, the resolution and the seed, and no words: name and finder come from the form.
  rec = {
    coordId: ferro.id, code: ferro.code,
    name: line(nameField, Ferro.NAME_MAX), authorName: line(byField, Ferro.BY_MAX), notes: para(notesField, 1200),
    extra: { dials: ferro.dials, cells: ferro.cells, seed: ferro.seed },
  };
} else {
  let payload;
  try {
    let b64 = ss1.slice(4).replace(/-/g, '+').replace(/_/g, '/'); b64 += '='.repeat((4 - b64.length % 4) % 4);
    payload = JSON.parse(inflateRawSync(Buffer.from(b64, 'base64')).toString('utf8'));
  } catch (e) { fail('share code did not decode: ' + e.message); }
  const p = payload.p || {}, v = payload.v || {}, c = payload.c || {};
  const COORD = ['freeEnergy', 'resolution', 'inversion', 'halfLife', 'scaleDepth', 'coherence', 'equilibrium', 'temperature', 'viscosity', 'mass'];
  for (const k of COORD) if (!Number.isFinite(p[k])) fail(`share code is missing coordinate "${k}"`);

  // Same hash the games use for SS-XXXXXX. Do not change.
  const HASH_KEYS = [...COORD, 'tempo', 'hue', 'sat', 'lightness', 'opacity', 'trailLen', 'bgGlow', 'bgBlur', 'offsetX', 'offsetY', 'offsetZ', 'billboardOffset'];
  const coordHash = (pp) => {
    let h = '';
    for (const k of HASH_KEYS) { const x = pp[k]; if (x === undefined) continue; h += x < 1 ? x.toFixed(2) : x < 100 ? Math.round(x * 10) / 10 : Math.round(x); }
    let n = 0; for (let i = 0; i < h.length; i++) n = ((n << 5) - n) + h.charCodeAt(i) | 0;
    return 'SS-' + Math.abs(n).toString(36).toUpperCase().slice(0, 8);
  };
  // Name, finder and notes travel inside an SS1 code; the form's fields stand in where the code has none.
  rec = {
    coordId: coordHash({ ...p, ...v }), code: ss1,
    name: line(payload.n, 80) || line(nameField, 80), authorName: line(payload.a, 40) || line(byField, 40),
    notes: para(payload.d, 1200) || para(notesField, 1200),
    extra: { params: p, optics: v, camDist: c.d, camPosArr: c.p, camQuatArr: c.q },
  };
}
const { coordId, code } = rec;
const name = rec.name || 'Untitled ' + coordId;
const authorName = rec.authorName || line(process.env.ISSUE_USER, 40);
const notes = rec.notes;

// ── 3. Registry + slug.
const registry = existsSync('grains.json') ? JSON.parse(readFileSync('grains.json', 'utf8')) : {};
if (Object.values(registry).some(g => g.coordId === coordId)) fail(`this coordinate is already planted as ${coordId}`);
let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || coordId.toLowerCase();
if (registry[slug]) slug += '-' + coordId.toLowerCase().slice(3, 7);
if (registry[slug]) fail('a grain is already planted under this name');

// ── 4. Images: hero at 1600 wide, extras at 1600, a 240px blur-up thumb inlined as base64.
mkdirSync('img', { recursive: true });
const images = [];
for (let i = 0; i < Math.min(imageUrls.length, 12); i++) {
  let buf;
  try {
    const res = await fetch(imageUrls[i], { headers: { 'User-Agent': 'seedbank-ingest' } });
    if (!res.ok) fail(`could not download image ${i + 1} (${res.status})`);
    buf = Buffer.from(await res.arrayBuffer());
  } catch (e) { fail(`could not download image ${i + 1} (${e.message})`); }
  const file = `img/${slug}${i === 0 ? '' : '-' + i}.jpg`;
  try {
    await sharp(buf).rotate().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 86, mozjpeg: true }).toFile(file);
    await sharp(buf).rotate().jpeg({ quality: 92, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(file.replace(/\.jpg$/, '.full.jpg'));
  }
  catch (e) { fail(`attachment ${i + 1} isn't an image I can read (${e.message})`); }
  images.push('./' + file);
}
const thumbBuf = await sharp(readFileSync(images[0].slice(2))).resize({ width: 240 }).jpeg({ quality: 70 }).toBuffer();
const thumb = 'data:image/jpeg;base64,' + thumbBuf.toString('base64');

// ── 5. Write.
registry[slug] = {
  slug, name, coordId, authorName, source, notes, video, code, thumb,
  hero: images[0], images: images.slice(1),
  ...rec.extra,
  submittedBy: process.env.ISSUE_USER || '', issue: Number(process.env.ISSUE_NUMBER) || 0,
  date: new Date().toISOString().slice(0, 10),
};
writeFileSync('grains.json', JSON.stringify(registry, null, 1));
writeFileSync('.ingest-slug', slug);
console.log('planted', slug, coordId, source, images.length, 'images');
