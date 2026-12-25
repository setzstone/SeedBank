// The three things the service asks of GitHub. The key can write issues on this one repository and nothing else.
import Ferro from './ferro.js';

async function ask(env, path, body) {
  if (!env.GITHUB_KEY) throw new Error('The GitHub key is not set in Cloudflare.');
  let res;
  try {
    res = await fetch(env.GITHUB_API + path, {
      method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + env.GITHUB_KEY.trim(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'seedbank-finds', 'Content-Type': 'application/json' },
    });
  } catch { throw new Error('GitHub did not answer. Try again in a minute.'); }
  if (res.status === 401) throw new Error('GitHub refused the key. It may have run out, or been pasted in part.');
  if (res.status === 403 || res.status === 404) throw new Error('The GitHub key does not have Issues: read and write on ' + env.REPO + '.');
  if (!res.ok) throw new Error('GitHub answered ' + res.status + '. Try again in a minute.');
  return { json: await res.json(), headers: res.headers };
}

// The notice names no find: its text is public, and nothing a stranger typed is public before it is approved.
// GitHub mails nobody about their own acts, so .github/workflows/ingest.yml answers this issue with a mention, and closes it.
export const notice = (env, page, test) => ask(env, `/repos/${env.REPO}/issues`, {
  title: test ? 'Test notice from the review page' : 'A find from Ferro is waiting', body: page, labels: ['notice'],
});

// An approved find, in the shape of the submission form. Its two labels have the approve step plant it at once.
export async function plant(env, f, picture) {
  const body = `### Share code\n\n\`\`\`text\n${f.code}\n\`\`\`\n\n### Found in\n\nFerro\n\n### Screenshots\n\n![Picture](${picture})\n\n### Sent from\n\nFerro`;
  const { json } = await ask(env, `/repos/${env.REPO}/issues`, { title: 'Grain: ' + f.name, body, labels: ['grain', 'approved'] });
  return json.html_url;
}

// Whose key it is and when it runs out, for the foot of the review page.
export async function keyState(env) {
  try {
    const { json, headers } = await ask(env, '/user');
    const owner = env.REPO.split('/')[0];
    if (json.login.toLowerCase() !== owner.toLowerCase()) return { ok: false, text: `The GitHub key belongs to ${json.login}, not ${owner}.` };
    const m = (headers.get('github-authentication-token-expiration') || '').match(/^\d{4}-\d\d-\d\d/);
    return { ok: true, text: m ? 'GitHub key: works until ' + m[0] : 'GitHub key: works' };
  } catch (e) { return { ok: false, text: e.message }; }
}
