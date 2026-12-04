/**
 * HOME DASHBOARD — Google Apps Script back end
 * ---------------------------------------------------------------------------
 * A tiny private JSON API that runs inside YOUR Google account and gives the
 * iPad dashboard:
 *   • events merged from all your Google Calendars
 *   • your Google Tasks (tap to complete)
 *   • a grocery list — stored as a Google Tasks list called "Groceries", so it
 *     also shows up in the Google Tasks app on your phone at the store
 *   • the weekly school-lunch list
 *
 * Setup steps are in README.md ("Step 1"). In short:
 *   1. Paste this file into a new Apps Script project.
 *   2. Services (+) → add "Google Calendar API" and "Google Tasks API".
 *   3. Run setup() once → copy the dashboard key from the log.
 *   4. Deploy → New deployment → Web app → Execute as: Me, Access: Anyone.
 */

const CONFIG = {
  // Which calendars appear is easiest to choose on the dashboard itself:
  // Settings → Calendars (checkboxes). Until you pick there, the dashboard
  // shows every calendar ticked in Google Calendar's left sidebar — or, if you
  // list calendar IDs here, only those (Google Calendar → Settings → the
  // calendar → "Integrate calendar" → Calendar ID).
  CALENDAR_IDS: [],

  // Calendars that should never appear (not even as a checkbox), by name or ID,
  // e.g. ['Birthdays', 'Holidays in Canada'].
  EXCLUDE_CALENDARS: [],

  // Rename calendars on the dashboard, by name or ID → new name.
  // e.g. { 'you@gmail.com': 'Me', 'Family calendar 2019': 'Family' }
  RENAME_CALENDARS: {},

  // Google Tasks lists shown in the Tasks card until you tick lists in the
  // dashboard's Settings → Tasks. If none of these exist, every list is shown.
  DEFAULT_TASK_LISTS: ['Family'],

  // The grocery list, unless you pick a different Google Tasks list in the
  // dashboard's Settings → Groceries. Created automatically if missing.
  GROCERY_LIST_NAME: 'Groceries',

  // The family message board, unless you pick a different Google Tasks list in
  // the dashboard's Settings → Messages. Created automatically if missing.
  MESSAGE_LIST_NAME: 'Messages',

  // Google Tasks lists that should never appear on the dashboard (not even as a choice).
  HIDE_TASK_LISTS: [],

  // Lunch entries older than this many days are deleted.
  LUNCH_HISTORY_DAYS: 120,

  // Gemini model for the dashboard's "Ask Gemini" pop-up. "gemini-flash-lite-latest" always points at
  // Google's current fast model (quick answers suit voice). If it's busy or retired, the script tries
  // GEMINI_BACKUP_MODELS in turn.
  // The API key is NOT kept here: add it as the script property GEMINI_API_KEY (see README).
  GEMINI_MODEL: 'gemini-flash-lite-latest',
  GEMINI_BACKUP_MODELS: ['gemini-3.5-flash-lite', 'gemini-flash-latest'],
};

/* ───────────────────────── one-time setup ───────────────────────── */

/** Run this once from the editor. It asks for permissions and prints your key. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('DASHBOARD_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '').slice(0, 24);
    props.setProperty('DASHBOARD_KEY', key);
  }
  const cals = listCalendars_();
  const groceryId = groceryListId_();   // creates "Groceries" if it doesn't exist yet
  const messageId = messageListId_();   // creates "Messages" if it doesn't exist yet
  const lists = taskLists_();
  const titleOf = function (id) { return (lists.filter(function (l) { return l.id === id; })[0] || {}).title; };
  console.log('Calendars on the dashboard: ' + cals.map(function (c) { return c.name; }).join(', '));
  console.log('Task lists: ' + lists.map(function (l) { return l.title; }).join(', '));
  console.log('Tasks card shows (until you pick in Settings): ' + getTasks_().lists.join(', '));
  console.log('Grocery list: "' + titleOf(groceryId) + '" · Message board: "' + titleOf(messageId) + '" (both in Google Tasks)');
  console.log('YOUR DASHBOARD KEY →  ' + key);
}

/**
 * Run this after saving your Gemini API key as the script property GEMINI_API_KEY.
 * It approves the new "connect to an external service" permission and checks the key works.
 */
function testGemini() {
  console.log('Gemini says: ' + askGemini_([{ role: 'user', text: 'Say hello to the family in one short sentence.' }], ''));
}

