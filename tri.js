/* ════════════════════════════════════════════════════════════════════
   TABLE DE TRI — oui / non sur de longues playlists
   Les choix sont gardés dans ce navigateur (localStorage).
   Un morceau déjà trié (dans n'importe quelle playlist) ou déjà présent
   sur le site n'est jamais reproposé.
   Chaque morceau peut recevoir un commentaire, un coup de cœur et trois
   réglages de ressenti : tout part avec les « oui » vers data.js.
   Les « oui » s'exportent en texte à coller à Claude, ou directement au
   format data.js.
   ════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const CLE = 'md-tri-v1';
const charger = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) { return {}; } };
let alerteMemoire = false;
// synchro automatique (voir en bas du fichier)
const SYNC = 'md-tri-sync';
let sync = (() => { try { return JSON.parse(localStorage.getItem(SYNC) || 'null'); } catch (e) { return null; } })();
let syncEnCours = false, syncMinuterie = null, syncDerniere = 0;

// filet de sécurité : une copie de secours, jamais écrasée par une progression vide,
// et un onglet resté ouvert ailleurs n'a plus le droit d'écraser ce qu'un autre onglet vient d'enregistrer
const SECOURS = 'md-tri-secours';
let muet = false;
// chaque enregistrement porte un numéro : un onglet qui n'a pas vu le dernier numéro est un vieil onglet,
// il n'écrit plus rien (c'est ce qui effaçait des playlists : un onglet resté ouvert réenregistrait son ancienne version)
const REV = 'md-tri-rev';
const revStockee = () => { try { return +localStorage.getItem(REV) || 0; } catch (e) { return 0; } };
let revConnue = revStockee();
const sauver = () => {
  if (muet) return;
  if (revStockee() > revConnue) {
    muet = true;
    toast('Cette page est en retard sur un autre onglet : elle se recharge.');
    setTimeout(() => location.reload(), 1200);
    return;
  }
  try {
    const txt = JSON.stringify(T);
    if (txt === localStorage.getItem(CLE)) return; // rien n'a changé : on n'écrit pas (et on ne réveille pas les autres onglets)
    revConnue = revStockee() + 1;
    localStorage.setItem(REV, revConnue);
    planifierSynchro();
    localStorage.setItem(CLE, txt);
    if (Object.keys(T.listes || {}).length) localStorage.setItem(SECOURS, txt);
  }
  catch (e) { if (!alerteMemoire) { alerteMemoire = true; toast('Mémoire du navigateur pleine : télécharge une sauvegarde.'); } }
};
// un onglet qu'on retrouve après l'avoir quitté se remet à jour tout seul s'il est en retard
const rattraper = () => { if (!muet && revStockee() > revConnue) { muet = true; location.reload(); } };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rattraper(); });
addEventListener('pageshow', e => { if (e.persisted) rattraper(); });
const T = charger();
let restaureAuto = false;
if (!T.listes || !Object.keys(T.listes).length) {
  try {
    const sec = JSON.parse(localStorage.getItem(SECOURS) || 'null');
    if (sec && sec.listes && Object.keys(sec.listes).length) { Object.assign(T, sec); restaureAuto = true; }
  } catch (e) {}
}
T.listes = T.listes || {};
T.active = T.active || null;
T.notes = T.notes || {};        // commentaire par morceau (identifiant YouTube)
T.coeurs = T.coeurs || {};      // coups de cœur
T.ressentis = T.ressentis || {};// énergie / étrange / danse, quand tu les as réglés
T.tard = T.tard || {};
T.reecouter = T.reecouter || {}; // « à réécouter » : ta liste perso, en plus du oui ou du non          // « oui, mais commentaire plus tard »
T.jours = T.jours || {};
T.notesQuand = T.notesQuand || {};
T.quand = T.quand || {}; T.effaces = T.effaces || {}; // quand chaque commentaire a été touché : en cas de conflit entre appareils, le plus récent gagne        // nombre de morceaux jugés par jour
T.objectif = T.objectif || 30;
T.duree = T.duree || { ms: 0, n: 0 }; // temps moyen passé par morceau
const L = () => T.listes[T.active];
const SITE = 'site';
const MIX = 'mix'; // le mode Random : toutes les playlists mélangées
const SOURCES = () => Object.entries(T.listes).filter(([k]) => k !== SITE && k !== MIX);
const TAILLE_MANCHE = 10;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9぀-ヿ一-龯]+/g, '');
const vibre = n => { try { navigator.vibrate && navigator.vibrate(n); } catch (e) {} };
const JUGE = v => v === 'oui' || v === 'non' || v === 'passe'; // un vrai jugement (pas « déjà vu »)

/* ─────────── thème clair / sombre ─────────── */
function majTheme() {
  const sombre = document.documentElement.dataset.theme === 'sombre';
  $('#theme').textContent = sombre ? 'Mode clair' : 'Mode sombre';
  document.querySelector('meta[name="theme-color"]').setAttribute('content', sombre ? '#141418' : '#dedcd8');
}
$('#theme').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'sombre' ? 'clair' : 'sombre';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('md-tri-theme', t); } catch (e) {}
  majTheme();
});
majTheme();

/* ─────────── ce qui est déjà connu ─────────── */
const MORC = typeof MORCEAUX !== 'undefined' ? MORCEAUX : [];
const idDe = lien => { const r = (lien || '').match(/[?&]v=([\w-]{11})/) || (lien || '').match(/youtu\.be\/([\w-]{11})/); return r && r[1]; };
// morceaux déjà présents sur le site, et le texte qu'ils ont déjà
// (les versions de secours comptent aussi, et les morceaux retirés exprès ne reviennent pas)
const DEJA = new Set(MORC.map(m => idDe(m.lien)).filter(Boolean));
const NOTE_SITE = {};
MORC.forEach(m => {
  const id = idDe(m.lien); if (id) NOTE_SITE[id] = (m.note || '').trim();
  const s = m.secours && idDe(m.secours.lien); if (s) { DEJA.add(s); NOTE_SITE[s] = (m.secours.note || '').trim(); }
});
const RETIRES_IDS = new Set((typeof RETIRES !== 'undefined' ? RETIRES : []).map(idDe).filter(Boolean));
const traite = id => DEJA.has(id) || RETIRES_IDS.has(id);
// le site fait foi : quand Claude a repris (et parfois corrigé) tes commentaires, la table de tri s'aligne dessus.
// L'ancien texte est gardé de côté (T.notesAvant), au cas où.
(() => {
  const premier = !T.siteVu, vu = T.siteVu || {};
  const plat = x => String(x || '').replace(/\s+/g, ' ').trim();
  for (const [id, n] of Object.entries(NOTE_SITE)) {
    if (!premier && vu[id] === n) continue;
    if (T.notes[id] !== undefined && plat(T.notes[id]) !== plat(n)) { T.notesAvant = T.notesAvant || {}; T.notesAvant[id] = T.notes[id]; }
    delete T.notes[id];
    if (plat(n)) delete T.tard[id];
  }
  T.siteVu = Object.assign({}, NOTE_SITE);
  sauver();
})();
// tout ce qui a déjà reçu un oui ou un non, toutes playlists confondues
// (plus ce qui a été trié sur l'autre appareil avant la synchro : tri-faits.js, mis à jour par Claude)
const FAITS = typeof DEJA_TRIES !== 'undefined' ? DEJA_TRIES : {};
const LETTRE = { o: 'oui', n: 'non', p: 'passe' };
function dejaTries() {
  const g = {};
  for (const [, l] of SOURCES()) {
    for (const [id, d] of Object.entries(l.decisions || {})) if (d === 'oui' || d === 'non' || d === 'passe') g[id] = g[id] === 'oui' || g[id] === 'non' ? g[id] : d;
  }
  for (const [id, c] of Object.entries(FAITS)) if (!g[id] && LETTRE[c]) g[id] = LETTRE[c];
  return g;
}
// un même morceau arrive souvent par plusieurs vidéos (clip, audio, live, chaîne « Topic »…) :
// on le reconnaît aussi à son artiste principal et à son titre, pour ne jamais le juger deux fois
function cleMorceau(artiste, titre) {
  const a = norm(String(artiste || '').replace(/\s*-\s*topic$/i, '').split(/\s+(?:feat\.?|ft\.?|featuring|&|x|with|et)\s+|,/i)[0]);
  const t = norm(String(titre || '').replace(/\s*[([].*?[)\]]/g, ' ').replace(/\s+(?:feat|ft)\.?\s.*$/i, ''));
  return a && t ? a + '|' + t : null;
}
const CLES_SITE = new Set(MORC.map(m => cleMorceau(m.artiste, m.titre)).filter(Boolean));
const CLES_FAITES = new Set(typeof CLES_TRIEES !== 'undefined' ? CLES_TRIEES : []);
function infosCle(id) {
  for (const [, l] of Object.entries(T.listes)) { const i = l.infos && l.infos[id]; if (i && i.titre) return i; }
  return null;
}
const cleDe = id => { const i = infosCle(id); return i ? cleMorceau(i.artiste, i.titre) : null; };
// les morceaux déjà jugés, reconnus par leur nom (quelle que soit la vidéo)
function clesJugees(vus) {
  const c = new Set(CLES_FAITES);
  for (const id of Object.keys(vus)) { const k = cleDe(id); if (k) c.add(k); }
  return c;
}

let toastMin = null;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('visible'); clearTimeout(toastMin); toastMin = setTimeout(() => el.classList.remove('visible'), 2800); }

/* ─────────── lecteur ─────────── */
let R = { actif: false }; // le mode révision (rempli plus bas)
// deux lecteurs : pendant qu'on écoute un morceau, le suivant se charge en silence dans l'autre
let reserve = null, prevu = null, reservePrete = false;
let sansPrechargement = (() => { try { return localStorage.getItem('md-tri-sans-prechargement') === '1'; } catch (e) { return false; } })();
let lecteur = null, pret = false, attenteCue = null, dernierCue = null, courant = null, saut = false, debutFiche = 0;
window.onYouTubeIframeAPIReady = () => {
  lecteur = creerLecteur('yt');
  if (!sansPrechargement) { reserve = creerLecteur('yt2'); try { reserve.getIframe().classList.add('reserve'); } catch (e) {} }
};
function creerLecteur(el) {
  return new YT.Player(el, {
    width: '100%', height: '100%',
    playerVars: { playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin.startsWith('http') ? location.origin : undefined },
    events: {
      onReady: e => {
        if (e.target === reserve) { try { e.target.mute(); } catch (er) {} return; }
        pret = true; $('#bouton-charger').disabled = false; $('#bouton-charger').textContent = 'Charger';
      },
      onStateChange: e => {
        // le lecteur de réserve : dès que le morceau suivant démarre (muet), on le met en pause, prêt à partir
        if (e.target !== lecteur) {
          if (e.data === YT.PlayerState.PLAYING && !reservePrete) { reservePrete = true; try { e.target.pauseVideo(); } catch (er) {} }
          return;
        }
        if (e.data === YT.PlayerState.CUED && attenteCue) { const f = attenteCue; attenteCue = null; f(); }
        if (e.data === YT.PlayerState.PLAYING) { lireInfos(); $('#t-lecture').textContent = 'Pause'; }
        if (e.data === YT.PlayerState.PAUSED) $('#t-lecture').textContent = 'Lecture';
        if (e.data === YT.PlayerState.ENDED) { $('#t-lecture').textContent = 'Relancer'; if (R.actif && $('#rv-auto').checked) revisionSuivant(); }
      },
      onError: e => {
        if (e.target !== lecteur) { prevu = null; return; }
        if (!courant) return;
        const l = L();
        l.infos[courant] = Object.assign(l.infos[courant] || {}, { refus: true });
        sauver(); afficherFiche();
      }
    }
  });
}
function precharger(pour) {
  if (sansPrechargement || !reserve || R.actif || courant !== pour || !L()) return;
  const id = prochain(courant);
  if (!id || id === prevu) return;
  prevu = id; reservePrete = false;
  try { reserve.mute(); reserve.loadVideoById({ videoId: id, startSeconds: debut() }); } catch (e) { prevu = null; }
}
function basculer(id) {
  const ancien = lecteur;
  lecteur = reserve; reserve = ancien;
  try { lecteur.getIframe().classList.remove('reserve'); reserve.getIframe().classList.add('reserve'); } catch (e) {}
  try { reserve.stopVideo(); reserve.mute(); } catch (e) {}
  try { lecteur.unMute(); if (!reservePrete) lecteur.seekTo(debut(), true); lecteur.playVideo(); } catch (e) {}
  // si l'appareil refuse de lancer le son dans le second lecteur (certains iPhone), on revient au fonctionnement d'avant, pour de bon
  const v = lecteur;
  setTimeout(() => {
    if (lecteur !== v || courant !== id) return;
    let ok = false;
    try { ok = v.getPlayerState() === YT.PlayerState.PLAYING && !v.isMuted(); } catch (e) {}
    if (ok) return;
    sansPrechargement = true;
    try { localStorage.setItem('md-tri-sans-prechargement', '1'); } catch (e) {}
    lecteur = reserve; reserve = v;
    try { lecteur.getIframe().classList.remove('reserve'); v.getIframe().classList.add('reserve'); v.stopVideo(); } catch (e) {}
    lecteur.loadVideoById({ videoId: id, startSeconds: debut() });
  }, 2500);
}
const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);

