import { Chess } from './vendor/chess.js';
import { PIECES } from './pieces.js';
import { apply as applyPrefs, onPrefs, sfx, animOn, prefs, setPref, settingsHtml, BOARDS } from './prefs.js';
import { Engine } from './engine.js';
import { analyseGameFast, enginePool, WORKERS } from './pool.js';
import { initCoach } from './coach.js';
import { initArena } from './arena.js';
import { initHome } from './home.js';
import { Board } from './board.js';
import { parseGame, reviewGame, terminalScore, winPct, pvToSan, scoreText, toFr, CLASSES, LABEL, PHASE_FR } from './review.js';

{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = n => n == null ? '–' : n.toFixed(1).replace('.', ',');
const SYM = Object.fromEntries(CLASSES.map(([k, , s]) => [k, s]));
const BOOK_SVG = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M3 5.5C5.5 4.3 8.6 4.3 11 5.6v13.6c-2.4-1.2-5.5-1.2-8 0zM21 5.5c-2.5-1.2-5.6-1.2-8 .1v13.6c2.4-1.2 5.5-1.2 8 0z"/></svg>';
const badge = cls => `<span class="bd c-${cls}" title="${LABEL[cls]}">${cls === 'book' ? BOOK_SVG : SYM[cls]}</span>`;
const SAMPLE = `[Event "Paris, loge de l'Opéra"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duc de Brunswick et comte Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
const ENGINE_URL = 'engine/stockfish-19-lite-single.js';
const store = {
  get(k, d) { try { const v = localStorage.getItem('cdo.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cdo.' + k, JSON.stringify(v)); } catch {} },
};

const S = window.__S = {
  game: null, meta: {}, evals: [], review: null, ply: 0, flipped: false,
  depth: store.get('depth', 18), job: null, done: false,
  vari: null, live: null, liveJob: null, sel: null, anim: null, tab: 'sum', src: store.get('src', 'chesscom'),
};
let openings = { names: {}, book: [] };
applyPrefs();
onPrefs(k => { if (k === 'pieces') { $('logo').src = PIECES.wN; if (S.game) renderBoard(); } });
const liveEngine = new Engine(ENGINE_URL);
$('logo').src = PIECES.wN;

// ---------- Position courante ----------
const mainFen = () => S.game.fens[S.ply];
const curFen = () => S.vari ? S.vari.fens[S.vari.idx] : mainFen();
function lastMove() {
  if (S.vari) return S.vari.idx > 0 ? S.vari.moves[S.vari.idx - 1] : (S.vari.base > 0 ? S.game.moves[S.vari.base - 1] : null);
  return S.ply > 0 ? S.game.moves[S.ply - 1] : null;
}
const known = i => !!S.review && !!S.evals[i] && (!!S.evals[i + 1] || !!terminalScore(S.game.fens[i + 1]));
const revMove = i => known(i) ? S.review.moves[i] : null;

// Score du point de vue des Blancs pour une position
function whiteScore(fen, ev) {
  const t = terminalScore(fen);
  const s = t || ev?.lines?.[0]?.score;
  if (!s) return null;
  const wtm = fen.split(' ')[1] === 'w';
  if (s.mate != null) return { mate: s.mate === 0 ? (wtm ? -0.001 : 0.001) : (wtm ? s.mate : -s.mate) };
  return { cp: wtm ? s.cp : -s.cp };
}

// ---------- Échiquier ----------
const FILES = 'abcdefgh';
function sqName(r, f) { return FILES[f] + (8 - r); }
function renderBoard() {
  const fen = curFen();
  const c = new Chess(fen);
  const lm = lastMove();
  const rm = !S.vari && S.ply > 0 ? revMove(S.ply - 1) : null;
  const legal = S.sel ? c.moves({ square: S.sel, verbose: true }) : [];
  let html = '';
  for (let vr = 0; vr < 8; vr++) for (let vf = 0; vf < 8; vf++) {
    const r = S.flipped ? 7 - vr : vr, f = S.flipped ? 7 - vf : vf;
    const sq = sqName(r, f), p = c.get(sq);
    const light = (r + f) % 2 === 0;
    let inner = '';
    const isLm = lm && (lm.from === sq || lm.to === sq);
    if (isLm) inner += `<div class="hl" ${rm ? `style="--hc:var(--c-${rm.cls})"` : ''}></div>`;
    if (S.sel === sq) inner += '<div class="hl"></div>';
    if (p) inner += `<img src="${PIECES[p.color + p.type.toUpperCase()]}" alt="">`;
    const tgt = legal.find(m => m.to === sq);
    if (tgt) inner += tgt.captured ? '<div class="ring"></div>' : '<div class="dot"></div>';
    if (vr === 7) inner += `<span class="co cf">${FILES[f]}</span>`;
    if (vf === 0) inner += `<span class="co cr">${8 - r}</span>`;
    const hasBd = rm && lm && lm.to === sq;
    if (hasBd) inner += badge(rm.cls);
    html += `<div class="sq ${light ? 'l' : 'd'}${S.sel === sq ? ' sel' : ''}${hasBd ? ' hasbd' : ''}" data-sq="${sq}">${inner}</div>`;
  }
  html += `<svg class="arrows" viewBox="0 0 800 800">${arrowsSvg()}</svg>`;
  $('board').innerHTML = html;
  // Glissement de la pièce jouée
  if (S.anim?.san) sfx.forSan(S.anim.san);
  if (S.anim && animOn()) {
    const { from, to } = S.anim;
    const img = $('board').querySelector(`[data-sq="${to}"] img`);
    if (img) {
      const d = s => [FILES.indexOf(s[0]), 8 - +s[1]];
      const [f1, r1] = d(from), [f2, r2] = d(to), k = S.flipped ? -1 : 1;
      img.style.transform = `translate(${(f1 - f2) * 100 * k}%, ${(r1 - r2) * 100 * k}%)`;
      img.getBoundingClientRect();
      img.style.transition = 'transform .16s ease-out';
      img.style.transform = '';
    }
  }
  S.anim = null;
}
function center(sq) {
  let f = FILES.indexOf(sq[0]), r = 8 - +sq[1];
  if (S.flipped) { f = 7 - f; r = 7 - r; }
  return [f * 100 + 50, r * 100 + 50];
}
function arrow(from, to, color, op = 0.82) {
  const [x1, y1] = center(from), [x2, y2] = center(to);
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, px = -uy, py = ux;
  const sw = 11, hw = 26, hl = 40, sx = x1 + ux * 22, sy = y1 + uy * 22, bx = x2 - ux * hl, by = y2 - uy * hl;
  const pts = [[sx + px * sw, sy + py * sw], [bx + px * sw, by + py * sw], [bx + px * hw, by + py * hw], [x2, y2], [bx - px * hw, by - py * hw], [bx - px * sw, by - py * sw], [sx - px * sw, sy - py * sw]];
  return `<polygon points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="${color}" opacity="${op}"/>`;
}
function arrowsSvg() {
  let out = '';
  if (S.vari) {
    const l = S.live?.lines?.[0]?.pv?.[0];
    if (l) out += arrow(l.slice(0, 2), l.slice(2, 4), '#4c7ed6');
    return out;
  }
  const rm = S.ply > 0 ? revMove(S.ply - 1) : null;
  if (rm && !['best', 'brilliant', 'great', 'book', 'forced'].includes(rm.cls) && rm.bestLine) {
    const u = rm.bestLine.pv[0];
    out += arrow(u.slice(0, 2), u.slice(2, 4), '#5fa552');
  }
  return out;
}

// Clic sur l'échiquier : variante libre
$('board').addEventListener('click', e => {
  const el = e.target.closest('[data-sq]'); if (!el || !S.game) return;
  const sq = el.dataset.sq, c = new Chess(curFen());
  if (S.sel) {
    const m = c.moves({ square: S.sel, verbose: true }).find(x => x.to === sq);
    if (m) { S.sel = null; playMove(m.from + m.to + (m.promotion ? 'q' : '')); return; }
  }
  const p = c.get(sq);
  S.sel = p && p.color === c.turn() && S.sel !== sq ? sq : null;
  renderBoard();
});

function playMove(uci) {
  const fen = curFen(), c = new Chess(fen);
  let m;
  try { m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); } catch { return; }
  const mv = { san: m.san, uci: m.from + m.to + (m.promotion || ''), from: m.from, to: m.to, color: m.color, after: m.after };
  if (!S.vari) {
    const next = S.game.moves[S.ply];
    if (next && next.uci === mv.uci) { go(S.ply + 1); return; }
    S.vari = { base: S.ply, fens: [fen], moves: [], idx: 0 };
  }
  S.vari.fens = S.vari.fens.slice(0, S.vari.idx + 1);
  S.vari.moves = S.vari.moves.slice(0, S.vari.idx);
  S.vari.fens.push(m.after); S.vari.moves.push(mv); S.vari.idx++;
  S.anim = { from: m.from, to: m.to, san: m.san };
  setTab('mov');
  refresh();
}
function exitVar() { if (!S.vari) return; const b = S.vari.base; S.vari = null; S.live = null; stopLive(); go(b); }
$('varExit').onclick = exitVar;

// ---------- Navigation ----------
function go(p, animate = true) {
  if (!S.game) return;
  if (S.vari) { S.vari = null; S.live = null; stopLive(); }
  p = Math.max(0, Math.min(S.game.moves.length, p));
  if (animate && p === S.ply + 1) { const m = S.game.moves[S.ply]; S.anim = { from: m.from, to: m.to, san: m.san }; }
  S.ply = p; S.sel = null;
  refresh();
}
function step(d) {
  if (S.vari) {
    const i = S.vari.idx + d;
    if (i < 0) return exitVar();
    if (i >= S.vari.fens.length) return;
    if (d === 1) { const m = S.vari.moves[S.vari.idx]; S.anim = { from: m.from, to: m.to, san: m.san }; }
    S.vari.idx = i; S.sel = null; refresh(); return;
  }
  go(S.ply + d);
}
$('bFirst').onclick = () => go(0);
$('bPrev').onclick = () => step(-1);
$('bNext').onclick = () => step(1);
$('bLast').onclick = () => go(S.game.moves.length);
$('bFlip').onclick = () => { S.flipped = !S.flipped; refresh(); };
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select') || $('ov').classList.contains('on')) { if (e.key === 'Escape') closeImport(); return; }
  if ($('vAna').hidden) return;
  if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(S.game.moves.length);
  else if (e.key === 'f') $('bFlip').click();
  else if (e.key === 'Escape') exitVar();
});

// ---------- Joueurs, barre d'évaluation ----------
function clockAt(color) {
  const upto = S.vari ? S.vari.base : S.ply;
  for (let j = upto - 1; j >= 0; j--) if (S.game.moves[j].color === color && S.game.moves[j].clock) return S.game.moves[j].clock;
  const tc = /^(\d+)/.exec(S.meta.tc || '');
  if (tc) { const s = +tc[1]; return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  return '';
}
function playerHtml(color) {
  const m = S.meta, w = color === 'w';
  const name = w ? m.white : m.black, elo = w ? m.wElo : m.bElo;
  const res = m.result === '1-0' ? (w ? '1' : '0') : m.result === '0-1' ? (w ? '0' : '1') : m.result === '1/2-1/2' ? '½' : '';
  const ck = clockAt(color).replace(/^0:(\d\d:)/, '$1').replace(/^0(\d:)/, '$1');
  return `<span class="sw ${color}"></span><span class="nm">${esc(name)}</span>${elo ? `<span class="el">${esc(elo)}</span>` : ''}${res ? `<span class="res">${res}</span>` : ''}<span class="ck">${esc(ck)}</span>`;
}
function renderPlayers() {
  const top = S.flipped ? 'w' : 'b';
  $('plTop').innerHTML = playerHtml(top);
  $('plBot').innerHTML = playerHtml(top === 'w' ? 'b' : 'w');
}
function currentWhiteScore() {
  if (S.vari) return S.live ? whiteScore(curFen(), S.live) : whiteScore(curFen(), null);
  return whiteScore(mainFen(), S.evals[S.ply]);
}
function evalLabel(ws) {
  if (!ws) return '';
  if (ws.mate != null) return Math.abs(ws.mate) < 0.01 ? (ws.mate > 0 ? '1-0' : '0-1') : 'M' + Math.abs(ws.mate);
  const v = Math.abs(ws.cp / 100); return v >= 10 ? v.toFixed(0) : v.toFixed(1);
}
function renderEvalBar() {
  const ws = currentWhiteScore();
  const wp = ws ? winPct(ws.mate != null ? { mate: ws.mate > 0 ? 1 : -1 } : ws) : 50;
  const bar = $('ebar');
  bar.classList.toggle('fl', S.flipped);
  bar.querySelector('.w').style.height = wp + '%';
  const lab = evalLabel(ws), whiteAhead = wp >= 50;
  // Le chiffre s'affiche du côté du camp qui mène
  const tp = bar.querySelector('.tp'), bt = bar.querySelector('.bt');
  const whiteAtBottom = !S.flipped;
  tp.textContent = (whiteAhead !== whiteAtBottom) ? lab : '';
  bt.textContent = (whiteAhead === whiteAtBottom) ? lab : '';
  tp.style.color = whiteAtBottom ? '#f3f1ec' : '#2b2d31';
  bt.style.color = whiteAtBottom ? '#2b2d31' : '#f3f1ec';
}

// ---------- Courbe ----------
function graphData() {
  const n = S.game.fens.length;
  return S.game.fens.map((f, k) => {
    const ws = whiteScore(f, S.evals[k]);
    if (!ws) return null;
    return ws.mate != null ? (ws.mate > 0 ? 100 : 0) : winPct(ws);
  }).slice(0, n);
}
function drawGraph() {
  const el = $('graph'); if (!S.game) return;
  const W = el.clientWidth || 300, H = el.clientHeight || 118, n = S.game.fens.length - 1 || 1;
  const d = graphData();
  const X = k => (k / n) * W, Y = v => H - (v / 100) * H;
  let pts = [], last = 50;
  for (let k = 0; k <= n; k++) { if (d[k] == null) break; last = d[k]; pts.push([X(k), Y(d[k])]); }
  const area = pts.length ? `M0,${H} L${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' L')} L${pts[pts.length - 1][0].toFixed(1)},${H} Z` : '';
  let marks = '';
  if (S.review) S.review.moves.forEach((m, i) => {
    if (!known(i) || !['brilliant', 'great', 'miss', 'mistake', 'blunder'].includes(m.cls) || d[i + 1] == null) return;
    marks += `<circle cx="${X(i + 1).toFixed(1)}" cy="${Y(d[i + 1]).toFixed(1)}" r="4.5" fill="var(--c-${m.cls})" stroke="var(--panel)" stroke-width="1.5"/>`;
  });
  const cx = X(S.vari ? S.vari.base : S.ply);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <path d="${area}" fill="var(--gw)"/>
    <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#8a8f96" stroke-opacity=".5" stroke-dasharray="3 4"/>
    <line x1="${cx}" x2="${cx}" y1="0" y2="${H}" stroke="var(--acc)" stroke-width="2"/>
    ${marks}</svg>`;
}
const ro = new ResizeObserver(() => drawGraph()); ro.observe($('graph'));
{
  const g = $('graph'); let down = false;
  const seek = e => { const r = g.getBoundingClientRect(); const n = S.game.fens.length - 1; const p = Math.round(((e.clientX - r.left) / r.width) * n); if (p !== S.ply || S.vari) go(p, false); };
  g.addEventListener('pointerdown', e => { if (!S.game) return; down = true; g.setPointerCapture(e.pointerId); seek(e); });
  g.addEventListener('pointermove', e => { if (down) seek(e); });
  g.addEventListener('pointerup', () => { down = false; });
}

