// Analyse rapide d'une partie entière, sans perdre en précision :
//  1. plusieurs moteurs Stockfish tournent en parallèle (un par cœur du processeur) ;
//  2. 1re passe : chaque position à la profondeur demandée, avec une seule ligne (deux fois moins de calcul) ;
//  3. 2e passe : la 2e meilleure ligne (utile pour repérer les coups « ! ») est cherchée seulement là où elle sert,
//     deux demi-coups moins profond, sur les positions où le joueur a trouvé le meilleur coup.
// Réglage vérifié sur des parties notées par Chess.com : autant d'accords qu'avec 2 lignes partout.
import { Engine } from './engine.js';
import { Chess } from './vendor/chess.js';

const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const CORES = navigator.hardwareConcurrency || 2;
export const WORKERS = Math.max(1, Math.min(CORES - 1, MOBILE ? 7 : 8));

let pool = null;
export function enginePool(url) {
  if (!pool) pool = Array.from({ length: WORKERS }, () => new Engine(url, { hash: 16 }));
  return pool;
}

// Répartit des tâches { k, fen, opts } entre les moteurs, par paquets de positions consécutives
// (deux positions qui se suivent partagent beaucoup de calculs : la table de hachage resservira).
async function runTasks(url, tasks, { job, onDone, chunk = 4 }) {
  const engines = enginePool(url);
  const q = tasks.slice();
  const take = () => {
    const out = [];
    while (q.length && out.length < chunk) {
      if (out.length && q[0].k !== out[out.length - 1].k + 1) break;
      out.push(q.shift());
    }
    return out;
  };
  await Promise.all(engines.map(async eng => {
    await eng.start();
    for (;;) {
      if (job.cancelled) return;
      const ts = take(); if (!ts.length) return;
      for (const t of ts) {
        const r = await eng.analyse(t.fen, { ...t.opts, job });
        if (job.cancelled || !r) return;
        onDone(t, r);
      }
    }
  }));
}

const legalUci = fen => new Chess(fen).moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || ''));

// fens : positions de la partie ; todo : indices à analyser ; secondFor(evals) : indices qui ont besoin d'une 2e ligne.
// onResult(k, eval, passe) est appelé dès qu'une position est prête.
export async function analyseGameFast(url, fens, todo, { depth, job = {}, evals = [], secondFor, onResult, onPhase }) {
  // 1re passe : une ligne, pleine profondeur
  await runTasks(url, todo.map(k => ({ k, fen: fens[k], opts: { depth, multipv: 1 } })), {
    job,
    onDone: (t, r) => {
      evals[t.k] = { depth: r.depth, lines: r.lines.slice(0, 1).map(l => ({ score: l.score, pv: l.pv.slice(0, 12) })) };
      onResult?.(t.k, evals[t.k], 1);
    },
  });
  if (job.cancelled || !secondFor) return evals;
  // 2e passe : la meilleure alternative au 1er coup
  const need = secondFor(evals).filter(k => evals[k]?.lines?.[0] && !evals[k].lines[1]);
  const tasks = need.map(k => {
    const best = evals[k].lines[0].pv[0];
    const others = legalUci(fens[k]).filter(u => u !== best);
    return others.length ? { k, fen: fens[k], opts: { depth: Math.max(8, depth - 2), multipv: 1, searchmoves: others } } : null;
  }).filter(Boolean);
  onPhase?.(2, tasks.length);
  await runTasks(url, tasks, {
    job,
    onDone: (t, r) => {
      const l = r.lines[0]; if (!l) return;
      evals[t.k] = { ...evals[t.k], lines: [evals[t.k].lines[0], { score: l.score, pv: l.pv.slice(0, 12) }] };
      onResult?.(t.k, evals[t.k], 2);
    },
  });
  return evals;
}