/** Run this if your key ever leaks. Then paste the new key into the dashboard. */
function resetKey() {
  PropertiesService.getScriptProperties().deleteProperty('DASHBOARD_KEY');
  setup();
}

/* ───────────────────────── web app entry points ───────────────────────── */

function doGet(e) {
  return respond_((e && e.parameter) || {});
}

function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    body = {};
  }
  return respond_(Object.assign({}, (e && e.parameter) || {}, body));
}

function respond_(p) {
  let out;
  try {
    checkKey_(p.key);
    out = Object.assign({ ok: true }, route_(p.action || 'all', p));
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  out.serverTime = new Date().toISOString();
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

function checkKey_(key) {
  const expected = PropertiesService.getScriptProperties().getProperty('DASHBOARD_KEY');
  if (!expected) throw new Error('Run setup() in the Apps Script editor first.');
  if (String(key || '') !== expected) throw new Error('Wrong dashboard key.');
}

function route_(action, p) {
  switch (action) {
    case 'ping':
      return { message: 'Connected' };

    case 'all':
      return loadAll_(p);

    case 'events':
      // Just the calendar, for the dashboard's month view (up to 62 days at a time).
      return { calendar: getEvents_(p.from, p.to, p.calendars) };

    case 'lists':
      // Everything the dashboard's Settings can choose from: calendars, task lists, grocery list.
      return {
        calendars: pickableCalendars_(),
        taskLists: pickableTaskLists_(),
        groceryListId: groceryListId_(),
        messageListId: messageListId_(),
      };

    case 'calendars':
      // Kept for dashboards from before the 'lists' action.
      return { calendars: pickableCalendars_() };

    case 'addTask':
      addTask_(p);
      return { tasks: getTasks_(p.taskLists, p.groceryList, p.messageList) };

    case 'completeTask':
      if (!p.listId || !p.taskId) throw new Error('Missing listId/taskId');
      Tasks.Tasks.patch({ status: 'completed' }, p.listId, p.taskId);
      return { tasks: getTasks_(p.taskLists, p.groceryList, p.messageList) };

    case 'addGrocery':
      // Accepts { items: ['Milk','Eggs'] } from the dashboard, or
      // { text: 'milk, eggs and bread' } from a Siri Shortcut.
      addGroceries_(p.items || p.item || p.text, p.groceryList);
      return { groceries: getGroceries_(p.groceryList) };

    case 'checkGrocery':
      if (!p.id) throw new Error('Missing id');
      Tasks.Tasks.patch({ status: 'completed' }, groceryListId_(p.groceryList), p.id);
      return { groceries: getGroceries_(p.groceryList) };

    case 'addMessage': {
      const text = String(p.text || '').trim().slice(0, 500);
      if (!text) throw new Error('Nothing to add');
      Tasks.Tasks.insert({ title: text }, messageListId_(p.messageList)); // new messages go on top
      return { messages: getMessages_(p.messageList) };
    }

    case 'doneMessage':
      if (!p.id) throw new Error('Missing id');
      Tasks.Tasks.patch({ status: 'completed' }, messageListId_(p.messageList), p.id);
      return { messages: getMessages_(p.messageList) };

    case 'askGemini':
      // The dashboard's voice assistant: { messages: [{ role: 'user'|'model', text }], context, audio? }
      // With audio (a spoken question recorded on the iPad), the reply also says what Gemini heard.
      return p.audio ? askGeminiAudio_(p.messages, p.context, p.audio) : { answer: askGemini_(p.messages, p.context) };

    case 'transcribe':
      // Voice typing for the grocery, task and message boxes: { audio, lang } → { text }
      return { text: transcribe_(p.audio, p.lang) };

    case 'setLunches':
      setLunches_(p.lunches || {});
      return { lunches: getLunches_() };

    default:
      throw new Error('Unknown action "' + action + '"');
  }
}

/** Everything the dashboard needs in one call. One failing section won't break the others. */
function loadAll_(p) {
  const out = { errors: {} };
  const part = function (name, fn) {
    try { out[name] = fn(); } catch (err) { out.errors[name] = String((err && err.message) || err); }
  };
  part('calendar', function () { return getEvents_(p.from, p.to, p.calendars); });
  part('tasks', function () { return getTasks_(p.taskLists, p.groceryList, p.messageList); });
  part('groceries', function () { return getGroceries_(p.groceryList); });
  part('messages', function () { return getMessages_(p.messageList); });
  part('lunches', getLunches_);
  return out;
}

/* ───────────────────────── calendars ───────────────────────── */

let CALS_CACHE_ = null; // per-execution cache

function allCalendars_() {
  if (CALS_CACHE_) return CALS_CACHE_;
  const all = [];
  let pageToken;
  do {
    const res = Calendar.CalendarList.list({ maxResults: 250, pageToken: pageToken });
    (res.items || []).forEach(function (c) { all.push(c); });
    pageToken = res.nextPageToken;
  } while (pageToken);
  CALS_CACHE_ = all;
  return all;
}

function lower_(s) { return String(s || '').trim().toLowerCase(); }

function isExcluded_(c) {
  const exclude = CONFIG.EXCLUDE_CALENDARS.map(lower_);
  return exclude.indexOf(lower_(c.id)) !== -1 || exclude.indexOf(lower_(c.summaryOverride || c.summary)) !== -1;
}

function displayCalendar_(c) {
  const rename = {};
  Object.keys(CONFIG.RENAME_CALENDARS).forEach(function (k) { rename[lower_(k)] = CONFIG.RENAME_CALENDARS[k]; });
  let name = c.summaryOverride || c.summary || c.id;
  if (rename[lower_(c.id)]) name = rename[lower_(c.id)];
  else if (rename[lower_(name)]) name = rename[lower_(name)];
  else if (c.primary && name.indexOf('@') !== -1) name = 'Me';
  return { id: c.id, name: name, color: c.backgroundColor || '#4285f4' };
}

/**
 * The calendars to show. `ids` comes from the checkboxes in the dashboard's
 * Settings; when it's missing, fall back to CONFIG.CALENDAR_IDS, then to the
 * calendars ticked in Google Calendar.
 */
function listCalendars_(ids) {
  const all = allCalendars_();
  if (typeof ids === 'string') ids = ids.split(',').map(function (s) { return s.trim(); }).filter(Boolean);

  let chosen;
  if (Array.isArray(ids)) {
    chosen = all.filter(function (c) { return ids.indexOf(c.id) !== -1; });
  } else if (CONFIG.CALENDAR_IDS.length) {
    chosen = CONFIG.CALENDAR_IDS.map(function (id) {
      return all.filter(function (c) { return c.id === id; })[0] || { id: id, summary: id };
    });
  } else {
    chosen = all.filter(function (c) { return c.selected && !c.hidden; });
  }
  return chosen.filter(function (c) { return !isExcluded_(c); }).map(displayCalendar_);
}

/** Every calendar the dashboard could show; `shownByDefault` marks the ones it uses before you pick. */
function pickableCalendars_() {
  const defaults = {};
  listCalendars_().forEach(function (c) { defaults[c.id] = true; });
  return allCalendars_()
    .filter(function (c) { return !c.hidden && !isExcluded_(c); })
    .map(function (c) {
      return Object.assign(displayCalendar_(c), { shownByDefault: !!defaults[c.id], primary: !!c.primary });
    })
    .sort(function (a, b) {
      return (b.primary - a.primary) || a.name.localeCompare(b.name);
    });
}

/** Event notes can be HTML (links, bold, lists): turn them into plain text of at most max characters. */
function plainText_(html, max) {
  let s = String(html || '');
  if (!s) return '';
  s = s.replace(/\r/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|ul|ol|h[1-6])>|<(ul|ol)\b[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, function (m, href, text) {
      const t = text.replace(/<[^>]+>/g, '').trim();
      return t && t !== href ? t + ' (' + href + ')' : href;
    })
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return s.length > max ? s.slice(0, max - 1).trim() + '…' : s;
}

function getEvents_(from, to, calendarIds) {
  const start = from ? new Date(from) : startOfToday_();
  const end = to ? new Date(to) : new Date(start.getTime() + 7 * 864e5);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) throw new Error('Bad date range');
  if (end - start > 62 * 864e5) throw new Error('Date range too long (max 62 days)');

  const cals = listCalendars_(calendarIds);
  const events = [];
  const byKey = {};
  const errors = [];

  cals.forEach(function (cal) {
    try {
      let pageToken;
      do {
        const res = Calendar.Events.list(cal.id, {
          timeMin: start.toISOString(),
          timeMax: end.toISOString(),
          singleEvents: true,
          orderBy: 'startTime',
          maxResults: 250,
          pageToken: pageToken,
          fields: 'nextPageToken,items(id,iCalUID,status,summary,location,description,htmlLink,start,end,attendees(self,responseStatus))',
        });
        (res.items || []).forEach(function (ev) {
          if (ev.status === 'cancelled' || !ev.start) return;
          const me = (ev.attendees || []).filter(function (a) { return a.self; })[0];
          if (me && me.responseStatus === 'declined') return;

          const startStr = ev.start.dateTime || ev.start.date;
          const endStr = (ev.end && (ev.end.dateTime || ev.end.date)) || startStr;

          // The same invite on two family calendars → show it once, list both calendars.
          const key = (ev.iCalUID || ev.id) + '|' + startStr;
          if (byKey[key]) {
            if (byKey[key].calendar.indexOf(cal.name) === -1) byKey[key].calendar += ', ' + cal.name;
            return;
          }
          const item = {
            id: ev.id,
            title: ev.summary || '(No title)',
            start: startStr,
            end: endStr,
            allDay: !ev.start.dateTime,
            location: ev.location || '',
            description: plainText_(ev.description, 2000), // shown when an event is tapped
            htmlLink: ev.htmlLink || '',
            calendar: cal.name,
            color: cal.color,
          };
          byKey[key] = item;
          events.push(item);
        });
        pageToken = res.nextPageToken;
      } while (pageToken);
    } catch (err) {
      errors.push(cal.name + ': ' + ((err && err.message) || err));
    }
  });

  events.sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
  return {
    calendars: cals.map(function (c) { return { name: c.name, color: c.color }; }),
    events: events,
    errors: errors,
  };
}

function startOfToday_() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/* ───────────────────────── tasks ───────────────────────── */

let LISTS_CACHE_ = null; // per-execution cache

function taskLists_() {
  if (LISTS_CACHE_) return LISTS_CACHE_;
  LISTS_CACHE_ = [];
  let pageToken;
  do {
    const res = Tasks.Tasklists.list({ maxResults: 100, pageToken: pageToken });
    (res.items || []).forEach(function (l) { LISTS_CACHE_.push(l); });
    pageToken = res.nextPageToken;
  } while (pageToken);
  return LISTS_CACHE_;
}

function listTasks_(listId) {
  const out = [];
  let pageToken;
  do {
    const res = Tasks.Tasks.list(listId, {
      showCompleted: false,
      showHidden: false,
      maxResults: 100,
      pageToken: pageToken,
    });
    (res.items || []).forEach(function (t) { out.push(t); });
    pageToken = res.nextPageToken;
  } while (pageToken);
  return out
    .filter(function (t) { return t.title && String(t.title).trim(); })
    .sort(function (a, b) {
      const pa = a.position || '', pb = b.position || '';
      return pa < pb ? -1 : pa > pb ? 1 : 0;
    });
}

/** Task lists that may appear on the dashboard at all (HIDE_TASK_LISTS removed). */
function visibleTaskLists_() {
  const hide = CONFIG.HIDE_TASK_LISTS.map(lower_);
  return taskLists_().filter(function (l) { return hide.indexOf(lower_(l.title)) === -1; });
}

/** The lists shown before anything is picked: DEFAULT_TASK_LISTS, or every list if none of those exist. */
function defaultTaskLists_(lists) {
  const want = CONFIG.DEFAULT_TASK_LISTS.map(lower_);
  const hits = lists.filter(function (l) { return want.indexOf(lower_(l.title)) !== -1; });
  return hits.length ? hits : lists;
}

/**
 * Open tasks for the Tasks card. `ids` comes from the checkboxes in the
 * dashboard's Settings → Tasks; without it, DEFAULT_TASK_LISTS is used.
 * The grocery and message lists are never shown here — they have their own cards.
 */
function getTasks_(ids, groceryPref, messagePref) {
  const lists = shownTaskLists_(ids, groceryPref, messagePref).shown;
  const items = [];
  lists.forEach(function (l) {
    listTasks_(l.id).forEach(function (t) {
      items.push({
        id: t.id,
        listId: l.id,
        list: l.title,
        title: String(t.title).trim(),
        notes: t.notes || '',
        due: t.due ? String(t.due).slice(0, 10) : null, // Google Tasks due dates have no time
        parent: t.parent || null,
      });
    });
  });
  return {
    lists: lists.map(function (l) { return l.title; }),
    // for "add task" on the dashboard; isDefault marks DEFAULT_TASK_LISTS so new tasks start there
    listInfo: lists.map(function (l) {
      return { id: l.id, name: l.title, isDefault: CONFIG.DEFAULT_TASK_LISTS.map(lower_).indexOf(lower_(l.title)) !== -1 };
    }),
    items: items,
  };
}

/** { shown: lists in the Tasks card, candidates: every list a task could go in (not groceries/messages) } */
function shownTaskLists_(ids, groceryPref, messagePref) {
  const own = [groceryListId_(groceryPref), messageListId_(messagePref)];
  if (typeof ids === 'string') ids = ids.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  const candidates = visibleTaskLists_().filter(function (l) { return own.indexOf(l.id) === -1; });
  const shown = Array.isArray(ids)
    ? candidates.filter(function (l) { return ids.indexOf(l.id) !== -1; })
    : defaultTaskLists_(candidates);
  return { shown: shown, candidates: candidates };
}

/** Add a task from the dashboard. Goes into `listId` if that's a normal task list, else the first list shown in the card. */
function addTask_(p) {
  const title = String(p.title || p.text || '').trim().slice(0, 500);
  if (!title) throw new Error('Nothing to add');
  const lists = shownTaskLists_(p.taskLists, p.groceryList, p.messageList);
  const target = lists.candidates.filter(function (l) { return l.id === p.listId; })[0] || lists.shown[0] || lists.candidates[0];
  if (!target) throw new Error('No task list to add to. Create one in Google Tasks first.');
  const task = { title: title };
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(p.due || ''))) task.due = p.due + 'T00:00:00.000Z'; // Google Tasks keeps only the date
  Tasks.Tasks.insert(task, target.id);
}