// ---------- Panneau : coup courant et liste ----------
function pvButtons(fen, pv, max = 10) {
  const c = new Chess(fen); let out = ''; const ucis = [];
  for (const u of pv.slice(0, max)) {
    let m; try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    ucis.push(u);
    const num = m.color === 'w' ? `<i>${m.before.split(' ')[5]}.</i>` : (ucis.length === 1 ? `<i>${m.before.split(' ')[5]}…</i>` : '');
    out += `${num}<button data-pv="${esc(ucis.join(' '))}">${esc(toFr(m.san))}</button>`;
  }
  return out;
}
function linesHtml(fen, lines, max = 3) {
  const wtm = fen.split(' ')[1] === 'w';
  return lines.slice(0, max).map(l => {
    const t = scoreText(l.score, wtm);
    const wAhead = t.startsWith('+') || (t.startsWith('M') && !t.startsWith('-'));
    return `<div class="ln"><span class="ev ${wAhead ? 'w' : 'b'}">${esc(t)}</span><span class="pv">${pvButtons(fen, l.pv)}</span></div>`;
  }).join('');
}
function evChipHtml(ws) {
  if (!ws) return '';
  const v = ws.cp ?? ws.mate, lab = evalLabel(ws);
  const t = /^[01]-/.test(lab) ? lab : (v >= 0 ? '+' : '−') + lab;
  return `<span class="ev ${v >= 0 ? 'w' : 'b'}">${esc(t)}</span>`;
}
function renderCur() {
  const el = $('cur');
  $('varBar').classList.toggle('on', !!S.vari);
  const fen = curFen();
  if (S.vari) {
    const lm = S.vari.idx > 0 ? S.vari.moves[S.vari.idx - 1] : null;
    const L = S.live;
    const ws = whiteScore(fen, L);
    el.innerHTML = `<div class="mv" style="margin-top:12px"><div><h3>${lm ? esc(toFr(lm.san)) + ' (variante)' : 'Position de départ de la variante'}</h3><p>${L ? `Profondeur ${L.depth}` : 'Le moteur réfléchit…'}</p></div>${evChipHtml(ws)}</div>
      <div class="lines">${L ? linesHtml(fen, L.lines) : ''}</div>`;
    return;
  }
  const i = S.ply - 1;
  const ev = S.evals[S.ply];
  const ws = whiteScore(fen, ev);
  const evChip = evChipHtml(ws);
  let head;
  if (i < 0) head = `<div class="mv">${badge('book')}<div><h3>Position de départ</h3><p>Avance avec les flèches, ou clique sur un coup.</p></div>${evChip}</div>`;
  else {
    const rm = revMove(i), m = S.game.moves[i];
    const num = `${Math.floor(i / 2) + 1}${m.color === 'w' ? '.' : '…'}`;
    if (!rm) head = `<div class="mv"><div><h3>${num} ${esc(toFr(m.san))}</h3><p>${S.done ? '' : 'Ce coup n\'est pas encore analysé.'}</p></div>${evChip}</div>`;
    else head = `<div class="mv">${badge(rm.cls)}<div><h3 class="c-${rm.cls}">${num} ${esc(toFr(m.san))} <span class="tx-c">· ${LABEL[rm.cls]}</span></h3><p>${esc(rm.text)}</p></div>${evChip}</div>`;
  }
  let extra = '';
  if (i >= 0) {
    const rm = revMove(i);
    if (rm && rm.bestLine && !['best', 'brilliant', 'great', 'book', 'forced'].includes(rm.cls)) {
      extra += `<div class="lines"><div style="font-size:13px;font-weight:700;color:var(--mute)">Ce qu'il fallait jouer</div>${linesHtml(rm.before, [rm.bestLine], 1)}</div>`;
    }
  }
  if (ev && ev.lines?.length) extra += `<div class="lines"><div style="font-size:13px;font-weight:700;color:var(--mute)">Meilleure suite maintenant</div>${linesHtml(fen, ev.lines, 2)}</div>`;
  const btns = [];
  if (i >= 0) { const rm = revMove(i); if (rm && rm.bestLine && !['best', 'brilliant', 'great', 'book', 'forced'].includes(rm.cls)) btns.push(`<button class="btn" id="tryBest">Rejouer le meilleur coup</button>`); }
  btns.push(`<button class="btn" id="liveHere">Analyser cette position en direct</button>`);
  el.innerHTML = head + extra + `<div class="row2">${btns.join('')}</div>`;
  const tb = $('tryBest');
  if (tb) tb.onclick = () => { const rm = revMove(S.ply - 1); go(S.ply - 1, false); playMove(rm.bestLine.pv[0]); };
  $('liveHere').onclick = () => { S.vari = { base: S.ply, fens: [mainFen()], moves: [], idx: 0 }; refresh(); };
}
$('cur').addEventListener('click', e => {
  const b = e.target.closest('[data-pv]'); if (!b) return;
  const ucis = b.dataset.pv.split(' ');
  // La ligne part de la position où elle a été calculée
  const lineEl = b.closest('.ln'); const all = [...lineEl.querySelectorAll('[data-pv]')];
  const fenStart = lineFen(lineEl);
  if (!S.vari) S.vari = { base: fenStart.base, fens: [fenStart.fen], moves: [], idx: 0 };
  else { S.vari.fens = S.vari.fens.slice(0, S.vari.idx + 1); S.vari.moves = S.vari.moves.slice(0, S.vari.idx); }
  for (const u of ucis) {
    const c = new Chess(S.vari.fens[S.vari.idx]);
    let m; try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    S.vari.fens.push(m.after); S.vari.moves.push({ san: m.san, uci: u, from: m.from, to: m.to, color: m.color }); S.vari.idx++;
  }
  void all; refresh();
});
// Retrouve la position de départ d'une ligne affichée
function lineFen(lineEl) {
  const lines = [...$('cur').querySelectorAll('.ln')];
  const k = lines.indexOf(lineEl);
  if (S.vari) return { base: S.vari.base, fen: S.vari.fens[S.vari.idx] };
  const rm = S.ply > 0 ? revMove(S.ply - 1) : null;
  const hasBest = rm && rm.bestLine && !['best', 'brilliant', 'great', 'book', 'forced'].includes(rm.cls);
  if (hasBest && k === 0) return { base: S.ply - 1, fen: rm.before };
  return { base: S.ply, fen: mainFen() };
}