function analyser(data) {
  const brut = data.title || '';
  const auteurBrut = data.author || '';
  const nettoie = x => x.replace(/\s*[\(\[][^\)\]]*(official|officiel|clip|audio|video|vidéo|lyric|visuali[sz]er|music video|hd|4k)[^\)\]]*[\)\]]/ig, '').trim();
  const topic = /\s-\sTopic$/i.test(auteurBrut);
  const auteur = auteurBrut.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  if (!topic && brut.includes(' - ')) {
    const [a, ...r] = brut.split(' - ');
    return { artiste: a.trim(), titre: nettoie(r.join(' - ')) };
  }
  return { artiste: auteur, titre: nettoie(brut) };
}
// la vidéo vient-elle d'une chaîne officielle ? (c'est ce qui garantit que l'artiste est payé)
function statutChaine(chaine, artiste) {
  if (!chaine) return null;
  if (/\s-\sTopic$/i.test(chaine)) return { ok: true, texte: 'Version officielle (fournie par le label à YouTube Music)' };
  if (/vevo$/i.test(chaine)) return { ok: true, texte: `Chaîne officielle (${chaine})` };
  const a = norm(chaine), b = norm(String(artiste || '').split(/\s+(?:feat\.?|ft\.?|&|x)\s+|,/i)[0]);
  if (a && b && (a.includes(b) || b.includes(a))) return { ok: true, texte: `Chaîne de l'artiste (${chaine})` };
  return { ok: false, texte: `Mise en ligne par « ${chaine} » : peut-être pas officielle, cherche la version de l'artiste ou du label` };
}
// un titre « clean », « radio edit » ou « edited » : on veut la version explicite, non censurée
const versionPropre = i => { const t = (i && (i.brut || i.titre)) || ''; return /(clean|radio edit|censored|edited)/i.test(t) && !/(unclean|uncensored|dirty|explicit|not clean)/i.test(t); };
// commandes de l'écran verrouillé et du centre de contrôle : pause, début du morceau, morceau suivant
function majMediaSession(i) {
  if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: (i && i.titre) || 'Table de tri', artist: (i && i.artiste) || '', album: 'Music Discovery' });
    navigator.mediaSession.setActionHandler('play', () => { try { lecteur.playVideo(); } catch (e) {} });
    navigator.mediaSession.setActionHandler('pause', () => { try { lecteur.pauseVideo(); } catch (e) {} });
    navigator.mediaSession.setActionHandler('previoustrack', pullUp);
    navigator.mediaSession.setActionHandler('seekbackward', () => { try { lecteur.seekTo(Math.max(0, lecteur.getCurrentTime() - 10), true); } catch (e) {} });
    navigator.mediaSession.setActionHandler('seekforward', () => { try { lecteur.seekTo(lecteur.getCurrentTime() + 30, true); } catch (e) {} });
  } catch (e) {}
}
// si on quitte la page en pleine écoute, on relance : certains navigateurs coupent le son à tort
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !lecteur || !courant) return;
  const avant = (() => { try { return lecteur.getPlayerState(); } catch (e) { return null; } })();
  if (avant !== 1) return;
  [400, 1500].forEach(ms => setTimeout(() => { try { if (document.hidden && lecteur.getPlayerState() === 2) lecteur.playVideo(); } catch (e) {} }, ms));
});
function lireInfos() {
  if (!courant || !lecteur.getVideoData) return;
  const d = lecteur.getVideoData();
  if (!d || d.video_id !== courant || !d.title) return;
  const l = L();
  const i = l.infos[courant] = l.infos[courant] || {};
  // pour les morceaux du site, on garde le titre et l'artiste de data.js
  if (T.active !== SITE) Object.assign(i, analyser(d));
  i.brut = d.title;
  i.chaine = d.author || '';
  const st = statutChaine(i.chaine, i.artiste);
  i.officiel = st ? st.ok : null;
  sauver(); afficherFiche();
}

/* ─────────── charger une liste ─────────── */
function lireEntree(texte) {
  const liste = texte.match(/[?&]list=([\w-]+)/);
  if (liste) return { cle: 'pl:' + liste[1], list: liste[1], ids: [] };
  const ids = [...texte.matchAll(/(?:[?&]v=|youtu\.be\/)([\w-]{11})/g)].map(m => m[1]);
  if (ids.length) return { cle: 'ids:' + ids.slice(0, 3).join(','), list: null, ids: [...new Set(ids)] };
  return null;
}
// plusieurs playlists d'un coup : « Nom : lien » ou le nom sur la ligne d'avant, un lien par playlist
function lireListes(texte) {
  const out = [], vus = new Set();
  let nom = '';
  for (const brut of texte.split(/\r?\n/)) {
    const ligne = brut.trim();
    if (!ligne) continue;
    const m = ligne.match(/[?&]list=([\w-]+)/);
    if (!m) { if (!/^https?:/i.test(ligne)) nom = ligne.replace(/[:\-–—\s]+$/, ''); continue; }
    if (!vus.has(m[1])) {
      vus.add(m[1]);
      const devant = ligne.slice(0, Math.max(0, ligne.search(/https?:/))).replace(/[:\-–—\s]+$/, '').trim();
      out.push({ cle: 'pl:' + m[1], list: m[1], nom: devant || nom });
    }
    nom = '';
  }
  return out;
}
function cuePlaylist(list, index) {
  return new Promise(res => {
    // si le lecteur est déjà « prêt », YouTube ne prévient pas toujours : on vérifie aussi nous-mêmes
    // quand on enchaîne plusieurs playlists, le lecteur garde un moment la précédente en mémoire :
    // on n'accepte qu'une liste différente de celle d'avant (sauf si on relit la même playlist)
    let avant = '';
    try { avant = (lecteur.getPlaylist() || []).join(','); } catch (e) {}
    const meme = dernierCue === list;
    const neuve = pl => pl && pl.length && (meme || pl.join(',') !== avant);
    let fini = false;
    const finir = v => { if (fini) return; fini = true; clearTimeout(minuterie); clearInterval(sonde); attenteCue = null; if (v && v.length) dernierCue = list; res(v); };
    const minuterie = setTimeout(() => finir(null), 12000);
    const sonde = setInterval(() => {
      try { const pl = lecteur.getPlaylist(); if (neuve(pl) && lecteur.getPlaylistIndex() === index) finir(pl); } catch (e) {}
    }, 400);
    const surCue = () => { let pl = null; try { pl = lecteur.getPlaylist(); } catch (e) {} if (neuve(pl)) finir(pl); else if (!fini) attenteCue = surCue; };
    attenteCue = surCue;
    try { lecteur.stopVideo(); } catch (e) {}
    lecteur.cuePlaylist({ list, listType: 'playlist', index });
  });
}
function fusionner(l, ids) {
  const avant = l.ids.length;
  ids.forEach(id => { if (!l.ids.includes(id)) l.ids.push(id); });
  return l.ids.length - avant;
}
// Invidious découpe une playlist en pages de 200 qui se chevauchent : la page N commence vers (N-1)×100-50
const MIROIRS = ['https://inv.nadeko.net'];
async function suiteParMiroir(l) {
  const page = Math.floor((l.ids.length + 50) / 100) + 1;
  for (const hote of MIROIRS) {
    try {
      const c = new AbortController(); const m = setTimeout(() => c.abort(), 12000);
      const r = await fetch(`${hote}/api/v1/playlists/${encodeURIComponent(l.list)}?page=${page}`, { signal: c.signal });
      clearTimeout(m);
      if (!r.ok) continue;
      const j = await r.json();
      const videos = (j.videos || []).filter(v => v && /^[\w-]{11}$/.test(v.videoId)).sort((a, b) => a.index - b.index);
      if (!videos.length) continue;
      const avant = l.ids.length;
      videos.forEach(v => {
        if (l.ids.includes(v.videoId)) return;
        l.ids.push(v.videoId);
        // on a déjà le titre et la chaîne : la fiche s'affiche tout de suite
        if (!l.infos[v.videoId]) l.infos[v.videoId] = Object.assign(analyser({ title: v.title, author: v.author }), { brut: v.title, chaine: v.author || '' });
      });
      if (j.videoCount) l.total = j.videoCount;
      if (j.videoCount && l.ids.length >= j.videoCount) l.complet = true;
      return l.ids.length - avant;
    } catch (e) {}
  }
  return 0;
}
// certaines playlists (publiques pourtant) ne passent pas par le lecteur intégré de YouTube : on les lit par le miroir
async function secoursMiroir(l) {
  for (let k = 0; k < 40 && !l.complet; k++) { if (!(await suiteParMiroir(l))) break; }
  return l.ids.length;
}
// en ordre aléatoire, on charge toute la playlist en fond : le hasard porte sur l'ensemble, pas sur les 200 premiers
let chargementFond = false;
async function chargerTout() {
  const l = L();
  if (chargementFond || !l || !l.list || l.complet || l.ids.length < 199 || !$('#opt-hasard').checked) return;
  chargementFond = true;
  try {
    for (let k = 0; k < 40 && !l.complet; k++) { if (!(await suiteParMiroir(l))) break; sauver(); }
    if (courant) { afficherFiche(); majCompteurs(); }
  } finally { chargementFond = false; }
}
// le lecteur YouTube ne donne que 200 morceaux à la fois : on lui redemande la suite à partir du dernier
async function chargerSuite() {
  const l = L();
  if (!l.list || l.complet) return false;
  let ajoutes = 0;
  if (l.ids.length < 199) {
    const nouveaux = await cuePlaylist(l.list, 0);
    if (nouveaux) ajoutes = fusionner(l, nouveaux);
  } else {
    // le lecteur YouTube s'arrête net à 200 : on demande la suite à Invidious, un miroir public de YouTube
    $('#position').textContent = 'Je charge la suite de la playlist…';
    ajoutes = await suiteParMiroir(l);
  }
  // pile 200 et rien de plus : YouTube bloque sans doute. On ne déclare pas la playlist finie, on explique quoi faire
  l.bloquee = !ajoutes && l.ids.length >= 199 && !l.complet;
  if (!ajoutes && !l.bloquee) l.complet = true;
  sauver();
  return ajoutes > 0;
}
async function demarrerPlusieurs(listes) {
  T.derniere = $('#entree').value.trim();
  let ok = 0, rate = [];
  for (let k = 0; k < listes.length; k++) {
    const e = listes[k];
    $('#bouton-charger').textContent = `Chargement ${k + 1}/${listes.length}…`;
    const existait = !!T.listes[e.cle];
    if (!existait) T.listes[e.cle] = { nom: e.nom || '', list: e.list, ids: [], infos: {}, decisions: {}, historique: [], complet: false, cree: Date.now() };
    else if (e.nom && !T.listes[e.cle].nom) T.listes[e.cle].nom = e.nom;
    const l = T.listes[e.cle];
    const ids = await cuePlaylist(e.list, 0);
    if (ids && ids.length) {
      fusionner(l, ids);
      if (ids.length >= 199) l.complet = false; else l.complet = true;
    } else if (!(await secoursMiroir(l))) {
      if (!existait) delete T.listes[e.cle];
      rate.push(e.nom || e.list);
      continue;
    }
    ok++;
    if (!T.active || !T.listes[T.active] || T.active === SITE) T.active = e.cle;
    sauver();
  }
  $('#bouton-charger').textContent = 'Charger';
  if (!ok) { toast('Aucune de ces playlists n\'a pu être chargée (privées ou introuvables ?).'); return; }
  const premiere = listes.find(e => T.listes[e.cle]);
  T.active = premiere.cle; sauver();
  toast(`${ok} playlist${ok > 1 ? 's' : ''} chargée${ok > 1 ? 's' : ''}${rate.length ? ` · ratée${rate.length > 1 ? 's' : ''} : ${rate.join(', ')}` : ''}.`);
  ouvrirTable();
}
async function demarrer() {
  if (estCode($('#entree').value)) { if (await appliquerCode($('#entree').value)) $('#entree').value = T.derniere || ''; return; }
  const plusieurs = lireListes($('#entree').value);
  if (plusieurs.length > 1) return demarrerPlusieurs(plusieurs);
  const e = lireEntree($('#entree').value);
  if (!e) { toast('Je ne trouve pas de lien de playlist ou de morceau YouTube.'); return; }
  T.derniere = $('#entree').value.trim(); // la playlist de tous les jours : elle sera déjà là la prochaine fois
  const existait = !!T.listes[e.cle];
  if (!existait) T.listes[e.cle] = { nom: '', list: e.list, ids: [], infos: {}, decisions: {}, historique: [], complet: !e.list, cree: Date.now() };
  T.active = e.cle;
  const l = L();
  if (!e.list) fusionner(l, e.ids);
  sauver();
  $('#bouton-charger').textContent = 'Chargement…';
  if (e.list) {
    // on relit toujours la playlist : si tu y as ajouté des morceaux, ils arrivent à la suite
    let ids = await cuePlaylist(e.list, 0);
    if ((!ids || !ids.length) && !existait && await secoursMiroir(l)) ids = l.ids.slice();
    if (!ids || !ids.length) {
      $('#bouton-charger').textContent = 'Charger';
      if (!existait) {
        delete T.listes[e.cle]; T.active = null; sauver();
        toast('Playlist introuvable ou privée. Vérifie qu\'elle est publique ou « non répertoriée ».');
        return;
      }
      toast('Impossible de relire la playlist pour l\'instant : je reprends avec ce que j\'avais.');
    } else {
      const ajoutes = fusionner(l, ids);
      if (ids.length >= 199) l.complet = false;
      else if (!existait) l.complet = true;
      if (existait) toast(ajoutes ? `Playlist reprise : ${ajoutes} nouveau${ajoutes > 1 ? 'x' : ''} morceau${ajoutes > 1 ? 'x' : ''}.` : 'Playlist reprise là où tu t\'étais arrêté.');
    }
    sauver();
  }
  $('#bouton-charger').textContent = 'Charger';
  ouvrirTable();
}
// pendant le tri, le formulaire de chargement se replie : le morceau reste en haut de l'écran
function replierCharger(oui) { if (!oui && !courant) $('#progres').hidden = true; $('#charger').hidden = oui; $('#ouvrir-charger').hidden = false; document.body.classList.toggle('en-tri', oui); }
$('#ouvrir-charger').addEventListener('click', () => { const h = $('#charger').hidden; $('#charger').hidden = !h; if (h) { rendreListes(); $('#charger').scrollIntoView({ behavior: 'smooth' }); } });
// Random : ce qui reste à trier dans toutes tes playlists, mélangé. Ce qui y est jugé l'est aussi dans ses playlists d'origine.
function construireMix() {
  const m = T.listes[MIX] = T.listes[MIX] || { nom: 'Random', list: null, ids: [], infos: {}, decisions: {}, historique: [], complet: true, cree: Date.now() };
  const vus = dejaTries(), garde = new Set(m.ids.filter(id => m.decisions[id] && m.decisions[id] !== 'vu'));
  const neufs = [];
  for (const [, l] of SOURCES()) for (const id of l.ids) {
    if (garde.has(id) || neufs.includes(id) || l.decisions[id] || vus[id] || traite(id)) continue;
    neufs.push(id);
    if (l.infos[id] && !m.infos[id]) m.infos[id] = l.infos[id];
  }
  for (let i = neufs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [neufs[i], neufs[j]] = [neufs[j], neufs[i]]; }
  m.ids = [...m.ids.filter(id => garde.has(id)), ...neufs];
  Object.keys(m.decisions).forEach(id => { if (!garde.has(id)) delete m.decisions[id]; });
  m.complet = true;
  return m;
}
// une décision prise dans Random (ou son annulation) vaut aussi dans chaque playlist qui contient le morceau
function horodater(k, id, efface) {
  const cle = k + '|' + id, t = Date.now();
  T.quand[cle] = t;
  if (efface) T.effaces[cle] = t; else delete T.effaces[cle];
}
function refleter(id, v, avant) {
  const autres = {};
  for (const [k, l] of SOURCES()) {
    if (!l.ids.includes(id)) continue;
    if (avant) { if (avant[k]) l.decisions[id] = avant[k]; else delete l.decisions[id]; horodater(k, id, !avant[k]); continue; }
    autres[k] = l.decisions[id] || null;
    l.decisions[id] = v; horodater(k, id);
    const inf = T.listes[MIX].infos[id];
    if (inf && !l.infos[id]) l.infos[id] = inf;
  }
  return autres;
}
function ouvrirTable() {
  if (T.active === MIX) construireMix();
  document.body.classList.toggle('mode-mix', T.active === MIX);
  replierCharger(true);
  $('#table').hidden = false;
  $('#bilan').hidden = true;
  $('#compteurs').hidden = false;
  rendreListes();
  suivant();
  chargerTout();
}