/* ───────────────────────── groceries (a Google Tasks list) ───────────────────────── */

/** Every task list, for the Tasks checkboxes and Groceries menu in the dashboard's Settings. */
function pickableTaskLists_() {
  const own = [groceryListId_(), messageListId_()];
  const lists = visibleTaskLists_();
  const defaults = {};
  defaultTaskLists_(lists.filter(function (l) { return own.indexOf(l.id) === -1; }))
    .forEach(function (l) { defaults[l.id] = true; });
  return lists.map(function (l) {
    return { id: l.id, name: l.title, shownByDefault: !!defaults[l.id] };
  });
}

/**
 * The Google Tasks list used for groceries: the one picked in the dashboard's
 * Settings (`preferred` list ID) if it still exists, otherwise the list named
 * GROCERY_LIST_NAME — created if it doesn't exist yet.
 */
function groceryListId_(preferred) {
  return namedListId_(preferred, CONFIG.GROCERY_LIST_NAME);
}

/** The message-board list: picked in Settings, else the list named MESSAGE_LIST_NAME (created if missing). */
function messageListId_(preferred) {
  return namedListId_(preferred, CONFIG.MESSAGE_LIST_NAME);
}

function namedListId_(preferred, name) {
  const lists = taskLists_();
  if (preferred) {
    const picked = lists.filter(function (l) { return l.id === preferred; })[0];
    if (picked) return picked.id;
  }
  const found = lists.filter(function (l) { return lower_(l.title) === lower_(name); })[0];
  if (found) return found.id;
  const created = Tasks.Tasklists.insert({ title: name });
  LISTS_CACHE_.push(created);
  return created.id;
}

