/* The app: players, the wall of cards, the points view, dialogs and the photo scan. */
(function () {
  'use strict';
  const { CARDS, SUITS, EXTRA_SUITS, TEXT, EMBLEMS, WREATH, LAND, engine } = window.FR;
  const { PICKERS, PENALTY } = engine;
  const $ = (id) => document.getElementById(id);
  const dlg = $('dlg');
  const STORE = 'fantasy-realms-scorer';
  const MAX_SEATS = 8;
  const ARMY_WORD = ['dwarvishInfantry', 'swamp', 'greatFlood', 'blizzard', 'basilisk', 'warDirigible'];
  const COUNTS_PILE = ['darkQueen', 'ghoul', 'specter', 'deathKnight'];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => (n < 0 ? '\u2212' + -n : String(n));
  const plus = (n) => (n < 0 ? num(n) : '+' + n);
  const long = (n) => (num(n).length > 2 ? ' long' : '');       /* three characters need a smaller type on a small card */
  const svg = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICON = {
    check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'), x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    next: svg('<path d="M9 5l7 7-7 7"/>'), back: svg('<path d="M15 5l-7 7 7 7"/>'), down: svg('<path d="M6 9l6 6 6-6"/>'),
    pen: svg('<path d="M4 20l1-4L16.5 4.5l3 3L8 19z"/>'),
    wreath: `<svg class="i wreath" viewBox="-.6 1 25.2 22" aria-hidden="true"><path d="${WREATH}"/></svg>`,
    pile: svg('<rect x="4" y="6" width="10" height="14" rx="1.5"/><path d="M9 6l.6-2.4 9.8 2.3-3 12.2L14 17.4"/>'),
    bin: svg('<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5"/>'),
    cam: svg('<path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.4"/>'),
  };

  /* The symbols of the suits: drawn once, then only referred to. */
  document.body.insertAdjacentHTML('afterbegin', `<svg class="stock" aria-hidden="true">${Object.entries(EMBLEMS)
    .map(([s, [frame, d]]) => `<symbol id="suit-${s}" viewBox="${frame}"><path d="${d}"/></symbol>`).join('')}</svg>`);
  const emblem = (s) => `<svg class="em ${s}" aria-hidden="true"><use href="#suit-${s}"/></svg>`;

  /* ---------- state ---------- */
  const fresh = () => ({
    v: 1, lang: null, o: { promo: true, deluxe: false, extra: false, items: false, history: true },
    seats: [{ name: null, hand: [] }, { name: null, hand: [] }], pile: [], cur: 0,
  });
  let S = fresh();
  let R = [];                 /* results, one per seat */
  let ask = null;             /* Claude, where this page can reach it */
  let eye = null;             /* the card reader that the installed app brings along */
  let sending = null;         /* a scan that is running */
  let past = [];              /* the match history: finished rounds, oldest first; neither list nor rounds are changed, only replaced */
  let table = null;           /* the round on the table, as it last stood with at least one full hand */
  let view = null;            /* the old round that is being drawn, if any */
  const web = window.FR.web;  /* set by the version for the home screen (web.js) */

  const isCard = (k) => Object.prototype.hasOwnProperty.call(CARDS, k);
  const isSuit = (s) => Object.prototype.hasOwnProperty.call(TEXT.en.suits, s);
  /* Accepts anything that was ever saved and keeps what makes sense. */
  function clean(raw) {
    const s = fresh();
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.seats)) return s;
    if (raw.lang === 'de' || raw.lang === 'en') s.lang = raw.lang;
    for (const k of Object.keys(s.o)) if (raw.o && typeof raw.o[k] === 'boolean') s.o[k] = raw.o[k];
    const seen = new Set();
    const fine = (k) => isCard(k) && inPlay(k, s.o) && !seen.has(k) && seen.add(k);
    s.seats = raw.seats.slice(0, MAX_SEATS).map((p) => ({
      name: p && typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : null,
      hand: ((p && Array.isArray(p.hand) && p.hand) || []).filter((e) => e && fine(e.k)).map((e) => ({
        k: e.k,
        pick: !PICKERS.includes(e.k) ? null : e.pick === null ? null
          : e.pick && isCard(e.pick.card) ? { card: e.pick.card, ...(isSuit(e.pick.suit) ? { suit: e.pick.suit } : {}) } : 'auto',
      })),
      ...(p && Array.isArray(p.counted) ? { counted: p.counted.map(String) } : {}),       /* this hand is in the match history already */
    }));
    if (!s.seats.length) s.seats = fresh().seats;
    s.pile = (Array.isArray(raw.pile) ? raw.pile : []).filter((k) => isCard(k) && CARDS[k].s !== 'item' && fine(k));
    s.cur = raw.cur === 'pile' && s.o.extra ? 'pile' : Math.min(Math.max(0, raw.cur | 0), s.seats.length - 1);
    s.seats.forEach(mendPicks);
    return s;
  }
  function inPlay(k, o) {
    const { set } = CARDS[k];
    return set === 'base' || (set === 'promo' && o.promo) || (set === 'extra' && o.extra) || (set === 'items' && o.items);
  }
  /* A choice that points at a card no longer in the hand goes back to automatic. */
  function mendPicks(seat) {
    const keys = seat.hand.map((e) => e.k);
    for (const e of seat.hand) {
      if (e.pick && e.pick !== 'auto' && !['mirage', 'shapeshifter'].includes(e.k) && !keys.includes(e.pick.card)) e.pick = 'auto';
    }
  }
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* private mode: play on without */ } };

  /* ---------- words ---------- */
  const lang = () => S.lang || (/^de/i.test(navigator.language || '') ? 'de' : 'en');
  const t = (k, v) => String(TEXT[lang()][k]).replace(/\{(\w+)\}/g, (_, x) => (v && v[x] !== undefined ? v[x] : ''));
  const suitName = (s) => TEXT[lang()].suits[s];
  const nm = (k) => CARDS[k][lang()].replace(/\|/g, '');
  const tileName = (k) => esc(CARDS[k][lang()]).replace(/\|/g, '&shy;');
  const seatName = (i) => S.seats[i].name || t('seat', { n: i + 1 });
  const badge = (i) => (i === 'pile' ? t('discard')[0] : S.seats[i].name ? [...S.seats[i].name][0] : String(i + 1));
  const suitOf = (k) => (CARDS[k].s === 'item' ? 'item' : engine.suitOf(k, { extra: (view || S.o).extra }));
  const tally = (list) => {
    const n = new Map();
    for (const c of list) {
      const label = c.name && c.name !== c.k ? `${nm(c.k)} (${nm(c.name)})` : nm(c.k);
      n.set(label, (n.get(label) || 0) + 1);
    }
    return [...n].map(([x, c]) => (c > 1 ? `${x} \u00d7${c}` : x)).join(', ');
  };

  /* ---------- results ---------- */
  const options = () => ({ extra: S.o.extra, deluxePhoenix: S.o.deluxe, players: S.seats.length, discard: S.pile });
  const settle = (hand, picks) => hand.map((e) => ({ k: e.k, pick: e.pick === 'auto' ? picks[e.k] || null : e.pick }));

  function solve(i) {
    const { hand } = S.seats[i], o = options();
    const key = JSON.stringify([hand, o]);
    if (R[i] && R[i].key === key) return;
    const r = R[i] = { key, picks: {}, res: null, busy: false };
    const fill = (b) => { r.picks = b ? b.picks : {}; r.res = engine.score(settle(hand, r.picks), o); };
    if (!hand.some((e) => e.pick === 'auto')) { fill(null); return; }
    const steps = engine.search(hand, o);
    const work = (time) => {
      const until = performance.now() + time;
      let s;
      do s = steps.next(); while (!s.done && performance.now() < until);
      fill(s.value);
      r.busy = !s.done;
      if (r.busy) setTimeout(() => { if (R[i] === r && r.busy) { work(30); render(); } }, 0);
    };
    r.end = () => work(Infinity);
    work(30);
  }
  const cardsOf = (i) => S.seats[i].hand.filter((e) => CARDS[e.k].s !== 'item');
  const sizeOf = (i, more) => engine.handSize(S.seats[i].hand.map((e) => e.k).concat(more || []), { extra: S.o.extra });
  const complete = (i) => cardsOf(i).length >= sizeOf(i).min;
  const over = () => S.seats.length > 1 && S.seats.every((_, i) => complete(i));
  function ranking() {
    return S.seats.map((s, i) => ({ i, ...R[i].res })).filter((x) => S.seats[x.i].hand.length)
      .sort((a, b) => b.total - a.total || a.base - b.base);
  }

  /* ---------- moves ---------- */
  function where(k) {
    if (S.pile.includes(k)) return 'pile';
    const i = S.seats.findIndex((s) => s.hand.some((e) => e.k === k));
    return i < 0 ? null : i;
  }
  function drop(k) {
    S.pile = S.pile.filter((x) => x !== k);
    for (const s of S.seats) { s.hand = s.hand.filter((e) => e.k !== k); mendPicks(s); }
  }
  /* Puts a card into the open hand or pile; false if the hand is full. */
  function put(k) {
    if (S.cur === 'pile') { if (CARDS[k].s === 'item') return false; drop(k); S.pile.push(k); return true; }
    if (CARDS[k].s !== 'item' && cardsOf(S.cur).length + 1 > sizeOf(S.cur, [k]).max) return false;
    drop(k);
    S.seats[S.cur].hand.push({ k, pick: PICKERS.includes(k) ? 'auto' : null });
    return true;
  }
  function tap(k) {
    const at = where(k);
    if (at === S.cur) { drop(k); hush(); render(); return; }
    const go = () => {
      if (put(k)) hush(); else say(t('full', { n: cardsOf(S.cur).length }));
      render();
    };
    if (at === null) go();
    else say(at === 'pile' ? t('heldDiscard', { card: nm(k) }) : t('held', { card: nm(k), name: seatName(at) }), t('move'), go);
  }
  /* Runs a change that can be taken back from the message it leaves; "show" opens what the message is about. */
  function undoable(change, message, show) {
    const before = JSON.stringify(S), old = [past, table];
    change();
    render();
    if (show) show();
    say(message(), t('undo'), () => { S = clean(JSON.parse(before)); keep(...old); render(); if (show && dlg.open) show(); });
  }

  /* ---------- match history: keeping the rounds ----------
     A round goes into the history when a new one is started. Whoever empties the hands one by one instead gets the same result, unless
     the cards were only just entered: then somebody is correcting a mistake. */
  const PAST = 'fantasy-realms-history', TABLE = 'fantasy-realms-round';
  const SETTLED = 3 * 60e3, MOST = 2e6;                /* milliseconds; characters, which is well below what browsers allow */
  const many = (k, n) => t(n === 1 ? k + '1' : k, { n });
  const keysOf = (h) => h.cards.map(([k]) => k);
  /* Whether these cards still lie at this seat, give or take a few. */
  const still = (keys, s) => !!s && keys.filter((k) => s.hand.some((e) => e.k === k)).length * 2 >= keys.length;
  const whole = (h, { extra }) => keysOf(h).filter((k) => CARDS[k].s !== 'item').length >= engine.handSize(keysOf(h), { extra }).min;
  const settled = () => Date.now() - table.at >= SETTLED;

  let seen = null;            /* the history as text, as it was last read or written */
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return undefined; } };
  const parse = (text) => { try { return JSON.parse(text); } catch (e) { return null; } };
  /* The storage has the last word: the app may be open twice. */
  function sync() {
    const text = read(PAST);
    if (text === undefined || text === seen) return;
    seen = text;
    const rounds = parse(text);
    past = (Array.isArray(rounds) ? rounds : []).map(cleanRound).filter(Boolean);
  }
  /* Sets both and saves what is new. */
  function keep(rounds, open) {
    if (rounds !== past) { past = rounds; savePast(); clearTimeout(soon); soon = setTimeout(flush, 2000); }
    if (open === table) return;
    table = open;
    try { if (open) localStorage.setItem(TABLE, JSON.stringify(open)); else localStorage.removeItem(TABLE); } catch (e) { /* as above */ }
  }
  /* When there is no more room, the oldest rounds go. */
  function savePast() {
    const text = past.length ? JSON.stringify(past) : null;
    try {
      if (text === null) localStorage.removeItem(PAST);
      else if (text.length > MOST) throw new Error('too long');
      else localStorage.setItem(PAST, text);
      seen = text;
    } catch (e) {
      if (past.length < 100) return;                 /* nothing can be saved here: it lasts until the app is closed */
      past = past.slice(Math.ceil(past.length / 20));
      savePast();
    }
  }
  function cleanRound(r) {
    if (!r || !(r.at > 0 && r.at < 8e15) || !Array.isArray(r.hands)) return null;       /* 8e15: later than that there are no dates */
    const hands = r.hands.filter((h) => h && Array.isArray(h.cards) && Number.isFinite(h.total)).map((h) => ({
      name: typeof h.name === 'string' && h.name ? h.name.slice(0, 40) : null, seat: Math.max(0, h.seat | 0), total: h.total, base: +h.base || 0,
      cards: h.cards.filter((c) => Array.isArray(c) && isCard(c[0])).map(([k, card, suit]) => (isCard(card) ? [k, card, ...(isSuit(suit) ? [suit] : [])] : [k])),
    })).filter((h) => h.cards.length);
    if (!hands.length) return null;
    return { id: Number.isFinite(r.id) ? r.id : r.at, at: r.at, players: Math.max(hands.length, r.players | 0), extra: !!r.extra, deluxe: !!r.deluxe,
      pile: (Array.isArray(r.pile) ? r.pile : []).filter(isCard), hands };
  }

  /* The round on the table is over. Hands that stay where they are must not count again in the next one. */
  function finish() {
    if (!table) return;
    for (const h of table.hands) if (still(keysOf(h), S.seats[h.seat])) S.seats[h.seat].counted = keysOf(h);
    sync();
    keep([...past.filter((r) => r.id !== table.id), table], null);
  }
  /* The same while its hands still lie there: a search for the best choice that is still running comes to its end first. */
  function finishNow() {
    const busy = R.filter((r) => r.busy);
    if (table && busy.length) { for (const r of busy) r.end(); record(); }
    finish();
  }
  /* A player goes: from a finished round nobody is taken out any more, from one still being entered the hand is. */
  function leave(i) {
    if (!table) return;
    if (over() || settled()) { finishNow(); return; }
    const hands = table.hands.filter((h) => h.seat !== i).map((h) => (h.seat > i ? { ...h, seat: h.seat - 1 } : h));
    keep(past, hands.some((h) => whole(h, table)) ? { ...table, hands } : null);
  }
  /* Runs after every change and keeps the round on the table up to date. */
  function record() {
    for (const s of S.seats) if (s.counted && !still(s.counted, s)) delete s.counted;
    if (!S.o.history) return;
    if (table) {
      const swept = table.hands.length > 1 && !S.seats.some((s) => s.hand.length);
      const gone = table.hands.some((h) => whole(h, table) && !still(keysOf(h), S.seats[h.seat]));
      if (swept || (gone && settled())) finish();
    }
    const hands = S.seats.map((s, seat) => {
      const old = table && table.hands.find((h) => h.seat === seat && whole(h, table));
      /* When a card is out of a full hand, another one will follow. Until then the hand stays as it was. */
      const cards = old && !complete(seat) ? old.cards : s.counted ? []
        : settle(s.hand, R[seat].picks).map(({ k, pick }) => (pick ? [k, pick.card, ...(pick.suit ? [pick.suit] : [])] : [k]));
      const { total, base } = engine.score(picked({ cards }), options());
      return { name: s.name, seat, total, base, cards };
    }).filter((h) => h.cards.length);
    if (!hands.some((h) => whole(h, S.o))) return;
    const now = { players: S.seats.length, extra: S.o.extra, deluxe: S.o.deluxe, pile: [...S.pile], hands };
    const cards = (r) => JSON.stringify(r.hands.map((h) => [h.seat, keysOf(h)]));
    const all = (r) => JSON.stringify([r.players, r.extra, r.deluxe, r.pile, r.hands]);
    if (table && all(table) === all(now)) return;
    const at = table && cards(table) === cards(now) ? table.at : Date.now();
    let id = table ? table.id : at;
    while (!table && past.some((r) => r.id === id)) id++;
    keep(past, { id, at, ...now });
  }

  /* ---------- drawing ---------- */
  let points = false;
  function render() {
    S.seats.forEach((_, i) => solve(i));
    R.length = S.seats.length;
    if (S.cur === 'pile') points = false;
    document.documentElement.lang = lang();
    const wasHidden = document.body.classList.contains('points');
    document.body.classList.toggle('points', points);
    $('title').textContent = t('title');
    for (const [id, k] of [['scan', 'scan'], ['log', 'history'], ['again', 'newRound'], ['set', 'settings']]) { $(id).title = t(k); $(id).setAttribute('aria-label', t(k)); }
    $('scan').hidden = !(ask || eye);
    $('log').hidden = !S.o.history;
    drawSeats(); drawDeck(); drawDock(); drawSheet();
    if (wasHidden && !points) fit($('deck'));
    record(); save();
  }

  /* The winners of a complete round. If points and base strength are the same, there is more than one. */
  function winners() {
    if (!over()) return [];
    const rank = ranking();
    return rank.filter((x) => x.total === rank[0].total && x.base === rank[0].base).map((x) => x.i);
  }

  function drawSeats() {
    const first = winners();
    const tab = (id, on, inner) => `<button role="tab" id="seat-${id}" data-i="${id}" aria-selected="${on}">${inner}</button>`;
    $('seats').innerHTML = S.seats.map((s, i) => tab(i, S.cur === i,
      `${first.includes(i) ? ICON.wreath : ''}<span class="who">${esc(seatName(i))}</span><span class="num">${s.hand.length ? num(R[i].res.total) : '\u2013'}</span>${S.cur === i ? ICON.pen : ''}`)).join('') +
      (S.o.extra ? tab('pile', S.cur === 'pile', `${ICON.pile}<span class="who">${t('discard')}</span><span class="num">${S.pile.length}</span>`) : '') +
      (S.seats.length < MAX_SEATS ? `<button id="add" aria-label="${t('add')}" title="${t('add')}">${ICON.plus}</button>` : '');
  }

  const tile = (k, cls) => `<button class="tile ${suitOf(k)} ${cls || ''}" data-k="${k}" aria-label="${esc(nm(k))}, ${suitName(suitOf(k))}, ${num(CARDS[k].v)}">` +
    `<span class="num${long(CARDS[k].v)}">${num(CARDS[k].v)}</span><span class="nm">${tileName(k)}</span><span class="tag">${cls === 'in' ? ICON.check : emblem(suitOf(k))}</span></button>`;

  function wall() {
    const o = { extra: S.o.extra };
    const of = (s) => Object.values(CARDS).filter((c) => c.s !== 'item' && c.set !== 'promo' && (c.set !== 'extra' || o.extra) &&
      engine.suitOf(c.k, o) === s).sort((a, b) => a.v - b.v).map((c) => c.k);
    const order = o.extra ? ['land', 'building', ...SUITS.slice(1, 8), 'undead', 'outsider', ...SUITS.slice(8)] : SUITS;
    return [...order.map((s) => [s, of(s)]), ['wild', [...of('wild'), ...(S.o.promo ? ['jester', 'phoenix'] : [])]]];
  }

  let drawn = '';
  function drawDeck() {
    const sig = JSON.stringify([lang(), S.o, S.cur === 'pile']);
    if (sig !== drawn) {
      drawn = sig;
      $('deck').innerHTML = wall().map(([s, keys]) => `<div class="suit ${s}"><h3>${suitName(s)}</h3>${keys.map((k) => tile(k)).join('')}</div>`).join('') +
        (S.o.items && S.cur !== 'pile' ? `<h2>${t('itemsHead')}</h2><div class="tiles">${Object.values(CARDS).filter((c) => c.s === 'item').map((c) => tile(c.k)).join('')}</div>` : '');
      fit($('deck'));
    }
    for (const el of $('deck').querySelectorAll('.tile')) {
      const at = where(el.dataset.k), mine = at !== null && at === S.cur;
      el.classList.toggle('in', mine);
      el.classList.toggle('away', at !== null && !mine);
      el.setAttribute('aria-pressed', mine);
      const mark = mine ? ICON.check : at !== null ? `<i>${esc(badge(at))}</i>` : emblem(suitOf(el.dataset.k));
      if (el.lastChild.dataset.m !== mark) { el.lastChild.dataset.m = mark; el.lastChild.innerHTML = mark; }
    }
  }
  /* The few names that are too long for a narrow tile are set a little tighter. */
  function fit(box) {
    for (const el of box.querySelectorAll('.nm')) {
      el.classList.remove('tight');
      if (el.scrollWidth > el.clientWidth) el.classList.add('tight');
    }
  }

  /* A card keeps the colour that is printed on it. If it counts as another suit, a band in that colour runs below. */
  function look(c, cls, o) {
    const own = engine.suitOf(c.k, { extra: o.extra });
    return `class="${cls} ${own}${c.out ? ' out' : ''}${c.suit === own ? '"' : ` turned" style="--n: var(--${c.suit})"`}`;
  }
  const slot = (c) => `<span ${look(c, `slot${long(c.v)}${shown.has(c.k) ? '' : ' new'}`, S.o)}>${num(c.v)}${emblem(c.suit)}</span>`;
  const slots = (list, n) => `<span class="slots" style="--count: ${n}">${list}</span>`;   /* n: how many have to fit into the row */
  let shown = new Set(Object.keys(CARDS));
  function drawDock() {
    fillDock();
    shown = new Set(S.cur === 'pile' ? S.pile : S.seats[S.cur].hand.map((e) => e.k));
  }
  function fillDock() {
    const box = $('dock');
    const scan = ask || eye ? `<button class="btn main" data-do="scan">${ICON.cam}${t('scanShort')}</button>` : '';
    if (S.cur === 'pile') {
      box.innerHTML = S.pile.length
        ? `<div class="bar">${slots(S.pile.map((k) => slot({ k, suit: suitOf(k), v: CARDS[k].v })).join(''), S.pile.length)}<span class="sum"><span class="num">${S.pile.length}</span><span>${t('back')}</span></span></div>`
        : `<div class="ask"><p>${t('emptyDiscard')}</p>${scan}</div>`;
      return;
    }
    const { hand } = S.seats[S.cur];
    if (!hand.length) {
      box.innerHTML = `<div class="ask"><p>${esc(t('empty', { name: seatName(S.cur) }))}</p>${points ? `<button class="btn main" data-do="flip">${t('back')}</button>` : scan}</div>`;
      return;
    }
    const { res } = R[S.cur];
    const all = res.cards.concat(res.items), free = Math.max(0, sizeOf(S.cur).min - res.cards.length);
    box.innerHTML = `<button class="bar" data-do="flip">${slots(all.map(slot).join('') + '<span class="slot free"></span>'.repeat(free), all.length + free)}` +
      `<span class="sum"><span class="num">${num(res.total)}</span><span>${points ? ICON.back + t('back') : t('points') + ICON.next}</span></span></button>`;
  }

  function effect(k, pick) {
    if (!pick) return t('unused');
    const x = nm(pick.card);
    if (k === 'doppelganger') return t('copy', { x });
    if (k === 'bookOfChanges') return t('turn', { x, suit: suitName(pick.suit) });
    if (k === 'island') return t('clear', { x });
    if (k === 'angel') return t('guard', { x });
    return t('as', { x: `${x} (${suitName(suitOf(pick.card))})` });
  }
  function reason(c, p) {
    if (p[1].length) return tally(p[1]);
    if (p[2]) return t(p[2] === 'leader' ? 'noLeader' : 'noWizard');
    const n = (view ? view.players : S.seats.length) - 1;
    return { elvenArchers: t('noWeather'), worldTree: t('allSuits'), jester: t('allOdd'), genie: n === 1 ? t('others1') : t('others', { n }), spyglass: t('twoPlayers'), treasureChest: t('fourItems') }[c.k] || '';
  }
  function cardRow(c, seat, r, hint) {
    const entry = seat.hand.find((e) => e.k === c.k);
    const why = [];
    if (c.out) why.push(esc(c.need ? t('needs', { suit: suitName(c.need) }) : t('blankedBy', { x: tally(c.by) })));
    else why.push([[c.v, []], ...c.parts].map((p, i) => `<b>${i ? plus(p[0]) : num(p[0])}</b> ${esc(i ? reason(c, p) : t('strength'))}`).join(' \u00b7 '));
    if (!c.out && c.cleared && PENALTY.has(c.pen)) why.push(esc(t('wiped', { x: tally(c.clearedBy) })));
    else if (!c.out && c.noArmy && ARMY_WORD.includes(c.pen)) why.push(esc(t('noArmy', { x: nm(c.noArmy.k) })));
    let more = '';
    if (PICKERS.includes(c.k)) {
      const auto = entry.pick === 'auto', pick = auto ? r.picks[c.k] : entry.pick;
      more = view ? `<p class="why"><b>${esc(effect(c.k, pick))}</b></p>` : `<button class="pick" data-pick="${c.k}"><span>${esc(effect(c.k, pick))}<small>${auto ? (r.busy ? t('thinking') : t('auto')) : t('manual')}</small></span>${ICON.down}</button>`;
    }
    if (c === hint) more = `<p class="note">${t('emptyPile')}</p><button class="btn quiet" data-do="pile">${t('addPile')}</button>`;
    if (c.changed && c.suit !== suitOf(c.k)) why.push(esc(t('turned', { suit: suitName(c.suit), x: nm('bookOfChanges') })));
    return `<li ${look(c, 'card', view || S.o)}><span class="chip num">${num(c.v)}${emblem(c.suit)}</span><div><h3>${esc(nm(c.k))}</h3>` +
      `${why.map((w) => `<p class="why">${w}</p>`).join('')}${more}</div><span class="pts num">${num(c.points)}</span></li>`;
  }
  function drawSheet() {
    const rank = ranking();
    const top = rank.length ? Math.max(rank[0].total, 1) : 1;
    const even = rank.length > 1 && rank[0].total === rank[1].total;
    const first = winners(), land = `<svg class="horizon" viewBox="0 0 400 64" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${LAND.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
    const line = ({ i, total }) => {
      const won = first.includes(i), both = `<span class="who">${esc(seatName(i))}</span><span class="num">${num(total)}</span>`;
      return won ? `<li class="won">${land}${ICON.wreath}${both}</li>` : `<li>${both}<span class="line"><i style="width:${Math.max(0, total) / top * 100}%"></i></span></li>`;
    };
    const board = rank.length > 1 ? `<div class="rank"><h2>${t('rank')}</h2><ol>${rank.map(line).join('')}</ol>` +
      `${even ? `<p>${rank[0].base === rank[1].base ? t('dead') : t('tie')}</p>` : ''}<div class="row"><button class="btn main" data-do="again">${t('newRound')}</button></div></div>` : '';
    if (S.cur === 'pile') { $('sheet').innerHTML = `<p class="empty">${t('emptyDiscard')}</p>${board}`; return; }
    const seat = S.seats[S.cur], r = R[S.cur], { res } = r;
    if (!seat.hand.length) { $('sheet').innerHTML = `<p class="empty">${esc(t('noCards', { name: seatName(S.cur) }))}</p>${board}`; return; }
    const n = res.cards.length, left = sizeOf(S.cur).min - n;
    const hint = S.pile.length ? null : res.cards.find((c) => COUNTS_PILE.includes(c.k) && !c.out);
    const facts = [n === 1 ? t('count1') : t('count', { n }), left > 0 ? (left === 1 ? t('missing1') : t('missing', { n: left })) : t('base', { n: num(res.base) })];
    $('sheet').innerHTML = `<div class="head"><div><h2>${esc(seatName(S.cur))}</h2><p>${facts.join(', ')}</p></div><span class="num">${num(res.total)}</span></div>` +
      `<ul>${res.cards.concat(res.items).map((c) => cardRow(c, seat, r, hint)).join('')}</ul>` +
      `<div class="row"><button class="btn quiet" data-do="clear">${t('clearHand')}</button></div>${board}`;
  }

  /* ---------- messages ---------- */
  let timer = 0;
  function say(text, action, run) {
    clearTimeout(timer);
    const box = $('toast');
    box.innerHTML = `<p>${esc(text)}</p>${action ? `<button>${esc(action)}</button>` : ''}`;
    if (action) box.querySelector('button').onclick = () => { hush(); run(); };
    box.hidden = false;
    (dlg.open ? dlg : document.body).append(box);
    timer = setTimeout(hush, action ? 9000 : 4500);
  }
  function hush() { clearTimeout(timer); $('toast').hidden = true; }

  /* ---------- dialogs ---------- */
  let onPress = null, onShut = null, goBack = null;
  function open(title, body, press, shut, back) {
    hush();
    document.body.append($('toast'));
    onPress = press; onShut = shut || null; goBack = back || null;
    dlg.innerHTML = `<div class="dlg"><header>${back ? `<button class="tool" data-do="back" aria-label="${t('goBack')}">${ICON.back}</button>` : ''}<h2>${esc(title)}</h2><button class="tool" data-do="shut" aria-label="${t('close')}">${ICON.x}</button></header>${body}</div>`;
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    fit(dlg);
  }
  const shut = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener('close', () => {
    document.body.append($('toast'));
    const f = onShut; onPress = onShut = goBack = null; dlg.innerHTML = '';
    if (f) f();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) { shut(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.do === 'shut') shut(); else if (b.dataset.do === 'back' && goBack) goBack(); else if (onPress) onPress(b, e);
  });

  function openSeat(i) {
    open(seatName(i), `<label><h3>${t('rename')}</h3><input type="text" id="seatname" maxlength="40" autocomplete="off" enterkeyhint="done" placeholder="${esc(t('seat', { n: i + 1 }))}" value="${esc(S.seats[i].name || '')}"></label>` +
      `<div class="row">${S.seats.length > 1 ? `<button class="btn quiet" data-do="out">${t('removeSeat')}</button>` : ''}<button class="btn main" data-do="shut">${t('done')}</button></div>`,
    (b) => {
      if (b.dataset.do !== 'out') return;
      const name = seatName(i);
      onShut = null; shut();
      undoable(() => { leave(i); S.seats.splice(i, 1); R = []; S.cur = Math.min(i, S.seats.length - 1); }, () => t('removed', { name }));
    });
    const box = $('seatname');
    box.oninput = () => { S.seats[i].name = box.value.trim() || null; render(); };
    box.onkeydown = (e) => { if (e.key === 'Enter') shut(); };
  }

  function openSettings() {
    const sw = (k, label, sub) => `<label class="sw"><span>${t(label)}<small>${t(sub)}</small></span><input type="checkbox" id="opt-${k}" data-opt="${k}" ${S.o[k] ? 'checked' : ''}></label>`;
    open(t('settings'), `<div><h3>${t('language')}</h3><div class="seg"><button data-lang="de" aria-pressed="${lang() === 'de'}">Deutsch</button><button data-lang="en" aria-pressed="${lang() === 'en'}">English</button></div></div>` +
      `<div><h3>${t('inPlay')}</h3>${sw('promo', 'promo', 'promoSub')}${S.o.promo ? sw('deluxe', 'deluxe', 'deluxeSub') : ''}${sw('extra', 'extra', 'extraSub')}${sw('items', 'items', 'itemsSub')}</div>` +
      `<div><h3>${t('history')}</h3><label class="sw"><span>${t('historyOn')}<small>${S.o.history || !past.length ? t('historySub') : many('historyOff', past.length)}</small></span><input type="checkbox" id="opt-history" data-opt="history" ${S.o.history ? 'checked' : ''}></label>` +
      `${S.o.history || past.length ? tools(S.o.history) : ''}</div>` +
      (web && !web.home ? `<button class="btn" data-do="home">${t('home')}</button>` : '') + `<button class="btn quiet" data-do="reset">${t('reset')}</button><p class="fine">${t('about')}${eye ? ' ' + t('aboutEye') : ''}</p>`,
    (b) => {
      if (b.dataset.lang) { S.lang = b.dataset.lang; render(); openSettings(); }
      if (b.dataset.do === 'home') openHome();
      if (b.dataset.do === 'wipe') openWipe(openSettings);
      if (b.dataset.do === 'backup') openBackup(openSettings);
      if (b.dataset.do === 'reset') { shut(); undoable(() => { finishNow(); S = { ...fresh(), lang: S.lang, o: S.o }; R = []; points = false; }, () => t('resetDone')); }
    });
    for (const box of dlg.querySelectorAll('[data-opt]')) {
      box.onchange = () => {
        const which = box.dataset.opt, y = dlg.scrollTop;
        S.o[which] = box.checked;
        S = clean(S);
        if (which === 'history' && !box.checked) keep(past, null);
        render();
        if (which === 'promo' || which === 'history') { openSettings(); dlg.scrollTop = y; $('opt-' + which).focus({ preventScroll: true }); }
      };
    }
  }

  /* ---------- match history: looking at it ---------- */
  const formats = new Map();
  function date(at, how) {
    const place = (navigator.languages || []).find((l) => l.toLowerCase().startsWith(lang())) || { de: 'de-DE', en: 'en-GB' }[lang()];
    const key = place + JSON.stringify(how);
    if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat(place, how));
    return formats.get(key).format(at);
  }
  const clock = (at) => date(at, { timeStyle: 'short' });
  const dayOf = (at) => new Date(at).toDateString();
  function dayName(at) {
    const now = new Date(), year = new Date(at).getFullYear() === now.getFullYear() ? {} : { year: 'numeric' };
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const word = dayOf(at) === dayOf(now) ? t('today') : dayOf(at) === dayOf(yesterday) ? t('yesterday') : date(at, { weekday: 'long' });
    return `${word}, ${date(at, { day: 'numeric', month: 'long', ...year })}`;
  }
  const who = (h) => h.name || t('seat', { n: h.seat + 1 });
  const byPoints = (r) => [...r.hands].sort((a, b) => b.total - a.total || a.base - b.base);
  const won = (list, h) => list.length > 1 && h.total === list[0].total && h.base === list[0].base;
  const picked = (h) => h.cards.map(([k, card, suit]) => ({ k, pick: card ? { card, ...(suit ? { suit } : {}) } : null }));
  const replay = (r, h) => engine.score(picked(h), { extra: r.extra, deluxePhoenix: r.deluxe, players: r.players, discard: r.pile });

  function oneRound(r, n) {
    const list = byPoints(r), open = r === table, done = !open || over(), time = clock(r.at);
    return `<div class="past"><div class="when"><span>${open ? t('current') : t('round', { n })}, ${time}</span>` +
      `${open ? '' : `<button class="tool" data-del="${r.id}" title="${t('delRound')}" aria-label="${t('delRound')}, ${time}">${ICON.bin}</button>`}</div>` +
      list.map((h) => {
        const { cards, items } = replay(r, h);
        return `<button class="play" data-id="${r.id}" data-seat="${h.seat}" aria-label="${esc(t('showHand', { name: who(h), n: num(h.total) }))}">` +
          `<span class="who">${done && won(list, h) ? ICON.wreath : ''}<span>${esc(who(h))}</span></span>` +
          `${slots(cards.concat(items).map((c) => `<span ${look(c, 'slot' + long(c.v), r)}>${num(c.v)}</span>`).join(''), cards.length + items.length)}<span class="num">${num(h.total)}</span></button>`;
      }).join('') + '</div>';
  }
  function oneDay(day, rounds, unfolded) {
    const sums = new Map();
    for (const r of rounds) {
      if (r === table && !over()) continue;
      const list = byPoints(r);
      for (const h of list) {
        const x = sums.get(who(h)) || { n: 0, won: 0 };
        x.n += h.total; x.won += won(list, h);
        sums.set(who(h), x);
      }
    }
    const total = [...sums].sort((a, b) => b[1].n - a[1].n).map(([name, x], i) => `<span><b>${esc(name)} ${num(x.n)}</b>${x.won ? ` (${many('wins', x.won)})` : ''}${i < sums.size - 1 ? ',' : ''}</span>`).join(' ');
    return `<section class="day"><button class="fold" data-day="${day}" aria-expanded="${unfolded}"><span class="name">${dayName(rounds[0].at)}</span><span class="n">${many('rounds', rounds.length)}</span>${ICON.down}` +
      `${total && (!unfolded || rounds.length > 1) ? `<span class="total">${total}</span>` : ''}</button>${unfolded ? rounds.map((r, i) => oneRound(r, rounds.length - i)).join('') : ''}</section>`;
  }
  /* Newest day first and unfolded; "unfolded" and "top" lead back to where one was. */
  function openHistory(unfolded, top) {
    sync(); record(); save();
    const days = new Map();
    for (const r of [...past, ...(table ? [table] : [])].sort((a, b) => b.at - a.at)) days.set(dayOf(r.at), [...(days.get(dayOf(r.at)) || []), r]);
    if (!unfolded) unfolded = new Set([...days.keys()].slice(0, 1));
    const again = () => openHistory(unfolded, dlg.scrollTop);
    open(t('history'), days.size ? `<p class="hint">${t('tapHand')}</p>` + [...days].map(([day, rounds]) => oneDay(day, rounds, unfolded.has(day))).join('') +
      due() + tools(true) : `<p class="empty">${t('pastEmpty')}</p>${loader()}`,
    (b) => {
      const at = dlg.scrollTop, back = () => openHistory(unfolded, at);
      if (b.dataset.day) {
        const { day } = b.dataset;
        if (!unfolded.delete(day)) unfolded.add(day);
        b.parentNode.outerHTML = oneDay(day, days.get(day), unfolded.has(day));
        dlg.querySelector(`[data-day="${day}"]`).focus({ preventScroll: true });
      }
      if (b.dataset.do === 'wipe') openWipe(back);
      if (b.dataset.do === 'backup') openBackup(back);
      if (b.dataset.id) openHand([...past, table].find((r) => r && r.id === +b.dataset.id), +b.dataset.seat, back);
      if (b.dataset.del) {
        const old = past;
        keep(past.filter((r) => r.id !== +b.dataset.del), table);
        again();
        say(t('delDone'), t('undo'), () => { keep(old, table); if (dlg.open) again(); });
      }
    });
    listen();
    dlg.scrollTop = top || 0;
  }
  /* One hand of an old round, card by card. */
  function openHand(r, seat, back) {
    const h = r.hands.find((x) => x.seat === seat), res = replay(r, h);
    view = r;
    const rows = res.cards.concat(res.items).map((c) => cardRow(c, { hand: picked(h) }, { picks: {} }, null)).join('');
    view = null;
    open(who(h), `<div class="head"><div><p>${dayName(r.at)}, ${clock(r.at)}</p><p>${many('count', res.cards.length)}, ${t('base', { n: num(h.base) })}</p></div><span class="num">${num(h.total)}</span></div><ul>${rows}</ul>`, () => {}, null, back);
  }
  function openWipe(back) {
    sync();
    const line = Date.now() - 30 * 864e5, young = past.filter((r) => r.at >= line), old = past.length - young.length;
    open(t('wipe'), `<p>${t('wipeAsk')}</p>${old && young.length ? `<button class="btn" data-do="old">${many('wipeOld', old)}</button>` : ''}` +
      `${safe.auto ? `<p class="fine">${t('wipeAuto')}</p>` : ''}<button class="btn" data-do="all">${many('wipeAll', past.length)}</button><button class="btn quiet" data-do="back">${t('wipeNo')}</button>`,
    (b) => {
      const before = past, some = b.dataset.do === 'old';
      shut();
      keep(some ? young : [], table);
      say(some ? many('oldGone', old) : t('allGone'), t('undo'), () => keep([...before, ...past.filter((r) => !before.includes(r))], table));
    }, null, back);
  }

  /* ---------- backup: everything in one file ----------
     The file can lie anywhere and be loaded on another device. The Android app writes into a chosen file by itself after every round.
     A web page may not do that; there the share menu of the phone passes the file on. */
  const SAFE = 'fantasy-realms-backup', shelf = window.Shelf || null;
  let safe = { at: 0, mark: 0, auto: false, bad: false, where: '' };    /* the last backup: when, of which state, by itself, failed, into which file */
  let soon = 0, loud = false;                                           /* loud: somebody is waiting for an answer */
  const sent = {};                                                      /* what is just being written */
  function note(change) {
    safe = { ...safe, ...change };
    try { localStorage.setItem(SAFE, JSON.stringify(safe)); } catch (e) { /* as above */ }
  }
  /* A number that changes with the history. */
  const mark = () => [...JSON.stringify([past.map((r) => r.id), table])].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
  const pack = () => `{"app":"Realms Scorer","backup":1,"saved":${JSON.stringify(new Date())},\n"game":${JSON.stringify(S)},\n"table":${JSON.stringify(table)},\n` +
    `"history":[\n${past.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
  const fileName = () => `realms-scorer-${new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 10)}.txt`;

  function backUp() {
    loud = true;
    if (shelf) { if (safe.auto) send('always'); else shelf.choose(fileName(), false); return; }
    const file = new File([pack()], fileName(), { type: 'text/plain' }), state = mark();
    const done = () => { note({ at: Date.now(), mark: state }); refresh(); say(t('backupDone')); };
    const download = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
      done();
    };
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file] }).then(done, (e) => { if (e.name !== 'AbortError') download(); });
    } else download();
  }
  function send(which) {
    sent[which] = { at: Date.now(), mark: mark() };
    shelf.write(pack(), which === 'always');
  }
  /* The backup that runs by itself: after every round, and when the app is left. */
  function flush() { if (shelf && safe.auto && !sent.always && mark() !== safe.mark) send('always'); }
  /* The Android app has an answer: a place was chosen ("once", "always") or not ("none"), a backup was "saved" or "failed". */
  window.appNews = () => {
    for (let n = shelf.news(); n; n = shelf.news()) {
      const [head, where] = n.split('\n'), [what, which] = head.split(' ');
      const first = !safe.bad, state = sent[which];
      if (what === 'once' || what === 'always') {
        if (what === 'always') note({ auto: true, bad: false, where: '' });
        loud = true;
        send(what);
      } else if (which) delete sent[which];
      if (what === 'saved') note({ ...state, bad: false, ...(which === 'always' ? { where } : {}) });
      if (what === 'failed' && which === 'always' && safe.auto) note({ bad: true });
      refresh();
      if (what === 'saved' && loud) say(where ? t('backupIn', { x: where }) : t('backupDone'));
      if (what === 'failed' && (loud || first)) say(t(loud ? 'backupNo' : 'autoSaveNo'), ...(loud ? [] : [t('backup'), () => openBackup()]));
      if (what === 'saved' || what === 'failed' || what === 'none') loud = false;
      if (what === 'saved') flush();
    }
  };

  /* Loads a backup. A device without anything of its own takes over all of it, any other one the rounds that it does not have yet. */
  async function restore(file) {
    const b = file.size < 2e7 ? parse(await file.text().catch(() => '')) : null;
    if (!b || b.app !== 'Realms Scorer' || !Array.isArray(b.history)) { say(t('loadNo')); return; }
    sync();
    const open = cleanRound(b.table), rounds = b.history.map(cleanRound).filter(Boolean);
    if (!past.length && !table && !S.pile.length && !S.seats.some((s) => s.name || s.hand.length)) {
      const n = rounds.length + (open ? 1 : 0);
      undoable(() => { S = clean(b.game); S.o.history = true; R = []; keep(rounds, open); }, () => (n ? many('loaded', n) : t('loadedGame')), () => openHistory());
      note({ at: Date.parse(b.saved) || 0, mark: mark() });
      return;
    }
    const own = new Set([...past, table].map((r) => r && r.id)), more = [...rounds, open].filter((r) => r && !own.has(r.id));
    if (!more.length) { say(t('loadedAll')); return; }
    undoable(() => keep([...past, ...more].sort((x, y) => x.at - y.at), table), () => many('loaded', more.length), () => openHistory());
  }
  const loader = () => `<span class="btn file">${t('backupLoad')}<input type="file" id="backup-file" accept="text/plain,.txt" aria-label="${t('backupLoad')}"></span>`;
  function listen() { const box = $('backup-file'); if (box) box.onchange = () => { if (box.files[0]) restore(box.files[0]); box.value = ''; }; }

  const tools = (save) => `<div class="row">${save ? `<button class="btn quiet" data-do="backup">${t('backup')}</button>` : ''}${past.length ? `<button class="btn quiet" data-do="wipe">${t('wipe')}</button>` : ''}</div>`;
  function lastBackup() {
    if (!safe.at) return t('backupNever');
    const n = [...past, table].filter((r) => r && r.at > safe.at).length;
    return t('backupLast', { x: `${dayName(safe.at)}, ${clock(safe.at)}` }) + (n && !safe.auto ? ' ' + many('backupNew', n) : '');
  }
  /* A line in the history for those who make backups and have new rounds since, or whose automatic backup fails. */
  const due = () => (safe.auto ? safe.bad : safe.at && [...past, table].some((r) => r && r.at > safe.at)) ? `<p class="fine">${safe.auto ? t('autoSaveNo') : lastBackup()}</p>` : '';
  function refresh() { if ($('backup')) openBackup(goBack); }
  function openBackup(back) {
    const apple = web && web.apple;
    open(t('backup'), `<p id="backup">${t('backupWhat', { x: t(apple ? 'cloudApple' : 'cloud') })}</p>` +
      (shelf ? `<label class="sw"><span>${t('autoSave')}<small>${!safe.auto ? t('autoSaveOff') : safe.bad ? t('autoSaveBad') : safe.where ? esc(t('autoSaveOn', { x: safe.where })) : t('autoSaveAt')}</small></span><input type="checkbox" id="opt-auto" ${safe.auto ? 'checked' : ''}></label>` : '') +
      `<p class="fine">${lastBackup()}</p><button class="btn main" data-do="save">${t('backupNow')}</button>${apple ? `<p class="fine">${t('backupApple')}</p>` : ''}${loader()}`,
    (b) => { if (b.dataset.do === 'save') backUp(); }, null, back);
    listen();
    if (shelf) $('opt-auto').onchange = (e) => {
      if (e.target.checked) { e.target.checked = false; shelf.choose('realms-scorer.txt', true); return; }
      shelf.forget();
      note({ auto: false, bad: false, where: '' });
      refresh();
    };
  }

  /* The version for the home screen: how to get it there. */
  function openHome() {
    if (web.install()) { shut(); return; }
    open(t('home'), `<ol class="steps">${TEXT[lang()][web.apple ? 'homeApple' : 'homeOther'].map((x) => `<li>${x}</li>`).join('')}</ol><button class="btn main" data-do="shut">${t('done')}</button>`, () => {});
  }

  /* Choosing by hand for the cards that let you choose. */
  function openPick(k) {
    const seat = S.seats[S.cur], entry = seat.hand.find((e) => e.k === k);
    const now = entry.pick && entry.pick !== 'auto' ? entry.pick : null;
    const wild = k === 'mirage' || k === 'shapeshifter';
    const eff = R[S.cur].res.cards;
    const fits = (c) => c.k !== k && (k !== 'island' || c.suit === 'flood' || c.suit === 'flame' || c.phoenix) &&
      !(k === 'bookOfChanges' && c.phoenix === 'deluxe');
    const keys = wild ? engine.wildTargets(k, { extra: S.o.extra }) : eff.filter(fits).map((c) => c.k);
    let card = now ? now.card : null;
    const set = (pick) => { entry.pick = pick; render(); shut(); };
    const draw = () => {
      const rows = wild
        ? SUITS.concat(EXTRA_SUITS).map((s) => keys.filter((x) => suitOf(x) === s)).filter((x) => x.length).map((x) => `<div class="tiles">${x.map((y) => tile(y, y === card ? 'in' : '')).join('')}</div>`).join('')
        : `<div class="tiles">${keys.map((y) => tile(y, y === card ? 'in' : '')).join('')}</div>`;
      const suits = SUITS.concat(S.o.extra ? EXTRA_SUITS : []);
      open(nm(k), `<div class="choice"><button class="btn" data-do="auto" aria-pressed="${entry.pick === 'auto'}">${t('best')}</button><button class="btn" data-do="none" aria-pressed="${entry.pick === null}">${t('none')}</button></div>` +
        `<div><h3>${keys.length ? t('pickCard') : t('noTarget')}</h3><div style="display:grid;gap:4px">${rows}</div></div>` +
        (k === 'bookOfChanges' && card ? `<div id="newsuit"><h3>${esc(t('pickSuit', { x: nm(card) }))}</h3><div class="suits">${suits.map((s) => `<button class="${s}" data-suit="${s}" aria-pressed="${!!now && now.card === card && now.suit === s}">${suitName(s)}</button>`).join('')}</div></div>` : ''),
      (b) => {
        if (b.dataset.do === 'auto') set('auto');
        else if (b.dataset.do === 'none') set(null);
        else if (b.dataset.suit) set({ card, suit: b.dataset.suit });
        else if (b.dataset.k && k === 'bookOfChanges') { card = b.dataset.k; draw(); $('newsuit').scrollIntoView({ block: 'end' }); }
        else if (b.dataset.k) set({ card: b.dataset.k });
      });
    };
    draw();
  }

  /* ---------- scanning ---------- */
  const known = (list) => [...new Set((Array.isArray(list) ? list : []).map(String))].filter((k) => CARDS[k] && inPlay(k, S.o) && !(S.cur === 'pile' && CARDS[k].s === 'item'));
  /* Puts scanned cards into the open hand or pile and says what happened. */
  function take(sure, unsure) {
    const all = [...sure, ...unsure];
    if (!all.length) { say(t('foundNone')); return; }
    const elsewhere = [], full = [];
    undoable(() => {
      for (const k of all) {
        const at = where(k);
        if (at === S.cur) continue;
        if (at !== null) elsewhere.push(k); else if (!put(k)) full.push(k);
      }
    }, () => {
      const names = (list) => list.map(nm).join(', ');
      const look = unsure.filter((k) => where(k) === S.cur);
      return [all.length === 1 ? t('found1') : t('found', { n: all.length }), look.length ? t('check', { x: names(look) }) : '',
        elsewhere.length ? t('skipped', { x: names(elsewhere) }) : '', full.length ? t('tooMany', { x: names(full) }) : ''].filter(Boolean).join(' ');
    });
  }

  /* ---------- in the web version Claude reads a photo ---------- */
  async function findClaude() {
    try {
      const sample = window.claude && window.claude.use && await window.claude.use('sample');
      const caps = sample && await sample.limits();
      if (caps && caps.images) { ask = sample; render(); }
    } catch (e) { /* no scan in this view */ }
  }
  function openScan() {
    if (eye) { hush(); eye.open(); return; }
    open(t('scan'), `<p>${t('scanTip')}</p><div class="row"><span class="btn main file">${ICON.cam}${t('takePhoto')}<input type="file" id="shot-cam" accept="image/*" capture="environment" aria-label="${t('takePhoto')}"></span>` +
      `<span class="btn file">${t('choosePhoto')}<input type="file" id="shot-pic" accept="image/*" aria-label="${t('choosePhoto')}"></span></div>`, () => {});
    for (const id of ['shot-cam', 'shot-pic']) $(id).onchange = (e) => { if (e.target.files[0]) readPhoto(e.target.files[0]); };
  }
  /* Phone photos are large; a smaller JPEG is quicker to send and reads just as well. */
  async function shrink(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    const f = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/jpeg', 0.88));
  }
  function question() {
    const rows = Object.values(CARDS).filter((c) => inPlay(c.k, S.o) && (S.cur !== 'pile' || c.s !== 'item'))
      .map((c) => [c.k, c.v, TEXT.en.suits[suitOf(c.k)], c.en.replace(/\|/g, ''), c.de.replace(/\|/g, '')].join(' | '));
    return 'The photo shows cards from the card game Fantasy Realms (German edition: Fantastische Reiche; other languages are possible). ' +
      'On each card the strength is the number in the ring at the top left, the name stands on the ribbon at the top, and the suit is the word on the coloured strip along the left edge. ' +
      'Strength plus suit identify almost every card, whatever its language. Find every card whose face can be seen, at any angle, also when cards overlap. ' +
      'Names inside the rules text of a card do not count as cards. Do not guess a card from its artwork alone.\n' +
      'Reply with only JSON like {"cards":["forge","king"],"unsure":["swamp"]}: "cards" for those you read clearly, "unsure" for those partly hidden or blurred, [] where there are none. ' +
      'Use the keys in the first column of this list (key | strength | suit | English name | German name):\n' + rows.join('\n');
  }
  async function readPhoto(file) {
    const url = URL.createObjectURL(file);
    const job = sending = new AbortController();
    open(t('scan'), `<img class="shot" src="${url}" alt=""><div class="wait" role="status"><i></i>${t('reading')}</div><button class="btn" data-do="shut">${t('stop')}</button>`,
      () => {}, () => { job.abort(); URL.revokeObjectURL(url); });
    let got;
    try {
      const small = await shrink(url).catch(() => file);
      got = await ask.json(question(), { images: [small], signal: job.signal });
    } catch (e) {
      const code = (e && e.code) || '';
      if (code === 'cancelled' || job.signal.aborted) return;
      shut();
      if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'images_unavailable'].includes(code)) { ask = null; render(); return; }
      say(t(code === 'rate_limited' ? 'errLimit' : code === 'image_rejected' ? 'errPhoto' : 'errScan'));
      return;
    }
    if (job.signal.aborted) return;
    shut();
    const sure = known(got && got.cards);
    take(sure, known(got && got.unsure).filter((k) => !sure.includes(k)));
  }

  /* ---------- wiring ---------- */
  function showTab() { $('seat-' + S.cur).scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function flip(to) {
    points = to === undefined ? !points : to;
    render();
    scrollTo(0, 0);
  }
  function newRound() {
    if (!S.pile.length && !S.seats.some((s) => s.hand.length)) return;
    const kept = S.o.history && !!table;
    undoable(() => { finishNow(); for (const s of S.seats) s.hand = []; S.pile = []; S.cur = 0; points = false; }, () => t(kept ? 'clearedKept' : 'cleared'));
    scrollTo(0, 0);
  }
  function act(what) {
    if (what === 'flip') flip();
    if (what === 'scan') openScan();
    if (what === 'again') newRound();
    if (what === 'pile') { S.cur = 'pile'; flip(false); showTab(); }
    if (what === 'clear') { const i = S.cur; undoable(() => { S.seats[i].hand = []; points = false; }, () => t('handCleared', { name: seatName(i) })); }
  }
  $('seats').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'add') { S.seats.push({ name: null, hand: [] }); S.cur = S.seats.length - 1; points = false; }
    else {
      const i = b.dataset.i === 'pile' ? 'pile' : +b.dataset.i;
      if (i === S.cur && i !== 'pile') { openSeat(i); return; }
      S.cur = i;
    }
    hush(); render();
    $('seat-' + S.cur).focus({ preventScroll: true });
    showTab();
  });
  $('deck').addEventListener('click', (e) => { const b = e.target.closest('.tile'); if (b) tap(b.dataset.k); });
  $('dock').addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) act(b.dataset.do); });
  $('sheet').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pick) openPick(b.dataset.pick);
    else act(b.dataset.do);
  });
  $('scan').onclick = openScan;
  $('again').onclick = newRound;
  $('log').onclick = () => openHistory();
  $('set').onclick = openSettings;
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; fit($('deck')); } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fit($('deck')));

  /* The Android app asks this when the back button is pressed: true means it was used up here. */
  window.appBack = () => {
    if (eye && eye.close()) return true;
    if (dlg.open) { if (goBack) goBack(); else shut(); return true; }
    if (points) { flip(false); return true; }
    return false;
  };

  /* ---------- start ---------- */
  if (window.FR.reader) {
    eye = window.FR.reader({
      t, tile, fit, take,
      /* The cards that may turn up, by all their names, and the words on cards that are not names. */
      names: () => known(Object.keys(CARDS)).filter((k) => CARDS[k].s !== 'item').flatMap((k) => ['en', 'de'].map((l) => [k, CARDS[k][l].replace(/\|/g, '')])),
      other: () => ['en', 'de'].flatMap((l) => Object.values(TEXT[l].suits)).concat('Bonus', 'Penalty', 'Strafe'),
      has: (k) => where(k) === S.cur,
      /* With these in the hand: how many cards it still needs, and how many it has room for. The pile takes any number. */
      space: (list) => {
        if (S.cur === 'pile') return { need: Infinity, room: Infinity };
        const { min, max } = sizeOf(S.cur, list), n = cardsOf(S.cur).length + list.length;
        return { need: min - n, room: max - n };
      },
    });
  }
  const hot = window.claude && window.claude.hot;
  function start(kept) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch (e) { /* nothing saved */ }
    S = clean(kept && kept.seats ? kept : saved);
    sync();
    if (S.o.history) table = cleanRound(parse(read(TABLE)));
    safe = { ...safe, ...parse(read(SAFE)) };
    render();
    if (shelf) { window.appNews(); if (safe.auto) flush(); else shelf.forget(); }
    findClaude();
    if (web && web.apple && !web.home && !saved) say(t('homeTip'), t('homeHow'), openHome);
  }
  if (hot && hot.snapshot) hot.snapshot(() => S);
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || null);
})();
