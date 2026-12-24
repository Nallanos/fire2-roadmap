/* fire2-quest : moteur du jeu. Aucune requête réseau, aucune dépendance.
   Règles tenues par ce fichier :
   - l'XP ne vient que d'une preuve acceptée par `verifier` (jamais d'un commit, d'une durée, d'un clic) ;
   - rien ne baisse avec le temps : aucune date n'entre dans un calcul, les dates servent seulement au carnet ;
   - toute la progression tient dans un objet JSON, exportable et importable. */
(() => {
'use strict';

const D = window.FIRE2_DONNEES;
const M = window.FIRE2_MACHINE;
const CLE = 'fire2-quest';
const VERSION = 1;
const { nettoyer, extraire } = window.FIRE2_JUGE;
const verifier = (t, brut) => window.FIRE2_JUGE.juger(t, brut, jeton(t.id));

const taches = D.etapes.flatMap(e => e.taches.map(t => ({ ...t, etape: e.id })));
const parId = new Map(taches.map(t => [t.id, t]));
const etapeDe = id => D.etapes.find(e => e.id === parId.get(id)?.etape);
const essentielles = taches.filter(t => !t.option);
/* Les paliers se mesurent sur l'essentiel : une tâche en option rapporte ses XP, elle n'éloigne jamais le but. */
const XP_TOTAL = essentielles.reduce((n, t) => n + xpDe(t), 0);

const PALIERS = [
  [0, 'Veilleuse'], [0.03, 'Allumette'], [0.08, 'Bougie'], [0.16, 'Lanterne'], [0.27, 'Lampe d’atelier'],
  [0.4, 'Réverbère'], [0.55, 'Projecteur'], [0.72, 'Sémaphore'], [0.88, 'Phare'], [1, 'Plein jour'],
];

function xpDe(t) { return t.demo ? 50 : Math.round(t.minutes / 6); }

/* ---------- état ---------- */

const vide = () => ({
  v: VERSION, preuves: {}, essais: {}, predictions: {}, mots: {}, jetons: {}, indices: {}, cartes: {}, temps: {},
  courante: null, seances: 0, depuisExport: 0, reglages: { calme: false, temps: 90 },
});

let etat = vide();
let memoireOk = true;
/* Une sauvegarde qu'on ne sait pas lire n'est jamais écrasée : elle reste sous sa clé, et le jeu cesse d'écrire. */
let illisible = '';

function charger() {
  let brut = null;
  try {
    brut = localStorage.getItem(CLE);
    localStorage.setItem(CLE + '-essai', '1');
    localStorage.removeItem(CLE + '-essai');
  } catch (e) { memoireOk = false; }
  if (!brut) return;
  try { etat = migrer(JSON.parse(brut)); } catch (e) { illisible = brut; }
}

function migrer(o) {
  if (!o || typeof o !== 'object' || o.v !== VERSION || typeof o.preuves !== 'object' || !o.preuves) {
    throw new Error(o?.v > VERSION ? 'Cette sauvegarde vient d’une version plus récente du jeu.' : 'Ce fichier n’est pas une sauvegarde de fire2-quest.');
  }
  const objet = x => x && typeof x === 'object' && !Array.isArray(x);
  const date = x => typeof x.le === 'string' && !Number.isNaN(Date.parse(x.le));
  if (!objet(o.preuves) || !Object.values(o.preuves).every(p => objet(p) && date(p))
    || !Object.values(o.essais || {}).every(l => Array.isArray(l) && l.every(x => objet(x) && date(x) && Array.isArray(x.manque)))) {
    throw new Error('Cette sauvegarde est abîmée : ses preuves ou ses essais n’ont pas la forme attendue.');
  }
  const n = vide();
  for (const k of Object.keys(n)) if (o[k] !== undefined && o[k] !== null && typeof o[k] === typeof n[k]) n[k] = o[k];
  if (typeof o.courante === 'string') n.courante = o.courante;
  n.reglages = { ...vide().reglages, ...(o.reglages || {}) };
  const garderSi = (k, ok) => { n[k] = Object.fromEntries(Object.entries(n[k]).filter(([, v]) => ok(v))); };
  garderSi('mots', v => typeof v === 'string');
  garderSi('predictions', v => objet(v) && typeof v.v === 'string');
  garderSi('cartes', v => objet(v) && Number.isFinite(v.prochaine));
  for (const p of Object.values(n.preuves)) {
    p.xp = Number(p.xp) || 0;
    if (p.mesures) p.mesures = Array.isArray(p.mesures) ? p.mesures.filter(m => Number.isFinite(m?.v)) : [];
  }
  return n;
}

function sauver() {
  if (illisible) return;
  try { localStorage.setItem(CLE, JSON.stringify(etat)); memoireOk = true; }
  catch (e) { memoireOk = false; }
  $('#alerte-memoire').hidden = memoireOk;
}

/* ---------- lecture de l'état ---------- */

const prouvee = id => Boolean(etat.preuves[id]);
const alaMain = id => Boolean(etat.preuves[id]?.main);
const manquants = t => (t.deps || []).filter(d => parId.has(d) && !prouvee(d));
const ouverte = t => !prouvee(t.id) && manquants(t).length === 0;
const xpSur = l => l.reduce((n, t) => n + (prouvee(t.id) && !alaMain(t.id) ? xpDe(t) : 0), 0);
const xpActuel = () => xpSur(taches);
const palierActuel = () => palier(xpSur(essentielles));
/* Temps réel noté par le joueur, en minutes. Le rapport sur le prévu l'aide à estimer, rien d'autre. */
const TEMPS = [60, 120, 180, 240, 360];
function rythme() {
  const l = taches.filter(t => etat.temps[t.id]), somme = (x, f) => x.reduce((n, t) => n + f(t), 0);
  if (l.length < 3) return null;
  const rapport = somme(l, t => etat.temps[t.id]) / somme(l, t => t.minutes);
  return { n: l.length, rapport };
}
const toutFini = () => essentielles.every(t => prouvee(t.id));
const etapeFinie = e => e.taches.filter(t => t.demo).every(t => prouvee(t.id));

function palier(xp) {
  const part = XP_TOTAL ? xp / XP_TOTAL : 0;
  let i = 0;
  while (i + 1 < PALIERS.length && part >= PALIERS[i + 1][0]) i++;
  const suivant = PALIERS[i + 1];
  return { nom: PALIERS[i][1], suivant: suivant && { nom: suivant[1], xp: Math.ceil(suivant[0] * XP_TOTAL) }, debut: Math.ceil(PALIERS[i][0] * XP_TOTAL) };
}

function prochaine() {
  const c = parId.get(etat.courante);
  if (c && !prouvee(c.id)) return c;
  if (c) {
    const meme = suiteDe(t => t.etape === c.etape);
    if (meme) return meme;
  }
  return suiteDe(() => true);
}
/* L'essentiel d'abord ; une option ne se propose d'elle-même que quand tout l'essentiel est prouvé. */
function suiteDe(garde) {
  return essentielles.find(t => ouverte(t) && garde(t)) || (toutFini() ? taches.find(t => ouverte(t) && garde(t)) : null) || null;
}

/* Trois propositions au plus : la suite logique, une plus courte, un pas de côté. */
function propositions(minutes) {
  const libres = taches.filter(t => ouverte(t) && t.minutes <= minutes);
  const suite = prochaine();
  const sortie = [];
  const ajouter = (t, raison) => { if (t && !sortie.some(x => x.t.id === t.id)) sortie.push({ t, raison }); };
  if (suite) ajouter(suite, suite.minutes <= minutes ? 'la suite logique' : 'plus long que ton temps, arrête-toi où tu veux');
  const autres = libres.filter(t => t.id !== suite?.id && !t.option);
  ajouter(autres.find(t => t.etape === suite?.etape), 'dans la même étape');
  ajouter([...autres].filter(t => t.minutes <= 60).sort((a, b) => a.minutes - b.minutes)[0], 'la plus courte');
  ajouter(autres.find(t => t.etape !== suite?.etape) || libres.find(t => t.option), 'un pas de côté');
  return sortie.slice(0, 3);
}

/* ---------- preuve ---------- */

const ALPHABET = 'ACDEFGHJKLMNPQRTUVWXY34679';
function jeton(id) {
  if (!etat.jetons[id]) {
    const octets = crypto.getRandomValues(new Uint8Array(5));
    etat.jetons[id] = Array.from(octets, o => ALPHABET[o % ALPHABET.length]).join('');
    sauver();
  }
  return etat.jetons[id];
}

const commande = t =>
  `{ echo "fire2-quest ${t.id} ${jeton(t.id)}"\n${t.preuve.commandes.trim()}\n} 2>&1 | tee /tmp/fire2-quest-${t.id}.txt`;

function accepter(t, r) {
  const avant = etat.preuves[t.id], premiere = !avant || Boolean(avant.main);
  const le = new Date().toISOString();
  etat.preuves[t.id] = { le, sortie: r.extrait, xp: xpDe(t) };
  const mesures = [...(avant?.mesures || []), ...(r.mesure === null ? [] : [{ le, v: r.mesure }])];
  if (mesures.length) etat.preuves[t.id].mesures = mesures;
  if (t.question && !etat.cartes[t.id]) etat.cartes[t.id] = { vues: 0, prochaine: etat.seances + 1 };
  delete etat.jetons[t.id];
  etat.depuisExport++;
  const suite = suiteDe(x => x.etape === t.etape) || suiteDe(() => true);
  etat.courante = suite ? suite.id : t.id;
  sauver();
  return premiere;
}

function refuser(t, r) {
  const liste = etat.essais[t.id] || (etat.essais[t.id] = []);
  const lignes = r.extrait.split('\n').filter(l => l.trim());
  liste.push({ le: new Date().toISOString(), manque: r.controles.filter(c => !c.ok).map(c => c.libelle), fin: lignes.slice(-6).join('\n') });
  if (liste.length > 12) liste.shift();
  sauver();
}

/* ---------- séances et rappels : comptés en séances de travail, jamais en jours ---------- */

let seanceOuverte = false;
function ouvrirSeance() {
  if (seanceOuverte) return;
  seanceOuverte = true;
  etat.seances++;
  sauver();
}
const ECARTS = [1, 4, 12];
function carteDue() {
  const id = Object.keys(etat.cartes).find(k => parId.has(k) && prouvee(k) && !etat.cartes[k].sue && etat.cartes[k].prochaine <= etat.seances);
  return id ? parId.get(id) : null;
}
function repondreCarte(id, su) {
  const c = etat.cartes[id];
  c.vues = su ? c.vues + 1 : 0;
  if (c.vues >= ECARTS.length) c.sue = true;
  c.prochaine = etat.seances + ECARTS[Math.min(c.vues, ECARTS.length - 1)];
  sauver();
}

/* ---------- sauvegarde ---------- */

function telecharger(nom, contenu, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenu], { type }));
  a.download = nom;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const jourISO = () => new Date().toISOString().slice(0, 10);