/* ───────────────────────── messages (a Google Tasks list) ───────────────────────── */

/** Open messages, top of the list first. A message's details and date come from the task's notes and due date. */
function getMessages_(preferred) {
  return listTasks_(messageListId_(preferred)).map(function (t) {
    return {
      id: t.id,
      text: String(t.title).trim(),
      notes: t.notes || '',
      due: t.due ? String(t.due).slice(0, 10) : null,
      updated: t.updated || null,
    };
  });
}

function getGroceries_(preferred) {
  return listTasks_(groceryListId_(preferred)).map(function (t) {
    return { id: t.id, title: String(t.title).trim() };
  });
}

function addGroceries_(input, preferred) {
  let items = Array.isArray(input) ? input : splitItems_(String(input || ''));
  items = items
    .map(function (s) { return String(s).trim().slice(0, 200); })
    .filter(Boolean)
    .slice(0, 30);
  if (!items.length) throw new Error('Nothing to add');

  const listId = groceryListId_(preferred);
  const have = {};
  listTasks_(listId).forEach(function (t) { have[String(t.title).trim().toLowerCase()] = true; });

  const fresh = items.filter(function (title) {
    const k = title.toLowerCase();
    if (have[k]) return false;
    have[k] = true;
    return true;
  });
  // New tasks go to the top of the list, so insert in reverse to keep the spoken order.
  fresh.slice().reverse().forEach(function (title) {
    Tasks.Tasks.insert({ title: title }, listId);
  });
}

