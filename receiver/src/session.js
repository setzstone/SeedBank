// Sign-in to the review page: one password, kept in Cloudflare, and a cookie signed with it. A new password ends every session.
const COOKIE = '__Host-review', DAYS = 180, enc = new TextEncoder();
export const MIN = 12;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function sign(env, text) {
  const k = await crypto.subtle.importKey('raw', enc.encode(env.REVIEW_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode('review ' + text)));
}
const same = async (a, b) => { const [x, y] = [await sha(a), await sha(b)]; let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i); return d === 0; };
export const ready = env => (env.REVIEW_PASSWORD || '').length >= MIN;
export const matches = (env, typed) => same(typed, env.REVIEW_PASSWORD);
export async function cookie(env) {
  const ends = String(Date.now() + DAYS * 86400e3);
  return `${COOKIE}=${ends}.${await sign(env, ends)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}
export const noCookie = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
export async function signedIn(env, request) {
  if (!ready(env)) return false;
  const m = (request.headers.get('Cookie') || '').match(/(?:^|; )__Host-review=(\d+)\.([0-9a-f]{64})/);
  return !!m && Number(m[1]) > Date.now() && same(m[2], await sign(env, m[1]));
}
