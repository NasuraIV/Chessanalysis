// Moteur de revue : transforme les évaluations Stockfish en classifications,
// précisions et explications. Fonctions pures, utilisables dans le navigateur et Node.
import { Chess } from './vendor/chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const PIECE_FR = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const ART = { p: 'le', n: 'le', b: 'le', r: 'la', q: 'la', k: 'le' };

// Ordre d'affichage et libellés
export const CLASSES = [
  ['brilliant', 'Brillant', '!!'],
  ['great', 'Excellent', '!'],
  ['best', 'Meilleur', '★'],
  ['excellent', 'Très bien', '✓✓'],
  ['good', 'Bon', '✓'],
  ['book', 'Théorique', 'B'],
  ['forced', 'Forcé', '→'],
  ['inaccuracy', 'Imprécision', '?!'],
  ['mistake', 'Erreur', '?'],
  ['miss', 'Coup manqué', '✕'],
  ['blunder', 'Gaffe', '??'],
];
export const LABEL = Object.fromEntries(CLASSES.map(([k, l]) => [k, l]));

// Seuils en points attendus perdus (0 à 1), publiés pour la revue de partie de chess.com
export const T = { excellent: 0.02, good: 0.05, inaccuracy: 0.10, mistake: 0.20 };

const fenKey = f => f.split(' ').slice(0, 4).join(' ');

// Probabilité de gain (0-100) du camp au trait : courbe logistique.
// k = 0.00368 est la courbe ouverte de lichess (joueurs forts) ; plus le niveau est bas,
// plus la courbe est plate : un avantage se convertit moins sûrement.
export const K_STRONG = 0.00368208;
export function winPct(s, k = K_STRONG) {
  if (!s) return 50;
  if (s.mate != null) return s.mate > 0 ? 100 : 0;
  const cp = Math.max(-6000, Math.min(6000, s.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-k * cp)) - 1);
}
// Pente selon le classement moyen des joueurs (points attendus dépendant du niveau)
export function kForElo(elo) {
  if (!elo || !isFinite(elo)) elo = 1500;
  // Calée sur des revues chess.com de parties à ~500 Elo (k ≈ 0,0022), jusqu'à la courbe forte vers 1900 Elo
  return Math.max(0.0018, Math.min(K_STRONG, 0.0022 + (elo - 500) * 0.0000011));
}

