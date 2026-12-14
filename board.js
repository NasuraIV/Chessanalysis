// Échiquier jouable réutilisable (exercices, ouvertures) : clic ou glisser-déposer, flèches, surlignages.
import { Chess } from './vendor/chess.js';
import { PIECES } from './pieces.js';
import { sfx, animOn, onPrefs } from './prefs.js';

const ALL = new Set();
onPrefs(k => { if (k === 'pieces') for (const b of ALL) b.render(); });

const FILES = 'abcdefgh';
const NS = 'http://www.w3.org/2000/svg';

export class Board {
  constructor(el, { onMove = null } = {}) {
    this.el = el; this.onMove = onMove;
    this.fen = new Chess().fen(); this.orientation = 'w'; this.movable = null;
    this.last = null; this.arrows = []; this.marks = {}; this.badge = null; this.sel = null; this.drag = null;
    el.classList.add('board'); ALL.add(this);
    el.addEventListener('pointerdown', e => this.down(e));
    window.addEventListener('pointermove', e => this.moveDrag(e));
    window.addEventListener('pointerup', e => this.up(e));
    this.render();
  }

  set(fen, opts = {}) {
    // Un nouveau coup (FEN différente + dernier coup indiqué) : glissement de la pièce et son
    const prev = this.fen, L = opts.last;
    this.slide = null;
    if (fen && fen !== prev && L && L.from) {
      const pl = fen.split(' ')[0];
      const r = ['', 'q', 'r', 'b', 'n'].map(p => applyUci(prev, L.from + L.to + p)).find(x => x && x.fen.split(' ')[0] === pl);
      if (r) {
        if (opts.quiet !== true) sfx.forSan(r.san);
        if (!this.dropped) this.slide = { from: L.from, to: L.to };
      }
    }
    this.dropped = false;
    if (fen) this.fen = fen;
    for (const k of ['last', 'arrows', 'marks', 'badge', 'orientation', 'movable']) if (k in opts) this[k] = opts[k];
    if (!('arrows' in opts) && fen) this.arrows = [];
    if (!('marks' in opts) && fen) this.marks = {};
    if (!('badge' in opts) && fen) this.badge = null;
    this.sel = null;
    this.render();
  }

  sqAt(r, f) { return this.orientation === 'w' ? FILES[f] + (8 - r) : FILES[7 - f] + (r + 1); }
  center(sq) {
    let f = FILES.indexOf(sq[0]), r = 8 - +sq[1];
    if (this.orientation === 'b') { f = 7 - f; r = 7 - r; }
    return [f * 12.5 + 6.25, r * 12.5 + 6.25];
  }

