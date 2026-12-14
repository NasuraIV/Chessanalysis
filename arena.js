// Problèmes classés et Puzzle Rush, à partir de la base libre de problèmes Lichess (CC0).
import { Chess } from './vendor/chess.js';
import { Board, applyUci } from './board.js';
import { kv } from './db.js';
import { sfx } from './prefs.js';
import { toFr } from './review.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sleep = ms => new Promise(r => setTimeout(r, ms));

export const THEMES_FR = {
  mate: 'Mat', mateIn1: 'Mat en 1', mateIn2: 'Mat en 2', mateIn3: 'Mat en 3', mateIn4: 'Mat en 4', mateIn5: 'Mat en 5',
  fork: 'Fourchette', pin: 'Clouage', skewer: 'Enfilade', sacrifice: 'Sacrifice', discoveredAttack: 'Attaque à la découverte',
  discoveredCheck: 'Échec à la découverte', doubleCheck: 'Échec double', deflection: 'Déviation', attraction: 'Attraction',
  hangingPiece: 'Pièce en prise', trappedPiece: 'Pièce piégée', kingsideAttack: 'Attaque à l\'aile roi', queensideAttack: 'Attaque à l\'aile dame',
  defensiveMove: 'Coup défensif', quietMove: 'Coup calme', advancedPawn: 'Pion avancé', promotion: 'Promotion', underPromotion: 'Sous-promotion',
  exposedKing: 'Roi exposé', clearance: 'Dégagement', intermezzo: 'Coup intermédiaire', zugzwang: 'Zugzwang', interference: 'Interception',
  xRayAttack: 'Rayon X', capturingDefender: 'Élimination du défenseur', attackingF2F7: 'Attaque sur f2/f7', backRankMate: 'Mat du couloir',
  smotheredMate: 'Mat à l\'étouffée', anastasiaMate: 'Mat d\'Anastasia', arabianMate: 'Mat arabe', bodenMate: 'Mat de Boden', hookMate: 'Mat du crochet',
  operaMate: 'Mat de l\'Opéra', pillsburysMate: 'Mat de Pillsbury', epauletteMate: 'Mat des épaulettes', dovetailMate: 'Mat de la queue d\'aronde',
  opening: 'Ouverture', middlegame: 'Milieu de partie', endgame: 'Finale', rookEndgame: 'Finale de tours', pawnEndgame: 'Finale de pions',
  bishopEndgame: 'Finale de fous', knightEndgame: 'Finale de cavaliers', queenEndgame: 'Finale de dames', queenRookEndgame: 'Finale dame et tour',
  enPassant: 'Prise en passant', castling: 'Roque', collinearMove: 'Coup sur la même ligne',
};
const themesFr = t => (t || '').split(' ').filter(x => THEMES_FR[x] && !['middlegame', 'endgame', 'opening', 'mate'].includes(x)).map(x => THEMES_FR[x]);

const RUSH = {
  r3: { label: 'Rush 3 minutes', short: '3 min', time: 180, sub: 'Un maximum de problèmes en 3 minutes. 3 erreurs et c\'est fini.' },
  r5: { label: 'Rush 5 minutes', short: '5 min', time: 300, sub: 'Plus de temps, des problèmes qui montent plus haut.' },
  surv: { label: 'Survie', short: 'Survie', time: 0, sub: 'Pas de chrono : la difficulté monte jusqu\'à ta 3e erreur.' },
};
// Difficulté du n-ième problème d'un rush (comme sur les sites de référence : on démarre très facile)
const rushTarget = (mode, i) => Math.min(2850, mode === 'r3' ? 500 + i * 52 : mode === 'r5' ? 500 + i * 42 : 500 + i * 36);