// Précision d'un coup à partir de la chute de probabilité de gain
export function moveAccuracy(before, after) {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

// Lit une partie PGN, renvoie entêtes, coups (avec FEN avant/après) et pendules
export function parseGame(pgn) {
  const c = new Chess();
  c.loadPgn(pgn.trim());
  const headers = c.getHeaders();
  const clk = {};
  for (const { fen, comment } of c.getComments()) {
    const m = /\[%clk\s+([\d:.]+)\]/.exec(comment || '');
    if (m) clk[fen] = m[1].replace(/\.\d+$/, '');
  }
  const moves = c.history({ verbose: true }).map((m, i) => ({
    i, san: m.san, uci: m.from + m.to + (m.promotion || ''), from: m.from, to: m.to,
    color: m.color, piece: m.piece, captured: m.captured, promotion: m.promotion,
    before: m.before, after: m.after, clock: clk[m.after] || null,
  }));
  const start = moves.length ? moves[0].before : c.fen();
  return { headers, moves, fens: [start, ...moves.map(m => m.after)] };
}

// Position terminale ? Renvoie un score du point de vue du camp au trait, ou null
export function terminalScore(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { mate: 0 };
  if (c.isStalemate() || c.isInsufficientMaterial()) return { cp: 0 };
  return null;
}

// Échange statique (SEE) sur une case : gain net du camp au trait s'il commence à prendre
const ORDER = p => (p === 'k' ? 100 : VAL[p]);
function see(c, sq, depth = 0) {
  if (depth > 8) return 0;
  // Seules les pièces qui attaquent la case sont examinées (beaucoup plus rapide que tous les coups légaux)
  const caps = [];
  for (const from of c.attackers(sq, c.turn())) for (const m of c.moves({ square: from, verbose: true })) if (m.to === sq && m.captured) caps.push(m);
  if (!caps.length) return 0;
  caps.sort((a, b) => ORDER(a.piece) - ORDER(b.piece));
  const m = caps[0];
  c.move(m);
  const r = VAL[m.captured] + (m.promotion ? VAL[m.promotion] - 1 : 0) - see(c, sq, depth + 1);
  c.undo();
  return Math.max(0, r);
}

// Pièces de `color` (cavalier ou plus) que l'adversaire gagne en les prenant
const HANG = new Map(), LEGAL = new Map();
function legalCount(fen) {
  let n = LEGAL.get(fen);
  if (n == null) { n = new Chess(fen).moves().length; if (LEGAL.size > 20000) LEGAL.clear(); LEGAL.set(fen, n); }
  return n;
}
function hanging(fen, color) {
  const key = fen + '|' + color;
  if (HANG.has(key)) return HANG.get(key).map(x => ({ ...x }));
  const out = hanging0(fen, color);
  if (HANG.size > 20000) HANG.clear();
  HANG.set(key, out);
  return out.map(x => ({ ...x }));
}
function hanging0(fen, color) {
  const c = new Chess(fen);
  if (c.turn() === color) {
    if (c.inCheck()) return [];
    try { c.setTurn(color === 'w' ? 'b' : 'w'); } catch { return []; }
  }
  const out = [];
  for (const row of c.board()) for (const sq of row) {
    if (!sq || sq.color !== color || sq.type === 'k' || sq.type === 'p') continue;
    const loss = see(c, sq.square);
    if (loss >= 2) out.push({ sq: sq.square, type: sq.type, loss });
  }
  return out.sort((a, b) => b.loss - a.loss);
}

export function material(fen) {
  const c = new Chess(fen); let w = 0, b = 0, np = 0;
  for (const row of c.board()) for (const s of row) {
    if (!s) continue; const v = VAL[s.type];
    if (s.color === 'w') w += v; else b += v;
    if (s.type !== 'p') np += v;
  }
  return { w, b, np };
}

// Sacrifice vu par la ligne du moteur : le camp `color` tombe d'au moins 2 points
// de matériel (par rapport à avant son coup) dans les 4 demi-coups qui suivent
function pvSacrifice(before, after, pv, color) {
  // On ne compte la perte qu'après notre réponse : un échange repris aussitôt n'est pas un sacrifice
  const diff = f => { const m = material(f); return color === 'w' ? m.w - m.b : m.b - m.w; };
  const d0 = diff(before);
  const c = new Chess(after); const pts = [];
  for (const u of (pv || []).slice(0, 4)) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    pts.push(diff(c.fen()) - d0);
  }
  if (pts.length < 2) return pts.length && new Chess(c.fen()).isCheckmate() && pts[0] <= -2 ? -pts[0] : 0;
  const low = Math.max(pts[1], pts[3] ?? pts[1]);
  return low <= -2 ? -low : 0;
}

// Matériel perdu par `color` (par rapport à avant son coup) après `plies` demi-coups de la ligne adverse
function pvDeficit(before, after, pv, color, plies = 2) {
  const diff = f => { const m = material(f); return color === 'w' ? m.w - m.b : m.b - m.w; };
  const d0 = diff(before); const c = new Chess(after);
  for (const u of (pv || []).slice(0, plies)) { try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; } }
  return d0 - diff(c.fen());
}

// Convertit une ligne UCI en SAN
export function pvToSan(fen, pv, max = 8) {
  const c = new Chess(fen); const out = [];
  for (const u of pv.slice(0, max)) {
    try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); out.push(m.san); }
    catch { break; }
  }
  return out;
}

// Gain matériel net le long d'une ligne, pour le camp au trait au départ
export function pvGain(fen, pv, plies = 8) {
  const c = new Chess(fen); const me = c.turn();
  const m0 = material(fen); const d0 = me === 'w' ? m0.w - m0.b : m0.b - m0.w;
  for (const u of pv.slice(0, plies)) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
  }
  const m1 = material(c.fen()); const d1 = me === 'w' ? m1.w - m1.b : m1.b - m1.w;
  return d1 - d0;
}

export function scoreText(s, whiteToMove) {
  if (!s) return '';
  const sign = whiteToMove ? 1 : -1;
  if (s.mate != null) {
    if (s.mate === 0) return whiteToMove ? '0-1' : '1-0';
    const m = s.mate * sign; return (m > 0 ? 'M' : '-M') + Math.abs(m);
  }
  const v = (s.cp * sign) / 100;
  return (v > 0 ? '+' : '') + v.toFixed(Math.abs(v) >= 10 ? 0 : 1);
}

/**
 * game : sortie de parseGame
 * evals[k] : { lines: [{ score:{cp|mate}, pv:[uci...] }, ...] } pour la position k (camp au trait)
 * openings : { names: {fenKey:[eco,nom]}, book: Set|Array }
 */
