// Coach : profil du joueur (toutes ses parties), exercices tirés de ses erreurs, ouvertures (répertoire, entraînement, « que répondre ? »).
import { Chess } from './vendor/chess.js';
import { Engine } from './engine.js';
import { Board, applyUci } from './board.js';
import { kv } from './db.js';
import { parseGame, reviewGame, winPct, kForElo, pvToSan, scoreText, toFr, CLASSES, LABEL, pvGain, terminalScore, T } from './review.js';
import { famFr, POPULAR } from './openings-fr.js';
import { sfx } from './prefs.js';
import { analyseGameFast, enginePool } from './pool.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n, d = 1) => n == null || !isFinite(n) ? '–' : n.toFixed(d).replace('.', ',');
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const fenKey = f => f.split(' ').slice(0, 4).join(' ');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dateFr = ms => ms ? new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const SYM = Object.fromEntries(CLASSES.map(([k, , s]) => [k, s]));
const BOOK_SVG = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M3 5.5C5.5 4.3 8.6 4.3 11 5.6v13.6c-2.4-1.2-5.5-1.2-8 0zM21 5.5c-2.5-1.2-5.6-1.2-8 .1v13.6c2.4-1.2 5.5-1.2 8 0z"/></svg>';
const badge = cls => `<span class="bd c-${cls}" title="${LABEL[cls]}">${cls === 'book' ? BOOK_SVG : SYM[cls]}</span>`;
const SPEED_FR = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Correspondance', classical: 'Classique', correspondence: 'Correspondance', ultraBullet: 'Ultrabullet', other: 'Autre' };
const TERM_FR = { mat: 'échec et mat', abandon: 'abandon', temps: 'au temps', parti: 'partie abandonnée', nulle: 'nulle', autre: 'autre' };
const neg = s => !s ? s : s.mate != null ? { mate: -s.mate } : { cp: -s.cp };
const famOf = name => !name ? null : /London System/.test(name) ? 'London System' : name.split(':')[0].trim();
const colorFr = c => c === 'w' ? 'Blancs' : 'Noirs';
const clsOf = loss => loss <= 0.0001 ? 'best' : loss <= T.excellent ? 'excellent' : loss <= T.good ? 'good' : loss <= T.inaccuracy ? 'inaccuracy' : loss <= T.mistake ? 'mistake' : 'blunder';

export const BLOCKED = (() => { let framed = true; try { framed = window.top !== window; } catch {} return framed; })()
  ? "La connexion au site a été refusée. Dans l'aperçu Claude, les pages n'ont pas le droit de contacter d'autres sites : ouvre la version en ligne de l'appli (https://nasuraiv.github.io/Chessanalysis/) ou utilise l'onglet « Fichier PGN »."
  : "Impossible de joindre le site pour récupérer tes parties (connexion coupée ou refusée). Vérifie ta connexion et réessaie dans un instant. Sinon, utilise l'onglet « Fichier PGN » (sur Chess.com : Parties → Archive → coche tes parties → Télécharger).";