function renderList() {
  const el = $('list'); if (!S.game) return;
  const rows = new Map();
  S.game.moves.forEach((m, j) => {
    const num = parseInt(m.before.split(' ')[5], 10);
    if (!rows.has(num)) rows.set(num, {});
    rows.get(num)[m.color] = j;
  });
  const cell = j => {
    if (j == null) return '<span></span>';
    const rm = revMove(j), on = !S.vari && S.ply === j + 1 ? ' on' : '';
    return `<button class="${on}" data-ply="${j + 1}">${rm ? badge(rm.cls) : ''}<span>${esc(toFr(S.game.moves[j].san))}</span></button>`;
  };
  let html = '';
  for (const [num, r] of rows) html += `<span class="no">${num}.</span>${cell(r.w)}${cell(r.b)}`;
  el.innerHTML = html;
  const on = el.querySelector('.on');
  if (on && S.tab === 'mov') {
    const t = on.offsetTop - el.offsetTop, h = el.clientHeight;
    if (t < el.scrollTop + 10 || t > el.scrollTop + h - 50) el.scrollTop = t - h / 2;
  }
}
$('list').addEventListener('click', e => { const b = e.target.closest('[data-ply]'); if (b) go(+b.dataset.ply); });

// ---------- Résumé ----------
const accColor = a => a == null ? '' : a >= 90 ? 'best' : a >= 80 ? 'excellent' : a >= 70 ? 'good' : a >= 60 ? 'inaccuracy' : a >= 50 ? 'mistake' : 'blunder';
function evalDepth() { return Math.max(0, ...S.evals.filter(Boolean).map(e => e.depth || 0)); }
function renderSummary() {
  const el = $('summary'); if (!S.game) return;
  const m = S.meta, R = S.review;
  const total = S.game.fens.length, doneN = S.evals.filter(Boolean).length;
  if (!R || !S.done) {
    el.innerHTML = `<div class="coach"><h2>${S.game.moves.length ? 'Revue en préparation' : 'Partie vide'}</h2><p>${S.game.moves.length ? `Stockfish examine chaque position (${doneN}/${total}). Les coups s'annotent au fur et à mesure dans l'onglet Coups.` : 'Cette partie ne contient aucun coup.'}</p></div>`;
    return;
  }
  const A = R.accuracy;
  // Titre : issue de la partie et moment clé
  const loserColor = m.result === '1-0' ? 'b' : m.result === '0-1' ? 'w' : null;
  const nameOf = c => c === 'w' ? m.white : m.black;
  const worst = R.moves.map((x, i) => ({ x, i })).filter(o => !loserColor || o.x.color === loserColor).sort((a, b) => b.x.loss - a.x.loss)[0];
  let title;
  if (m.result === '1-0' || m.result === '0-1') title = `${esc(nameOf(m.result === '1-0' ? 'w' : 'b'))} l'emporte`;
  else if (m.result === '1/2-1/2') title = 'Partie nulle';
  else title = 'Revue terminée';
  const better = A.w != null && A.b != null ? (A.w >= A.b ? 'w' : 'b') : null;
  let sub = better ? `${esc(nameOf(better))} a été le plus précis, à ${fmt(A[better])} %.` : '';
  const ART = { inaccuracy: 'une imprécision', mistake: 'une erreur', blunder: 'une gaffe', miss: 'un coup manqué' };
  if (worst && worst.x.loss >= 0.1 && ART[worst.x.cls]) sub += ` Le tournant : ${Math.floor(worst.i / 2) + 1}${worst.x.color === 'w' ? '.' : '…'}${esc(toFr(worst.x.san))}, ${ART[worst.x.cls]}.`;
  const rows = CLASSES.filter(([k]) => k !== 'forced').map(([k, lab]) => {
    const w = R.counts.w?.[k] ?? 0, b = R.counts.b?.[k] ?? 0;
    return `<span class="n tx-c c-${k}${w ? '' : ' z'}">${w}</span><span class="k">${badge(k)}${lab}</span><span class="n tx-c c-${k}${b ? '' : ' z'}">${b}</span>`;
  }).join('');
  const phases = ['opening', 'middlegame', 'endgame'].map(ph => {
    const a = R.phaseAcc.w[ph], b = R.phaseAcc.b[ph];
    if (a == null && b == null) return '';
    const cell = v => v == null ? '<b class="na">–</b>' : `<b class="c-${accColor(v)}">${Math.round(v)}</b>`;
    return `<div class="ph"><span>${PHASE_FR[ph]}</span>${cell(a)}${cell(b)}</div>`;
  }).join('');
  const keys = R.moves.map((x, i) => ({ x, i })).filter(o => ['brilliant', 'great'].includes(o.x.cls) || (o.x.loss >= 0.1 && ['mistake', 'blunder', 'miss'].includes(o.x.cls)))
    .sort((a, b) => b.x.loss - a.x.loss).slice(0, 6).sort((a, b) => a.i - b.i)
    .map(o => `<button class="key" data-ply="${o.i + 1}">${badge(o.x.cls)}<b>${Math.floor(o.i / 2) + 1}${o.x.color === 'w' ? '.' : '…'} ${esc(toFr(o.x.san))}</b><span>${esc(LABEL[o.x.cls])} · ${esc(nameOf(o.x.color))}</span></button>`).join('');
  el.innerHTML = `<div class="coach"><h2>${title}</h2><p>${sub}</p></div>
    <div class="accs"><div class="acc w"><span class="who">${esc(m.white)}</span><span class="num">${fmt(A.w)}</span><span class="lab">Précision</span></div>
    <div class="acc b"><span class="who">${esc(m.black)}</span><span class="num">${fmt(A.b)}</span><span class="lab">Précision</span></div></div>
    <div class="cnt"><span class="hd">Blancs</span><span></span><span class="hd">Noirs</span>${rows}</div>
    ${phases ? `<div class="sec">Précision par phase</div>${phases}` : ''}
    ${keys ? `<div class="sec">Moments clés</div><div class="keys">${keys}</div>` : ''}
    <button class="btn pri go" id="startRev">Revoir coup par coup</button>
    ${evalDepth() && evalDepth() < S.depth ? `<p class="hint" style="margin:12px 0 0">Analyse rapide (profondeur ${evalDepth()}), faite depuis ton profil.</p><button class="btn go" id="deeper" style="margin-top:8px">Analyser plus en profondeur (profondeur ${S.depth})</button>` : ''}`;
  if ($('deeper')) $('deeper').onclick = () => { S.evals = []; S.review = null; S.done = false; renderSummary(); refresh(); analyseGame(); };
  $('startRev').onclick = () => { setTab('mov'); const first = R.moves.findIndex(x => !x.inBook); go(Math.max(1, first + 1), false); };
}
$('summary').addEventListener('click', e => { const b = e.target.closest('[data-ply]'); if (b) { setTab('mov'); go(+b.dataset.ply, false); } });