/* ─────────── le tri ─────────── */
function prochain(sauf) {
  const l = L();
  const vus = T.active === SITE ? {} : dejaTries();
  const cles = T.active === SITE ? null : clesJugees(vus);
  const restants = [];
  for (const id of l.ids) {
    if (l.decisions[id]) continue;
    const k = cles ? cleDe(id) : null;
    if (T.active === MIX) { if (traite(id) || vus[id] || (k && (CLES_SITE.has(k) || cles.has(k)))) continue; }
    else if (T.active !== SITE) {
      if (traite(id) || (k && CLES_SITE.has(k))) { l.decisions[id] = 'deja'; continue; }
      if (vus[id] || (k && cles.has(k))) { l.decisions[id] = 'vu'; continue; }
    }
    if (id !== sauf) restants.push(id);
  }
  if (!restants.length) return null;
  if (!sauf && prevu && restants.includes(prevu)) return prevu;
  // ordre aléatoire : pour ne pas juger un morceau selon ceux qui l'entourent dans la playlist
  return $('#opt-hasard').checked ? restants[Math.floor(Math.random() * restants.length)] : restants[0];
}
const debut = () => $('#opt-intro').checked ? 40 : 0;
async function suivant() {
  let id = prochain();
  if (!id && await chargerSuite()) id = prochain();
  sauver();
  if (!id) return terminer();
  $('#fin').hidden = true;
  $('#bilan').hidden = true;
  $('#table').hidden = false;
  saut = false;
  ouvrirMorceau(id);
}
// chaque morceau a sa couleur, toujours la même pour lui (sans jaune) ; la palette et ce choix se règlent dans Réglages
const TONS = ['#ff5c93', '#ff9a3d', '#5ff0c4', '#c9a8ff', '#7fd9ff', '#ff7a6b', '#a6ff8a', '#ffb8e0'];
const BASE_FIXE = '#c9a8ff';
const COULEURS = (() => { try { return Object.assign({ palette: 'petillant', parMorceau: true }, JSON.parse(localStorage.getItem('md-tri-couleurs') || '{}')); } catch (e) { return { palette: 'petillant', parMorceau: true }; } })();
let baseMorceau = BASE_FIXE;
function appliquerCouleurs() {
  const r = document.documentElement;
  r.dataset.palette = COULEURS.palette;
  r.style.setProperty('--base', COULEURS.parMorceau ? baseMorceau : BASE_FIXE);
  requestAnimationFrame(() => { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', getComputedStyle(r).backgroundColor); });
  document.querySelectorAll('.choix-palette').forEach(b => b.setAttribute('aria-pressed', b.dataset.palette === COULEURS.palette));
  $('#par-morceau').checked = COULEURS.parMorceau;
  try { localStorage.setItem('md-tri-couleurs', JSON.stringify(COULEURS)); } catch (e) {}
}
function teinter(id) {
  let n = 0; for (const c of String(id || '')) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  baseMorceau = TONS[n % TONS.length];
  appliquerCouleurs();
}
$('#ouvrir-reglages').addEventListener('click', () => {
  const p = $('#reglages'); p.hidden = !p.hidden;
  $('#ouvrir-reglages').setAttribute('aria-expanded', !p.hidden);
  if (!p.hidden) p.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});
document.querySelectorAll('.choix-palette').forEach(b => b.addEventListener('click', () => { COULEURS.palette = b.dataset.palette; appliquerCouleurs(); }));
$('#par-morceau').addEventListener('change', e => { COULEURS.parMorceau = e.target.checked; appliquerCouleurs(); });
appliquerCouleurs();
function ouvrirMorceau(id) {
  courant = id;
  teinter(id);
  debutFiche = Date.now();
  if (id === prevu && reserve && !sansPrechargement && !R.actif) basculer(id);
  else lecteur.loadVideoById({ videoId: id, startSeconds: debut() });
  prevu = null;
  afficherFiche(true);
  majCompteurs();
  // on remonte en haut de la table pour le morceau suivant (titre et lecteur visibles d'un coup)
  if (!document.body.classList.contains('ecrit')) { const t = $('#table').getBoundingClientRect().top + scrollY - 12; if (scrollY > t + 40) scrollTo({ top: t, behavior: 'smooth' }); }
  setTimeout(() => precharger(id), 1200);
}
// aller voir un morceau précis (frise, revue, bilan) : on peut changer d'avis
function aller(id) {
  if (!L() || !L().ids.includes(id)) return;
  fermerRevue();
  replierCharger(true);
  $('#fin').hidden = true; $('#bilan').hidden = true; $('#table').hidden = false;
  $('#compteurs').hidden = false;
  saut = true;
  ouvrirMorceau(id);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
const infosDe = id => { for (const l of [L(), ...Object.values(T.listes)]) if (l && l.infos && l.infos[id]) return l.infos[id]; return {}; };
const nomDe = id => { const i = infosDe(id); return { titre: i.titre || i.brut || id, artiste: i.artiste || '' }; };

function afficherFiche(nouveau) {
  const l = L();
  const i = (l.infos[courant] || {});
  const total = l.ids.length;
  const jugesN = l.ids.filter(x => JUGE(l.decisions[x])).length;
  const rang = saut ? l.ids.indexOf(courant) + 1 : Math.min(l.ids.filter(x => l.decisions[x]).length + 1, total);
  $('#position').textContent = `${rang} sur ${total}${l.complet ? '' : '+'}`;
  const actuel = l.decisions[courant];
  $('#choix-actuel').hidden = !JUGE(actuel);
  $('#choix-actuel').textContent = actuel === 'oui' ? 'Ton choix : oui' : actuel === 'non' ? 'Ton choix : non' : 'À revoir';
  $('#titre').textContent = i.titre || 'Chargement du titre…';
  $('#artiste').textContent = i.artiste || '';
  const st = statutChaine(i.chaine, i.artiste);
  $('#chaine').hidden = !st;
  if (st) { $('#chaine').textContent = st.texte; $('#chaine').className = 'chaine ' + (st.ok ? 'ok' : 'doute'); }
  $('#deja').hidden = !DEJA.has(courant);
  $('#refus').hidden = !i.refus;
  $('#propre').hidden = !versionPropre(i);
  $('#lien-yt').href = `https://www.youtube.com/watch?v=${courant}`;
  $('#lien-ytm').href = `https://music.youtube.com/watch?v=${courant}`;
  majMediaSession(i);
  if (nouveau) {
    const c = $('#carte'); c.classList.remove('entre'); void c.offsetWidth; c.classList.add('entre');
    majMot();
  }
  majManche(jugesN);
  rendreFrise();
}
// les n derniers morceaux jugés, du plus ancien au plus récent
function dernierJuges(l, n) {
  const ids = (l.historique || []).map(h => typeof h === 'string' ? h : h.id);
  return ids.filter((id, k) => JUGE(l.decisions[id]) && ids.lastIndexOf(id) === k).slice(-n);
}
// la manche : dix jugements, puis un bilan
function majManche(juges) {
  const l = L();
  const dans = juges % TAILLE_MANCHE;
  const derniers = dernierJuges(l, dans);
  const segs = [];
  for (let k = 0; k < TAILLE_MANCHE; k++) {
    const id = dans ? derniers[k] : null;
    segs.push(`<i class="${k < dans && id ? l.decisions[id] : k === dans ? 'ici' : ''}"></i>`);
  }
  $('#manche').innerHTML = segs.join('');
}

/* ─────────── commentaire, coup de cœur, ressenti ─────────── */
let saveNote = null;
function majMot() {
  const n = $('#note');
  n.value = T.notes[courant] !== undefined ? T.notes[courant] : (NOTE_SITE[courant] || '');
  ajusterNote();
  majCoeur();
  const r = T.ressentis[courant];
  document.querySelectorAll('#ressenti input[data-r]').forEach(inp => {
    inp.value = r ? r[inp.dataset.r] : 5;
    inp.classList.toggle('regle', !!r);
    inp.nextElementSibling.textContent = r ? r[inp.dataset.r] : '·';
  });
}
function ajusterNote() { const n = $('#note'); n.style.height = 'auto'; n.style.height = Math.min(220, Math.max(64, n.scrollHeight + 2)) + 'px'; }
function majReecoute() {
  const on = !!(courant && T.reecouter[courant]);
  $('#reecoute').setAttribute('aria-pressed', on);
  $('#reecoute').textContent = (on ? '♫ Dans ma liste' : '♫ À réécouter');
}
function basculerReecoute() {
  if (!courant) return;
  if (T.reecouter[courant]) delete T.reecouter[courant]; else { T.reecouter[courant] = true; vibre(8); }
  sauver(); majReecoute(); if (L()) rendreExport();
}
// ta liste à réécouter s'ouvre sur YouTube comme une playlist (50 morceaux par lien, la limite de YouTube)
function liensReecoute() {
  const ids = Object.keys(T.reecouter);
  const liens = [];
  for (let k = 0; k < ids.length; k += 50) liens.push('https://www.youtube.com/watch_videos?video_ids=' + ids.slice(k, k + 50).join(','));
  return liens;
}
function ouvrirReecoute() {
  const liens = liensReecoute();
  if (!liens.length) return toast('Ta liste à réécouter est vide : touche « ♫ À réécouter » sur un morceau.');
  window.open(liens[0], '_blank', 'noopener');
  if (liens.length > 1) toast(`Liste ouverte avec les 50 premiers (YouTube n'en prend pas plus d'un coup).`);
}
function majCoeur() {
  majReecoute();
  const on = !!T.coeurs[courant];
  $('#coeur').setAttribute('aria-pressed', on);
  $('#coeur').textContent = (on ? '★' : '☆') + ' Coup de cœur';
}
$('#note').addEventListener('input', () => {
  if (!courant) return;
  const v = $('#note').value;
  T.notesQuand[courant] = Date.now();
  T.notes[courant] = v;                    // vide aussi : on garde « j'ai effacé » face au texte du site
  if (!v.trim() && !NOTE_SITE[courant]) delete T.notes[courant];
  if (v.trim()) delete T.tard[courant];
  ajusterNote();
  clearTimeout(saveNote); saveNote = setTimeout(() => { sauver(); rendreFrise(); if (R.actif) majRevisionBarre(); }, 350);
});
// pendant qu'on écrit, les gros boutons ne masquent plus le champ (clavier du téléphone)
$('#note').addEventListener('focus', () => document.body.classList.add('ecrit'));
$('#note').addEventListener('blur', () => document.body.classList.remove('ecrit'));
$('#note').addEventListener('keydown', e => { if (e.key === 'Escape') $('#note').blur(); });
$('#coeur').addEventListener('click', basculerCoeur);
$('#reecoute').addEventListener('click', basculerReecoute);
function basculerCoeur() {
  if (!courant) return;
  if (T.coeurs[courant]) delete T.coeurs[courant]; else { T.coeurs[courant] = true; vibre(8); }
  sauver(); majCoeur(); rendreFrise();
}
document.querySelectorAll('#ressenti input[data-r]').forEach(inp => inp.addEventListener('input', () => {
  if (!courant) return;
  const r = T.ressentis[courant] = T.ressentis[courant] || { energie: 5, etrange: 5, danse: 5 };
  r[inp.dataset.r] = +inp.value;
  inp.classList.add('regle'); inp.nextElementSibling.textContent = inp.value;
  clearTimeout(saveNote); saveNote = setTimeout(sauver, 350);
}));
$('#ressenti-effacer').addEventListener('click', () => { if (!courant) return; delete T.ressentis[courant]; sauver(); majMot(); });

/* ─────────── les chiffres du jour ─────────── */
const jourCle = (d = new Date()) => d.toLocaleDateString('sv-SE');
function serie() {
  let n = 0; const d = new Date();
  if (!T.jours[jourCle(d)]) d.setDate(d.getDate() - 1);
  while (T.jours[jourCle(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function majObjectif() {
  const n = T.jours[jourCle()] || 0, o = T.objectif;
  $('#objectif').style.setProperty('--p', Math.min(100, Math.round(n / o * 100)) + '%');
  const sr = serie();
  $('#objectif-texte').textContent = n >= o ? `Objectif atteint, ${n} aujourd'hui` : `Aujourd'hui ${n} sur ${o}`;
  $('#objectif').title = (sr > 1 ? `${sr} jours d'affilée. ` : '') + 'Touche pour changer l\'objectif du jour';
}
$('#objectif').addEventListener('click', () => {
  const choix = [10, 20, 30, 50, 100];
  T.objectif = choix[(choix.indexOf(T.objectif) + 1) % choix.length] || 30;
  sauver(); majObjectif(); toast(`Objectif du jour : ${T.objectif} morceaux.`);
});
function compterJour() {
  const k = jourCle(), avant = T.jours[k] || 0;
  T.jours[k] = avant + 1;
  if (avant + 1 === T.objectif) toast(`Objectif du jour atteint : ${T.objectif} morceaux. Tu peux continuer ou t'arrêter là.`);
  majObjectif();
}
function majCompteurs() {
  const l = L();
  const v = Object.values(l.decisions);
  $('#fin-titre').textContent = l.bloquee ? `Les ${l.ids.length} premiers sont triés.` : 'Playlist triée.';
  $('#fin-bloque').hidden = !l.bloquee;
  $('#n-oui').textContent = v.filter(x => x === 'oui').length;
  $('#n-non').textContent = v.filter(x => x === 'non').length;
  $('#n-deja').textContent = v.filter(x => x === 'deja' || x === 'vu').length;
  $('#n-reste').textContent = l.ids.filter(x => !l.decisions[x]).length + (l.complet ? '' : '+');
  majObjectif();
  majProgres();
  rendreExport();
}

/* ─────────── la progression : ce qui est fait, jamais d'estimation de durée ─────────── */
const PALIER = 25;
let palierVu = null;
function majProgres() {
  const l = L(), b = $('#progres');
  if (!l || $('#table').hidden && $('#bilan').hidden) { b.hidden = true; return; }
  b.hidden = false;
  const faits = l.ids.filter(x => l.decisions[x]).length, total = l.ids.length || 1;
  const pct = faits / total * 100;
  $('#pg-pct').textContent = pct >= 10 || pct === 0 ? Math.floor(pct) : pct.toFixed(1).replace('.', ',');
  $('#pg-barre').parentElement.style.setProperty('--p', pct + '%');
  $('#pg-barre').style.width = pct + '%';
  const liq = $('#liquide'), niv = Math.min(100, pct);
  if (liq.style.getPropertyValue('--niveau') !== String(niv)) { liq.style.setProperty('--niveau', niv); liq.classList.remove('monte'); void liq.offsetWidth; liq.classList.add('monte'); }
  const nom = T.active === SITE ? 'Le site actuel' : T.active === MIX ? '⤨ Random, toutes tes playlists' : (l.nom || 'Ta playlist');
  $('#pg-nom').textContent = nom;
  const jour = T.jours[jourCle()] || 0;
  const juges = Object.keys(dejaTries()).length + (T.listes[SITE] ? Object.values(T.listes[SITE].decisions).filter(JUGE).length : 0);
  const palier = Math.floor(juges / PALIER) + 1, dans = juges % PALIER;
  $('#pg-pied').innerHTML = `<b>${faits}</b> trié${faits > 1 ? 's' : ''} ici · <b>${jour}</b> aujourd'hui · <b>${juges}</b> en tout`;
  $('#pg-palier').textContent = palier;
  $('#pg-palier-pied').textContent = `encore ${PALIER - dans} pour le suivant`;
  $('.pg-palier').style.setProperty('--pp', (dans / PALIER * 100) + '%');
  // une bulle dans la barre tous les 5 %
  $('#pg-bulles').innerHTML = Array.from({ length: 19 }, (_, i) => `<b style="left:${(i + 1) * 5}%"></b>`).join('');
  if (palierVu !== null && palier > palierVu) feterPalier(palier);
  palierVu = palier;
}
function feterPalier(n) {
  const b = $('#progres');
  b.classList.remove('fete'); void b.offsetWidth; b.classList.add('fete');
  toast(`Palier ${n} ! Encore ${PALIER} et tu passes au suivant.`);
  vibre([12, 40, 12]);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = $('.pg-palier').getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const couleurs = TONS;
  for (let i = 0; i < 26; i++) {
    const p = document.createElement('i'); p.className = 'petille';
    const a = Math.random() * Math.PI * 2, d = 80 + Math.random() * 200;
    p.style.cssText = `left:${cx}px;top:${cy}px;background:${couleurs[i % couleurs.length]};--t:${8 + Math.random() * 16}px;--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d - 60}px`;
    document.body.appendChild(p); setTimeout(() => p.remove(), 1100);
  }
}

/* ─────────── la frise ─────────── */
function rendreFrise() {
  const l = L();
  if (!l) return;
  const f = $('#frise');
  f.classList.toggle('dense', l.ids.length > 400);
  f.innerHTML = l.ids.map(id => {
    const d = l.decisions[id];
    const c = (d === 'deja' || d === 'vu') ? 'vu' : (d || '');
    return `<i data-id="${id}" class="${c}${T.coeurs[id] ? ' coeur-c' : ''}${id === courant ? ' ici' : ''}"></i>`;
  }).join('');
  const v = Object.values(l.decisions);
  $('#frise-legende').textContent = `${v.filter(x => x === 'oui').length} oui, ${v.filter(x => x === 'non').length} non, ${v.filter(x => x === 'passe').length} à revoir`;
  const ici = f.querySelector('.ici');
  if (ici && f.scrollHeight > f.clientHeight) { const t = ici.offsetTop - f.offsetTop - f.clientHeight / 2; f.scrollTop = Math.max(0, t); }
}
$('#frise').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) aller(c.dataset.id); });

/* ─────────── décider ─────────── */
function decider(v) {
  if (!courant) return;
  const l = L();
  const prev = l.decisions[courant];
  l.decisions[courant] = v; horodater(T.active, courant);
  if (v !== 'oui') delete T.tard[courant];
  const h = { id: courant, prev };
  if (T.active === MIX) h.autres = refleter(courant, v);
  l.historique.push(h);
  // le temps passé sur un morceau (au-delà de 3 minutes, on suppose une pause)
  if (!prev && JUGE(v)) {
    const ms = Date.now() - debutFiche;
    if (ms > 800 && ms < 180000) { T.duree.ms += ms; T.duree.n++; }
    compterJour();
  }
  const etaitSaut = saut;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  sauver();
  if (v === 'oui' || v === 'non') {
    vibre(v === 'oui' ? 12 : 6);
    const f = $('#flash');
    f.className = 'verdict-flash ' + v; f.textContent = v === 'oui' ? 'Oui' : 'Non';
    setTimeout(() => { f.className = 'verdict-flash'; }, 350);
  }
  const juges = l.ids.filter(x => JUGE(l.decisions[x])).length;
  if (!etaitSaut && !prev && $('#opt-bilan').checked && JUGE(v) && juges > 0 && juges % TAILLE_MANCHE === 0) return montrerBilan(juges);
  suivant();
}
function ouiPlusTard() {
  if (!courant) return;
  if (!aplati(T.notes[courant] !== undefined ? T.notes[courant] : NOTE_SITE[courant])) T.tard[courant] = true;
  decider('oui');
}
function annuler() {
  const l = L();
  const h = l.historique.pop();
  if (!h) return toast('Rien à annuler.');
  const id = typeof h === 'string' ? h : h.id;
  const prev = typeof h === 'string' ? undefined : h.prev;
  if (prev) l.decisions[id] = prev; else delete l.decisions[id];
  horodater(T.active, id, !prev);
  if (T.active === MIX && h.autres) refleter(id, null, h.autres);
  if (T.jours[jourCle()] > 0 && !prev) T.jours[jourCle()]--;
  sauver();
  $('#bilan').hidden = true; $('#fin').hidden = true; $('#table').hidden = false;
  saut = false;
  ouvrirMorceau(id);
  toast('Choix annulé.');
}
function terminer() {
  replierCharger(false);
  courant = null;
  try { lecteur.stopVideo(); } catch (e) {}
  try { reserve && reserve.stopVideo(); } catch (e) {} prevu = null;
  $('#table').hidden = true;
  $('#bilan').hidden = true;
  $('#fin').hidden = false;
  const l = L();
  const v = Object.values(l.decisions);
  const passes = v.filter(x => x === 'passe').length;
  const vus = v.filter(x => x === 'deja' || x === 'vu').length;
  const coeurs = l.ids.filter(id => T.coeurs[id] && l.decisions[id] === 'oui').length;
  const notes = l.ids.filter(id => (T.notes[id] || '').trim() && l.decisions[id] === 'oui').length;
  $('#fin-texte').textContent = `${v.filter(x => x === 'oui').length} oui, ${v.filter(x => x === 'non').length} non` +
    (vus ? `, ${vus} déjà vus (sautés)` : '') + (passes ? `, ${passes} à revoir` : '') +
    (coeurs ? `, ${coeurs} coup${coeurs > 1 ? 's' : ''} de cœur` : '') + (notes ? `, ${notes} commentaire${notes > 1 ? 's' : ''}` : '') +
    (Object.keys(T.tard).length ? `, ${Object.keys(T.tard).length} à commenter plus tard` : '') + '.';
  majCompteurs();
}

/* ─────────── le bilan d'une manche ─────────── */
function dureeTexte(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'moins d\'une minute';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${h} h${r ? String(r).padStart(2, '0') : ''}`;
}
function resteTexte() {
  return ''; // les estimations de durée découragent : on montre ce qui est fait, pas ce qu'il reste
  const l = L(); if (!l || T.duree.n < 5) return '';
  const reste = l.ids.filter(x => !l.decisions[x]).length;
  if (!reste) return '';
  const ms = reste * (T.duree.ms / T.duree.n);
  return `À ce rythme, il reste environ ${dureeTexte(ms)} pour finir cette playlist${l.complet ? '' : ' (au moins)'}.`;
}
function montrerBilan(juges) {
  const l = L();
  try { lecteur.pauseVideo(); } catch (e) {}
  courant = null;
  const ids = dernierJuges(l, TAILLE_MANCHE);
  const n = k => ids.filter(id => l.decisions[id] === k).length;
  const manche = Math.floor(juges / TAILLE_MANCHE);
  $('#bilan-titre').textContent = `Manche ${manche} terminée`;
  const coeurs = ids.filter(id => T.coeurs[id]).length;
  $('#bilan-texte').textContent = `${n('oui')} oui, ${n('non')} non` + (n('passe') ? `, ${n('passe')} à revoir` : '') + (coeurs ? `, ${coeurs} coup${coeurs > 1 ? 's' : ''} de cœur` : '') + '. ' + resteTexte();
  $('#bilan-liste').innerHTML = ids.map(id => {
    const d = l.decisions[id], m = nomDe(id), note = (T.notes[id] || '').trim();
    return `<li data-id="${id}" tabindex="0"><span class="pastille ${d}">${d === 'oui' ? '✓' : d === 'non' ? '×' : '?'}</span><span><b>${esc(m.titre)}</b>${T.coeurs[id] ? ' ★' : ''}<small>${esc(m.artiste)}</small>${note ? `<q>${esc(note)}</q>` : ''}</span></li>`;
  }).join('');
  $('#table').hidden = true; $('#bilan').hidden = false;
  $('#bilan-suite').focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
  majCompteurs();
}
$('#bilan-suite').addEventListener('click', () => { $('#bilan').hidden = true; suivant(); });
$('#bilan-revue').addEventListener('click', ouvrirRevue);
$('#bilan-liste').addEventListener('click', e => { const li = e.target.closest('[data-id]'); if (li) aller(li.dataset.id); });
$('#bilan-liste').addEventListener('keydown', e => { if (e.key === 'Enter') { const li = e.target.closest('[data-id]'); if (li) aller(li.dataset.id); } });

/* ─────────── export ─────────── */
const marque = m => (m.refus ? ' | lecture intégrée refusée' : '') + (versionPropre(m) ? ' | version clean ? (chercher l\'explicite)' : '') + (m.officiel === false ? ` | chaîne non officielle ? (${m.chaine})` : '');
const aplati = t => String(t || '').replace(/\s+/g, ' ').trim();
const apports = id => {
  const p = [];
  if (T.coeurs[id]) p.push('★ coup de cœur');
  const r = T.ressentis[id];
  if (r) p.push(`énergie ${r.energie}, étrange ${r.etrange}, danse ${r.danse}`);
  const n = aplati(T.notes[id]);
  if (n) p.push(`note : « ${n} »`);
  else if (T.tard[id]) p.push('commentaire à écrire plus tard');
  return p.length ? ' | ' + p.join(' | ') : '';
};
function lesOui() {
  const l = L();
  // hors liste du site : ce qui est déjà sur le site (ou retiré exprès) n'est plus renvoyé à Claude
  return l.ids.filter(id => l.decisions[id] === 'oui' && (T.active === SITE || !traite(id))).map(id => ({ id, ...(l.infos[id] || {}) }));
}
function lesNon() {
  const l = L();
  return l.ids.filter(id => l.decisions[id] === 'non').map(id => ({ id, ...(l.infos[id] || {}) }));
}
// sur la liste du site : ce que tu as changé au texte, ou ajouté (coup de cœur, ressenti)
function changementsSite() {
  const l = L();
  return l.ids.filter(id => l.decisions[id] !== 'non').filter(id => {
    const n = T.notes[id] !== undefined ? aplati(T.notes[id]) : aplati(NOTE_SITE[id]);
    return n !== aplati(NOTE_SITE[id]) || T.coeurs[id] || T.ressentis[id];
  }).map(id => ({ id, ...(l.infos[id] || {}) }));
}
function texteExport() {
  if (T.active === SITE) {
    const non = lesNon();
    const doutes = lesOui().filter(m => m.officiel === false);
    const chg = changementsSite();
    return `Morceaux du site à RETIRER (${non.length}) :\n` +
      non.map(m => `${m.artiste || '?'} | ${m.titre || '?'} | https://music.youtube.com/watch?v=${m.id}`).join('\n') +
      (chg.length ? `\n\nMorceaux gardés dont le texte ou les réglages changent (${chg.length}) :\n` +
        chg.map(m => `${m.artiste || '?'} | ${m.titre || '?'} | https://music.youtube.com/watch?v=${m.id}${apports(m.id)}`).join('\n') : '') +
      (doutes.length ? `\n\nGardés, mais chaîne peut-être pas officielle (${doutes.length}) :\n` +
        doutes.map(m => `${m.artiste || '?'} | ${m.titre || '?'} | https://music.youtube.com/watch?v=${m.id}${marque(m)}`).join('\n') : '');
  }
  const oui = lesOui();
  const tard = oui.filter(m => T.tard[m.id] && !aplati(T.notes[m.id])).length;
  return `Morceaux validés sur la table de tri (${oui.length}). Une ligne par morceau : artiste | titre | lien | coup de cœur | ressenti | note | alertes (lecture refusée, chaîne non officielle, version clean). Version audio voulue : explicite, non censurée.${tard ? ` ${tard} sans commentaire pour l'instant (à écrire plus tard).` : ''}\n` + oui.map(m =>
    `${m.artiste || '?'} | ${m.titre || m.brut || '?'} | https://music.youtube.com/watch?v=${m.id}${apports(m.id)}${marque(m)}`).join('\n');
}
// les blocs prêts à coller dans data.js, avant le ]; final
const q = x => JSON.stringify(String(x || ''));
function codeExport() {
  const liste = T.active === SITE ? changementsSite() : lesOui();
  return liste.map(m => {
    const p = [`titre: ${q(m.titre || m.brut)}`, `artiste: ${q(m.artiste)}`, `lien: ${q('https://music.youtube.com/watch?v=' + m.id)}`, `note: ${q(aplati(T.notes[m.id] !== undefined ? T.notes[m.id] : ''))}`];
    if (T.coeurs[m.id]) p.push('coeur: true');
    const r = T.ressentis[m.id];
    if (r) p.push(`energie: ${r.energie}`, `etrange: ${r.etrange}`, `danse: ${r.danse}`);
    return '  { ' + p.join(', ') + ' },';
  }).join('\n\n');
}
function rendreExport() {
  const site = T.active === SITE;
  const liste = site ? lesNon() : lesOui();
  const chg = site ? changementsSite() : [];
  $('#export').hidden = !(liste.length || chg.length);
  $('#export-titre').textContent = site ? 'Les changements pour le site' : 'Tes oui, prêts à entrer sur le site';
  $('#export-aide').textContent = site
    ? 'Clique sur « Copier pour Claude », puis colle le texte dans la conversation : Claude retire les morceaux en rouge et reporte tes commentaires.'
    : 'Clique sur « Copier pour Claude », puis colle le texte dans la conversation : Claude les ajoute au site avec tes commentaires et règle leur énergie, leur étrangeté et leur côté dansant. « Format data.js » donne les blocs prêts à coller dans le fichier.';
  $('#copier-code').hidden = site ? !chg.length : false;
  $('#liste-oui').innerHTML = (site ? lesNon() : liste).map(m => `<li>${esc(m.artiste || '?')}, ${esc(m.titre || m.brut || m.id)}${T.coeurs[m.id] ? ' ★' : ''}${m.officiel === false ? ' <span class="petit">(chaîne à vérifier)</span>' : ''}${aplati(T.notes[m.id]) ? ` <span class="petit">« ${esc(aplati(T.notes[m.id]))} »</span>` : ''}</li>`).join('');
  const nRe = Object.keys(T.reecouter).length;
  $('#ouvrir-reecoute').hidden = !nRe;
  $('#ouvrir-reecoute').textContent = `♫ Ma liste à réécouter sur YouTube (${nRe})`;
  const nTard = Object.keys(T.tard).filter(id => !aplati(T.notes[id])).length;
  $('#ecrire-tard').hidden = !nTard;
  $('#ecrire-tard').textContent = `Écrire les commentaires en attente (${nTard})`;
  const passes = Object.values(L().decisions).filter(x => x === 'passe').length;
  $('#revoir-passes').hidden = !passes;
  $('#revoir-passes').textContent = `Revoir les « pas sûr » (${passes})`;
}
function rendreListes() {
  const cles = Object.keys(T.listes).filter(k => k !== MIX);
  let n = 0;
  const nSources = SOURCES().length;
  let mix = '';
  if (nSources >= 2) {
    const m = T.listes[MIX];
    const faits = m ? m.ids.filter(x => m.decisions[x]).length : 0;
    const reste = m && T.active === MIX ? m.ids.filter(x => !m.decisions[x]).length : null;
    mix = `<button class="liste-pastille pastille-mix" data-cle="${MIX}" aria-pressed="${T.active === MIX}"><span aria-hidden="true">⤨</span> Random${m ? ` (${faits}${reste !== null ? '/' + (faits + reste) : ''})` : ''}</button>`;
  }
  $('#listes').innerHTML = mix + (cles.length > 1 || (cles.length === 1 && $('#table').hidden)
    ? cles.map(k => {
        const l = T.listes[k];
        const faits = l.ids.filter(x => l.decisions[x]).length;
        const num = k === SITE ? 0 : ++n;
        const nom = k === SITE ? 'Le site actuel' : esc(l.nom || `Playlist ${num}`);
        return `<button class="liste-pastille" data-cle="${esc(k)}" aria-pressed="${k === T.active}">${nom} (${faits}/${l.ids.length}${l.complet ? '' : '+'})</button>`;
      }).join('')
    : '');
}

/* ─────────── la revue : tout ce qui est jugé, modifiable ─────────── */
let filtre = 'tous', revueMax = 60;
const FILTRES = [['tous', 'Tout'], ['oui', 'Oui'], ['non', 'Non'], ['passe', 'À revoir'], ['coeur', '★'], ['reecoute', '♫'], ['note', 'Avec un mot'], ['tard', 'À commenter']];
function ordreRevue() {
  const l = L();
  const vus = new Set(), ordre = [];
  for (let k = (l.historique || []).length - 1; k >= 0; k--) {
    const h = l.historique[k], id = typeof h === 'string' ? h : h.id;
    if (!vus.has(id) && JUGE(l.decisions[id])) { vus.add(id); ordre.push(id); }
  }
  l.ids.forEach(id => { if (!vus.has(id) && JUGE(l.decisions[id])) ordre.push(id); });
  return ordre;
}
function statsRevue() {
  const l = L();
  const v = l.ids.map(id => l.decisions[id]);
  const oui = v.filter(x => x === 'oui').length, non = v.filter(x => x === 'non').length;
  const juges = oui + non;
  const parArtiste = {};
  l.ids.filter(id => l.decisions[id] === 'oui').forEach(id => { const a = nomDe(id).artiste.split(/\s+(?:feat\.?|ft\.?|&|x)\s+|,/i)[0].trim(); if (a) parArtiste[a] = (parArtiste[a] || 0) + 1; });
  const top = Object.entries(parArtiste).sort((a, b) => b[1] - a[1]).filter(x => x[1] > 1).slice(0, 3).map(x => `${x[0]} (${x[1]})`).join(', ');
  const nNotes = l.ids.filter(id => l.decisions[id] === 'oui' && aplati(T.notes[id])).length;
  const nCoeurs = l.ids.filter(id => l.decisions[id] === 'oui' && T.coeurs[id]).length;
  const cases = [
    [`${oui}`, 'oui'], [`${non}`, 'non'],
    [juges ? `${Math.round(oui / juges * 100)} %` : '·', 'de oui'],
    [`${nCoeurs}`, nCoeurs > 1 ? 'coups de cœur' : 'coup de cœur'],
    [`${nNotes}`, nNotes > 1 ? 'commentaires' : 'commentaire'],
  ];
  if (serie() > 1) cases.push([`${serie()} j`, 'd\'affilée']);
  if (T.duree.n >= 5) cases.push([`${Math.round(T.duree.ms / T.duree.n / 1000)} s`, 'par morceau']);
  let html = cases.map(c => `<div class="stat"><b>${c[0]}</b><span>${c[1]}</span></div>`).join('');
  const reste = resteTexte();
  if (top) html += `<div class="stat" style="grid-column:1/-1"><span>Tes artistes les plus gardés</span><b style="font-size:1rem">${esc(top)}</b></div>`;
  if (reste) html += `<div class="stat" style="grid-column:1/-1"><span>${esc(reste)}</span></div>`;
  return html;
}
function rendreRevue(garder) {
  const l = L();
  const cible = $('#revue');
  const haut = garder ? $('.panneau').scrollTop : 0;
  if (!l) { cible.innerHTML = '<li class="vide">Charge une playlist pour commencer.</li>'; $('#stats').innerHTML = ''; $('#filtres').innerHTML = ''; $('#plus-revue').hidden = true; return; }
  $('#stats').innerHTML = statsRevue();
  $('#filtres').innerHTML = FILTRES.map(([k, nom]) => `<button class="filtre" data-f="${k}" aria-pressed="${filtre === k}">${nom}</button>`).join('');
  let ids = ordreRevue();
  if (filtre === 'oui' || filtre === 'non' || filtre === 'passe') ids = ids.filter(id => l.decisions[id] === filtre);
  if (filtre === 'coeur') ids = ids.filter(id => T.coeurs[id]);
  if (filtre === 'note') ids = ids.filter(id => aplati(T.notes[id]));
  if (filtre === 'tard') ids = ids.filter(id => T.tard[id]);
  if (filtre === 'reecoute') ids = ids.filter(id => T.reecouter[id]);
  const montres = ids.slice(0, revueMax);
  $('#plus-revue').hidden = ids.length <= revueMax;
  cible.innerHTML = montres.length ? montres.map(id => {
    const m = nomDe(id), d = l.decisions[id];
    const note = T.notes[id] !== undefined ? T.notes[id] : (NOTE_SITE[id] || '');
    return `<li data-id="${id}">
      <div class="r-nom"><b>${esc(m.titre)}</b><span>${esc(m.artiste)}</span></div>
      <div class="r-actions">
        <button class="b-non" data-v="non" aria-pressed="${d === 'non'}">Non</button>
        <button class="b-passe" data-v="passe" aria-pressed="${d === 'passe'}">À revoir</button>
        <button class="b-oui" data-v="oui" aria-pressed="${d === 'oui'}">Oui</button>
        <button class="b-coeur" data-coeur aria-pressed="${!!T.coeurs[id]}">★</button>
        <button data-aller>Réécouter</button>
      </div>
      <textarea data-note rows="1" aria-label="Commentaire sur ${esc(m.titre)}" placeholder="Ton commentaire (facultatif)">${esc(note)}</textarea>
    </li>`;
  }).join('') : '<li class="vide">Rien ici pour l\'instant.</li>';
  if (garder) $('.panneau').scrollTop = haut;
}
let ouvrirAvant = null;
function ouvrirRevue() {
  ouvrirAvant = document.activeElement;
  revueMax = 60;
  $('#voile').hidden = false;
  // la revue montre les choix de la liste ouverte : on le dit, sinon « Le site actuel » ne montre que ce que tu as gardé
  const nomListe = !L() ? '' : T.active === SITE ? 'Le site actuel' : T.active === MIX ? 'Random' : (L().nom || 'cette playlist');
  $('#revue-titre').textContent = nomListe ? `Revue · ${nomListe}` : 'Revue';
  rendreRevue();
  $('#fermer-revue').focus({ preventScroll: true });
}
function fermerRevue() {
  if ($('#voile').hidden) return;
  $('#voile').hidden = true;
  sauver();
  if (L() && courant) majMot();
  if (L()) { majCompteurs(); rendreFrise(); }
  if (ouvrirAvant && ouvrirAvant.focus) try { ouvrirAvant.focus({ preventScroll: true }); } catch (e) {}
}
$('#ouvrir-revue').addEventListener('click', ouvrirRevue);
$('#fermer-revue').addEventListener('click', fermerRevue);
$('#voile').addEventListener('click', e => { if (e.target === $('#voile')) fermerRevue(); });
$('#plus-revue').addEventListener('click', () => { revueMax += 60; rendreRevue(true); });
$('#filtres').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; filtre = b.dataset.f; revueMax = 60; rendreRevue(); });
$('#revue').addEventListener('click', e => {
  const li = e.target.closest('[data-id]'); if (!li) return;
  const id = li.dataset.id, l = L();
  if (e.target.closest('[data-aller]')) return aller(id);
  if (e.target.closest('[data-coeur]')) { if (T.coeurs[id]) delete T.coeurs[id]; else T.coeurs[id] = true; sauver(); return rendreRevue(true); }
  const b = e.target.closest('[data-v]');
  if (b) { l.decisions[id] = b.dataset.v; horodater(T.active, id); sauver(); rendreRevue(true); }
});
$('#revue').addEventListener('input', e => {
  const t = e.target.closest('[data-note]'); if (!t) return;
  const id = t.closest('[data-id]').dataset.id;
  T.notesQuand[id] = Date.now();
  T.notes[id] = t.value;
  if (!t.value.trim() && !NOTE_SITE[id]) delete T.notes[id];
  if (t.value.trim()) delete T.tard[id];
  clearTimeout(saveNote); saveNote = setTimeout(sauver, 350);
});