function exporter() {
  etat.depuisExport = 0;
  sauver();
  telecharger(`fire2-quest-${jourISO()}.json`, JSON.stringify(etat, null, 1), 'application/json');
}

function importer(texte) {
  const avant = etat;
  etat = migrer(JSON.parse(texte));
  ui.tache = null; ui.zone = null; ui.resultat = null; ui.collage = '';
  try { rendre(); } catch (e) { etat = avant; rendre(); throw new Error('Cette sauvegarde est abîmée. Ta progression n’a pas changé.'); }
  illisible = '';
  sauver();
  rendreBandeau();
}

function carnetMarkdown() {
  const l = [`# Carnet fire2-quest`, '', `${xpActuel()} XP. Chaque entrée porte la sortie qui la prouve.`, ''];
  for (const e of D.etapes) {
    const faites = e.taches.filter(t => prouvee(t.id));
    if (!faites.length) continue;
    l.push(`## ${e.id}. ${e.titre}`, '');
    if (etapeFinie(e)) l.push(`Acquis : ${e.capacite}`, '');
    for (const t of faites) {
      const p = etat.preuves[t.id];
      l.push(`### ${t.id} ${t.titre}`, '', p.main ? `Validée à la main le ${p.le.slice(0, 10)} : ${p.main}` : `Prouvée le ${p.le.slice(0, 10)}.`, '');
      if (etat.temps[t.id]) l.push(`Temps réel : ${duree(etat.temps[t.id])}, prévu ${duree(t.minutes)}.`, '');
      if (etat.predictions[t.id]) l.push(`Pari : ${etat.predictions[t.id].v}`, '');
      if (p.mesures && t.preuve.mesure) l.push(`Mesuré : ${p.mesures.map(m => `${m.v} ${t.preuve.mesure.unite}`).join(', ')}`, '');
      if (etat.mots[t.id]) l.push(`Note : ${etat.mots[t.id]}`, '');
      if (p.sortie) l.push('```text', p.sortie.replace(/```/g, "'''"), '```', '');
    }
  }
  return l.join('\n');
}

/* ---------- rendu ---------- */

const $ = (s, r = document) => r.querySelector(s);
const echap = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Texte riche minimal : `code`, et **gras** dans les seuls textes du guide. */
const insecables = s => s.replace(/ ([:;?!»%])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const riche = s => echap(s).split(/`([^`]+)`/).map((x, i) => (i % 2 ? `<code>${x}</code>` : insecables(x))).join('');
const gras = s => riche(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const dateLisible = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const duree = m => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m / 60} h`);

const ICONES = {
  oui: '<path d="M3 8.5l3.2 3.2L13 4.8"/>',
  non: '<path d="M4 4l8 8M12 4l-8 8"/>',
  copier: '<path d="M5.5 5.5V3h7.5v7.5h-2.5M3 5.5h7.5V13H3z"/>',
  drapeau: '<path d="M4 14V2.5h8L10 5.75 12 9H4"/>',
  main: '<path d="M3 13l1-3.5L11 2.5l2.5 2.5-7 7z"/>',
  suite: '<path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5"/>',
  sauver: '<path d="M8 2.5v7M5 6.8L8 9.8l3-3M3 12.8h10"/>',
};
const icone = n => `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true">${ICONES[n]}</svg>`;

const ui = { vue: 'machine', zone: null, tache: null, resultat: null, collage: '', points: {}, main: false, prop: false, eclat: null };

function statut(t) {
  if (alaMain(t.id)) return 'main';
  if (prouvee(t.id)) return 'prouvee';
  if (etat.essais[t.id]?.length || etat.courante === t.id) return 'encours';
  return ouverte(t) ? 'ouverte' : 'apres';
}
const MOT_STATUT = { main: 'validée à la main', prouvee: 'prouvée', encours: 'en cours', ouverte: 'ouverte', apres: 'pour plus tard' };

function rendre() {
  rendreBandeau();
  rendreVue();
  rendrePanneau();
  rendreEtages();
}

function rendreBandeau() {
  const xp = xpActuel(), p = palierActuel(), bonus = xp - xpSur(essentielles);
  const but = (p.suivant ? p.suivant.xp : XP_TOTAL) + bonus;
  const part = p.suivant ? Math.max(0, Math.min(1, (xp - bonus - p.debut) / Math.max(1, p.suivant.xp - p.debut))) : 1;
  $('#xp').innerHTML = `<span class="xp-nom">${p.nom}</span>
    <span class="xp-barre" role="img" aria-label="${xp} XP, ${p.suivant ? `prochain palier ${p.suivant.nom} à ${but}` : 'dernier palier'}"><i style="transform:scaleX(${part})"></i></span>
    <span class="xp-val" title="${p.suivant ? `Prochain palier, ${p.suivant.nom} : ${but} XP` : 'Tout l’essentiel est prouvé'}">${xp}<small>${p.suivant ? ` / ${but}` : ''} XP</small></span>`;
  for (const b of document.querySelectorAll('[data-vue]')) b.setAttribute('aria-current', b.dataset.vue === ui.vue ? 'page' : 'false');
  $('#alerte-memoire').hidden = memoireOk;
  $('#alerte-illisible').hidden = !illisible;
  document.body.dataset.vue = ui.vue;
  document.documentElement.classList.toggle('calme', etat.reglages.calme);
}

function rendreEtages() {
  const barre = $('#etages'), x = barre.scrollLeft;
  const bouton = e => {
    const l = e.taches.filter(t => !t.option), n = l.length, f = l.filter(t => prouvee(t.id)).length;
    const ici = parId.get(etat.courante)?.etape === e.id;
    return `<button type="button" class="etage${ui.zone === e.id ? ' vise' : ''}${f === n ? ' plein' : ''}${ici ? ' ici' : ''}" data-act="zone" data-id="${e.id}"
      aria-pressed="${ui.zone === e.id}" aria-label="Étape ${e.id}, ${echap(e.titre)}, ${f} tâches prouvées sur ${n}${ici ? ', tu es ici' : ''}">
      <span class="etage-nom">${echap(e.court)}</span>
      <span class="fenetres" aria-hidden="true">${e.taches.map(t => `<i class="${statut(t)}${t.demo ? ' demo' : ''}${t.option ? ' option' : ''}"></i>`).join('')}</span>
    </button>`;
  };
  barre.innerHTML = D.arcs.map(a => `<section class="arc" aria-label="${echap(a.titre)}"><p aria-hidden="true">${echap(a.titre)}</p><div>${D.etapes.filter(e => a.etapes.includes(e.id)).map(bouton).join('')}</div></section>`).join('');
  barre.scrollLeft = x;
}

function rendreVue() {
  const v = $('#vue');
  v.dataset.vue = ui.vue;
  if (ui.vue === 'machine') {
    if (!$('#machine', v)) { v.innerHTML = '<div id="machine"></div>'; M.monter($('#machine'), { choisir: choisirTache }); }
    M.actualiser({
      statuts: Object.fromEntries(taches.map(t => [t.id, statut(t)])),
      courante: (ui.tache || prochaine())?.id, zone: ui.zone, eclat: ui.eclat,
      finies: new Set(D.etapes.filter(etapeFinie).map(e => e.id)), calme: etat.reglages.calme,
    });
    ui.eclat = null;
    return;
  }
  if (ui.vue === 'plan') v.innerHTML = vuePlan();
  if (ui.vue === 'carnet') v.innerHTML = vueCarnet();
  if (ui.vue === 'instruments') { v.innerHTML = vueInstruments(); }
  if (ui.vue === 'notions') v.innerHTML = vueNotions();
}

function phraseRythme() {
  const r = rythme();
  if (!r) return '';
  return `<p class="chapo rythme">Sur les ${r.n} tâches dont tu as noté le temps, le réel vaut <b>${fmt(Math.round(r.rapport * 10) / 10)} fois</b> le prévu.</p>`;
}

function choixTemps(t) {
  return `<div class="temps-reel" role="group" aria-label="Temps réel passé"><span>Temps réel, à peu près</span>${TEMPS.map(m => `<button type="button" data-act="temps-reel" data-id="${t.id}" data-min="${m}" aria-pressed="${etat.temps[t.id] === m}">${duree(m)}</button>`).join('')}</div>`;
}

/* « Une sandbox répond. » devient « une sandbox répond. » après deux-points ; un nom propre ou un sigle garde sa forme. */
const minuscule = s => (/^\p{Lu}[\p{Ll}’' ]/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

function vuePlan() {
  return `<div class="page"><h2>Le plan</h2>
  <p class="chapo">${D.etapes.length} étapes, ${essentielles.length} tâches${taches.length > essentielles.length ? ` et ${taches.length - essentielles.length} en option` : ''}. L’ordre est conseillé, jamais imposé : une preuve compte même si tu arrives par un autre chemin.</p>
  ${phraseRythme()}
  ${D.etapes.map(e => {
    const l = e.taches.filter(t => !t.option), f = l.filter(t => prouvee(t.id)).length, demo = etat.preuves[e.taches.at(-1).id];
    return `<section class="plan-etape${demo ? ' finie' : ''}" id="plan-${e.id}"><header><h3>${e.id}. ${echap(e.titre)}</h3>
      ${demo ? `<p class="acquis">${riche(e.capacite)} <span>Démo ${demo.main ? 'validée à la main' : 'prouvée'} le ${dateLisible(demo.le)}.</span></p>` : `<p>${riche(e.pourquoi)}</p><p class="vise-a">À la fin : ${riche(minuscule(e.capacite))}</p>`}
      ${e.arret ? `<p class="arret">Si tu t’arrêtes là : ${riche(minuscule(e.arret))}</p>` : ''}
      <p class="plan-chiffres">${f} sur ${l.length} prouvées, ${duree(l.reduce((n, t) => n + t.minutes, 0))} prévues</p></header>
      <ol>${e.taches.map(t => `<li><button type="button" class="ligne ${statut(t)}" data-act="tache" data-id="${t.id}">
        <i class="temoin ${statut(t)}" aria-hidden="true"></i><span class="ligne-id">${t.id}</span>
        <span class="ligne-titre">${riche(t.titre)}${t.demo ? ' <b class="etiquette">démo</b>' : ''}${t.seul ? ' <b class="etiquette seul">à coder seul</b>' : ''}${t.option ? ' <b class="etiquette option">en option</b>' : ''}</span>
        <span class="ligne-duree">${duree(t.minutes)}</span><span class="sr">${MOT_STATUT[statut(t)]}</span></button></li>`).join('')}</ol></section>`;
  }).join('')}</div>`;
}

/* Le pari et la mesure côte à côte : c'est leur écart qui apprend quelque chose. */
function pariTenu(t, p) {
  const v = etat.predictions[t.id]?.v, m = t.preuve.mesure && p.mesures?.length ? `${fmt(p.mesures.at(-1).v)} ${t.preuve.mesure.unite}` : '';
  if (!v && !m) return '';
  return `<p class="predit">${[v && `Ton pari : <b>${echap(v)}</b>.`, m && `Mesuré : <b>${echap(m)}</b>.`].filter(Boolean).join(' ')}</p>`;
}

function entrees() {
  const l = [];
  for (const [id, p] of Object.entries(etat.preuves)) if (parId.has(id)) l.push({ le: p.le, id, type: p.main ? 'main' : 'preuve', p });
  for (const [id, es] of Object.entries(etat.essais)) if (parId.has(id)) for (const x of es) l.push({ le: x.le, id, type: 'essai', x });
  return l.sort((a, b) => (a.le < b.le ? 1 : -1));
}

function vueCarnet() {
  const l = entrees();
  let jour = '';
  return `<div class="page"><div class="page-tete"><h2>Le carnet</h2>
    <button type="button" class="bouton" data-act="exporter-carnet" ${l.length ? '' : 'disabled'}>${icone('sauver')}Exporter en Markdown</button></div>
  <p class="chapo">Tes preuves et tes essais ratés, avec le message exact. Un échec noté ici est une panne que tu sauras reconnaître.</p>
  ${l.length ? l.map(e => {
    const t = parId.get(e.id), j = dateLisible(e.le);
    const tete = j !== jour ? `<h3 class="jour">${(jour = j)}</h3>` : '';
    if (e.type === 'essai') return `${tete}<article class="entree essai"><h4><button type="button" data-act="tache" data-id="${t.id}">${t.id} ${riche(t.titre)}</button><span>essai</span></h4>
      <p>Il manquait : ${riche(e.x.manque.join(' ; '))}.</p><pre>${echap(e.x.fin)}</pre></article>`;
    const pred = etat.predictions[t.id];
    return `${tete}<article class="entree ${e.type}"><h4><button type="button" data-act="tache" data-id="${t.id}">${t.id} ${riche(t.titre)}</button><span>${e.type === 'main' ? 'validée à la main' : `prouvée, ${e.p.xp} XP`}</span></h4>
      ${e.type === 'main' ? `<p>${echap(e.p.main)}</p>` : ''}
      ${pariTenu(t, e.p)}
      ${e.p.sortie ? `<details><summary>Voir la sortie</summary><pre>${echap(e.p.sortie)}</pre></details>` : ''}</article>`;
  }).join('') : '<p class="vide">Rien encore. La première preuve acceptée ouvrira le carnet.</p>'}</div>`;
}

function vueInstruments() {
  const avec = taches.filter(t => t.preuve.mesure);
  return `<div class="page"><h2>Les instruments</h2>
  <p class="chapo">Un cadran s’allume à ta première vraie mesure. Les repères viennent de sources publiées, sur d’autres machines que la tienne : ils donnent une échelle, pas un classement.</p>
  <div class="cadrans">${avec.map(t => cadran(t)).join('')}</div></div>`;
}

const fmt = n => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

function cadran(t) {
  const m = t.preuve.mesure, ms = etat.preuves[t.id]?.mesures || [];
  const u = echap(m.unite);
  if (!ms.length) return `<article class="cadran eteint"><h3>${riche(m.nom)}</h3><p>Pas encore mesuré. C’est la tâche <button type="button" class="lien" data-act="tache" data-id="${t.id}">${t.id}</button>.</p>${m.repere ? `<p class="repere-txt">Repère, ${fmt(m.repere.valeur)} ${u} : ${riche(m.repere.libelle.replace(/\.$/, ''))}.</p>` : ''}</article>`;
  const vals = ms.map(x => x.v), der = vals[vals.length - 1];
  const haut = Math.max(...vals, m.repere?.valeur ?? 0) * 1.15 || 1;
  const L = 300, H = 110, G = 8, B = 14;
  const x = i => G + (vals.length === 1 ? (L - 2 * G) / 2 : i * (L - 2 * G) / (vals.length - 1));
  const y = v => H - B - (v / haut) * (H - B - 12);
  return `<article class="cadran"><h3>${riche(m.nom)}</h3>
    <p class="cadran-val">${fmt(der)} <small>${u}</small></p>
    <svg viewBox="0 0 ${L} ${H}" role="img" aria-label="${echap(m.nom.replace(/`/g, ''))} : ${vals.map(fmt).join(', ')} ${u}">
      <line x1="${G}" x2="${L - G}" y1="${H - B}" y2="${H - B}" class="axe"/>
      ${m.repere ? `<line x1="${G}" x2="${L - G}" y1="${y(m.repere.valeur)}" y2="${y(m.repere.valeur)}" class="repere"/>` : ''}
      ${vals.length > 1 ? `<polyline points="${vals.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" class="courbe"/>` : ''}
      ${vals.map((v, i) => `<g class="point"><circle cx="${x(i)}" cy="${y(v)}" r="4.5"/><circle cx="${x(i)}" cy="${y(v)}" r="13" class="cible"><title>${fmt(v)} ${u}, le ${dateLisible(ms[i].le)}</title></circle></g>`).join('')}
    </svg>
    ${m.repere ? `<p class="repere-txt">Trait pointillé, ${fmt(m.repere.valeur)} ${u} : ${riche(m.repere.libelle.replace(/\.$/, ''))}.</p>` : ''}
    <details><summary>Valeurs</summary><table><tbody>${ms.map(z => `<tr><td>${dateLisible(z.le)}</td><td>${fmt(z.v)} ${u}</td></tr>`).join('')}</tbody></table></details>
    <button type="button" class="lien" data-act="tache" data-id="${t.id}">Refaire la mesure (${t.id})</button></article>`;
}

function vueNotions() {
  const vues = new Set(taches.filter(t => prouvee(t.id)).flatMap(t => t.notions || []));
  const prochaines = new Set((prochaine()?.notions) || []);
  const rang = id => (prochaines.has(id) ? 0 : vues.has(id) ? 1 : 2);
  return `<div class="page"><h2>Les notions</h2><p class="chapo">Le vocabulaire de la machine. Celles de ta tâche en cours viennent d’abord.</p>
    <dl class="notions">${Object.entries(D.notions).sort((a, b) => rang(a[0]) - rang(b[0]) || a[1].titre.localeCompare(b[1].titre, 'fr')).map(([id, n]) =>
      `<div class="notion${vues.has(id) ? ' vue' : ''}${prochaines.has(id) ? ' maintenant' : ''}" id="notion-${id}"><dt>${riche(n.titre)}</dt><dd>${riche(n.texte)}${n.lien ? ` <a href="${echap(n.lien)}" rel="noreferrer" target="_blank">Lire la source</a>` : ''}</dd></div>`).join('')}</dl></div>`;
}

/* ---------- panneau de tâche ---------- */

function rendrePanneau() {
  const p = $('#panneau');
  const t = ui.tache || prochaine();
  if (!t) { p.innerHTML = panneauFin(); return; }
  const reprise = !ui.tache;
  p.innerHTML = `${reprise ? (toutFini() ? panneauFin() : '') + tete() : `<button type="button" class="retour" data-act="reprise">Revenir à la reprise</button>`}${fiche(t)}`;
  p.dataset.tache = t.id;
}

function tete() {
  const l = entrees(), derniere = l.find(e => e.type !== 'essai'), carte = carteDue();
  const debut = !l.length, ici = prochaine()?.id, mot = etat.mots[ici] || (derniere && etat.mots[derniere.id]);
  return `<section class="reprise">
    <h2>${debut ? 'Par où commencer' : 'Où tu en étais'}</h2>
    ${debut ? `<p>${riche(D.accueil)}</p>` : `<p>${derniere ? `Dernière tâche ${derniere.type === 'main' ? 'validée à la main' : 'prouvée'}, le ${dateLisible(derniere.le)} : <b>${derniere.id} ${riche(parId.get(derniere.id).titre)}</b>.` : 'Un premier essai est au carnet, pas encore de preuve.'}</p>`}
    ${mot ? `<p class="mot-laisse">Tu t’étais laissé un mot : <q>${echap(mot)}</q></p>` : ''}
    ${remise(debut ? 'Avant la première preuve : préparer le terminal' : 'Remettre la pile en route')}
    ${guide()}
    ${carte ? carteRappel(carte) : ''}
    <div class="temps" role="group" aria-label="Temps devant toi"><span>J’ai</span>${[[60, '1 h'], [90, '1 h 30'], [120, '2 h']].map(([m, n]) =>
      `<button type="button" data-act="temps" data-min="${m}" aria-pressed="${etat.reglages.temps === m}">${n}</button>`).join('')}</div>
    ${choix()}
  </section>`;
}

function remise(titre) {
  return `<details class="remise"><summary>${titre}</summary>${D.remise.pas.map(x => `<p>${riche(x)}</p>`).join('')}${blocCode(D.remise.commandes, 'remise')}<p>${riche(D.remise.note)}</p>
    <button type="button" class="bouton" data-act="trousse">Enregistrer f2.sh</button></details>`;
}

function guide() {
  const bloc = b => (b.code ? `<pre tabindex="0">${echap(b.code)}</pre>` : b.liste ? `<ul>${b.liste.map(x => `<li>${gras(x)}</li>`).join('')}</ul>` : `<p>${gras(b.p)}</p>`);
  return `<details class="remise"><summary>La machine qu’il te faut, où t’arrêter, ce qui est incertain</summary>${D.guide.map(g => `<h3>${echap(g.titre)}</h3>${g.blocs.map(bloc).join('')}`).join('')}</details>`;
}

function choix() {
  const l = propositions(etat.reglages.temps);
  const actuelle = prochaine();
  return `<ul class="choix">${l.map(({ t, raison }) => `<li><button type="button" class="${t.id === actuelle?.id ? 'actuel' : ''}" data-act="prendre" data-id="${t.id}">
    <span>${t.id} ${riche(t.titre)}</span><small>${raison}, ${duree(t.minutes)}</small></button></li>`).join('')}</ul>`;
}

function carteRappel(t) {
  const q = t.question, vus = ui.points['c' + t.id];
  return `<div class="carte"><h3>Une question sur une tâche déjà prouvée</h3><p>${riche(q.q)}</p>
    ${vus ? `<ul class="points">${q.points.map(x => `<li>${riche(x)}</li>`).join('')}</ul><div class="rang"><button type="button" class="bouton" data-act="carte-su" data-id="${t.id}">Je l’avais</button><button type="button" class="bouton" data-act="carte-non" data-id="${t.id}">À revoir</button></div>`
    : `<div class="rang"><button type="button" class="bouton" data-act="carte-voir" data-id="${t.id}">Comparer avec la réponse</button><button type="button" class="lien" data-act="carte-plus-tard" data-id="${t.id}">Pas maintenant</button></div>`}</div>`;
}

function blocCode(texte, cle) {
  return `<div class="code"><pre tabindex="0">${echap(texte)}</pre><button type="button" class="copier" data-act="copier" data-cle="${cle}">${icone('copier')}<span>Copier</span></button></div>`;
}

const unPas = x => (typeof x === 'string' ? `<li>${riche(x)}</li>` : `<li>${riche(x.fais)}<ul>${x.points.map(y => `<li>${riche(y)}</li>`).join('')}</ul></li>`);

function fiche(t) {
  const s = statut(t), p = etat.preuves[t.id], e = etapeDe(t.id), attend = manquants(t), n = etat.indices[t.id] || 0;
  const fait = Boolean(p);
  return `<article class="fiche ${s}">
    <header><h2 id="titre-fiche" tabindex="-1">${riche(t.titre)}</h2>
      <p class="meta"><span>${t.id}, ${echap(e.court)}</span><span>${duree(t.minutes)}</span>${t.option ? '<span>en option</span>' : ''}<span class="mot ${s}">${MOT_STATUT[s]}</span></p></header>
    ${attend.length && !fait ? `<p class="note">Plus simple après ${attend.map(d => `<button type="button" class="lien" data-act="tache" data-id="${d}">${d}</button>`).join(', ')}. Tu peux quand même la prendre.</p>` : ''}
    ${t.option && !fait ? '<p class="note">En option : ni la démo de l’étape ni la suite n’en ont besoin.</p>' : ''}
    ${fait ? recu(t, p) : ''}
    <p class="but">${riche(t.but)}</p>
    ${t.pourquoi ? `<p>${riche(t.pourquoi)}</p>` : ''}
    ${t.seul ? `<p class="seul-note">Tu codes celle-ci toi-même. Ni les étapes ni les indices ne donnent la solution. Demande à l’IA des explications et des questions, pas du code.</p>` : ''}
    ${t.prediction ? prediction(t) : ''}
    <h3>Le travail</h3><ol class="pas">${t.pas.map(unPas).join('')}</ol>
    ${t.ou?.length ? `<h3>Où regarder</h3><ul class="ou">${t.ou.map(o => `<li><a href="${echap(o.url)}" target="_blank" rel="noreferrer"><code>${echap(o.nom)}</code></a> ${riche(o.note || '')}</li>`).join('')}</ul>` : ''}
    ${t.notions?.length ? `<p class="notions-liens">Notions : ${t.notions.filter(k => D.notions[k]).map(k => `<button type="button" class="lien" data-act="notion" data-id="${k}">${riche(D.notions[k].titre)}</button>`).join(', ')}</p>` : ''}
    ${t.indices?.length ? `<h3>Si tu bloques</h3>${n ? `<ol class="indices">${t.indices.slice(0, n).map(x => `<li>${riche(x)}</li>`).join('')}</ol>` : ''}
      ${n < t.indices.length ? `<button type="button" class="bouton" data-act="indice" data-id="${t.id}">${n ? 'Un indice de plus' : 'Voir un indice'} <small>${n} sur ${t.indices.length}</small></button>` : '<p class="note">Tu as tous les indices. Découpe le problème, note ce que tu observes, reviens demain : la tâche ne bouge pas.</p>'}` : ''}
    ${preuve(t, fait)}
    <h3><label for="mot">Un mot pour la prochaine fois</label></h3>
    <textarea id="mot" data-id="${t.id}" rows="2" placeholder="La prochaine action, en une ligne">${echap(etat.mots[t.id] || '')}</textarea>
  </article>`;
}

function prediction(t) {
  const v = etat.predictions[t.id];
  if (prouvee(t.id)) return '';
  return `<div class="prediction"><label for="pred">Avant de commencer, parie : ${riche(t.prediction)}</label>
    <input id="pred" data-id="${t.id}" type="text" autocomplete="off" value="${echap(v?.v || '')}" placeholder="Ta réponse, même fausse. Ou rien."></div>`;
}

function recu(t, p) {
  return `<div class="recu"><p>${p.main ? `Validée à la main le ${dateLisible(p.le)}, sans XP : ${echap(p.main)}` : `Prouvée le ${dateLisible(p.le)}, ${p.xp} XP.`}</p>${pariTenu(t, p)}
    ${t.demo && !p.main ? `<button type="button" class="bouton" data-act="scene" data-id="${t.etape}">${icone('suite')}Regarder la machine tourner</button>` : ''}
    ${choixTemps(t)}
    <button type="button" class="lien" data-act="annuler" data-id="${t.id}">Retirer cette preuve</button></div>`;
}

function preuve(t, fait) {
  const r = ui.resultat?.id === t.id ? ui.resultat : null;
  return `<section class="preuve" aria-labelledby="titre-preuve"><h3 id="titre-preuve">${fait ? 'Rejouer la preuve' : t.demo ? 'La démo' : 'La preuve'}</h3>
    ${t.demo ? `<p>${riche(t.demo)}</p>` : ''}
    <p>${riche(t.preuve.attendu)}</p>
    ${blocCode(commande(t), 'preuve')}
    ${Array.isArray(t.preuve.avant) ? `<ul class="note avant">${t.preuve.avant.map(x => `<li>${riche(x)}</li>`).join('')}</ul>` : t.preuve.avant ? `<p class="note">${riche(t.preuve.avant)}</p>` : ''}
    ${t.preuve.pile ? `<p class="note pile">${riche(D.pile)}</p>` : ''}
    ${/(^|[\s(`])f2h?\s/m.test(t.preuve.commandes) ? remise('<code>f2</code> est introuvable ? Préparer le terminal') : ''}
    <label for="collage">Colle toute la sortie ici</label>
    <textarea id="collage" data-id="${t.id}" rows="4" spellcheck="false" autocomplete="off">${echap(ui.collage)}</textarea>
    <div class="rang"><button type="button" class="bouton principal" data-act="verifier" data-id="${t.id}">Vérifier la preuve</button>
      ${fait ? '' : `<button type="button" class="lien" data-act="main" data-id="${t.id}" aria-expanded="${ui.main}">Ma preuve est bonne, mais refusée</button>`}</div>
    <div id="resultat" role="status">${r ? resultat(r) : ''}</div>
    ${ui.main && !fait ? `<div class="alamain"><label for="raison">Écris ce que tu as vu et pourquoi c’est bon. La pièce s’allumera, hachurée, sans XP.</label>
      <textarea id="raison" rows="2"></textarea><button type="button" class="bouton" data-act="sceller" data-id="${t.id}">${icone('main')}Valider à la main</button></div>` : ''}
  </section>`;
}

function resultat(r) {
  const n = r.controles.filter(c => !c.ok).length;
  return `<p class="verdict">${r.ok ? 'Preuve acceptée.' : `Il manque ${n === 1 ? 'un point' : `${n} points`}. L’essai est noté dans le carnet, rien n’est perdu.`}</p>
    <ul class="controles">${r.controles.map(c => `<li class="${c.ok ? 'oui' : 'non'}">${icone(c.ok ? 'oui' : 'non')}<span><span class="sr">${c.ok ? 'Bon :' : 'Manque :'}</span> ${riche(c.libelle)}${c.aide ? `<small>${riche(c.aide)}</small>` : ''}</span></li>`).join('')}</ul>`;
}

function panneauFin() {
  const dates = Object.values(etat.preuves).map(p => p.le).sort(), n = taches.filter(t => prouvee(t.id) && !alaMain(t.id)).length, reste = taches.length - Object.keys(etat.preuves).filter(k => parId.has(k)).length;
  return `<section class="reprise"><h2>Plein jour</h2><p>${riche(D.fin)}</p>
    <p>${n} preuves, de la première le ${dateLisible(dates[0])} à la dernière le ${dateLisible(dates.at(-1))}.${reste ? ` Il reste ${reste} ${reste > 1 ? 'tâches' : 'tâche'} en option, si tu en as envie.` : ''}</p>
    <div class="rang"><button type="button" class="bouton principal" data-act="exporter-svg">${icone('sauver')}Exporter la machine</button><button type="button" class="bouton" data-act="exporter-carnet">Exporter le carnet</button></div></section>`;
}

/* ---------- actions ---------- */

function annoncer(texte) { $('#annonce').textContent = ''; setTimeout(() => { $('#annonce').textContent = texte; }, 40); }

function choisirTache(id, focus = true) {
  ui.tache = parId.get(id);
  ui.resultat = null; ui.collage = ''; ui.main = false;
  rendre();
  $('#panneau').scrollTop = 0;
  if (focus) $('#titre-fiche').focus({ preventScroll: innerWidth > 1000 });
}

function verifierCollage(id) {
  const t = parId.get(id);
  const brut = $('#collage').value;
  if (!brut.trim()) {
    ui.resultat = null;
    $('#resultat').innerHTML = '<p class="verdict">La zone est vide : lance la commande, puis colle sa sortie.</p>';
    return;
  }
  ouvrirSeance();
  const r = verifier(t, brut);
  ui.resultat = { ...r, id };
  if (!r.ok) { refuser(t, r); ui.collage = brut; $('#resultat').innerHTML = resultat(r); rendreEtages(); return; }
  const palierAvant = palierActuel().nom, premiere = accepter(t, r), nouveau = palierActuel().nom;
  ui.collage = ''; ui.main = false;
  ui.tache = t;
  if (premiere) { ui.eclat = id; ui.zone = t.etape; }
  rendre();
  celebrer(t, premiere, nouveau === palierAvant ? '' : nouveau);
}

function celebrer(t, premiere, nouveauPalier) {
  const p = $('#panneau'), suite = prochaine(), e = etapeDe(t.id), demo = premiere && t.demo;
  const salle = taches.filter(x => x.piece === t.piece), allumees = salle.filter(x => prouvee(x.id)).length;
  const reste = e.taches.filter(x => !x.option && !prouvee(x.id)).length;
  const titre = !premiere ? 'Preuve rejouée' : demo ? (reste ? `La démo de l’étape ${e.id} passe` : `Étape ${e.id} terminée`)
    : `${M.nomSalle(t.piece)} : ${allumees === salle.length ? (salle.length > 1 ? `les ${salle.length} lampes sont allumées` : 'allumé') : `${allumees} ${allumees > 1 ? 'lampes' : 'lampe'} sur ${salle.length}`}`;
  const dates = e.taches.map(x => etat.preuves[x.id]?.le).filter(Boolean).sort(), [a, b] = [dates[0], dates.at(-1)].map(d => d && dateLisible(d));
  const boite = document.createElement('section');
  boite.className = `succes${demo ? ' etape-finie' : ''}`;
  boite.innerHTML = `<h2>${titre}</h2>
    ${demo && !reste ? `<p class="capacite">${riche(e.capacite)}</p>` : ''}
    <p>${riche(premiere ? t.apres || t.but : 'La nouvelle sortie remplace l’ancienne dans le carnet.')}</p>
    ${demo ? `<p>${dates.length} ${dates.length > 1 ? 'preuves' : 'preuve'}, ${a === b ? `le ${a}` : `du ${a} au ${b}`}.${reste ? ` Il reste ${reste} ${reste > 1 ? 'tâches' : 'tâche'} dans l’étape.` : ''}</p>` : ''}
    ${premiere ? `<p class="gain">+${xpDe(t)} XP</p>${nouveauPalier ? `<p>Nouveau palier : <b>${nouveauPalier}</b>.</p>` : ''}` : ''}
    ${demo && !reste && e.arret ? `<p>Tu peux t’arrêter ici : ${riche(minuscule(e.arret))}</p>` : ''}
    ${suite && suite.id !== t.id ? `<button type="button" class="bouton${demo ? '' : ' principal'}" data-act="prendre" data-id="${suite.id}">${icone('suite')}Ensuite : ${suite.id} ${riche(suite.titre)}</button>` : ''}`;
  p.prepend(boite);
  p.scrollTop = 0;
  boite.tabIndex = -1;
  boite.focus({ preventScroll: true });
  if (innerWidth <= 1000) boite.scrollIntoView({ block: 'start' });
  annoncer(`${titre}.${premiere ? ` ${xpDe(t)} XP gagnés.${nouveauPalier ? ` Nouveau palier, ${nouveauPalier}.` : ''}` : ''}`);
  /* La lampe d'abord, puis la machine qui tourne, une seule fois. */
  if (demo && ui.vue === 'machine') setTimeout(() => { if (boite.isConnected && ui.vue === 'machine') M.scene(t.etape); }, 1800);
}

const actions = {
  vue: b => { ui.vue = b.dataset.vue; rendre(); $('#vue').scrollTop = 0; },
  zone: b => {
    const id = b.dataset.id;
    ui.zone = ui.zone === id ? null : id;
    garder(rendre);
    if (ui.vue === 'plan') $(`#plan-${id}`)?.scrollIntoView({ block: 'start' });
    $(`.etage[data-id="${id}"]`)?.focus({ preventScroll: true });
  },
  tache: b => choisirTache(b.dataset.id),
  reprise: () => { ui.tache = null; ui.resultat = null; ui.collage = ''; rendre(); $('#panneau').scrollTop = 0; },
  prendre: b => { ouvrirSeance(); etat.courante = b.dataset.id; sauver(); ui.zone = parId.get(b.dataset.id).etape; choisirTache(b.dataset.id); },
  temps: b => { etat.reglages.temps = Number(b.dataset.min); sauver(); garder(rendrePanneau); },
  indice: b => {
    const id = b.dataset.id, n = etat.indices[id] = (etat.indices[id] || 0) + 1;
    sauver(); garder(rendrePanneau);
    $('.indices li:last-child')?.scrollIntoView({ block: 'nearest' });
    annoncer(parId.get(id).indices[n - 1]);
  },
  notion: b => { ui.vue = 'notions'; rendre(); const n = $(`#notion-${b.dataset.id}`); n?.scrollIntoView({ block: 'center' }); if (n) { n.classList.add('visee'); n.tabIndex = -1; n.focus({ preventScroll: true }); } },
  verifier: b => verifierCollage(b.dataset.id),
  main: () => { ui.main = !ui.main; ui.collage = $('#collage').value; garder(rendrePanneau); $('#raison')?.focus(); },
  sceller: b => {
    const raison = $('#raison').value.trim();
    if (raison.length < 15) { $('#resultat').innerHTML = '<p class="verdict">Une phrase complète, s’il te plaît : tu la reliras dans six mois.</p>'; return; }
    const t = parId.get(b.dataset.id);
    etat.preuves[t.id] = { le: new Date().toISOString(), main: raison, sortie: extraire(nettoyer($('#collage').value)), xp: 0 };
    etat.depuisExport++;
    const s = prochaine(); etat.courante = s ? s.id : t.id;
    sauver(); ui.main = false; ui.collage = ''; ui.resultat = null; ui.eclat = t.id; rendre();
    $('#titre-fiche')?.focus({ preventScroll: true });
    annoncer(`${t.id} validée à la main, sans XP.`);
  },
  'garder-illisible': () => telecharger('fire2-quest-illisible.json', illisible, 'application/json'),
  annuler: b => dialogue('Retirer cette preuve ?', '<p>La pièce s’éteint et ses XP partent. La sortie enregistrée est effacée de la sauvegarde.</p>', 'Retirer la preuve', () => { delete etat.preuves[b.dataset.id]; delete etat.cartes[b.dataset.id]; sauver(); rendre(); $('#titre-fiche')?.focus({ preventScroll: true }); }),
  scene: b => { ui.vue = 'machine'; ui.zone = b.dataset.id; rendreBandeau(); rendreEtages(); rendreVue(); if (innerWidth <= 1000) scrollTo(0, 0); M.scene(b.dataset.id); },
  copier: async b => {
    const t = ui.tache || prochaine();
    const texte = b.dataset.cle === 'remise' ? D.remise.commandes : commande(t);
    let ok = true;
    try { await navigator.clipboard.writeText(texte); }
    catch (e) {
      const z = document.createElement('textarea'); z.value = texte; z.style.position = 'fixed'; z.style.opacity = '0'; document.body.append(z); z.select();
      ok = document.execCommand('copy'); z.remove();
    }
    ouvrirSeance();
    $('span', b).textContent = ok ? 'Copié' : 'Sélectionne et copie';
    annoncer(ok ? 'Commande copiée' : 'Copie refusée par le navigateur : sélectionne la commande et copie-la');
    setTimeout(() => { const s = $('span', b); if (s) s.textContent = 'Copier'; }, 1800);
  },
  'temps-reel': b => {
    const { id, min } = b.dataset, m = Number(min);
    if (etat.temps[id] === m) delete etat.temps[id]; else etat.temps[id] = m;
    sauver();
    document.querySelectorAll(`[data-act="temps-reel"][data-id="${id}"]`).forEach(x => x.setAttribute('aria-pressed', String(etat.temps[id] === Number(x.dataset.min))));
    if (ui.vue === 'plan') garder(rendreVue);
  },
  trousse: () => telecharger('f2.sh', D.trousse, 'text/x-shellscript'),
  'carte-voir': b => { ui.points['c' + b.dataset.id] = true; garder(rendrePanneau); $('[data-act=carte-su]')?.focus(); },
  'carte-su': b => { ouvrirSeance(); repondreCarte(b.dataset.id, true); rendrePanneau(); },
  'carte-non': b => { ouvrirSeance(); repondreCarte(b.dataset.id, false); rendrePanneau(); },
  'carte-plus-tard': b => { etat.cartes[b.dataset.id].prochaine = etat.seances + 2; sauver(); rendrePanneau(); },
  'exporter-carnet': () => telecharger('carnet-fire2.md', carnetMarkdown(), 'text/markdown'),
  donnees: () => dialogueDonnees(),
  exporter: () => { exporter(); fermer(); },
  'exporter-svg': () => { telecharger('machine-fire2.svg', M.exporterSVG(mesuresPourSVG()), 'image/svg+xml'); },
  importer: () => {
    try { importer($('#import-texte').value); fermer(); annoncer('Sauvegarde importée.'); }
    catch (e) { $('#import-msg').textContent = e instanceof SyntaxError ? 'Ce texte n’est pas du JSON complet. Reprends le fichier exporté.' : e.message; }
  },
  calme: b => { etat.reglages.calme = b.checked; sauver(); rendre(); },
  zero: () => { fermer(); dialogue('Tout effacer ?', '<p>Les preuves, le carnet et les mesures de ce navigateur seront supprimés. Exporte d’abord si tu veux les garder.</p>', 'Tout effacer', () => { etat = vide(); illisible = ''; sauver(); ui.tache = null; ui.zone = null; rendre(); }); },
};

function mesuresPourSVG() {
  return taches.filter(t => t.preuve.mesure && etat.preuves[t.id]?.mesures?.length)
    .map(t => ({ nom: t.preuve.mesure.nom, valeur: etat.preuves[t.id].mesures.at(-1).v, unite: t.preuve.mesure.unite }));
}

/* Redessine sans perdre ni le défilement, ni le focus : le même bouton le reprend, sinon le titre de la fiche. */
function garder(f) {
  const p = $('#panneau'), y = p.scrollTop, w = scrollY, a = document.activeElement, d = a?.dataset || {};
  const memes = a?.id ? `#${a.id}` : d.act ? `[data-act="${d.act}"]${d.id ? `[data-id="${d.id}"]` : ''}${d.min ? `[data-min="${d.min}"]` : ''}` : '';
  f();
  p.scrollTop = y; scrollTo(0, w);
  if (memes && !document.contains(a)) ($(memes) || $('#titre-fiche'))?.focus({ preventScroll: true });
}

/* ---------- dialogues ---------- */

let suiteDialogue = null;
function dialogue(titre, corps, action, f) {
  const d = $('#dialogue');
  suiteDialogue = f || null;
  d.innerHTML = `<h2 id="titre-dialogue">${titre}</h2>${corps}<div class="rang fin">${action ? `<button type="button" class="bouton" data-ferme>Annuler</button><button type="button" class="bouton principal" data-confirme>${action}</button>` : '<button type="button" class="bouton" data-ferme>Fermer</button>'}</div>`;
  if (!d.open) d.showModal();
}
const fermer = () => $('#dialogue').close();

function dialogueDonnees() {
  const n = etat.depuisExport;
  dialogue('Ta progression', `
    <p>${memoireOk ? 'Elle est gardée dans ce navigateur.' : 'Ce navigateur refuse de la garder : exporte-la avant de fermer.'} ${n ? `${n} ${n > 1 ? 'preuves' : 'preuve'} depuis le dernier export.` : 'Rien de nouveau depuis le dernier export.'}</p>
    <div class="rang"><button type="button" class="bouton principal" data-act="exporter">${icone('sauver')}Exporter la sauvegarde</button>
      <button type="button" class="bouton" data-act="exporter-carnet">Carnet en Markdown</button>
      <button type="button" class="bouton" data-act="exporter-svg">Schéma de la machine en SVG</button></div>
    <h3>Importer</h3>
    <p><label for="import-fichier">Choisis un fichier exporté, ou colle son contenu. Il remplace la progression de ce navigateur.</label></p>
    <input type="file" id="import-fichier" accept="application/json,.json">
    <textarea id="import-texte" rows="3" aria-label="Contenu de la sauvegarde" spellcheck="false"></textarea>
    <p id="import-msg" role="alert"></p>
    <button type="button" class="bouton" data-act="importer">Importer</button>
    <h3>Réglages</h3>
    <label class="case"><input type="checkbox" data-act="calme" ${etat.reglages.calme ? 'checked' : ''}> Aucune animation</label>
    <p><button type="button" class="lien" data-act="zero">Tout effacer et recommencer</button></p>`);
}

/* ---------- branchements ---------- */

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]');
  if (b && actions[b.dataset.act] && b.type !== 'checkbox') { actions[b.dataset.act](b); return; }
  if (ev.target.closest('[data-ferme]')) fermer();
  if (ev.target.closest('[data-confirme]')) { const f = suiteDialogue; fermer(); f?.(); }
});
document.addEventListener('change', ev => {
  if (ev.target.dataset.act === 'calme') actions.calme(ev.target);
  if (ev.target.id === 'import-fichier' && ev.target.files[0]) {
    ev.target.files[0].text().then(x => { $('#import-texte').value = x; $('#import-msg').textContent = ''; });
  }
});
document.addEventListener('input', ev => {
  const e = ev.target;
  if (e.id === 'mot') { if (e.value.trim()) etat.mots[e.dataset.id] = e.value; else delete etat.mots[e.dataset.id]; sauver(); }
  if (e.id === 'pred') { if (e.value.trim()) etat.predictions[e.dataset.id] = { v: e.value.trim(), le: new Date().toISOString() }; else delete etat.predictions[e.dataset.id]; sauver(); }
  if (e.id === 'collage') ui.collage = e.value;
});
document.addEventListener('paste', ev => {
  if (ev.target.id === 'collage') setTimeout(() => verifierCollage(ev.target.dataset.id), 0);
});
/* Deux onglets ouverts : le dernier qui écrit gagne, l'autre se met à jour. */
addEventListener('storage', ev => { if (ev.key === CLE && ev.newValue) { try { etat = migrer(JSON.parse(ev.newValue)); rendre(); } catch (e) { /* sauvegarde étrangère : on garde la nôtre */ } } });

charger();
try { rendre(); } catch (e) { illisible = JSON.stringify(etat); etat = vide(); rendre(); }

/* Prise pour les tests automatiques (outils/tester.mjs). */
window.FIRE2_JEU = { etat: () => etat, verifier: (id, s) => verifier(parId.get(id), s), jeton, xpActuel, XP_TOTAL, xpDe, taches, toutFini, commande: id => commande(parId.get(id)) };
})();