function setTab(t) {
  S.tab = t;
  $('tSum').setAttribute('aria-selected', t === 'sum'); $('tMov').setAttribute('aria-selected', t === 'mov');
  $('pSum').hidden = t !== 'sum'; $('pMov').hidden = t !== 'mov';
  if (t === 'mov') renderList();
}
$('tSum').onclick = () => setTab('sum');
$('tMov').onclick = () => setTab('mov');

// ---------- Analyse en direct (variantes) ----------
function stopLive() { if (S.liveJob) S.liveJob.cancelled = true; S.liveJob = null; }
let liveFen = null;
function runLive() {
  if (!S.vari) { liveFen = null; return; }
  const fen = curFen();
  if (fen === liveFen) return;
  liveFen = fen; stopLive(); S.live = null;
  if (terminalScore(fen)) { S.live = { depth: 0, lines: [] }; return; }
  const job = S.liveJob = { cancelled: false };
  let t = 0;
  liveEngine.analyse(fen, {
    depth: 24, multipv: 3, job,
    onInfo: info => {
      if (job.cancelled) return;
      S.live = info;
      const now = performance.now();
      if (now - t > 250) { t = now; renderCur(); renderEvalBar(); renderBoard(); }
    },
  }).then(r => { if (!job.cancelled && r) { S.live = r; renderCur(); renderEvalBar(); renderBoard(); } }).catch(() => {});
}