/* ─────────── sauvegarde et restauration ─────────── */
function telecharger(nom, texte, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texte], { type: type || 'text/plain' }));
  a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#sauvegarder').addEventListener('click', () => {
  telecharger(`music-discovery-tri-${jourCle()}.json`, JSON.stringify(T), 'application/json');
  toast('Sauvegarde téléchargée.');
});
const ouvrirFichier = () => $('#fichier-sauvegarde').click();
$('#restaurer-1').addEventListener('click', ouvrirFichier);
$('#restaurer-2').addEventListener('click', ouvrirFichier);
// fusionner l'état d'un autre appareil : on additionne, et en cas de conflit le choix réel l'emporte sur « déjà vu »,
// le commentaire le plus récent sur le plus ancien
function fusionnerEtat(J) {
  if (!J || typeof J !== 'object' || !J.listes) throw new Error('format');
  let nouveaux = 0;
  for (const [k, lj] of Object.entries(J.listes)) {
    if (k === MIX) continue; // Random se reconstruit tout seul
    const ici = T.listes[k];
    if (!ici) { T.listes[k] = lj; nouveaux += Object.keys(lj.decisions || {}).length; continue; }
    if (lj.nom && !ici.nom) ici.nom = lj.nom;
    (lj.ids || []).forEach(id => { if (!ici.ids.includes(id)) ici.ids.push(id); });
    const rq = J.quand || {}, re = J.effaces || {};
    const ids = new Set([...Object.keys(lj.decisions || {}), ...Object.keys(re).filter(c => c.startsWith(k + '|')).map(c => c.slice(k.length + 1))]);
    for (const id of ids) {
      const cle = k + '|' + id, d = (lj.decisions || {})[id], a = ici.decisions[id];
      const tr = rq[cle] || 0, tl = T.quand[cle] || 0;
      if (tr > tl) {
        // l'autre appareil a touché ce morceau plus récemment : son choix (ou son annulation) l'emporte
        if (re[cle] && !d) { if (a) { delete ici.decisions[id]; nouveaux++; } T.effaces[cle] = re[cle]; }
        else if (d) { if (a !== d) { ici.decisions[id] = d; if (JUGE(d)) nouveaux++; } delete T.effaces[cle]; }
        T.quand[cle] = tr;
      } else if (tr === tl && d && !T.effaces[cle] && (!a || (JUGE(d) && !JUGE(a)))) { ici.decisions[id] = d; if (JUGE(d)) nouveaux++; }
    }
    for (const [id, inf] of Object.entries(lj.infos || {})) if (!ici.infos[id]) ici.infos[id] = inf;
    if (lj.complet === false && ici.ids.length < (lj.ids || []).length) ici.complet = false;
    ici.historique = (ici.historique || []).concat((lj.historique || []).filter(h => !ici.historique.some(x => (x.id || x) === (h.id || h))));
  }
  const quand = J.notesQuand || {};
  for (const [id, n] of Object.entries(J.notes || {})) {
    if (T.notes[id] === undefined || (quand[id] || 0) > (T.notesQuand[id] || 0)) {
      if (T.notes[id] !== n) nouveaux++;
      T.notes[id] = n; if (quand[id]) T.notesQuand[id] = quand[id];
    }
  }
  for (const cle of ['coeurs', 'ressentis', 'tard', 'reecouter']) for (const [id, v] of Object.entries(J[cle] || {})) if (T[cle][id] === undefined) { T[cle][id] = v; nouveaux++; }
  for (const [j, n] of Object.entries(J.jours || {})) T.jours[j] = Math.max(T.jours[j] || 0, n);
  T.active = T.active && T.listes[T.active] ? T.active : (J.active && T.listes[J.active] ? J.active : null);
  if (T.active === MIX) construireMix();
  sauver(); rendreListes(); majObjectif(); if (courant) majCompteurs();
  if (!$('#voile').hidden) rendreRevue();
  return nouveaux;
}
$('#fichier-sauvegarde').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const n = fusionnerEtat(JSON.parse(await f.text()));
    toast(n ? `Sauvegarde restaurée : ${n} choix ou commentaires récupérés.` : 'Sauvegarde lue : rien de nouveau à ajouter.');
  } catch (err) { toast('Ce fichier n\'est pas une sauvegarde de la table de tri.'); }
});
// le code de synchro : tout l'état, compressé, à copier sur un appareil et coller sur l'autre
// (iPhone et Mac sur le même compte Apple : copié sur l'un, collé sur l'autre, sans rien envoyer)
const PREFIXE = 'MDTRI1:';
async function versCode() {
  const brut = new Blob([JSON.stringify(T)]).stream().pipeThrough(new CompressionStream('gzip'));
  const octets = new Uint8Array(await new Response(brut).arrayBuffer());
  let b = ''; for (let i = 0; i < octets.length; i += 0x8000) b += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000));
  return PREFIXE + btoa(b);
}
async function depuisCode(code) {
  const b = atob(code.trim().slice(PREFIXE.length).replace(/\s+/g, ''));
  const octets = Uint8Array.from(b, c => c.charCodeAt(0));
  const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(flux).text());
}
const estCode = t => String(t || '').trim().startsWith(PREFIXE);
async function appliquerCode(code) {
  try {
    const n = fusionnerEtat(await depuisCode(code));
    toast(n ? `Synchro faite : ${n} choix ou commentaires récupérés. Pense à recopier dans l'autre sens.` : 'Synchro faite : rien de nouveau, les deux appareils sont à jour.');
    return true;
  } catch (e) { toast('Ce code de synchro est incomplet ou abîmé. Recopie-le en entier.'); return false; }
}
$('#synchro-copier').addEventListener('click', async () => {
  // Safari n'accepte la copie que pendant le toucher : on lui donne la promesse du texte tout de suite
  try {
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': versCode().then(t => new Blob([t], { type: 'text/plain' })) })]);
    } else await navigator.clipboard.writeText(await versCode());
    toast('Progression copiée. Sur l\'autre appareil : « Coller la progression ».');
  } catch (e) {
    const t = await versCode();
    $('#entree').value = t; $('#entree').select();
    toast('Copie automatique refusée : le code est dans le grand champ, copie-le à la main.');
  }
});
$('#synchro-coller').addEventListener('click', async () => {
  let t = '';
  try { t = await navigator.clipboard.readText(); } catch (e) {}
  if (estCode(t)) return appliquerCode(t);
  $('#entree').value = ''; $('#entree').focus();
  toast('Colle le code de synchro dans le grand champ, puis touche Charger.');
});

