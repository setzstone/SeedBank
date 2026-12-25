// Builds feed/ferro.json: every Ferro grain on the bank, newest first, in the shape Ferro fetches.
// The ingest script calls ferroFeed() after it plants a grain. Run by hand (node scripts/feed.mjs) after an edit to grains.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pack } from './share.mjs';

export const SITE = process.env.SITE || 'https://setzstone.github.io/SeedBank/';
// Where Ferro sends a find with no GitHub account: the service in receiver/, ending in /submit. Empty until it is running.
export const RECEIVE = '';

export function ferroFeed(registry, site = SITE) {
  const abs = p => (p ? new URL(p, site).href : '');
  const grains = Object.values(registry).filter(g => g.source === 'Ferro' && g.dials).map(g => {
    const p = g.p || g.code, by = g.authorName || '', notes = g.notes || '';
    const e = {
      id: g.coordId, slug: g.slug, name: g.name, by, notes, tags: [],
      planted: g.planted || (g.date ? g.date + 'T00:00:00Z' : ''),
      p,
    };
    if (g.look) e.v = g.look;
    if (g.filled) e.filled = g.filled;   // what the find's code left empty: 'by', 'notes'
    e.code = pack({ p, look: g.look, name: g.name, notes, by });
    e.picture = { square: abs(g.square), hero: abs(g.hero), full: abs(g.hero && g.hero.replace(/\.jpg$/i, '.full.jpg')) };
    if (Array.isArray(g.size)) { e.picture.width = g.size[0]; e.picture.height = g.size[1]; }
    e.page = new URL('?g=' + encodeURIComponent(g.slug), site).href;
    e.submittedBy = g.submittedBy || '';
    return e;
  }).sort((a, b) => b.planted.localeCompare(a.planted) || a.slug.localeCompare(b.slug));
  return { feed: 1, app: 'Ferro', site, submit: new URL('submit.html', site).href, receive: RECEIVE, updated: grains.length ? grains[0].planted : '', count: grains.length, grains };
}

export function writeFerroFeed(registry, site = SITE) {
  mkdirSync('feed', { recursive: true });
  writeFileSync('feed/ferro.json', JSON.stringify(ferroFeed(registry, site), null, 1) + '\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFerroFeed(JSON.parse(readFileSync('grains.json', 'utf8')));
  console.log('wrote feed/ferro.json');
}