// ---------- Rendu global ----------
function refresh() {
  if (!S.game) return;
  renderBoard(); renderPlayers(); renderEvalBar(); drawGraph(); renderCur();
  if (S.tab === 'mov') renderList();
  runLive();
}

// ---------- Analyse de la partie ----------
function setProgress() {
  let n = S.game.fens.length, d = S.evals.filter(Boolean).length;
  if (S.prog && !S.done) ({ d, n } = S.prog);
  $('prog').classList.toggle('on', !S.done);
  $('progB').style.width = (100 * d / n) + '%';
  $('progN').textContent = `${d}/${n}`;
}
let lastRev = 0;
function recompute(force) {
  const now = performance.now();
  if (!force && now - lastRev < 700) return;
  lastRev = now;
  const elos = [+S.meta.wElo, +S.meta.bElo].filter(x => x > 0);
  S.review = reviewGame(S.game, S.evals, openings, { elo: elos.length ? elos.reduce((a, b) => a + b) / elos.length : null });
  if (S.review.opening) $('gs').textContent = `${S.meta.sub}${S.meta.sub ? ' · ' : ''}${S.review.opening[0]} ${S.review.opening[1]}`;
}
async function analyseGame() {
  const job = S.job = { cancelled: false };
  S.prog = null;
  S.done = false; setProgress();
  $('progT').textContent = `Analyse en cours · profondeur ${S.depth}`;
  const engines = enginePool(ENGINE_URL);
  try { await engines[0].start(); $('engName').textContent = engines[0].name; }
  catch (e) { $('progT').innerHTML = `<span class="err">Le moteur n'a pas pu démarrer dans ce navigateur (${esc(e.message)}).</span>`; return; }
  const fens = S.game.fens;
  const todo = [];
  for (let k = 0; k < fens.length; k++) {
    if (S.evals[k]) continue;
    if (terminalScore(fens[k])) { S.evals[k] = { depth: 0, lines: [] }; continue; }
    todo.push(k);
  }
  // Pendant la revue, l'analyse du profil en arrière-plan se met en pause pour laisser tous les cœurs à la partie
  window.dispatchEvent(new CustomEvent('cdo:busy', { detail: true }));
  const t0 = performance.now(); let did = 0, lastUi = 0, total = todo.length, phase2 = 0;
  const ui = force => {
    const now = performance.now(); if (!force && now - lastUi < 150) return; lastUi = now;
    const left = total - did, per = (now - t0) / Math.max(1, did);
    S.prog = { d: did + (fens.length - todo.length), n: total + (fens.length - todo.length) };
    $('progT').textContent = `Analyse · profondeur ${S.depth} · ${left > 0 && did > WORKERS ? 'encore ~' + Math.max(1, Math.round(left * per / 1000)) + ' s' : left > 0 ? 'démarrage…' : 'presque fini'}`;
    setProgress(); recompute(false);
    drawGraph(); renderEvalBar(); renderSummary();
    if (S.tab === 'mov') renderList();
    renderCur(); renderBoard();
  };
  const elo = () => { const e = [+S.meta.wElo, +S.meta.bElo].filter(x => x > 0); return e.length ? e.reduce((a, b) => a + b) / e.length : null; };
  try {
    await analyseGameFast(ENGINE_URL, fens, todo, {
      depth: S.depth, job, evals: S.evals,
      // 2e ligne seulement là où elle sert : le joueur a trouvé le meilleur coup (est-ce un coup « ! » ?)
      secondFor: ev => reviewGame(S.game, ev, openings, { elo: elo() }).moves.map((r, i) => r.isBest && !r.inBook && r.legal > 1 ? i : -1).filter(i => i >= 0),
      onPhase: (p, n) => { phase2 = n; total += n; },
      onResult: () => { if (job.cancelled || S.job !== job) return; did++; ui(false); },
    });
  } catch (e) {
    if (!job.cancelled) $('progT').innerHTML = `<span class="err">Analyse interrompue (${esc(e.message)}).</span>`;
  }
  if (S.job === job) window.dispatchEvent(new CustomEvent('cdo:busy', { detail: false }));
  if (job.cancelled || S.job !== job) return;
  window.__lastAnalysis = { n: todo.length, phase2, ms: performance.now() - t0 };
  console.info(`Analyse : ${todo.length} positions (+${phase2} 2e ligne) en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  S.done = true; recompute(true); setProgress();
  saveRecent();
  renderSummary(); refresh();
}

function metaFrom(game, extra = {}) {
  const h = game.headers;
  const clean = v => (v && v !== '?' && v !== '????.??.??') ? v : '';
  const date = clean(h.Date) ? clean(h.Date).replace(/\.\?\?/g, '').split('.').reverse().join('/') : '';
  const sub = [clean(h.Event) && !/live chess|rated|casual/i.test(h.Event) ? h.Event : '', extra.speed || '', date].filter(Boolean).join(' · ');
  return {
    white: clean(h.White) || 'Blancs', black: clean(h.Black) || 'Noirs',
    wElo: clean(h.WhiteElo), bElo: clean(h.BlackElo), result: h.Result || '*',
    tc: h.TimeControl || '', sub, ...extra,
  };
}

function loadGame(pgn, { meta = {}, evals = null, orient = null } = {}) {
  let game;
  try { game = parseGame(pgn); } catch (e) { return e.message || 'PGN illisible'; }
  if (S.job) S.job.cancelled = true;
  stopLive();
  S.game = game; S.meta = metaFrom(game, meta); S.pgn = pgn;
  S.evals = evals ? evals.slice() : []; S.review = null; S.done = false; S.vari = null; S.live = null; S.sel = null;
  S.flipped = orient === 'b';
  S.ply = 0;
  $('gt').textContent = `${S.meta.white} – ${S.meta.black}`;
  $('gs').textContent = S.meta.sub;
  document.title = `${S.meta.white} – ${S.meta.black} · Coup d'œil`;
  setTab('sum');
  if (S.evals.length >= game.fens.length && S.evals.every(Boolean)) {
    S.done = true; recompute(true); setProgress(); renderSummary(); refresh();
  } else {
    renderSummary(); refresh(); analyseGame();
  }
  return null;
}

// ---------- Parties récentes ----------
function saveRecent() {
  const id = S.meta.id || hash(S.pgn);
  const item = { id, pgn: S.pgn, meta: S.meta, depth: S.depth, evals: S.evals, orient: S.flipped ? 'b' : 'w', at: Date.now(),
    acc: S.review?.accuracy };
  const list = store.get('recent', []).filter(x => x.id !== id);
  list.unshift(item);
  while (list.length) { try { localStorage.setItem('cdo.recent', JSON.stringify(list)); break; } catch { list.pop(); } }
  renderRecent();
}
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'h' + (h >>> 0).toString(36); }
function renderRecent() {
  const list = store.get('recent', []).slice(0, 8);
  $('recentWrap').innerHTML = list.length ? `<span class="lbl">Déjà analysées</span><div class="games">${list.map((g, k) =>
    `<button class="gm" data-recent="${k}"><span class="r draw" style="background:var(--acc);color:var(--acc-ink)">${esc((g.meta.result || '*').replace('1/2-1/2', '½'))}</span><b>${esc(g.meta.white)} – ${esc(g.meta.black)}</b><em>${g.acc ? fmt(g.acc.w) + ' / ' + fmt(g.acc.b) : ''}</em><span>${esc(g.meta.sub || '')}</span></button>`).join('')}</div>` : '';
}
$('recentWrap').addEventListener('click', e => {
  const b = e.target.closest('[data-recent]'); if (!b) return;
  const g = store.get('recent', [])[+b.dataset.recent]; if (!g) return;
  closeImport();
  loadGame(g.pgn, { meta: g.meta, evals: g.evals, orient: g.orient });
});