/* ─────────── commandes ─────────── */
$('#bouton-charger').addEventListener('click', demarrer);
$('#listes').addEventListener('click', e => {
  const b = e.target.closest('[data-cle]');
  if (!b) return;
  if (!pret) return toast('Le lecteur se prépare, une seconde.');
  T.active = b.dataset.cle;
  if (T.active === MIX) {
    const m = construireMix();
    if (!m.ids.some(id => !m.decisions[id])) { sauver(); rendreListes(); return toast('Rien à mélanger : tout est déjà trié.'); }
    toast(`Random : ${m.ids.filter(id => !m.decisions[id]).length} morceaux de ${SOURCES().length} playlists, mélangés.`);
  }
  sauver(); ouvrirTable();
});
// trier aussi les morceaux déjà sur le site : vert = il reste, rouge = il sort
$('#trier-site').addEventListener('click', () => {
  if (!pret) return toast('Le lecteur se prépare, une seconde.');
  const l = T.listes[SITE] = T.listes[SITE] || { nom: 'Le site actuel', list: null, ids: [], infos: {}, decisions: {}, historique: [], complet: true, cree: Date.now() };
  MORC.forEach(m => {
    const id = idDe(m.lien);
    if (!id) return;
    if (!l.ids.includes(id)) l.ids.push(id);
    l.infos[id] = Object.assign(l.infos[id] || {}, { titre: m.titre, artiste: m.artiste });
  });
  // un morceau retiré de data.js n'a plus à être trié
  l.ids = l.ids.filter(id => DEJA.has(id));
  T.active = SITE; sauver(); ouvrirTable();
  toast('Vert = il reste, rouge = il sort du site. Tu peux aussi retoucher les commentaires.');
});
$('#v-oui').addEventListener('click', () => decider('oui'));
$('#v-non').addEventListener('click', () => decider('non'));
$('#v-passe').addEventListener('click', () => decider('passe'));
$('#v-tard').addEventListener('click', ouiPlusTard);
// pull up : retour au tout début du morceau (sans sauter l'intro)
function pullUp() {
  if (!courant || !lecteur) return;
  try { lecteur.seekTo(0, true); lecteur.playVideo(); } catch (e) {}
  vibre([20, 40, 20, 40, 60]);
  grandEffet();
  const e = $('#ecran'), b = $('#t-pullup');
  [[e, 'pull'], [b, 'boum']].forEach(([el, c]) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); setTimeout(() => el.classList.remove(c), 750); });
}
$('#t-pullup').addEventListener('click', pullUp);
document.addEventListener('pointerdown', () => { try { if ($('#opt-son').checked) chargerKlaxon(); } catch (e) {} }, { once: true });
$('#opt-son').checked = (() => { try { return localStorage.getItem('md-tri-son') !== '0'; } catch (e) { return true; } })();
$('#opt-son').addEventListener('change', () => { try { localStorage.setItem('md-tri-son', $('#opt-son').checked ? '1' : '0'); } catch (e) {} });
// le klaxon du pull up, trois fois comme dans les memes : deux coups brefs, puis le long
let ctxSon = null, klaxon = null, klaxonCharge = null;
function chargerKlaxon() {
  if (klaxonCharge) return klaxonCharge;
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}   // le klaxon passe même iPhone en silencieux
  ctxSon = ctxSon || new (window.AudioContext || window.webkitAudioContext)();
  klaxonCharge = fetch('son/klaxon.mp3').then(r => r.arrayBuffer())
    .then(b => new Promise((ok, ko) => ctxSon.decodeAudioData(b, ok, ko)))
    .then(buf => (klaxon = buf)).catch(() => (klaxonCharge = null));
  return klaxonCharge;
}
function bruitScratch() {
  if (!$('#opt-son').checked) return;
  try {
    chargerKlaxon();
    if (ctxSon.state === 'suspended') ctxSon.resume();
    const jouer = () => {
      if (!klaxon) return;
      const t = ctxSon.currentTime + 0.02;
      [[0, 0.26], [0.34, 0.26], [0.68, null]].forEach(([dec, duree]) => {
        const s = ctxSon.createBufferSource(); s.buffer = klaxon;
        const g = ctxSon.createGain(); g.gain.value = 0.7;
        if (duree) { g.gain.setValueAtTime(0.7, t + dec + duree - 0.03); g.gain.linearRampToValueAtTime(0, t + dec + duree); }
        s.connect(g); g.connect(ctxSon.destination);
        s.start(t + dec); if (duree) s.stop(t + dec + duree + 0.01);
      });
    };
    klaxon ? jouer() : chargerKlaxon().then(jouer);
  } catch (e) {}
}
function grandEffet() {
  bruitScratch();
  const fx = $('#pull-fx');
  fx.classList.remove('go'); void fx.offsetWidth; fx.classList.add('go');
  setTimeout(() => fx.classList.remove('go'), 900);
  const r = $('#t-pullup').getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const couleurs = ['#ff2d6f', '#2de2ff', '#ffd23f', '#ffffff', '#6f88ff'];
  for (let k = 0; k < 26; k++) {
    const s = document.createElement('i'); s.className = 'etincelle';
    const a = Math.random() * Math.PI * 2, dist = 60 + Math.random() * 160;
    s.style.cssText = `left:${cx}px;top:${cy}px;--x:${Math.cos(a) * dist * 1.4}px;--y:${Math.sin(a) * dist - 40}px;--c:${couleurs[k % couleurs.length]}`;
    document.body.appendChild(s); setTimeout(() => s.remove(), 800);
  }
}
$('#t-annuler').addEventListener('click', annuler);
$('#t-lecture').addEventListener('click', () => {
  const st = lecteur.getPlayerState();
  if (st === YT.PlayerState.PLAYING) lecteur.pauseVideo(); else lecteur.playVideo();
});
$('#t-recul').addEventListener('click', () => lecteur.seekTo(Math.max(0, lecteur.getCurrentTime() - 10), true));
$('#t-avance').addEventListener('click', () => lecteur.seekTo(lecteur.getCurrentTime() + 30, true));
$('#copier').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(texteExport()); toast('Copié. Colle-le dans la conversation avec Claude.'); }
  catch (e) { toast('Copie impossible : utilise « Télécharger la liste ».'); }
});
$('#copier-code').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(codeExport()); toast('Copié. À coller dans data.js, avant le ]; final.'); }
  catch (e) { toast('Copie impossible : utilise « Télécharger la liste ».'); }
});
$('#telecharger').addEventListener('click', () => {
  telecharger(T.active === SITE ? 'music-discovery-a-retirer.txt' : 'music-discovery-oui.txt', texteExport() + (T.active === SITE ? '' : '\n\n--- format data.js ---\n' + codeExport()));
});
$('#ouvrir-reecoute').addEventListener('click', ouvrirReecoute);
$('#revue-reecoute').addEventListener('click', ouvrirReecoute);
$('#ecrire-tard').addEventListener('click', () => { R.source = 'oui'; R.filtre = 'tard'; sauverR(); if (!R.actif) entrerRevision(); });
$('#revoir-passes').addEventListener('click', () => {
  const l = L();
  Object.keys(l.decisions).forEach(id => { if (l.decisions[id] === 'passe') delete l.decisions[id]; });
  sauver(); ouvrirTable();
});
$('#opt-bilan').checked = (() => { try { return localStorage.getItem('md-tri-bilan') !== '0'; } catch (e) { return true; } })();
$('#opt-bilan').addEventListener('change', () => { try { localStorage.setItem('md-tri-bilan', $('#opt-bilan').checked ? '1' : '0'); } catch (e) {} });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#voile').hidden) return fermerRevue();
  if (e.target.matches('textarea, input, summary')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!$('#voile').hidden) return;
  const k = e.key;
  if (R.actif) {
    if (k === 'ArrowRight') { e.preventDefault(); revisionSuivant(); }
    else if (k === 'ArrowLeft') { e.preventDefault(); revisionPrecedent(); }
    else if (k === 'Enter') { e.preventDefault(); const n = $('#note'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
    else if (k === 'c' || k === 'C') { e.preventDefault(); basculerCoeur(); majRevisionBarre(); }
    else if (k === ' ') { e.preventDefault(); $('#t-lecture').click(); }
    else if (k === 'p' || k === 'P') { e.preventDefault(); pullUp(); }
    else if (k === 'r' || k === 'R') { e.preventDefault(); basculerReecoute(); }
    else if (k === 'ArrowUp') { e.preventDefault(); $('#t-avance').click(); }
    return;
  }
  if (!$('#bilan').hidden) { if (k === 'Enter' && e.target.tagName !== 'LI') { e.preventDefault(); $('#bilan-suite').click(); } return; }
  if ($('#table').hidden) return;
  if (k === 'ArrowRight' || k === 'o' || k === 'O') { e.preventDefault(); decider('oui'); }
  else if (k === 'ArrowLeft' || k === 'n' || k === 'N') { e.preventDefault(); decider('non'); }
  else if (k === 'ArrowDown') { e.preventDefault(); decider('passe'); }
  else if (k === 't' || k === 'T') { e.preventDefault(); ouiPlusTard(); }
  else if (k === 'p' || k === 'P') { e.preventDefault(); pullUp(); }
  else if (k === 'r' || k === 'R') { e.preventDefault(); basculerReecoute(); }
  else if (k === 'ArrowUp') { e.preventDefault(); $('#t-avance').click(); }
  else if (k === 'c' || k === 'C') { e.preventDefault(); basculerCoeur(); }
  else if (k === ' ') { e.preventDefault(); $('#t-lecture').click(); }
  else if (k === 'z' || k === 'Z' || k === 'Backspace') { e.preventDefault(); annuler(); }
});

