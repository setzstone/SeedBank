// What the action does with an event on a submission (an issue that carries the label "grain").
//   preview: a submission arrived. Say on it what would be planted, or what is wrong with it. One sent from the GitHub app
//            carries no label, since the app has no issue forms: its title says what it is, and the action labels it.
//   plant:   the owner approved it, with the label "approved" or with a reply that says only "approve".
//   decline: the owner turned it down, with a reply that says only "decline".
//   none:    anything else. A find that arrives approved (from the review page, receiver/) needs no preview.
// Only the repository owner's reply counts, and only its first line: a mail reply may carry a signature under it.
import { fileURLToPath } from 'node:url';

const PLANT = ['approve', 'approved', 'plant'], DECLINE = ['decline', 'declined'];

export function decide({ event, action, label, labels = [], state, comment, commenter, owner }) {
  if (event === 'issues') {
    if (action === 'opened') return state === 'open' && !labels.includes('grain') && !labels.includes('approved') ? 'preview' : 'none';
    if (action !== 'labeled') return 'none';
    if (label === 'approved') return 'plant';
    return label === 'grain' && state === 'open' && !labels.includes('approved') ? 'preview' : 'none';
  }
  if (event === 'issue_comment') {
    if (action !== 'created' || state !== 'open' || !owner || commenter !== owner) return 'none';
    const first = String(comment || '').split(/\r?\n/).map(s => s.trim()).find(Boolean) || '';
    const word = (first.match(/^([A-Za-z]+)[.!]*$/) || [])[1];
    if (!word) return 'none';
    if (PLANT.includes(word.toLowerCase())) return 'plant';
    if (DECLINE.includes(word.toLowerCase())) return 'decline';
  }
  return 'none';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const e = process.env;
  console.log(decide({ event: e.EVENT, action: e.ACTION, label: e.LABEL, labels: JSON.parse(e.LABELS || '[]'), state: e.STATE, comment: e.COMMENT, commenter: e.COMMENTER, owner: e.OWNER }));
}