// ---------- Import ----------
function openImport() { $('ov').classList.add('on'); renderRecent(); setSrc(S.src); setTimeout(() => (S.src === 'pgn' ? $('pgn') : $('user')).focus(), 30); }
function closeImport() { $('ov').classList.remove('on'); }
$('openImport').onclick = openImport;
$('closeImport').onclick = closeImport;
$('ov').addEventListener('click', e => { if (e.target === $('ov')) closeImport(); });
function setSrc(src) {
  S.src = src; store.set('src', src);
  for (const b of document.querySelectorAll('[data-src]')) b.setAttribute('aria-selected', b.dataset.src === src);
  $('fUser').hidden = src === 'pgn'; $('fPgn').hidden = src !== 'pgn';
  $('user').value = store.get('user.' + src, '');
  $('games').innerHTML = ''; $('impMsg').textContent = ''; $('impMsg').className = 'msg';
}
for (const b of document.querySelectorAll('[data-src]')) b.onclick = () => setSrc(b.dataset.src);
for (const b of document.querySelectorAll('[data-d]')) {
  b.setAttribute('aria-pressed', +b.dataset.d === S.depth);
  b.onclick = () => { S.depth = +b.dataset.d; store.set('depth', S.depth); for (const x of document.querySelectorAll('[data-d]')) x.setAttribute('aria-pressed', x === b); };
}
function msg(t, err) { $('impMsg').textContent = t; $('impMsg').className = 'msg' + (err ? ' err' : ''); }
const BLOCKED = "La connexion au site a été refusée. Dans l'aperçu Claude, les pages n'ont pas le droit de contacter d'autres sites : colle le PGN de ta partie dans l'onglet PGN (sur Chess.com : Partager → PGN), ou ouvre la version autonome de l'appli.";