export function reviewGame(game, evals, openings, opts = {}) {
  const { moves, fens } = game;
  const k = opts.k || kForElo(opts.elo);
  const W = sc => winPct(sc, k);
  const bookSet = openings ? (openings.bookSet ||= new Set([...openings.book, ...Object.keys(openings.names)])) : new Set();
  const best = i => terminalScore(fens[i]) || evals[i]?.lines?.[0]?.score;
  // Probabilité de gain des Blancs pour chaque position (graphique, courbe standard)
  const whiteWp = fens.map((f, i) => {
    const w = winPct(best(i)); return f.split(' ')[1] === 'w' ? w : 100 - w;
  });

  let opening = null, outOfBook = 0;
  const res = moves.map((m, i) => {
    const lines = (evals[i] || { lines: [] }).lines;
    const bestLine = lines[0];
    const wpBest = W(best(i));
    let wpPlayed = 100 - W(best(i + 1));
    const alt = lines.find(l => l.pv[0] === m.uci);
    if (alt && alt !== bestLine) wpPlayed = Math.min(wpPlayed, W(alt.score));
    const isBest = !!bestLine && bestLine.pv[0] === m.uci;
    if (isBest) wpPlayed = Math.max(wpPlayed, wpBest);
    const loss = Math.max(0, wpBest - wpPlayed) / 100;
    const KA = opts.kAcc || k;
    const acc = KA === k ? moveAccuracy(wpBest, wpPlayed) : moveAccuracy(winPct(best(i), KA), isBest ? winPct(best(i), KA) : Math.min(100 - winPct(best(i + 1), KA), alt && alt !== bestLine ? winPct(alt.score, KA) : 100));
    const legal = legalCount(m.before);
    const second = lines[1];
    const wpSecond = second ? W(second.score) : null;

    // Théorie : la position figure dans la base d'ouvertures (même après un écart, par transposition)
    const key = fenKey(m.after);
    const inBook = i < 30 && outOfBook < 4 && bookSet.has(key);
    if (inBook) { if (openings.names[key]) opening = openings.names[key]; } else outOfBook++;

    let cls;
    if (inBook) cls = 'book';
    else if (legal === 1) cls = 'forced';
    else if (isBest || loss <= 0.0001) cls = 'best';
    else if (loss <= T.excellent) cls = 'excellent';
    else if (loss <= T.good) cls = 'good';
    else if (loss <= T.inaccuracy) cls = 'inaccuracy';
    else if (loss <= T.mistake) cls = 'mistake';
    else cls = 'blunder';

    return { ...m, nextScore: best(i + 1), cls, loss, acc, wpBest, wpPlayed, wpSecond, gap: wpSecond == null ? null : wpBest - wpSecond,
      legal, isBest, inBook, bestLine, lines, opening: opening && [...opening] };
  });

  // Seconde passe : brillant, excellent (« ! »), coup manqué, explications
  res.forEach((r, i) => {
    const prev = res[i - 1];
    if (r.inBook || r.cls === 'forced') { r.text = explain(r, prev, game); return; }
    const captureValue = (r.captured ? VAL[r.captured] : 0) + (r.promotion ? VAL[r.promotion] - 1 : 0);

    // Sacrifice : une pièce (cavalier ou plus) mise en prise par ce coup, perte nette >= 2
    const hang = hanging(r.after, r.color);
    r.hang = hang;
    const before = hanging(r.before, r.color);
    // Pièce laissée en prise : ne compte que si l'adversaire ne gagne rien à la prendre (il ne la prend pas dans la ligne du moteur)
    // Une pièce déjà attaquée compte aussi si on la laisse volontairement en prise avec un coup calme (ni prise, ni échec)
    const quiet = !captureValue && !r.san.includes('+');
    // (empoisonnée : le moteur adverse ne la prend pas, ou la prise laisse un vrai déficit ; pas une simple contre-menace qui regagne aussitôt la mise)
    const oppPv = evals[i + 1]?.lines?.[0]?.pv || [];
    const opp = r.color === 'w' ? 'b' : 'w';
    const threats = quiet ? hanging(r.after, opp).filter(x => !hanging(r.before, opp).some(b => b.sq === x.sq)) : [];
    const leftEnPrise = h => quiet && !threats.some(x => x.loss >= h.loss - 1)
      && (oppPv[0]?.slice(2, 4) !== h.sq || pvDeficit(r.before, r.after, oppPv, r.color) >= 2);
    let sac = hang.find(h => h.loss - captureValue >= 2 && (!before.some(b => b.sq === h.sq && b.loss >= h.loss) || leftEnPrise(h)));
    const pvLoss = pvSacrifice(r.before, r.after, oppPv, r.color);
    if (!sac && pvLoss) sac = { type: r.piece, sq: r.to, loss: pvLoss, viaPv: true };
    const notLosing = r.wpPlayed >= 50;
    const sW = winPct(best(i)); // courbe standard : « déjà complètement gagnant » ?
    const notAlreadyCrushing = sW <= (opts.crush ?? 98.5) || r.bestLine?.score?.mate > 0;
    // « ! » après une erreur adverse : l'adversaire ne devait pas être déjà perdu avant son erreur, la punition doit
    // nous remettre dans la partie, et ce coup ne doit pas être une occasion qu'on avait déjà ratée au coup d'avant
    const prevErr = prev && !prev.inBook && prev.loss >= (opts.pe ?? T.good) && prev.wpBest >= (opts.gw ?? 30) && r.wpBest >= (opts.gm ?? 30)
      && (sW <= (opts.gc ?? 92) || r.bestLine?.score?.mate > 0);
    const recapture = prev && r.captured && prev.to === r.to;
    r.prevErr = prevErr;
    const gap = r.gap ?? 0;

    if (sac && r.loss <= (opts.bl ?? T.good) && notLosing && notAlreadyCrushing && !new Chess(r.after).isCheckmate()) {
      r.cls = 'brilliant'; r.sac = sac;
    } else if (r.isBest && r.legal > 1 && (
      (prevErr && gap >= (opts.g1 ?? 0)) ||                        // punit l'erreur que l'adversaire vient de faire
      (gap >= (opts.g2 ?? 30) && r.wpSecond < (opts.g3 ?? 50) && r.wpBest > 20 && !recapture && !r.san.includes('#')) // seul bon coup dans une position tendue
    )) {
      r.cls = 'great';
    }

    // Permettre un mat forcé alors que le meilleur coup l'évitait : toujours une gaffe
    const bestS = r.bestLine?.score;
    if (r.nextScore?.mate > 0 && !(bestS?.mate < 0) && winPct(bestS) >= (opts.mb ?? 5) && !['brilliant', 'great', 'best', 'forced'].includes(r.cls)) r.cls = 'blunder';

    // Coup manqué : on rate une occasion sans pour autant se mettre en danger
    if (['inaccuracy', 'mistake', 'blunder'].includes(r.cls) && r.loss >= T.inaccuracy && !(r.nextScore?.mate > 0)) {
      // a) l'adversaire venait de se tromper, et on ne retombe pas plus bas qu'avant son erreur
      const missA = prev && prev.loss >= T.inaccuracy && r.wpPlayed >= (100 - prev.wpBest) - 5;
      // b) le meilleur coup gagnait du matériel ou matait, et notre coup ne donne rien à l'adversaire
      const tactic = bestS?.mate > 0 || (r.bestLine && pvGain(r.before, r.bestLine.pv) >= 2);
      const theirGain = evals[i + 1]?.lines?.[0] ? pvGain(r.after, evals[i + 1].lines[0].pv) : 0;
      const missB = tactic && theirGain < 2 && r.wpPlayed >= 40;
      if (missA || missB) r.cls = 'miss';
    }
    r.text = explain(r, prev, game);
  });

  // Précision de partie : moyenne pondérée par la volatilité + moyenne harmonique (méthode ouverte)
  const n = res.length;
  const win = Math.max(2, Math.min(8, Math.floor(n / 10)));
  const all = whiteWp;
  const windows = [];
  for (let k = 0; k < Math.min(win, all.length) - 2; k++) windows.push(all.slice(0, win));
  for (let k = 0; k + win <= all.length; k++) windows.push(all.slice(k, k + win));
  const weights = res.map((_, i) => Math.max(0.5, Math.min(12, std(windows[Math.min(i, windows.length - 1)] || [50]))));
  const accuracy = {}, counts = { w: {}, b: {} }, phases = { w: {}, b: {} };
  for (const col of ['w', 'b']) {
    const idx = res.map((r, i) => i).filter(i => res[i].color === col);
    if (!idx.length) { accuracy[col] = null; continue; }
    const wm = idx.reduce((s, i) => s + res[i].acc * weights[i], 0) / idx.reduce((s, i) => s + weights[i], 0);
    const hm = idx.length / idx.reduce((s, i) => s + 1 / Math.max(1, res[i].acc), 0);
    accuracy[col] = (wm + hm) / 2;
    for (const [k] of CLASSES) counts[col][k] = 0;
    for (const i of idx) counts[col][res[i].cls === 'forced' ? 'best' : res[i].cls]++; // comme chess.com : un coup forcé compte comme « Meilleur »
  }
  // Phases : ouverture, milieu de jeu, finale
  let phase = 'opening';
  res.forEach((r, i) => {
    const mat = material(r.before);
    if (phase !== 'endgame' && mat.np <= 26) phase = 'endgame';
    else if (phase === 'opening' && !r.inBook && i >= 16) phase = 'middlegame';
    r.phase = phase;
    const p = phases[r.color][phase] ||= [];
    p.push(r.acc);
  });
  const phaseAcc = {};
  for (const col of ['w', 'b']) {
    phaseAcc[col] = {};
    for (const ph of ['opening', 'middlegame', 'endgame']) {
      const a = phases[col][ph];
      phaseAcc[col][ph] = a && a.length ? mean(a) : null;
    }
  }
  return { moves: res, whiteWp, accuracy, counts, phaseAcc, opening };
}

