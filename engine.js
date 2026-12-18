// Petit pilote UCI autour de Stockfish (Web Worker). Les analyses passent une par une.
const INFO = /^info .*?\bdepth (\d+)\b.*?\bmultipv (\d+)\b.*?\bscore (cp|mate) (-?\d+)( lowerbound| upperbound)?.*?\bpv (.+)$/;

export class Engine {
  constructor(url, { hash = 32 } = {}) { this.url = url; this.hash = hash; this.subs = new Set(); this.q = Promise.resolve(); this.name = 'Stockfish'; }

  start() {
    if (this.ready) return this.ready;
    this.ready = new Promise((res, rej) => {
      try { this.w = new Worker(this.url); } catch (e) { rej(e); return; }
      const timer = setTimeout(() => rej(new Error('Le moteur ne répond pas')), 20000);
      this.w.onmessage = e => { const l = String(e.data); for (const h of [...this.subs]) h(l); };
      this.w.onerror = e => { clearTimeout(timer); rej(new Error(e.message || 'Impossible de lancer le moteur')); };
      const h = l => {
        if (l.startsWith('id name')) this.name = l.slice(8).trim();
        if (l === 'uciok') {
          this.subs.delete(h);
          this.send('setoption name Hash value ' + this.hash);
          this.sync().then(() => { clearTimeout(timer); res(this); });
        }
      };
      this.subs.add(h);
      this.send('uci');
    });
    return this.ready;
  }

  send(c) { this.w.postMessage(c); }

  sync() {
    return new Promise(r => {
      const h = l => { if (l === 'readyok') { this.subs.delete(h); r(); } };
      this.subs.add(h); this.send('isready');
    });
  }

  // Analyse une position. job.cancelled = true l'arrête au plus tôt.
  analyse(fen, { depth = 16, multipv = 2, searchmoves = null, onInfo, job = {} } = {}) {
    const run = () => new Promise(resolve => {
      if (job.cancelled) { resolve(null); return; }
      const lines = []; let maxDepth = 0;
      const h = l => {
        const m = INFO.exec(l);
        if (m && !m[5]) {
          const d = +m[1], k = +m[2] - 1;
          lines[k] = { depth: d, score: { [m[3]]: +m[4] }, pv: m[6].trim().split(' ') };
          maxDepth = Math.max(maxDepth, d);
          if (onInfo && k === 0) onInfo({ depth: d, lines: lines.filter(Boolean) });
          if (onInfo && k > 0) onInfo({ depth: d, lines: lines.filter(Boolean) });
        }
        if (l.startsWith('bestmove')) {
          this.subs.delete(h); clearInterval(watch);
          resolve({ depth: maxDepth, lines: lines.filter(Boolean), bestmove: l.split(' ')[1] });
        }
      };
      this.subs.add(h);
      this.send('setoption name MultiPV value ' + multipv);
      this.send('position fen ' + fen);
      this.send((depth ? 'go depth ' + depth : 'go infinite') + (searchmoves?.length ? ' searchmoves ' + searchmoves.join(' ') : ''));
      const watch = setInterval(() => { if (job.cancelled) { clearInterval(watch); this.send('stop'); } }, 60);
    });
    const p = this.q.then(() => this.start()).then(run);
    this.q = p.catch(() => {});
    return p;
  }
}