/* ─────────── la carte se fait glisser : à droite = oui, à gauche = non ─────────── */
const carte = $('#carte');
let glisse = null;
const SEUIL = 110;
function reposCarte() { carte.style.transform = ''; carte.style.setProperty('--g', 0); }
carte.addEventListener('pointerdown', e => {
  if ((e.pointerType === 'mouse' && e.button !== 0) || $('#table').hidden || !courant) return;
  if (e.target.closest('a, button')) return;
  glisse = { x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0, actif: false };
});
carte.addEventListener('pointermove', e => {
  if (!glisse || e.pointerId !== glisse.id) return;
  const dx = e.clientX - glisse.x, dy = e.clientY - glisse.y;
  if (!glisse.actif) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { glisse = null; return; }
    if (Math.abs(dx) < 10) return;
    glisse.actif = true;
    try { carte.setPointerCapture(e.pointerId); } catch (err) {}
    carte.classList.remove('retour', 'envol', 'entre'); carte.classList.add('glisse');
  }
  glisse.dx = dx;
  carte.style.transform = `translateX(${dx}px) rotate(${dx / 28}deg)`;
  carte.style.setProperty('--g', Math.max(-1, Math.min(1, dx / SEUIL)).toFixed(2));
});
const finGlisse = e => {
  if (!glisse || e.pointerId !== glisse.id) return;
  const g = glisse; glisse = null;
  carte.classList.remove('glisse');
  if (!g.actif) return;
  if (e.type !== 'pointercancel' && Math.abs(g.dx) > SEUIL) {
    const v = g.dx > 0 ? 'oui' : 'non';
    carte.classList.add('envol');
    carte.style.transform = `translateX(${g.dx > 0 ? 130 : -130}%) rotate(${g.dx > 0 ? 12 : -12}deg)`;
    setTimeout(() => { carte.classList.remove('envol'); reposCarte(); decider(v); }, 190);
  } else {
    carte.classList.add('retour'); reposCarte();
    setTimeout(() => carte.classList.remove('retour'), 260);
  }
};
carte.addEventListener('pointerup', finGlisse);
carte.addEventListener('pointercancel', finGlisse);

