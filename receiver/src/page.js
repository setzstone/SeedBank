// The review page. Its look is submit.html's. It runs no script: every key is a plain form.
import { ready, MIN } from './session.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS = `
  :root { --accent-rgb: 255, 170, 85; --ink: #e8e2d6; --ink-dim: rgba(232,226,214,.62); --mono: 'JetBrains Mono', 'Fira Code', ui-monospace, Menlo, monospace; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; background: #000; color: var(--ink); font-family: var(--mono); }
  body::after { content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 0;
    background: repeating-linear-gradient(0deg, rgba(255,200,130,.045) 0 1px, transparent 1px 3px); mix-blend-mode: screen; }
  main { position: relative; z-index: 1; max-width: 640px; margin: 0 auto; padding: calc(18px + env(safe-area-inset-top)) 20px calc(40px + env(safe-area-inset-bottom)); }
  .mark { font-size: 12px; margin-bottom: 28px; } .mark b { font-weight: 500; color: rgb(var(--accent-rgb)); } .mark a { color: inherit; text-decoration: none; }
  h1 { font-size: 22px; font-weight: 500; margin: 0 0 6px; }
  .lede { font-size: 13px; color: var(--ink-dim); line-height: 1.55; margin: 0 0 22px; max-width: 52ch; }
  label { display: block; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-dim); margin: 18px 0 8px; }
  input { width: 100%; font: inherit; font-size: 16px; color: var(--ink); background: rgba(255,255,255,.04); border: 1px solid rgba(var(--accent-rgb), .25); border-radius: 3px; padding: 10px 12px; }
  input:focus { outline: none; border-color: rgba(var(--accent-rgb), .7); }
  .preview { margin-top: 18px; padding: 14px 16px; border: 1px solid rgba(var(--accent-rgb), .18); border-radius: 3px; background: rgba(255,255,255,.02); }
  .preview .id { font-size: 12px; color: rgb(var(--accent-rgb)); letter-spacing: .06em; }
  .preview h2 { margin: 2px 0 2px; font-size: 20px; font-weight: 500; overflow-wrap: anywhere; } .preview .by { font-size: 12px; color: var(--ink-dim); margin-bottom: 12px; overflow-wrap: anywhere; }
  .preview .note { font-size: 12px; line-height: 1.5; margin: 0 0 12px; overflow-wrap: anywhere; }
  .preview img { display: block; width: 100%; height: 62vh; object-fit: contain; background: #000; border-radius: 3px; margin-bottom: 14px; }
  .coords { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 16px; font-size: 12px; margin: 0; }
  .coords div { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,.06); }
  .coords dt { color: var(--ink-dim); } .coords dd { margin: 0; font-variant-numeric: tabular-nums; }
  .err { margin: 10px 0 0; font-size: 12px; line-height: 1.5; color: #ff8a6a; }
  .btn { display: block; width: 100%; text-align: center; margin-top: 22px; padding: 13px 16px; border-radius: 3px; text-decoration: none; font: inherit; font-size: 13px;
    letter-spacing: .04em; color: rgb(var(--accent-rgb)); background: rgba(var(--accent-rgb), .08); border: 1px solid rgba(var(--accent-rgb), .45); cursor: pointer; }
  .btn.quiet { color: var(--ink); background: none; border-color: rgba(232,226,214,.3); }
  .btn:focus-visible, .link:focus-visible { outline: 2px solid rgb(var(--accent-rgb)); outline-offset: 2px; }
  .keys { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  h3 { font-size: 11px; font-weight: 400; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-dim); margin: 34px 0 4px; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 16px; font-size: 12px; min-height: 43px; border-bottom: 1px solid rgba(255,255,255,.06); }
  .row span { min-width: 0; overflow-wrap: anywhere; } .row i { font-style: normal; color: var(--ink-dim); }
  .link { flex: none; font: inherit; font-size: 12px; color: rgb(var(--accent-rgb)); background: none; border: 0; padding: 14px 0; cursor: pointer; text-decoration: none; }`;

function html(status, title, body) {
  return new Response(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}: Scale Space SeedBank</title>
<style>${CSS}
</style>
</head>
<body>
<main>
  <div class="mark"><a href="/"><b>Scale Space</b> SeedBank</a></div>
${body}
</main>
</body>
</html>`, { status, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  } });
}
const act = (to, key, label, cls) => `<form method="post" action="/${to}">${key ? `<input type="hidden" name="key" value="${esc(key)}">` : ''}<button class="${cls}">${label}</button></form>`;
const err = t => (t ? `  <p class="err" role="alert">${esc(t)}</p>` : '');

export const plain = (status, text) => html(status, text, `  <h1>${esc(text)}</h1>`);
export const done = (text, bad) => html(bad ? 502 : 200, 'Review', `  <h1>${bad ? 'That did not work' : 'Done'}</h1>\n  <p class="lede">${esc(text)}</p>\n  <a class="btn" href="/">Back to review</a>`);

export function signIn(env, status, wrong) {
  if (!ready(env)) return html(503, 'Review', `  <h1>Not set up yet</h1>\n  <p class="lede">${env.REVIEW_PASSWORD ? `REVIEW_PASSWORD in Cloudflare is shorter than ${MIN} characters.` : 'REVIEW_PASSWORD is not set in Cloudflare.'}</p>`);
  return html(status, 'Review', `  <h1>Review finds</h1>
  <form method="post" action="/sign-in">
    <input type="text" name="username" value="seedbank" autocomplete="username" hidden>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
${err(wrong)}
    <button class="btn">Sign in</button>
  </form>`);
}

function find(f) {
  const facts = JSON.parse(f.facts).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  return `  <section class="preview">
    <img src="/picture/${esc(f.key)}" alt="${esc(f.name)}">
    <div class="id">${esc(f.id)}</div>
    <h2>${esc(f.name)}</h2>
    <div class="by">found by ${esc(f.by || 'anonymous')}</div>
${f.notes ? `    <p class="note">${esc(f.notes)}</p>\n` : ''}    <dl class="coords">${facts}</dl>
    <div class="keys">${act('decline', f.key, 'Decline', 'btn quiet')}${act('approve', f.key, 'Approve', 'btn')}</div>
  </section>`;
}
const old = f => `  <div class="row"><span>${esc(f.name)} <i>${f.state}</i></span>${f.state === 'declined' ? act('restore', f.key, 'Put back', 'link') : `<a class="link" href="${esc(f.issue)}" target="_blank" rel="noopener">GitHub</a>`}</div>`;

export function review(env, { waiting, done, trouble }, key) {
  const n = waiting.length;
  return html(200, 'Review', `  <h1>${n ? n + (n === 1 ? ' find' : ' finds') + ' to review' : 'Nothing to review'}</h1>
${err(key.ok ? '' : key.text)}${err(trouble)}
${waiting.map(find).join('\n')}
${done.length ? '  <h3>Decided</h3>\n' + done.map(old).join('\n') : ''}
  <h3>Settings</h3>
  <div class="row"><span>${key.ok ? esc(key.text) : 'GitHub key: not working'}</span></div>
  <div class="row"><span>Email notice</span>${act('test-notice', '', 'Send a test', 'link')}</div>
  <div class="row"><span>This device</span>${act('sign-out', '', 'Sign out', 'link')}</div>`);
}