async function getJSON(url) {
  let r;
  try { r = await fetch(url); } catch { throw new Error(BLOCKED); }
  if (r.status === 404) throw new Error('Joueur introuvable.');
  if (r.status === 429) throw new Error('Trop de demandes, réessaie dans une minute.');
  if (!r.ok) throw new Error('Le site a répondu avec une erreur (' + r.status + ').');
  return r.json();
}
const DRAW = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
const SPEED = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Par correspondance', classical: 'Classique', correspondence: 'Par correspondance', ultraBullet: 'Ultrabullet' };
const dateFr = ms => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

async function chesscomGames(user) {
  const a = await getJSON(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`);
  const urls = (a.archives || []).slice(-3).reverse();
  const out = [];
  for (const u of urls) {
    const g = await getJSON(u);
    for (const x of (g.games || []).reverse()) {
      if (x.rules !== 'chess' || !x.pgn) continue;
      const me = x.white.username.toLowerCase() === user.toLowerCase() ? 'w' : 'b';
      const mine = me === 'w' ? x.white : x.black;
      const res = mine.result === 'win' ? 'win' : DRAW.includes(mine.result) ? 'draw' : 'loss';
      out.push({ pgn: x.pgn, me, res, white: x.white.username, black: x.black.username, wElo: x.white.rating, bElo: x.black.rating,
        speed: SPEED[x.time_class] || x.time_class, date: x.end_time * 1000, id: x.url || x.uuid });
    }
    if (out.length >= 40) break;
  }
  return out.slice(0, 40);
}
async function lichessGames(user) {
  let r;
  try { r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=40&pgnInJson=true&clocks=true&opening=true`, { headers: { Accept: 'application/x-ndjson' } }); }
  catch { throw new Error(BLOCKED); }
  if (r.status === 404) throw new Error('Joueur introuvable.');
  if (r.status === 429) throw new Error('Trop de demandes, réessaie dans une minute.');
  if (!r.ok) throw new Error('Lichess a répondu avec une erreur (' + r.status + ').');
  const txt = await r.text();
  return txt.split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(g => g.variant === 'standard' && g.pgn).map(g => {
    const wn = g.players.white.user?.name || 'Anonyme', bn = g.players.black.user?.name || 'Anonyme';
    const me = wn.toLowerCase() === user.toLowerCase() ? 'w' : 'b';
    const res = !g.winner ? 'draw' : (g.winner === 'white') === (me === 'w') ? 'win' : 'loss';
    return { pgn: g.pgn, me, res, white: wn, black: bn, wElo: g.players.white.rating, bElo: g.players.black.rating,
      speed: SPEED[g.speed] || g.speed, date: g.createdAt, id: 'li' + g.id };
  });
}
let listed = [];
$('fUser').addEventListener('submit', async e => {
  e.preventDefault();
  const user = $('user').value.trim(); if (!user) return;
  store.set('user.' + S.src, user);
  $('games').innerHTML = ''; msg('Recherche des parties…');
  try {
    listed = S.src === 'lichess' ? await lichessGames(user) : await chesscomGames(user);
    if (!listed.length) { msg('Aucune partie récente trouvée pour ce joueur.'); return; }
    msg(`${listed.length} parties récentes. Choisis celle à analyser.`);
    $('games').innerHTML = listed.map((g, k) => {
      const opp = g.me === 'w' ? `${g.black} (${g.bElo})` : `${g.white} (${g.wElo})`;
      return `<button class="gm" data-g="${k}"><span class="r ${g.res}">${g.res === 'win' ? 'G' : g.res === 'loss' ? 'P' : 'N'}</span><b>contre ${esc(opp)}</b><em>${esc(g.speed || '')}</em><span>${g.me === 'w' ? 'Avec les Blancs' : 'Avec les Noirs'} · ${esc(dateFr(g.date))}</span></button>`;
    }).join('');
  } catch (err) { msg(err.message, true); }
});
$('games').addEventListener('click', e => {
  const b = e.target.closest('[data-g]'); if (!b) return;
  const g = listed[+b.dataset.g];
  const err = loadGame(g.pgn, { meta: { id: g.id, speed: g.speed }, orient: g.me });
  if (err) msg(err, true); else closeImport();
});
$('fPgn').addEventListener('submit', async e => {
  e.preventDefault();
  let txt = $('pgn').value.trim(); if (!txt) return;
  const li = /lichess\.org\/([A-Za-z0-9]{8})/.exec(txt);
  if (li && !/\d\.\s*\S/.test(txt)) {
    msg('Récupération de la partie Lichess…');
    try { const r = await fetch(`https://lichess.org/game/export/${li[1]}?clocks=true`); if (!r.ok) throw new Error(); txt = await r.text(); }
    catch { msg(BLOCKED, true); return; }
  }
  const err = loadGame(txt);
  if (err) msg('Ce PGN ne peut pas être lu : ' + err, true); else closeImport();
});