// rien ne se perd si on ferme l'onglet en plein commentaire
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(saveNote); sauver(); } });
window.addEventListener('pagehide', () => { clearTimeout(saveNote); sauver(); });

// sur iPhone, Safari bloque les cookies YouTube dans les vidéos intégrées : Premium n'y est pas reconnu
if (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) $('#avis-ios').hidden = false;
// l'option « ordre aléatoire » est retenue
try { $('#opt-hasard').checked = localStorage.getItem('md-tri-hasard') === '1'; } catch (e) {}
$('#opt-hasard').addEventListener('change', () => { try { localStorage.setItem('md-tri-hasard', $('#opt-hasard').checked ? '1' : '0'); } catch (e) {} chargerTout(); });
// une playlist marquée « finie » à 200 morceaux (avant le miroir) : on retente la suite à la prochaine reprise
Object.values(T.listes).forEach(l => { if (l.list && l.ids.length >= 199 && l.ids.length <= 200 && l.complet && !l.total) l.complet = false; });
/* ─────────── le mode révision : réécouter ses morceaux un par un et les commenter ───────────
   Les morceaux du site et tes « oui » de toutes les playlists. Pas de vert ni de rouge ici :
   on écoute, on écrit, on passe au suivant. */
const RV_SOURCES = [['tout', 'Tout'], ['site', 'Le site'], ['oui', 'Mes oui']];
const RV_FILTRES = [['tard', 'À commenter (plus tard)'], ['sans', 'Sans commentaire'], ['avec', 'Avec commentaire'], ['coeur', '★ Coups de cœur'], ['tous', 'Tous']];
Object.assign(R, (() => { try { return JSON.parse(localStorage.getItem('md-tri-revision')) || {}; } catch (e) { return {}; } })(), { actif: false, file: [], i: 0, infos: {} });
R.source = R.source || 'tout'; R.filtre = R.filtre || 'sans';
const sauverR = () => { try { localStorage.setItem('md-tri-revision', JSON.stringify({ source: R.source, filtre: R.filtre, dernier: R.dernier || null })); } catch (e) {} };
const noteDe = id => T.notes[id] !== undefined ? T.notes[id] : (NOTE_SITE[id] || '');
function poolRevision(source) {
  const infos = {}, ids = [];
  const ajoute = (id, i) => { if (!id || infos[id]) return; infos[id] = i; ids.push(id); };
  if (source !== 'oui') {
    const sl = T.listes[SITE];
    MORC.forEach(m => { const id = idDe(m.lien); if (id && !(sl && sl.decisions[id] === 'non')) ajoute(id, { titre: m.titre, artiste: m.artiste, site: true }); });
  }
  if (source !== 'site') {
    SOURCES().forEach(([, l]) => {
      l.ids.forEach(id => { if (l.decisions[id] === 'oui') ajoute(id, l.infos[id] || {}); });
    });
  }
  return { ids, infos };
}
function fileRevision() {
  const { ids, infos } = poolRevision(R.source);
  R.infos = infos;
  return ids.filter(id => R.filtre === 'tard' ? !!T.tard[id] && !aplati(noteDe(id)) : R.filtre === 'sans' ? !aplati(noteDe(id)) : R.filtre === 'avec' ? !!aplati(noteDe(id)) : R.filtre === 'coeur' ? !!T.coeurs[id] : true);
}
function majRevisionBarre() {
  const compte = src => poolRevision(src).ids.length;
  $('#rv-sources').innerHTML = RV_SOURCES.map(([k, nom]) => `<button class="filtre" data-rv-source="${k}" aria-pressed="${R.source === k}">${nom} (${compte(k)})</button>`).join('');
  $('#rv-filtres').innerHTML = RV_FILTRES.map(([k, nom]) => `<button class="filtre" data-rv-filtre="${k}" aria-pressed="${R.filtre === k}">${nom}</button>`).join('');
  const n = R.file.length;
  $('#rv-position').textContent = n && R.i < n ? `${R.i + 1} sur ${n}` : '';
  const dernier = R.i >= n - 1;
  $('#rv-suiv').classList.toggle('fin', dernier);
  $('#rv-suiv').firstChild.textContent = dernier ? 'Terminer ' : 'Suivant → ';
  $('#rv-prec').disabled = R.i <= 0;
}
function entrerRevision() {
  if (!pret) return toast('Le lecteur se prépare, une seconde.');
  R.actif = true;
  R.file = fileRevision();
  const k = R.file.indexOf(R.dernier);
  R.i = k >= 0 ? k : 0;
  document.body.classList.add('revision');
  replierCharger(true);
  $('#bilan').hidden = true; $('#fin').hidden = true; $('#export').hidden = true; $('#table').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (!R.file.length) return videRevision();
  ouvrirRevision();
}
function ouvrirRevision() {
  const id = R.file[R.i];
  if (!id) return videRevision();
  courant = id; R.dernier = id; sauverR();
  const i = R.infos[id] || {};
  lecteur.loadVideoById({ videoId: id, startSeconds: 0 });
  $('#titre').textContent = i.titre || i.brut || id;
  $('#artiste').textContent = i.artiste || '';
  $('#chaine').hidden = true;
  $('#refus').hidden = !i.refus;
  $('#propre').hidden = true;
  $('#lien-yt').href = `https://www.youtube.com/watch?v=${id}`;
  $('#lien-ytm').href = `https://music.youtube.com/watch?v=${id}`;
  majMediaSession(i);
  const c = $('#carte'); c.classList.remove('entre'); void c.offsetWidth; c.classList.add('entre');
  majMot();
  majRevisionBarre();
}
function videRevision() {
  courant = null;
  try { lecteur.stopVideo(); } catch (e) {}
  $('#titre').textContent = (R.filtre === 'sans' || R.filtre === 'tard') ? 'Tout est commenté ici.' : 'Rien ici pour l\'instant.';
  $('#artiste').textContent = 'Choisis un autre filtre au-dessus.';
  $('#refus').hidden = true;
  $('#note').value = '';
  majRevisionBarre();
}
function revisionSuivant() {
  if (!R.actif) return;
  clearTimeout(saveNote); sauver();
  if (R.i >= R.file.length - 1) return finRevision();
  R.i++; ouvrirRevision();
}
function revisionPrecedent() {
  if (!R.actif || R.i <= 0) return;
  clearTimeout(saveNote); sauver();
  R.i = Math.min(R.i, R.file.length) - 1; ouvrirRevision();
}
function finRevision() {
  courant = null;
  try { lecteur.stopVideo(); } catch (e) {}
  const n = changementsRevision().length;
  $('#titre').textContent = 'Révision terminée.';
  $('#artiste').textContent = n ? `${n} morceau${n > 1 ? 'x' : ''} avec un commentaire nouveau ou retouché. Touche « Copier mes commentaires pour Claude », puis colle-le dans la conversation.` : 'Rien de changé cette fois-ci.';
  $('#note').value = '';
  R.dernier = null; sauverR();
  R.i = R.file.length;
  majRevisionBarre();
}
function quitterRevision() {
  clearTimeout(saveNote); sauver();
  R.actif = false;
  document.body.classList.remove('revision');
  try { lecteur.pauseVideo(); } catch (e) {}
  if (L()) ouvrirTable();
  else { courant = null; $('#table').hidden = true; replierCharger(false); }
}
// ce qui a changé : commentaire écrit ou retouché, coup de cœur, ressenti
function changementsRevision() {
  const { ids, infos } = poolRevision('tout');
  return ids.filter(id => aplati(noteDe(id)) !== aplati(NOTE_SITE[id]) || T.coeurs[id] || T.ressentis[id]).map(id => ({ id, ...infos[id] }));
}
function texteRevision() {
  const l = changementsRevision();
  return `Commentaires de la révision (${l.length}) :\n` + l.map(m => {
    const n = aplati(noteDe(m.id));
    const p = [n ? `note : « ${n} »` : (NOTE_SITE[m.id] ? 'note effacée' : '')];
    if (T.coeurs[m.id]) p.push('★ coup de cœur');
    const r = T.ressentis[m.id]; if (r) p.push(`énergie ${r.energie}, étrange ${r.etrange}, danse ${r.danse}`);
    return `${m.artiste || '?'} | ${m.titre || m.brut || '?'} | https://music.youtube.com/watch?v=${m.id}${m.site ? '' : ' | (pas encore sur le site)'} | ${p.filter(Boolean).join(' | ')}`;
  }).join('\n');
}
$('#ouvrir-revision').addEventListener('click', () => R.actif ? quitterRevision() : entrerRevision());
$('#rv-quitter').addEventListener('click', quitterRevision);
$('#rv-suiv').addEventListener('click', revisionSuivant);
$('#rv-prec').addEventListener('click', revisionPrecedent);
$('#coeur').addEventListener('click', () => { if (R.actif) majRevisionBarre(); });
$('#rv-auto').checked = (() => { try { return localStorage.getItem('md-tri-rv-auto') !== '0'; } catch (e) { return true; } })();
$('#rv-auto').addEventListener('change', () => { try { localStorage.setItem('md-tri-rv-auto', $('#rv-auto').checked ? '1' : '0'); } catch (e) {} });
$('#revision-barre').addEventListener('click', e => {
  const s = e.target.closest('[data-rv-source]'), f = e.target.closest('[data-rv-filtre]');
  if (!s && !f) return;
  if (s) R.source = s.dataset.rvSource;
  if (f) R.filtre = f.dataset.rvFiltre;
  sauverR();
  const garde = courant;
  R.file = fileRevision();
  const k = R.file.indexOf(garde);
  if (k >= 0) { R.i = k; majRevisionBarre(); }       // le morceau en cours reste : on ne coupe pas l'écoute
  else { R.i = 0; R.file.length ? ouvrirRevision() : videRevision(); }
});
$('#rv-copier').addEventListener('click', async () => {
  if (!changementsRevision().length) return toast('Aucun commentaire nouveau pour l\'instant.');
  const t = texteRevision();
  try { await navigator.clipboard.writeText(t); toast('Copié. Colle-le dans la conversation avec Claude.'); }
  catch (e) { telecharger('music-discovery-commentaires.txt', t); toast('Copie impossible : le fichier est téléchargé à la place.'); }
});

