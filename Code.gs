/**
 * Burlingo weekly leaderboard: Google Apps Script Web App
 *
 * SETUP (on a phone, turn on "Desktop site" in Chrome)
 * 1. script.google.com > New project. Replace all the code with this file and Save.
 * 2. Choose the function "setup", press Run and allow access.
 *    The log shows your new Sheet's link and your ADMIN KEY. Keep the key private.
 * 3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 * 4. Copy the URL ending in /exec. It goes in admin.html > Leaderboard settings.
 * After changing this code: Deploy > Manage deployments > Edit > New version
 * (that keeps the same URL).
 *
 * SHEET "Scores": week | username | xp | uid | updated
 *
 * API
 * GET  ?action=ping
 * GET  ?week=2026-W52                  -> {ok, week, scores:[{username, xp}]}
 * POST {username, week, xp, uid}       -> {ok, xp}   uid = random id kept on the phone
 * POST {action, key, week, username}   admin: "list" | "reset" | "hide" | "unhide"
 *                                      ("reset" with week "all" clears every week)
 * Send POST bodies with no Content-Type header (Apps Script can't answer a preflight).
 */
const TOP = 50;          // most rows returned
const MAX_XP = 5000;     // highest believable XP in one week
const GAP_SECONDS = 10;  // minimum time between posts from one phone
const PER_MINUTE = 60;   // posts per minute from everyone together
const MAX_ROWS = 5000;   // safety cap for the sheet

function setup() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  const ss = id ? SpreadsheetApp.openById(id)
    : SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create('Burlingo Leaderboard');
  props.setProperty('SHEET_ID', ss.getId());
  const sheet = ss.getSheetByName('Scores') || ss.insertSheet('Scores');
  sheet.getRange('A:B').setNumberFormat('@');
  sheet.getRange('D:D').setNumberFormat('@');
  if (!sheet.getLastRow()) sheet.appendRow(['week', 'username', 'xp', 'uid', 'updated']);
  if (!props.getProperty('ADMIN_KEY')) props.setProperty('ADMIN_KEY', Utilities.getUuid());
  Logger.log('Sheet: ' + ss.getUrl());
  Logger.log('ADMIN KEY: ' + props.getProperty('ADMIN_KEY'));
}

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    const week = p.week || isoWeek_(Date.now());
    if (p.action === 'ping') {
      sheet_();
      return json_({ ok: true, app: 'burlingo', week });
    }
    return json_({ ok: true, week, scores: top_(week) });
  } catch (err) {
    return json_(fail_(err.message));
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const data = JSON.parse(e.postData.contents);
    lock.waitLock(5000);
    return json_(data.action ? admin_(data) : submit_(data));
  } catch (err) {
    return json_(fail_(err.message));
  } finally {
    lock.releaseLock();
  }
}

function submit_(d) {
  const name = String(d.username || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const week = String(d.week || '');
  const uid = String(d.uid || '');
  const xp = d.xp;
  // Leading = + - @ is refused so a nickname can never run as a sheet formula
  if (name.length < 2 || name.length > 24 || /^[=+\-@']|[<>\u0000-\u001f]|https?:|www\./i.test(name))
    return fail_('Use a nickname of 2 to 24 characters, with no links');
  if (!/^[a-z0-9-]{6,40}$/i.test(uid)) return fail_('Missing device id');
  if (![-1, 0, 1].some(n => isoWeek_(Date.now() + n * 864e5) === week)) return fail_('That week is closed');
  if (!Number.isInteger(xp) || xp < 0 || xp > MAX_XP) return fail_('XP is out of range');
  const key = name.toLowerCase();
  if (hidden_().includes(key)) return fail_('This nickname is not allowed');

  const cache = CacheService.getScriptCache();
  const minute = 'min' + Math.floor(Date.now() / 60000);
  const count = Number(cache.get(minute)) || 0;
  if (cache.get(uid) || count >= PER_MINUTE) return fail_('Too many updates, try again shortly');
  cache.put(uid, '1', GAP_SECONDS);
  cache.put(minute, String(count + 1), 120);

  const sheet = sheet_();
  const rows = sheet.getDataRange().getValues();
  let mine = 0; // one row per phone per week
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) !== week) continue;
    if (String(rows[i][3]) === uid) mine = i;
    else if (String(rows[i][1]).toLowerCase() === key) return fail_('That nickname is taken this week');
  }
  if (!mine && rows.length > MAX_ROWS) return fail_('The board is full');
  const best = Math.max(xp, mine ? Number(rows[mine][2]) || 0 : 0);
  const row = [week, name, best, uid, new Date()];
  if (mine) sheet.getRange(mine + 1, 1, 1, 5).setValues([row]);
  else sheet.appendRow(row);
  return { ok: true, xp: best };
}

function admin_(d) {
  const props = PropertiesService.getScriptProperties();
  if (!d.key || d.key !== props.getProperty('ADMIN_KEY')) return fail_('Wrong admin key');
  const week = String(d.week || isoWeek_(Date.now()));
  const name = String(d.username || '').trim().toLowerCase();
  let hidden = hidden_();
  if (d.action === 'hide' && name && !hidden.includes(name)) hidden.push(name);
  if (d.action === 'unhide') hidden = hidden.filter(n => n !== name);
  props.setProperty('HIDDEN', JSON.stringify(hidden));
  if (d.action === 'reset') {
    const sheet = sheet_();
    const rows = sheet.getDataRange().getValues();
    for (let i = rows.length - 1; i > 0; i--)
      if (week === 'all' || String(rows[i][0]) === week) sheet.deleteRow(i + 1);
  }
  return { ok: true, week, hidden, scores: top_(week) };
}

// uid is never sent back, so nobody can post as another player
function top_(week) {
  const hidden = hidden_();
  return sheet_().getDataRange().getValues().slice(1)
    .filter(r => String(r[0]) === week && !hidden.includes(String(r[1]).toLowerCase()))
    .map(r => ({ username: String(r[1]), xp: Number(r[2]) || 0 }))
    .sort((a, b) => b.xp - a.xp)
    .slice(0, TOP);
}

function hidden_() {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('HIDDEN') || '[]');
}
function sheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('Run setup() first');
  return SpreadsheetApp.openById(id).getSheetByName('Scores');
}
function isoWeek_(ms) {
  const d = new Date(ms);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t - Date.UTC(year, 0, 1)) / 864e5 + 1) / 7);
  return year + '-W' + String(week).padStart(2, '0');
}
function fail_(error) {
  return { ok: false, error };
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