/** "add milk, eggs and mac and cheese to the grocery list" → ["Milk", "Eggs", "Mac and cheese"] */
function splitItems_(text) {
  const KEEP = /\b(mac(?:aroni)? and cheese|half and half|salt and pepper|sour cream and onion|pork and beans|fish and chips|peanut butter and jelly|chips and salsa)\b/gi;
  let t = String(text || '').trim()
    .replace(/^(?:please\s+)?(?:add|put|get)\s+/i, '')
    .replace(/\s+(?:to|on)\s+(?:the\s+|my\s+|our\s+)?(?:grocery|groceries|shopping)(?:\s+list)?[\s.!]*$/i, '');
  t = t.replace(KEEP, function (m) { return m.replace(/ and /gi, ' \u0001 '); });
  return t.split(/\s*(?:,|;|\n|\band\b|&|\bplus\b)\s*/i)
    .map(function (s) { return s.replace(/\u0001/g, 'and').replace(/[.!?]+$/, '').trim(); })
    .filter(Boolean)
    .map(function (s) { return s.charAt(0).toUpperCase() + s.slice(1); });
}

/* ───────────────────────── school lunches ───────────────────────── */

function getLunches_() {
  try {
    return JSON.parse(PropertiesService.getScriptProperties().getProperty('LUNCHES') || '{}');
  } catch (err) {
    return {};
  }
}

