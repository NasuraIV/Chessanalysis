// Écran d'accueil : présentation des fonctions, tableau de bord rapide, problème du jour.
import { Board, applyUci } from './board.js';
import { CLASSES } from './review.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Partie de démonstration (Morphy, Opéra de Paris 1858), rejouée en boucle sur l'accueil
const DEMO = 'e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7 e1c1 a8d8 d1d7 d8d7 h1d1 e7e6 b5d7 f6d7 b3b8 d7b8 d1d8'.split(' ');
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const ICON = {
  ana: '<path d="M4 19V5M4 19h16M8 15l3-4 3 2 5-6"/>',
  pro: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  puz: '<path d="M9 3h6v3a2 2 0 1 0 4 0h2v6h-3a2 2 0 1 0 0 4h3v5H3v-5h3a2 2 0 1 0 0-4H3V6h2a2 2 0 1 0 4 0z"/>',
  rush: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  ope: '<path d="M4 5h7v14H4zM13 5h7v14h-7z"/><path d="M7 9h2M16 9h2M7 12h2M16 12h2"/>',
  set: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const ic = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;

export function initHome(ctx) {
  const H = { demo: null, demoT: null, daily: null, dboard: null, src: localStorage.getItem('cdo.home.src') || 'chesscom' };

  const badges = () => CLASSES.filter(([k]) => k !== 'forced').map(([k, l, s]) => `<span class="bd c-${k}" title="${l}">${s}</span>`).join('');

  async function render() {
    const el = $('home');
    const snap = ctx.snapshot();
    const ar = await ctx.arena.summary();
    const lastUser = (() => { try { return JSON.parse(localStorage.getItem('cdo.puser.' + H.src) || '""'); } catch { return ''; } })();
    const rating = snap?.ratings?.[0];
    el.innerHTML = `
    <section class="hero2">
      <div class="h-txt">
        <p class="kick">Coach d'échecs · 100 % gratuit · sans compte</p>
        <h1>Vois tes parties<br><em>d'un coup d'œil.</em></h1>
        <p class="lead">Analyse Stockfish coup par coup, statistiques de ton profil, exercices tirés de tes propres erreurs, problèmes classés, Puzzle Rush et entraînement aux ouvertures. Tout tourne sur ton appareil.</p>
        <form class="h-form" id="hForm">
          <div class="srcs" role="radiogroup" aria-label="Site">
            ${[['chesscom', 'Chess.com'], ['lichess', 'Lichess']].map(([k, l]) => `<button type="button" role="radio" data-hsrc="${k}" aria-checked="${H.src === k}">${l}</button>`).join('')}
          </div>
          <div class="h-in">
            <input id="hUser" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ton pseudo ${H.src === 'lichess' ? 'Lichess' : 'Chess.com'}" value="${esc(snap && snap.source === H.src ? snap.user : lastUser)}">
            <button class="btn pri" type="submit">Analyser mon profil</button>
          </div>
        </form>
        <div class="h-cta">
          <button class="btn" id="hGame">${ic('ana')}Analyser une partie</button>
          <button class="btn" data-view="rush" id="hRush">${ic('rush')}Puzzle Rush</button>
        </div>
      </div>
      <div class="h-board"><div class="board cboard" id="demoBoard" aria-label="Partie de démonstration"></div>
        <p class="cap" id="demoCap">Morphy contre le duc de Brunswick et le comte Isouard, Opéra de Paris, 1858</p></div>
    </section>

    ${snap ? `<section class="card dash">
      <div class="ch"><h2>Bon retour, ${esc(snap.user)}</h2><button class="btn sm" data-view="pro">Voir mon profil</button></div>
      <div class="kpis">
        ${rating ? `<div class="kpi"><span>${esc(rating.label)}</span><b>${rating.rating}</b></div>` : ''}
        <div class="kpi"><span>Précision moyenne</span><b>${snap.acc != null ? snap.acc.toFixed(1).replace('.', ',') : '–'}</b><small>${snap.analysed}/${snap.n} parties analysées${snap.running ? ' · en cours' : ''}</small></div>
        <div class="kpi"><span>Bilan</span><b>${snap.rec.w}/${snap.rec.d}/${snap.rec.l}</b><small>victoires / nulles / défaites</small></div>
        <div class="kpi"><span>Problèmes</span><b>${ar.r}</b><small>${ar.n ? ar.n + ' joués' : 'pas encore joué'}${ar.best.r3 ? ' · rush ' + ar.best.r3 : ''}</small></div>
      </div></section>` : ''}

    <section>
      <h2 class="sh">Tout ce que tu peux faire</h2>
      <div class="feats">
        <article class="feat" style="--fc:var(--c-best)">
          <div class="fi">${ic('ana')}</div><h3>Revue de partie</h3>
          <p>Chaque coup est classé comme sur les grands sites : brillant, très bon, meilleur coup… jusqu'à la gaffe. Précision par joueur, courbe d'évaluation, meilleures suites, variantes libres.</p>
          <div class="bds">${badges()}</div>
          <button class="btn sm" id="fAna">Analyser une partie</button>
        </article>
        <article class="feat" style="--fc:var(--acc)">
          <div class="fi">${ic('pro')}</div><h3>Ton profil</h3>
          <p>Donne ton pseudo Chess.com ou Lichess : toutes tes parties récentes sont analysées. Classement, précision, points faibles par phase, fins de partie, ouvertures gagnantes et perdantes.</p>
          <button class="btn sm" data-view="pro">Ouvrir mon profil</button>
        </article>
        <article class="feat" style="--fc:var(--c-mistake)">
          <div class="fi">${ic('puz')}</div><h3>Exercices sur tes erreurs</h3>
          <p>Tes gaffes et occasions manquées deviennent des exercices : retrouve le coup que tu n'as pas vu, avec indices et solution. Ceux que tu rates reviennent plus tard.</p>
          <button class="btn sm" data-view="puz">Mes exercices</button>
        </article>
        <article class="feat" style="--fc:var(--c-great)">
          <div class="fi">${ic('rush')}</div><h3>Problèmes classés et Puzzle Rush</h3>
          <p>Plus de 11 000 problèmes choisis dans la base libre Lichess. Un classement qui suit ton niveau, et des rushs de 3 min, 5 min ou en survie, de plus en plus difficiles.</p>
          <div class="row2" style="margin-top:0"><button class="btn sm" data-view="rush">Problèmes classés</button><button class="btn sm" id="fRush">Lancer un rush</button></div>
        </article>
        <article class="feat" style="--fc:var(--c-book)">
          <div class="fi">${ic('ope')}</div><h3>Ouvertures</h3>
          <p>Ton répertoire réel, les plans à connaître, un entraîneur qui te pose les lignes principales ou des coups surprises, et l'explorateur « Que répondre ? » pour punir les coups bizarres.</p>
          <button class="btn sm" data-view="ope">Travailler mes ouvertures</button>
        </article>
        <article class="feat" style="--fc:var(--acc2)">
          <div class="fi">${ic('set')}</div><h3>Ton ambiance</h3>
          <p>Thème sombre feutré ou clair, plusieurs plateaux (vert, bois, ardoise…), trois jeux de pièces, sons de coups et animations douces, réglables à ton goût.</p>
          <button class="btn sm" id="fSet">Réglages</button>
        </article>
      </div>
    </section>

    <section class="h2col">
      <div class="card daily">
        <div class="ch"><h2>Problème du jour</h2><span class="tag" id="dRate"></span></div>
        <div class="dwrap"><div class="board cboard" id="dailyBoard" aria-label="Problème du jour"></div>
        <div><p class="hint" id="dTxt">Chargement…</p><button class="btn pri" id="dGo" disabled>Résoudre</button></div></div>
      </div>
      <div class="card how">
        <h2>Comment ça marche</h2>
        <ol>
          <li><b>Donne ton pseudo</b> Chess.com ou Lichess (ou un fichier PGN). Rien à installer, aucun compte.</li>
          <li><b>Stockfish analyse tes parties</b> directement sur ton téléphone ou ton ordinateur, en arrière-plan.</li>
          <li><b>Entraîne-toi sur ce qui compte</b> : tes vraies erreurs, tes ouvertures, et des problèmes à ton niveau.</li>
        </ol>
        <p class="hint">Tes données restent sur ton appareil.</p>
      </div>
    </section>`;
    bind();
    startDemo();
    loadDaily();
  }

  function bind() {
    document.querySelectorAll('[data-hsrc]').forEach(b => b.onclick = () => {
      H.src = b.dataset.hsrc; localStorage.setItem('cdo.home.src', H.src);
      document.querySelectorAll('[data-hsrc]').forEach(x => x.setAttribute('aria-checked', x === b));
      const u = (() => { try { return JSON.parse(localStorage.getItem('cdo.puser.' + H.src) || '""'); } catch { return ''; } })();
      $('hUser').placeholder = 'Ton pseudo ' + (H.src === 'lichess' ? 'Lichess' : 'Chess.com'); $('hUser').value = u;
    });
    $('hForm').onsubmit = e => {
      e.preventDefault();
      const u = $('hUser').value.trim(); if (!u) { $('hUser').focus(); return; }
      ctx.startProfile(H.src, u);
    };
    $('hGame').onclick = $('fAna').onclick = () => ctx.openGame();
    $('fRush').onclick = () => ctx.rush('r3');
    $('hRush').onclick = e => { e.stopPropagation(); ctx.rush(null); };
    $('fSet').onclick = () => ctx.settings();
  }

  function startDemo() {
    stopDemo();
    H.demo = new Board($('demoBoard'));
    let i = 0, fen = START;
    H.demo.set(fen, { orientation: 'w', movable: null, quiet: true });
    const stepDemo = () => {
      if (!document.body.contains($('demoBoard')) || document.body.dataset.view !== 'home') return stopDemo();
      if (i >= DEMO.length) { i = 0; fen = START; H.demo.set(fen, { last: null, quiet: true }); H.demoT = setTimeout(stepDemo, 1600); return; }
      const u = DEMO[i++], r = applyUci(fen, u); fen = r.fen;
      H.demo.set(fen, { last: { from: u.slice(0, 2), to: u.slice(2, 4) }, quiet: true });
      H.demoT = setTimeout(stepDemo, i >= DEMO.length ? 4200 : 1300);
    };
    H.demoT = setTimeout(stepDemo, 900);
  }
  function stopDemo() { clearTimeout(H.demoT); H.demoT = null; }

  async function loadDaily() {
    try {
      const p = H.daily ||= await ctx.arena.daily();
      if (!$('dailyBoard')) return;
      const r = applyUci(p[1], p[2].split(' ')[0]);
      const side = r.fen.split(' ')[1];
      H.dboard = new Board($('dailyBoard'));
      H.dboard.set(r.fen, { orientation: side, movable: null, last: { from: p[2].slice(0, 2), to: p[2].slice(2, 4) }, quiet: true });
      $('dRate').textContent = 'Niveau ' + p[3];
      $('dTxt').innerHTML = `${side === 'w' ? 'Les <b>Blancs</b>' : 'Les <b>Noirs</b>'} jouent et gagnent. Un nouveau problème chaque jour, choisi à ton niveau.`;
      $('dGo').disabled = false;
      $('dGo').onclick = () => ctx.puzzle(p);
    } catch { if ($('dTxt')) $('dTxt').textContent = 'Le problème du jour n\'a pas pu être chargé.'; }
  }

  return { enter: render, leave: stopDemo };
}
