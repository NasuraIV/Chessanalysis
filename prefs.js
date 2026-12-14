// Réglages (thème, plateau, pièces, sons) et effets sonores.
import { setPieceSet } from './pieces.js';

export const BOARDS = {
  vert: { name: 'Vert', l: '#ebecd0', d: '#739552' },
  bois: { name: 'Bois', l: '#f0d9b5', d: '#b58863' },
  ardoise: { name: 'Ardoise', l: '#e6e2d6', d: '#7f93a8' },
  nuit: { name: 'Nuit', l: '#c9c1b3', d: '#5e5348' },
  corail: { name: 'Corail', l: '#f2e4d6', d: '#c27d61' },
};
export const SETS = { cburnett: 'Classique', merida: 'Merida', chessnut: 'Chessnut' };
const DEF = { theme: 'dark', board: 'vert', pieces: 'cburnett', sound: true, volume: 0.7, anim: true };
const KEY = 'cdo.prefs';
export const prefs = (() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEF }; } })();
const subs = new Set();
export function onPrefs(f) { subs.add(f); }
export function setPref(k, v) {
  prefs[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {}
  apply(); for (const f of subs) f(k);
}
export function apply() {
  const r = document.documentElement, b = BOARDS[prefs.board] || BOARDS.vert;
  r.dataset.theme = prefs.theme;
  r.style.setProperty('--sq-l', b.l); r.style.setProperty('--sq-d', b.d);
  r.classList.toggle('no-anim', !prefs.anim);
  setPieceSet(prefs.pieces);
}
export const animOn = () => prefs.anim && !matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Sons (Lichess « standard », AGPLv3+) ----------
const FILES = { move: 'sound/move.mp3', capture: 'sound/capture.mp3', notify: 'sound/notify.mp3', error: 'sound/error.mp3', lowtime: 'sound/lowtime.mp3', confirm: 'sound/confirm.mp3' };
const pool = {};
function audio(name) {
  const p = pool[name] ||= [];
  let a = p.find(x => x.paused || x.ended);
  if (!a && p.length < 4) { a = new Audio(FILES[name]); a.preload = 'auto'; p.push(a); }
  return a || p[0];
}
export const sfx = {
  play(name) {
    if (!prefs.sound || !FILES[name]) return;
    try { const a = audio(name); a.volume = prefs.volume; a.currentTime = 0; const r = a.play(); if (r) r.catch(() => {}); } catch {}
  },
  // Son d'un coup selon sa notation : prise, échec, coup simple
  forSan(san) {
    if (!san) return;
    if (san.includes('#')) { this.play('capture'); setTimeout(() => this.play('notify'), 160); }
    else if (san.includes('x')) this.play('capture');
    else this.play('move');
  },
};
// Précharge discrète
export function preloadSounds() { for (const n of ['move', 'capture']) audio(n); }

// ---------- Fenêtre des réglages ----------
export function settingsHtml() {
  const sw = (k, v, lab, extra = '') => `<button class="swb" data-pref="${k}" data-val="${v}" aria-pressed="${prefs[k] === v}">${extra}<span>${lab}</span></button>`;
  return `
    <span class="lbl">Ambiance</span>
    <div class="sws">${sw('theme', 'dark', 'Sombre', '<i class="th dark"></i>')}${sw('theme', 'light', 'Clair', '<i class="th light"></i>')}</div>
    <span class="lbl">Plateau</span>
    <div class="sws">${Object.entries(BOARDS).map(([k, b]) => sw('board', k, b.name, `<i class="mini" style="--a:${b.l};--b:${b.d}"></i>`)).join('')}</div>
    <span class="lbl">Pièces</span>
    <div class="sws" id="setSw">${Object.entries(SETS).map(([k, n]) => sw('pieces', k, n, `<i class="pc" data-set="${k}"></i>`)).join('')}</div>
    <span class="lbl">Sons et mouvements</span>
    <div class="sws">${sw('sound', true, 'Sons activés', '<i class="ic">♪</i>')}${sw('sound', false, 'Silence', '<i class="ic">·</i>')}${sw('anim', true, 'Animations', '<i class="ic">≈</i>')}${sw('anim', false, 'Sans animation', '<i class="ic">–</i>')}</div>
    <label class="vol">Volume <input type="range" id="vol" min="0" max="1" step="0.05" value="${prefs.volume}"></label>`;
}