/** changes = { "2026-11-23": "Pizza", "2026-11-24": "" (empty deletes) } */
function setLunches_(changes) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const all = getLunches_();
    Object.keys(changes || {}).forEach(function (date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const v = String(changes[date] == null ? '' : changes[date]).trim().slice(0, 120);
      if (v) all[date] = v;
      else delete all[date];
    });
    const cutoff = Utilities.formatDate(new Date(Date.now() - CONFIG.LUNCH_HISTORY_DAYS * 864e5), 'UTC', 'yyyy-MM-dd');
    Object.keys(all).forEach(function (d) { if (d < cutoff) delete all[d]; });
    PropertiesService.getScriptProperties().setProperty('LUNCHES', JSON.stringify(all));
  } finally {
    lock.releaseLock();
  }
}

/* ───────────────────────── Ask Gemini (voice assistant) ───────────────────────── */

const GEMINI_STYLE_ =
  'You are the voice assistant on a family\'s kitchen dashboard. Your answers are read aloud, so be warm and brief: ' +
  'two to four short sentences unless asked for more, plain everyday words, no tables, and simple lists only when they really help.';

/**
 * Sends the conversation to Gemini and returns its answer as text.
 * The API key lives in the script property GEMINI_API_KEY, so it never reaches the iPad or GitHub.
 */
function askGemini_(messages, context) {
  const contents = geminiHistory_(messages);
  if (!contents.length || contents[contents.length - 1].role !== 'user') throw new Error('Nothing to ask');
  const out = geminiGenerate_({ systemInstruction: geminiSystem_(context), contents: contents });
  if (out.text) return out.text;
  if (out.blocked) return 'Sorry, I can\'t help with that one.';
  throw new Error('Gemini sent back an empty answer. Try asking again.');
}

/**
 * A spoken question. iPads can't use Safari's speech recognition in a Home Screen web app, so the dashboard
 * records the question and Gemini listens to it: it returns what it heard (shown in the chat) and its answer.
 */