// reprise : ce qui est déjà en mémoire
if (restaureAuto) { sauver(); setTimeout(() => toast('Ta progression avait disparu : elle a été reprise depuis la copie de secours.'), 400); }
rendreListes();
majObjectif();
const nTries = Object.keys(dejaTries()).length;
if (nTries) $('#memoire').textContent = `${nTries} morceau${nTries > 1 ? 'x' : ''} déjà trié${nTries > 1 ? 's' : ''} en mémoire dans ce navigateur, plus les ${DEJA.size} du site : ils ne te seront plus reproposés, même dans une autre playlist.`;
// la dernière playlist collée revient toute seule : il n'y a plus qu'à appuyer sur Charger
if (T.derniere) $('#entree').value = T.derniere;
if (T.active && T.listes[T.active]) $('#entree').placeholder = 'Colle une nouvelle playlist, ou la même pour la reprendre là où tu t\'es arrêté.';


/* ─────────── synchro automatique par GitHub (un gist secret) ───────────
   Le jeton n'est jamais dans le site : il est collé par toi et reste dans ce navigateur. */
const FICHIER = 'table-de-tri.txt';
const gh = (chemin, opts = {}) => fetch('https://api.github.com' + chemin, Object.assign({}, opts, {
  headers: Object.assign({ Authorization: 'Bearer ' + sync.token, Accept: 'application/vnd.github+json' }, opts.body ? { 'Content-Type': 'application/json' } : {})
}));
function etatSync(t) { $('#sync-etat').textContent = t ? '· ' + t : ''; }
function majSyncUI() {
  $('#sync-off').hidden = !!sync; $('#sync-on').hidden = !sync;
  if (!sync) etatSync('désactivée');
}
async function lireDistant() {
  const r = await gh('/gists/' + sync.gist, { cache: 'no-store' });
  if (r.status === 401) throw new Error('jeton');
  if (!r.ok) throw new Error('reseau');
  const g = await r.json(), f = g.files && g.files[FICHIER];
  if (!f) return null;
  const txt = f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content;
  return estCode(txt) ? depuisCode(txt) : null;
}
async function synchroniser(muetteSiErreur) {
  if (!sync || syncEnCours || muet) return;
  syncEnCours = true; etatSync('en cours…');
  try {
    const distant = await lireDistant();
    if (distant) {
      const avant = JSON.stringify(T);
      sync.pause = true; fusionnerEtat(distant); sync.pause = false;
      if (JSON.stringify(T) !== avant && !courant) rendreListes();
    }
    const r = await gh('/gists/' + sync.gist, { method: 'PATCH', body: JSON.stringify({ files: { [FICHIER]: { content: await versCode() } } }) });
    if (!r.ok) throw new Error(r.status === 401 ? 'jeton' : 'reseau');
    syncDerniere = Date.now();
    etatSync('à jour (' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ')');
  } catch (e) {
    sync.pause = false;
    etatSync(e.message === 'jeton' ? 'jeton refusé : recolle-le' : 'hors ligne, nouvel essai plus tard');
    if (!muetteSiErreur && e.message === 'jeton') toast('Synchro : GitHub refuse le jeton.');
  }
  syncEnCours = false;
}
function planifierSynchro() {
  if (!sync || sync.pause) return;
  clearTimeout(syncMinuterie);
  syncMinuterie = setTimeout(() => synchroniser(true), 3000);
}
$('#sync-activer').addEventListener('click', async () => {
  const v = $('#sync-cle').value.trim();
  if (!v) return toast('Colle ton jeton GitHub ou le code d\'appairage.');
  try {
    if (v.startsWith('MDSYNC:')) {
      const [token, gist] = atob(v.slice(7)).split('|');
      sync = { token, gist };
    } else {
      sync = { token: v, gist: null };
      const r = await gh('/gists', { method: 'POST', body: JSON.stringify({ public: false, description: 'Music Discovery · table de tri (synchro)', files: { [FICHIER]: { content: await versCode() } } }) });
      if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'jeton' : 'reseau');
      sync.gist = (await r.json()).id;
    }
    localStorage.setItem(SYNC, JSON.stringify({ token: sync.token, gist: sync.gist }));
    $('#sync-cle').value = '';
    majSyncUI();
    await synchroniser();
    toast(v.startsWith('MDSYNC:') ? 'Synchro activée : cet appareil est relié à l\'autre.' : 'Synchro activée. Copie le code d\'appairage pour ton autre appareil.');
  } catch (e) {
    sync = null; majSyncUI();
    toast(e.message === 'jeton' ? 'GitHub refuse ce jeton : vérifie qu\'il a le droit « Gists ».' : 'Impossible de joindre GitHub pour l\'instant.');
  }
});
$('#sync-maintenant').addEventListener('click', () => synchroniser());
$('#sync-appairage').addEventListener('click', async () => {
  const code = 'MDSYNC:' + btoa(sync.token + '|' + sync.gist);
  try { await navigator.clipboard.writeText(code); toast('Code d\'appairage copié. Colle-le sur l\'autre appareil, puis « Activer ».'); }
  catch (e) { $('#sync-cle').value = code; toast('Copie refusée : le code est dans le champ, copie-le à la main.'); }
});
$('#sync-arreter').addEventListener('click', () => {
  localStorage.removeItem(SYNC); sync = null; majSyncUI();
  toast('Synchro arrêtée sur cet appareil. Ta progression reste ici.');
});
majSyncUI();
if (sync) {
  synchroniser(true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - syncDerniere > 5000) synchroniser(true); });
  setInterval(() => { if (document.visibilityState === 'visible') synchroniser(true); }, 60000);
}
})();