export function initCoach(ctx) {
  const openings = () => ctx.openings();
  const bookSet = () => { const o = openings(); return o.bookSet ||= new Set([...o.book, ...Object.keys(o.names)]); };
  let oEngine = null;
  // Une revue de partie est en cours : l'analyse du profil s'efface pour lui laisser tout le processeur
  window.addEventListener('cdo:busy', e => {
    if (e.detail) { if (P.running) { P.hold = true; if (P.job) P.job.cancelled = true; } }
    else if (P.hold) { P.hold = false; setTimeout(() => runQueue(), 300); }
  });
  const iEngine = () => oEngine ||= new Engine(ctx.ENGINE_URL);

  // =====================================================================
  //  Navigation entre les vues
  // =====================================================================
  const VIEWS = { home: 'vHome', ana: 'vAna', pro: 'vPro', puz: 'vPuz', rush: 'vRush', ope: 'vOpe' };
  const HASH = { home: 'accueil', ana: 'analyse', pro: 'profil', puz: 'exercices', rush: 'problemes', ope: 'ouvertures' };
  let view = 'home';
  function show(v, push = true) {
    if (!VIEWS[v]) v = 'home';
    const prev = view; view = v;
    if (prev !== v) ctx.leave?.(prev);
    for (const [k, id] of Object.entries(VIEWS)) $(id).hidden = k !== v;
    for (const b of document.querySelectorAll('[data-view]')) if (b.closest('.nav')) b.setAttribute('aria-current', b.dataset.view === v ? 'page' : 'false');
    document.body.dataset.view = v;
    if (push) try { history.replaceState(null, '', '#' + HASH[v]); } catch {}
    if (v === 'pro') renderProfile();
    if (v === 'puz') enterPuzzles();
    if (v === 'ope') enterOpenings();
    ctx.enter?.(v);
    window.scrollTo({ top: 0 });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button[data-view], a[data-view]'); if (!b) return;
    e.preventDefault();
    if (b.dataset.user) { P.tab = b.dataset.src || 'chesscom'; P.preUser = b.dataset.user; }
    show(b.dataset.view);
  });
  window.addEventListener('hashchange', () => { const v = fromHash(); if (v !== view) show(v, false); });
  const fromHash = () => Object.keys(HASH).find(k => '#' + HASH[k] === location.hash) || 'home';
  // Résumé du profil pour l'accueil
  function snapshot() {
    const pr = P.prof; if (!pr) return null;
    const st = stats(pr);
    const all = Object.values(Z.prog || {});
    return { user: pr.user, source: pr.source, ratings: pr.ratings.length ? pr.ratings : st.ratingsFromGames,
      n: st.G.length, analysed: st.A.length, acc: st.accMe, rec: st.rec(), running: !!P.running,
      solved: all.filter(x => x.ok).length };
  }

  // =====================================================================
  //  Sources : Chess.com, Lichess, fichier PGN
  // =====================================================================
  async function getJSON(url) {
    let r;
    try { r = await fetch(url); } catch { throw new Error(BLOCKED); }
    if (r.status === 404) throw new Error('Joueur introuvable : vérifie le nom d\'utilisateur.');
    if (r.status === 429) throw new Error('Trop de demandes, réessaie dans une minute.');
    if (!r.ok) throw new Error('Le site a répondu avec une erreur (' + r.status + ').');
    return r.json();
  }
  const CC_TERM = { checkmated: 'mat', resigned: 'abandon', timeout: 'temps', abandoned: 'parti', agreed: 'nulle', repetition: 'nulle', stalemate: 'nulle', insufficient: 'nulle', '50move': 'nulle', timevsinsufficient: 'nulle' };

  async function fetchChesscom(user, limit) {
    const u = encodeURIComponent(user.toLowerCase());
    const a = await getJSON(`https://api.chess.com/pub/player/${u}/games/archives`);
    let stats = null;
    try { stats = await getJSON(`https://api.chess.com/pub/player/${u}/stats`); } catch {}
    const games = [];
    for (const url of (a.archives || []).slice().reverse()) {
      const g = await getJSON(url);
      for (const x of (g.games || []).slice().reverse()) {
        if (x.rules !== 'chess' || !x.pgn) continue;
        const me = x.white.username.toLowerCase() === user.toLowerCase() ? 'w' : 'b';
        const mine = me === 'w' ? x.white : x.black, opp = me === 'w' ? x.black : x.white;
        const res = mine.result === 'win' ? 'win' : CC_TERM[mine.result] === 'nulle' ? 'draw' : 'loss';
        const term = res === 'win' ? (CC_TERM[opp.result] || 'autre') : (CC_TERM[mine.result] || 'autre');
        games.push({ id: x.url || x.uuid, pgn: x.pgn, me, res, term, speed: x.time_class, date: x.end_time * 1000, white: x.white.username, black: x.black.username,
          wElo: x.white.rating, bElo: x.black.rating, myElo: mine.rating, oppElo: opp.rating, opp: opp.username, url: x.url, ccAcc: x.accuracies || null });
        if (games.length >= limit) break;
      }
      if (games.length >= limit) break;
    }
    const ratings = [];
    if (stats) {
      for (const [k, lab] of [['chess_rapid', 'Rapide'], ['chess_blitz', 'Blitz'], ['chess_bullet', 'Bullet'], ['chess_daily', 'Correspondance']]) {
        const s = stats[k]; if (s?.last?.rating) ratings.push({ k: k.replace('chess_', ''), label: lab, rating: s.last.rating, best: s.best?.rating, rec: s.record });
      }
      if (stats.tactics?.highest?.rating) ratings.push({ k: 'puzzle', label: 'Problèmes (record)', rating: stats.tactics.highest.rating });
      if (stats.puzzle_rush?.best?.score) ratings.push({ k: 'rush', label: 'Puzzle Rush (record)', rating: stats.puzzle_rush.best.score });
    }
    return { games, ratings };
  }

  async function fetchLichess(user, limit) {
    let info = null;
    try { info = await getJSON(`https://lichess.org/api/user/${encodeURIComponent(user)}`); } catch (e) { if (e.message === BLOCKED) throw e; }
    let r;
    try { r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${limit}&pgnInJson=true&clocks=true`, { headers: { Accept: 'application/x-ndjson' } }); }
    catch { throw new Error(BLOCKED); }
    if (r.status === 404) throw new Error('Joueur introuvable : vérifie le nom d\'utilisateur.');
    if (!r.ok) throw new Error('Lichess a répondu avec une erreur (' + r.status + ').');
    const LI_TERM = { mate: 'mat', resign: 'abandon', outoftime: 'temps', timeout: 'parti', draw: 'nulle', stalemate: 'nulle' };
    const games = (await r.text()).split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(g => g.variant === 'standard' && g.pgn).map(g => {
      const wn = g.players.white.user?.name || 'Anonyme', bn = g.players.black.user?.name || 'Anonyme';
      const me = wn.toLowerCase() === user.toLowerCase() ? 'w' : 'b';
      const res = !g.winner ? 'draw' : (g.winner === 'white') === (me === 'w') ? 'win' : 'loss';
      const P = g.players;
      return { id: 'li' + g.id, pgn: g.pgn, me, res, term: LI_TERM[g.status] || 'autre', speed: g.speed, date: g.lastMoveAt || g.createdAt, white: wn, black: bn,
        wElo: P.white.rating, bElo: P.black.rating, myElo: me === 'w' ? P.white.rating : P.black.rating, oppElo: me === 'w' ? P.black.rating : P.white.rating,
        opp: me === 'w' ? bn : wn, url: 'https://lichess.org/' + g.id };
    });
    const ratings = [];
    for (const [k, lab] of [['rapid', 'Rapide'], ['blitz', 'Blitz'], ['bullet', 'Bullet'], ['classical', 'Classique'], ['correspondence', 'Correspondance'], ['puzzle', 'Problèmes']]) {
      const p = info?.perfs?.[k]; if (p?.games && p.rating) ratings.push({ k, label: lab, rating: p.rating });
    }
    return { games, ratings };
  }

  function splitPgns(txt) {
    const out = []; let cur = [];
    const lines = txt.replace(/\r/g, '').split('\n');
    let inMoves = false;
    for (const l of lines) {
      if (/^\s*\[/.test(l) && inMoves) { out.push(cur.join('\n')); cur = []; inMoves = false; }
      if (l.trim() && !/^\s*\[/.test(l)) inMoves = true;
      cur.push(l);
    }
    if (cur.join('').trim()) out.push(cur.join('\n'));
    return out.map(s => s.trim()).filter(s => /\d\.\s*\S/.test(s) || /^\s*\[/.test(s));
  }
  function speedOf(tc) {
    if (!tc || tc === '-' || tc === '?') return 'other';
    if (tc.includes('/')) return 'daily';
    const [b, i = 0] = tc.split('+').map(Number); const t = b + 40 * i;
    return !isFinite(t) ? 'other' : t < 180 ? 'bullet' : t < 600 ? 'blitz' : 'rapid';
  }
  function hdr(pgn) { const h = {}; for (const m of pgn.matchAll(/^\s*\[(\w+)\s+"([^"]*)"\]/gm)) h[m[1]] = m[2]; return h; }
  function pgnDate(h) {
    const d = (h.UTCDate || h.EndDate || h.Date || '').replace(/\?\?/g, '01'), t = h.UTCTime || h.EndTime || '12:00:00';
    const m = /(\d{4})\.(\d{2})\.(\d{2})/.exec(d); if (!m) return 0;
    const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${t.slice(0, 8)}Z`); return isFinite(ms) ? ms : 0;
  }
  function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'p' + (h >>> 0).toString(36); }
  function playersOf(pgns) {
    const n = {};
    for (const p of pgns) { const h = hdr(p); for (const k of [h.White, h.Black]) if (k && k !== '?') n[k] = (n[k] || 0) + 1; }
    return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }
  function gameFromPgn(pgn, meName) {
    const h = hdr(pgn);
    const me = (h.Black || '').toLowerCase() === meName.toLowerCase() ? 'b' : 'w';
    const r = h.Result || '*';
    const res = r === '1/2-1/2' ? 'draw' : r === '1-0' ? (me === 'w' ? 'win' : 'loss') : r === '0-1' ? (me === 'b' ? 'win' : 'loss') : 'draw';
    const tt = (h.Termination || '').toLowerCase();
    const term = /checkmate|mat/.test(tt) ? 'mat' : /resign|abandon/.test(tt) ? 'abandon' : /time|temps/.test(tt) ? 'temps' : /abandoned/.test(tt) ? 'parti' : /draw|agreed|repetition|stalemate|insufficient/.test(tt) || res === 'draw' ? 'nulle' : 'autre';
    const wE = +h.WhiteElo || null, bE = +h.BlackElo || null;
    return { id: (h.Link || h.Site || '').includes('/game/') ? (h.Link || h.Site) : hash(pgn), pgn, me, res, term, speed: speedOf(h.TimeControl), date: pgnDate(h),
      white: h.White || 'Blancs', black: h.Black || 'Noirs', wElo: wE, bElo: bE, myElo: me === 'w' ? wE : bE, oppElo: me === 'w' ? bE : wE,
      opp: me === 'w' ? h.Black : h.White, url: (h.Link || '').startsWith('https://') ? h.Link : null };
  }
  // Nom d'ouverture sans moteur : dernière position nommée de la base
  function openingOf(pgn) {
    try {
      const g = parseGame(pgn); let best = null;
      for (let i = 1; i < Math.min(g.fens.length, 31); i++) { const n = openings().names[fenKey(g.fens[i])]; if (n) best = n; }
      return best;
    } catch { return null; }
  }

  // =====================================================================
  //  Profil : état, analyse en lot
  // =====================================================================
  const P = { prof: null, running: false, paused: false, job: null, perPos: null, msg: '', err: false, tab: 'chesscom', pending: null, current: null };
  let saveT = 0;
  const saveProfile = () => { clearTimeout(saveT); saveT = setTimeout(() => kv.set('profile', P.prof), 300); };

  async function loadProfile(src, user, limit, depth, pgnText, meName) {
    P.msg = 'Récupération de tes parties…'; P.err = false; renderProfile();
    let data;
    try {
      if (src === 'chesscom') data = await fetchChesscom(user, limit);
      else if (src === 'lichess') data = await fetchLichess(user, limit);
      else {
        const pgns = splitPgns(pgnText);
        data = { games: pgns.map(p => gameFromPgn(p, meName)).sort((a, b) => b.date - a.date).slice(0, limit), ratings: [] };
        user = meName;
      }
    } catch (e) { P.msg = e.message; P.err = true; renderProfile(); return; }
    if (!data.games.length) { P.msg = 'Aucune partie trouvée.'; P.err = true; renderProfile(); return; }
    const old = P.prof && P.prof.user.toLowerCase() === user.toLowerCase() ? Object.fromEntries(P.prof.games.map(g => [g.id, g])) : {};
    for (const g of data.games) { if (old[g.id]?.an) g.an = old[g.id].an; g.opening = openingOf(g.pgn); }
    if (P.job) P.job.cancelled = true;
    P.prof = { source: src, user, ratings: data.ratings, games: data.games, depth, updated: Date.now() };
    P.msg = ''; P.paused = false;
    await kv.set('profile', P.prof);
    renderProfile(); runQueue();
  }

  async function runQueue() {
    if (P.running || !P.prof) return;
    P.running = true;
    const job = P.job = { cancelled: false };
    try {
      await enginePool(ctx.ENGINE_URL)[0].start();
      while (!job.cancelled && !P.paused && !P.hold) {
        const g = P.prof.games.find(x => !x.an && !x.bad);
        if (!g) break;
        let game; try { game = parseGame(g.pgn); } catch { g.bad = true; continue; }
        if (game.moves.length < 2) { g.bad = true; continue; }
        P.current = { id: g.id, done: 0, n: game.fens.length };
        const evals = [], todo = [];
        game.fens.forEach((f, k) => { if (terminalScore(f)) evals[k] = { depth: 0, lines: [] }; else todo.push(k); });
        const t0 = performance.now();
        const elos = [g.wElo, g.bElo].filter(x => x > 0);
        await analyseGameFast(ctx.ENGINE_URL, game.fens, todo, {
          depth: P.prof.depth, job, evals,
          // 2e ligne : coups « ! » possibles, et mes erreurs (pour ne garder que les exercices à solution nette)
          secondFor: ev => reviewGame(game, ev, openings(), { elo: elos.length ? mean(elos) : null }).moves
            .map((r, i) => (r.isBest && !r.inBook && r.legal > 1) || (r.color === g.me && ['mistake', 'blunder', 'miss'].includes(r.cls)) ? i : -1).filter(i => i >= 0),
          onPhase: (p, n) => { P.current.n += n; },
          onResult: () => {
            P.current.done++;
            const dt = (performance.now() - t0) / P.current.done; P.perPos = P.perPos == null ? dt : P.perPos * 0.8 + dt * 0.2;
            throttleRender();
          },
        });
        if (job.cancelled || P.paused || evals.length < game.fens.length || evals.some(x => !x)) break;
        g.an = summarize(g, game, evals);
        await kv.set('ev:' + g.id, evals);
        saveProfile(); P.current = null;
        puzCache = null;
        throttleRender(true);
      }
    } catch (e) { P.msg = 'Analyse interrompue : ' + e.message; P.err = true; }
    P.running = false; P.current = null;
    throttleRender(true);
  }
  let rT = 0, rPending = false;
  function throttleRender(force) {
    if (view !== 'pro') { if (force && view === 'puz' && !Z.cur) renderPuzSide(); return; }
    const now = performance.now();
    if (force || now - rT > 900) { rT = now; renderProfile(); return; }
    if (!rPending) { rPending = true; setTimeout(() => { rPending = false; rT = performance.now(); if (view === 'pro') renderProfile(); }, 900); }
  }

  function summarize(g, game, evals) {
    const elos = [g.wElo, g.bElo].filter(x => x > 0);
    const R = reviewGame(game, evals, openings(), { elo: elos.length ? mean(elos) : null });
    const me = g.me, op = me === 'w' ? 'b' : 'w';
    const mine = R.moves.filter(r => r.color === me);
    const oob = mine.find(r => !r.inBook && r.cls !== 'forced');
    const puz = [];
    R.moves.forEach((r, i) => {
      if (r.color !== me || !['mistake', 'blunder', 'miss'].includes(r.cls)) return;
      const bl = r.bestLine; if (!bl?.pv?.length) return;
      if (r.wpBest < 25) return;                       // position déjà perdue : pas d'exercice utile
      const mate = bl.score.mate > 0 ? bl.score.mate : 0;
      const gain = pvGain(r.before, bl.pv);
      if (!(mate || r.gap == null || r.gap >= 8 || gain >= 2)) return; // il faut une solution nette
      const prevMove = i > 0 ? R.moves[i - 1].uci : null;
      puz.push({ id: g.id + '#' + i, gid: g.id, ply: i, fen: r.before, line: bl.pv.slice(0, 10), score: bl.score, played: r.uci, san: r.san,
        cls: r.cls, loss: r.loss, phase: r.phase, mate, gain, prev: prevMove, opp: g.opp, date: g.date });
    });
    const opErr = mine.filter(r => r.phase === 'opening' && ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(r.cls))
      .map(r => ({ ply: r.i, san: r.san, cls: r.cls, best: r.bestLine ? pvToSan(r.before, r.bestLine.pv, 1)[0] : null }));
    return {
      depth: P.prof.depth, acc: { me: R.accuracy[me], op: R.accuracy[op] }, counts: { me: R.counts[me], op: R.counts[op] },
      phase: R.phaseAcc[me], opening: R.opening || g.opening, moves: game.moves.length,
      oob: oob ? { ply: oob.i, san: oob.san, cls: oob.cls, best: oob.bestLine ? pvToSan(oob.before, oob.bestLine.pv, 1)[0] : null } : null,
      opErr, puz,
    };
  }

  // =====================================================================
  //  Profil : affichage
  // =====================================================================
  function renderProfile() {
    const el = $('pro');
    if (!P.prof) { el.innerHTML = setupHtml(); bindSetup(); return; }
    const pr = P.prof, G = pr.games, A = G.filter(g => g.an);
    const st = stats(pr);
    const done = A.length, total = G.filter(g => !g.bad).length;
    const left = total - done;
    const posLeft = left * 75 - (P.current?.done || 0);
    const eta = P.perPos && left ? Math.max(1, Math.round(posLeft * P.perPos / 60000)) : null;
    const progress = left ? `<div class="card prog on">
        <div class="row"><span>${P.paused ? 'Analyse en pause' : P.running ? `Analyse de tes parties · profondeur ${pr.depth}${eta ? ` · encore ~${eta} min` : ''}` : 'Analyse en attente'}</span><span>${done}/${total}</span></div>
        <div class="bar"><i style="width:${100 * (done + (P.current ? P.current.done / P.current.n : 0)) / Math.max(1, total)}%"></i></div>
        <div class="row2"><button class="btn" id="pPause">${P.paused || !P.running ? 'Reprendre l\'analyse' : 'Mettre en pause'}</button><span class="hint">Les statistiques se remplissent au fur et à mesure. Tu peux utiliser le reste de l'appli pendant ce temps.</span></div>
      </div>` : '';
    const rat = (pr.ratings.length ? pr.ratings : st.ratingsFromGames).map(r =>
      `<div class="rt"><span>${esc(r.label)}</span><b>${r.rating}</b>${r.best ? `<small>record ${r.best}</small>` : ''}</div>`).join('');
    el.innerHTML = `
      <section class="hero card">
        <div class="av">${esc((pr.user || '?')[0].toUpperCase())}</div>
        <div class="hi"><h1>${esc(pr.user)}</h1><p>${({ chesscom: 'Chess.com', lichess: 'Lichess', pgn: 'Fichier PGN' })[pr.source]} · ${total} partie${total > 1 ? 's' : ''} chargée${total > 1 ? 's' : ''}${pr.updated ? ' · ' + dateFr(pr.updated) : ''}</p></div>
        <div class="hb">${pr.source !== 'pgn' ? '<button class="btn" id="pRefresh">Mettre à jour</button>' : ''}<button class="btn" id="pChange">Changer de profil</button></div>
        <div class="rts">${rat || '<span class="hint">Classement inconnu</span>'}</div>
      </section>
      ${P.msg ? `<p class="msg${P.err ? ' err' : ''}">${esc(P.msg)}</p>` : ''}
      ${progress}
      ${done ? dashHtml(pr, st) : `<div class="card empty"><h2>Analyse en cours…</h2><p>Stockfish passe tes parties en revue une par une. Les premiers résultats apparaissent dès la première partie terminée.</p></div>`}
      ${gamesHtml(pr)}`;
    $('pChange').onclick = () => { if (P.job) P.job.cancelled = true; P.setup = true; P.prevProf = P.prof; P.prof = null; renderProfile(); };
    if ($('pRefresh')) $('pRefresh').onclick = () => loadProfile(pr.source, pr.user, Math.max(G.length, 20), pr.depth);
    if ($('pPause')) $('pPause').onclick = () => { if (P.running && !P.paused) { P.paused = true; } else { P.paused = false; runQueue(); } renderProfile(); };
    el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openGame(b.dataset.open));
    el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const [v, f] = b.dataset.go.split(':'); if (v === 'puz' && f) Z.filter = f; show(v); });
    el.querySelectorAll('[data-fam]').forEach(b => b.onclick = () => { O.sel = JSON.parse(b.dataset.fam); O.tab = 'rep'; show('ope'); });
    el.querySelectorAll('[data-spd]').forEach(b => b.onclick = () => { P.spd = b.dataset.spd; renderProfile(); });
  }

  function setupHtml() {
    const t = P.tab;
    return `<section class="card setup">
      <h1>Ton profil d'échecs</h1>
      <p class="lead">Donne ton pseudo : l'appli récupère tes parties récentes, les analyse toutes avec Stockfish et en tire tes statistiques, des exercices sur tes propres erreurs et un bilan de tes ouvertures.</p>
      <div class="tabs" role="tablist">
        ${[['chesscom', 'Chess.com'], ['lichess', 'Lichess'], ['pgn', 'Fichier PGN']].map(([k, l]) => `<button role="tab" data-ptab="${k}" aria-selected="${t === k}">${l}</button>`).join('')}
      </div>
      <form id="pForm">
        ${t !== 'pgn' ? `<div class="f"><input id="pUser" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ton nom d'utilisateur ${t === 'lichess' ? 'Lichess' : 'Chess.com'}" value="${esc(P.preUser || (localStorage.getItem('cdo.puser.' + t) ? JSON.parse(localStorage.getItem('cdo.puser.' + t)) : ''))}"></div>` :
        `<div class="f"><label class="file btn"><input type="file" id="pFile" accept=".pgn,.txt,application/x-chess-pgn,text/plain" multiple>Choisir un fichier .pgn</label><span class="hint" id="pFileN"></span></div>
         <div class="f"><textarea id="pPgn" spellcheck="false" placeholder="…ou colle ici une ou plusieurs parties au format PGN"></textarea></div>
         <div class="f" id="pWhoW" hidden><label class="lbl" for="pWho" style="margin:0;align-self:center">C'est toi :</label><select id="pWho"></select></div>
         <p class="hint">Sur Chess.com (site web) : <b>Parties → Archive</b>, coche les parties puis <b>Télécharger</b>. Sur Lichess : ton profil → <b>Exporter les parties</b>.</p>`}
        <span class="lbl">Nombre de parties</span>
        <div class="seg">${[20, 50, 100].map(n => `<button type="button" data-pn="${n}" aria-pressed="${(P.n || 20) === n}">${n}<small>${n === 20 ? 'les plus récentes' : n === 50 ? 'un bon aperçu' : 'bilan complet'}</small></button>`).join('')}</div>
        <span class="lbl">Précision de l'analyse</span>
        <div class="seg">${[[10, 'Express', '~5 s par partie'], [12, 'Rapide', '~15 s par partie'], [16, 'Précise', '~1 min par partie']].map(([d, l, s]) => `<button type="button" data-pd="${d}" aria-pressed="${(P.d || 12) === d}">${l}<small>${s}</small></button>`).join('')}</div>
        <button class="btn pri big" type="submit">Analyser mes parties</button>
        ${P.prevProf ? '<button class="btn big" type="button" id="pBack">Revenir au profil précédent</button>' : ''}
      </form>
      ${P.msg ? `<p class="msg${P.err ? ' err' : ''}">${esc(P.msg)}</p>` : ''}
    </section>`;
  }
  function bindSetup() {
    document.querySelectorAll('[data-ptab]').forEach(b => b.onclick = () => { P.tab = b.dataset.ptab; P.msg = ''; renderProfile(); });
    document.querySelectorAll('[data-pn]').forEach(b => b.onclick = () => { P.n = +b.dataset.pn; document.querySelectorAll('[data-pn]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
    document.querySelectorAll('[data-pd]').forEach(b => b.onclick = () => { P.d = +b.dataset.pd; document.querySelectorAll('[data-pd]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
    if ($('pBack')) $('pBack').onclick = () => { P.prof = P.prevProf; P.prevProf = null; P.msg = ''; renderProfile(); runQueue(); };
    const who = () => {
      const txt = $('pPgn').value; const names = playersOf(splitPgns(txt));
      $('pWhoW').hidden = !names.length;
      $('pWho').innerHTML = names.map(n => `<option>${esc(n)}</option>`).join('');
    };
    if ($('pFile')) {
      $('pFile').onchange = async () => {
        const fs = [...$('pFile').files]; let txt = '';
        for (const f of fs) txt += (await f.text()) + '\n\n';
        $('pPgn').value = txt.trim(); $('pFileN').textContent = `${splitPgns(txt).length} parties dans ${fs.length > 1 ? fs.length + ' fichiers' : esc(fs[0]?.name || '')}`;
        who();
      };
      $('pPgn').oninput = who;
    }
    $('pForm').onsubmit = e => {
      e.preventDefault();
      const n = P.n || 20, d = P.d || 12;
      if (P.tab === 'pgn') {
        const txt = $('pPgn').value.trim(); if (!txt) { P.msg = 'Ajoute un fichier ou colle des parties.'; P.err = true; renderProfile(); return; }
        const me = $('pWho').value || playersOf(splitPgns(txt))[0] || 'Moi';
        P.prevProf = null; loadProfile('pgn', me, n, d, txt, me);
      } else {
        const u = $('pUser').value.trim(); if (!u) return;
        localStorage.setItem('cdo.puser.' + P.tab, JSON.stringify(u));
        P.prevProf = null; loadProfile(P.tab, u, n, d);
      }
    };
  }

  function stats(pr) {
    const G = pr.games.filter(g => !g.bad), A = G.filter(g => g.an);
    const bySpeed = {};
    for (const g of G) (bySpeed[g.speed] ||= []).push(g);
    const ratingsFromGames = Object.entries(bySpeed).sort((a, b) => b[1].length - a[1].length).map(([k, gs]) => {
      const last = gs.slice().sort((a, b) => b.date - a.date).find(g => g.myElo);
      return last ? { k, label: SPEED_FR[k] || k, rating: last.myElo } : null;
    }).filter(Boolean);
    const rec = c => { const gs = G.filter(g => !c || g.me === c); return { n: gs.length, w: gs.filter(g => g.res === 'win').length, d: gs.filter(g => g.res === 'draw').length, l: gs.filter(g => g.res === 'loss').length }; };
    const accMe = mean(A.map(g => g.an.acc.me).filter(x => x != null)), accOp = mean(A.map(g => g.an.acc.op).filter(x => x != null));
    const per = (who, k) => A.length ? A.reduce((s, g) => s + (g.an.counts[who]?.[k] || 0), 0) / A.length : 0;
    const phase = {};
    for (const ph of ['opening', 'middlegame', 'endgame']) phase[ph] = mean(A.map(g => g.an.phase?.[ph]).filter(x => x != null));
    const terms = { win: {}, loss: {} };
    for (const g of G) if (g.res !== 'draw') terms[g.res][g.term] = (terms[g.res][g.term] || 0) + 1;
    // Ouvertures
    const fams = {};
    for (const g of G) {
      const op = g.an?.opening || g.opening; const f = famOf(op?.[1]); if (!f) continue;
      const key = g.me + '|' + f;
      const o = fams[key] ||= { fam: f, color: g.me, n: 0, w: 0, d: 0, l: 0, acc: [], vars: {}, errs: [] };
      o.n++; o[g.res === 'win' ? 'w' : g.res === 'draw' ? 'd' : 'l']++;
      if (g.an?.phase?.opening != null) o.acc.push(g.an.phase.opening);
      o.vars[op[1]] = (o.vars[op[1]] || 0) + 1;
      if (g.an?.opErr?.length) o.errs.push({ gid: g.id, ...g.an.opErr[0] });
    }
    const famList = Object.values(fams).map(o => ({ ...o, score: (o.w + o.d / 2) / o.n, acc: mean(o.acc) })).sort((a, b) => b.n - a.n);
    return { G, A, bySpeed, ratingsFromGames, rec, accMe, accOp, per, phase, terms, famList };
  }

  function dashHtml(pr, st) {
    const { A, rec, per } = st;
    const all = rec(), W = rec('w'), B = rec('b');
    const pctS = r => r.n ? Math.round(100 * (r.w + r.d / 2) / r.n) + ' %' : '–';
    const kpi = (lab, val, sub) => `<div class="kpi"><span>${lab}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    // Graphique Elo par cadence
    const speeds = Object.entries(st.bySpeed).filter(([, gs]) => gs.some(g => g.myElo)).sort((a, b) => b[1].length - a[1].length).map(([k]) => k);
    const spd = speeds.includes(P.spd) ? P.spd : speeds[0];
    const eloPts = (st.bySpeed[spd] || []).filter(g => g.myElo).sort((a, b) => a.date - b.date).map(g => g.myElo);
    const accG = A.slice().sort((a, b) => a.date - b.date).slice(-40);
    // Qualité des coups (par partie)
    const QK = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    const qMax = Math.max(1, ...QK.map(k => Math.max(per('me', k), per('op', k))));
    const ins = insights(st);
    const ph = st.phase;
    const term = (res) => {
      const t = st.terms[res], n = Object.values(t).reduce((s, x) => s + x, 0);
      if (!n) return '<span class="hint">Aucune</span>';
      return Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="tm"><span>${TERM_FR[k] || k}</span><i><b style="width:${100 * v / n}%"></b></i><em>${v}</em></div>`).join('');
    };
    const famRows = (c) => st.famList.filter(f => f.color === c).slice(0, 5).map(f => `<button class="fr" data-fam='${esc(JSON.stringify({ fam: f.fam, color: c }))}'>
        <span class="fn">${esc(famFr(f.fam))}</span><span class="wdl"><i class="w" style="flex:${f.w}"></i><i class="d" style="flex:${f.d}"></i><i class="l" style="flex:${f.l}"></i></span><em>${f.n} · ${Math.round(100 * f.score)} %</em></button>`).join('') || '<span class="hint">Pas encore de partie</span>';
    return `
      <div class="grid">
        <section class="card kpis">
          ${kpi('Parties', all.n, `${all.w} V · ${all.d} N · ${all.l} D`)}
          ${kpi('Score', pctS(all), `Blancs ${pctS(W)} · Noirs ${pctS(B)}`)}
          ${kpi('Ta précision', fmt(st.accMe), `adversaires : ${fmt(st.accOp)}`)}
          ${kpi('Gaffes / partie', fmt(per('me', 'blunder')), `erreurs : ${fmt(per('me', 'mistake'))} · manqués : ${fmt(per('me', 'miss'))}`)}
        </section>
        <section class="card wide">
          <div class="ch"><h2>Évolution de ton classement</h2><div class="chips">${speeds.map(s => `<button class="chip" data-spd="${s}" aria-pressed="${s === spd}">${SPEED_FR[s] || s}</button>`).join('')}</div></div>
          ${lineChart(eloPts)}
          <h2 class="mt">Ta précision partie par partie</h2>
          ${barChart(accG)}
        </section>
        <section class="card">
          <h2>À travailler en priorité</h2>
          <div class="ins">${ins.map(i => `<div class="in ${i.tone}"><p>${i.html}</p>${i.go ? `<button class="btn sm" data-go="${i.go}">${i.cta}</button>` : ''}</div>`).join('') || '<p class="hint">Analyse encore quelques parties pour obtenir des conseils.</p>'}</div>
        </section>
        <section class="card">
          <h2>Qualité de tes coups</h2><p class="hint">Moyenne par partie · toi <i class="lg me"></i> adversaires <i class="lg op"></i></p>
          <div class="q">${QK.map(k => `<div class="qr"><span class="k">${badge(k)}${LABEL[k]}</span><div class="qb"><i class="me c-${k}" style="width:${100 * per('me', k) / qMax}%"></i><i class="op" style="width:${100 * per('op', k) / qMax}%"></i></div><em>${fmt(per('me', k))}</em></div>`).join('')}</div>
        </section>
        <section class="card">
          <h2>Précision par phase</h2>
          ${['opening', 'middlegame', 'endgame'].map(k => `<div class="pb"><span>${({ opening: 'Ouverture', middlegame: 'Milieu de jeu', endgame: 'Finale' })[k]}</span><i><b style="width:${ph[k] ?? 0}%"></b></i><em>${fmt(ph[k])}</em></div>`).join('')}
          <h2 class="mt">Comment se terminent tes parties</h2>
          <div class="tms"><div><h3>Victoires</h3>${term('win')}</div><div><h3>Défaites</h3>${term('loss')}</div></div>
        </section>
        <section class="card">
          <h2>Tes ouvertures</h2>
          <h3>Avec les Blancs</h3><div class="frs">${famRows('w')}</div>
          <h3>Avec les Noirs</h3><div class="frs">${famRows('b')}</div>
          <button class="btn sm mt" data-go="ope">Travailler mes ouvertures</button>
        </section>
      </div>`;
  }

  function lineChart(pts) {
    if (pts.length < 2) return '<p class="hint">Pas assez de parties classées pour tracer une courbe.</p>';
    const w = 600, h = 150, lo = Math.min(...pts), hi = Math.max(...pts), pad = Math.max(10, (hi - lo) * 0.15);
    const y = v => h - 18 - (v - lo + pad) / (hi - lo + 2 * pad) * (h - 30);
    const x = i => 8 + i * (w - 16) / (pts.length - 1);
    const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const delta = pts[pts.length - 1] - pts[0];
    return `<div class="lc"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Classement de ${pts[0]} à ${pts[pts.length - 1]}">
      <path d="${d}L${x(pts.length - 1)},${h}L${x(0)},${h}Z" fill="var(--acc)" opacity=".12"/><path d="${d}" fill="none" stroke="var(--acc)" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>
      <div class="lcl"><span>min ${lo}</span><span>max ${hi}</span><b class="${delta >= 0 ? 'up' : 'dn'}">${pts[pts.length - 1]} (${delta >= 0 ? '+' : ''}${delta} sur ${pts.length} parties)</b></div></div>`;
  }
  function barChart(gs) {
    if (!gs.length) return '<p class="hint">Aucune partie analysée.</p>';
    return `<div class="bc">${gs.map(g => `<button class="bcb ${g.res}" data-open="${esc(g.id)}" title="${esc(`contre ${g.opp} · ${fmt(g.an.acc.me)}`)}" aria-label="Partie contre ${esc(g.opp)}, précision ${fmt(g.an.acc.me)}"><i style="height:${Math.max(4, g.an.acc.me || 0)}%"></i></button>`).join('')}</div>
      <p class="hint">Vert : victoire · rouge : défaite · gris : nulle. Touche une barre pour revoir la partie.</p>`;
  }

  function insights(st) {
    const out = [], { A, per, phase } = st;
    if (A.length < 2) return out;
    const b = per('me', 'blunder'), m = per('me', 'miss'), mi = per('me', 'mistake');
    if (b >= 0.6) out.push({ tone: 'bad', html: `Tu fais en moyenne <b>${fmt(b)} gaffe${b >= 1.5 ? 's' : ''} par partie</b>. Avant chaque coup, vérifie : « quelles pièces sont attaquées ? qu'est-ce que mon coup laisse sans défense ? »`, go: 'puz:blunder', cta: 'Corriger mes gaffes' });
    if (m >= 0.4) out.push({ tone: 'mid', html: `Tu laisses passer <b>${fmt(m)} occasion${m >= 1.5 ? 's' : ''} par partie</b> (coups manqués) : l'adversaire se trompe, mais tu ne le punis pas. Cherche d'abord les échecs, les prises et les menaces.`, go: 'puz:miss', cta: 'Retrouver mes occasions' });
    const phs = Object.entries(phase).filter(([, v]) => v != null);
    if (phs.length >= 2) {
      const [wk, wv] = phs.reduce((a, c) => c[1] < a[1] ? c : a), [sk, sv] = phs.reduce((a, c) => c[1] > a[1] ? c : a);
      const F = { opening: 'l\'ouverture', middlegame: 'le milieu de jeu', endgame: 'les finales' };
      if (sv - wv >= 5) out.push({ tone: 'mid', html: `Ta phase la plus faible : <b>${F[wk]}</b> (précision ${fmt(wv)} contre ${fmt(sv)} dans ${F[sk]}).`, go: wk === 'opening' ? 'ope' : 'puz:' + wk, cta: wk === 'opening' ? 'Travailler mes ouvertures' : 'Exercices de cette phase' });
    }
    const lt = st.terms.loss.temps || 0, ln = Object.values(st.terms.loss).reduce((s, x) => s + x, 0);
    if (ln >= 3 && lt / ln >= 0.25) out.push({ tone: 'mid', html: `<b>${lt} de tes ${ln} défaites</b> sont au temps : joue plus vite les coups simples (reprises, coups forcés) et garde du temps pour les moments critiques.` });
    const worst = st.famList.filter(f => f.n >= 3).sort((a, b) => a.score - b.score)[0];
    if (worst && worst.score < 0.45) out.push({ tone: 'bad', html: `Ouverture à revoir : <b>${esc(famFr(worst.fam))}</b> avec les ${colorFr(worst.color)} — ${Math.round(100 * worst.score)} % de score sur ${worst.n} parties.`, go: 'ope', cta: 'Voir cette ouverture' });
    const best = st.famList.filter(f => f.n >= 3).sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= 0.6) out.push({ tone: 'good', html: `Ton arme : <b>${esc(famFr(best.fam))}</b> avec les ${colorFr(best.color)} — ${Math.round(100 * best.score)} % de score sur ${best.n} parties.` });
    if (mi < 0.5 && b < 0.4) out.push({ tone: 'good', html: 'Peu de grosses erreurs : ton jeu est solide. Pour progresser, travaille la précision dans les positions calmes.' });
    return out.slice(0, 5);
  }

  function gamesHtml(pr) {
    const G = pr.games.filter(g => !g.bad);
    return `<section class="card"><h2>Tes parties</h2><div class="glist">${G.map(g => {
      const a = g.an; const op = a?.opening || g.opening;
      return `<button class="gm" data-open="${esc(g.id)}"><span class="r ${g.res}">${g.res === 'win' ? 'V' : g.res === 'loss' ? 'D' : 'N'}</span>
        <b>contre ${esc(g.opp || '?')}${g.oppElo ? ` (${g.oppElo})` : ''}</b>
        <em>${a ? `<strong>${fmt(a.acc.me)}</strong>` : P.current?.id === g.id ? 'analyse…' : 'en attente'}</em>
        <span>${g.me === 'w' ? 'Blancs' : 'Noirs'} · ${esc(SPEED_FR[g.speed] || '')} · ${esc(dateFr(g.date))}${op ? ' · ' + esc(famFr(famOf(op[1]))) : ''}${a && (a.counts.me.blunder || a.counts.me.brilliant) ? ` · ${a.counts.me.brilliant ? a.counts.me.brilliant + ' !! ' : ''}${a.counts.me.blunder ? a.counts.me.blunder + ' ??' : ''}` : ''}</span></button>`;
    }).join('')}</div></section>`;
  }

  async function openGame(id) {
    const g = P.prof?.games.find(x => x.id === id); if (!g) return;
    const evals = g.an ? await kv.get('ev:' + id) : null;
    ctx.openGame(g.pgn, { meta: { id: g.id, speed: SPEED_FR[g.speed] || '' }, evals, orient: g.me });
    show('ana');
  }

  // =====================================================================
  //  Exercices tirés de tes parties
  // =====================================================================
  const Z = { filter: 'all', prog: {}, list: [], cur: null, board: null, i: 0 };
  let puzCache = null;
  const PF = [['all', 'Tous'], ['blunder', 'Gaffes'], ['miss', 'Coups manqués'], ['mate', 'Mats'], ['opening', 'Ouverture'], ['middlegame', 'Milieu de jeu'], ['endgame', 'Finale'], ['todo', 'À revoir']];
  function allPuzzles() {
    if (puzCache) return puzCache;
    puzCache = (P.prof?.games || []).filter(g => g.an?.puz).flatMap(g => g.an.puz);
    return puzCache;
  }
  function filtered() {
    const f = Z.filter, pr = Z.prog;
    return allPuzzles().filter(p => f === 'all' || p.cls === f || (f === 'mate' && p.mate) || p.phase === f || (f === 'todo' && pr[p.id] && !pr[p.id].ok))
      .sort((a, b) => rank(a) - rank(b) || b.date - a.date || a.ply - b.ply);
  }
  function rank(p) { const s = Z.prog[p.id]; return !s ? 0 : !s.ok ? 1 : 2; }
  function enterPuzzles() {
    if (!Z.board) Z.board = new Board($('puzBoard'), { onMove: onPuzMove });
    if (!Z.cur || Z.cur.done) nextPuzzle(); else renderPuzSide();
  }
  function nextPuzzle(skipId) {
    const L = filtered();
    const p = L.find(x => x.id !== skipId && rank(x) < 2) || L.find(x => x.id !== skipId) || L[0];
    if (!p) { Z.cur = null; Z.board.set(new Chess().fen(), { movable: null, orientation: 'w' }); renderPuzSide(); return; }
    startPuzzle(p);
  }
  function startPuzzle(p) {
    const side = p.fen.split(' ')[1];
    Z.cur = { p, fen: p.fen, step: 0, side, line: p.line.slice(), failed: false, done: false, busy: false, hint: 0, msg: null, bestScore: p.score };
    let last = null;
    if (p.prev) last = { from: p.prev.slice(0, 2), to: p.prev.slice(2, 4) };
    Z.board.set(p.fen, { orientation: side, movable: side, last });
    renderPuzSide();
  }
  const PMAX = 7;
  async function onPuzMove(uci) {
    const c = Z.cur; if (!c || c.done || c.busy) return;
    const exp = c.line[c.step];
    const ok = uci === exp || (exp && uci.slice(0, 4) === exp.slice(0, 4) && exp.length === 5);
    if (ok) {
      playP(exp, 'good');
      if (new Chess(c.fen).isCheckmate()) return finishP(true, 'Échec et mat ! Bien vu.');
      const reply = c.line[c.step];
      if (!reply || c.step >= PMAX) return finishP(true);
      c.busy = true; c.msg = { t: 'good', s: 'Bien joué ! Continue…' }; renderPuzSide();
      await sleep(500);
      if (Z.cur !== c) return;
      playP(reply, 'opp');
      if (!c.line[c.step]) { c.busy = false; return finishP(true); }
      // La suite est-elle encore forcée ? On vérifie avec le moteur
      const r = await iEngine().analyse(c.fen, { depth: 14, multipv: 2 });
      if (Z.cur !== c) return;
      c.busy = false;
      const l = r?.lines || [];
      if (!l[0]) return finishP(true);
      if (l[0].pv[0] !== c.line[c.step]) c.line = c.line.slice(0, c.step).concat(l[0].pv);
      c.bestScore = l[0].score;
      const forcing = l[0].score.mate > 0 || !l[1] || winPct(l[0].score) - winPct(l[1].score) >= 12;
      if (!forcing) return finishP(true);
      c.msg = { t: 'good', s: 'Bien joué ! Trouve maintenant le coup suivant.' };
      Z.board.set(c.fen, { orientation: c.side, movable: c.side, last: Z.board.last });
      renderPuzSide();
    } else {
      // Un autre coup peut être aussi bon : on demande au moteur
      const after = applyUci(c.fen, uci); if (!after) return;
      c.busy = true; c.msg = { t: 'wait', s: 'Je vérifie ce coup…' };
      Z.board.set(after.fen, { orientation: c.side, movable: null, last: { from: uci.slice(0, 2), to: uci.slice(2, 4) } });
      renderPuzSide();
      let good = new Chess(after.fen).isCheckmate();
      if (!good) {
        const r = await iEngine().analyse(after.fen, { depth: 13, multipv: 1 });
        if (Z.cur !== c) return;
        const s = neg(r?.lines?.[0]?.score);
        good = !!s && (winPct(c.bestScore) - winPct(s) <= 2.5 || (c.bestScore.mate > 0 && s.mate > 0));
      }
      c.busy = false;
      if (good) { c.fen = after.fen; c.step = c.line.length; return finishP(true, `${toFr(after.san)} marche aussi ! La suite du moteur était ${toFr(pvToSan(c.p.fen, c.p.line, 1)[0])}.`); }
      if (!c.failed) { c.failed = true; saveProg(c.p.id, false); }
      c.msg = { t: 'bad', s: `${toFr(after.san)} n'est pas le bon coup. Réessaie !` }; sfx.play('error');
      renderPuzSide();
      await sleep(900);
      if (Z.cur !== c) return;
      Z.board.set(c.fen, { orientation: c.side, movable: c.side, last: null });
    }
  }
  function playP(uci, tone) {
    const c = Z.cur, r = applyUci(c.fen, uci); if (!r) return;
    c.fen = r.fen; c.step++;
    Z.board.set(c.fen, { orientation: c.side, movable: null, last: { from: uci.slice(0, 2), to: uci.slice(2, 4), color: tone === 'good' ? '#8bc26a' : undefined } });
  }
  function finishP(ok, text) {
    const c = Z.cur; c.done = true; c.busy = false;
    if (!c.failed && ok) saveProg(c.p.id, true);
    setTimeout(() => sfx.play('notify'), 200);
    c.msg = { t: c.failed ? 'mid' : 'good', s: text || (c.failed ? 'Résolu, mais pas du premier coup : il reviendra dans « À revoir ».' : 'Exercice réussi !') };
    Z.board.set(c.fen, { orientation: c.side, movable: null, last: Z.board.last });
    renderPuzSide();
  }
  async function showSolution() {
    const c = Z.cur; if (!c || c.done) return;
    if (!c.failed) { c.failed = true; saveProg(c.p.id, false); }
    c.busy = true; c.msg = { t: 'mid', s: 'Voici la solution.' }; renderPuzSide();
    const stop = Math.min(c.line.length, Math.max(c.step + 1, PMAX));
    while (c.step < stop && Z.cur === c) {
      const uci = c.line[c.step];
      playP(uci, c.fen.split(' ')[1] === c.side ? 'good' : 'opp');
      Z.board.arrows = []; Z.board.render();
      await sleep(750);
    }
    if (Z.cur === c) finishP(false, `Solution : ${pvToSan(c.p.fen, c.line.slice(0, stop), stop).map(toFr).join(' ')}`);
  }
  function hint() {
    const c = Z.cur; if (!c || c.done || c.busy) return;
    const u = c.line[c.step]; if (!u) return;
    c.hint++;
    if (c.hint === 1) { Z.board.marks = { [u.slice(0, 2)]: 'rgba(80,150,230,.6)' }; c.msg = { t: 'wait', s: 'Indice : la pièce à jouer est surlignée en bleu.' }; }
    else { Z.board.arrows = [{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'rgba(80,150,230,.85)' }]; c.msg = { t: 'wait', s: 'Le coup est indiqué par la flèche.' }; if (!c.failed) { c.failed = true; saveProg(c.p.id, false); } }
    Z.board.render(); renderPuzSide();
  }
  function saveProg(id, ok) {
    const s = Z.prog[id] ||= { n: 0, ok: false };
    s.n++; s.ok = ok; s.at = Date.now();
    kv.set('puzprog', Z.prog);
  }
  function renderPuzSide() {
    const el = $('puzSide'); if (!el) return;
    const all = allPuzzles(), pr = Z.prog;
    const solved = all.filter(p => pr[p.id]?.ok).length, todo = all.filter(p => pr[p.id] && !pr[p.id].ok).length, fresh = all.filter(p => !pr[p.id]).length;
    const c = Z.cur;
    const head = `<div class="card"><h2>Exercices tirés de tes parties</h2>
      <div class="kpis sm">${[['Nouveaux', fresh], ['Réussis', solved], ['À revoir', todo]].map(([l, v]) => `<div class="kpi"><span>${l}</span><b>${v}</b></div>`).join('')}</div>
      <div class="chips mt">${PF.map(([k, l]) => `<button class="chip" data-pf="${k}" aria-pressed="${Z.filter === k}">${l}</button>`).join('')}</div></div>`;
    if (!all.length) {
      el.innerHTML = head + `<div class="card empty"><h2>${P.prof ? (P.running ? 'Analyse en cours…' : 'Aucun exercice pour l\'instant') : 'Commence par ton profil'}</h2>
        <p>${P.prof ? (P.running ? 'Les exercices apparaissent dès qu\'une partie analysée contient une erreur que tu peux corriger.' : 'Tes parties analysées ne contiennent pas d\'erreur avec une solution nette. Bravo… ou analyse plus de parties !') : 'Les exercices sont créés à partir de tes propres erreurs : charge d\'abord tes parties dans « Mon profil ».'}</p>
        ${P.prof ? '' : '<button class="btn pri" data-goview="pro">Aller à mon profil</button>'}</div>`;
    } else if (!c) {
      el.innerHTML = head + `<div class="card empty"><h2>Rien dans ce filtre</h2><p>Choisis un autre filtre.</p></div>`;
    } else {
      const p = c.p, side = c.side;
      const tags = [p.mate ? `Mat en ${p.mate}` : null, p.gain >= 2 ? 'Gain de matériel' : null, ({ opening: 'Ouverture', middlegame: 'Milieu de jeu', endgame: 'Finale' })[p.phase]].filter(Boolean);
      el.innerHTML = head + `<div class="card puz">
        <div class="pt"><span class="sw ${side}"></span><h3>${side === 'w' ? 'Les Blancs' : 'Les Noirs'} jouent</h3>${pr[p.id] ? `<span class="tag ${pr[p.id].ok ? 'ok' : 'ko'}">${pr[p.id].ok ? 'déjà réussi' : 'à revoir'}</span>` : ''}</div>
        <p class="lead">Trouve le meilleur coup.${p.mate ? ` Il y a un mat en ${p.mate}.` : ''}</p>
        <div class="tags">${tags.map(t => `<span class="tag">${t}</span>`).join('')}</div>
        <p class="ctx">${badge(p.cls)} Contre ${esc(p.opp || '?')}${p.date ? ' · ' + dateFr(p.date) : ''}, tu avais joué <b>${esc(toFr(p.san))}</b> (${LABEL[p.cls].toLowerCase()}).</p>
        ${c.msg ? `<div class="fb ${c.msg.t}">${esc(c.msg.s)}</div>` : ''}
        <div class="row2">
          ${c.done ? `<button class="btn pri" id="zNext">Exercice suivant</button><button class="btn" id="zRetry">Recommencer</button><button class="btn" id="zGame">Voir la partie</button>` :
          `<button class="btn" id="zHint">Indice</button><button class="btn" id="zSol">Solution</button><button class="btn" id="zSkip">Passer</button>`}
        </div></div>`;
    }
    el.querySelectorAll('[data-pf]').forEach(b => b.onclick = () => { Z.filter = b.dataset.pf; nextPuzzle(); });
    el.querySelectorAll('[data-goview]').forEach(b => b.onclick = () => show(b.dataset.goview));
    const on = (id, f) => { if ($(id)) $(id).onclick = f; };
    on('zNext', () => nextPuzzle(c.p.id)); on('zRetry', () => startPuzzle(c.p)); on('zSkip', () => nextPuzzle(c.p.id));
    on('zHint', hint); on('zSol', showSolution);
    on('zGame', async () => { await openGame(c.p.gid); ctx.goPly(c.p.ply); });
  }

  // =====================================================================
  //  Ouvertures : répertoire, entraînement, « que répondre ? »
  // =====================================================================
  const O = { tab: 'rep', sel: null, board: null, mode: 'view', line: null, li: 0, tr: null, ex: null, trMode: 'theory' };
  function linesOf(fam) { return (openings().lines || []).filter(([, n]) => famOf(n) === fam); }
  function mainLine(fam, color) {
    const pop = POPULAR.find(p => p.fam === fam && p.color === color) || POPULAR.find(p => p.fam === fam);
    if (pop) return pop.line.split(' ');
    const L = linesOf(fam).sort((a, b) => a[2].split(' ').length - b[2].split(' ').length);
    return L[0] ? L[0][2].split(' ') : [];
  }
  function famKeys(fam) {
    const s = new Set();
    for (const [, , sans] of linesOf(fam)) { const c = new Chess(); for (const m of sans.split(' ')) { try { c.move(m); s.add(fenKey(c.fen())); } catch { break; } } }
    return s;
  }
  function bookMoves(fen) {
    const c = new Chess(fen), out = [], B = bookSet(), N = openings().names;
    for (const m of c.moves({ verbose: true })) {
      c.move(m); const k = fenKey(c.fen()); c.undo();
      if (B.has(k)) out.push({ uci: m.from + m.to + (m.promotion || ''), san: m.san, key: k, name: N[k] || null });
    }
    return out;
  }
  function nameAt(fens) { let n = null; for (const f of fens) { const x = openings().names[fenKey(f)]; if (x) n = x; } return n; }
  function enterOpenings() {
    if (!O.board) O.board = new Board($('opeBoard'), { onMove: onOpeMove });
    if (!O.sel) {
      const st = P.prof ? stats(P.prof) : null;
      const f = st?.famList[0];
      O.sel = f ? { fam: f.fam, color: f.color } : { fam: POPULAR[0].fam, color: POPULAR[0].color };
    }
    if (O.tab === 'rep') showLine(); else if (O.tab === 'train') (O.tr ? renderTrain() : startTrain()); else (O.ex ? (drawExplore(), analyseExplore()) : startExplore());
    renderOpeSide();
  }
  function selectOpening(sel) { O.sel = sel; O.tr = null; O.ex = null; O.li = 0; enterOpenings(); }

  // --- Répertoire et ligne principale ---
  function showLine() {
    O.mode = 'view';
    const ln = mainLine(O.sel.fam, O.sel.color);
    const c = new Chess(); const fens = [c.fen()]; const ucis = [];
    for (const m of ln) { try { const x = c.move(m); fens.push(c.fen()); ucis.push(x.from + x.to); } catch { break; } }
    O.line = { sans: ln.slice(0, fens.length - 1), fens, ucis };
    if (O.li > fens.length - 1 || O.li === 0) O.li = fens.length - 1;
    drawLine();
  }
  function drawLine() {
    const L = O.line, i = O.li, u = L.ucis[i - 1];
    O.board.set(L.fens[i], { orientation: O.sel.color, movable: null, last: u ? { from: u.slice(0, 2), to: u.slice(2, 4) } : null });
  }
  function renderOpeSide() {
    const el = $('opeSide');
    const tabs = `<div class="tabs" role="tablist">${[['rep', 'Répertoire'], ['train', 'Entraînement'], ['ex', 'Que répondre ?']].map(([k, l]) => `<button role="tab" data-otab="${k}" aria-selected="${O.tab === k}">${l}</button>`).join('')}</div>`;
    const selHtml = `<div class="card osel"><label class="lbl" for="oPick" style="margin:0 0 6px">Ouverture</label><select id="oPick">${pickOptions()}</select></div>`;
    let body = '';
    if (O.tab === 'rep') body = repHtml();
    else if (O.tab === 'train') body = trainHtml();
    else body = exploreHtml();
    el.innerHTML = tabs + selHtml + body;
    el.querySelectorAll('[data-otab]').forEach(b => b.onclick = () => { O.tab = b.dataset.otab; enterOpenings(); });
    $('oPick').onchange = () => selectOpening(JSON.parse($('oPick').value));
    el.querySelectorAll('[data-li]').forEach(b => b.onclick = () => { O.li = +b.dataset.li; drawLine(); renderOpeSide(); });
    el.querySelectorAll('[data-open]').forEach(b => b.onclick = async () => { const [id, ply] = b.dataset.open.split('@'); await openGame(id); if (ply) ctx.goPly(+ply); });
    el.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => selectOpening(JSON.parse(b.dataset.sel)));
    el.querySelectorAll('[data-totab]').forEach(b => b.onclick = () => { O.tab = b.dataset.totab; if (O.tab === 'train') O.tr = null; enterOpenings(); });
    bindTrain(el); bindExplore(el);
  }
  function pickOptions() {
    const st = P.prof ? stats(P.prof) : null;
    const mine = (st?.famList || []).map(f => ({ fam: f.fam, color: f.color, lab: `${famFr(f.fam)} · ${colorFr(f.color)} (${f.n} partie${f.n > 1 ? 's' : ''})` }));
    const pops = POPULAR.filter(p => !mine.some(m => m.fam === p.fam && m.color === p.color)).map(p => ({ fam: p.fam, color: p.color, lab: `${famFr(p.fam)} · ${colorFr(p.color)}` }));
    const opt = o => `<option value='${esc(JSON.stringify({ fam: o.fam, color: o.color }))}'${o.fam === O.sel.fam && o.color === O.sel.color ? ' selected' : ''}>${esc(o.lab)}</option>`;
    const cur = [...mine, ...pops].some(o => o.fam === O.sel.fam && o.color === O.sel.color) ? '' : opt({ ...O.sel, lab: `${famFr(O.sel.fam)} · ${colorFr(O.sel.color)}` });
    return cur + (mine.length ? `<optgroup label="Tes ouvertures">${mine.map(opt).join('')}</optgroup>` : '') + `<optgroup label="Ouvertures populaires">${pops.map(opt).join('')}</optgroup>`;
  }
  function repHtml() {
    const { fam, color } = O.sel, L = O.line;
    const pop = POPULAR.find(p => p.fam === fam && p.color === color) || POPULAR.find(p => p.fam === fam);
    const st = P.prof ? stats(P.prof) : null;
    const f = st?.famList.find(x => x.fam === fam && x.color === color);
    const name = nameAt(L.fens);
    const moves = L.sans.map((s, k) => `${k % 2 === 0 ? `<i>${k / 2 + 1}.</i>` : ''}<button data-li="${k + 1}" class="${O.li === k + 1 ? 'on' : ''}">${esc(toFr(s))}</button>`).join('');
    const games = f ? (P.prof.games.filter(g => g.me === color && famOf((g.an?.opening || g.opening)?.[1]) === fam)) : [];
    const vars = f ? Object.entries(f.vars).sort((a, b) => b[1] - a[1]).slice(0, 6) : [];
    const errs = f ? f.errs.slice(0, 6) : [];
    // Variantes principales de la base
    const seen = new Set(), subs = [];
    for (const [, n, sans] of linesOf(fam).sort((a, b) => a[2].length - b[2].length)) {
      const v = (n.split(':')[1] || '').split(',')[0].trim(); if (!v || seen.has(v)) continue; seen.add(v); subs.push([v, sans]); if (subs.length >= 6) break;
    }
    return `<div class="card">
        <h2>${esc(famFr(fam))} <small class="hint">avec les ${colorFr(color)}</small></h2>
        ${name ? `<p class="hint">${esc(name[0])} · ${esc(name[1])}</p>` : ''}
        <div class="mvl"><button data-li="0" class="${O.li === 0 ? 'on' : ''}">Départ</button>${moves}</div>
        ${pop ? `<h3 class="mt">Les idées à retenir</h3><ul class="plan">${pop.plan.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        <div class="row2"><button class="btn pri" data-totab="train">M'entraîner sur cette ouverture</button><button class="btn" data-totab="ex">Que répondre aux coups adverses ?</button></div>
      </div>
      ${f ? `<div class="card"><h2>Dans tes parties</h2>
        <div class="kpis sm"><div class="kpi"><span>Parties</span><b>${f.n}</b></div><div class="kpi"><span>Score</span><b>${Math.round(100 * f.score)} %</b><small>${f.w} V · ${f.d} N · ${f.l} D</small></div><div class="kpi"><span>Précision</span><b>${fmt(f.acc)}</b><small>en ouverture</small></div></div>
        ${vars.length ? `<h3 class="mt">Variantes rencontrées</h3><div class="vl">${vars.map(([n, k]) => `<div><span>${esc(n.split(':').slice(1).join(':').trim() || n)}</span><em>${k}×</em></div>`).join('')}</div>` : ''}
        ${errs.length ? `<h3 class="mt">Tes erreurs typiques dans cette ouverture</h3><div class="vl">${errs.map(e => `<button data-open="${esc(e.gid)}@${e.ply}">${badge(e.cls)}<span>${Math.floor(e.ply / 2) + 1}${e.ply % 2 ? '…' : '.'}${esc(toFr(e.san))}${e.best ? ` — mieux : <b>${esc(toFr(e.best))}</b>` : ''}</span></button>`).join('')}</div>` : (f.acc != null ? '<p class="hint mt">Pas d\'erreur notable dans tes parties analysées : bravo.</p>' : '<p class="hint mt">Les erreurs apparaîtront quand tes parties seront analysées.</p>')}
        ${games.length ? `<h3 class="mt">Parties</h3><div class="vl">${games.slice(0, 6).map(g => `<button data-open="${esc(g.id)}"><span class="r ${g.res}">${g.res === 'win' ? 'V' : g.res === 'loss' ? 'D' : 'N'}</span><span>contre ${esc(g.opp || '?')} · ${dateFr(g.date)}</span></button>`).join('')}</div>` : ''}
      </div>` : ''}
      ${subs.length ? `<div class="card"><h2>Variantes principales</h2><div class="vl">${subs.map(([v, s]) => `<div><span>${esc(v)}</span><em class="mono">${esc(s.split(' ').map((m, k) => (k % 2 ? '' : (k / 2 + 1) + '.') + toFr(m)).join(' '))}</em></div>`).join('')}</div></div>` : ''}
      ${!P.prof ? `<div class="card"><p class="hint">Connecte ton profil pour voir tes propres ouvertures, ton score et tes erreurs typiques.</p><button class="btn" data-goview="pro">Mon profil</button></div>` : ''}`;
  }

  // --- Entraînement ---
  async function oppPick(fen) {
    const tr = O.tr; const book = bookMoves(fen);
    const inFam = book.filter(m => tr.keys.has(m.key));
    const theory = inFam.length ? inFam : book;
    const mode = tr.mode, rnd = Math.random();
    const wantOdd = (mode === 'surprise' && tr.hist.length >= 2 && rnd < 0.45) || (mode === 'weird' && rnd < 0.7);
    if (!wantOdd && theory.length) return { ...theory[Math.floor(Math.random() * theory.length)], kind: 'book' };
    const r = await iEngine().analyse(fen, { depth: wantOdd && mode === 'weird' ? 6 : 10, multipv: wantOdd ? (mode === 'weird' ? 10 : 5) : 1, job: tr.job });
    if (!r || O.tr !== tr || !r.lines.length) return null;
    let pick = r.lines[0].pv[0], kind = 'engine';
    if (wantOdd) {
      const B = new Set(book.map(b => b.uci));
      let cand = r.lines.slice(mode === 'weird' ? 2 : 1).filter(l => !B.has(l.pv[0]));
      if (mode === 'surprise') { const b0 = winPct(r.lines[0].score); cand = cand.filter(l => b0 - winPct(l.score) <= 25); }
      if (cand.length) { pick = cand[Math.floor(Math.random() * cand.length)].pv[0]; kind = 'odd'; }
      else if (theory.length) return { ...theory[Math.floor(Math.random() * theory.length)], kind: 'book' };
    }
    const a = applyUci(fen, pick);
    return { uci: pick, san: a.san, kind };
  }
  function startTrain() {
    if (O.tr?.job) O.tr.job.cancelled = true;
    O.mode = 'train';
    O.tr = { mode: O.trMode, color: O.sel.color, fen: new Chess().fen(), fens: [new Chess().fen()], hist: [], keys: famKeys(O.sel.fam), my: 0, good: 0, busy: false, msg: null, job: { cancelled: false }, done: false, pend: null };
    O.board.set(O.tr.fen, { orientation: O.tr.color, movable: null });
    renderOpeSide();
    if (O.tr.color === 'b') oppTurn(); else { O.board.set(O.tr.fen, { orientation: 'w', movable: 'w' }); O.tr.msg = { t: 'wait', s: 'À toi de jouer : joue le premier coup de l\'ouverture.' }; renderOpeSide(); }
  }
  const TRAIN_MOVES = 10;
  async function oppTurn() {
    const tr = O.tr; tr.busy = true; renderOpeSide();
    await sleep(350);
    const m = await oppPick(tr.fen);
    if (!m || O.tr !== tr) return;
    const a = applyUci(tr.fen, m.uci);
    tr.fen = a.fen; tr.fens.push(a.fen);
    const nm = openings().names[fenKey(a.fen)];
    tr.hist.push({ who: 'opp', san: a.san, uci: m.uci, book: m.kind === 'book', odd: m.kind === 'odd', name: nm });
    tr.busy = false;
    const over = new Chess(tr.fen).isGameOver();
    tr.msg = m.kind === 'book' ? { t: 'wait', s: `L'adversaire joue ${toFr(a.san)} (théorie${nm ? ' : ' + nm[1] : ''}). À toi.` } :
      m.kind === 'odd' ? { t: 'mid', s: `Coup inattendu : l'adversaire joue ${toFr(a.san)} ! Trouve la meilleure réponse.` } :
      { t: 'wait', s: `L'adversaire joue ${toFr(a.san)}. À toi.` };
    if (over) { tr.done = true; tr.msg = { t: 'mid', s: 'La partie est terminée.' }; }
    O.board.set(tr.fen, { orientation: tr.color, movable: over ? null : tr.color, last: { from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), color: m.kind === 'odd' ? 'rgba(224,81,122,.55)' : undefined } });
    renderOpeSide();
  }
  async function judgeMove(fen, uci, job) {
    const after = applyUci(fen, uci);
    const k = kForElo(P.prof ? mean(P.prof.games.map(g => g.myElo).filter(Boolean)) : null);
    const inBook = bookSet().has(fenKey(after.fen));
    const r = await iEngine().analyse(fen, { depth: 14, multipv: 3, job });
    if (!r) return null;
    const best = r.lines[0]; const alt = r.lines.find(l => l.pv[0] === uci);
    let sPlayed = alt?.score;
    if (!sPlayed) {
      const t = terminalScore(after.fen);
      if (t) sPlayed = neg(t);
      else { const r2 = await iEngine().analyse(after.fen, { depth: 12, multipv: 1, job }); if (!r2) return null; sPlayed = neg(r2.lines[0]?.score); }
    }
    const loss = Math.max(0, (winPct(best.score, k) - winPct(sPlayed, k)) / 100);
    let cls = best.pv[0] === uci ? 'best' : clsOf(loss);
    if (inBook && loss <= T.good) cls = 'book';
    return { cls, loss, best, bestSan: pvToSan(fen, best.pv, 1)[0], san: after.san, after, sPlayed, lines: r.lines };
  }
  async function trainMove(uci) {
    const tr = O.tr; if (!tr || tr.busy || tr.done) return;
    const fen = tr.fen, a = applyUci(fen, uci);
    tr.busy = true; tr.msg = { t: 'wait', s: 'Le moteur regarde ton coup…' };
    O.board.set(a.fen, { orientation: tr.color, movable: null, last: { from: uci.slice(0, 2), to: uci.slice(2, 4) } });
    renderOpeSide();
    const j = await judgeMove(fen, uci, tr.job);
    if (!j || O.tr !== tr) return;
    tr.busy = false;
    const bad = ['inaccuracy', 'mistake', 'blunder'].includes(j.cls);
    if (bad) {
      tr.pend = { uci, j, fen }; sfx.play('error');
      tr.msg = { t: 'bad', s: `${toFr(j.san)} : ${LABEL[j.cls].toLowerCase()}. Le meilleur coup était ${toFr(j.bestSan)} (${scoreText(j.best.score, fen.split(' ')[1] === 'w')}).` };
      O.board.set(a.fen, { orientation: tr.color, movable: null, last: { from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'rgba(213,57,42,.45)' }, arrows: [{ from: j.best.pv[0].slice(0, 2), to: j.best.pv[0].slice(2, 4) }] });
      renderOpeSide(); return;
    }
    commitTrain(uci, j);
  }
  function commitTrain(uci, j) {
    const tr = O.tr; tr.pend = null;
    const a = j.after; tr.fen = a.fen; tr.fens.push(a.fen);
    const nm = openings().names[fenKey(a.fen)];
    tr.hist.push({ who: 'me', san: a.san, uci, cls: j.cls, name: nm });
    tr.my++; if (!['inaccuracy', 'mistake', 'blunder'].includes(j.cls)) tr.good++;
    const praise = { book: 'Théorique', best: 'Meilleur coup', excellent: 'Très bien', good: 'Bon coup' }[j.cls];
    tr.msg = praise ? { t: 'good', s: `${toFr(a.san)} : ${praise.toLowerCase()} !${nm ? ' (' + nm[1] + ')' : ''}${j.cls !== 'best' && j.cls !== 'book' ? ` Le moteur préférait ${toFr(j.bestSan)}.` : ''}` } : tr.msg;
    if (tr.my >= TRAIN_MOVES || new Chess(tr.fen).isGameOver()) {
      tr.done = true;
      tr.msg = { t: tr.good >= tr.my * 0.8 ? 'good' : 'mid', s: `Session terminée : ${tr.good} bons coups sur ${tr.my}.${tr.good === tr.my ? ' Parfait !' : ' Recommence pour viser le sans-faute.'}` };
      O.board.set(tr.fen, { orientation: tr.color, movable: null, last: { from: uci.slice(0, 2), to: uci.slice(2, 4) } });
      renderOpeSide(); return;
    }
    O.board.set(tr.fen, { orientation: tr.color, movable: null, last: { from: uci.slice(0, 2), to: uci.slice(2, 4) } });
    renderOpeSide();
    oppTurn();
  }
  function trainHtml() {
    const tr = O.tr; if (!tr) return '';
    const modes = [['theory', 'Théorie', 'l\'adversaire joue les coups connus'], ['surprise', 'Surprises', 'il sort parfois de la théorie'], ['weird', 'Coups bizarres', 'il joue souvent des coups inattendus']];
    const hist = tr.hist.map((h, k) => `${k % 2 === 0 ? `<i>${k / 2 + 1}.</i>` : ''}<span class="${h.who}">${h.who === 'me' && h.cls ? badge(h.cls) : h.who === 'opp' && h.odd ? '<b class="odd">!?</b>' : ''}${esc(toFr(h.san))}</span>`).join('');
    const name = nameAt(tr.fens);
    return `<div class="card">
      <h2>Entraînement · ${esc(famFr(O.sel.fam))}</h2>
      <p class="hint">Tu joues les ${colorFr(tr.color)}. ${TRAIN_MOVES} coups par session, chaque coup est vérifié par Stockfish.</p>
      <div class="seg">${modes.map(([k, l, s]) => `<button type="button" data-trm="${k}" aria-pressed="${tr.mode === k}">${l}<small>${s}</small></button>`).join('')}</div>
      ${name ? `<p class="hint mt">${esc(name[0])} · ${esc(name[1])}</p>` : ''}
      <div class="mvl tr">${hist || '<span class="hint">Aucun coup pour l\'instant</span>'}</div>
      ${tr.msg ? `<div class="fb ${tr.msg.t}">${esc(tr.msg.s)}</div>` : ''}
      <div class="row2">
        ${tr.pend ? '<button class="btn pri" id="tRetry">Reprendre mon coup</button><button class="btn" id="tKeep">Continuer quand même</button>' : ''}
        ${!tr.pend && !tr.done ? '<button class="btn" id="tHint">Indice</button>' : ''}
        <button class="btn${tr.done ? ' pri' : ''}" id="tRestart">Recommencer</button>
      </div>
      <p class="hint mt">Score : ${tr.good}/${tr.my}</p>
    </div>`;
  }
  function bindTrain(el) {
    el.querySelectorAll('[data-trm]').forEach(b => b.onclick = () => { O.trMode = b.dataset.trm; startTrain(); });
    const on = (id, f) => { if ($(id)) $(id).onclick = f; };
    on('tRestart', startTrain);
    on('tRetry', () => { const tr = O.tr; const p = tr.pend; tr.pend = null; tr.msg = { t: 'wait', s: 'Essaie un autre coup.' }; O.board.set(p.fen, { orientation: tr.color, movable: tr.color, last: null }); renderOpeSide(); });
    on('tKeep', () => { const p = O.tr.pend; commitTrain(p.uci, p.j); });
    on('tHint', async () => {
      const tr = O.tr; if (tr.busy) return;
      const book = bookMoves(tr.fen).filter(m => tr.keys.has(m.key));
      let u = book[0]?.uci;
      if (!u) { tr.busy = true; const r = await iEngine().analyse(tr.fen, { depth: 14, multipv: 1, job: tr.job }); tr.busy = false; u = r?.lines[0]?.pv[0]; }
      if (!u || O.tr !== tr) return;
      O.board.arrows = [{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'rgba(80,150,230,.85)' }]; O.board.render();
    });
  }
  function renderTrain() { const tr = O.tr; O.board.set(tr.fen, { orientation: tr.color, movable: tr.busy || tr.done || tr.pend ? null : tr.color }); }

  // --- « Que répondre ? » : explorateur de coups adverses ---
  function startExplore() {
    const ln = mainLine(O.sel.fam, O.sel.color);
    const c = new Chess(); const fens = [c.fen()], sans = [], ucis = [];
    for (const m of ln) { try { const x = c.move(m); fens.push(c.fen()); sans.push(x.san); ucis.push(x.from + x.to + (x.promotion || '')); } catch { break; } }
    // On s'arrête quand c'est à l'adversaire de jouer : « que va-t-il jouer, que répondre ? »
    while (fens.length > 1 && fens[fens.length - 1].split(' ')[1] === O.sel.color) { fens.pop(); sans.pop(); ucis.pop(); }
    O.ex = { fens, sans, ucis, res: null, job: null };
    O.mode = 'explore';
    drawExplore(); analyseExplore();
  }
  function drawExplore() {
    const e = O.ex, f = e.fens[e.fens.length - 1], u = e.ucis[e.ucis.length - 1];
    O.board.set(f, { orientation: O.sel.color, movable: f.split(' ')[1], last: u ? { from: u.slice(0, 2), to: u.slice(2, 4) } : null,
      arrows: e.res?.lines?.[0] && e.res.fen === f ? [{ from: e.res.lines[0].pv[0].slice(0, 2), to: e.res.lines[0].pv[0].slice(2, 4) }] : [] });
  }
  async function analyseExplore() {
    const e = O.ex, fen = e.fens[e.fens.length - 1];
    if (e.job) e.job.cancelled = true;
    const job = e.job = { cancelled: false };
    e.res = null; renderOpeSide();
    if (terminalScore(fen)) return;
    const r = await iEngine().analyse(fen, { depth: 15, multipv: 3, job });
    if (!r || job.cancelled || O.ex !== e) return;
    e.res = { fen, lines: r.lines }; drawExplore(); renderOpeSide();
  }
  function explorePlay(uci) {
    const e = O.ex, a = applyUci(e.fens[e.fens.length - 1], uci); if (!a) return;
    e.fens.push(a.fen); e.sans.push(a.san); e.ucis.push(uci);
    drawExplore(); analyseExplore();
  }
  function exploreHtml() {
    const e = O.ex; if (!e) return '';
    const fen = e.fens[e.fens.length - 1], turn = fen.split(' ')[1], mine = turn === O.sel.color;
    const name = nameAt(e.fens);
    const book = bookMoves(fen);
    const bookU = new Set(book.map(b => b.uci));
    const others = new Chess(fen).moves({ verbose: true }).filter(m => !bookU.has(m.from + m.to + (m.promotion || ''))).map(m => ({ uci: m.from + m.to + (m.promotion || ''), san: m.san }));
    const wtm = turn === 'w';
    const lines = e.res?.fen === fen ? e.res.lines : null;
    const engineHtml = lines ? lines.map((l, k) => `<button class="eln" data-xp="${l.pv[0]}"><span class="ev ${(l.score.mate != null ? l.score.mate > 0 : l.score.cp >= 0) === wtm ? 'w' : 'b'}">${scoreText(l.score, wtm)}</span><b>${esc(toFr(pvToSan(fen, l.pv, 1)[0] || ''))}</b><span class="hint">${esc(pvToSan(fen, l.pv, 6).slice(1).map(toFr).join(' '))}</span>${k === 0 ? '<em class="tag ok">meilleur</em>' : ''}${bookU.has(l.pv[0]) ? '<em class="tag">théorie</em>' : ''}</button>`).join('') : '<p class="hint">Stockfish réfléchit…</p>';
    const crumbs = e.sans.map((s, k) => `${k % 2 === 0 ? `<i>${k / 2 + 1}.</i>` : ''}<button data-xb="${k + 1}">${esc(toFr(s))}</button>`).join('');
    return `<div class="card">
      <h2>Que répondre ?</h2>
      <p class="hint">Joue n'importe quel coup sur l'échiquier, pour les deux camps : le moteur te montre la meilleure réponse, même contre les coups les plus bizarres.</p>
      <div class="mvl"><button data-xb="0">Départ</button>${crumbs}</div>
      ${name ? `<p class="hint">${esc(name[0])} · ${esc(name[1])}</p>` : ''}
      <h3 class="mt">${mine ? `À toi (${colorFr(turn)}) : les meilleurs coups` : `L'adversaire (${colorFr(turn)}) joue… et tu réponds :`}</h3>
      ${mine ? engineHtml : `
        <p class="hint">Choisis ce que joue l'adversaire :</p>
        <div class="chips">${book.map(b => `<button class="chip bk" data-xp="${b.uci}" title="${esc(b.name ? b.name[1] : 'théorie')}">${esc(toFr(b.san))}</button>`).join('')}</div>
        <details class="mt"><summary>Autres coups (hors théorie) · ${others.length}</summary><div class="chips mt">${others.map(o => `<button class="chip" data-xp="${o.uci}">${esc(toFr(o.san))}</button>`).join('')}</div></details>
        <h3 class="mt">Le meilleur coup de l'adversaire selon le moteur</h3>${engineHtml}`}
      <div class="row2"><button class="btn" id="xBack">Reculer d'un coup</button><button class="btn" id="xReset">Revenir à la ligne principale</button></div>
    </div>`;
  }
  function bindExplore(el) {
    el.querySelectorAll('[data-xp]').forEach(b => b.onclick = () => explorePlay(b.dataset.xp));
    el.querySelectorAll('[data-xb]').forEach(b => b.onclick = () => { const e = O.ex, n = +b.dataset.xb; e.fens = e.fens.slice(0, n + 1); e.sans = e.sans.slice(0, n); e.ucis = e.ucis.slice(0, n); drawExplore(); analyseExplore(); });
    if ($('xBack')) $('xBack').onclick = () => { const e = O.ex; if (e.fens.length < 2) return; e.fens.pop(); e.sans.pop(); e.ucis.pop(); drawExplore(); analyseExplore(); };
    if ($('xReset')) $('xReset').onclick = startExplore;
    el.querySelectorAll('[data-goview]').forEach(b => b.onclick = () => show(b.dataset.goview));
  }

  function onOpeMove(uci) {
    if (O.mode === 'train') return trainMove(uci);
    if (O.mode === 'explore') return explorePlay(uci);
  }

  // =====================================================================
  //  Démarrage
  // =====================================================================
  (async () => {
    P.prof = (await kv.get('profile')) || null;
    Z.prog = (await kv.get('puzprog')) || {};
    show(fromHash(), false);
    if (P.prof && P.prof.games.some(g => !g.an && !g.bad)) runQueue();
  })();
  window.__cdo = { P, Z, O };
  function startProfile(src, user) {
    const pr = P.prof;
    if (pr && pr.source === src && pr.user.toLowerCase() === user.toLowerCase()) return show('pro');
    if (P.job) P.job.cancelled = true;
    P.prevProf = null; P.tab = src; P.msg = '';
    try { localStorage.setItem('cdo.puser.' + src, JSON.stringify(user)); } catch {}
    P.prof = null; show('pro');
    loadProfile(src, user, P.n || 20, P.d || 12);
  }
  return { show, snapshot, startProfile };
}