function askGeminiAudio_(messages, context, audio) {
  const contents = geminiHistory_(messages); // the conversation before this question
  contents.push({ role: 'user', parts: [
    { text: 'My question is in this recording. Reply in JSON: "heard" is exactly what I said, word for word ' +
      '(empty if there are no clear words), and "answer" is your reply to it, following all your usual instructions.' },
    audioPart_(audio),
  ] });
  const out = geminiGenerate_({
    systemInstruction: geminiSystem_(context),
    contents: contents,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: { heard: { type: 'STRING' }, answer: { type: 'STRING' } },
        required: ['heard', 'answer'],
        propertyOrdering: ['heard', 'answer'],
      },
    },
  });
  if (!out.text) {
    if (out.blocked) return { heard: '', answer: 'Sorry, I can\'t help with that one.' };
    throw new Error('Gemini sent back an empty answer. Try asking again.');
  }
  let j = null;
  try { j = JSON.parse(out.text); } catch (err) { j = null; }
  if (!j || typeof j !== 'object') return { heard: '', answer: out.text }; // not JSON after all: it's all answer
  return { heard: String(j.heard || '').trim(), answer: String(j.answer || '').trim() };
}

/** Voice typing: the words in a short recording, or '' if nothing clear was said. */
function transcribe_(audio, lang) {
  const language = String(lang || '').replace(/[^A-Za-z-]/g, '').slice(0, 12);
  const out = geminiGenerate_({
    contents: [{ role: 'user', parts: [
      { text: 'Write down exactly what is said in this recording' + (language ? ' (probably in ' + language + ')' : '') +
        '. Reply with only those words and normal punctuation: no quotes, labels or notes. ' +
        'If nothing clear is said, reply with just a hyphen.' },
      audioPart_(audio),
    ] }],
    generationConfig: { temperature: 0 },
  });
  const text = out.text.replace(/^["“]+|["”]+$/g, '').trim();
  return /^[-–—.\s]*$/.test(text) ? '' : text;
}

function geminiSystem_(context) {
  // context: today's date, units and (if Settings allows) a summary of the dashboard: events, tasks, groceries…
  return { parts: [{ text: GEMINI_STYLE_ + (context ? ' ' + String(context).slice(0, 9000) : '') }] };
}

/** The chat so far ([{ role, text }], newest last) in Gemini's format. */
function geminiHistory_(messages) {
  return (Array.isArray(messages) ? messages : [])
    .slice(-12)
    .map(function (m) {
      return { role: m && m.role === 'model' ? 'model' : 'user', parts: [{ text: String((m && m.text) || '').slice(0, 4000) }] };
    })
    .filter(function (c) { return c.parts[0].text.trim(); });
}

/** A recording from the dashboard ({ mime: 'audio/wav', data: base64 }) as a part of a Gemini message. */
function audioPart_(audio) {
  const data = String((audio && audio.data) || '');
  if (!audio || audio.mime !== 'audio/wav' || !data) throw new Error('No recording arrived. Try again.');
  if (data.length > 4000000) throw new Error('That recording is too long. Try a shorter question.');
  if (!/^[A-Za-z0-9+\/]+=*$/.test(data)) throw new Error('The recording was damaged on the way. Try again.');
  return { inlineData: { mimeType: 'audio/wav', data: data } };
}

/**
 * Calls Gemini with a generateContent request and returns { text, blocked }. If the main model is busy or
 * retired it tries GEMINI_BACKUP_MODELS in turn.
 */
function geminiGenerate_(body) {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) throw new Error('GEMINI_KEY_MISSING'); // the dashboard shows the setup steps

  const payload = JSON.stringify(body);
  const models = [CONFIG.GEMINI_MODEL].concat(CONFIG.GEMINI_BACKUP_MODELS || [])
    .filter(function (m, i, a) { return m && a.indexOf(m) === i; });

  for (let i = 0; i < models.length; i++) {
    const res = UrlFetchApp.fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(models[i]) + ':generateContent', {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-goog-api-key': key },
        payload: payload,
        muteHttpExceptions: true,
      });
    const code = res.getResponseCode();
    // Retired (404), busy (429/503) or failing (500): try the next model. Key problems (400/403) stop here.
    if ((code === 404 || code === 429 || code === 500 || code === 503) && i < models.length - 1) continue;
    let j = {};
    try { j = JSON.parse(res.getContentText()); } catch (err) { j = {}; }
    if (code !== 200) throw new Error('Gemini: ' + ((j.error && j.error.message) || 'HTTP ' + code));

    const cand = (j.candidates || [])[0];
    const text = cand && cand.content && cand.content.parts
      ? cand.content.parts.map(function (pt) { return pt.thought ? '' : pt.text || ''; }).join('').trim()
      : '';
    const blocked = !!((cand && cand.finishReason === 'SAFETY') || (j.promptFeedback && j.promptFeedback.blockReason));
    return { text: text, blocked: blocked };
  }
  throw new Error('No Gemini model is available.');
}