export function initArena(ctx) {
  const A = {
    data: null, loading: null, tab: 'rated', st: null, cur: null, run: null, board: null, timer: null,
  };
  const DEF = { r: 1200, n: 0, peak: 1200, hist: [], best: {}, runs: [], seen: [], streak: 0 };

  async function loadState() { A.st = { ...DEF, ...((await kv.get('arena')) || {}) }; return A.st; }
  const save = () => kv.set('arena', A.st);
  function load() {
    return A.loading ||= fetch('puzzles.json').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(j => (A.data = j.p)).catch(e => { A.loading = null; throw e; });
  }

  // Choisit un problème proche d'un classement, en évitant les problèmes déjà vus
  function pick(target, spread = 60) {
    const P = A.data, seen = new Set(A.st.seen);
    let lo = 0, hi = P.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (P[m][3] < target) lo = m + 1; else hi = m; }
    for (let w = spread; w < 3000; w *= 2) {
      const a = Math.max(0, lo - Math.round(w / 2)), b = Math.min(P.length, lo + Math.round(w / 2));
      const cand = [];
      for (let i = a; i < b; i++) if (Math.abs(P[i][3] - target) <= w && !seen.has(P[i][0])) cand.push(P[i]);
      if (cand.length) return cand[Math.floor(Math.random() * cand.length)];
    }
    return P[Math.min(P.length - 1, lo)];
  }
  function markSeen(id) { A.st.seen.push(id); if (A.st.seen.length > 1500) A.st.seen.splice(0, A.st.seen.length - 1500); }

  // =====================================================================
  //  Moteur de résolution d'un problème
  // =====================================================================
  function startPuzzle(p, mode) {
    const [id, fen, moves, rating, themes] = p;
    const line = moves.split(' ');
    const first = applyUci(fen, line[0]);
    const side = first.fen.split(' ')[1];
    const c = A.cur = { p, id, rating, themes, mode, line, step: 0, fen, side, failed: false, done: false, busy: true, msg: null, hint: 0, t0: Date.now() };
    A.board.set(fen, { orientation: side, movable: null, last: null, quiet: true });
    renderSide();
    setTimeout(() => {
      if (A.cur !== c) return;
      c.fen = first.fen; c.step = 1; c.busy = false;
      A.board.set(c.fen, { orientation: side, movable: side, last: { from: line[0].slice(0, 2), to: line[0].slice(2, 4) } });
      renderSide();
    }, mode === 'rush' ? 350 : 650);
  }

  function onMove(uci) {
    const c = A.cur; if (!c || c.done || c.busy) return;
    const exp = c.line[c.step];
    const after = applyUci(c.fen, uci); if (!after) return;
    const mate = new Chess(after.fen).isCheckmate();
    const ok = uci === exp || (exp.length === 5 && uci.slice(0, 4) === exp.slice(0, 4)) || mate;
    if (ok) {
      const u = mate ? uci : exp, r = applyUci(c.fen, u);
      c.fen = r.fen; c.step++;
      A.board.set(c.fen, { orientation: c.side, movable: null, last: { from: u.slice(0, 2), to: u.slice(2, 4), color: '#9bc76b' } });
      if (mate || c.step >= c.line.length) return solved();
      c.busy = true;
      if (c.mode !== 'rush') { c.msg = { t: 'good', s: 'Bien joué ! Continue…' }; renderSide(); }
      setTimeout(() => {
        if (A.cur !== c) return;
        const rep = c.line[c.step], rr = applyUci(c.fen, rep);
        c.fen = rr.fen; c.step++; c.busy = false;
        A.board.set(c.fen, { orientation: c.side, movable: c.side, last: { from: rep.slice(0, 2), to: rep.slice(2, 4) } });
        if (c.mode !== 'rush') { c.msg = { t: 'good', s: 'Trouve le coup suivant.' }; renderSide(); }
      }, c.mode === 'rush' ? 220 : 380);
    } else {
      sfx.play('error');
      A.board.set(after.fen, { orientation: c.side, movable: null, last: { from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'rgba(250,65,45,.6)' }, quiet: true });
      failed(toFr(after.san));
    }
  }

  function solved() {
    const c = A.cur; c.done = true;
    if (c.mode === 'rush') { rushResult(true); return; }
    if (c.mode === 'rated' && !c.failed) rate(true);
    sfx.play('notify');
    c.msg = { t: c.failed ? 'mid' : 'good', s: c.failed ? 'Résolu, mais pas du premier coup.' : 'Problème résolu !' };
    renderSide();
  }
  function failed(san) {
    const c = A.cur;
    if (c.mode === 'rush') { c.done = true; setTimeout(() => rushResult(false), 450); return; }
    const first = !c.failed;
    c.failed = true; c.busy = true;
    if (first && c.mode === 'rated') rate(false);
    c.msg = { t: 'bad', s: `${san} n'est pas le bon coup.` };
    renderSide();
    setTimeout(() => {
      if (A.cur !== c || c.done) return;
      c.busy = false;
      A.board.set(c.fen, { orientation: c.side, movable: c.side, last: null, quiet: true });
    }, 800);
  }
  async function showSolution() {
    const c = A.cur; if (!c || c.done) return;
    if (!c.failed) { c.failed = true; if (c.mode === 'rated') rate(false); }
    c.done = true; c.busy = true;
    c.msg = { t: 'mid', s: 'Voici la solution.' }; renderSide();
    A.board.set(c.fen, { orientation: c.side, movable: null, last: null, quiet: true });
    while (c.step < c.line.length) {
      await sleep(600); if (A.cur !== c) return;
      const u = c.line[c.step], r = applyUci(c.fen, u); c.fen = r.fen; c.step++;
      A.board.set(c.fen, { orientation: c.side, movable: null, last: { from: u.slice(0, 2), to: u.slice(2, 4) } });
    }
    c.busy = false; renderSide();
  }
  function hint() {
    const c = A.cur; if (!c || c.done || c.busy) return;
    if (!c.failed) { c.failed = true; if (c.mode === 'rated') rate(false); }
    c.hint++;
    const u = c.line[c.step];
    if (c.hint === 1) { A.board.set(null, { marks: { [u.slice(0, 2)]: 'rgba(92,139,176,.75)' } }); c.msg = { t: 'mid', s: 'Indice : la pièce à jouer est en surbrillance.' }; }
    else { A.board.set(null, { arrows: [{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'rgba(92,139,176,.9)' }] }); c.msg = { t: 'mid', s: 'Indice : joue le coup indiqué par la flèche.' }; }
    renderSide();
  }

  // Classement : formule Elo avec un facteur K qui diminue avec l'expérience
  function rate(win) {
    const c = A.cur, st = A.st;
    const E = 1 / (1 + 10 ** ((c.rating - st.r) / 400));
    const K = st.n < 15 ? 48 : st.n < 50 ? 28 : 16;
    const d = Math.round(K * ((win ? 1 : 0) - E)) || (win ? 1 : -1);
    st.r = Math.max(100, st.r + d); st.n++; st.peak = Math.max(st.peak, st.r);
    st.streak = win ? (st.streak || 0) + 1 : 0;
    st.hist.push(st.r); if (st.hist.length > 120) st.hist.shift();
    c.delta = d; markSeen(c.id); save();
  }
  async function nextRated() {
    await ensure(); if (!A.data) return;
    const st = A.st;
    startPuzzle(pick(st.r + Math.round(Math.random() * 120 - 45)), 'rated');
  }

  // =====================================================================
  //  Puzzle Rush
  // =====================================================================
  async function startRush(mode) {
    await ensure(); if (!A.data) return;
    stopTimer();
    A.run = { mode, i: 0, score: 0, strikes: 0, list: [], t0: Date.now(), left: RUSH[mode].time, over: false, warned: false };
    A.tab = 'rush';
    nextRush();
    if (RUSH[mode].time) A.timer = setInterval(tick, 200);
    sfx.play('confirm');
  }
  function nextRush() {
    const run = A.run; if (!run || run.over) return;
    const p = pick(rushTarget(run.mode, run.i) + Math.round(Math.random() * 60 - 30), 50);
    run.i++;
    startPuzzle(p, 'rush');
    renderBar();
  }
  function rushResult(ok) {
    const run = A.run, c = A.cur; if (!run || run.over) return;
    run.list.push({ p: c.p, ok });
    markSeen(c.id);
    if (ok) { run.score++; sfx.play('notify'); } else run.strikes++;
    renderBar();
    if (run.strikes >= 3) return endRush();
    setTimeout(() => { if (A.run === run && !run.over) nextRush(); }, ok ? 250 : 350);
  }
  function tick() {
    const run = A.run; if (!run || run.over) return stopTimer();
    run.left = Math.max(0, RUSH[run.mode].time - (Date.now() - run.t0) / 1000);
    if (run.left <= 10 && !run.warned) { run.warned = true; sfx.play('lowtime'); }
    if (run.left <= 0) return endRush();
    renderBar();
  }
  function stopTimer() { if (A.timer) clearInterval(A.timer); A.timer = null; }
  function endRush() {
    const run = A.run; if (!run || run.over) return;
    run.over = true; stopTimer();
    if (A.cur) { A.cur.done = true; A.board.set(null, { movable: null }); }
    const st = A.st, prev = st.best[run.mode] || 0;
    run.record = run.score > prev && run.score > 0;
    if (run.record) st.best[run.mode] = run.score;
    st.runs.unshift({ mode: run.mode, score: run.score, at: Date.now() }); st.runs = st.runs.slice(0, 20);
    save();
    sfx.play(run.record ? 'confirm' : 'notify');
    renderBar(); renderSide();
  }
  function quitRush() { if (A.run && !A.run.over) endRush(); }

  // =====================================================================
  //  Affichage
  // =====================================================================
  async function ensure() {
    if (!A.st) await loadState();
    if (A.data) return;
    renderSide(true);
    try { await load(); } catch { $('rushSide').innerHTML = '<div class="card"><h2>Problèmes indisponibles</h2><p class="hint">Le fichier des problèmes n\'a pas pu être chargé. Vérifie ta connexion puis réessaie.</p><button class="btn pri" id="aRetry">Réessayer</button></div>'; $('aRetry').onclick = () => enter(); }
  }

  function fmtT(s) { s = Math.ceil(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function renderBar() {
    const el = $('rushBar'), run = A.run, c = A.cur;
    if (A.tab === 'rush' && run) {
      const t = RUSH[run.mode].time;
      el.innerHTML = `<div class="rb-score"><span>Score</span><b>${run.score}</b></div>
        <div class="rb-strikes" aria-label="${run.strikes} erreur(s) sur 3">${[0, 1, 2].map(i => `<i class="${i < run.strikes ? 'x' : ''}">✕</i>`).join('')}</div>
        ${t ? `<div class="rb-time${run.left <= 10 ? ' low' : ''}"><b>${fmtT(run.left)}</b><i style="width:${100 * run.left / t}%"></i></div>` : `<div class="rb-time"><span>n° ${run.i}</span></div>`}`;
      el.hidden = false;
    } else if (A.tab === 'rated' && c && c.mode === 'rated') {
      el.innerHTML = `<div class="rb-score"><span>Ton classement</span><b>${A.st.r}</b></div>${c.delta != null ? `<em class="dl ${c.delta >= 0 ? 'up' : 'dn'}">${c.delta >= 0 ? '+' : ''}${c.delta}</em>` : ''}
        <div class="rb-turn"><i class="sw ${c.side}"></i>${c.side === 'w' ? 'Les Blancs jouent' : 'Les Noirs jouent'}</div>`;
      el.hidden = false;
    } else el.hidden = true;
  }

  function sparkline(h) {
    if (h.length < 2) return '';
    const W = 300, H = 60, mn = Math.min(...h) - 10, mx = Math.max(...h) + 10;
    const pts = h.map((v, i) => `${(i / (h.length - 1) * W).toFixed(1)},${(H - (v - mn) / (mx - mn) * H).toFixed(1)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="var(--acc)" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
  }

  function tabsHtml() {
    return `<div class="tabs" role="tablist">${[['rated', 'Problèmes classés'], ['rush', 'Puzzle Rush']].map(([k, l]) => `<button role="tab" data-atab="${k}" aria-selected="${A.tab === k}">${l}</button>`).join('')}</div>`;
  }

  function renderSide(loading) {
    const el = $('rushSide'); if (!el) return;
    renderBar();
    if (loading || !A.st) { el.innerHTML = tabsHtml() + '<div class="card"><p class="hint">Chargement des problèmes…</p><div class="prog on"><div class="bar"><i style="width:60%" class="ind"></i></div></div></div>'; bindTabs(); return; }
    const c = A.cur, st = A.st, run = A.run;
    let h = tabsHtml();
    if (A.tab === 'rated') {
      if (c && c.mode !== 'rush') {
        const done = c.done;
        h += `<div class="card puz">
          <div class="pt"><i class="sw ${c.side}"></i><h3>${done ? (c.failed ? 'Raté' : 'Réussi !') : c.mode === 'free' ? 'Problème' : 'À toi de jouer'}</h3>${c.mode === 'rated' ? `<span class="tag" style="margin-left:auto">${done || c.failed ? 'Problème ' + c.rating : 'Classé'}</span>` : `<span class="tag" style="margin-left:auto">${c.rating}</span>`}</div>
          <p class="ctx">${c.side === 'w' ? 'Trouve le meilleur coup pour les <b>Blancs</b>.' : 'Trouve le meilleur coup pour les <b>Noirs</b>.'}</p>
          ${c.msg ? `<div class="fb ${c.msg.t}">${esc(c.msg.s)}${c.delta != null && c.mode === 'rated' ? ` <span class="dl ${c.delta >= 0 ? 'up' : 'dn'}">${c.delta >= 0 ? '+' : ''}${c.delta}</span>` : ''}</div>` : ''}
          ${done ? `<div class="tags mt">${themesFr(c.themes).map(t => `<em class="tag">${esc(t)}</em>`).join('')}</div>` : ''}
          <div class="row2">${done ? `<button class="btn pri" id="aNext">${c.mode === 'free' ? 'Problème classé' : 'Problème suivant'}</button>` : `<button class="btn" id="aHint">${c.hint ? 'Indice suivant' : 'Indice'}</button><button class="btn" id="aSol">Voir la solution</button>`}${A.review && c.mode === 'free' ? '<button class="btn" id="aBack">Retour au rush</button>' : ''}</div>
          ${done ? `<p class="hint mt">Problème <a href="https://lichess.org/training/${esc(c.id)}" target="_blank" rel="noopener">#${esc(c.id)}</a> de la base libre Lichess.</p>` : ''}
        </div>`;
      }
      h += `<div class="card">
        <div class="ch"><h2>Ton classement problèmes</h2>${c ? '' : '<button class="btn pri" id="aStart">Commencer</button>'}</div>
        <div class="kpis sm"><div class="kpi"><span>Classement</span><b>${st.r}</b><small>${st.n < 15 ? 'provisoire' : 'record ' + st.peak}</small></div><div class="kpi"><span>Problèmes joués</span><b>${st.n}</b></div><div class="kpi"><span>Série</span><b>${st.streak || 0}</b><small>réussis d'affilée</small></div></div>
        ${sparkline(st.hist)}
        <p class="hint mt">Chaque problème réussi du premier coup fait monter ton classement, chaque échec le fait baisser (un indice compte comme un échec). Les problèmes s'adaptent à ton niveau.</p>
      </div>`;
    } else {
      if (run) {
        if (run.over) {
          h += `<div class="card rush-end"><h2>${run.record ? 'Nouveau record !' : 'Fin du rush'}</h2>
            <div class="big">${run.score}</div><p class="hint">${RUSH[run.mode].label} · record ${st.best[run.mode] || 0}</p>
            <div class="row2"><button class="btn pri" id="aAgain">Rejouer</button><button class="btn" id="aMenu">Changer de mode</button></div></div>`;
        } else {
          h += `<div class="card"><div class="ch"><h2>${RUSH[run.mode].label}</h2><button class="btn sm" id="aQuit">Arrêter</button></div>
            <p class="ctx">${c ? (c.side === 'w' ? 'Les <b>Blancs</b> jouent.' : 'Les <b>Noirs</b> jouent.') : ''} Résous un maximum de problèmes. Une erreur = une croix, 3 croix et le rush s'arrête.</p></div>`;
        }
        h += `<div class="card"><h3 style="margin-top:0">Problèmes du rush</h3><div class="rlist">${run.list.map((x, i) => `<button class="${x.ok ? 'ok' : 'ko'}" data-rv="${i}" ${run.over ? '' : 'disabled'} title="${x.ok ? 'Réussi' : 'Raté'} · ${x.p[3]}">${x.p[3]}</button>`).join('') || '<span class="hint">Les problèmes joués apparaîtront ici.</span>'}</div>${run.over && run.list.length ? '<p class="hint">Touche un problème pour le rejouer.</p>' : ''}</div>`;
      }
      if (!run || run.over) {
        h += `<div class="card"><h2>Choisis ton rush</h2><div class="modes">${Object.entries(RUSH).map(([k, m]) => `<button class="mode" data-rush="${k}"><b>${m.label}</b><span>${m.sub}</span><em>Record : ${st.best[k] || 0}</em></button>`).join('')}</div></div>`;
        if (st.runs.length) h += `<div class="card"><h3 style="margin-top:0">Derniers rushs</h3><div class="vl">${st.runs.slice(0, 6).map(r => `<div><span>${RUSH[r.mode]?.label || r.mode}</span><em>${new Date(r.at).toLocaleDateString('fr-FR')}</em><b>${r.score}</b></div>`).join('')}</div></div>`;
      }
    }
    h += '<p class="hint">Problèmes : base de données libre Lichess (CC0), plus de 11 000 problèmes choisis parmi les mieux notés.</p>';
    el.innerHTML = h;
    bindTabs();
    const on = (id, f) => { const b = $(id); if (b) b.onclick = f; };
    on('aStart', nextRated); on('aNext', () => { A.review = null; nextRated(); });
    on('aHint', hint); on('aSol', showSolution);
    on('aQuit', quitRush); on('aAgain', () => startRush(run.mode)); on('aMenu', () => { A.run = null; A.cur = null; idleBoard(); renderSide(); });
    el.querySelectorAll('[data-rush]').forEach(b => b.onclick = () => startRush(b.dataset.rush));
    el.querySelectorAll('[data-rv]').forEach(b => b.onclick = () => { const x = run.list[+b.dataset.rv]; A.review = run; A.tab = 'rated'; A.run = null; startPuzzle(x.p, 'free'); });
    on('aBack', () => { A.tab = 'rush'; A.run = A.review; A.review = null; A.cur = null; idleBoard(); renderSide(); });
  }
  function bindTabs() {
    document.querySelectorAll('[data-atab]').forEach(b => b.onclick = () => {
      if (A.tab === b.dataset.atab) return;
      if (A.run && !A.run.over) { if (!confirm('Arrêter le rush en cours ?')) return; endRush(); }
      A.tab = b.dataset.atab; A.cur = null; if (A.tab === 'rated') A.run = null;
      idleBoard(); renderSide();
      if (A.tab === 'rated' && A.data) nextRated();
    });
  }
  function idleBoard() { A.board?.set('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 2 3', { orientation: 'w', movable: null, last: null, quiet: true }); }

  async function enter(opts = {}) {
    if (!A.board) A.board = new Board($('rushBoard'), { onMove });
    if (!A.st) await loadState();
    if (opts.tab) A.tab = opts.tab;
    if (opts.puzzle) { A.tab = 'rated'; A.run = null; await ensure(); startPuzzle(opts.puzzle, 'free'); return; }
    if (opts.rush) return startRush(opts.rush);
    if (A.cur) { renderSide(); return; }
    if (A.tab === 'rated') { await ensure(); if (A.data) nextRated(); }
    else { idleBoard(); renderSide(); }
  }
  function leave() { if (A.run && !A.run.over) endRush(); }

  // Problème du jour : même problème pour toute la journée, proche du classement du joueur
  async function daily() {
    if (!A.st) await loadState();
    await load();
    const d = new Date(), key = d.getFullYear() * 1000 + d.getMonth() * 40 + d.getDate();
    const band = A.data.filter(p => Math.abs(p[3] - A.st.r) <= 150);
    const L = band.length ? band : A.data;
    return L[(key * 2654435761 >>> 0) % L.length];
  }
  const summary = async () => { if (!A.st) await loadState(); return { r: A.st.r, n: A.st.n, best: A.st.best }; };

  window.__arena = A;
  return { enter, leave, daily, summary, RUSH };
}