// ---------- Réglages ----------
let setBoard = null;
function renderSettings() {
  $('setBody').innerHTML = settingsHtml();
  $('setBody').querySelectorAll('.pc').forEach(i => import('./pieces.js').then(m => { i.style.backgroundImage = `url("${m.PIECE_SETS[i.dataset.set].wN}")`; }));
  $('setBody').querySelectorAll('[data-pref]').forEach(b => b.onclick = () => {
    const k = b.dataset.pref, raw = b.dataset.val, v = raw === 'true' ? true : raw === 'false' ? false : raw;
    setPref(k, v);
    if (k === 'sound' && v) sfx.play('move');
    renderSettings();
  });
  $('vol').oninput = e => { prefs.volume = +e.target.value; };
  $('vol').onchange = e => { setPref('volume', +e.target.value); sfx.play('capture'); };
  if (!setBoard) setBoard = new Board($('setBoard'));
  setBoard.set('r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 6', { orientation: 'w', movable: null, last: { from: 'e1', to: 'g1' }, quiet: true });
}
function openSettings() { renderSettings(); $('ovSet').classList.add('on'); }
$('openSet').onclick = openSettings;
$('closeSet').onclick = () => $('ovSet').classList.remove('on');
$('ovSet').addEventListener('click', e => { if (e.target === $('ovSet')) $('ovSet').classList.remove('on'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('ovSet').classList.remove('on'); } });

// ---------- Démarrage ----------
let booted = false;
function bootGame() {
  if (booted) return; booted = true;
  const recent = store.get('recent', []);
  if (recent[0]) loadGame(recent[0].pgn, { meta: recent[0].meta, evals: recent[0].evals, orient: recent[0].orient });
  else loadGame(SAMPLE, { meta: { sub: 'Partie d\'exemple · 1858' } });
}
(async () => {
  try {
    const r = await fetch('openings.json');
    if (r.ok) openings = await r.json();
  } catch {}
  let coach = null, home = null, pendingArena = null, homePending = false;
  const arena = initArena({});
  coach = initCoach({
    ENGINE_URL, openings: () => openings,
    openGame: (pgn, o) => { closeImport(); booted = true; loadGame(pgn, o); },
    goPly: p => { setTab('mov'); go(p, false); },
    enter: v => {
      if (v === 'ana') bootGame();
      if (v === 'home') { if (home) home.enter(); else homePending = true; }
      if (v === 'rush') arena.enter(pendingArena || {}), pendingArena = null;
    },
    leave: v => { if (v === 'rush') arena.leave(); if (v === 'home') home?.leave(); },
  });
  home = initHome({
    snapshot: coach.snapshot, startProfile: coach.startProfile, arena,
    openGame: () => { coach.show('ana'); openImport(); },
    rush: mode => { pendingArena = mode ? { rush: mode } : { tab: 'rush' }; coach.show('rush'); },
    puzzle: p => { pendingArena = { puzzle: p }; coach.show('rush'); },
    settings: openSettings,
  });
  if (homePending) home.enter();
})();
}
