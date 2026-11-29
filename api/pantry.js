// Pantry alerts for Vercel: deterministic, no AI, no email, no spreadsheet read.
// Serves the low/out list from pantry.json in GitHub — the same pattern as
// api/trash.js GET and the /steps.json and /collection.json fallbacks.
// pantry.json is written by pantry-sync.gs, a small Apps Script bound to the
// Pantry sheet: on edit it takes the first number in Quantity, keeps rows
// where that count is at or below Alert At, and PUTs the result to GitHub.
// No AI in any step, and the dashboard only ever receives low/out items,
// never the full pantry list.
const {send} = require('./_auth');
const OWNER = 'photographybyrobo-ai';
const REPO = 'Home-Dashboard';

module.exports = async function(req, res) {
  if (req.method !== 'GET') return send(res, 405, {error: 'Method not allowed'});
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${OWNER}/${REPO}/main/pantry.json`, {signal: AbortSignal.timeout(8000)});
    if (!r.ok) return send(res, 404, {error: 'No pantry data saved yet'});
    return send(res, 200, await r.json());
  } catch (e) { return send(res, 502, {error: 'Unable to load pantry data'}); }
};
