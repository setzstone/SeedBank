// The one place that holds finds between their arrival and Setz's decision. Nothing here is public until it is approved.
import { DurableObject } from 'cloudflare:workers';
import * as github from './github.js';

const HOUR = 3600e3, DAY = 24 * HOUR;
export const LIMITS = { perSender: 10, perDay: 200, waiting: 100, tries: 10 };
const KEEP = { approved: 30 * DAY, declined: 7 * DAY };
const CHUNK = 1024 * 1024;

export class Inbox extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS finds (key TEXT PRIMARY KEY, id TEXT, code TEXT, name TEXT, by TEXT, notes TEXT, facts TEXT, type TEXT, size INTEGER, state TEXT, arrived INTEGER, decided INTEGER, issue TEXT);
      CREATE TABLE IF NOT EXISTS pictures (key TEXT, part INTEGER, bytes BLOB, PRIMARY KEY (key, part));
      CREATE TABLE IF NOT EXISTS counts (what TEXT PRIMARY KEY, n INTEGER, ends INTEGER);
      CREATE TABLE IF NOT EXISTS notes (what TEXT PRIMARY KEY, value TEXT);`);
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  note(what, value) {
    if (value === undefined) return (this.rows('SELECT value FROM notes WHERE what = ?', what)[0] || {}).value || '';
    this.sql.exec('INSERT INTO notes VALUES (?, ?) ON CONFLICT (what) DO UPDATE SET value = excluded.value', what, String(value));
  }
  // Counts one more of something in a window of time. False once the limit is reached.
  count(what, limit, span) {
    const now = Date.now(), c = this.rows('SELECT n, ends FROM counts WHERE what = ?', what)[0];
    if (c && c.ends > now) {
      if (c.n >= limit) return false;
      this.sql.exec('UPDATE counts SET n = n + 1 WHERE what = ?', what);
    } else this.sql.exec('INSERT INTO counts VALUES (?, 1, ?) ON CONFLICT (what) DO UPDATE SET n = 1, ends = excluded.ends', what, now + span);
    return true;
  }
  mayTry(sender) { return this.count('try ' + sender, LIMITS.tries, HOUR); }

  async add(find, picture, sender, page) {
    if (this.rows("SELECT 1 FROM finds WHERE id = ? AND state IN ('waiting', 'sending', 'approved')", find.id).length) return { status: 409, error: 'This place has already been sent in.' };
    if (this.rows("SELECT COUNT(*) AS n FROM finds WHERE state IN ('waiting', 'sending')")[0].n >= LIMITS.waiting) return { status: 503, error: 'SeedBank has a full inbox right now. Try again in a few days.' };
    if (!this.count('from ' + sender, LIMITS.perSender, DAY)) return { status: 429, error: 'You have sent ' + LIMITS.perSender + ' finds today. Try again tomorrow.' };
    if (!this.count('all', LIMITS.perDay, DAY)) return { status: 429, error: 'SeedBank has taken all it can today. Try again tomorrow.' };
    const key = crypto.randomUUID(), bytes = new Uint8Array(picture);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO finds VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', key, find.id, find.code, find.name, find.by, find.notes, JSON.stringify(find.facts), find.type, bytes.length, 'waiting', Date.now(), 0, '');
      for (let i = 0; i * CHUNK < bytes.length; i++) this.sql.exec('INSERT INTO pictures VALUES (?, ?, ?)', key, i, bytes.slice(i * CHUNK, (i + 1) * CHUNK));
    });
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + DAY);
    this.ctx.waitUntil(this.notify(page));
    return { status: 201, id: find.id };
  }

  // One notice, then none until the review page has been opened or a day has gone by, so a busy day is not a full mailbox.
  async notify(page) {
    const sent = Number(this.note('noticed')), looked = Number(this.note('looked'));
    if (sent > looked && Date.now() - sent < DAY) return;
    this.note('noticed', Date.now());
    try { await github.notice(this.env, page); this.note('trouble', ''); }
    catch (e) { this.note('noticed', sent); this.note('trouble', 'The last notice did not go out: ' + e.message); }
  }

  list() {
    this.note('looked', Date.now());
    const all = this.rows('SELECT key, id, name, by, notes, facts, state, arrived, decided, issue FROM finds ORDER BY arrived');
    return { waiting: all.filter(f => f.state === 'waiting' || f.state === 'sending'), done: all.filter(f => f.state === 'approved' || f.state === 'declined').sort((a, b) => b.decided - a.decided), trouble: this.note('trouble') };
  }

  picture(key) {
    const f = this.rows('SELECT type, state FROM finds WHERE key = ?', key)[0];
    if (!f) return null;
    const parts = this.rows('SELECT bytes FROM pictures WHERE key = ? ORDER BY part', key).map(r => new Uint8Array(r.bytes));
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
    return { type: f.type, state: f.state, bytes: out.buffer };
  }

  async approve(key, origin) {
    const f = this.rows('SELECT * FROM finds WHERE key = ?', key)[0];
    if (!f) return 'That find is no longer here.';
    if (f.state !== 'waiting') return '';          // a second tap on the same key
    this.sql.exec("UPDATE finds SET state = 'sending', decided = ? WHERE key = ?", Date.now(), key);
    try {
      const issue = await github.plant(this.env, f, `${origin}/picture/${key}`);
      this.sql.exec("UPDATE finds SET state = 'approved', issue = ? WHERE key = ?", issue, key);
      return '';
    } catch (e) {
      this.sql.exec("UPDATE finds SET state = 'waiting', decided = 0 WHERE key = ?", key);
      return 'Not planted. ' + e.message;
    }
  }
  decline(key) { this.sql.exec("UPDATE finds SET state = 'declined', decided = ? WHERE key = ? AND state = 'waiting'", Date.now(), key); return ''; }
  restore(key) { this.sql.exec("UPDATE finds SET state = 'waiting', decided = 0 WHERE key = ? AND state = 'declined'", key); return ''; }

  // Once a day: drop what is past its keep, and let a find that got stuck halfway be decided again.
  async alarm() {
    const now = Date.now();
    for (const [state, keep] of Object.entries(KEEP)) this.sql.exec('DELETE FROM finds WHERE state = ? AND decided < ?', state, now - keep);
    this.sql.exec('DELETE FROM pictures WHERE key NOT IN (SELECT key FROM finds)');
    this.sql.exec('DELETE FROM counts WHERE ends < ?', now);
    this.sql.exec("UPDATE finds SET state = 'waiting', decided = 0 WHERE state = 'sending' AND decided < ?", now - HOUR);
    if (this.rows('SELECT 1 FROM finds LIMIT 1').length) await this.ctx.storage.setAlarm(now + DAY);
  }
}
