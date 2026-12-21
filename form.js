/* moglifter form checker: watches a recorded set with MoveNet and counts only reps done with good form.
   Runs entirely in the viewer's browser. The video never leaves the device. */
(function (g) {
  'use strict';
  const RULES = {
    pushups: { top: 150, start: 135, deep: 100, line: 145 },
    pullups: { bottom: 145, start: 125 },
    situps: { down: 115, start: 100, up: 70 }
  };
  const BONES = [[5, 7], [7, 9], [6, 8], [8, 10], [5, 6], [5, 11], [6, 12], [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [3, 1], [1, 0], [0, 2], [2, 4]];

  function ang(a, b, c) {
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const d = Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]);
    if (!d) return null;
    const cos = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d));
    return Math.acos(cos) * 180 / Math.PI;
  }
  // kp: 17 x [y, x, score] in the square model frame. pt returns [x, y].
  const pt = (kp, i, min) => { const p = kp[i]; return p && p[2] >= (min || 0.25) ? [p[1], p[0]] : null; };
  function side(kp) {
    const s = a => a.reduce((t, i) => t + kp[i][2], 0);
    return s([5, 7, 9, 11, 13, 15]) >= s([6, 8, 10, 12, 14, 16]) ? 0 : 1;
  }
  function features(ev, kp) {
    const r = side(kp);
    const I = r ? { s: 6, e: 8, w: 10, h: 12, k: 14, a: 16 } : { s: 5, e: 7, w: 9, h: 11, k: 13, a: 15 };
    const S = pt(kp, I.s), E = pt(kp, I.e), W = pt(kp, I.w), H = pt(kp, I.h), K = pt(kp, I.k), A = pt(kp, I.a);
    const f = { ok: false };
    if (ev === 'pushups') {
      const ls = pt(kp, 5), rs = pt(kp, 6), lw = pt(kp, 9), rw = pt(kp, 10), lh = pt(kp, 11), rh = pt(kp, 12);
      const ws = [lw, rw].filter(Boolean);
      if (ls && rs && ws.length) {
        const sw = Math.abs(ls[0] - rs[0]);
        const sy = (ls[1] + rs[1]) / 2, wy = ws.reduce((t, p) => t + p[1], 0) / ws.length;
        const hip = lh || rh;
        const torso = hip ? Math.hypot(((ls[0] + rs[0]) / 2) - hip[0], sy - hip[1]) : 0;
        f.front = { d: wy - sy, sw, vote: sw > 0.08 && (!hip || sw > 0.55 * torso) };
        // body-rise data: the shoulders (and hips, when seen) must travel up and down, while the hands stay planted
        const hs = [pt(kp, 11, 0.4), pt(kp, 12, 0.4)].filter(Boolean);
        const wx = ws.reduce((t, p) => t + p[0], 0) / ws.length;
        // hands must be roughly under the shoulders (wide push-ups are fine)
        const off = (lw && Math.abs(lw[0] - ls[0]) > 1.0 * sw) || (rw && Math.abs(rw[0] - rs[0]) > 1.0 * sw);
        f.rise = { sy, wy, wx, sx: (ls[0] + rs[0]) / 2, sw, off: !!off, above: wy < sy - 0.05 * sw, hy: hs.length ? hs.reduce((t, p) => t + p[1], 0) / hs.length : null, sc: sw };
        // knee push-ups seen from the front: the shins are bent up, so the ankles show clearly above the knees.
        // (In a real push-up the knees are also close to the floor, so knee height alone can't tell them apart.)
        const ks = [pt(kp, 13, 0.35), pt(kp, 14, 0.35)].filter(Boolean), as = [pt(kp, 15, 0.35), pt(kp, 16, 0.35)].filter(Boolean);
        if (ks.length && as.length) { const ky = ks.reduce((t, p) => t + p[1], 0) / ks.length, ay = as.reduce((t, p) => t + p[1], 0) / as.length; f.frontKnees = ay < ky - 0.25 * sw; }
      }
      if (S && E && W && H) {
        f.elbow = ang(S, E, W);
        // knee push-ups (not allowed): knees on the floor with the shins bent up
        f.knees = !!(K && A && ang(H, K, A) < 135);
        f.line = f.knees ? ang(S, H, K) : (A ? ang(S, H, A) : (K ? ang(S, H, K) : null));
        // side view body-rise data: hip height above the floor line (hands to feet), shoulder and hand height
        const torso = Math.hypot(S[0] - H[0], S[1] - H[1]);
        let lift = null;
        if (A && Math.abs(A[0] - W[0]) > 0.05) { const fy = W[1] + (A[1] - W[1]) * (H[0] - W[0]) / (A[0] - W[0]); lift = (fy - H[1]) / (torso || 1); }
        // side view: the body must lie roughly level (not upright) and the hand must sit under the shoulder
        const far = A || K || H;
        const vert = Math.abs(far[1] - S[1]) > 1.0 * Math.abs(far[0] - S[0]);
        f.sideRise = { sy: S[1], wy: W[1], wx: W[0], sx: S[0], sc: torso, lift, vert, off: Math.abs(W[0] - S[0]) > 0.8 * torso, above: W[1] < S[1] - 0.1 * torso };
      }
      // standing upright (a squat, or just standing at a desk): the hips sit clearly below the shoulders, straight down.
      // In a push-up the body is level: from the front the hips are behind the shoulders, from the side they are beside them.
      {
        const sh = ls && rs ? [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2] : (ls || rs);
        const hh = [pt(kp, 11, 0.35), pt(kp, 12, 0.35)].filter(Boolean);
        if (sh && hh.length) {
          const hx = hh.reduce((t, p) => t + p[0], 0) / hh.length, hy = hh.reduce((t, p) => t + p[1], 0) / hh.length;
          const dy = hy - sh[1], dx = Math.abs(hx - sh[0]), swd = ls && rs ? Math.abs(ls[0] - rs[0]) : 0;
          f.upright = dy > Math.max(0.06, 0.9 * swd) && dy > 1.2 * dx;
          f.hipSeen = true;
        }
      }
      // how sure the tracker is about the arm it sees best (from the side, the far arm is often hidden)
      f.conf = Math.max((kp[5][2] + kp[7][2] + kp[9][2]) / 3, (kp[6][2] + kp[8][2] + kp[10][2]) / 3);
      f.ok = !!f.front || f.elbow != null;
    } else if (ev === 'pullups') {
      if (!(S && E && W)) return f;
      const ws = [pt(kp, 9), pt(kp, 10)].filter(Boolean);
      const head = pt(kp, 0) || pt(kp, 1) || pt(kp, 2);
      f.elbow = ang(S, E, W);
      const wy = ws.reduce((t, p) => t + p[1], 0) / ws.length;
      f.chinOver = !!head && head[1] < wy;
      f.ok = f.elbow != null;
    } else {
      if (!(S && H && K)) return f;
      f.hip = ang(S, H, K);
      f.ok = f.hip != null;
    }
    return f;
  }

  const KNEES = 'Knees on the floor: only full push-ups count';
  const FLOOR = 'Body stayed on the floor: push your whole body up, not just your arms';
  const STAND = 'Standing up: get down in a push-up position with your hands on the floor';
  const MOVED = 'You moved around: keep your hands planted and do a push-up in place';
  const JUMP = 'Too sudden: that looked like a jump or a shake, not a push-up';
  const FAST = 'Too fast: go all the way down and back up';
  const UNSEEN = "I couldn't see your arms clearly for that rep";
  const HANDS = 'Hands not under your shoulders: get into a plank first';
  // jumps, walking, camera shakes and other moves that are not a push-up
  function junk(cur, t, front) {
    const sc = cur.sc ? cur.sc / Math.max(1, cur.scN) : 0;
    if (t - cur.t0 < 0.35) return FAST;
    if (cur.lowN > cur.n * 0.4) return UNSEEN;
    if (!sc) return '';
    if ((cur.vertN || 0) > cur.n / 2) return STAND;
    if ((cur.offN || 0) > cur.n / 2 || (cur.aboveN || 0) > cur.n / 3) return HANDS;
    if ((cur.vmax || 0) > 4.5 * sc) return JUMP;
    if (rng(cur.wx) > 0.4 * sc || rng(cur.wy) > 0.45 * sc || rng(cur.sx) > 0.45 * sc) return MOVED;
    if (front && cur.swMin && cur.swMax / cur.swMin > 1.45) return MOVED;
    return '';
  }
  // most frames of the rep where the hips were seen show the body standing upright
  const stood = cur => cur.hs >= 3 && cur.hs >= cur.n / 3 && cur.up > cur.hs / 2;
  const upd = (cur, f) => { if (f.hipSeen) { cur.hs = (cur.hs || 0) + 1; if (f.upright) cur.up = (cur.up || 0) + 1; } };
  // track how far the shoulders, hands and hips travel during one rep
  const trk = (cur, k, v) => { if (v == null) return; const a = cur[k] || (cur[k] = [v, v]); if (v < a[0]) a[0] = v; if (v > a[1]) a[1] = v; };
  const rng = a => a ? a[1] - a[0] : 0;
  // a real push-up moves the whole body; arms moving while the body lies on the floor is not a rep
  function stayedDown(cur, front) {
    if (!cur.sc) return false;
    const sc = cur.sc / Math.max(1, cur.scN), sR = rng(cur.sy), wR = rng(cur.wy);
    if (sR < (front ? 0.3 : 0.25) * sc) return true;
    if (wR > 0.6 * sR) return true;
    if (front && cur.hy && cur.hyN >= cur.n / 2 && rng(cur.hy) < 0.35 * sR) return true;
    if (!front && cur.liftN >= 3 && cur.maxLift < 0.35) return true;
    return false;
  }
  function feed(cur, r, sm, front, t, f) {
    if (f) { if ((f.conf || 0) < 0.35) cur.lowN = (cur.lowN || 0) + 1; }
    if (!r) return;
    const ys = sm('rs', r.sy);
    trk(cur, 'sy', ys); trk(cur, 'wy', sm('rw', r.wy));
    if (r.wx != null) trk(cur, 'wx', sm('rx', r.wx));
    if (r.sx != null) trk(cur, 'sx', sm('rsx', r.sx));
    // speed over windows of at least 0.12 s, so tracker jitter doesn't look like a jump
    if (cur.lt == null) { cur.lt = t; cur.ly = ys; } else if (t - cur.lt >= 0.12) { cur.vmax = Math.max(cur.vmax || 0, Math.abs(ys - cur.ly) / (t - cur.lt)); cur.lt = t; cur.ly = ys; }
    if (r.off) cur.offN = (cur.offN || 0) + 1;
    if (r.above) cur.aboveN = (cur.aboveN || 0) + 1;
    if (r.vert) cur.vertN = (cur.vertN || 0) + 1;
    if (front && r.sw) { cur.swMin = Math.min(cur.swMin || 9, r.sw); cur.swMax = Math.max(cur.swMax || 0, r.sw); }
    if (r.sc) { cur.sc = (cur.sc || 0) + r.sc; cur.scN = (cur.scN || 0) + 1; }
    if (front && r.hy != null) { trk(cur, 'hy', sm('rh', r.hy)); cur.hyN = (cur.hyN || 0) + 1; }
    if (!front && r.lift != null) { cur.maxLift = Math.max(cur.maxLift == null ? -9 : cur.maxLift, r.lift); cur.liftN = (cur.liftN || 0) + 1; }
  }
  function makeCounter(ev) {
    const R = RULES[ev];
    const reps = [];
    const hist = {};
    let topT = 0, phase = 'rest', cur = null, mode = null, votes = 0, seen = 0, dTop = 0, topS = null, topL = null;
    const queue = [];
    const out = { depth: 0, target: 0.85, mode: null, plank: false };
    const clamp = v => Math.max(0, Math.min(1, v));
    const sm = (k, v) => { const a = hist[k] = (hist[k] || []).concat(v).slice(-3); return a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]; };
    const done = (t, why) => { if (t - cur.t0 >= 0.3) reps.push({ t: cur.t0, good: !why, why: why || '' }); };
    // the depth meter only moves while you are clearly in a push-up position, and it moves smoothly
    let pk = 0, pkNow = false; const wq = [];
    const plankish = f => {
      if (!f.ok || (f.conf || 0) < 0.35 || f.upright) return false;
      const r = mode === 'front' ? f.rise : mode === 'side' ? f.sideRise : (f.rise || f.sideRise);
      if (!r || r.off || r.above || r.vert || f.knees || f.frontKnees) return false;
      // hands must stay planted: in the last second they may not wander
      wq.push([r.wx, r.wy]); if (wq.length > 22) wq.shift();
      const sc = r.sc || 0; if (!sc || wq.length < 8) return false;
      const xs = wq.map(q => q[0]), ys = wq.map(q => q[1]);
      return Math.max(...xs) - Math.min(...xs) < 0.3 * sc && Math.max(...ys) - Math.min(...ys) < 0.3 * sc;
    };
    const setD = v => { const tg = pkNow && out.plank ? v : 0; out.depth += (tg - out.depth) * 0.45; if (out.depth < 0.01) out.depth = 0; };
    function push(t, f) {
      if (ev === 'pushups') { pkNow = plankish(f); pk = pk * 0.8 + (pkNow ? 0.2 : 0); out.plank = out.plank ? pk > 0.4 : pk > 0.8; if (!pkNow) setD(0); }
      if (!f.ok) return;
      if (ev === 'pushups' && !mode) {
        seen++; if (f.front && f.front.vote) votes++; queue.push([t, f]);
        if (seen < 10) return;
        mode = votes >= seen / 2 ? 'front' : 'side'; out.mode = mode; out.target = mode === 'front' ? 0.6 : 0.875;
        const q = queue.splice(0); for (const [qt, qf] of q) push(qt, qf);
        return;
      }
      if (ev === 'pushups' && mode === 'front') {
        if (!f.front) return;
        const d = sm('d', f.front.d);
        dTop = Math.max(dTop * 0.997, d);
        if (dTop <= 0.02) return;
        const dep = clamp(1 - d / dTop); setD(dep);
        if (phase === 'rest') { if (dep < 0.2) { phase = 'top'; topT = t; } return; }
        if (phase === 'top') { const r = f.rise ? sm('rs', f.rise.sy) : null; if (r != null) topS = r; if (dep > 0.3) { if (t - topT < 0.12) { phase = 'rest'; return; } phase = 'move'; cur = { t0: t, maxD: dep, n: 0, kn: 0 }; trk(cur, 'sy', topS); } return; }
        cur.maxD = Math.max(cur.maxD, dep); cur.n++; if (f.frontKnees || f.knees) cur.kn++; upd(cur, f); feed(cur, f.rise, sm, true, t, f);
        if (dep < 0.2) { done(t, stood(cur) ? STAND : cur.kn > cur.n / 2 ? KNEES : junk(cur, t, true) || (cur.maxD < 0.6 ? 'Not low enough: bring your chest down to the floor' : stayedDown(cur, true) ? FLOOR : '')); phase = 'top'; topT = t; }
      } else if (ev === 'pushups') {
        if (f.elbow == null) return;
        const e = sm('e', f.elbow), l = f.line == null ? null : sm('l', f.line);
        setD(clamp((170 - e) / 80));
        if (phase === 'rest') { if (e >= R.top) { phase = 'top'; topT = t; } return; }
        if (phase === 'top') { if (f.sideRise) { topS = sm('rs', f.sideRise.sy); topL = f.sideRise.lift; } if (e < R.start) { if (t - topT < 0.12) { phase = 'rest'; return; } phase = 'move'; cur = { t0: t, minE: e, minL: l == null ? 180 : l, n: 0, kn: 0 }; trk(cur, 'sy', topS); if (topL != null) { cur.maxLift = topL; cur.liftN = 1; } } return; }
        cur.minE = Math.min(cur.minE, e); if (l != null) cur.minL = Math.min(cur.minL, l); cur.n++; if (f.knees || f.frontKnees) cur.kn++; upd(cur, f); feed(cur, f.sideRise, sm, false, t, f);
        if (e >= R.top) { done(t, stood(cur) ? STAND : cur.kn > cur.n / 2 ? KNEES : junk(cur, t, false) || (cur.minE > R.deep ? 'Not low enough: bend your elbows to 90°' : stayedDown(cur, false) ? FLOOR : cur.minL < R.line ? 'Body not straight: hips sagging or piked' : '')); phase = 'top'; topT = t; }
      } else if (ev === 'pullups') {
        const e = sm('e', f.elbow);
        out.depth = clamp((165 - e) / 105); out.target = 0.8;
        if (phase === 'rest') { if (e >= R.bottom) phase = 'bottom'; return; }
        if (phase === 'bottom') { if (e < R.start) { phase = 'move'; cur = { t0: t, top: false }; } return; }
        if (f.chinOver) cur.top = true;
        if (e >= R.bottom) { done(t, cur.top ? '' : 'Chin did not get over the bar'); phase = 'bottom'; }
      } else {
        const h = sm('h', f.hip);
        out.depth = clamp((135 - h) / 65); out.target = 0.95;
        if (phase === 'rest') { if (h >= R.down) phase = 'down'; return; }
        if (phase === 'down') { if (h < R.start) { phase = 'move'; cur = { t0: t, minH: h }; } return; }
        cur.minH = Math.min(cur.minH, h);
        if (h >= R.down) { done(t, cur.minH > R.up ? 'Did not sit all the way up' : ''); phase = 'down'; }
      }
    }
    return { push, reps, out };
  }

  let modelP = null;
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  }
  let modelStatus = '';
  const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
  function getModel(onStatus) {
    const say = t => { modelStatus = t; if (onStatus) onStatus(t); };
    if (!modelP) {
      modelP = (async () => {
        say('Downloading the tracker (1 of 2)…');
        if (!g.tf) await withTimeout(loadScript('tf.min.js'), 45000, 'The tracker took too long to download. Check your connection and try again.');
        say('Downloading the tracker (2 of 2)…');
        if (!g.MOVENET) await withTimeout(loadScript('movenet.js'), 90000, 'The tracker took too long to download. Check your connection and try again.');
        say('Starting the tracker…');
        const tf = g.tf;
        let ok = false;
        try { ok = await withTimeout(tf.setBackend('webgl'), 15000, 'webgl'); } catch (e) { ok = false; }
        if (!ok) await tf.setBackend('cpu');
        await tf.ready();
        const M = g.MOVENET;
        const raw = atob(M.b64), bin = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
        say('Building the tracker…');
        const build = () => withTimeout(tf.loadGraphModel(tf.io.fromMemory({ modelTopology: M.topo, weightSpecs: M.specs, weightData: bin.buffer.slice(0), format: 'graph-model' })), 30000, 'building the tracker took too long');
        let m = await build();
        say('Warming up the tracker…');
        await new Promise(r => setTimeout(r, 30));
        try { const o = tf.tidy(() => m.execute(tf.zeros([1, 192, 192, 3], 'int32')).arraySync()); if (!o || !o[0]) throw new Error('empty'); }
        catch (e) {
          say('Switching to the slower tracker…');
          await tf.setBackend('cpu'); await tf.ready(); m = await build();
          tf.tidy(() => m.execute(tf.zeros([1, 192, 192, 3], 'int32')).arraySync());
        }
        say('Tracker ready.');
        return m;
      })();
      modelP.catch(() => { modelP = null; });
    } else if (onStatus && modelStatus) onStatus(modelStatus);
    return modelP;
  }
  function infer(m, canvas) {
    const tf = g.tf;
    return tf.tidy(() => m.execute(tf.browser.fromPixels(canvas).toInt().expandDims(0)).arraySync()[0][0]);
  }

  const once = (el, ev, ms) => new Promise(res => { let t; const h = () => { clearTimeout(t); el.removeEventListener(ev, h); res(true); }; el.addEventListener(ev, h); t = setTimeout(() => { el.removeEventListener(ev, h); res(false); }, ms || 4000); });

  function drawPreview(pv, v, kp, map, tally) {
    const ctx = pv.getContext('2d');
    const W = pv.width, H = pv.height;
    ctx.clearRect(0, 0, W, H);
    const vw = v.videoWidth, vh = v.videoHeight, cs = Math.min(W / vw, H / vh), cx = (W - vw * cs) / 2, cy = (H - vh * cs) / 2;
    const toPx = p => [((p[1] * 192 - map.ox) / map.sc) * cs + cx, ((p[0] * 192 - map.oy) / map.sc) * cs + cy];
    ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.strokeStyle = '#ff7a1a'; ctx.fillStyle = '#ffffff';
    for (const [a, b] of BONES) { if (kp[a][2] < 0.25 || kp[b][2] < 0.25) continue; const p = toPx(kp[a]), q = toPx(kp[b]); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    for (const k of kp) { if (k[2] < 0.25) continue; const p = toPx(k); ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, 7); ctx.fill(); }
  }

  async function analyze(file, ev, opt) {
    opt = opt || {};
    const maxSec = opt.maxSec || 60;
    const status = opt.onStatus || (() => {});
    const m = await withTimeout(getModel(status), 150000, 'The tracker did not start. Close the page, open it again and try once more.');
    status('Opening your video…');
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.playsInline = true;
    v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.setAttribute('muted', '');
    v.preload = 'auto';
    if (opt.stage) { v.style.cssText = 'display:block;width:100%;height:auto'; opt.stage.prepend(v); }
    else { v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none'; document.body.appendChild(v); }
    v.src = url;
    try {
      try { await withTimeout(v.play(), 10000, 'play'); }
      catch (e) { throw new Error('Your phone did not let the video play. Tap Record again and try once more.'); }
      const t0 = performance.now();
      while (!(v.videoWidth > 0 && v.readyState >= 2)) {
        if (performance.now() - t0 > 10000) throw new Error('This video could not be opened. Record it again with the camera.');
        await new Promise(r => setTimeout(r, 100));
      }
      const dur = isFinite(v.duration) && v.duration > 0 ? v.duration : maxSec;
      const end = Math.min(dur, maxSec);
      const c = document.createElement('canvas'); c.width = c.height = 192;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const sc = 192 / Math.max(v.videoWidth, v.videoHeight);
      const map = { sc, ox: (192 - v.videoWidth * sc) / 2, oy: (192 - v.videoHeight * sc) / 2 };
      if (opt.preview) { opt.preview.width = 720; opt.preview.height = Math.round(720 * v.videoHeight / v.videoWidth) || 540; }
      const counter = makeCounter(ev);
      let frames = 0, okF = 0;
      status('');
      await new Promise((res, rej) => {
        let done = false, lastT = -1, lastMove = performance.now(), tuned = false;
        const finish = () => { if (done) return; done = true; clearInterval(dog); v.pause(); res(); };
        const fail = e => { if (done) return; done = true; clearInterval(dog); v.pause(); rej(e); };
        v.addEventListener('ended', finish);
        const dog = setInterval(() => {
          if (v.currentTime !== lastT) { lastT = v.currentTime; lastMove = performance.now(); return; }
          const idle = performance.now() - lastMove;
          if (idle > 4000 && v.paused && !v.ended) v.play().catch(() => {});
          if (idle > 12000) finish();
        }, 1000);
        const step = () => {
          if (done) return;
          if (opt.cancelled && opt.cancelled()) { fail(new Error('cancelled')); return; }
          const t = v.currentTime;
          if (t >= end) { finish(); return; }
          if (v.readyState >= 2 && t !== step.lt) {
            step.lt = t;
            try {
              ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 192, 192);
              ctx.drawImage(v, map.ox, map.oy, v.videoWidth * sc, v.videoHeight * sc);
              const kp = infer(m, c);
              const f = features(ev, kp);
              frames++; if (f.ok) okF++;
              counter.push(t, f);
              const tally = { good: counter.reps.filter(r => r.good).length, bad: counter.reps.filter(r => !r.good).length, last: counter.reps[counter.reps.length - 1] || null, depth: counter.out.depth, plank: counter.out.plank, target: counter.out.target, mode: counter.out.mode };
              if (opt.preview) drawPreview(opt.preview, v, kp, map, tally);
              if (opt.onProgress) opt.onProgress(Math.min(1, t / end), tally, t);
              if (!tuned && t > 2) {
                tuned = true;
                const fps = frames / t;
                if (fps < 7) v.playbackRate = Math.max(0.25, fps / 8);
              }
            } catch (e) { fail(e); return; }
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      const reps = counter.reps;
      return { reps, good: reps.filter(r => r.good).length, bad: reps.filter(r => !r.good).length, seen: frames ? okF / frames : 0, seconds: end, frames };
    } finally {
      URL.revokeObjectURL(url);
      v.pause(); v.removeAttribute('src'); v.load(); v.remove();
    }
  }

  /* Live camera mode (only where the page may use the camera, such as moglifter's own website) */
  async function live(v, ev, opt) {
    opt = opt || {};
    const m = await getModel(opt.onStatus);
    const t1 = performance.now();
    while (!(v.videoWidth > 0 && v.readyState >= 2)) { if (performance.now() - t1 > 10000) throw new Error('The camera did not start.'); await new Promise(r => setTimeout(r, 100)); }
    const c = document.createElement('canvas'); c.width = c.height = 192;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const sc = 192 / Math.max(v.videoWidth, v.videoHeight);
    const map = { sc, ox: (192 - v.videoWidth * sc) / 2, oy: (192 - v.videoHeight * sc) / 2 };
    const fitPv = () => { const p = opt.preview; if (!p) return; const dpr = Math.min(2, self.devicePixelRatio || 1), w = Math.round((p.clientWidth || v.videoWidth) * dpr), h = Math.round((p.clientHeight || v.videoHeight) * dpr); if (p.width !== w || p.height !== h) { p.width = w; p.height = h; } };
    fitPv();
    const counter = makeCounter(ev);
    let frames = 0, okF = 0, running = false, stopped = false, t0 = 0, last = 0;
    const loop = () => {
      if (stopped) return;
      if (v.readyState >= 2) {
        try {
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 192, 192);
          ctx.drawImage(v, map.ox, map.oy, v.videoWidth * sc, v.videoHeight * sc);
          const kp = infer(m, c);
          const f = features(ev, kp);
          let t = 0;
          if (running) { t = (performance.now() - t0) / 1000; frames++; if (f.ok) okF++; counter.push(t, f); }
          const tally = { good: counter.reps.filter(r => r.good).length, bad: counter.reps.filter(r => !r.good).length, last: counter.reps[counter.reps.length - 1] || null, depth: counter.out.depth, plank: counter.out.plank, target: counter.out.target, mode: counter.out.mode, seen: !!f.ok };
          if (opt.preview) { if ((frames & 31) === 0) fitPv(); drawPreview(opt.preview, v, kp, map, tally); }
          if (opt.onFrame) opt.onFrame(tally, t, running);
        } catch (e) { if (opt.onError) opt.onError(e); }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return {
      begin() { running = true; t0 = performance.now(); },
      stop() {
        stopped = true;
        const reps = counter.reps, secs = running ? (performance.now() - t0) / 1000 : 0;
        return { reps, good: reps.filter(r => r.good).length, bad: reps.filter(r => !r.good).length, seen: frames ? okF / frames : 0, seconds: secs, frames };
      }
    };
  }

  g.MogForm = { features, makeCounter, getModel, analyze, live, RULES };
})(typeof self !== 'undefined' ? self : globalThis);