  render() {
    const c = new Chess(this.fen);
    const targets = this.sel ? c.moves({ square: this.sel, verbose: true }) : [];
    let h = '';
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const sq = this.sqAt(r, f), p = c.get(sq), light = (r + f) % 2 === 0;
      let inner = '';
      const hl = this.marks[sq] || (this.sel === sq ? '#f3d35b' : (this.last && (this.last.from === sq || this.last.to === sq)) ? (this.last.color || '#f3d35b') : null);
      if (hl) inner += `<i class="hl" style="--hc:${hl}"></i>`;
      if (p && !(this.drag?.moved && this.drag.from === sq)) inner += `<img src="${PIECES[p.color + p.type.toUpperCase()]}" alt="">`;
      const t = targets.find(m => m.to === sq);
      if (t) inner += t.captured ? '<i class="ring"></i>' : '<i class="dot"></i>';
      if (f === 0) inner += `<span class="co cr">${sq[1]}</span>`;
      if (r === 7) inner += `<span class="co cf">${sq[0]}</span>`;
      if (this.badge && this.badge.sq === sq) inner += this.badge.html;
      h += `<div class="sq ${light ? 'l' : 'd'}${this.badge?.sq === sq ? ' hasbd' : ''}" data-sq="${sq}">${inner}</div>`;
    }
    let svg = '';
    for (const a of this.arrows) {
      const [x1, y1] = this.center(a.from), [x2, y2] = this.center(a.to);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
      const ex = x2 - ux * 3.2, ey = y2 - uy * 3.2, col = a.color || 'rgba(70,160,90,.85)';
      svg += `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${col}" stroke-width="2.2" stroke-linecap="round"/>` +
        `<polygon points="${x2},${y2} ${ex - uy * 2.6},${ey + ux * 2.6} ${ex + uy * 2.6},${ey - ux * 2.6}" fill="${col}"/>`;
    }
    this.el.innerHTML = h + `<svg class="arrows" viewBox="0 0 100 100">${svg}</svg>` + (this.drag?.moved ? `<img class="ghost" src="${this.drag.img}" alt="">` : '');
    if (this.drag?.moved) this.placeGhost();
    if (this.slide && animOn()) {
      const img = this.el.querySelector(`[data-sq="${this.slide.to}"] img`);
      if (img) {
        const [x1, y1] = this.center(this.slide.from), [x2, y2] = this.center(this.slide.to);
        img.style.transform = `translate(${(x1 - x2) * 8}%, ${(y1 - y2) * 8}%)`;
        img.style.zIndex = 3;
        img.getBoundingClientRect();
        img.style.transition = 'transform .18s cubic-bezier(.3,.7,.4,1)';
        img.style.transform = '';
      }
    }
    this.slide = null;
  }

  pieceAt(sq) { return new Chess(this.fen).get(sq); }
  canMove(sq) {
    const p = this.pieceAt(sq);
    return p && this.movable && p.color === this.movable && this.fen.split(' ')[1] === this.movable;
  }
  sqFromPoint(x, y) {
    const r = this.el.getBoundingClientRect();
    const f = Math.floor((x - r.left) / r.width * 8), rk = Math.floor((y - r.top) / r.height * 8);
    if (f < 0 || f > 7 || rk < 0 || rk > 7) return null;
    return this.sqAt(rk, f);
  }

  down(e) {
    if (e.button > 0) return;
    const sq = this.sqFromPoint(e.clientX, e.clientY); if (!sq) return;
    if (this.sel && this.sel !== sq && this.tryMove(this.sel, sq)) return;
    if (this.canMove(sq)) {
      e.preventDefault();
      const p = this.pieceAt(sq);
      this.sel = sq;
      this.drag = { from: sq, x: e.clientX, y: e.clientY, moved: false, img: PIECES[p.color + p.type.toUpperCase()] };
      this.render();
    } else if (this.sel) { this.sel = null; this.render(); }
  }
  moveDrag(e) {
    if (!this.drag) return;
    this.drag.x = e.clientX; this.drag.y = e.clientY;
    if (!this.drag.moved) {
      const r = this.el.getBoundingClientRect();
      const [cx, cy] = this.center(this.drag.from).map(v => v / 100);
      if (Math.hypot(e.clientX - (r.left + cx * r.width), e.clientY - (r.top + cy * r.height)) < r.width / 20) return;
      this.drag.moved = true; this.render();
    }
    this.placeGhost();
  }
  placeGhost() {
    const g = this.el.querySelector('.ghost'); if (!g) return;
    const r = this.el.getBoundingClientRect(), s = r.width / 8;
    g.style.width = g.style.height = s + 'px';
    g.style.transform = `translate(${this.drag.x - r.left - s / 2}px,${this.drag.y - r.top - s / 2}px)`;
  }
  up(e) {
    if (!this.drag) return;
    const d = this.drag; this.drag = null;
    if (!d.moved) { this.render(); return; }
    const to = this.sqFromPoint(e.clientX, e.clientY);
    this.dropped = true;
    if (!to || to === d.from || !this.tryMove(d.from, to)) { this.dropped = false; this.render(); }
  }

  tryMove(from, to) {
    const c = new Chess(this.fen);
    const legal = c.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!legal.length) return false;
    const m = legal.find(x => !x.promotion || x.promotion === 'q') || legal[0];
    this.sel = null;
    const uci = m.from + m.to + (m.promotion || '');
    if (this.onMove) this.onMove(uci, m); else { c.move(m); this.set(c.fen(), { last: { from, to } }); }
    return true;
  }
}

// Joue un coup UCI sur une FEN ; renvoie { fen, san, move } ou null
export function applyUci(fen, uci) {
  const c = new Chess(fen);
  try { const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return { fen: c.fen(), san: m.san, move: m }; }
  catch { return null; }
}
