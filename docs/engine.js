/* Scoring engine for the card game Fantasy Realms (Fantastische Reiche).
   No DOM in here: score(hand, opts) in, numbers and reasons out.

   Resolving order, as in the rulebook:
     1. Doppelgaenger, Mirage, Shapeshifter   2. Book of Changes
     3. clear penalties (Island and others)   4. penalties, starting with cards that no other card blanks
   Cards that blank each other in a circle are all blanked and do nothing else.

   Based on Fantasy Realms Scoring (c) 2021 benjamin-klamerek and on
   fantasy-realms.github.io (c) 2026 fantasy-realms, both MIT License (see LICENSES.txt). */
(function (root) {
  'use strict';
  const { CARDS, SUITS, EXTRA_SUITS } = root.FR;

  const MIRAGE_SUITS = ['army', 'flame', 'flood', 'land', 'weather'];
  const SHIFTER_SUITS = ['artifact', 'beast', 'leader', 'weapon', 'wizard'];
  const WILDFIRE_SAFE = ['flame', 'wizard', 'weather', 'weapon', 'artifact', 'wild'];
  const WILDFIRE_SAFE_NAMES = ['mountain', 'greatFlood', 'island', 'unicorn', 'dragon'];
  const PENALTY = new Set(['swamp', 'greatFlood', 'rainstorm', 'blizzard', 'smoke', 'wildfire', 'knights',
    'lightCavalry', 'dwarvishInfantry', 'warlockLord', 'empress', 'basilisk', 'dragon', 'warship',
    'warDirigible', 'phoenix', 'crypt', 'garden', 'demon']);
  const PICKERS = ['doppelganger', 'mirage', 'shapeshifter', 'bookOfChanges', 'island', 'angel'];

  /* With the extra suits in play the Bell Tower is a Building instead of a Land. */
  const suitOf = (k, o) => (k === 'bellTower' && o.extra ? 'building' : CARDS[k].s);

  /* Does this card count as that suit? The Phoenix is also a Flame and a Weather. */
  const is = (c, s) => c.suit === s || (c.phoenix && (s === 'flame' || s === 'weather'));

  /* ---------- 4a. cards that blank others: hits(target, source, hand) ---------- */
  const flamesExceptLightning = (t) => is(t, 'flame') && t.name !== 'lightning';
  const BLANKS = {
    greatFlood: (t, c, h) => (t.suit === 'army' && !c.noArmy) || (t.suit === 'land' && t.name !== 'mountain') ||
      flamesExceptLightning(t) || (h.o.extra && t.suit === 'building'),
    rainstorm: (t) => flamesExceptLightning(t),
    blizzard: (t) => t.suit === 'flood',
    wildfire: (t) => !(WILDFIRE_SAFE.includes(t.suit) || t.phoenix || WILDFIRE_SAFE_NAMES.includes(t.name)),
    basilisk: (t, c) => (t.suit === 'army' && !c.noArmy) || t.suit === 'leader' || (t.suit === 'beast' && t !== c),
    crypt: (t) => t.suit === 'leader',
  };

  /* ---------- 4b. cards that blank themselves: a suit they need, cards they cannot stand ---------- */
  const NEEDS = { smoke: 'flame', warship: 'flood', warDirigible: 'army' };
  const AVOIDS = {
    warDirigible: (t) => is(t, 'weather') && t.phoenix !== 'deluxe',
    phoenix: (t) => t.suit === 'flood',
    garden: (t) => t.suit === 'undead' || t.name === 'necromancer' || t.name === 'demon',
  };

  /* ---------- 5. points: each rule returns [points, cards that caused it] ---------- */
  const per = (n, cards) => (cards.length ? [[n * cards.length, cards]] : []);
  const once = (n, cards) => (cards.length ? [[n, cards.slice(0, 1)]] : []);
  const ELEMENTAL = (s) => (h, c) => per(15, h.suit(s, c));
  const SETS = [0, 0, 0, 10, 40, 100];
  const RUNS = [0, 0, 0, 10, 30, 60, 100, 150];

  const BONUS = {
    mountain: (h) => h.all(50, 'smoke', 'wildfire'),
    cavern: (h) => once(25, h.named('dwarvishInfantry', 'dragon')),
    bellTower: (h) => once(15, [...h.suit('wizard'), ...(h.o.extra ? h.suit('undead') : [])]),
    forest: (h) => per(12, [...h.suit('beast'), ...h.named('elvenArchers').slice(0, 1)]),
    earthElemental: ELEMENTAL('land'),
    waterElemental: ELEMENTAL('flood'),
    airElemental: ELEMENTAL('weather'),
    fireElemental: ELEMENTAL('flame'),
    fountainOfLife: (h) => {
      const suits = ['weapon', 'flood', 'flame', 'land', 'weather'].concat(h.o.extra ? ['building'] : []);
      let best = null;
      for (const c of h.live) if (suits.some((s) => is(c, s)) && (!best || c.v > best.v)) best = c;
      return best && best.v > 0 ? [[best.v, [best]]] : [];
    },
    rainstorm: (h) => per(10, h.suit('flood')),
    whirlwind: (h) => {
      const other = h.named('blizzard', 'greatFlood');
      return other.length ? h.all(40, 'rainstorm', other[0].name) : [];
    },
    candle: (h) => {
      const wizard = h.suit('wizard');
      const pair = wizard.length ? h.all(100, 'bookOfChanges', 'bellTower') : [];
      return pair.length ? [[100, [...pair[0][1], wizard[0]]]] : [];
    },
    forge: (h) => per(9, [...h.suit('weapon'), ...h.suit('artifact')]),
    lightning: (h) => once(30, h.named('rainstorm')),
    elvenArchers: (h) => (h.suit('weather').length ? [] : [[5, []]]),
    rangers: (h) => per(10, [...h.suit('land'), ...(h.o.extra ? h.suit('building') : [])]),
    collector: (h) => {
      const out = [];
      for (const s of [...SUITS, ...EXTRA_SUITS, 'wild']) {
        const seen = new Map(h.suit(s).map((c) => [c.name, c]));
        if (seen.size > 2) out.push([SETS[Math.min(seen.size, 5)], [...seen.values()]]);
      }
      return out;
    },
    beastmaster: (h) => per(9, h.suit('beast')),
    enchantress: (h) => per(5, [...h.suit('land'), ...h.suit('weather'), ...h.suit('flood'), ...h.suit('flame')]),
    king: (h) => per(h.named('queen').length ? 20 : 5, h.suit('army')),
    queen: (h) => per(h.named('king').length ? 20 : 5, h.suit('army')),
    princess: (h, c) => per(8, [...h.suit('army'), ...h.suit('wizard'), ...h.suit('leader', c)]),
    warlord: (h) => h.sum(h.suit('army')),
    empress: (h) => per(10, h.suit('army')),
    unicorn: (h) => {
      const best = once(30, h.named('princess'));
      return best.length ? best : once(15, h.named('empress', 'queen', 'enchantress'));
    },
    warhorse: (h) => once(14, [...h.suit('leader'), ...h.suit('wizard')]),
    hydra: (h) => once(28, h.named('swamp')),
    magicWand: (h) => once(25, h.suit('wizard')),
    swordOfKeth: (h) => h.keth('shieldOfKeth', 10),
    shieldOfKeth: (h) => h.keth('swordOfKeth', 15),
    elvenLongbow: (h) => once(30, h.named('elvenArchers', 'warlord', 'beastmaster')),
    gemOfOrder: (h) => {
      /* Take runs of consecutive strengths out one after another; every run of 3+ scores. */
      const left = h.live.slice().sort((a, b) => a.v - b.v);
      const out = [];
      for (;;) {
        let run = [];
        for (const c of left) {
          const last = run.length ? run[run.length - 1].v : null;
          if (last !== null && c.v === last + 1) run.push(c);
          else if (run.length < 3 && c.v !== last) run = [c];
        }
        if (run.length < 3) return out;
        out.push([RUNS[Math.min(run.length, 7)], run]);
        for (const c of run) left.splice(left.indexOf(c), 1);
      }
    },
    worldTree: (h) => {
      const seen = new Set();
      for (const c of h.live) {
        for (const s of c.phoenix ? new Set([c.suit, 'flame', 'weather']) : [c.suit]) {
          if (seen.has(s)) return [];
          seen.add(s);
        }
      }
      return [[h.o.extra ? 70 : 50, []]];
    },
    jester: (h, me) => {
      const odd = h.live.filter((c) => c.v % 2 !== 0);
      return odd.length === h.cards.length ? [[50, []]] : per(3, odd.filter((c) => c !== me));
    },

    chapel: (h) => {
      const c = [...h.suit('leader'), ...h.suit('wizard'), ...h.suit('outsider'), ...h.suit('undead')];
      return c.length === 2 ? [[40, c]] : [];
    },
    dungeon: (h) => {
      const out = [];
      for (const s of ['undead', 'beast', 'artifact']) {
        const c = h.suit(s);
        if (c.length) out.push([5 + 5 * c.length, c]);
      }
      return out.concat(per(5, h.named('necromancer', 'warlockLord', 'demon')));
    },
    castle: (h, me) => {
      const out = [...once(10, h.suit('leader')), ...once(10, h.suit('army')), ...once(10, h.suit('land'))];
      const b = h.suit('building', me);
      if (b.length) out.push([5 + 5 * b.length, b]);
      return out;
    },
    crypt: (h) => h.sum(h.suit('undead')),
    garden: (h) => per(11, [...h.suit('leader'), ...h.suit('beast')]),
    genie: (h) => (h.o.players > 1 ? [[10 * (h.o.players - 1), []]] : []),
    judge: (h) => per(10, h.live.filter((c) => PENALTY.has(c.pen) && !c.cleared)),
    lich: (h, me) => per(10, [...h.suit('undead', me), ...h.named('necromancer').slice(0, 1)]),
    darkQueen: (h) => h.discard(5, ['land', 'flood', 'flame', 'weather'], 'unicorn'),
    ghoul: (h) => h.discard(4, ['wizard', 'leader', 'army', 'beast', 'undead']),
    specter: (h) => h.discard(6, ['wizard', 'artifact', 'outsider']),
    deathKnight: (h) => h.discard(7, ['weapon', 'army']),
  };

  const LOSS = {
    knights: (h) => (h.suit('leader').length ? [] : [[-8, [], 'leader']]),
    dragon: (h) => (h.suit('wizard').length ? [] : [[-40, [], 'wizard']]),
    lightCavalry: (h) => per(-2, h.suit('land')),
    dwarvishInfantry: (h, c) => (c.noArmy ? [] : per(-2, h.suit('army', c))),
    swamp: (h, c) => per(-3, [...h.suit('flame'), ...(c.noArmy ? [] : h.suit('army'))]),
    blizzard: (h, c) => per(-5, [...h.suit('leader'), ...h.suit('beast'), ...h.suit('flame'),
      ...(c.noArmy ? [] : h.suit('army'))]),
    empress: (h, c) => per(-5, h.suit('leader', c)),
    warlockLord: (h, c) => per(-10, [...h.suit('leader'), ...h.suit('wizard', c)]),
  };

  /* The cards of a circle: everything that reaches such a card is reached by it as well. */
  function circle(open, from) {
    const reach = new Map(open.map((x) => {
      const seen = new Set(), todo = [x];
      while (todo.length) for (const c of from(todo.pop())) if (open.includes(c) && !seen.has(c)) { seen.add(c); todo.push(c); }
      return [x, seen];
    }));
    return open.filter((x) => [...reach.get(x)].every((c) => reach.get(c).has(x)));
  }

  /* ---------- a hand being scored ---------- */
  class Hand {
    constructor(entries, o) {
      this.o = o;
      this.cards = entries.map(({ k, pick }) => ({
        k, pick: pick || null, name: k, suit: suitOf(k, o), v: CARDS[k].v, pen: k,
        phoenix: k === 'phoenix' ? (o.deluxePhoenix ? 'deluxe' : 'promo') : null,
        out: false, by: [], need: null, avoid: false, cleared: false, clearedBy: [], noArmy: null, safeBy: null,
      }));
      this.live = this.cards;
      this.applyPicks();
      this.clear();
      this.blank();
    }

    get(k) { return this.cards.find((c) => c.k === k); }

    /* Active cards of a suit; a blanked promo Phoenix keeps its suits. */
    suit(s, except) {
      return this.cards.filter((c) => c !== except && (!c.out || c.phoenix === 'promo') && is(c, s));
    }
    named(...names) { return this.live.filter((c) => names.includes(c.name)); }
    all(n, a, b) {
      const x = this.named(a), y = this.named(b);
      return x.length && y.length ? [[n, [x[0], y[0]]]] : [];
    }
    sum(cards) { return cards.length ? [[cards.reduce((n, c) => n + (c.out ? 0 : c.v), 0), cards]] : []; }
    keth(other, alone) {
      const leader = this.suit('leader'), pair = this.named(other);
      if (!leader.length) return [];
      return pair.length ? [[40, [leader[0], pair[0]]]] : [[alone, [leader[0]]]];
    }
    discard(n, suits, extraName) {
      const hit = this.o.discard.filter((k) => suits.includes(suitOf(k, this.o)) || k === extraName);
      return hit.length ? [[n * hit.length, hit.map((k) => ({ k }))]] : [];
    }

    applyPicks() {
      const { o } = this;
      const d = this.get('doppelganger');
      if (d && d.pick && d.pick.card !== 'doppelganger') {
        const t = this.get(d.pick.card);
        if (t) Object.assign(d, { name: t.k, suit: suitOf(t.k, o), v: CARDS[t.k].v, pen: t.k, used: true });
      }
      for (const [k, suits, more] of [['mirage', MIRAGE_SUITS, 'building'], ['shapeshifter', SHIFTER_SUITS, 'undead']]) {
        const c = this.get(k), t = c && c.pick && CARDS[c.pick.card];
        if (!t) continue;
        const s = suitOf(t.k, o);
        if (suits.includes(s) || (o.extra && s === more)) Object.assign(c, { name: t.k, suit: s, used: true });
      }
      const b = this.get('bookOfChanges');
      if (b && b.pick && b.pick.suit && b.pick.card !== 'bookOfChanges') {
        const t = this.get(b.pick.card);
        if (t && t.phoenix !== 'deluxe') { t.suit = b.pick.suit; t.changed = true; b.used = true; }
      }
    }

    clear() {
      const { cards } = this;
      const wipe = (by, test) => {
        const src = this.get(by);
        if (src) for (const c of cards) if (PENALTY.has(c.pen) && test(c)) { c.cleared = true; c.clearedBy.push(src); }
      };
      wipe('protectionRune', () => true);
      wipe('cavern', (c) => is(c, 'weather'));
      wipe('mountain', (c) => c.suit === 'flood');
      wipe('beastmaster', (c) => c.suit === 'beast');
      const island = this.get('island');
      if (island && island.pick) {
        const t = this.get(island.pick.card);
        if (t && (is(t, 'flood') || is(t, 'flame'))) { island.used = true; wipe('island', (c) => c === t); }
      }
      const rangers = this.get('rangers'), warship = this.get('warship');
      for (const c of cards) c.noArmy = rangers || (warship && c.suit === 'flood' ? warship : null) || null;

      const angel = this.get('angel');
      const crowd = this.get('lich') || (this.o.extra ? this.get('necromancer') : null);
      for (const c of cards) {
        if (c.k === 'angel') c.safeBy = c;
        else if (angel && angel.pick && angel.pick.card === c.k) { c.safeBy = angel; angel.used = true; }
        else if (crowd && c.suit === 'undead') c.safeBy = crowd;
      }
    }

    blank() {
      const { cards } = this;
      const knock = (c, by) => { c.out = true; c.by = by; };

      /* The Demon goes first: every suit you hold only once is lost. */
      for (const d of cards) {
        if (d.pen !== 'demon' || d.cleared) continue;
        const single = (s) => cards.filter((c) => is(c, s)).length === 1;
        const lost = cards.filter((c) => !c.out && !c.safeBy && c.suit !== 'outsider' && c.phoenix !== 'deluxe' &&
          (single(c.suit) || (c.phoenix && (single('flame') || single('weather')))));
        for (const c of lost) knock(c, [d]);
      }

      /* Cards that blank others. Settle whatever is certain; what then remains is a circle. */
      const hitters = cards.filter((c) => BLANKS[c.pen] && !c.cleared && !c.out);
      let open = cards.filter((c) => !c.out);
      const threat = new Map(open.map((t) => [t, t.safeBy || t.phoenix === 'deluxe' ? []
        : hitters.filter((c) => BLANKS[c.pen](t, c, this))]));
      const threats = (t) => threat.get(t).filter((c) => !c.out);
      while (open.length) {
        let done = null;
        for (const t of open) {
          const sure = threats(t).filter((c) => !open.includes(c));
          if (sure.length) { knock(t, sure); done = [t]; } else if (!threats(t).length) done = [t];
          if (done) break;
        }
        if (!done) {
          done = circle(open, threats);
          const cause = done.map((t) => threats(t));
          done.forEach((t, i) => knock(t, cause[i]));
        }
        open = open.filter((t) => !done.includes(t));
      }

      /* Cards that blank themselves, again settling what is certain first. */
      let ask = cards.filter((c) => !c.out && !c.cleared && !c.safeBy && (NEEDS[c.pen] || AVOIDS[c.pen]));
      const here = (test) => cards.filter((t) => (!t.out || t.phoenix === 'promo') && test(t));
      const needOf = (c) => (NEEDS[c.pen] === 'army' && c.noArmy ? null : NEEDS[c.pen]);
      const foes = (c) => (AVOIDS[c.pen] ? here(AVOIDS[c.pen]) : []);
      const friends = (c) => (needOf(c) ? here((t) => is(t, needOf(c))) : []);
      const certain = (t) => t.phoenix === 'promo' || t.out || !ask.includes(t);
      while (ask.length) {
        let done = null;
        for (const c of ask) {
          const sure = foes(c).filter(certain), help = friends(c);
          if (sure.length) { knock(c, sure); c.avoid = true; done = [c]; }
          else if (needOf(c) && !help.length) { knock(c, []); c.need = needOf(c); done = [c]; }
          else if (!foes(c).length && (!needOf(c) || help.some((t) => t === c || certain(t)))) done = [c];
          if (done) break;
        }
        if (!done) {
          const ring = circle(ask, (c) => [...foes(c), ...friends(c)].filter((t) => t !== c || foes(c).includes(c)));
          const angry = ring.filter((c) => foes(c).some((t) => ring.includes(t)));
          const cause = angry.map(foes);
          angry.forEach((c, i) => { knock(c, cause[i]); c.avoid = true; });
          done = angry.length ? angry : ring;
        }
        ask = ask.filter((c) => !done.includes(c));
      }
      this.live = cards.filter((c) => !c.out);
    }
  }

  const add = (parts) => parts.reduce((n, p) => n + p[0], 0);

  /* Full result with the reasons behind each number. */
  function score(entries, opts) {
    const o = { extra: false, deluxePhoenix: false, players: 2, discard: [], ...opts };
    const inHand = entries.filter((e) => CARDS[e.k].s !== 'item');
    const items = entries.filter((e) => CARDS[e.k].s === 'item');
    const h = new Hand(inHand, o);
    let total = 0, base = 0;
    for (const c of h.cards) {
      c.parts = c.out ? [] : [...(BONUS[c.k] ? BONUS[c.k](h, c) : []), ...(!c.cleared && LOSS[c.pen] ? LOSS[c.pen](h, c) : [])];
      c.points = c.out ? 0 : c.v + add(c.parts);
      total += c.points;
      if (!c.out) base += c.v;
    }
    const table = items.map(({ k }) => {
      const c = { k, name: k, suit: 'item', v: CARDS[k].v, parts: [], by: [], clearedBy: [], out: false };
      if (k === 'spyglass' && o.players === 2) c.parts = [[-9, []]];
      if (k === 'treasureChest' && items.length > 3) c.parts = [[25, []]];
      c.points = c.v + add(c.parts);
      total += c.points;
      return c;
    });
    return { total, base, cards: h.cards, items: table };
  }

  /* ---------- best use of the cards that let you choose ---------- */

  /* Names each card asks for: only those can make one wild-card choice better than another of its suit. */
  const ASKS = {
    mountain: ['smoke', 'wildfire'], cavern: ['dwarvishInfantry', 'dragon'], forest: ['elvenArchers'],
    greatFlood: ['mountain', 'lightning'], rainstorm: ['lightning'], whirlwind: ['rainstorm', 'blizzard', 'greatFlood'],
    wildfire: WILDFIRE_SAFE_NAMES, candle: ['bookOfChanges', 'bellTower'], lightning: ['rainstorm'],
    king: ['queen'], queen: ['king'], unicorn: ['princess', 'empress', 'queen', 'enchantress'], hydra: ['swamp'],
    swordOfKeth: ['shieldOfKeth'], shieldOfKeth: ['swordOfKeth'], elvenLongbow: ['elvenArchers', 'warlord', 'beastmaster'],
    dungeon: ['necromancer', 'warlockLord', 'demon'], garden: ['necromancer', 'demon'], lich: ['necromancer'],
  };

  const inPlay = (o) => Object.values(CARDS).filter((c) => c.s !== 'item' && c.k !== 'phoenix' && c.k !== 'jester' &&
    c.s !== 'wild' && (c.set !== 'extra' || o.extra));

  function wildTargets(k, o) {
    const suits = (k === 'mirage' ? MIRAGE_SUITS : SHIFTER_SUITS).concat(o.extra ? [k === 'mirage' ? 'building' : 'undead'] : []);
    return inPlay(o).filter((c) => suits.includes(suitOf(c.k, o))).map((c) => c.k);
  }

  function wildChoices(k, keys, o) {
    const wanted = new Set(keys.flatMap((x) => ASKS[x] || []));
    const out = [], plain = new Set();
    /* Cards nobody holds come first, so that a plain "any Flood" is a new name for the Collector. */
    for (const t of wildTargets(k, o).sort((a, b) => keys.includes(a) - keys.includes(b))) {
      if (wanted.has(t)) out.push({ card: t });
      else if (!plain.has(suitOf(t, o))) { plain.add(suitOf(t, o)); out.push({ card: t }); }
    }
    return out;
  }

  /* Tries every sensible choice. A generator, so that a page can spread long searches over time:
     yields now and then, returns { picks, total }. Choices given in entries stay as they are. */
  function* search(entries, opts) {
    const o = { extra: false, deluxePhoenix: false, players: 2, discard: [], ...opts };
    const hand = entries.map((e) => ({ k: e.k, pick: e.pick && e.pick !== 'auto' ? e.pick : null, auto: e.pick === 'auto' }));
    const keys = hand.filter((e) => CARDS[e.k].s !== 'item').map((e) => e.k);
    const auto = (k) => hand.find((e) => e.k === k && e.auto);
    const others = (k) => keys.filter((x) => x !== k);
    const suits = SUITS.concat(o.extra ? EXTRA_SUITS : []);
    const slots = [];
    if (auto('doppelganger')) slots.push([auto('doppelganger'), others('doppelganger').map((card) => ({ card }))]);
    if (auto('mirage')) slots.push([auto('mirage'), wildChoices('mirage', keys, o)]);
    if (auto('shapeshifter')) slots.push([auto('shapeshifter'), wildChoices('shapeshifter', keys, o)]);
    if (auto('bookOfChanges')) {
      slots.push([auto('bookOfChanges'), others('bookOfChanges').filter((k) => !(k === 'phoenix' && o.deluxePhoenix))
        .flatMap((card) => suits.filter((s) => s !== suitOf(card, o)).map((suit) => ({ card, suit })))]);
    }
    const island = auto('island'), angel = auto('angel');
    let best = null, tries = 0;
    const keep = (r) => {
      if (!best || r.total > best.total) best = { total: r.total, picks: Object.fromEntries(hand.filter((e) => e.auto).map((e) => [e.k, e.pick])) };
    };

    /* Island and Angel only matter for cards that have a penalty or end up blanked, so ask the result for those. */
    function* finish() {
      if (island) island.pick = null;
      if (angel) angel.pick = null;
      const r = score(hand, o);
      tries++;
      keep(r);
      const floods = island ? r.cards.filter((c) => PENALTY.has(c.pen) && !c.cleared && (is(c, 'flood') || is(c, 'flame'))) : [];
      const tryAngel = function (res) {
        if (!angel) return;
        for (const c of res.cards.filter((x) => x.out)) { angel.pick = { card: c.k }; tries++; keep(score(hand, o)); }
        angel.pick = null;
      };
      tryAngel(r);
      for (const c of floods) {
        island.pick = { card: c.k };
        const r2 = score(hand, o);
        tries++;
        keep(r2);
        tryAngel(r2);
      }
      if (island) island.pick = null;
    }

    function* walk(i) {
      if (i === slots.length) { yield* finish(); if (tries > 150) { tries = 0; yield best; } return; }
      const [entry, choices] = slots[i];
      entry.pick = null;
      yield* walk(i + 1);
      for (const pick of choices) { entry.pick = pick; yield* walk(i + 1); }
      entry.pick = null;
    }
    yield* walk(0);
    return best;
  }

  function best(entries, opts) {
    const it = search(entries, opts);
    for (;;) { const s = it.next(); if (s.done) return s.value; }
  }

  /* How many cards a finished hand has: at least min, at most max. */
  function handSize(keys, o) {
    const min = o.extra ? 8 : 7;
    const more = ['necromancer', 'genie', 'leprechaun', 'portal'].filter((k) => keys.includes(k)).length;
    return { min, max: Math.min(min + more, o.extra ? 9 : 8) };
  }

  root.FR.engine = { score, search, best, handSize, wildTargets, suitOf, PICKERS, PENALTY };
})(typeof globalThis !== 'undefined' ? globalThis : window);
