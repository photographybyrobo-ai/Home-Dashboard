/**
 * Pantry sync — Google Apps Script bound to the "Pantry - Household Hub" sheet.
 * Deterministic, no AI, no Muse, no email. Reads columns A:C
 * (Item | Quantity | Alert At), takes the FIRST number in Quantity,
 * keeps rows where that count is at or below Alert At (0 = OUT),
 * skips rows with a blank/non-numeric Quantity as unknown, and writes
 * the low/out list only — never the full pantry — to pantry.json in
 * the Home-Dashboard GitHub repo. The dashboard reads that file.
 *
 * ONE-TIME SETUP (do it once, slowly, in this order):
 * 1. In the Pantry sheet: Extensions > Apps Script. Delete the default
 *    myFunction code and paste this whole file in. Save.
 * 2. GitHub token: on github.com, Settings > Developer settings >
 *    Personal access tokens > Fine-grained tokens > Generate new token.
 *    Give it contents read+write on ONLY the Home-Dashboard repo
 *    (photographybyrobo-ai/Home-Dashboard). Copy the token once.
 * 3. Back in Apps Script: Project Settings (gear) > Script Properties >
 *    Add property: name GITHUB_TOKEN, value the token from step 2.
 *    The token lives here only — never paste it into this code.
 * 4. In Apps Script, run syncPantryToGitHub once from the Run menu and
 *    approve the Google authorization prompts. Check the Execution log:
 *    it should say how many low items it wrote.
 * 5. Triggers (clock icon, left sidebar) > Add Trigger, twice:
 *      a. syncPantryToGitHub, event source "From spreadsheet", event
 *         type "On edit" — updates pantry.json whenever the sheet changes.
 *      b. syncPantryToGitHub, event source "Time-driven", "Hourly timer"
 *         — catches anything the edit trigger missed.
 * 6. Confirm on the dashboard: the Pantry Alerts panel should list the
 *    same low items as the sheet, and baked beans should show as low
 *    (2 cans, alert at 2).
 *
 * If the token ever leaks or stops working, revoke it on GitHub and repeat
 * steps 2–3 with a fresh one. Nothing else in this script changes.
 */

const OWNER = 'photographybyrobo-ai';
const REPO = 'Home-Dashboard';
const PATH = 'pantry.json';

function firstNumber(text) {
  const m = String(text || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
}

function buildPantryJson() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sheet1');
  const rows = sheet.getRange(1, 1, sheet.getLastRow(), 3).getValues().slice(1);
  const items = [];
  const unknown = [];
  let total = 0;
  for (const row of rows) {
    const name = String(row[0] || '').trim();
    if (!name) continue;
    total++;
    const count = firstNumber(row[1]);
    const alertAt = firstNumber(row[2]);
    if (count === null || alertAt === null) {
      unknown.push(name);
      continue;
    }
    if (count <= alertAt) {
      items.push({
        name: name,
        quantity: String(row[1]).trim(),
        count: count,
        alertAt: alertAt,
        status: count === 0 ? 'OUT' : 'LOW',
      });
    }
  }
  return {
    items: items,
    totalItems: total,
    lowCount: items.length,
    outCount: items.filter(function (i) { return i.status === 'OUT'; }).length,
    unknownQuantity: unknown,
    updatedAt: new Date().toISOString(),
    source: 'Pantry - Household Hub sheet: low = first number in Quantity at or below Alert At; blank Quantity skipped as unknown; low/out items only, never the full list; no AI',
  };
}

function syncPantryToGitHub() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('GITHUB_TOKEN is not set in Script Properties (see setup step 3).');
  const data = buildPantryJson();
  const content = Utilities.base64Encode(JSON.stringify(data, null, 2));
  const api = 'https://api.github.com/repos/' + OWNER + '/' + REPO + '/contents/' + PATH;
  const headers = {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'household-hub-pantry-sync',
  };
  let sha;
  const cur = UrlFetchApp.fetch(api, {method: 'get', headers: headers, muteHttpExceptions: true});
  if (cur.getResponseCode() === 200) sha = JSON.parse(cur.getContentText()).sha;
  const payload = {message: 'Sync pantry low items (' + data.lowCount + ' low)', content: content};
  if (sha) payload.sha = sha;
  const put = UrlFetchApp.fetch(api, {
    method: 'put',
    headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  if (put.getResponseCode() < 200 || put.getResponseCode() >= 300) {
    throw new Error('GitHub update failed: ' + put.getResponseCode() + ' ' + put.getContentText());
  }
  Logger.log('Pantry synced: ' + data.lowCount + ' low of ' + data.totalItems + ' items.');
}
