/* ==========================================================================
   Home Dashboard · app.js
   Plain JavaScript, no build step, written for an iPad on the wall.

   Data sources
     • Weather   → Open-Meteo (free, no key)
     • Calendar, Tasks, Groceries, Lunches → your own Google Apps Script
       web app (see apps-script/Code.gs). Until you connect one in Settings,
       the dashboard runs on demo data (and lists are saved on this device).
   ========================================================================== */
(function () {
  'use strict';

  /* ──────────────────────────── helpers ──────────────────────────── */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const DAY = 864e5;
  const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function parseYmd(s) {
    const p = String(s).slice(0, 10).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  // "2026-11-22T14:00" (no offset) → local time. Older Safari treats these as UTC.
  function parseLocal(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : new Date(s);
  }
  function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

  function load(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode / full */ }
  }

  function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Timed out')), ms);
      promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
    });
  }
  function fetchJSON(url, opts, ms) {
    return withTimeout(fetch(url, opts || undefined), ms || 20000)
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then((txt) => {
        try { return JSON.parse(txt); } catch (e) {
          const err = new Error('Unexpected response'); err.code = 'BADJSON'; throw err;
        }
      });
  }

  // Replace a container's HTML only when it changed, and keep its scroll position. True if it changed.
  function setHTML(el, html) {
    if (!el || el._html === html) return false;
    const top = el.scrollTop;
    el.innerHTML = html;
    el._html = html;
    el.scrollTop = top;
    return true;
  }

  // Put an item back where it was after a save failed (unless a refresh already brought it back).
  function restoreAt(list, item, index) {
    if (list.some((x) => x.id === item.id)) return;
    list.splice(Math.min(Math.max(index, 0), list.length), 0, item);
  }

  const listJoin = (arr) => arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
  const safeColor = (c) => /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#7aa7ff';

  /* ──────────────────────────── icons ──────────────────────────── */

  const SYNC_CLOUD = '<path d="M17.5 19H7a5 5 0 0 1-.9-9.92A6.5 6.5 0 0 1 18.4 9.1 5 5 0 0 1 17.5 19z"/>';
  const ICONS = {
    cloud: SYNC_CLOUD,
    cloudok: SYNC_CLOUD + '<path d="M9.2 14.2l2 2 3.8-4"/>',
    cloudoff: SYNC_CLOUD + '<path d="M3 3l18 18"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
    check: '<path d="M9 11.5l3 3L21 5"/><path d="M20 12.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10"/>',
    cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.2a1.8 1.8 0 0 0 1.8 1.4h8.4a1.8 1.8 0 0 0 1.8-1.4L21.5 7H6"/>',
    video: '<path d="M22 7.5l-6 4.5 6 4.5z"/><rect x="2" y="5" width="14" height="14" rx="2.5"/>',
    utensils: '<path d="M4 2.5V9a2.5 2.5 0 0 0 5 0V2.5M6.5 2.5v19M20 15V2.5A4.5 4.5 0 0 0 15.5 7v6a2 2 0 0 0 2 2H20zm0 0v6.5"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10.5a7 7 0 0 1-14 0M12 17.5V22M8.5 22h7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sparkle: '<path d="M12 3.5l1.8 4.9 4.9 1.8-4.9 1.8L12 16.9l-1.8-4.9-4.9-1.8 4.9-1.8z"/><path d="M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    left: '<path d="M15 18l-6-6 6-6"/>',
    right: '<path d="M9 18l6-6-6-6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    external: '<path d="M18 13.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5.5M15 3h6v6M10 14L21 3"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    close: '<path d="M18 6L6 18M6 6l12 12"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    month: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18M7.5 14h.01M12 14h.01M16.5 14h.01M7.5 17.5h.01M12 17.5h.01M16.5 17.5h.01"/>',
    barcode: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7.5 8v8M11 8v8M14 8v8M17 8v8"/>',
    switchcam: '<path d="M20 7h-3.2l-1.6-2.4a1.4 1.4 0 0 0-1.2-.6h-4a1.4 1.4 0 0 0-1.2.6L7.2 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M9 13.5a3 3 0 0 1 5.2-2M15 12.5a3 3 0 0 1-5.2 2M14.2 9.5v2h-2M9.8 16.5v-2h2"/>',
    volume: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    mute: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>',
    timer: '<path d="M10 2h4M12 14l3-3"/><circle cx="12" cy="14" r="8"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>',
    message: '<path d="M21 14.5a2 2 0 0 1-2 2H8l-4.5 4V5.5a2 2 0 0 1 2-2H19a2 2 0 0 1 2 2z"/>',
    alert: '<circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
  };
  const icon = (name, cls) =>
    '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';

  /* ──────────────────────────── settings ──────────────────────────── */

  // Bump this together with the ?v= numbers in index.html on every release.
  // The dashboard notices a new number on the website and reloads itself.
  const APP_VERSION = '1.12';

  const LANG = navigator.language || 'en-US';
  const LOCALE_12H = /[ap]\.?\s?m\.?/i.test(new Date(2020, 0, 1, 13).toLocaleTimeString(LANG));

  const DEFAULTS = {
    apiUrl: '',
    apiKey: '',
    place: '',
    lat: null,
    lon: null,
    units: LANG === 'en-US' ? 'F' : 'C',
    clock24: !LOCALE_12H,
    theme: 'dark',
    calendarDays: 7,
    calendarIds: null, // null = follow the calendars ticked in Google Calendar; or an array of IDs picked in Settings
    taskListIds: null, // null = the script's default task lists ("Family"); or an array of list IDs picked in Settings
    groceryListId: '', // '' = the Google Tasks list called "Groceries"; or the list ID picked in Settings
    childName: '',
    nightMode: true,
    nightStart: '22:00',
    nightEnd: '06:00',
    msgTitle: 'Messages',
    msgNames: '',      // e.g. "Sam, Alex": the "For" buttons and coloured name tags on messages
    messageListId: '', // '' = the Google Tasks list called "Messages"; or the list ID picked in Settings
    aiSpeak: true, // read Gemini's answers aloud
    aiShare: true, // send Gemini a short summary of the dashboard with each question
  };

  let S = Object.assign({}, DEFAULTS, load('hd.settings', {}));
  const saveSettings = () => save('hd.settings', S);
  const isDemo = () => !S.apiUrl;

  // Setup links: all settings packed into the URL (#setup=…) so you can configure
  // on a computer and move them to the iPad.
  function encodeSetup(obj) { return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))); }
  function decodeSetup(str) { return JSON.parse(decodeURIComponent(escape(atob(str)))); }
  function setupLink(obj) { return location.href.split('#')[0] + '#setup=' + encodeURIComponent(encodeSetup(obj)); }
  function readSetupLink(text) {
    const m = /[#&]setup=([^&\s]+)/.exec(text || '');
    if (!m) throw new Error('That doesn’t look like a setup link');
    const obj = decodeSetup(decodeURIComponent(m[1]));
    const clean = {};
    Object.keys(DEFAULTS).forEach((k) => { if (Object.prototype.hasOwnProperty.call(obj, k)) clean[k] = obj[k]; });
    return { settings: clean, token: m[1] };
  }
  let importedFromHash = false;
  (function importFromHash() {
    if (!/[#&]setup=/.test(location.hash)) return;
    try {
      const r = readSetupLink(location.hash);
      if (load('hd.lastSetup', '') === r.token) return; // already applied in this storage
      Object.assign(S, r.settings);
      saveSettings();
      save('hd.lastSetup', r.token);
      importedFromHash = true;
    } catch (e) { console.warn('Bad setup link', e); }
  })();

  /* ──────────────────────────── state ──────────────────────────── */

  const emptyData = () => ({ events: [], tasks: [], taskLists: [], taskListInfo: [], groceries: [], messages: [], messagesSupported: true, lunches: {}, errors: {}, loaded: false });
  let data = emptyData();
  if (!isDemo()) {
    const cached = load('hd.cache', null);
    if (cached && cached.apiUrl === S.apiUrl && cached.data) data = Object.assign(emptyData(), cached.data, { errors: {} });
  }
  let sync = { state: 'idle', at: null, msg: '' };
  let weather = null;
  let weatherErr = '';
  let modalOpen = false;

  /* ──────────────────────────── API ──────────────────────────── */

  function api(action, payload, cfg, ms) {
    cfg = cfg || S;
    const body = JSON.stringify(Object.assign({ action: action, key: cfg.apiKey }, payload || {}));
    // No custom headers → a "simple" CORS request, which Apps Script accepts without a preflight.
    return fetchJSON(cfg.apiUrl, { method: 'POST', body: body, redirect: 'follow' }, ms || 30000)
      .catch((err) => {
        if (err.code === 'BADJSON') throw new Error('Google sent back a web page instead of data. Check the web app is deployed with access set to “Anyone”.');
        if (err instanceof TypeError) throw new Error('Can’t reach Google. Check the web app URL and the internet connection.');
        throw err;
      })
      .then((res) => {
        if (!res || !res.ok) throw new Error((res && res.error) || 'Request failed');
        return res;
      });
  }

  function calRange() {
    const from = startOfDay(new Date());
    return { from: from.toISOString(), to: addDays(from, S.calendarDays).toISOString() };
  }

  // The calendars / task lists / grocery list chosen in Settings, sent with every request.
  function choiceParams() {
    const p = {};
    if (Array.isArray(S.calendarIds)) p.calendars = S.calendarIds;
    if (Array.isArray(S.taskListIds)) p.taskLists = S.taskListIds;
    if (S.groceryListId) p.groceryList = S.groceryListId;
    if (S.messageListId) p.messageList = S.messageListId;
    return p;
  }

  const Backend = {
    loadAll: () => isDemo() ? Promise.resolve(Demo.loadAll()) : api('all', Object.assign(calRange(), choiceParams())),
    // Everything Settings can choose from: { calendars, taskLists, groceryListId }
    listChoices: (cfg) => (cfg ? !cfg.apiUrl : isDemo())
      ? Promise.resolve(Demo.choices())
      : api('lists', null, cfg).then((r) => ({ calendars: r.calendars || [], taskLists: r.taskLists || [], groceryListId: r.groceryListId || '', messageListId: r.messageListId || '' })),
    addTask: (t) => isDemo() ? Promise.resolve(Demo.addTask(t)) : api('addTask', Object.assign({ title: t.title, listId: t.listId || '', due: t.due || '' }, choiceParams())),
    completeTask: (t) => isDemo() ? Promise.resolve(Demo.completeTask(t)) : api('completeTask', Object.assign({ listId: t.listId, taskId: t.id }, choiceParams())),
    addGroceries: (items) => isDemo() ? Promise.resolve(Demo.addGroceries(items)) : api('addGrocery', Object.assign({ items: items }, choiceParams())),
    checkGrocery: (id) => isDemo() ? Promise.resolve(Demo.checkGrocery(id)) : api('checkGrocery', Object.assign({ id: id }, choiceParams())),
    setLunches: (map) => isDemo() ? Promise.resolve(Demo.setLunches(map)) : api('setLunches', { lunches: map }),
    addMessage: (text) => isDemo() ? Promise.resolve(Demo.addMessage(text)) : api('addMessage', Object.assign({ text: text }, choiceParams())),
    doneMessage: (id) => isDemo() ? Promise.resolve(Demo.doneMessage(id)) : api('doneMessage', Object.assign({ id: id }, choiceParams())),
  };

  /* ──────────────────────────── demo data ──────────────────────────── */

  const Demo = (function () {
    const CALS = {
      family: { name: 'Family', color: '#039be5' },
      work: { name: 'Work', color: '#f4511e' },
      kid: { name: 'Kids', color: '#33b679' },
      school: { name: 'School', color: '#8e24aa' },
      home: { name: 'Home', color: '#e4a700' },
    };
    const today0 = () => startOfDay(new Date());
    function timed(id, day, h, m, mins, title, cal, loc, notes) {
      const s = addDays(today0(), day); s.setHours(h, m, 0, 0);
      const c = cal === 'kid' ? { name: S.childName || 'Kids', color: CALS.kid.color } : CALS[cal];
      return { id: id, calId: cal, title: title, start: s.toISOString(), end: new Date(s.getTime() + mins * 6e4).toISOString(), allDay: false, location: loc || '', description: notes || '', calendar: c.name, color: c.color };
    }
    function allDay(id, day, days, title, cal) {
      const s = addDays(today0(), day);
      return { id: id, calId: cal, title: title, start: ymd(s), end: ymd(addDays(s, days)), allDay: true, location: '', calendar: CALS[cal].name, color: CALS[cal].color };
    }
    const shown = (e) => !Array.isArray(S.calendarIds) || S.calendarIds.indexOf(e.calId) >= 0;
    function events() {
      const kid = S.childName || 'kids';
      return [
        timed('e1', 0, 7, 0, 30, 'Morning run', 'family'),
        timed('e2', 0, 10, 30, 60, 'Brunch with the Parkers', 'family', 'Corner Café'),
        timed('e3', 0, 15, 30, 45, 'Dentist — ' + kid, 'kid', 'Bright Smiles Dental\n214 Main Street, Suite 3', 'Cleaning and check-up. Bring the insurance card.'),
        timed('e4', 0, 18, 0, 90, 'Soccer practice', 'kid', 'Community field', 'Water bottle, shin guards and cleats.\nPick-up at 7:30 by the north gate.'),
        allDay('e5', 1, 1, 'Pizza day', 'school'),
        timed('e6', 1, 9, 0, 60, 'Team planning', 'work'),
        timed('e7', 1, 16, 30, 45, 'Piano lesson', 'kid'),
        allDay('e8', 2, 1, 'Garbage & recycling', 'home'),
        timed('e9', 2, 12, 0, 60, 'Lunch with Sam', 'work'),
        timed('e10', 2, 19, 0, 120, 'Book club', 'family'),
        allDay('e11', 3, 2, 'Grandma visiting', 'family'),
        timed('e12', 3, 11, 45, 15, 'Early dismissal', 'school'),
        timed('e13', 4, 19, 30, 150, 'Date night', 'family'),
        timed('e14', 5, 9, 0, 60, 'Swim lessons', 'kid', 'Aquatic centre'),
        timed('e15', 6, 14, 0, 120, 'Birthday party — Maya', 'kid'),
      ];
    }
    function tasks() {
      const d = (n) => ymd(addDays(today0(), n));
      return [
        { id: 't1', listId: 'l1', list: 'My Tasks', title: 'Renew car registration', due: d(-1) },
        { id: 't2', listId: 'l2', list: 'Family', title: 'Call the plumber about the sink', due: d(0) },
        { id: 't3', listId: 'l2', list: 'Family', title: 'Sign field-trip permission form', due: d(1) },
        { id: 't4', listId: 'l2', list: 'Family', title: 'Return library books', due: d(3) },
        { id: 't5', listId: 'l1', list: 'My Tasks', title: 'Book flights for the holidays', due: null },
        { id: 't6', listId: 'l2', list: 'Family', title: 'Change furnace filter', due: null },
      ];
    }
    const TASK_LISTS = [
      { id: 'l1', name: 'My Tasks', shownByDefault: false },
      { id: 'l2', name: 'Family', shownByDefault: true },
      { id: 'lg', name: 'Groceries', shownByDefault: false },
      { id: 'lm', name: 'Messages', shownByDefault: false },
    ];
    function state() {
      let st = load('hd.demo', null);
      if (!st || st.v !== 1) {
        const mon = defaultWeekStart();
        const lunches = {};
        ['Pizza', 'Home lunch', 'Chicken wrap', 'Pasta & meatballs', 'Sub day'].forEach((v, i) => { lunches[ymd(addDays(mon, i))] = v; });
        st = {
          v: 1, seq: 100, done: [], lunches: lunches,
          groceries: ['Milk', 'Eggs', 'Bananas', 'Sourdough bread', 'Coffee beans', 'Chicken thighs', 'Baby spinach', 'Cheddar']
            .map((t, i) => ({ id: 'g' + (i + 1), title: t })),
        };
        save('hd.demo', st);
      }
      if (!st.messages) { st.messages = demoMessages(); save('hd.demo', st); }
      if (!st.added) st.added = [];
      return st;
    }
    function demoMessages() {
      const names = msgNames(); // with no names set in Settings, the samples aren't addressed to anyone
      const to = (i) => (names[i] ? names[i] + ': ' : '');
      const ago = (mins) => new Date(Date.now() - mins * 6e4).toISOString();
      return [
        { id: 'm1', text: to(0) + 'Piano practice before screen time, please', updated: ago(25) },
        { id: 'm2', text: to(1) + 'Library books are on the bench. Take them to school!', due: ymd(today0()), updated: ago(140) },
        { id: 'm3', text: 'Pizza and movie night on Friday', notes: 'Vote for the movie at dinner', updated: ago(26 * 60) },
      ];
    }
    function taskPayload(st) {
      const ids = Array.isArray(S.taskListIds) ? S.taskListIds : TASK_LISTS.filter((l) => l.shownByDefault).map((l) => l.id);
      const shownLists = TASK_LISTS.filter((l) => ids.indexOf(l.id) >= 0);
      return {
        lists: shownLists.map((l) => l.name),
        listInfo: shownLists.map((l) => ({ id: l.id, name: l.name, isDefault: l.shownByDefault })),
        items: tasks().concat(st.added).filter((t) => ids.indexOf(t.listId) >= 0 && st.done.indexOf(t.id) < 0),
      };
    }
    return {
      loadAll() {
        const st = state();
        return { calendar: { events: events().filter(shown) }, tasks: taskPayload(st), groceries: st.groceries.slice(), messages: st.messages.slice(), lunches: Object.assign({}, st.lunches), errors: {} };
      },
      // Sample events for the month view: the sample week, plus a few things that repeat.
      rangeEvents(start, end) {
        const t0 = today0();
        const out = events();
        for (let d = startOfDay(start); d < end; d = addDays(d, 1)) {
          const off = Math.round((d - t0) / DAY), dow = d.getDay(), id = 'r' + off;
          if (off >= 0 && off < 7) continue; // the sample week already covers these days
          if (dow === 2 || dow === 4) out.push(timed(id + 'a', off, 18, 0, 90, 'Soccer practice', 'kid', 'Community field'));
          if (dow === 1) out.push(timed(id + 'b', off, 16, 30, 45, 'Piano lesson', 'kid'));
          if (dow === 3) out.push(allDay(id + 'c', off, 1, 'Garbage & recycling', 'home'));
          if (dow >= 1 && dow <= 5 && d.getDate() % 9 === 0) out.push(timed(id + 'd', off, 10, 0, 60, 'Team planning', 'work'));
          if (d.getDate() === 15) out.push(allDay(id + 'e', off, 1, 'Pizza day', 'school'));
          if (d.getDate() === 21) out.push(timed(id + 'f', off, 19, 0, 120, 'Book club', 'family'));
        }
        return out.filter(shown);
      },
      choices() {
        return {
          calendars: Object.keys(CALS).map((k) => ({
            id: k, name: k === 'kid' ? (S.childName || CALS.kid.name) : CALS[k].name, color: CALS[k].color, shownByDefault: true,
          })),
          taskLists: TASK_LISTS.map((l) => Object.assign({}, l)),
          groceryListId: 'lg',
          messageListId: 'lm',
        };
      },
      completeTask(t) { const st = state(); st.done.push(t.id); save('hd.demo', st); return { tasks: taskPayload(st) }; },
      addTask(t) {
        const st = state();
        const list = TASK_LISTS.filter((l) => l.id === t.listId)[0] || TASK_LISTS.filter((l) => l.shownByDefault)[0];
        st.added.push({ id: 'ta' + (++st.seq), listId: list.id, list: list.name, title: t.title, due: t.due || null });
        save('hd.demo', st);
        return { tasks: taskPayload(st) };
      },
      addGroceries(items) {
        const st = state();
        items.slice().reverse().forEach((title) => st.groceries.unshift({ id: 'g' + (++st.seq), title: title }));
        save('hd.demo', st);
        return { groceries: st.groceries.slice() };
      },
      checkGrocery(id) {
        const st = state();
        st.groceries = st.groceries.filter((g) => g.id !== id);
        save('hd.demo', st);
        return { groceries: st.groceries.slice() };
      },
      addMessage(text) {
        const st = state();
        st.messages.unshift({ id: 'm' + (++st.seq), text: text, updated: new Date().toISOString() });
        save('hd.demo', st);
        return { messages: st.messages.slice() };
      },
      doneMessage(id) {
        const st = state();
        st.messages = st.messages.filter((x) => x.id !== id);
        save('hd.demo', st);
        return { messages: st.messages.slice() };
      },
      setLunches(map) {
        const st = state();
        Object.keys(map).forEach((k) => { if (map[k]) st.lunches[k] = map[k]; else delete st.lunches[k]; });
        save('hd.demo', st);
        return { lunches: Object.assign({}, st.lunches) };
      },
      weather() {
        const f = S.units === 'F';
        const T = (c) => (f ? c * 9 / 5 + 32 : c);
        const W = (k) => (f ? k * 0.621 : k);
        const at = (date, h, m) => { const x = new Date(date); x.setHours(h, m, 0, 0); return x; };
        // [code, high, low, chance %, precipitation mm, UV, max wind km/h, wind direction°]
        const days = [[2, 6, -1, 10, 0, 2, 14, 290], [61, 8, 3, 80, 6, 1, 22, 200], [3, 5, 0, 20, 0, 1, 12, 250],
          [71, 1, -4, 70, 4, 1, 18, 20], [0, 2, -6, 0, 0, 2, 9, 310], [1, 4, -3, 5, 0, 2, 11, 270], [80, 7, 1, 55, 3, 1, 25, 180]];
        const daily = days.map((d, i) => {
          const date = addDays(today0(), i);
          return { date: date, code: d[0], max: T(d[1]), min: T(d[2]), pp: d[3], precipSum: f ? d[4] / 25.4 : d[4], uv: d[5],
            windMax: W(d[6]), windDir: d[7], sunrise: at(date, 7, 18), sunset: at(date, 16, 37) };
        });
        const hourly = [];
        for (let i = 0; i < 7 * 24; i++) {
          const time = new Date(today0().getTime() + i * 36e5), hr = time.getHours(), d = daily[Math.floor(i / 24)];
          const warm = (1 - Math.cos(((hr - 5) / 24) * 2 * Math.PI)) / 2; // coldest ~5 AM, warmest ~5 PM
          const pp = hr >= 12 && hr <= 20 ? d.pp : Math.round(d.pp / 3);
          hourly.push({ time: time, temp: d.min + (d.max - d.min) * warm, pp: pp, code: pp >= 50 ? d.code : (d.code >= 51 ? 3 : d.code), isDay: hr >= 7 && hr < 17 });
        }
        const h = new Date().getHours();
        return {
          sample: true,
          units: S.units,
          current: { temp: T(4), feels: T(1), code: 2, isDay: h >= 7 && h < 17, wind: W(14), gust: W(31), windDir: 290, humidity: 72, precip: 0 },
          daily: daily,
          hourly: hourly,
        };
      },
    };
  })();

  /* ──────────────────────────── time formatting ──────────────────────────── */

  function fmtTime(d) {
    const h = d.getHours(), m = pad(d.getMinutes());
    if (S.clock24) return { t: pad(h) + ':' + m, ap: '' };
    return { t: (h % 12 || 12) + ':' + m, ap: h < 12 ? 'AM' : 'PM' };
  }
  const fmtTimeStr = (d) => { const f = fmtTime(d); return f.t + (f.ap ? ' ' + f.ap : ''); };
  function fmtHour(d) {
    const h = d.getHours();
    return S.clock24 ? pad(h) + ':00' : (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
  }

  /* ──────────────────────────── toast ──────────────────────────── */

  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 3200);
  }

  /* ──────────────────────────── clock & status ──────────────────────────── */

  function renderClock() {
    const now = new Date();
    const f = fmtTime(now);
    const timeHTML = esc(f.t) + (f.ap ? '<span class="ampm">' + f.ap + '</span>' : '');
    const dateText = DOW_LONG[now.getDay()] + ', ' + MON_LONG[now.getMonth()] + ' ' + now.getDate();
    setHTML($('#time'), timeHTML);
    setHTML($('#date'), esc(dateText));
    setHTML($('#nightTime'), timeHTML);
    setHTML($('#nightDate'), esc(dateText));
  }

  function renderStatus() {
    const b = $('#status');
    let html, label;
    if (isDemo()) { html = '<i class="dot demo"></i>Demo'; label = 'Showing demo data. Tap to connect Google.'; }
    else if (sync.state === 'loading' && !sync.at) { html = icon('cloud', 'st-busy') + 'Sync…'; label = 'Syncing with Google…'; }
    else if (sync.state === 'error') { html = icon('cloudoff', 'st-bad') + 'Offline'; label = 'Can’t reach Google' + (sync.at ? ' (last synced ' + fmtTimeStr(sync.at) + ')' : '') + '. Tap to try again.'; }
    else if (sync.at) {
      html = icon(sync.state === 'warn' ? 'cloud' : 'cloudok', sync.state === 'warn' ? 'st-warn' : sync.state === 'loading' ? 'st-busy' : 'st-ok') + esc(fmtTime(sync.at).t);
      label = 'Synced with Google at ' + fmtTimeStr(sync.at) + (sync.state === 'warn' ? ', with a problem (tap for details)' : '') + '. Tap to sync now.';
    } else { html = icon('cloud') + '…'; label = 'Not synced yet'; }
    setHTML(b, html);
    b.setAttribute('aria-label', label);
    b.title = label;
  }

  /* ──────────────────────────── data refresh ──────────────────────────── */

  let refreshing = null;
  let lastRefresh = 0;

  function applyData(res) {
    const errors = Object.assign({}, res.errors || {});
    if (res.calendar) {
      data.events = res.calendar.events || [];
      if (res.calendar.errors && res.calendar.errors.length) errors.calendar = res.calendar.errors.join(' · ');
    }
    if (res.tasks) applyTaskPayload(res.tasks);
    if (res.groceries) data.groceries = res.groceries;
    if (res.messages) data.messages = res.messages;
    // An Apps Script from before Messages existed sends no 'messages' at all.
    data.messagesSupported = !!res.messages || !!errors.messages;
    if (res.lunches) data.lunches = res.lunches;
    data.errors = errors;
    data.loaded = true;
  }

  function refreshData() {
    if (refreshing) return refreshing;
    sync.state = 'loading';
    renderStatus();
    const wasDemo = isDemo();
    refreshing = Backend.loadAll()
      .then((res) => {
        applyData(res);
        const errs = Object.keys(data.errors);
        sync = { state: errs.length ? 'warn' : 'ok', at: new Date(), msg: errs.map((k) => k + ': ' + data.errors[k]).join('\n') };
        if (!wasDemo) {
          const keep = Object.assign({}, data); delete keep.errors;
          save('hd.cache', { apiUrl: S.apiUrl, data: keep });
        }
      })
      .catch((err) => {
        sync.state = 'error';
        sync.msg = err.message;
        if (!data.loaded) data.errors = { calendar: err.message };
        console.warn('Refresh failed:', err);
      })
      .then(() => {
        refreshing = null;
        lastRefresh = Date.now();
        renderAll();
      });
    return refreshing;
  }

  /* ──────────────────────────── weather ──────────────────────────── */

  const WMO = {
    0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Freezing fog',
    51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
    71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
    80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers',
    95: 'Thunderstorm', 96: 'Thunderstorm & hail', 99: 'Thunderstorm & hail',
  };
  function wxKind(code) {
    if (code === 0) return 'clear';
    if (code === 1 || code === 2) return 'partly';
    if (code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    if (code >= 51) return 'rain';
    return 'cloudy';
  }
  const CLOUD = 'M6.5 19A4.5 4.5 0 0 1 5.9 10.04 6 6 0 0 1 17.4 8.6 5.2 5.2 0 0 1 17.5 19Z';
  const SUN = '<path class="wx-ray" d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.35 5.35l1.55 1.55M17.1 17.1l1.55 1.55M5.35 18.65l1.55-1.55M17.1 6.9l1.55-1.55"/><circle class="wx-sun" cx="12" cy="12" r="4.4"/>';
  const MOON = '<path class="wx-moon" d="M20.5 13.3A8.6 8.6 0 1 1 10.7 3.5a6.7 6.7 0 0 0 9.8 9.8z"/>';
  function wxIcon(code, isDay) {
    const cloud = (tf, cls) => '<path class="wx-cloud' + (cls ? ' ' + cls : '') + '" d="' + CLOUD + '"' + (tf ? ' transform="' + tf + '"' : '') + '/>';
    const high = 'translate(1.2 -1.6) scale(.9)';
    let inner;
    switch (wxKind(code)) {
      case 'clear': inner = isDay ? SUN : MOON; break;
      case 'partly': inner = '<g transform="translate(-1.4 -2.4) scale(.74)">' + (isDay ? SUN : MOON) + '</g>' + cloud('translate(3.4 3.2) scale(.84)', 'edge'); break;
      case 'cloudy': inner = cloud('translate(5.2 -1.2) scale(.75)', 'back') + cloud('translate(-.6 3) scale(.86)', 'edge'); break;
      case 'fog': inner = cloud('translate(1.2 -2.8) scale(.9)') + '<path class="wx-fog" d="M4 18.6h16M6.5 21.8h11"/>'; break;
      case 'snow': inner = cloud(high) + '<g class="wx-flake"><circle cx="7.6" cy="18.8" r="1.2"/><circle cx="12" cy="21" r="1.2"/><circle cx="16.4" cy="18.8" r="1.2"/></g>'; break;
      case 'storm': inner = cloud(high) + '<path class="wx-bolt" d="M12.9 13.4l-3.7 5.3h2.9l-1.3 4.4 4.7-6.1h-3z"/>'; break;
      default: inner = cloud(high) + '<path class="wx-drop" d="M8.2 17.7l-1.2 3.4M12.2 17.7l-1.2 3.4M16.2 17.7l-1.2 3.4"/>';
    }
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>';
  }

  function normalizeWeather(j, units) {
    const c = j.current, d = j.daily, h = j.hourly;
    const at = (arr, i) => (arr ? arr[i] : undefined);
    return {
      units: units,
      current: {
        temp: c.temperature_2m, feels: c.apparent_temperature, code: c.weather_code, isDay: !!c.is_day,
        wind: c.wind_speed_10m, gust: c.wind_gusts_10m, windDir: c.wind_direction_10m, humidity: c.relative_humidity_2m, precip: c.precipitation,
      },
      daily: d.time.map((t, i) => ({
        date: parseYmd(t), code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i],
        pp: at(d.precipitation_probability_max, i), precipSum: at(d.precipitation_sum, i), uv: at(d.uv_index_max, i),
        windMax: at(d.wind_speed_10m_max, i), windDir: at(d.wind_direction_10m_dominant, i),
        sunrise: d.sunrise ? parseLocal(d.sunrise[i]) : null, sunset: d.sunset ? parseLocal(d.sunset[i]) : null,
      })),
      hourly: h.time.map((t, i) => ({
        time: parseLocal(t), temp: at(h.temperature_2m, i), pp: at(h.precipitation_probability, i), code: at(h.weather_code, i), isDay: at(h.is_day, i),
      })),
    };
  }

  const WEATHER_CACHE = 'hd.weather2'; // v2 holds the extra detail fields

  function refreshWeather() {
    if (S.lat == null || S.lon == null) {
      weather = Demo.weather();
      weather.at = Date.now();
      weatherErr = '';
      renderWeather();
      return Promise.resolve();
    }
    const units = S.units;
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + S.lat + '&longitude=' + S.lon +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m' +
      '&hourly=temperature_2m,precipitation_probability,weather_code,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max,wind_speed_10m_max,wind_direction_10m_dominant,sunrise,sunset' +
      '&timezone=auto&forecast_days=7' +
      (units === 'F' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch' : '&wind_speed_unit=kmh');
    return fetchJSON(url, null, 15000)
      .then((j) => {
        weather = normalizeWeather(j, units);
        weather.at = Date.now();
        weatherErr = '';
        save(WEATHER_CACHE, { raw: j, units: units, lat: S.lat, lon: S.lon, at: weather.at });
      })
      .catch((err) => { weatherErr = 'Weather unavailable (' + err.message + ')'; console.warn(err); })
      .then(renderWeather);
  }

  function loadCachedWeather() {
    const c = load(WEATHER_CACHE, null);
    if (!c || c.lat !== S.lat || c.lon !== S.lon || c.units !== S.units || Date.now() - c.at > 6 * 36e5) return null;
    try { const w = normalizeWeather(c.raw, c.units); w.at = c.at; return w; } catch (e) { return null; }
  }

  // Rain/snow likely (≥50%) in the next 12 hours → { what, now, time }
  function precipSoon(w) {
    const now = Date.now();
    const next = (w.hourly || []).filter((h) => h.time.getTime() > now - 36e5).slice(0, 12);
    for (let i = 0; i < next.length; i++) {
      if (next[i].pp >= 50) {
        const k = wxKind(next[i].code);
        return { what: k === 'snow' ? 'Snow' : k === 'storm' ? 'Storms' : 'Rain', now: i === 0, time: next[i].time };
      }
    }
    return null;
  }

  // The card: just the icon, temperature and "feels like" (tap for everything else).
  function renderWeather() {
    const el = $('#weather');
    const w = weather;
    if (!w) {
      setHTML(el, '<div class="wx-empty">' + esc(weatherErr || 'Loading weather…') + '</div>');
      return;
    }
    const c = w.current, r = Math.round, d0 = w.daily[0];
    const soon = w.sample ? null : precipSoon(w);
    const tag = weatherErr ? '<span class="wx-tag bad">Offline</span>'
      : soon ? '<span class="wx-tag">' + esc(soon.what + (soon.now ? ' now' : ' ~' + fmtHour(soon.time))) + '</span>'
      : w.sample ? '<span class="wx-tag muted">Sample</span>' : '';
    const days = w.daily.slice(1, 7).map((d, i) =>
      '<button type="button" class="wx-day" data-wx="' + (i + 1) + '" aria-label="' + DOW_LONG[d.date.getDay()] + ' weather">' +
        '<span class="wx-dow">' + DOW[d.date.getDay()] + '</span>' +
        '<span class="wx-icon">' + wxIcon(d.code, true) + '</span>' +
        '<span class="wx-hl"><b>' + r(d.max) + '°</b><span>' + r(d.min) + '°</span></span>' +
        '<span class="wx-pp">' + (d.pp >= 20 ? d.pp + '%' : '') + '</span>' +
      '</button>').join('');
    setHTML(el,
      '<button type="button" class="wx-now" data-wx="0" aria-label="Today’s weather details">' +
        '<span class="wx-icon">' + wxIcon(c.code, c.isDay) + '</span>' +
        '<span class="wx-temp">' + r(c.temp) + '°</span>' +
        '<span class="wx-text"><span class="wx-feels">Feels ' + r(c.feels) + '°</span>' +
          (d0 ? '<span class="wx-today" aria-label="Today: high ' + r(d0.max) + '°, low ' + r(d0.min) + '°">' + wxTodayForms(d0)[0] + '</span>' : '') + tag + '</span>' +
      '</button>' +
      '<div class="wx-days">' + days + '</div>');
    fitForecast();
  }

  // ── the details pop-up ──
  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const isNum = (v) => typeof v === 'number' && !isNaN(v);
  const compass = (deg) => (isNum(deg) ? COMPASS[Math.round(deg / 45) % 8] : '');
  const uvLabel = (uv) => (uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme');
  function fmtPrecip(v, units) {
    if (!(v > 0)) return 'None';
    return units === 'F' ? (v < 0.01 ? '< 0.01' : v.toFixed(2)) + ' in' : (v < 0.1 ? '< 0.1' : v.toFixed(1)) + ' mm';
  }

  function weatherDetailHTML(i) {
    const w = weather, d = w.daily[i], c = w.current, r = Math.round, today = i === 0;
    const windUnit = w.units === 'F' ? 'mph' : 'km/h';
    const name = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DOW_LONG[d.date.getDay()];
    const when = MON_LONG[d.date.getMonth()] + ' ' + d.date.getDate();
    const code = today ? c.code : d.code;
    let html = '<div class="wx-hero"><span class="wx-icon">' + wxIcon(code, today ? c.isDay : true) + '</span><div>' +
      '<div class="wx-hero-temp">' + (today ? r(c.temp) + '°' : r(d.max) + '°<span> / ' + r(d.min) + '°</span>') + '</div>' +
      '<div class="wx-hero-cond">' + esc(WMO[code] || '') + '</div>' +
      '<div class="wx-hero-sub">' + esc([name + ', ' + when, S.place ? S.place.split(',')[0] : ''].filter(Boolean).join(' · ')) + '</div>' +
      '</div></div>';

    if (today && !w.sample) {
      const soon = precipSoon(w);
      if (soon) html += '<div class="wx-banner">' + esc(soon.what + ' likely ' + (soon.now ? 'now' : 'around ' + fmtHour(soon.time))) + '</div>';
    }

    const now = Date.now();
    const hours = today
      ? (w.hourly || []).filter((h) => h.time.getTime() > now - 36e5).slice(0, 12)
      : (w.hourly || []).filter((h) => ymd(h.time) === ymd(d.date) && h.time.getHours() % 3 === 0);
    if (hours.some((h) => isNum(h.temp))) {
      html += '<div class="wx-hours">' + hours.map((h, k) => {
        const day = h.isDay == null ? h.time.getHours() >= 7 && h.time.getHours() < 18 : !!h.isDay;
        return '<div class="wx-hour"><span class="wx-h-time">' + (today && k === 0 ? 'Now' : esc(fmtHour(h.time))) + '</span>' +
          '<span class="wx-icon">' + wxIcon(h.code, day) + '</span>' +
          '<span class="wx-h-temp">' + (isNum(h.temp) ? r(h.temp) + '°' : '') + '</span>' +
          '<span class="wx-pp">' + (h.pp >= 10 ? h.pp + '%' : '') + '</span></div>';
      }).join('') + '</div>';
    }

    const stats = [];
    const add = (k, v) => { if (v) stats.push('<div class="wx-stat"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>'); };
    if (today) add('Feels like', isNum(c.feels) ? r(c.feels) + '°' : '');
    add('High / Low', r(d.max) + '° / ' + r(d.min) + '°');
    add('Chance of ' + (wxKind(d.code) === 'snow' ? 'snow' : 'rain'), isNum(d.pp) ? d.pp + '%' : '');
    add('Precipitation', isNum(d.precipSum) ? fmtPrecip(d.precipSum, w.units) : '');
    if (today) add('Wind', isNum(c.wind) ? r(c.wind) + ' ' + windUnit + ' ' + compass(c.windDir) + (isNum(c.gust) && c.gust >= c.wind + 8 ? '<small class="line">gusts ' + r(c.gust) + ' ' + windUnit + '</small>' : '') : '');
    else add('Wind', isNum(d.windMax) ? 'up to ' + r(d.windMax) + ' ' + windUnit + ' ' + compass(d.windDir) : '');
    if (today) add('Humidity', isNum(c.humidity) ? r(c.humidity) + '%' : '');
    add('UV index', isNum(d.uv) ? r(d.uv) + '<small>' + uvLabel(d.uv) + '</small>' : '');
    if (d.sunrise && d.sunset) add('Sunrise / Sunset', esc(fmtTimeStr(d.sunrise)) + '<small class="line">' + esc(fmtTimeStr(d.sunset)) + '</small>');
    html += '<div class="wx-stats">' + stats.join('') + '</div>';
    html += '<p class="wx-foot">' + (w.sample
      ? 'Sample weather. Set your town in Settings → Weather.'
      : 'Updated ' + esc(fmtTimeStr(new Date(w.at))) + ' · Open-Meteo' + (weatherErr ? ' · ' + esc(weatherErr) : '')) + '</p>';
    return html;
  }

  function openWeatherDetail(i) {
    if (!weather || !weather.daily || !weather.daily.length) return;
    const n = Math.min(7, weather.daily.length);
    let chips = '';
    for (let k = 0; k < n; k++) chips += '<button type="button" class="chip" data-day="' + k + '">' + (k === 0 ? 'Today' : DOW[weather.daily[k].date.getDay()]) + '</button>';
    const m = openModal(
      '<div class="modal-head"><div class="chips wx-daychips">' + chips + '</div>' +
      '<button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      '<div id="wxDetail"></div>',
      { cls: 'modal-wx' });
    const show = (k) => {
      $('#wxDetail', m).innerHTML = weatherDetailHTML(k);
      $$('[data-day]', m).forEach((b) => b.classList.toggle('on', +b.getAttribute('data-day') === k));
    };
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) show(+b.getAttribute('data-day')); });
    show(Math.max(0, Math.min(n - 1, i || 0)));
  }

  // Today's high / low under "Feels": full, shorter, shortest (it never makes the card wider than "Feels …" does).
  function wxTodayForms(d) {
    const hi = '<b>' + Math.round(d.max) + '°</b>', lo = '<b>' + Math.round(d.min) + '°</b>';
    return ['H ' + hi + ' · L ' + lo, 'H ' + hi + ' L ' + lo, '↑' + hi + ' ↓' + lo];
  }
  function fitTodayHL() {
    const el = $('#weather .wx-today');
    if (!el || !weather || !weather.daily[0]) return;
    const forms = wxTodayForms(weather.daily[0]);
    el.classList.remove('free');
    for (let i = 0; i < forms.length; i++) {
      el.innerHTML = forms[i];
      if (el.scrollWidth <= el.clientWidth + 1) return;
    }
    // nothing fits (e.g. "Feels 1°" over "H -8° L -15°"): a few pixels wider beats cut-off numbers
    el.innerHTML = forms[1];
    el.classList.add('free');
  }

  // Show as many forecast days as fit (narrow iPads get fewer).
  function fitForecast() {
    fitTodayHL();
    const box = $('#weather .wx-days');
    if (!box) return;
    const tiles = $$('.wx-day', box);
    box.style.display = '';
    tiles.forEach((t) => { t.style.display = ''; });
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 17;
    let n = Math.min(tiles.length, Math.floor((box.clientWidth + .2 * rem) / (3.4 * rem)));
    const show = () => tiles.forEach((t, i) => { t.style.display = i < n ? '' : 'none'; });
    // Then drop days until every shown day's high/low fits without being cut off.
    const cramped = () => tiles.slice(0, n).some((t) => { const hl = $('.wx-hl', t); return hl && hl.scrollWidth > t.clientWidth + 1; });
    show();
    while (n > 0 && cramped()) { n--; show(); }
    if (n < 1) box.style.display = 'none';
  }

  /* ──────────────────────────── calendar ──────────────────────────── */

  function evRange(ev) {
    if (ev.allDay) {
      const s = parseYmd(ev.start);
      let e = parseYmd(ev.end || ev.start);
      if (e <= s) e = addDays(s, 1);
      return { s: s, e: e };
    }
    const s = new Date(ev.start);
    let e = new Date(ev.end || ev.start);
    if (!(e > s)) e = new Date(s.getTime() + 1);
    return { s: s, e: e };
  }

  function renderCalendar() {
    const now = new Date();
    const today = startOfDay(now);
    const n = S.calendarDays;
    $('#calMeta').textContent = 'Next ' + n + ' days';
    if (Array.isArray(S.calendarIds) && !S.calendarIds.length) {
      setHTML($('#calBody'), '<div class="empty">No calendars selected. Tick some in Settings → Calendars.</div>');
      return;
    }

    const days = [];
    for (let i = 0; i < n; i++) days.push({ date: addDays(today, i), items: [] });
    (data.events || []).forEach((ev) => {
      const r = evRange(ev);
      days.forEach((day) => {
        const ds = day.date, de = addDays(ds, 1);
        if (r.s < de && r.e > ds) day.items.push({ ev: ev, r: r, cont: r.s < ds });
      });
    });

    let html = data.errors.calendar ? cardError(data.errors.calendar) : '';
    let any = false;
    days.forEach((day, i) => {
      if (!day.items.length && i > 0) return;
      any = any || day.items.length > 0;
      day.items.sort((a, b) =>
        (b.ev.allDay - a.ev.allDay) || ((a.cont ? 0 : 1) - (b.cont ? 0 : 1)) || (a.r.s - b.r.s) || String(a.ev.title).localeCompare(b.ev.title));
      const d = day.date;
      const rel = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DOW_LONG[d.getDay()];
      const abs = (i < 2 ? DOW[d.getDay()] + ', ' : '') + MON[d.getMonth()] + ' ' + d.getDate();
      html += '<div class="day' + (i === 0 ? ' is-today' : '') + '">' +
        '<div class="day-head"><span class="rel">' + rel + '</span><span class="abs">' + abs + '</span></div>';
      if (!day.items.length) html += '<div class="ev-empty">Nothing scheduled</div>';
      day.items.forEach((it) => { html += eventHTML(it, day.date, now); });
      html += '</div>';
    });
    if (!any && data.loaded) html += '<div class="empty">No other events in the next ' + n + ' days.</div>';
    setHTML($('#calBody'), html);
  }

  function eventHTML(it, dayDate, now) {
    const ev = it.ev, r = it.r;
    const past = r.e <= now;
    const live = !ev.allDay && r.s <= now && r.e > now;
    let time;
    if (ev.allDay) time = '<span class="ev-time all">All day</span>';
    else if (it.cont) time = '<span class="ev-time all">Cont.</span>';
    else {
      const f = fmtTime(r.s);
      time = '<span class="ev-time">' + f.t + (f.ap ? '<small>' + f.ap + '</small>' : '') + '</span>';
    }
    const sub = [];
    if (!ev.allDay) {
      const endsOther = ymd(r.e) !== ymd(dayDate) && !(r.e.getHours() === 0 && r.e.getMinutes() === 0 && ymd(addDays(r.e, -1)) === ymd(dayDate));
      sub.push('until ' + (endsOther ? DOW[r.e.getDay()] + ' ' : '') + fmtTimeStr(r.e));
    } else if (r.e - r.s > DAY) {
      sub.push('through ' + DOW[addDays(r.e, -1).getDay()]);
    }
    if (ev.calendar) sub.push(ev.calendar);
    if (ev.location) sub.push(ev.location.split('\n')[0]);
    return '<div class="ev' + (past ? ' past' : '') + (live ? ' live' : '') + '" style="--c:' + safeColor(ev.color) + '" data-ek="' + esc(evKey(ev)) + '" role="button" tabindex="0">' +
      time +
      '<div class="ev-main">' +
        '<div class="ev-title">' + (live ? '<span class="now-tag">Now</span>' : '') + esc(ev.title) + '</div>' +
        (sub.length ? '<div class="ev-sub">' + esc(sub.join(' · ')) + '</div>' : '') +
      '</div></div>';
  }

  /* ──────────────────────────── event details ──────────────────────────── */

  const evKey = (ev) => (ev.id || '') + '|' + ev.start;
  // The event behind a tapped row: in the Calendar card, or in a month already loaded.
  function findEvent(key, more) {
    const pools = [more || [], data.events || []].concat(Object.keys(monthCache).map((k) => monthCache[k].events || []));
    for (let i = 0; i < pools.length; i++) {
      const hit = pools[i].filter((ev) => evKey(ev) === key)[0];
      if (hit) return hit;
    }
    return null;
  }

  function fmtDuration(ms) {
    const mins = Math.round(ms / 6e4), h = Math.floor(mins / 60), m = mins % 60;
    if (mins >= 2 * 24 * 60) return Math.round(mins / 1440) + ' days';
    return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
  }

  // "Friday, December 4" (+ the year when it isn't this year)
  function longDate(d) {
    return DOW_LONG[d.getDay()] + ', ' + MON_LONG[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() !== new Date().getFullYear() ? ', ' + d.getFullYear() : '');
  }

  // When an event happens, in full: [main line, second line]
  function eventWhen(ev) {
    const r = evRange(ev);
    if (ev.allDay) {
      const last = addDays(r.e, -1), days = Math.round((startOfDay(r.e) - startOfDay(r.s)) / DAY);
      return days > 1 ? [longDate(r.s) + ' – ' + longDate(last), 'All day · ' + days + ' days'] : [longDate(r.s), 'All day'];
    }
    if (ymd(r.s) === ymd(r.e) || r.e - r.s <= 1) {
      return [longDate(r.s), fmtTimeStr(r.s) + (r.e - r.s > 1 ? ' – ' + fmtTimeStr(r.e) + ' (' + fmtDuration(r.e - r.s) + ')' : '')];
    }
    return [longDate(r.s) + ', ' + fmtTimeStr(r.s), 'until ' + longDate(r.e) + ', ' + fmtTimeStr(r.e) + ' (' + fmtDuration(r.e - r.s) + ')'];
  }

  // back: a function that reopens where we came from (the month view)
  function openEventDetail(ev, back) {
    if (!ev) return;
    const when = eventWhen(ev), now = new Date(), r = evRange(ev);
    const state = r.e <= now ? 'Finished' : r.s <= now ? 'Happening now' : '';
    const row = (ic, html) => '<div class="evd-row">' + ic + '<div class="evd-text">' + html + '</div></div>';
    const link = /^https:\/\/(www\.)?google\.com\/calendar\//.test(ev.htmlLink || '') ? ev.htmlLink : '';
    const m = openModal(
      '<div class="modal-head evd-head" style="--c:' + safeColor(ev.color) + '"><span class="evd-bar"></span>' +
        '<h2 class="evd-title">' + esc(ev.title) + '</h2>' +
        '<button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      '<div class="evd">' +
        row(icon('calendar'), '<b>' + esc(when[0]) + '</b><span>' + esc(when[1]) + (state ? ' · <em>' + state + '</em>' : '') + '</span>') +
        (ev.calendar ? row('<span class="evd-swatch" style="background:' + safeColor(ev.color) + '"></span>', '<span>' + esc(ev.calendar) + ' calendar</span>') : '') +
        (ev.location ? row(icon('pin'), '<span class="evd-pre">' + esc(ev.location) + '</span>') : '') +
        (ev.description ? row(icon('message'), '<span class="evd-pre evd-notes">' + esc(ev.description) + '</span>') : '') +
      '</div>' +
      '<div class="modal-foot">' +
        (back ? '<button class="btn" type="button" id="evBack">' + icon('left') + 'Month</button>' : '') +
        '<span class="grow"></span>' +
        (link ? '<a class="btn" href="' + esc(link) + '" target="_blank" rel="noopener">Google Calendar' + icon('external') + '</a>' : '') +
        '<button class="btn primary" type="button" data-close>Close</button></div>',
      { cls: 'modal-event' });
    if (back) $('#evBack', m).addEventListener('click', back);
  }

  /* ──────────────────────────── month view ──────────────────────────── */

  const monthCache = {}; // 'YYYY-M' → { at, events }

  function fetchRangeEvents(start, end) {
    if (isDemo()) return Promise.resolve(Demo.rangeEvents(start, end));
    const params = Object.assign({ from: start.toISOString(), to: end.toISOString() }, choiceParams());
    return api('events', params)
      .catch((err) => { if (/Unknown action/.test(err.message)) return api('all', params); throw err; }) // older Apps Script
      .then((res) => (res.calendar && res.calendar.events) || []);
  }

  // Events on one day, all-day first, then by start time.
  function eventsOn(events, day) {
    const ds = startOfDay(day), de = addDays(ds, 1), items = [];
    events.forEach((ev) => { const r = evRange(ev); if (r.s < de && r.e > ds) items.push({ ev: ev, r: r, cont: r.s < ds }); });
    return items.sort((a, b) =>
      (b.ev.allDay - a.ev.allDay) || ((a.cont ? 0 : 1) - (b.cont ? 0 : 1)) || (a.r.s - b.r.s) || String(a.ev.title).localeCompare(b.ev.title));
  }

  // at: { month, selected } to come back to the same place (from an event's details)
  function openMonthView(at) {
    const today = startOfDay(new Date());
    let month = at && at.month ? at.month : new Date(today.getFullYear(), today.getMonth(), 1);
    let selected = at && at.selected ? at.selected : today;
    let events = null, error = '';
    const m = openModal(
      '<div class="modal-head mv-head">' +
        '<button class="icon-btn" type="button" data-mv="prev" aria-label="Previous month">' + icon('left') + '</button>' +
        '<h2 id="mvTitle"></h2>' +
        '<button class="icon-btn" type="button" data-mv="next" aria-label="Next month">' + icon('right') + '</button>' +
        '<button class="btn small" type="button" data-mv="today">Today</button>' +
        '<span class="grow"></span>' +
        '<button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button>' +
      '</div>' +
      '<div class="mv-wrap">' +
        '<div class="mv-cal"><div class="mv-dow">' + DOW.map((d) => '<span>' + d + '</span>').join('') + '</div><div class="mv-grid" id="mvGrid"></div></div>' +
        '<div class="mv-day" id="mvDay"></div>' +
      '</div>',
      { cls: 'modal-month' });

    const monthKey = (d) => d.getFullYear() + '-' + d.getMonth();
    function range() { // whole weeks, Sunday to Saturday
      const start = addDays(month, -month.getDay());
      const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const weeks = Math.ceil((month.getDay() + days) / 7);
      return { start: start, end: addDays(start, weeks * 7), weeks: weeks };
    }
    function load() {
      const k = monthKey(month), cached = monthCache[k];
      if (cached && Date.now() - cached.at < 5 * 60e3) { events = cached.events; error = ''; render(); return; }
      events = null; error = '';
      render();
      const r = range();
      fetchRangeEvents(r.start, r.end)
        .then((ev) => { monthCache[k] = { at: Date.now(), events: ev }; if (monthKey(month) === k) { events = ev; render(); } })
        .catch((err) => { if (monthKey(month) === k) { error = err.message; render(); } });
    }
    function render() {
      $('#mvTitle', m).textContent = MON_LONG[month.getMonth()] + ' ' + month.getFullYear();
      const r = range(), now = new Date(), todayKey = ymd(now), selKey = ymd(selected);
      let html = '';
      for (let i = 0; i < r.weeks * 7; i++) {
        const d = addDays(r.start, i), k = ymd(d);
        const items = events ? eventsOn(events, d) : [];
        html += '<button type="button" class="mv-cell' + (d.getMonth() !== month.getMonth() ? ' out' : '') +
            (k === todayKey ? ' today' : '') + (k === selKey ? ' sel' : '') + '" data-date="' + k + '" aria-label="' +
            DOW_LONG[d.getDay()] + ' ' + MON_LONG[d.getMonth()] + ' ' + d.getDate() + (items.length ? ', ' + items.length + ' events' : '') + '">' +
          '<span class="mv-num">' + d.getDate() + '</span>' +
          '<span class="mv-evs">' + items.slice(0, 3).map((it) =>
            '<span class="mv-ev' + (it.ev.allDay ? ' all' : '') + '" style="--c:' + safeColor(it.ev.color) + '">' + esc(it.ev.title) + '</span>').join('') +
            (items.length > 3 ? '<span class="mv-more">+' + (items.length - 3) + ' more</span>' : '') + '</span>' +
          '<span class="mv-dots">' + items.slice(0, 4).map((it) => '<i style="background:' + safeColor(it.ev.color) + '"></i>').join('') + '</span>' +
        '</button>';
      }
      const grid = $('#mvGrid', m);
      grid.innerHTML = html;
      grid.className = 'mv-grid' + (events || error ? '' : ' loading');

      // the selected day, in full
      const diff = Math.round((startOfDay(selected) - startOfDay(now)) / DAY);
      const rel = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : DOW_LONG[selected.getDay()];
      const abs = (Math.abs(diff) <= 1 ? DOW_LONG[selected.getDay()] + ', ' : '') + MON_LONG[selected.getMonth()] + ' ' + selected.getDate();
      let day = '<div class="day-head"><span class="rel">' + rel + '</span><span class="abs">' + abs + '</span></div>';
      if (error) day += cardError(error);
      else if (!events) day += '<div class="empty">Loading…</div>';
      else {
        const items = eventsOn(events, selected);
        day += items.length ? items.map((it) => eventHTML(it, selected, now)).join('') : '<div class="ev-empty">Nothing scheduled</div>';
      }
      $('#mvDay', m).innerHTML = day;
    }
    m.addEventListener('click', (e) => {
      const evEl = e.target.closest('[data-ek]');
      if (evEl) {
        const keep = { month: month, selected: selected };
        openEventDetail(findEvent(evEl.getAttribute('data-ek'), events), () => openMonthView(keep));
        return;
      }
      const nav = e.target.closest('[data-mv]');
      if (nav) {
        const a = nav.getAttribute('data-mv');
        if (a === 'today') month = new Date(today.getFullYear(), today.getMonth(), 1);
        else month = new Date(month.getFullYear(), month.getMonth() + (a === 'next' ? 1 : -1), 1);
        selected = monthKey(month) === monthKey(today) ? today : month;
        load();
        return;
      }
      const cell = e.target.closest('[data-date]');
      if (cell) {
        selected = parseYmd(cell.getAttribute('data-date'));
        render();
        const panel = $('#mvDay', m); // under the grid on narrow screens: bring it into view
        if (panel.offsetTop > m.scrollTop + m.clientHeight - 80) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    load();
  }

  const cardError = (msg) => '<div class="card-error">' + icon('alert') + '<span>' + esc(msg) + '</span></div>';

  /* ──────────────────────────── tasks ──────────────────────────── */

  const pending = { t: {}, g: {}, m: {} }; // items checked off but not yet sent (tap again to undo)

  function dueInfo(due) {
    if (!due) return null;
    const d = parseYmd(due);
    const diff = Math.round((d - startOfDay(new Date())) / DAY);
    if (diff < 0) return { cls: 'overdue', label: diff === -1 ? 'Yesterday' : 'Overdue · ' + MON[d.getMonth()] + ' ' + d.getDate() };
    if (diff === 0) return { cls: 'today', label: 'Today' };
    if (diff === 1) return { cls: '', label: 'Tomorrow' };
    if (diff < 7) return { cls: '', label: DOW_LONG[d.getDay()] };
    return { cls: '', label: MON[d.getMonth()] + ' ' + d.getDate() };
  }

  function renderTasks() {
    const items = (data.tasks || []).slice().sort((a, b) => {
      if (a.due && b.due) return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
      if (a.due) return -1;
      if (b.due) return 1;
      return 0;
    });
    const multi = (data.taskLists || []).length > 1;
    $('#tasksMeta').textContent = items.length ? items.length + ' open' : '';
    let html = data.errors.tasks ? cardError(data.errors.tasks) : '';
    if (!items.length) html += data.loaded ? '<div class="empty">All caught up.</div>' : '';
    else {
      html += '<ul class="list">' + items.map((t) => {
        const di = dueInfo(t.due);
        const sub = [];
        if (di) sub.push('<span class="due">' + esc(di.label) + '</span>');
        if (multi && t.list) sub.push(esc(t.list));
        return '<li class="task' + (di && di.cls ? ' ' + di.cls : '') + (pending.t[t.id] ? ' done' : '') + (t.saving ? ' saving' : '') + '" data-tid="' + esc(t.id) + '">' +
          '<span class="check">' + icon('tick') + '</span>' +
          '<span class="task-main"><span class="task-title">' + esc(t.title) + '</span>' +
          (sub.length ? '<span class="task-sub">' + sub.join(' · ') + '</span>' : '') + '</span></li>';
      }).join('') + '</ul>';
    }
    setHTML($('#tasksBody'), html);
  }

  function toggleDone(kind, id, commit, render) {
    const bag = pending[kind];
    if (bag[id]) { clearTimeout(bag[id]); delete bag[id]; render(); return; }
    bag[id] = setTimeout(() => { delete bag[id]; commit(); }, 2500);
    render();
  }

  function applyTaskPayload(tp) {
    data.tasks = tp.items || [];
    data.taskLists = tp.lists || [];
    data.taskListInfo = tp.listInfo || []; // older Apps Scripts don't send this
  }

  function onTaskTap(id) {
    if (id.indexOf('tmp') === 0) return;
    const t = (data.tasks || []).filter((x) => x.id === id)[0];
    if (!t) return;
    toggleDone('t', id, () => {
      const at = data.tasks.indexOf(t);
      data.tasks = data.tasks.filter((x) => x.id !== id);
      renderTasks();
      Backend.completeTask(t)
        .then((res) => { if (res && res.tasks) { applyTaskPayload(res.tasks); renderTasks(); } })
        .catch((err) => { restoreAt(data.tasks, t, at); renderTasks(); toast('Couldn’t complete task — ' + err.message, 5000); });
    }, renderTasks);
  }

  // Lists a new task can go into: the lists shown in the Tasks card.
  function taskListOptions() {
    if (data.taskListInfo && data.taskListInfo.length) return data.taskListInfo;
    const seen = {}, out = []; // older Apps Script: work them out from the tasks themselves
    (data.tasks || []).forEach((t) => { if (t.listId && !seen[t.listId] && t.listId.indexOf('tmp') !== 0) { seen[t.listId] = 1; out.push({ id: t.listId, name: t.list }); } });
    return out;
  }

  function addTaskText(title, listId, due) {
    const list = (taskListOptions().filter((l) => l.id === listId)[0] || {}).name || '';
    const temp = { id: 'tmp' + Date.now(), listId: 'tmp', list: list, title: title, due: due || null, saving: true };
    data.tasks = (data.tasks || []).concat([temp]);
    renderTasks();
    Backend.addTask({ title: title, listId: listId, due: due })
      .then((res) => {
        if (res && res.tasks) applyTaskPayload(res.tasks); else temp.saving = false;
        renderTasks();
        toast('Task added' + (list ? ' to ' + list : ''));
      })
      .catch((err) => {
        data.tasks = data.tasks.filter((x) => x !== temp);
        renderTasks();
        toast(/Unknown action/.test(err.message)
          ? 'To add tasks here, paste the newest Code.gs into Apps Script and deploy a new version (see README).'
          : 'Couldn’t add task — ' + err.message, 6000);
      });
  }

  function openTaskComposer() {
    const lists = taskListOptions();
    const last = load('hd.lastTaskList', '');
    // last list used here, else the default list (Family), else the first one shown
    let listId = (lists.filter((l) => l.id === last)[0] || lists.filter((l) => l.isDefault)[0] || lists[0] || {}).id || '';
    let due = '';
    const chip = (attr, value, label, on) => '<button type="button" class="chip' + (on ? ' on' : '') + '" ' + attr + '="' + esc(value) + '">' + esc(label) + '</button>';
    const m = openModal(
      '<div class="modal-head"><h2>New task</h2><button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      '<form class="ask-row" data-task><input type="text" id="taskText" placeholder="What needs doing?" maxlength="300" autocomplete="off">' +
      '<button type="button" class="round-btn mic" id="taskMic" aria-label="Say the task">' + icon('mic') + '</button></form>' +
      (lists.length > 1
        ? '<div class="chips-label">List</div><div class="chips">' + lists.map((l) => chip('data-list', l.id, l.name, l.id === listId)).join('') + '</div>'
        : '<p class="hint task-dest">' + (lists.length ? 'Adds to <b>' + esc(lists[0].name) + '</b>.' : 'Adds to your first task list.') + '</p>') +
      '<div class="chips-label">Due</div><div class="chips">' +
        chip('data-due', '', 'No date', true) + chip('data-due', 'today', 'Today') + chip('data-due', 'tomorrow', 'Tomorrow') +
        '<input type="date" id="taskDue" class="date-chip" aria-label="Pick a due date"></div>' +
      '<div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" data-add>Add task</button></div>',
      { cls: 'modal-task' });
    const input = $('#taskText', m), dateBox = $('#taskDue', m);
    const send = () => {
      const title = input.value.trim();
      if (!title) { input.focus(); return; }
      if (listId) save('hd.lastTaskList', listId);
      const when = due === 'today' ? ymd(new Date()) : due === 'tomorrow' ? ymd(addDays(new Date(), 1)) : due;
      closeModal();
      addTaskText(title, listId, when);
    };
    m.addEventListener('click', (e) => {
      const l = e.target.closest('[data-list]');
      if (l) { listId = l.getAttribute('data-list'); $$('[data-list]', m).forEach((c) => c.classList.toggle('on', c === l)); return; }
      const d = e.target.closest('[data-due]');
      if (d) {
        due = d.getAttribute('data-due');
        dateBox.value = '';
        dateBox.classList.remove('on');
        $$('[data-due]', m).forEach((c) => c.classList.toggle('on', c === d));
        return;
      }
      if (e.target.closest('[data-add]')) send();
    });
    dateBox.addEventListener('change', () => {
      due = dateBox.value || '';
      dateBox.classList.toggle('on', !!due);
      $$('[data-due]', m).forEach((c) => c.classList.toggle('on', !due && c.getAttribute('data-due') === ''));
    });
    $('[data-task]', m).addEventListener('submit', (e) => { e.preventDefault(); send(); });
    $('#taskMic', m).addEventListener('click', () => dictate(input, $('#taskMic', m), () => {}));
    input.focus();
  }

  /* ──────────────────────────── groceries ──────────────────────────── */

  const KEEP_TOGETHER = /\b(mac(?:aroni)? and cheese|half and half|salt and pepper|sour cream and onion|pork and beans|fish and chips|peanut butter and jelly|chips and salsa)\b/gi;

  // "add milk, eggs and bread to the grocery list" → ["Milk", "Eggs", "Bread"]
  function parseItems(text, voice) {
    let t = String(text || '').trim();
    if (!t) return [];
    t = t.replace(/^(?:please\s+)?(?:add|put|get)\s+/i, '')
      .replace(/\s+(?:to|on)\s+(?:the\s+|my\s+|our\s+)?(?:grocery|groceries|shopping)(?:\s+list)?[\s.!]*$/i, '');
    t = t.replace(KEEP_TOGETHER, (m) => m.replace(/ and /gi, ' \u0001 '));
    const splitter = voice ? /\s*(?:,|;|\n|\band\b|&|\bplus\b)\s*/i : /\s*(?:,|;|\n)\s*/;
    return t.split(splitter)
      .map((s) => s.replace(/\u0001/g, 'and').replace(/[.!?]+$/, '').trim())
      .filter(Boolean)
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .slice(0, 30);
  }

  function renderGroceries() {
    const items = data.groceries || [];
    $('#groceryMeta').textContent = items.length ? items.length + (items.length === 1 ? ' item' : ' items') : '';
    let html = data.errors.groceries ? cardError(data.errors.groceries) : '';
    if (!items.length) html += data.loaded ? '<div class="empty">The list is empty. Type or tap the mic to add something.</div>' : '';
    else {
      html += '<ul class="g-list">' + items.map((g) =>
        '<li class="g-item' + (pending.g[g.id] ? ' checked' : '') + (g.saving ? ' saving' : '') + '" data-gid="' + esc(g.id) + '">' +
          '<span class="check">' + icon('tick') + '</span><span class="g-name">' + esc(g.title) + '</span></li>').join('') + '</ul>';
    }
    setHTML($('#groceryBody'), html);
  }

  function addGroceryText(text, voice) {
    const items = parseItems(text, voice);
    if (items.length) addGroceryItems(items);
  }

  // Adds items to the grocery list (skipping ones already on it). Returns how many were new.
  function addGroceryItems(items) {
    const have = {};
    (data.groceries || []).forEach((g) => { have[g.title.toLowerCase()] = 1; });
    const fresh = [], dupes = [];
    items.forEach((i) => {
      const k = i.toLowerCase();
      if (have[k]) dupes.push(i); else { have[k] = 1; fresh.push(i); }
    });
    if (dupes.length) toast(listJoin(dupes) + (dupes.length > 1 ? ' are' : ' is') + ' already on the list');
    if (!fresh.length) return 0;

    const temps = fresh.map((t, i) => ({ id: 'tmp' + Date.now() + '-' + i, title: t, saving: true }));
    data.groceries = temps.concat(data.groceries || []);
    renderGroceries();
    Backend.addGroceries(fresh)
      .then((res) => {
        if (res && res.groceries) data.groceries = res.groceries;
        else data.groceries = data.groceries.map((g) => (temps.indexOf(g) >= 0 ? { id: g.id, title: g.title } : g));
        renderGroceries();
        if (!dupes.length) toast('Added ' + listJoin(fresh));
      })
      .catch((err) => {
        data.groceries = data.groceries.filter((g) => temps.indexOf(g) < 0);
        renderGroceries();
        toast('Couldn’t add — ' + err.message, 5000);
      });
    return fresh.length;
  }

  /* ──────────────────────────── barcode scanner (groceries) ──────────────────────────── */

  // Safari can't read barcodes by itself, so the scanner uses ZXing (vendor/), loaded on first use.
  const ZXING_SRC = 'vendor/zxing-library-0.23.0.min.js';
  let zxingLoading = null;
  function loadZXing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    if (!zxingLoading) {
      zxingLoading = new Promise((resolve, reject) => {
        const tag = document.createElement('script');
        tag.src = ZXING_SRC;
        tag.onload = () => (window.ZXing ? resolve(window.ZXing) : reject(new Error('The scanner didn’t load properly')));
        tag.onerror = () => { zxingLoading = null; tag.remove(); reject(new Error('Couldn’t load the scanner. Check the internet connection.')); };
        document.head.appendChild(tag);
      });
    }
    return zxingLoading;
  }

  // Barcode → product name via Open Food Facts (free, no account). '' when the product isn't listed.
  function lookupBarcode(code) {
    const url = 'https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) +
      '.json?fields=product_name,product_name_en,generic_name,brands,quantity';
    return fetchJSON(url, null, 12000)
      .catch((err) => { if (/HTTP 404/.test(err.message)) return null; throw err; }) // "not found" comes back as a 404
      .then((j) => {
        const pr = j && j.status === 1 && j.product;
        if (!pr) return '';
        let name = String(pr.product_name_en || pr.product_name || pr.generic_name || '').replace(/\s+/g, ' ').trim();
        if (!name) return '';
        const brand = String(pr.brands || '').split(',')[0].trim();
        if (brand && name.toLowerCase().indexOf(brand.toLowerCase()) < 0) name = brand + ' ' + name;
        const qty = String(pr.quantity || '').trim();
        if (qty && qty.length <= 12 && name.toLowerCase().indexOf(qty.toLowerCase()) < 0) name += ' ' + qty;
        return name.slice(0, 120);
      });
  }

  function openScanner() {
    // A dashboard on a stand usually has its back camera facing the wall, so start with the front one.
    let facing = load('hd.scanCam', 'user');
    let reader = null, busy = false, closed = false, lastCode = '', lastAt = 0;
    const flipLabel = () => icon('switchcam') + (facing === 'user' ? 'Use back camera' : 'Use front camera');
    const m = openModal(
      '<div class="modal-head"><h2>Scan groceries</h2><button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      '<div class="scan-view' + (facing === 'user' ? ' mirror' : '') + '"><video id="scanVideo" playsinline muted autoplay></video>' +
        '<div class="scan-frame"><i></i></div></div>' +
      '<div class="scan-status" id="scanStatus">Starting the camera…</div>' +
      '<form class="ask-row scan-result hidden" id="scanResult">' +
        '<input type="text" id="scanName" maxlength="120" autocomplete="off" placeholder="Product name">' +
        '<button type="submit" class="btn primary">Add to list</button></form>' +
      '<div class="modal-foot"><button class="btn" type="button" id="scanFlip">' + flipLabel() + '</button><span class="grow"></span>' +
        '<button class="btn hidden" type="button" id="scanAgain">Skip</button>' +
        '<button class="btn" type="button" data-close>Done</button></div>',
      { cls: 'modal-scan', onClose: () => { closed = true; stop(); } });
    const video = $('#scanVideo', m), result = $('#scanResult', m), nameBox = $('#scanName', m);
    const HINT = 'Hold a barcode up to the camera, about a hand’s length away.';
    const status = (text, cls) => { const el = $('#scanStatus', m); el.textContent = text; el.className = 'scan-status' + (cls ? ' ' + cls : ''); };

    function stop() {
      if (reader) { try { reader.reset(); } catch (e) { /* already stopped */ } reader = null; }
      const stream = video.srcObject;
      if (stream && stream.getTracks) stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    }
    function start() {
      status('Starting the camera…');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status('The camera isn’t available in this browser.', 'bad'); return; }
      loadZXing()
        .then((ZX) => {
          if (closed) return null;
          const hints = new Map();
          hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E]);
          reader = new ZX.BrowserMultiFormatReader(hints, 200);
          return reader.decodeFromConstraints(
            { audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } },
            video, (res) => { if (res) found(res.getText()); });
        })
        .then(() => { if (!closed && !busy) status(HINT); })
        .catch((err) => {
          if (closed) return;
          const n = err && err.name;
          status(n === 'NotAllowedError' || n === 'SecurityError'
            ? 'Camera access is blocked. On the iPad go to Settings → Safari → Camera, choose Allow, then try again.'
            : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'No camera found.' : 'Couldn’t start the camera: ' + ((err && err.message) || err), 'bad');
        });
    }
    function found(code) {
      if (busy || closed) return;
      if (code === lastCode && Date.now() - lastAt < 8000) return; // the same item is still in front of the camera
      busy = true; lastCode = code; lastAt = Date.now();
      if (navigator.vibrate) navigator.vibrate(60);
      status('Found ' + code + '. Looking it up…');
      lookupBarcode(code)
        .then((name) => show(name, name ? 'Found it. Check the name, then add it.' : 'This product isn’t in the database (' + code + '). Type a name for it:', name ? 'ok' : 'warn'))
        .catch(() => show('', 'Couldn’t look it up (no internet?). Type a name for it:', 'warn'));
    }
    function show(name, msg, cls) {
      if (closed) return;
      status(msg, cls);
      result.classList.remove('hidden');
      $('#scanAgain', m).classList.remove('hidden');
      nameBox.value = name;
      if (!name) nameBox.focus();
    }
    function resume(msg) {
      busy = false;
      lastAt = Date.now();
      result.classList.add('hidden');
      $('#scanAgain', m).classList.add('hidden');
      status(msg || HINT);
    }
    result.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameBox.value.trim();
      if (!name) { nameBox.focus(); return; }
      nameBox.blur();
      const added = addGroceryItems([name.charAt(0).toUpperCase() + name.slice(1)]);
      resume(added ? 'Added ' + name + '. Scan the next item, or tap Done.' : name + ' is already on the list. Scan the next item, or tap Done.');
    });
    $('#scanAgain', m).addEventListener('click', () => resume());
    $('#scanFlip', m).addEventListener('click', () => {
      facing = facing === 'user' ? 'environment' : 'user';
      save('hd.scanCam', facing);
      $('#scanFlip', m).innerHTML = flipLabel();
      $('.scan-view', m).classList.toggle('mirror', facing === 'user');
      stop();
      resume('Switching camera…');
      start();
    });
    start();
  }

  function onGroceryTap(id) {
    if (id.indexOf('tmp') === 0) return;
    const g = (data.groceries || []).filter((x) => x.id === id)[0];
    if (!g) return;
    toggleDone('g', id, () => {
      const at = data.groceries.indexOf(g);
      data.groceries = data.groceries.filter((x) => x.id !== id);
      renderGroceries();
      Backend.checkGrocery(id)
        .then((res) => { if (res && res.groceries) { data.groceries = res.groceries; renderGroceries(); } })
        .catch((err) => { restoreAt(data.groceries, g, at); renderGroceries(); toast('Couldn’t update — ' + err.message, 5000); });
    }, renderGroceries);
  }

  /* ──────────────────────────── voice input ──────────────────────────── */

  // Two ways to listen:
  //  • 'live': the browser's own speech recognition (words appear as you talk). iPadOS doesn't allow it in
  //    Home Screen web apps, and in Safari it needs Siri & Dictation turned on.
  //  • 'record': record with the microphone (Home Screen web apps may use it) and let Gemini, via the Apps Script,
  //    work out what was said. This is what the iPad dashboard uses.
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const isStandalone = () => navigator.standalone === true || !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  const canRecord = () => !!(window.isSecureContext && AudioCtx && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  function voiceMode() {
    const live = !!(SpeechRec && window.isSecureContext);
    if (live && !isStandalone() && load('hd.voice', '') !== 'record') return 'live';
    if (canRecord()) return 'record';
    return live ? 'live' : '';
  }
  // The browser refused its speech recognition: record instead from now on (the next tap starts recording).
  function liveRefused(error) {
    if (!/not-allowed/.test(error || '') || !canRecord()) return false;
    save('hd.voice', 'record');
    return true;
  }

  const VOICE_ERR = {
    denied: 'The microphone is blocked. Tap the mic and choose Allow. If the iPad doesn’t ask, turn it on in the iPad’s Settings → Safari → Microphone.',
    'no-mic': 'No microphone was found. Type instead.',
    'no-speech': 'I didn’t hear anything. Tap the mic and try again.',
    silent: 'The microphone isn’t picking up any sound. Close this and try again.',
    tap: 'Tap the mic to talk.',
    unsupported: 'Voice isn’t available here. Type instead.',
  };

  // Records until the speaker pauses, as a small WAV file (16 kHz mono) for Gemini. Call it inside a tap: iPadOS
  // only starts audio then. on: { level(0…1), speech() }. Returns { stop() (finish now), abort(), done }, where
  // done resolves to { data: base64 WAV, secs } or fails with err.code: one of VOICE_ERR's keys, or 'cancelled'.
  function recordVoice(on) {
    on = on || {};
    let ctx = null, stream = null, src = null, proc = null, over = false, watchdog = null, rate = 48000;
    let resolveDone, rejectDone;
    const done = new Promise((res, rej) => { resolveDone = res; rejectDone = rej; });
    const fail = (code) => { const e = new Error(code); e.code = code; return e; };
    const resume = () => { try { const p = ctx.state !== 'running' && ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } };
    const chunks = [];
    let total = 0, noise = 0.004, run = 0, first = -1, last = -1, sound = false;

    function cleanup() {
      clearTimeout(watchdog);
      try { if (proc) { proc.onaudioprocess = null; proc.disconnect(); } if (src) src.disconnect(); } catch (e) { /* gone */ }
      if (stream) stream.getTracks().forEach((t) => t.stop()); // the iPad's mic light goes off
      try { if (ctx && ctx.close) ctx.close().catch(() => {}); } catch (e) { /* closed */ }
    }
    function finish(code, byTap) {
      if (over) return;
      over = true;
      cleanup();
      if (code) { rejectDone(fail(code)); return; }
      let from = 0, to = total;
      if (first >= 0) {
        from = Math.max(0, first - Math.round(0.35 * rate)); // a little before the first word…
        to = Math.min(total, last + Math.round(0.5 * rate)); // …and after the last
      } else if (!byTap || !sound) {
        rejectDone(fail(total ? (sound ? 'no-speech' : 'silent') : byTap ? 'cancelled' : 'no-speech'));
        return;
      }
      if (to - from < 0.4 * rate) { rejectDone(fail(byTap && !total ? 'cancelled' : 'no-speech')); return; }
      resolveDone({ data: wavBase64(chunks, rate, from, to), secs: (to - from) / rate });
    }
    function onAudio(e) {
      if (over) return;
      const x = new Float32Array(e.inputBuffer.getChannelData(0)); // copied: the browser reuses its buffer
      let sum = 0;
      for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
      const rms = Math.sqrt(sum / x.length), at = total;
      chunks.push(x);
      total += x.length;
      if (rms > 0) sound = true;
      // Speech = clearly louder than the room. The room level ("noise") follows quiet moments only.
      const loud = Math.max(0.008, noise * 3);
      if (rms > loud) {
        run++;
        if (first < 0 && run >= 2) { first = at - (run - 1) * x.length; if (on.speech) on.speech(); }
        last = total;
      } else {
        run = 0;
        noise = rms < noise ? noise * 0.6 + rms * 0.4 : noise * 0.95 + rms * 0.05;
      }
      if (on.level) on.level(Math.min(1, rms / (loud * 3)));
      const secs = total / rate;
      if (first >= 0 ? (total - last) / rate > 1.5 || secs > 25 : secs > 8) finish();
    }

    if (!canRecord()) { finish('unsupported'); return { stop() {}, abort() {}, done: done }; }
    try { ctx = new AudioCtx(); rate = ctx.sampleRate; resume(); } catch (e) { finish('unsupported'); }
    if (!over) {
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
        .then((s) => {
          if (over) { s.getTracks().forEach((t) => t.stop()); return; }
          stream = s;
          resume();
          src = ctx.createMediaStreamSource(s);
          proc = ctx.createScriptProcessor(4096, 1, 1);
          proc.onaudioprocess = onAudio;
          src.connect(proc);
          proc.connect(ctx.destination); // silent: nothing is written to the output
          // No sound arriving at all → the iPad didn't let the audio start (it wants a fresh tap)
          watchdog = setTimeout(() => { if (!total) finish('tap'); }, 2500);
        }, (err) => {
          const n = (err && err.name) || '';
          finish(/NotAllowed|Security|Permission/.test(n) ? 'denied' : /NotFound|Overconstrained|NotReadable/.test(n) ? 'no-mic' : 'unsupported');
        });
    }
    return { stop: () => finish('', true), abort: () => finish('cancelled'), done: done };
  }

  // Float samples (the part from…to) → 16 kHz 16-bit mono WAV, base64. Quiet recordings are turned up a little.
  function wavBase64(chunks, rate, from, to) {
    const all = new Float32Array(to - from);
    let pos = 0, o = 0;
    chunks.forEach((c) => {
      const a = Math.max(from - pos, 0), b = Math.min(to - pos, c.length);
      if (b > a) { all.set(c.subarray(a, b), o); o += b - a; }
      pos += c.length;
    });
    const step = rate / 16000, n = Math.floor(all.length / step), pcm = new Float32Array(n);
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * step), b = Math.min(all.length, Math.max(a + 1, Math.floor((i + 1) * step)));
      let s = 0;
      for (let k = a; k < b; k++) s += all[k];
      pcm[i] = s / (b - a);
      peak = Math.max(peak, Math.abs(pcm[i]));
    }
    const gain = peak > 0 ? Math.min(6, 0.9 / peak) : 1;
    const v = new DataView(new ArrayBuffer(44 + n * 2));
    const str = (at, t) => { for (let i = 0; i < t.length; i++) v.setUint8(at + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      const x = Math.max(-1, Math.min(1, pcm[i] * gain));
      v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
    const bytes = new Uint8Array(v.buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  let activeRec = null, transcribing = false;

  // The 🎤 next to the grocery, task and message boxes: fills in the box, then onDone(text).
  function dictate(input, btn, onDone) {
    if (activeRec) { activeRec.stop(); return; }
    const mode = voiceMode();
    if (mode === 'record') { dictateByRecording(input, btn, onDone); return; }
    if (mode !== 'live') {
      input.focus();
      toast('Tap the microphone on the keyboard to dictate', 4000);
      return;
    }
    let heard = '';
    const rec = new SpeechRec();
    rec.lang = LANG;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      heard = t;
      input.value = t;
    };
    rec.onerror = (e) => {
      if (liveRefused(e.error)) toast('Tap the mic again to talk', 4000);
      else if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Microphone not allowed here — use the mic on the keyboard instead', 5000);
      else if (e.error === 'no-speech') toast('Didn’t catch that — try again');
      else if (e.error !== 'aborted') toast('Voice input error (' + e.error + ')');
    };
    rec.onend = () => {
      activeRec = null;
      btn.classList.remove('listening');
      if (heard.trim()) onDone(heard.trim());
    };
    try {
      rec.start();
      activeRec = rec;
      btn.classList.add('listening');
      toast('Listening…', 1800);
    } catch (err) {
      activeRec = null;
      input.focus();
      toast('Voice input unavailable — use the mic on the keyboard', 4000);
    }
  }

  function dictateByRecording(input, btn, onDone) {
    if (transcribing) { toast('Still writing down the last one…'); return; }
    if (isDemo()) { input.focus(); toast('Voice typing works once Google is connected in Settings. For now, use the 🎤 on the keyboard.', 5000); return; }
    const rec = recordVoice({
      level: (l) => {
        if (!btn.isConnected) { rec.abort(); return; } // its pop-up was closed
        btn.style.setProperty('--lvl', l.toFixed(2));
      },
    });
    const ended = () => { if (activeRec === rec) activeRec = null; btn.classList.remove('listening'); btn.style.removeProperty('--lvl'); };
    activeRec = rec;
    btn.classList.add('listening');
    toast('Listening… just stop talking when you’re done', 3000);
    rec.done
      .then((clip) => {
        ended();
        transcribing = true;
        toast('Writing it down…', 20000);
        return api('transcribe', { audio: { mime: 'audio/wav', data: clip.data }, lang: LANG }, null, 45000)
          .then((res) => {
            transcribing = false;
            const text = String((res && res.text) || '').trim();
            if (!text) { toast('Didn’t catch that — try again'); return; }
            toast(text, 1800);
            if (!btn.isConnected) return;
            input.value = text;
            onDone(text);
          }, (err) => {
            transcribing = false;
            const msg = String((err && err.message) || err);
            if (/GEMINI_KEY_MISSING/.test(msg)) toast('Voice typing uses Gemini, which isn’t set up yet (see README → Ask Gemini). For now, use the 🎤 on the keyboard.', 7000);
            else if (/Unknown action/.test(msg)) toast('For voice typing, paste the newest Code.gs into Apps Script and deploy a new version (see README).', 7000);
            else toast('Voice typing didn’t work — ' + msg, 6000);
          });
      }, (err) => {
        ended();
        const code = err && err.code;
        if (code === 'cancelled') return;
        if (code === 'no-speech') toast('Didn’t catch that — try again');
        else toast(VOICE_ERR[code] || 'Voice input error (' + ((err && err.message) || err) + ')', 6000);
      });
  }

  /* ──────────────────────────── lunches ──────────────────────────── */

  let lunchOffset = 0;
  let lunchNavAt = 0;

  function mondayOf(d) {
    const x = startOfDay(d), dow = x.getDay();
    return addDays(x, dow === 0 ? -6 : 1 - dow);
  }
  // Mon–Fri shows this week; on the weekend, jump to the coming week.
  function defaultWeekStart() {
    const t = startOfDay(new Date()), dow = t.getDay();
    return dow === 0 || dow === 6 ? addDays(mondayOf(t), 7) : mondayOf(t);
  }
  const lunchWeekStart = () => addDays(defaultWeekStart(), lunchOffset * 7);

  function weekLabel(mon) {
    const diff = Math.round((mon - mondayOf(new Date())) / (7 * DAY));
    if (diff === 0) return 'This week';
    if (diff === 1) return 'Next week';
    if (diff === -1) return 'Last week';
    return 'Week of ' + MON[mon.getMonth()] + ' ' + mon.getDate();
  }
  function rangeLabel(mon) {
    const fri = addDays(mon, 4);
    return MON[mon.getMonth()] + ' ' + mon.getDate() + ' – ' + (fri.getMonth() !== mon.getMonth() ? MON[fri.getMonth()] + ' ' : '') + fri.getDate();
  }
  const lunchTitle = () => { const n = (S.childName || '').trim(); return n ? n + '’s lunches' : 'School lunches'; };

  function renderLunch() {
    $('#lunchTitle').textContent = lunchTitle();
    const mon = lunchWeekStart();
    const today = ymd(new Date());
    setHTML($('#lunchWeek'), '<b>' + weekLabel(mon) + '</b> · ' + rangeLabel(mon));
    let html = data.errors.lunches ? cardError(data.errors.lunches) : '';
    html += '<ul class="ld-list">';
    for (let i = 0; i < 5; i++) {
      const d = addDays(mon, i), k = ymd(d), v = (data.lunches || {})[k];
      html += '<li class="ld' + (k === today ? ' is-today' : '') + (k < today ? ' past' : '') + '" data-date="' + k + '">' +
        '<span class="ld-day"><span class="ld-dow">' + DOW[d.getDay()] + '</span><span class="ld-num">' + d.getDate() + '</span></span>' +
        '<span class="ld-order' + (v ? '' : ' empty') + '">' + esc(v || 'Tap to add') + '</span></li>';
    }
    if (setHTML($('#lunchBody'), html + '</ul>')) showTodayLunch();
  }

  // On short screens the lunch card scrolls: make sure today's row is the one you see.
  // Scrolls the card itself (never the page), and only when the card was redrawn or resized.
  function showTodayLunch() {
    const body = $('#lunchBody'), row = body && $('.is-today', body);
    if (!row || body.scrollHeight <= body.clientHeight + 1) return;
    const b = body.getBoundingClientRect(), r = row.getBoundingClientRect();
    const fade = parseFloat(getComputedStyle(document.documentElement).fontSize) * .9 || 15; // the card's faded bottom edge
    if (r.top < b.top) body.scrollTop -= b.top - r.top;
    else if (r.bottom > b.bottom - fade) body.scrollTop += r.bottom - (b.bottom - fade);
  }

  function lunchSuggestions() {
    const counts = {};
    Object.keys(data.lunches || {}).forEach((k) => {
      const v = data.lunches[k];
      if (v) counts[v] = (counts[v] || 0) + 1;
    });
    const list = Object.keys(counts).sort((a, b) => (counts[b] - counts[a]) || a.localeCompare(b)).slice(0, 10);
    ['Home lunch', 'No school'].forEach((s) => { if (list.indexOf(s) < 0) list.push(s); });
    return list;
  }

  function openLunchEditor(focusDate) {
    const mon = lunchWeekStart();
    let rows = '';
    for (let i = 0; i < 5; i++) {
      const d = addDays(mon, i), k = ymd(d);
      rows += '<label class="le-row" data-row="' + k + '">' +
        '<span class="le-day">' + DOW_LONG[d.getDay()] + '<small>' + MON[d.getMonth()] + ' ' + d.getDate() + '</small></span>' +
        '<input type="text" data-date="' + k + '" value="' + esc((data.lunches || {})[k] || '') + '" placeholder="—" maxlength="120" autocomplete="off"></label>';
    }
    const chips = lunchSuggestions().map((s) => '<button type="button" class="chip" data-chip="' + esc(s) + '">' + esc(s) + '</button>').join('');
    const m = openModal(
      '<div class="modal-head"><h2>' + esc(lunchTitle()) + '</h2><span class="modal-sub">' + weekLabel(mon) + ' · ' + rangeLabel(mon) + '</span>' +
      '<button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      '<div class="le-rows">' + rows + '</div>' +
      '<div class="chips-label">Quick picks — tap a day, then a pick</div><div class="chips">' + chips + '</div>' +
      '<div class="modal-foot"><button class="btn" type="button" data-clear>Clear week</button><span class="grow"></span>' +
      '<button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" data-save>Save</button></div>');

    const inputs = $$('input[data-date]', m);
    let sel = null;
    const select = (inp) => {
      sel = inp;
      $$('.le-row', m).forEach((r) => r.classList.toggle('sel', !!inp && r.getAttribute('data-row') === inp.getAttribute('data-date')));
    };
    inputs.forEach((inp, i) => {
      inp.addEventListener('focus', () => select(inp));
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else inp.blur(); }
      });
    });
    select(inputs.filter((x) => x.getAttribute('data-date') === focusDate)[0] || inputs.filter((x) => !x.value)[0] || inputs[0]);

    m.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chip]');
      if (chip) {
        const target = sel || inputs[0];
        target.value = chip.getAttribute('data-chip');
        const idx = inputs.indexOf(target);
        select(inputs.slice(idx + 1).filter((x) => !x.value)[0] || inputs[idx + 1] || target);
        return;
      }
      if (e.target.closest('[data-clear]')) { inputs.forEach((x) => { x.value = ''; }); select(inputs[0]); return; }
      if (e.target.closest('[data-save]')) {
        const map = {};
        inputs.forEach((x) => { map[x.getAttribute('data-date')] = x.value.trim(); });
        closeModal();
        saveLunches(map);
      }
    });
  }

  function saveLunches(map) {
    const before = Object.assign({}, data.lunches);
    Object.keys(map).forEach((k) => { if (map[k]) data.lunches[k] = map[k]; else delete data.lunches[k]; });
    renderLunch();
    Backend.setLunches(map)
      .then((res) => { if (res && res.lunches) { data.lunches = res.lunches; renderLunch(); } toast('Lunches saved'); })
      .catch((err) => { data.lunches = before; renderLunch(); toast('Couldn’t save lunches — ' + err.message, 5000); });
  }

  /* ──────────────────────────── messages ──────────────────────────── */

  // Names from Settings ("Sam, Alex"): the "For" buttons and the coloured name tags.
  const msgNames = () => String(S.msgNames || '').split(/,|&|\band\b/i).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  const NAME_COLORS = ['#ff9f6b', '#6cb4ff', '#c29bff', '#5fd39b', '#f5c04f', '#ff8b9b'];
  function nameColor(name) {
    let i = msgNames().map((n) => n.toLowerCase()).indexOf(name.toLowerCase());
    if (i < 0) { i = 0; for (let k = 0; k < name.length; k++) i = (i * 31 + name.charCodeAt(k)) >>> 0; }
    return NAME_COLORS[i % NAME_COLORS.length];
  }
  // "Alex: piano at 4" → { to: "Alex", text: "piano at 4" }. Only names from Settings count, so "Note: …" stays as text.
  function splitRecipient(text) {
    const m = /^\s*([^:]{1,24}):\s*([\s\S]+)$/.exec(text || '');
    if (m) {
      const who = m[1].trim().toLowerCase();
      const known = msgNames().filter((n) => n.toLowerCase() === who)[0];
      if (known) return { to: known, text: m[2] };
    }
    return { to: '', text: text || '' };
  }
  function timeAgo(iso) {
    const t = iso ? new Date(iso) : null;
    if (!t || isNaN(t)) return '';
    const mins = Math.round((Date.now() - t) / 6e4);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + ' min ago';
    const days = Math.round((startOfDay(new Date()) - startOfDay(t)) / DAY);
    if (days <= 0) return Math.round(mins / 60) + ' h ago';
    if (days === 1) return 'yesterday';
    if (days < 7) return DOW_LONG[t.getDay()];
    return MON[t.getMonth()] + ' ' + t.getDate();
  }
  function forDay(due) {
    if (!due) return '';
    const d = parseYmd(due), diff = Math.round((d - startOfDay(new Date())) / DAY);
    if (diff < 0) return '';
    if (diff === 0) return 'for today';
    if (diff === 1) return 'for tomorrow';
    return 'for ' + (diff < 7 ? DOW_LONG[d.getDay()] : MON[d.getMonth()] + ' ' + d.getDate());
  }
  const msgTitle = () => (S.msgTitle || '').trim() || 'Messages';

  function renderMessages() {
    $('#msgTitle').textContent = msgTitle();
    const items = data.messages || [];
    let html = data.errors.messages ? cardError(data.errors.messages) : '';
    if (data.loaded && !isDemo() && !data.messagesSupported) {
      html += '<div class="empty">To use Messages, paste the newest Code.gs into Apps Script and deploy a new version (see README).</div>';
    } else if (!items.length) {
      html += data.loaded ? '<div class="empty">No messages. Tap + to leave one, or add one to the Messages list in Google Tasks.</div>' : '';
    } else {
      html += '<ul class="msg-list">' + items.map((x) => {
        const r = splitRecipient(x.text);
        const meta = [forDay(x.due), timeAgo(x.updated)].filter(Boolean).join(' · ');
        return '<li class="msg' + (pending.m[x.id] ? ' done' : '') + (x.saving ? ' saving' : '') + '" data-mid="' + esc(x.id) + '">' +
          (r.to ? '<span class="msg-to" style="--n:' + nameColor(r.to) + '">' + esc(r.to) + '</span>' : '') +
          '<span class="msg-text">' + esc(r.text) + '</span>' +
          (x.notes ? '<span class="msg-notes">' + esc(x.notes) + '</span>' : '') +
          (meta ? '<span class="msg-meta">' + esc(meta) + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    setHTML($('#msgBody'), html);
  }

  function onMessageTap(id) {
    if (id.indexOf('tmp') === 0) return;
    const x = (data.messages || []).filter((y) => y.id === id)[0];
    if (!x) return;
    toggleDone('m', id, () => {
      const at = data.messages.indexOf(x);
      data.messages = data.messages.filter((y) => y.id !== id);
      renderMessages();
      Backend.doneMessage(id)
        .then((res) => { if (res && res.messages) { data.messages = res.messages; renderMessages(); } })
        .catch((err) => { restoreAt(data.messages, x, at); renderMessages(); toast('Couldn’t clear message — ' + err.message, 5000); });
    }, renderMessages);
  }

  function addMessageText(text) {
    const temp = { id: 'tmp' + Date.now(), text: text, updated: new Date().toISOString(), saving: true };
    data.messages = [temp].concat(data.messages || []);
    renderMessages();
    Backend.addMessage(text)
      .then((res) => {
        data.messages = res && res.messages ? res.messages : data.messages.map((y) => (y === temp ? { id: y.id, text: y.text, updated: y.updated } : y));
        renderMessages();
        toast('Message posted');
      })
      .catch((err) => {
        data.messages = data.messages.filter((y) => y !== temp);
        renderMessages();
        toast('Couldn’t post — ' + err.message, 5000);
      });
  }

  function openMessageComposer() {
    const names = msgNames();
    const m = openModal(
      '<div class="modal-head"><h2>New message</h2><button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      (names.length
        ? '<div class="chips-label">For</div><div class="chips">' + ['Everyone'].concat(names).map((n, i) =>
            '<button type="button" class="chip' + (i === 0 ? ' on' : '') + '" data-to="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div>'
        : '') +
      '<form class="ask-row msg-compose" data-msg><input type="text" id="msgText" placeholder="Write a message…" maxlength="300" autocomplete="off">' +
      '<button type="button" class="round-btn mic" id="msgMic" aria-label="Say the message">' + icon('mic') + '</button></form>' +
      '<div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" data-send>Post message</button></div>',
      { cls: 'modal-msg' });
    const input = $('#msgText', m);
    let to = 'Everyone';
    const send = () => {
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      closeModal();
      addMessageText((to !== 'Everyone' ? to + ': ' : '') + text);
    };
    m.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-to]');
      if (chip) { to = chip.getAttribute('data-to'); $$('[data-to]', m).forEach((c) => c.classList.toggle('on', c === chip)); return; }
      if (e.target.closest('[data-send]')) send();
    });
    $('[data-msg]', m).addEventListener('submit', (e) => { e.preventDefault(); send(); });
    $('#msgMic', m).addEventListener('click', () => dictate(input, $('#msgMic', m), () => {}));
    input.focus();
  }

  /* ──────────────────────────── Ask Gemini (voice-first pop-up) ──────────────────────────── */

  // Google doesn't let gemini.google.com be shown inside another page, so the pop-up talks to
  // Gemini itself, through your Apps Script (which holds the API key).
  const GEMINI_WEB = 'https://gemini.google.com/app';
  let aiChat = [];   // this conversation: [{ role: 'user' | 'model', text }]
  let aiChatAt = 0;  // when it was last used (a fresh one starts after 15 idle minutes)

  // What Gemini may do on the dashboard. Kept short: older Apps Scripts only pass on the first 500 characters.
  const AI_ACTIONS = 'You can act on the dashboard: to add to the grocery list, end your answer with [[ADD_GROCERIES: item; item]]; ' +
    'to start a kitchen timer, end it with [[START_TIMER: seconds | label]]. Only do this when asked, or when the person says yes to your offer. ' +
    'Say in words what you did; never mention the brackets.';

  function aiContext() {
    const now = new Date();
    let ctx = 'It is ' + DOW_LONG[now.getDay()] + ', ' + MON_LONG[now.getMonth()] + ' ' + now.getDate() + ', ' + now.getFullYear() +
      ', ' + fmtTimeStr(now) + '.' + (S.place ? ' The family lives in or near ' + S.place + '.' : '') +
      ' Use ' + (S.units === 'F' ? 'US units and °F.' : 'metric units and °C.') + ' ' + AI_ACTIONS;
    const snap = S.aiShare ? dashSnapshot() : '';
    if (snap) ctx += '\n\nThe family dashboard shows this right now (read-only; use it when it helps, don’t recite it unprompted):\n' + snap;
    return ctx;
  }

  // A compact, plain-text summary of the dashboard for Gemini (Settings → Ask Gemini → Share dashboard info).
  function dashSnapshot() {
    const now = new Date(), today = startOfDay(now), r = Math.round, out = [];
    const clean = (v, n) => String(v == null ? '' : v).replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n || 100);
    const day = (d) => {
      const diff = Math.round((startOfDay(d) - today) / DAY);
      return DOW[d.getDay()] + ' ' + MON[d.getMonth()] + ' ' + d.getDate() + (diff === 0 ? ' (today)' : diff === 1 ? ' (tomorrow)' : '');
    };

    const w = weather;
    if (w && !w.sample && w.current) {
      const c = w.current, d = w.daily || [];
      out.push('Weather' + (S.place ? ' in ' + clean(S.place.split(',')[0], 40) : '') + ': now ' + r(c.temp) + '° (feels like ' + r(c.feels) + '°), ' +
        (WMO[c.code] || '').toLowerCase() + (d[0] ? '; today high ' + r(d[0].max) + '°, low ' + r(d[0].min) + '°' + (d[0].pp >= 20 ? ', ' + d[0].pp + '% chance of rain or snow' : '') : '') + '.');
      const next = d.slice(1, 4).map((x) => day(x.date) + ' ' + r(x.max) + '°/' + r(x.min) + '° ' + (WMO[x.code] || '').toLowerCase() + (x.pp >= 30 ? ' (' + x.pp + '%)' : ''));
      if (next.length) out.push('Next days: ' + next.join('; ') + '.');
    }

    if (data.loaded || (data.events || []).length) {
      const evs = (data.events || []).map((ev) => ({ ev: ev, r: evRange(ev) })).filter((x) => x.r.e > now)
        .sort((a, b) => a.r.s - b.r.s).slice(0, 30);
      out.push('Calendar, next ' + S.calendarDays + ' days:' + (evs.length ? '' : ' nothing scheduled.'));
      evs.forEach((x) => {
        const ev = x.ev, s = x.r.s, e = x.r.e;
        const when = ev.allDay
          ? day(s) + (e - s > DAY ? ' to ' + day(addDays(e, -1)) : '') + ', all day'
          : day(s) + ' ' + fmtTimeStr(s) + '–' + (ymd(s) === ymd(e) ? '' : day(e) + ' ') + fmtTimeStr(e);
        out.push('- ' + when + ': ' + clean(ev.title) + (ev.calendar ? ' [' + clean(ev.calendar, 40) + ']' : '') +
          (ev.location ? ' at ' + clean(String(ev.location).split('\n')[0], 60) : ''));
      });
    }

    const tasks = (data.tasks || []).filter((t) => !pending.t[t.id]);
    if (data.loaded || tasks.length) {
      out.push('Open tasks:' + (tasks.length ? '' : ' none.'));
      const multi = (data.taskLists || []).length > 1;
      tasks.slice(0, 25).forEach((t) => out.push('- ' + clean(t.title) + (t.due ? ' (due ' + day(parseYmd(t.due)) + ')' : '') + (multi && t.list ? ' [' + clean(t.list, 30) + ']' : '')));
    }

    const groc = (data.groceries || []).filter((g) => !pending.g[g.id]).map((g) => clean(g.title, 60));
    if (data.loaded || groc.length) out.push('Grocery list: ' + (groc.length ? groc.slice(0, 60).join(', ') : 'empty') + '.');

    const mon = defaultWeekStart(), lunches = [];
    for (let i = 0; i < 5; i++) {
      const d = addDays(mon, i), v = (data.lunches || {})[ymd(d)];
      lunches.push(day(d) + ': ' + (v ? clean(v, 60) : 'nothing entered'));
    }
    out.push(lunchTitle() + ' (school lunch orders): ' + lunches.join('; ') + '.');

    const msgs = (data.messages || []).filter((x) => !pending.m[x.id]);
    if (msgs.length) {
      out.push('Messages on the board:');
      msgs.slice(0, 15).forEach((x) => {
        const rr = splitRecipient(x.text);
        out.push('- ' + (rr.to ? 'For ' + clean(rr.to, 30) + ': ' : '') + clean(rr.text, 160) + (x.notes ? ' (' + clean(x.notes, 120) + ')' : '') +
          (x.updated ? ' — posted ' + timeAgo(x.updated) : ''));
      });
    }
    return out.join('\n').slice(0, 7000);
  }

  // Gemini's [[ADD_GROCERIES: …]] / [[START_TIMER: …]] instructions → { text without them, actions }
  const AI_ACTION_RE = /\[\[\s*(ADD_GROCERIES|START_TIMER)\s*:?\s*([^\]]*)\]\]/gi;
  function takeActions(answer) {
    const acts = [];
    const text = String(answer).replace(AI_ACTION_RE, (all, kind, arg) => { acts.push({ kind: kind.toUpperCase(), arg: arg.trim() }); return ''; })
      .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { text: text, acts: acts };
  }
  // Does what Gemini asked for; returns a short note for each thing done.
  function runActions(acts) {
    const notes = [];
    acts.forEach((a) => {
      if (a.kind === 'ADD_GROCERIES') {
        const items = a.arg.split(/\s*[;\n]\s*/).map((t) => t.replace(/^[-•*\s]+/, '').replace(/[.!]+$/, '').trim().slice(0, 80))
          .filter(Boolean).map((t) => t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 25);
        if (!items.length) return;
        const added = addGroceryItems(items);
        notes.push(added ? 'Added to the grocery list: ' + listJoin(items) : listJoin(items) + (items.length > 1 ? ' are' : ' is') + ' already on the grocery list');
      } else if (a.kind === 'START_TIMER') {
        const mm = /^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds)?\s*(?:\|\s*([\s\S]*))?$/i.exec(a.arg);
        const secs = mm ? parseFloat(mm[1]) : NaN;
        if (!(secs >= 1 && secs <= 24 * 3600)) return;
        const label = mm[2] ? mm[2].replace(/\s+/g, ' ').trim().slice(0, 40) : '';
        startTimer(secs * 1000, label);
        notes.push('Timer started: ' + (label ? label + ', ' : '') + fmtLength(secs * 1000));
      }
    });
    return notes;
  }

  // clip: a recorded question ({ data }) — then messages is the conversation before it, and the answer
  // comes back with what Gemini heard: { answer, heard }
  function askGemini(messages, clip) {
    if (isDemo()) {
      return new Promise((resolve) => setTimeout(() => resolve(Object.assign({
        answer: 'This is a **demo** answer. Connect Google in Settings and add a Gemini key to your Apps Script, and I’ll answer for real.',
      }, clip ? { heard: '(your spoken question)' } : {})), 600));
    }
    // the conversation as Gemini wrote it (with its [[…]] instructions), so it knows what it already did
    const sent = messages.map((x) => ({ role: x.role, text: x.raw || x.text }));
    const p = { messages: sent, context: aiContext() };
    if (clip) { p.audio = { mime: 'audio/wav', data: clip.data }; p.lang = LANG; }
    return api('askGemini', p, null, 55000); // Gemini can be slow when busy
  }

  // A little Markdown (bold, italics, code, lists, headings) → safe HTML.
  function mdToHtml(md) {
    const inline = (t) => t
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\w)/g, '$1<i>$2</i>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
    let html = '', list = '';
    esc(md).split('\n').forEach((line) => {
      const item = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
      if (item) {
        const tag = item[1] ? 'ol' : 'ul';
        if (list !== tag) { if (list) html += '</' + list + '>'; html += '<' + tag + '>'; list = tag; }
        html += '<li>' + inline(item[2]) + '</li>';
        return;
      }
      if (list) { html += '</' + list + '>'; list = ''; }
      const head = /^#{1,6}\s+(.*)$/.exec(line);
      if (head) html += '<p><b>' + inline(head[1]) + '</b></p>';
      else if (line.trim()) html += '<p>' + inline(line) + '</p>';
    });
    return html + (list ? '</' + list + '>' : '');
  }
  const mdToSpeech = (md) => String(md).replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '').replace(/[*_`#>]+/g, '').replace(/[ \t]+/g, ' ').trim();

  let aiVoice = null;
  function pickVoice() {
    if (aiVoice || !window.speechSynthesis) return aiVoice;
    const norm = (l) => String(l || '').replace('_', '-').toLowerCase();
    const lang = norm(LANG), voices = speechSynthesis.getVoices().filter((v) => norm(v.lang).indexOf(lang.slice(0, 2)) === 0);
    aiVoice = voices.filter((v) => norm(v.lang) === lang && /enhanced|premium|siri/i.test(v.name))[0] ||
      voices.filter((v) => norm(v.lang) === lang)[0] || voices[0] || null;
    return aiVoice;
  }
  // on: { start, end, blocked } — blocked() runs if the iPad won't let the page talk yet (it needs a tap first)
  function speak(text, on) {
    on = on || {};
    if (!S.aiSpeak || !window.speechSynthesis) { if (on.end) on.end(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(mdToSpeech(text).slice(0, 2000));
    u.lang = LANG;
    const v = pickVoice();
    if (v) u.voice = v;
    let started = false, over = false;
    const blocked = () => { if (!started && !over && on.blocked) { over = true; on.blocked(); } };
    u.onstart = () => { started = true; speechUnlocked = true; if (on.start) on.start(); };
    u.onend = () => { started = true; over = true; if (on.end) on.end(); };
    u.onerror = (e) => {
      if (!started && e && /not-allowed/.test(e.error || '')) { blocked(); return; }
      over = true; if (on.end) on.end();
    };
    speechSynthesis.speak(u);
    if (!speechUnlocked && on.blocked) setTimeout(blocked, 2500);
  }
  const stopSpeaking = () => { if (window.speechSynthesis) speechSynthesis.cancel(); };

  const GEMINI_SETUP =
    '<b>Gemini isn’t connected yet.</b> To turn it on (about 2 minutes, on a computer):' +
    '<ol><li>Get a free API key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>.</li>' +
    '<li>In script.google.com, open your Home Dashboard project → ⚙️ <b>Project Settings</b> → <b>Script Properties</b> → <b>Add script property</b>. ' +
    'Property: <code>GEMINI_API_KEY</code>, value: your key. Save.</li>' +
    '<li>Paste the newest <code>Code.gs</code>, run <b>testGemini</b> once and allow the new permission, then ' +
    '<b>Deploy → Manage deployments → ✏️ → New version</b>.</li></ol>' +
    'Until then, you can use the <a href="' + GEMINI_WEB + '" target="_blank" rel="noopener">Gemini website</a>.';

  function openGemini() {
    // No silent "unlock" utterance here: this tap also turns the mic on, and speaking (even silently) takes over the
    // iPad's audio for a moment and can cut the mic off. Speech gets unlocked by ordinary taps instead (see onAnyTap).
    if (Date.now() - aiChatAt > 15 * 60e3) aiChat = [];
    let rec = null, closed = false, busy = false;
    const m = openModal(
      '<div class="modal-head"><h2 class="ai-title">' + icon('sparkle') + 'Gemini</h2><span class="grow"></span>' +
        '<button class="icon-btn" type="button" id="aiSpeakBtn"></button>' +
        '<button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      '<div class="ai-chat" id="aiChat"></div>' +
      '<div class="ai-status" id="aiStatus"></div>' +
      '<form class="ai-ask" id="aiForm"><input type="text" id="aiText" placeholder="Ask anything…" autocomplete="off" enterkeyhint="send">' +
        '<button type="button" class="ai-mic" id="aiMic" aria-label="Speak your question">' + icon('mic') + '</button></form>' +
      '<div class="ai-foot"><a href="' + GEMINI_WEB + '" target="_blank" rel="noopener">Open the Gemini website' + icon('external') + '</a>' +
        '<button type="button" class="link-btn" id="aiNew">New conversation</button></div>',
      { cls: 'modal-gemini', onClose: () => { closed = true; if (rec) { try { rec.abort(); } catch (e) { /* ended */ } } stopSpeaking(); } });
    const input = $('#aiText', m), mic = $('#aiMic', m), speakBtn = $('#aiSpeakBtn', m);
    const setStatus = (text, cls) => { const el = $('#aiStatus', m); el.textContent = text || ''; el.className = 'ai-status' + (cls ? ' ' + cls : ''); };
    const paintSpeaker = () => {
      speakBtn.innerHTML = icon(S.aiSpeak ? 'volume' : 'mute');
      speakBtn.setAttribute('aria-label', S.aiSpeak ? 'Answers are read aloud (tap to stop)' : 'Answers are not read aloud (tap to turn on)');
    };

    function render(pending, extra) {
      let html = aiChat.length ? '' : '<div class="ai-empty">' + icon('sparkle') + '<p>Ask me anything. Tap the mic and talk.</p>' +
        '<p class="hint">For example: “What can I make with chicken, rice and broccoli?” or “How long should I boil an egg?”</p></div>';
      html += aiChat.map((x) => (x.role === 'user'
        ? '<div class="ai-msg you' + (x.voice ? ' voice' : '') + '">' + (x.voice ? icon('mic') : '') +
          (x.text ? esc(x.text) : '<span class="ai-heard" aria-label="Gemini is listening to your question"><i></i><i></i><i></i></span>') + '</div>'
        : '<div class="ai-msg gem">' + mdToHtml(x.text) +
          (x.done || []).map((n) => '<div class="ai-done">' + icon('tick') + esc(n) + '</div>').join('') + '</div>')).join('');
      if (pending) html += '<div class="ai-msg gem typing" aria-label="Gemini is thinking"><i></i><i></i><i></i></div>';
      if (extra) html += '<div class="ai-msg err">' + extra + '</div>';
      const box = $('#aiChat', m);
      box.innerHTML = html;
      box.scrollTop = box.scrollHeight;
    }

    // clip: a recorded question (see recordVoice) instead of typed text
    function send(text, clip) {
      text = clip ? '' : String(text || '').trim();
      if ((!text && !clip) || busy || closed) return;
      busy = true;
      input.value = '';
      const q = { role: 'user', text: text, voice: !!clip };
      const before = aiChat.slice(-11);
      aiChat.push(q);
      aiChatAt = Date.now();
      render(true);
      setStatus('Thinking…', 'live');
      askGemini(clip ? before : aiChat.slice(-12), clip)
        .then((res) => {
          if (clip && typeof (res && res.heard) !== 'string') throw new Error('NEW_CODE'); // an older Code.gs
          busy = false;
          const raw = String((res && res.answer) || '').trim();
          if (clip) {
            q.text = res.heard.trim();
            if (!q.text && !raw) {
              if (aiChat.indexOf(q) >= 0) aiChat.splice(aiChat.indexOf(q), 1);
              if (closed) return;
              render();
              setStatus(VOICE_ERR['no-speech']);
              return;
            }
            if (!q.text) q.text = '(spoken question)';
          }
          const got = takeActions(raw);
          const done = runActions(got.acts); // even if the pop-up was closed meanwhile: it was asked for
          const answer = got.text || (done.length ? 'Done.' : 'Sorry, I don’t have an answer for that.');
          aiChat.push({ role: 'model', text: answer, raw: raw || answer, done: done });
          aiChatAt = Date.now();
          if (closed) return;
          render();
          sayAnswer(answer);
        })
        .catch((err) => {
          busy = false;
          const at = aiChat.indexOf(q);
          if (at >= 0) aiChat.splice(at, 1); // a typed question goes back in the box so it can be asked again
          if (closed) return;
          input.value = text;
          const msg = String((err && err.message) || err);
          render(false, /GEMINI_KEY_MISSING/.test(msg) ? GEMINI_SETUP
            : /Unknown action/.test(msg) ? 'To use Gemini here, paste the newest <code>Code.gs</code> into Apps Script and deploy a new version (see README → “Ask Gemini”).'
            : clip && /NEW_CODE|Nothing to ask/.test(msg) ? 'To talk to Gemini from the Home Screen app, paste the newest <code>Code.gs</code> into Apps Script and deploy a new version (see README → “Ask Gemini”). Until then, type your question.'
            : 'Gemini didn’t answer: ' + esc(msg) + (clip ? '. Tap the mic to try again.' : '. Tap the mic or send to try again.'));
          setStatus('');
        });
    }

    const speaking = () => /^Speaking/.test($('#aiStatus', m).textContent);
    function sayAnswer(answer) {
      if (S.aiSpeak && window.speechSynthesis) setStatus('Speaking… tap the speaker to stop.', 'live'); else setStatus('');
      speak(answer, {
        start: () => { if (!closed && !speaking()) setStatus('Speaking… tap the speaker to stop.', 'live'); },
        end: () => { if (!closed && speaking()) setStatus(''); },
        // the iPad hasn't been tapped since the page loaded (other than the mic), so it can't talk yet
        blocked: () => {
          if (closed) return;
          const el = $('#aiStatus', m);
          el.className = 'ai-status';
          el.innerHTML = '<button type="button" class="link-btn" id="aiHear">' + icon('volume') + 'Tap to hear the answer</button>';
          $('#aiHear', m).addEventListener('click', () => sayAnswer(answer));
        },
      });
    }

    function listen() {
      stopSpeaking();
      if (rec) { // tap again: stop listening and send what was heard
        const recorded = !!rec.done;
        rec.stop();
        if (recorded) unlockSpeech(); // the mic is off now, so this tap can let the answer be read aloud
        return;
      }
      if (busy) return;
      const mode = voiceMode();
      if (mode === 'record') { record(); return; }
      if (mode !== 'live') {
        setStatus('Tap the box below, then the 🎤 on the keyboard, to speak.');
        input.focus();
        return;
      }
      let heard = '';
      const r = new SpeechRec();
      r.lang = LANG;
      r.interimResults = true;
      r.continuous = false;
      r.maxAlternatives = 1;
      r.onresult = (e) => {
        let t = '';
        for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
        heard = t;
        input.value = t;
      };
      r.onerror = (e) => {
        if (liveRefused(e.error)) setStatus(VOICE_ERR.tap); // records instead from now on
        else if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setStatus('The microphone isn’t available here. Tap the box below and use the 🎤 on the keyboard.', 'bad');
        else if (e.error === 'no-speech') setStatus('I didn’t hear anything. Tap the mic and try again.');
        else if (e.error !== 'aborted') setStatus('Voice input error (' + e.error + ').', 'bad');
      };
      r.onend = () => {
        rec = null;
        mic.classList.remove('listening');
        if (closed) return;
        if (heard.trim()) send(heard);
        else if (/^Listening/.test($('#aiStatus', m).textContent)) setStatus('');
      };
      try {
        r.start();
        rec = r;
        mic.classList.add('listening');
        setStatus('Listening… just stop talking when you’re done.', 'live');
      } catch (err) {
        setStatus('Voice input isn’t available. Type your question instead.', 'bad');
      }
    }

    // Home Screen app: record the question; Gemini listens to it and says what it heard along with the answer
    function record() {
      const r = recordVoice({ level: (l) => mic.style.setProperty('--lvl', l.toFixed(2)) });
      const ended = () => { if (rec === r) rec = null; mic.classList.remove('listening'); mic.style.removeProperty('--lvl'); };
      rec = r;
      mic.classList.add('listening');
      setStatus('Listening… just stop talking when you’re done.', 'live');
      r.done.then((clip) => {
        ended();
        if (!closed) send('', clip);
      }, (err) => {
        ended();
        if (closed) return;
        const code = err && err.code;
        if (code === 'cancelled') { if (/^Listening/.test($('#aiStatus', m).textContent)) setStatus(''); return; }
        setStatus(VOICE_ERR[code] || 'Voice input error (' + ((err && err.message) || err) + ').', code === 'no-speech' || code === 'tap' ? '' : 'bad');
        if (code === 'no-mic' || code === 'unsupported') input.focus();
      });
    }

    mic.addEventListener('click', listen);
    $('#aiForm', m).addEventListener('submit', (e) => { e.preventDefault(); stopSpeaking(); send(input.value); });
    speakBtn.addEventListener('click', () => {
      S.aiSpeak = !S.aiSpeak;
      saveSettings();
      if (!S.aiSpeak) { stopSpeaking(); if (/^Speaking/.test($('#aiStatus', m).textContent)) setStatus(''); }
      paintSpeaker();
    });
    $('#aiNew', m).addEventListener('click', () => { stopSpeaking(); aiChat = []; render(); setStatus(''); });

    paintSpeaker();
    render();
    listen(); // voice first: start listening straight away (we're still inside the tap that opened this)
  }

  /* ──────────────────────────── speech unlock ──────────────────────────── */

  // iPadOS only lets a page talk after a tap. Saying nothing (silently) once, inside a tap, unlocks it for later
  // answers and timer alarms. That's done on ordinary taps — never on one that turns a microphone on.
  let speechUnlocked = false;
  function unlockSpeech() {
    if (speechUnlocked || !window.speechSynthesis) return;
    speechUnlocked = true;
    try { const hush = new SpeechSynthesisUtterance(' '); hush.volume = 0; speechSynthesis.speak(hush); } catch (e) { /* no speech */ }
  }
  const MIC_TAPS = '#aiBtn, #aiMic, #micBtn, #taskMic, #msgMic';
  function onAnyTap(e) {
    const t = e.target;
    if (t && t.closest && t.closest(MIC_TAPS)) return;
    unlockSpeech();
    // a timer started by Gemini, or restored after a reload, can only beep once the iPad has been touched
    if (timers.length && (!audioCtx || audioCtx.state === 'suspended')) unlockAudio();
  }

  /* ──────────────────────────── kitchen timers ──────────────────────────── */

  // Each timer: { id, label, total (ms), end (time it rings; null while paused), left (ms left while paused), done }
  let timers = load('hd.timers', []) || [];
  let timersModal = null;
  let alarmBeeper = null, alarmStopAt = 0, alarmId = null;
  const saveTimers = () => save('hd.timers', timers);
  const timeLeft = (t) => (t.done ? 0 : t.end ? Math.max(0, t.end - Date.now()) : t.left);
  function fmtLeft(ms) {
    const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? h + ':' + pad(m) + ':' + pad(sec) : m + ':' + pad(sec);
  }
  function fmtLength(ms) {
    const s = Math.round(ms / 1000), m = Math.floor(s / 60), sec = s % 60;
    if (!m) return sec + ' sec';
    return m + ' min' + (sec ? ' ' + sec + ' sec' : '');
  }

  // Sound: iPadOS only allows it after a tap, so this runs inside the taps that start timers.
  let audioCtx = null;
  function unlockAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { /* no sound available */ }
    unlockSpeech();
  }
  function beep() {
    if (!audioCtx) return;
    try {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t0 = audioCtx.currentTime;
      for (let i = 0; i < 3; i++) {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain(), at = t0 + i * 0.26;
        o.type = 'sine';
        o.frequency.value = i === 2 ? 1175 : 880;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.45, at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(at);
        o.stop(at + 0.22);
      }
    } catch (e) { /* ignore */ }
  }

  function startTimer(ms, label) {
    ms = Math.max(1000, Math.min(ms, 24 * 36e5));
    const t = { id: 't' + Date.now() + Math.floor(Math.random() * 1000), label: label || fmtLength(ms) + ' timer', total: ms, end: Date.now() + ms, left: ms, done: false };
    timers.push(t);
    saveTimers();
    renderTimers();
    toast(t.label + ' started');
  }
  function removeTimer(id) {
    timers = timers.filter((t) => t.id !== id);
    saveTimers();
    renderTimers();
  }
  function addMinute(id) {
    timers.forEach((t) => {
      if (t.id !== id) return;
      if (t.done) { t.done = false; t.end = Date.now() + 60e3; t.total = 60e3; }
      else if (t.end) { t.end += 60e3; t.total += 60e3; }
      else { t.left += 60e3; t.total += 60e3; }
    });
    saveTimers();
    renderTimers();
  }
  function togglePause(id) {
    timers.forEach((t) => {
      if (t.id !== id || t.done) return;
      if (t.end) { t.left = Math.max(0, t.end - Date.now()); t.end = null; } else { t.end = Date.now() + t.left; }
    });
    saveTimers();
    renderTimers();
  }

  // Runs every second from the clock tick.
  function checkTimers() {
    let changed = false;
    timers.forEach((t) => { if (!t.done && t.end && t.end <= Date.now()) { t.done = true; changed = true; } });
    if (changed) saveTimers();
    if (timers.length || changed) renderTimers();
    const ringing = timers.filter((t) => t.done)[0];
    if (ringing && alarmId !== ringing.id) showAlarm(ringing);
    else if (!ringing && alarmId) hideAlarm();
    if (alarmBeeper && Date.now() > alarmStopAt) { clearInterval(alarmBeeper); alarmBeeper = null; } // quiet after 3 minutes
  }

  function showAlarm(t) {
    alarmId = t.id;
    const el = $('#alarm');
    el.innerHTML = '<div class="alarm-box">' + icon('bell', 'alarm-ic') +
      '<div class="alarm-title">' + esc(t.label) + '</div><div class="alarm-sub">Time’s up!</div>' +
      '<div class="alarm-actions"><button class="btn" type="button" data-alarm="more">+1 minute</button>' +
      '<button class="btn primary" type="button" data-alarm="stop">Stop</button></div></div>';
    el.classList.add('on');
    wokeUntil = Date.now() + 2 * 60e3; // lift the night clock
    updateNight();
    if (!alarmBeeper) { beep(); alarmBeeper = setInterval(beep, 1500); alarmStopAt = Date.now() + 3 * 60e3; }
    if (window.speechSynthesis) {
      try { const u = new SpeechSynthesisUtterance(t.label + ' is done.'); u.lang = LANG; speechSynthesis.speak(u); } catch (e) { /* no speech */ }
    }
  }
  function hideAlarm() {
    alarmId = null;
    $('#alarm').classList.remove('on');
    if (alarmBeeper) { clearInterval(alarmBeeper); alarmBeeper = null; }
  }

  // Running timers under the clock, and the list in the pop-up.
  function renderTimers() {
    const sorted = timers.slice().sort((a, b) => timeLeft(a) - timeLeft(b));
    // Under the clock: just the soonest timer (and how many more), so the header doesn't grow.
    setHTML($('#clockTimers'), sorted.slice(0, 1).map((t) =>
      '<button type="button" class="ct' + (t.done ? ' done' : t.end ? '' : ' paused') + '" data-act="timers">' + icon('timer') +
        '<span class="ct-name">' + esc(t.label) + '</span><b>' + (t.done ? 'Done' : fmtLeft(timeLeft(t))) + '</b></button>').join('') +
      (sorted.length > 1 ? '<button type="button" class="ct more" data-act="timers" aria-label="' + (sorted.length - 1) + ' more timers">+' + (sorted.length - 1) + '</button>' : ''));
    $('#timerBtn').classList.toggle('active', timers.length > 0);
    if (!timersModal) return;
    setHTML($('#tmList', timersModal), sorted.length
      ? '<div class="chips-label">Running</div>' + sorted.map((t) => {
          const left = timeLeft(t), pct = t.total ? Math.min(100, 100 * (1 - left / t.total)) : 100;
          return '<div class="tm-row' + (t.done ? ' done' : t.end ? '' : ' paused') + '">' +
            '<div class="tm-info"><span class="tm-name">' + esc(t.label) + '</span>' +
              '<span class="tm-left">' + (t.done ? 'Done' : fmtLeft(left)) + (!t.done && !t.end ? ' <small>paused</small>' : '') + '</span>' +
              '<span class="tm-bar"><i style="width:' + pct.toFixed(1) + '%"></i></span></div>' +
            '<button class="mini-btn tm-more" type="button" data-tm="more" data-id="' + t.id + '">+1 min</button>' +
            (t.done ? '' : '<button class="mini-btn" type="button" data-tm="pause" data-id="' + t.id + '" aria-label="' + (t.end ? 'Pause' : 'Resume') + '">' + icon(t.end ? 'pause' : 'play') + '</button>') +
            '<button class="mini-btn" type="button" data-tm="cancel" data-id="' + t.id + '" aria-label="' + (t.done ? 'Stop' : 'Cancel') + '">' + icon('close') + '</button>' +
          '</div>';
        }).join('')
      : '');
  }

  function openTimers() {
    unlockAudio();
    const m = openModal(
      '<div class="modal-head"><h2>Timers</h2><button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      '<label class="field tm-name-field"><span>Name (optional)</span><input id="tmName" type="text" maxlength="40" placeholder="e.g. Pasta" autocomplete="off"></label>' +
      '<div class="tm-presets">' + [5, 10, 15, 20].map((n) =>
        '<button type="button" class="tm-preset" data-min="' + n + '"><b>' + n + '</b><span>min</span></button>').join('') + '</div>' +
      '<form class="tm-custom" id="tmCustom"><span class="tm-custom-label">Custom</span>' +
        '<label class="tm-num"><input id="tmMin" type="number" inputmode="numeric" min="0" max="999" placeholder="0" aria-label="Minutes"><span>min</span></label>' +
        '<label class="tm-num"><input id="tmSec" type="number" inputmode="numeric" min="0" max="59" placeholder="0" aria-label="Seconds"><span>sec</span></label>' +
        '<button type="submit" class="btn primary">Start</button></form>' +
      '<div class="tm-list" id="tmList"></div>',
      { cls: 'modal-timers', onClose: () => { timersModal = null; } });
    timersModal = m;
    const name = () => $('#tmName', m).value.trim();
    m.addEventListener('click', (e) => {
      const pre = e.target.closest('[data-min]');
      if (pre) {
        unlockAudio();
        const n = +pre.getAttribute('data-min');
        startTimer(n * 60e3, name() || n + '-minute timer');
        closeModal();
        return;
      }
      const b = e.target.closest('[data-tm]');
      if (!b) return;
      const id = b.getAttribute('data-id'), what = b.getAttribute('data-tm');
      if (what === 'more') addMinute(id);
      else if (what === 'pause') togglePause(id);
      else if (what === 'cancel') removeTimer(id);
    });
    $('#tmCustom', m).addEventListener('submit', (e) => {
      e.preventDefault();
      unlockAudio();
      const mins = Math.max(0, parseInt($('#tmMin', m).value, 10) || 0), secs = Math.max(0, parseInt($('#tmSec', m).value, 10) || 0);
      const ms = (mins * 60 + secs) * 1000;
      if (!ms) { toast('Enter minutes or seconds first'); $('#tmMin', m).focus(); return; }
      startTimer(ms, name());
      closeModal();
    });
    renderTimers();
  }

  /* ──────────────────────────── modal ──────────────────────────── */

  let modalOnClose = null;
  function openModal(html, opts) {
    opts = opts || {};
    if (modalOpen) closeModal();
    // A fresh element each time, so click handlers from earlier dialogs can't fire again
    // (they would re-send an old task, re-save an old lunch week, or open two AI windows).
    const old = $('#modal');
    const m = old.cloneNode(false);
    old.parentNode.replaceChild(m, old);
    m.className = 'modal' + (opts.cls ? ' ' + opts.cls : '');
    m.innerHTML = html;
    m.scrollTop = 0;
    $('#modalWrap').classList.add('open');
    modalOpen = true;
    modalOnClose = opts.onClose || null;
    $$('[data-close]', m).forEach((b) => b.addEventListener('click', closeModal));
    updateNight();
    return m;
  }
  function closeModal() {
    if (activeRec) activeRec.abort();
    $('#modalWrap').classList.remove('open');
    $('#modal').innerHTML = '';
    modalOpen = false;
    const f = modalOnClose;
    modalOnClose = null;
    if (f) f();
  }

  /* ──────────────────────────── settings modal ──────────────────────────── */

  function openSettings() {
    let place = { name: S.place, lat: S.lat, lon: S.lon };
    const opt = (v, list) => list.map((o) => '<option value="' + esc(o[0]) + '"' + (String(v) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
    const m = openModal(`
      <div class="modal-head"><h2>Settings</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon('close')}</button></div>
      <div class="settings">
        <fieldset>
          <legend>Google — calendars, tasks, groceries, lunches</legend>
          <label class="field"><span>Apps Script web app URL</span>
            <input id="sApiUrl" type="url" value="${esc(S.apiUrl)}" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
          <label class="field"><span>Dashboard key (printed by setup() in Apps Script)</span>
            <input id="sApiKey" type="text" value="${esc(S.apiKey)}" placeholder="e.g. 3f9c1a…" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
          <div class="row"><button class="btn" type="button" id="sTest">Test connection</button><span class="test-out" id="sTestOut"></span></div>
          <p class="hint">Leave these blank to keep using demo data. Steps to create the web app are in <b>README.md</b>.</p>
        </fieldset>

        <fieldset id="sCalSection">
          <legend>Calendars</legend>
          <div class="cal-picks" id="sCals"><span class="hint">Loading your calendars…</span></div>
          <div class="row"><button class="btn small" type="button" id="sCalsReset">Match Google Calendar</button><span class="hint cal-note" id="sCalsNote"></span></div>
          <p class="hint">Unticked calendars are hidden on this dashboard only. They stay visible in Google Calendar.</p>
        </fieldset>

        <fieldset id="sTaskSection">
          <legend>Tasks</legend>
          <div class="cal-picks" id="sTaskLists"><span class="hint">Loading your task lists…</span></div>
          <div class="row"><button class="btn small" type="button" id="sTasksReset">Use default</button><span class="hint cal-note" id="sTasksNote"></span></div>
          <p class="hint">Choose which Google Tasks lists appear in the Tasks card.</p>
        </fieldset>

        <fieldset id="sGrocSection">
          <legend>Groceries</legend>
          <label class="field"><span>Google Tasks list used for groceries</span>
            <select id="sGrocList"><option value="">Loading…</option></select></label>
          <p class="hint">Items you add on the dashboard (typed or by voice) go into this list. Checking items off here or in the Google Tasks app on your phone updates both.</p>
        </fieldset>

        <fieldset id="sMsgSection">
          <legend>Messages</legend>
          <div class="grid2">
            <label class="field"><span>Card title</span><input id="sMsgTitle" type="text" value="${esc(S.msgTitle)}" placeholder="e.g. Messages for the kids"></label>
            <label class="field"><span>Names, separated by commas</span><input id="sMsgNames" type="text" value="${esc(S.msgNames)}" placeholder="e.g. Sam, Alex"></label>
          </div>
          <label class="field"><span>Google Tasks list used for messages</span>
            <select id="sMsgList"><option value="">Loading…</option></select></label>
          <p class="hint">Post from your phone by adding a task to this list in Google Tasks. Start it with a name and a colon (“Sam: piano at 4”) to address someone; on the iPad, tap + and pick who it’s for. Tap a message on the dashboard to clear it.</p>
        </fieldset>

        <fieldset>
          <legend>Weather</legend>
          <div class="row"><input id="sPlaceQ" type="text" placeholder="Search for your town or city" autocomplete="off">
            <button class="btn" type="button" id="sPlaceGo">Search</button>
            <button class="btn" type="button" id="sGeo">${icon('pin')}Use this iPad’s location</button></div>
          <div class="place-results" id="sPlaces"></div>
          <p class="hint">Location: <b id="sPlaceNow">${esc(S.place || 'not set — showing sample weather')}</b></p>
          <label class="field"><span>Units</span><select id="sUnits">${opt(S.units, [['C', '°C and km/h'], ['F', '°F and mph']])}</select></label>
        </fieldset>

        <fieldset>
          <legend>Display</legend>
          <div class="grid3">
            <label class="field"><span>Clock</span><select id="sClock">${opt(S.clock24 ? '24' : '12', [['12', '12-hour'], ['24', '24-hour']])}</select></label>
            <label class="field"><span>Theme</span><select id="sTheme">${opt(S.theme, [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Match iPad']])}</select></label>
            <label class="field"><span>Calendar shows</span><select id="sDays">${opt(S.calendarDays, [[3, '3 days'], [5, '5 days'], [7, '7 days'], [10, '10 days'], [14, '14 days']])}</select></label>
          </div>
          <label class="check-field"><input type="checkbox" id="sNight" ${S.nightMode ? 'checked' : ''}> Night clock (dark screen with a dim clock; tap to wake)</label>
          <div class="grid2">
            <label class="field"><span>Night starts</span><input id="sNightStart" type="time" value="${esc(S.nightStart)}"></label>
            <label class="field"><span>Night ends</span><input id="sNightEnd" type="time" value="${esc(S.nightEnd)}"></label>
          </div>
        </fieldset>

        <fieldset>
          <legend>School lunches</legend>
          <label class="field"><span>Child’s name</span><input id="sChild" type="text" value="${esc(S.childName)}" placeholder="e.g. Sam"></label>
        </fieldset>

        <fieldset>
          <legend>Ask Gemini</legend>
          <label class="check-field"><input type="checkbox" id="sAiSpeak" ${S.aiSpeak ? 'checked' : ''}> Read Gemini’s answers aloud</label>
          <label class="check-field"><input type="checkbox" id="sAiShare" ${S.aiShare ? 'checked' : ''}> Share dashboard info with Gemini</label>
          <p class="hint">With this on, each question also sends a short summary of the dashboard (upcoming events, open tasks, the grocery list, this week’s lunches, messages and the weather), so you can ask things like “What’s on tomorrow?” or “Do we need eggs?”. It goes to Google the same way your question does. On Google’s free Gemini plan, Google may use conversations to improve its products.</p>
          <p class="hint">Gemini can also add things to the grocery list and start kitchen timers when you ask it to. It answers through your Apps Script, using a free Gemini API key saved there as <b>GEMINI_API_KEY</b> (see README → “Ask Gemini”).</p>
        </fieldset>

        <fieldset>
          <legend>Move these settings to another device</legend>
          <p class="hint">Copy a link containing all of these settings (including your key — keep it private). On the iPad, paste it below, or open it in Safari before adding the dashboard to the Home Screen.</p>
          <div class="row"><button class="btn" type="button" id="sCopy">Copy setup link</button></div>
          <textarea id="sLinkOut" class="hidden" rows="3" readonly></textarea>
          <div class="row"><input id="sImport" type="text" placeholder="Paste a setup link here" autocapitalize="off" autocorrect="off" spellcheck="false">
            <button class="btn" type="button" id="sImportBtn">Import</button></div>
        </fieldset>
      </div>
      <div class="modal-foot">
        <button class="btn" type="button" id="sReload">Reload dashboard</button><span class="ver">Version ${APP_VERSION}</span>
        <span class="grow"></span>
        <button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="sSave">Save</button>
      </div>
    `, { cls: 'modal-settings' });

    const val = (id) => $('#' + id, m).value.trim();

    $('#sReload', m).addEventListener('click', () => location.reload());

    // ── checkboxes for calendars and task lists ──
    // choice === null means "use the default"; otherwise it's the list of ticked IDs.
    function picker(boxId, noteId, resetId, initial, describeDefault) {
      const box = $('#' + boxId, m), note = $('#' + noteId, m);
      const st = { choice: Array.isArray(initial) ? initial.slice() : null, items: null, disabled: {} };
      st.render = () => {
        if (!st.items) return;
        box.innerHTML = st.items.length
          ? st.items.map((c) => {
              const off = st.disabled[c.id] || '';
              const on = !off && (st.choice ? st.choice.indexOf(c.id) >= 0 : c.shownByDefault);
              return '<label class="cal-pick' + (off ? ' off' : '') + '"><input type="checkbox" value="' + esc(c.id) + '"' +
                (on ? ' checked' : '') + (off ? ' disabled' : '') + '>' +
                (c.color ? '<span class="swatch" style="background:' + safeColor(c.color) + '"></span>' : '') +
                '<span class="nm">' + esc(c.name) + (off ? ' <small>(used for ' + esc(off) + ')</small>' : '') + '</span></label>';
            }).join('')
          : '<span class="hint">Nothing found in this Google account.</span>';
        note.textContent = st.choice ? '' : describeDefault(st.items);
      };
      box.addEventListener('change', () => {
        st.choice = $$('input', box).filter((i) => i.checked && !i.disabled).map((i) => i.value);
        note.textContent = st.choice.length ? '' : 'Nothing ticked: this card will be empty.';
      });
      $('#' + resetId, m).addEventListener('click', () => { st.choice = null; st.render(); });
      st.fail = (msg) => { box.innerHTML = '<span class="hint">' + esc(msg) + '</span>'; $('#' + resetId, m).classList.add('hidden'); };
      return st;
    }
    const calPick = picker('sCals', 'sCalsNote', 'sCalsReset', S.calendarIds, () => 'Showing the calendars ticked in Google Calendar.');
    const taskPick = picker('sTaskLists', 'sTasksNote', 'sTasksReset', S.taskListIds, (items) => {
      const d = items.filter((l) => l.shownByDefault && !taskPick.disabled[l.id]).map((l) => l.name);
      return 'Showing the default: ' + (d.length ? listJoin(d) : 'all lists') + '.';
    });

    // ── grocery list menu ──
    const grocSel = $('#sGrocList', m), msgSel = $('#sMsgList', m);
    let grocChoice = S.groceryListId || '';
    let msgChoice = S.messageListId || '';
    function markGroceryList() { // the grocery and message lists can't also be ticked under Tasks
      taskPick.disabled = {};
      if (grocSel.value) taskPick.disabled[grocSel.value] = 'Groceries';
      if (msgSel.value) taskPick.disabled[msgSel.value] = 'Messages';
      taskPick.render();
    }
    grocSel.addEventListener('change', () => { grocChoice = grocSel.value; markGroceryList(); });
    msgSel.addEventListener('change', () => { msgChoice = msgSel.value; markGroceryList(); });
    const listOptions = (lists, current) => lists.map((l) =>
      '<option value="' + esc(l.id) + '"' + (l.id === current ? ' selected' : '') + '>' + esc(l.name) + '</option>').join('');

    // Loads the calendars and task lists to choose from: for the saved connection when Settings opens,
    // and again for a new web app URL / key once "Test connection" succeeds.
    let picksFor = S.apiUrl; // the connection (Google account) the ticked calendars and lists belong to
    let choicesFor = null;   // { apiUrl, apiKey } the lists below were loaded for; null = not loaded
    let loads = 0;
    function loadChoices(cfg) {
      const token = {};
      m._settingsToken = token;
      if (loads++) { // reloading: show "Loading…" again
        calPick.items = null;
        taskPick.items = null;
        $('#sCals', m).innerHTML = '<span class="hint">Loading your calendars…</span>';
        $('#sTaskLists', m).innerHTML = '<span class="hint">Loading your task lists…</span>';
        $('#sCalsReset', m).classList.remove('hidden');
        $('#sTasksReset', m).classList.remove('hidden');
        [grocSel, msgSel].forEach((sel) => { sel.disabled = false; sel.innerHTML = '<option value="">Loading…</option>'; });
      }
      Backend.listChoices(cfg)
        .then((r) => {
          if (m._settingsToken !== token) return;
          if (cfg.apiUrl !== picksFor) { // another Google account: its own calendars and lists
            calPick.choice = null;
            taskPick.choice = null;
            grocChoice = '';
            msgChoice = '';
            picksFor = cfg.apiUrl;
          }
          choicesFor = { apiUrl: cfg.apiUrl, apiKey: cfg.apiKey };
          calPick.items = r.calendars;
          calPick.render();
          taskPick.items = r.taskLists;
          const exists = (id) => r.taskLists.some((l) => l.id === id);
          if (grocChoice && !exists(grocChoice)) grocChoice = ''; // that list was deleted
          if (msgChoice && !exists(msgChoice)) msgChoice = '';
          grocSel.innerHTML = listOptions(r.taskLists, grocChoice || r.groceryListId);
          if (r.messageListId) msgSel.innerHTML = listOptions(r.taskLists, msgChoice || r.messageListId);
          else { // an Apps Script from before Messages existed
            msgSel.innerHTML = '<option value="">Messages (update the Apps Script to use)</option>';
            msgSel.disabled = true;
          }
          markGroceryList();
        })
        .catch((err) => {
          if (m._settingsToken !== token) return;
          const msg = /Unknown action/.test(err.message)
            ? 'To choose here, update your Apps Script to the newest Code.gs and deploy a new version (see README).'
            : 'Couldn’t load your lists: ' + err.message;
          calPick.fail(msg);
          taskPick.fail(msg);
          grocSel.innerHTML = '<option value="">Groceries (update the Apps Script to choose)</option>';
          grocSel.disabled = true;
          msgSel.innerHTML = '<option value="">Messages (update the Apps Script to use)</option>';
          msgSel.disabled = true;
          choicesFor = null;
        });
    }
    loadChoices(S);

    function collect() {
      const grocery = grocSel.disabled ? (S.groceryListId || '') : grocChoice;
      const message = msgSel.disabled ? (S.messageListId || '') : msgChoice;
      const own = [grocery || grocSel.value, message || msgSel.value];
      return Object.assign({}, S, {
        calendarIds: calPick.choice,
        taskListIds: taskPick.choice ? taskPick.choice.filter((id) => own.indexOf(id) < 0) : null,
        groceryListId: grocery,
        messageListId: message,
        msgTitle: val('sMsgTitle'),
        msgNames: val('sMsgNames'),
        apiUrl: val('sApiUrl'),
        apiKey: val('sApiKey'),
        place: place.name || '',
        lat: place.lat,
        lon: place.lon,
        units: val('sUnits'),
        clock24: val('sClock') === '24',
        theme: val('sTheme'),
        calendarDays: +val('sDays') || 7,
        childName: val('sChild'),
        nightMode: $('#sNight', m).checked,
        nightStart: val('sNightStart') || '22:00',
        nightEnd: val('sNightEnd') || '06:00',
        aiSpeak: $('#sAiSpeak', m).checked,
        aiShare: $('#sAiShare', m).checked,
      });
    }

    $('#sTest', m).addEventListener('click', () => {
      const c = collect(), out = $('#sTestOut', m);
      out.className = 'test-out';
      if (!c.apiUrl) { out.textContent = 'Enter the web app URL first.'; return; }
      out.textContent = 'Testing…';
      api('ping', null, c)
        .then(() => {
          out.textContent = '✓ Connected';
          out.className = 'test-out ok';
          // show the calendars and lists of the account just connected (new URL or key)
          if (!choicesFor || choicesFor.apiUrl !== c.apiUrl || choicesFor.apiKey !== c.apiKey) loadChoices(c);
        })
        .catch((e) => { out.textContent = '✗ ' + e.message; out.className = 'test-out bad'; });
    });

    function searchPlace() {
      const q = val('sPlaceQ');
      if (!q) return;
      const box = $('#sPlaces', m);
      box.innerHTML = '<span class="hint">Searching…</span>';
      const parts = q.split(',');
      const extra = parts.slice(1).join(' ').trim().toLowerCase();
      fetchJSON('https://geocoding-api.open-meteo.com/v1/search?count=8&language=en&format=json&name=' + encodeURIComponent(parts[0].trim()), null, 15000)
        .then((j) => {
          const res = (j.results || []).slice();
          if (extra) {
            const score = (r) => (((r.admin1 || '') + ' ' + (r.country || '') + ' ' + (r.country_code || '')).toLowerCase().indexOf(extra) >= 0 ? 1 : 0);
            res.sort((a, b) => score(b) - score(a));
          }
          box.innerHTML = res.length
            ? res.map((r, i) => '<button type="button" class="place" data-i="' + i + '">' + esc(r.name) + '<small>' + esc([r.admin1, r.country].filter(Boolean).join(', ')) + '</small></button>').join('')
            : '<span class="hint">No matches — try just the town name.</span>';
          box.onclick = (e) => {
            const b = e.target.closest('[data-i]');
            if (!b) return;
            const r = res[+b.getAttribute('data-i')];
            place = { name: r.name + (r.admin1 ? ', ' + r.admin1 : ''), lat: +r.latitude.toFixed(4), lon: +r.longitude.toFixed(4) };
            $('#sPlaceNow', m).textContent = place.name;
            box.innerHTML = '';
          };
        })
        .catch((e) => { box.innerHTML = '<span class="hint">Search failed: ' + esc(e.message) + '</span>'; });
    }
    $('#sPlaceGo', m).addEventListener('click', searchPlace);
    $('#sPlaceQ', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchPlace(); } });

    $('#sGeo', m).addEventListener('click', () => {
      if (!navigator.geolocation) { toast('Location isn’t available on this device'); return; }
      $('#sPlaceNow', m).textContent = 'Locating…';
      navigator.geolocation.getCurrentPosition(
        (p) => {
          place = { name: 'Current location', lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) };
          $('#sPlaceNow', m).textContent = place.name;
        },
        (err) => { $('#sPlaceNow', m).textContent = place.name || 'not set'; toast('Couldn’t get location — ' + err.message, 4000); },
        { timeout: 15000, maximumAge: 36e5 });
    });

    $('#sCopy', m).addEventListener('click', () => {
      const link = setupLink(collect());
      const out = $('#sLinkOut', m);
      out.value = link;
      out.classList.remove('hidden');
      out.focus();
      out.select();
      const done = () => toast('Setup link copied');
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(link).then(done, () => {});
      else { try { if (document.execCommand('copy')) done(); } catch (e) { /* user can copy manually */ } }
    });

    $('#sImportBtn', m).addEventListener('click', () => {
      try {
        const r = readSetupLink(val('sImport'));
        const before = Object.assign({}, S);
        Object.assign(S, r.settings);
        saveSettings();
        save('hd.lastSetup', r.token);
        closeModal();
        applySettings(before);
        toast('Settings imported');
      } catch (e) { toast(e.message, 4000); }
    });

    $('#sSave', m).addEventListener('click', () => {
      if (!grocSel.disabled && !msgSel.disabled && grocSel.value && grocSel.value === msgSel.value) {
        toast('Pick different Google Tasks lists for Groceries and Messages', 4500);
        return;
      }
      const before = S;
      S = collect();
      // Calendar and list IDs belong to one Google account; start fresh if the connection changed,
      // unless the choices above were already loaded (after Test connection) for the new one.
      if (S.apiUrl !== before.apiUrl && picksFor !== S.apiUrl) {
        S.calendarIds = null; S.taskListIds = null; S.groceryListId = ''; S.messageListId = '';
      }
      saveSettings();
      closeModal();
      applySettings(before);
    });

  }

  function applySettings(before) {
    applyTheme();
    if (before.apiUrl !== S.apiUrl || before.apiKey !== S.apiKey) {
      data = emptyData();
      sync = { state: 'idle', at: null, msg: '' };
      save('hd.cache', null);
    }
    if (before.lat !== S.lat || before.lon !== S.lon || before.units !== S.units) weather = null;
    renderAll();
    refreshWeather();
    refreshData();
  }

  /* ──────────────────────────── theme, night clock, wake lock ──────────────────────────── */

  const mqLight = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function applyTheme() {
    const t = S.theme === 'auto' ? (mqLight && mqLight.matches ? 'light' : 'dark') : S.theme;
    document.documentElement.setAttribute('data-theme', t);
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#eceff3' : '#0c0e13');
  }
  if (mqLight) {
    if (mqLight.addEventListener) mqLight.addEventListener('change', applyTheme);
    else if (mqLight.addListener) mqLight.addListener(applyTheme);
  }

  let wokeUntil = 0;
  const toMin = (hhmm) => { const p = String(hhmm || '0:0').split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); };
  function inNightWindow(now) {
    if (!S.nightMode) return false;
    const m = now.getHours() * 60 + now.getMinutes();
    const s = toMin(S.nightStart), e = toMin(S.nightEnd);
    if (s === e) return false;
    return s < e ? m >= s && m < e : m >= s || m < e;
  }
  function updateNight() {
    const on = inNightWindow(new Date()) && Date.now() > wokeUntil && !modalOpen;
    $('#night').classList.toggle('on', on);
    if (on) { // nudge the clock a little each minute to avoid screen burn-in
      const dx = Math.round(Math.random() * 6 - 3), dy = Math.round(Math.random() * 6 - 3);
      $('#nightInner').style.transform = 'translate(' + dx + 'vmin,' + dy + 'vmin)';
    }
  }

  let wakeLock = null;
  function requestWakeLock() {
    if (!('wakeLock' in navigator) || document.hidden || wakeLock) return;
    navigator.wakeLock.request('screen')
      .then((l) => { wakeLock = l; l.addEventListener('release', () => { wakeLock = null; }); })
      .catch(() => { /* not supported or not allowed — use Auto-Lock: Never */ });
  }

  /* ──────────────────────────── main loop ──────────────────────────── */

  function renderAll() {
    renderClock();
    renderStatus();
    renderWeather();
    renderCalendar();
    renderTasks();
    renderGroceries();
    renderLunch();
    renderMessages();
  }

  const bootAt = Date.now();
  let lastMinute = -1;
  let lastDay = ymd(new Date());

  function onMinute(now) {
    const today = ymd(now);
    if (today !== lastDay) {
      lastDay = today;
      lunchOffset = 0;
      refreshData();
      refreshWeather();
    }
    if (lunchOffset !== 0 && Date.now() - lunchNavAt > 10 * 60e3) lunchOffset = 0;
    renderAll();
    updateNight();
    // A fresh start once a day keeps a page that runs for weeks healthy.
    if (now.getHours() === 3 && now.getMinutes() === 30 && Date.now() - bootAt > 36e5 && !timers.length) location.reload();
  }

  function tick() {
    const now = new Date();
    renderClock();
    checkTimers();
    if (now.getMinutes() !== lastMinute) {
      lastMinute = now.getMinutes();
      onMinute(now);
    }
  }

  function wire() {
    $('#aiBtn').addEventListener('click', openGemini);
    $('#calMonth').addEventListener('click', () => openMonthView());
    $('#calBody').addEventListener('click', (e) => {
      const el = e.target.closest('[data-ek]');
      if (el) openEventDetail(findEvent(el.getAttribute('data-ek')));
    });
    $('#calBody').addEventListener('keydown', (e) => {
      const el = (e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-ek]');
      if (el) { e.preventDefault(); openEventDetail(findEvent(el.getAttribute('data-ek'))); }
    });
    $('#settingsBtn').addEventListener('click', () => openSettings());
    $('#timerBtn').addEventListener('click', openTimers);
    $('#alarm').addEventListener('click', (e) => {
      const b = e.target.closest('[data-alarm]');
      if (!b || !alarmId) return;
      if (b.getAttribute('data-alarm') === 'more') addMinute(alarmId); else removeTimer(alarmId);
      hideAlarm();
      checkTimers(); // the next finished timer, if any
    });
    $('#status').addEventListener('click', () => {
      if (isDemo()) { openSettings(); return; }
      if (sync.msg && sync.state !== 'ok') toast(sync.msg, 6000);
      refreshData();
      refreshWeather();
    });

    $('#tasksBody').addEventListener('click', (e) => {
      const li = e.target.closest('[data-tid]');
      if (li) onTaskTap(li.getAttribute('data-tid'));
    });
    $('#groceryBody').addEventListener('click', (e) => {
      const li = e.target.closest('[data-gid]');
      if (li) onGroceryTap(li.getAttribute('data-gid'));
    });
    $('#groceryForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = $('#groceryInput');
      const v = inp.value;
      inp.value = '';
      addGroceryText(v, false);
    });
    $('#micBtn').addEventListener('click', () => {
      const inp = $('#groceryInput');
      dictate(inp, $('#micBtn'), (text) => { inp.value = ''; addGroceryText(text, true); });
    });

    $('#msgAdd').addEventListener('click', openMessageComposer);
    $('#weather').addEventListener('click', (e) => {
      const t = e.target.closest('[data-wx]');
      openWeatherDetail(t ? +t.getAttribute('data-wx') : 0);
    });
    $('#taskAdd').addEventListener('click', openTaskComposer);
    $('#scanBtn').addEventListener('click', openScanner);
    $('#msgBody').addEventListener('click', (e) => {
      const li = e.target.closest('[data-mid]');
      if (li) onMessageTap(li.getAttribute('data-mid'));
    });

    $('#lunchPrev').addEventListener('click', () => { lunchOffset--; lunchNavAt = Date.now(); renderLunch(); });
    $('#lunchNext').addEventListener('click', () => { lunchOffset++; lunchNavAt = Date.now(); renderLunch(); });
    $('#lunchEdit').addEventListener('click', () => openLunchEditor());
    $('#lunchBody').addEventListener('click', (e) => {
      const li = e.target.closest('[data-date]');
      if (li) openLunchEditor(li.getAttribute('data-date'));
    });

    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      const act = a.getAttribute('data-act');
      if (act === 'settings') openSettings();
      else if (act === 'timers') openTimers();
    });

    $('#modalWrap').addEventListener('click', (e) => { if (e.target === $('#modalWrap')) closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modalOpen) closeModal(); });

    $('#night').addEventListener('click', () => { wokeUntil = Date.now() + 2 * 60e3; updateNight(); });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      checkForUpdate();
      if (Date.now() - lastRefresh > 60e3) refreshData();
      if (!weather || !weather.at || Date.now() - weather.at > 10 * 60e3) refreshWeather();
      requestWakeLock();
    });
    window.addEventListener('resize', () => { fitForecast(); showTodayLunch(); });
    window.addEventListener('orientationchange', () => setTimeout(() => { fitForecast(); showTodayLunch(); }, 300));
    document.addEventListener('touchend', requestWakeLock, { passive: true });
    document.addEventListener('click', requestWakeLock);
    // unlock speech + timer sound on ordinary taps (touchend: iPadOS sends no click for taps on plain text)
    document.addEventListener('touchend', onAnyTap, { passive: true, capture: true });
    document.addEventListener('click', onAnyTap, true);
  }

  // A wall-mounted iPad never gets reloaded by hand, so look for a newer version on
  // the website now and then and reload when one appears (once per version, so it
  // can't loop if the website is mid-update).
  let lastUpdateCheck = 0;
  // "1.10+1.10": the app.js and styles.css versions named in a page, so a new version of either one counts.
  function versionToken(html) {
    const js = /app\.js\?v=([\w.-]+)/.exec(html), css = /styles\.css\?v=([\w.-]+)/.exec(html);
    return js ? js[1] + '+' + (css ? css[1] : '') : '';
  }
  function runningVersion() {
    const link = $('link[href*="styles.css"]'), css = link && /[?&]v=([\w.-]+)/.exec(link.getAttribute('href') || '');
    return APP_VERSION + '+' + (css ? css[1] : '');
  }
  function checkForUpdate() {
    if (Date.now() - lastUpdateCheck < 5 * 60e3 || !/^https?:/.test(location.protocol)) return;
    lastUpdateCheck = Date.now();
    fetch(location.pathname.replace(/[^/]*$/, '') + 'index.html?_=' + Date.now(), { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((html) => {
        const latest = versionToken(html);
        if (!latest || latest === runningVersion() || load('hd.reloadedFor', '') === latest) return;
        if (modalOpen || timers.length) { lastUpdateCheck = 0; return; } // not mid-edit or mid-timer; retry on the next check
        save('hd.reloadedFor', latest);
        location.reload();
      })
      .catch(() => { /* offline: try again later */ });
  }

  function init() {
    $$('[data-icon]').forEach((el) => { el.outerHTML = icon(el.getAttribute('data-icon')); });
    applyTheme();
    weather = loadCachedWeather();
    wire();
    renderAll();
    refreshData();
    refreshWeather();
    setInterval(tick, 1000);
    setInterval(() => { if (!document.hidden) refreshData(); }, 5 * 60e3);
    setInterval(() => { if (!document.hidden) refreshWeather(); }, 15 * 60e3);
    setInterval(() => { if (!document.hidden) checkForUpdate(); }, 30 * 60e3);
    setTimeout(checkForUpdate, 20e3);
    requestWakeLock();
    if (importedFromHash) setTimeout(() => toast('Settings imported from link'), 400);
  }

  init();
})();
