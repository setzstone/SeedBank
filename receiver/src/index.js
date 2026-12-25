// SeedBank finds: takes a find straight from Ferro, holds it, and gives Setz a page to approve or decline it.
//   POST /submit        Ferro sends a find: the picture as the body, the share code in the header X-Find-Code
//   GET  /              the review page, behind a password
//   GET  /picture/<key> a find's picture: to the signed-in reviewer, and to anyone once the find is approved
import { Inbox } from './inbox.js';
import Ferro from './ferro.js';
import { unpack, pack } from '../../scripts/share.mjs';
import * as session from './session.js';
import * as github from './github.js';
import * as page from './page.js';
export { Inbox };

const MAX_PICTURE = 3 * 1024 * 1024;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Find-Code', 'Access-Control-Max-Age': '86400' };
const json = (status, o) => new Response(JSON.stringify({ ok: status < 300, ...o }), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const inbox = env => env.INBOX.get(env.INBOX.idFromName('inbox'));
const senderOf = async request => (await session.sha('seedbank ' + new Date().toISOString().slice(0, 10) + ' ' + (request.headers.get('CF-Connecting-IP') || ''))).slice(0, 24);

function pictureType(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return '';
}
// Reads the body, and stops as soon as it passes the limit, whatever its stated length is.
async function read(request, max) {
  if (Number(request.headers.get('Content-Length')) > max) return null;
  const parts = []; let n = 0;
  if (request.body) for await (const c of request.body) { n += c.length; if (n > max) return null; parts.push(c); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

async function submit(request, env, url) {
  if (!session.ready(env) || !env.GITHUB_KEY) return json(503, { error: 'SeedBank is not taking finds yet.' });
  const text = request.headers.get('X-Find-Code') || '', share = Ferro.shareIn(text);
  if (!share) return json(400, { error: 'The find came without a share code SeedBank can read.' });
  let g; try { g = Ferro.fromShare(unpack(share)); } catch { return json(400, { error: 'The share code did not unpack.' }); }
  if (!g.ok) return json(400, { error: 'The share code did not read: ' + g.error + '.' });
  if (!g.name) return json(400, { error: 'The find needs a name.' });
  const picture = await read(request, MAX_PICTURE);
  if (!picture) return json(413, { error: 'The picture is larger than 3 MB.' });
  const type = pictureType(picture);
  if (!type) return json(415, { error: 'The find needs a picture: JPEG, PNG or WebP.' });
  try {   // already on the bank? When the list cannot be read, the approve step still catches it.
    const feed = await (await fetch(env.SITE + 'feed/ferro.json', { signal: AbortSignal.timeout(4000) })).json();
    const there = feed.grains.find(x => x.id === g.id);
    if (there) return json(409, { error: `This place is already on SeedBank as "${there.name}".`, id: g.id });
  } catch { }
  const find = { id: g.id, name: g.name, by: g.by, notes: g.notes, facts: Ferro.facts(g), type, code: pack({ p: g.p, look: g.look, name: g.name, notes: g.notes, by: g.by }) };
  const r = await inbox(env).add(find, picture.buffer, await senderOf(request), url.origin + '/');
  return json(r.status, r.error ? { error: r.error, id: g.id } : { id: r.id, state: 'waiting' });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname, post = request.method === 'POST';
    if (path === '/submit') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      if (!post) return json(405, { error: 'Send a find with POST.' });
      try { return await submit(request, env, url); } catch (e) { console.error(e); return json(500, { error: 'SeedBank could not take the find. Try again later.' }); }
    }
    const back = headers => new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store', ...headers } });
    if (post && request.headers.get('Origin') !== url.origin) return page.plain(403, 'Open the review page and try again.');
    const pic = path.match(/^\/picture\/([0-9a-f-]{36})$/);
    if (pic && request.method === 'GET') {
      const p = await inbox(env).picture(pic[1]);
      if (!p || (p.state !== 'approved' && p.state !== 'sending' && !(await session.signedIn(env, request)))) return page.plain(404, 'Nothing here.');
      return new Response(p.bytes, { headers: { 'Content-Type': p.type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'X-Robots-Tag': 'noindex' } });
    }
    if (path === '/sign-in' && post) {
      if (!session.ready(env)) return back();
      if (!(await inbox(env).mayTry(await senderOf(request)))) return page.signIn(env, 429, 'Too many tries. Wait an hour.');
      const typed = String((await request.formData()).get('password') || '');
      return (await session.matches(env, typed)) ? back({ 'Set-Cookie': await session.cookie(env) }) : page.signIn(env, 403, 'That password does not match.');
    }
    if (path !== '/' && !post) return page.plain(404, 'Nothing here.');
    if (!(await session.signedIn(env, request))) return post ? back() : page.signIn(env, 200);
    if (path === '/') return page.review(env, await inbox(env).list(), await github.keyState(env));
    if (path === '/sign-out') return back({ 'Set-Cookie': session.noCookie });
    if (path === '/test-notice') { try { await github.notice(env, url.origin + '/', true); return page.done('Test notice sent. GitHub emails you in a minute or two.'); } catch (e) { return page.done(e.message, true); } }
    const act = path.match(/^\/(approve|decline|restore)$/);
    if (!act) return page.plain(404, 'Nothing here.');
    const key = String((await request.formData()).get('key') || ''), said = await inbox(env)[act[1]](key, url.origin);
    return said ? page.done(said, true) : back();
  },
};
