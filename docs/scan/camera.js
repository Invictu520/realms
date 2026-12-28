/* The card reader of the installed app: a live camera view, or a photo, read on the phone by reader.js. */
(function () {
  'use strict';
  const icon = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  /* Without a picture of its own, Android shows a large grey play sign until the camera has started. */
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));

  window.FR.reader = function (app) {
    const { t } = app;
    const box = document.createElement('dialog');
    box.id = 'eye';
    box.innerHTML = `<div class="view"><video playsinline muted poster="${BLANK}"></video><canvas hidden></canvas><img alt="" hidden><svg class="marks" aria-hidden="true"></svg>
      <button class="round" data-do="close">${icon('<path d="M6 6l12 12M18 6L6 18"/>')}</button>
      <button class="round" data-do="light" aria-pressed="false" hidden>${icon('<path d="M13 3L6 13.5h5L10 21l7.5-11H12z"/>')}</button></div>
      <div class="panel"><p role="status"></p><div class="tiles"></div>
      <div class="row"><span class="btn file"><span></span><input type="file" accept="image/*"></span><button class="btn" data-do="live"></button><button class="btn main" data-do="add"></button></div></div>`;
    document.body.append(box);
    const get = (s) => box.querySelector(s);
    const video = get('video'), img = get('img'), marks = get('.marks'), tip = get('p'), tiles = get('.tiles'), file = get('input'), light = get('[data-do=light]'), live = get('[data-do=live]'), add = get('[data-do=add]');
    const last = get('canvas'), work = document.createElement('canvas'), pen = work.getContext('2d', { willReadFrequently: true });

    let visit = 0;             /* counts up whenever this screen opens or closes, so that older work knows to stop */
    let shot = 0;              /* the same for every start of the camera */
    let stream = null, ready = false, trouble = '', since = 0;
    let photo = '';            /* 'reading' or 'read' while a photo takes the place of the camera */
    let note = '', until = 0;  /* a message that stays for a while */
    let found = new Map();     /* card -> how often it was read; two readings count, or one without any mistake */
    let left = new Set();      /* cards that the player tapped away */
    let turn = 0;              /* quarter turns that make the camera picture readable */
    let area = 450e3;          /* how many points of a picture are searched; grows on fast phones */

    /* ---------- the reader, in a worker of its own ---------- */
    let engine = null, begun = 0, got = 0;
    const ALL = 20.8e6;        /* bytes to load: no time at all inside the Android app, some seconds from the net */
    const lost = (what) => Object.assign(new Error(what), { net: true });
    async function load(name, how) {
      const r = await fetch('scan/' + name).catch(() => { throw lost(name); });
      if (!r.ok) throw lost(name + ' ' + r.status);
      if (how !== 'arrayBuffer' || !r.body) return r[how]();
      const from = r.body.getReader(), parts = [];
      for (;;) {
        const { done, value } = await from.read().catch(() => { throw lost(name); });
        if (done) return new Blob(parts).arrayBuffer();
        parts.push(value); got += value.length;
        if (box.open) draw();
      }
    }
    const url = (part, type) => URL.createObjectURL(new Blob([part], { type }));
    async function boot(script) {
      begun = performance.now(); got = 0;
      const [wasm, find, read, letters] = await Promise.all([load('ort.wasm', 'arrayBuffer'), load('find.onnx', 'arrayBuffer'), load('read.onnx', 'arrayBuffer'), load('letters.txt', 'text')]);
      const worker = new Worker(script), open = new Map();
      let n = 0;
      worker.onmessage = ({ data }) => { const w = open.get(data.id); open.delete(data.id); if (data.error) w.no(new Error(data.error)); else w.ok(data); };
      worker.onerror = (e) => { for (const w of open.values()) w.no(new Error(e.message || 'worker')); open.clear(); };
      const call = (m, give) => new Promise((ok, no) => { open.set(++n, { ok, no }); worker.postMessage({ id: n, ...m }, give); });
      const part = url(wasm, 'application/wasm');
      try {
        await call({ init: true, wasm: part, find, read, letters: letters.split('\n') }, [find, read]);
      } catch (e) { worker.terminate(); throw e; } finally { URL.revokeObjectURL(part); }
      return { call, end: () => worker.terminate() };
    }
    /* Should a phone refuse the script by its address, it is handed over directly. */
    const start = () => boot('scan/worker.js').catch(async (e) => { if (e.net) throw e; return boot(url(await load('worker.js', 'text'), 'text/javascript')); });
    const reader = () => (engine = engine || start().catch((e) => { engine = null; throw e; }));
    const failed = (e) => (e && e.net ? 'eyeNet' : /; wv\)/.test(navigator.userAgent) ? 'eyeFail' : 'eyeFailWeb');
    function unload() { if (engine) engine.then((e) => e.end(), () => {}); engine = null; ready = false; }

    /* ---------- pictures ---------- */
    function grab(from, x, y, w, h, most) {
      const f = Math.min(1, most / Math.max(w, h)), width = Math.max(1, Math.round(w * f)), height = Math.max(1, Math.round(h * f));
      if (work.width !== width || work.height !== height) { work.width = width; work.height = height; }
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(from, x, y, w, h, 0, 0, width, height);
      return { width, height, data: pen.getImageData(0, 0, width, height).data.buffer };
    }
    /* Only what can be seen on the screen is read. */
    function frame() {
      const vw = video.videoWidth, vh = video.videoHeight, { width, height } = video.getBoundingClientRect();
      const f = Math.max(width / vw, height / vh), w = Math.min(vw, width / f), h = Math.min(vh, height / f);
      return grab(video, (vw - w) / 2, (vh - h) / 2, w, h, 1600);
    }

    /* ---------- camera ---------- */
    function halt() {
      shot++;
      if (stream) for (const x of stream.getTracks()) x.stop();
      stream = null; video.srcObject = null;
      light.hidden = true; light.setAttribute('aria-pressed', false);
    }
    async function camera() {
      halt();
      const mine = shot;
      let s;
      try {
        s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
      } catch (e) {
        if (mine === shot) { trouble = e && e.name === 'NotAllowedError' ? 'eyeNo' : 'eyeOff'; draw(); }
        return;
      }
      if (mine !== shot) { for (const x of s.getTracks()) x.stop(); return; }
      stream = s; trouble = ''; since = performance.now();
      video.srcObject = s;
      try { await video.play(); } catch (e) { /* stopped again meanwhile */ }
      if (mine !== shot) return;
      const track = s.getVideoTracks()[0], can = (track.getCapabilities && track.getCapabilities()) || {};
      light.hidden = !can.torch;
      draw();
    }
    async function lamp() {
      const on = light.getAttribute('aria-pressed') !== 'true';
      try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); light.setAttribute('aria-pressed', on); } catch (e) { light.hidden = true; }
    }

    /* ---------- reading ---------- */
    const cards = () => [...found].filter(([, n]) => n > 1).map(([k]) => k);
    const running = () => stream && !photo && video.readyState > 1 && video.videoWidth > 0;

    async function watch() {
      const me = visit, names = app.names(), other = app.other();
      let round = 0, call;
      try { ({ call } = await reader()); } catch (e) { if (me === visit) { trouble = failed(e); halt(); draw(); } return; }
      if (me !== visit) return;
      ready = true; since = performance.now(); draw();
      while (me === visit) {
        if (!running() || app.space(cards()).room <= 0) { await nap(120); continue; }
        const pic = frame(), size = { w: pic.width, h: pic.height }, from = performance.now();
        let r;
        try { r = await call({ ...pic, names, other, turn, area: area * (round % 2 ? 1.5 : 1), both: round % 3 === 2 }, [pic.data]); } catch (e) { await nap(300); continue; }
        if (me !== visit) return;
        const took = performance.now() - from;
        area = Math.min(800e3, Math.max(350e3, area * (took > 1400 ? 0.8 : took < 700 ? 1.15 : 1)));
        round++;
        if (!running()) continue;
        turn = r.turn;
        for (const { k, s } of r.hits) if (!left.has(k) && !app.has(k)) found.set(k, (found.get(k) || 0) + (s > 0.99 ? 2 : 1));
        if (r.hits.length) since = performance.now();
        mark(size, r.hits);
        draw();
        await nap(20);
      }
    }
    /* Frames the names that were read in the picture. */
    function mark(size, hits) {
      marks.setAttribute('viewBox', `0 0 ${size.w} ${size.h}`);
      marks.innerHTML = hits.map((h) => `<polygon points="${h.at.map((p) => p.map(Math.round).join(',')).join(' ')}"/>`).join('');
    }
    async function still(f) {
      const me = visit, url = URL.createObjectURL(f), best = new Map();
      photo = 'reading'; halt(); marks.innerHTML = '';
      img.src = url; img.hidden = false; draw();
      let wrong = '', size;
      try {
        await img.decode();
        const { call } = await reader();
        ready = true; draw();
        let way = 0;
        for (const points of [700e3, 450e3]) {
          const pic = grab(img, 0, 0, img.naturalWidth, img.naturalHeight, 2400);
          size = { w: pic.width, h: pic.height };
          const r = await call({ ...pic, names: app.names(), other: app.other(), turn: way, area: points, both: true }, [pic.data]);
          if (me !== visit) return;
          way = r.turn;
          for (const h of r.hits) if (!best.has(h.k)) best.set(h.k, h);
          if (best.size && app.space([...best.keys()].filter((k) => !app.has(k))).need <= 0) break;
        }
      } catch (e) {
        wrong = img.naturalWidth ? failed(e) : 'errPhoto';
      } finally { URL.revokeObjectURL(url); }
      if (me !== visit) return;
      if (best.size) {
        for (const k of best.keys()) if (!left.has(k) && !app.has(k)) found.set(k, 2);
        photo = 'read'; mark(size, [...best.values()]); draw();
        return;
      }
      note = wrong || 'foundNone'; until = performance.now() + 7000;
      back();
    }
    /* From a photo to the live picture. */
    function back() {
      photo = ''; img.hidden = true; img.removeAttribute('src'); marks.innerHTML = '';
      draw();
      if (!document.hidden) camera();
    }

    /* ---------- the screen ---------- */
    let told = '', shown = [];
    function draw() {
      const list = cards(), { need, room } = app.space(list), now = performance.now();
      const slow = ready && stream && now - since > 9000;
      const part = Math.round(100 * got / ALL), loading = !ready && begun && now - begun > 700 && part < 100;
      const say = t(photo === 'reading' ? (loading ? 'eyeLoad' : 'reading') : list.length ? (room < 0 ? 'eyeMany' : need <= 0 ? 'eyeAll' : 'eyeSome') : now < until ? note
        : trouble || (loading ? 'eyeLoad' : !ready || !stream ? 'eyeStart' : slow ? 'eyeSlow' : 'eyeTip'), { n: -room, p: part });
      if (say !== told) { told = say; tip.textContent = say; }
      box.classList.toggle('busy', photo ? photo === 'reading' : !trouble && (!ready || !stream || (room > 0 && !slow)));
      /* With a full hand there is nothing left to look for: the last picture stays, with the names that were read in it. */
      const freeze = !photo && room <= 0;
      if (freeze && last.hidden) { last.width = work.width; last.height = work.height; last.getContext('2d').drawImage(work, 0, 0); }
      last.hidden = !freeze;
      marks.classList.toggle('keep', !!photo || freeze);
      marks.setAttribute('preserveAspectRatio', photo ? 'xMidYMid meet' : 'xMidYMid slice');   /* like the picture under it */
      live.hidden = photo !== 'read'; file.parentNode.hidden = photo === 'read';
      const state = list.join() + need;
      if (tiles.dataset.now !== state) {
        tiles.dataset.now = state;
        tiles.innerHTML = list.map((k) => app.tile(k, shown.includes(k) ? '' : 'new')).join('') + '<span class="tile free"></span>'.repeat(need === Infinity ? 0 : Math.max(0, need));
        app.fit(tiles);
        shown = list;
      }
      add.textContent = list.length > 1 ? t('eyeAdd', { n: list.length }) : t(list.length ? 'eyeAdd1' : 'eyeAdd0');
      add.disabled = !list.length || photo === 'reading' || room < 0;
    }
    function open() {
      visit++;
      found = new Map(); left = new Set(); shown = []; told = ''; trouble = ''; until = 0; photo = ''; turn = 0; tiles.dataset.now = '';
      img.hidden = true; marks.innerHTML = ''; file.value = '';
      get('.file span').textContent = t('choosePhoto'); file.setAttribute('aria-label', t('choosePhoto')); live.textContent = t('camera');
      for (const [b, k] of [[get('[data-do=close]'), 'close'], [light, 'light']]) { b.title = t(k); b.setAttribute('aria-label', t(k)); }
      box.setAttribute('aria-label', t('scan'));
      draw();
      box.showModal();
      camera(); watch();
    }
    function shut() {
      visit++;
      halt(); img.removeAttribute('src');
      if (box.open) box.close();
    }

    box.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.k) { left.add(b.dataset.k); found.delete(b.dataset.k); draw(); }
      else if (b.dataset.do === 'close') shut();
      else if (b.dataset.do === 'light') lamp();
      else if (b.dataset.do === 'live') back();
      else if (b.dataset.do === 'add') { const list = cards(); shut(); app.take(list, []); }
    });
    file.onchange = () => { const f = file.files[0]; file.value = ''; if (f && photo !== 'reading') still(f); };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { halt(); if (!box.open) unload(); }
      else if (box.open && !photo) camera();
    });
    return { open, close: () => { if (!box.open) return false; shut(); return true; } };
  };
})();