const PH = { opening: 'Ouverture', middlegame: 'Milieu de jeu', endgame: 'Finale' };
export const PHASE_FR = PH;

// Phrase d'explication en français
function explain(r, prev, game) {
  const sanFr = toFr;
  const bestSan = r.bestLine ? pvToSan(r.before, r.bestLine.pv, 1)[0] : null;
  const s = r.bestLine?.score;
  const after = new Chess(r.after);
  const me = r.san;
  if (after.isCheckmate()) return `${sanFr(me)} est échec et mat.`;
  switch (r.cls) {
    case 'book': return r.opening ? `${sanFr(me)} est un coup théorique : ${r.opening[1]}.` : `${sanFr(me)} est un coup théorique.`;
    case 'forced': return `${sanFr(me)} était le seul coup légal.`;
    case 'brilliant': {
      const h = r.sac;
      if (h.viaPv) return `${sanFr(me)} est brillant : un sacrifice de matériel que l'adversaire ne peut pas exploiter.`;
      return `${sanFr(me)} est brillant : ${ART[h.type]} ${PIECE_FR[h.type]} en ${h.sq} est offert${h.type === 'r' || h.type === 'q' ? 'e' : ''}, et l'adversaire ne peut pas en profiter.`;
    }
    case 'great': return r.prevErr ? `${sanFr(me)} est excellent : c'était le coup qui punissait l'erreur adverse.` : `${sanFr(me)} est excellent : c'était le seul coup à garder l'avantage.`;
    case 'best': return s?.mate > 0 ? `${sanFr(me)} est le meilleur coup : il mène au mat en ${s.mate}.` : `${sanFr(me)} est le meilleur coup.`;
    case 'excellent': return `${sanFr(me)} est très bien, presque aussi fort que ${sanFr(bestSan)}.`;
    case 'good': return `${sanFr(me)} est un bon coup. ${sanFr(bestSan)} était un peu plus précis.`;
  }
  // Coups faibles : chercher la raison la plus parlante
  const reasons = [];
  if (s?.mate > 0) reasons.push(`Il y avait un mat en ${s.mate} avec ${sanFr(bestSan)}.`);
  const hangNew = (r.hang || [])[0];
  if (r.nextScore?.mate > 0) reasons.push(`Ce coup permet un mat en ${r.nextScore.mate}.`);
  if (r.cls === 'miss') reasons.push(prev && prev.loss >= T.inaccuracy ? `L'adversaire venait de se tromper avec ${sanFr(prev.san)}, et ${sanFr(bestSan)} en profitait.` : `${sanFr(bestSan)} gagnait du matériel.`);
  if (hangNew && !reasons.length) reasons.push(`${cap(ART[hangNew.type])} ${PIECE_FR[hangNew.type]} en ${hangNew.sq} est maintenant en prise.`);
  if (!reasons.length && r.bestLine && pvGain(r.before, r.bestLine.pv) >= 2) reasons.push(`${sanFr(bestSan)} gagnait du matériel.`);
  if (!reasons.length && bestSan) reasons.push(`Le meilleur coup était ${sanFr(bestSan)}.`);
  const head = { inaccuracy: 'est une imprécision', mistake: 'est une erreur', blunder: 'est une gaffe', miss: 'est un coup manqué' }[r.cls];
  return `${sanFr(me)} ${head}. ${reasons.join(' ')}`;
}
const cap = s => s[0].toUpperCase() + s.slice(1);

// Notation française : C, F, T, D, R
export function toFr(san) {
  if (!san) return '';
  return san.replace(/[NBRQK]/g, ch => ({ N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' })[ch]);
}
