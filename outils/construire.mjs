#!/usr/bin/env node
// Construit ROADMAP.md, roadmap/*.md et fire2-quest.html depuis outils/commun.json et outils/etapes/*.json.
// Usage : node outils/construire.mjs            construit après contrôle
//         node outils/construire.mjs --verifier  contrôle seulement
//         FIRE2=/chemin/du/clone node outils/construire.mjs  contrôle aussi les liens fichier:ligne vers fire2
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = process.env.SORTIE || join(ICI, '..');
const ETAPES = process.env.ETAPES || join(ICI, 'etapes');
const lire = f => readFileSync(join(ICI, f), 'utf8');
const COMMIT = '3ab2f4563f625a3d7630ce2b7c2c72d8a011a8c7';
const BASE_FIRE2 = `https://github.com/Nallanos/fire2/blob/${COMMIT}/`;

export function chargerDonnees(seule) {
  const commun = JSON.parse(lire('commun.json'));
  const etapes = readdirSync(ETAPES).filter(f => f.endsWith('.json')).sort().flatMap(f => {
    try { return [JSON.parse(readFileSync(join(ETAPES, f), 'utf8'))]; } catch (x) {
      if (seule && Number(f.slice(0, 2)) !== Number(seule)) return []; /* une autre étape, en chantier */
      throw new Error(`etapes/${f} : ${x.message}`);
    }
  });
  if (seule && !etapes.some(e => String(e.id) === seule)) throw new Error(`étape ${seule} introuvable dans outils/etapes/`);
  /* « etape:6 » dans deps veut dire : la démo de l'étape 6. */
  const demo = new Map(etapes.map(e => [String(e.id), e.taches.at(-1)?.id]));
  for (const e of etapes) for (const t of e.taches) t.deps = (t.deps || []).map(d => (d.startsWith('etape:') ? demo.get(d.slice(6)) || d : d));
  marquerPile(etapes);
  etapes.forEach(typographier);
  /* Chaque étape définit les notions qu'elle introduit ; commun.json l'emporte en cas de doublon. */
  const notions = Object.assign({}, ...etapes.map(e => e.notions || {}), commun.notions);
  const D = { ...commun, notions, etapes: etapes.map(({ notions: _, ...e }) => e) };
  const remplir = s => s.replace(/\{\{(\w+):(\d+)(?::(\d+))?\}\}/g, (_, quoi, n, x) => chiffre(D, quoi, Number(n), Number(x)));
  D.roadmap = { intro: D.roadmap.intro.map(remplir), sections: D.roadmap.sections.map(x => ({ ...x, texte: x.texte.map(remplir) })) };
  return D;
}

/* Une preuve qui passe par `f2` vise la pile d'essai de la tâche 1.8 : la fiche rappelle alors de la mettre à jour.
   `"pile": false` dans la preuve : elle vise une autre machine. */
const PILE = '1.8';
function marquerPile(etapes) {
  let apres = false;
  for (const t of etapes.flatMap(e => e.taches)) {
    if (apres && t.preuve && t.preuve.pile !== false && /(^|[\s(`|;])f2 (new|run|api|put|get|e2e)\b/m.test(t.preuve.commandes || '')) t.preuve.pile = true;
    if (t.id === PILE) apres = true;
  }
}

/* Apostrophe typographique dans la prose, jamais dans le code, les commandes ni les motifs. */
const TECHNIQUE = new Set(['id', 'deps', 'piece', 'scene', 'url', 'nom_court', 'commandes', 'motif', 'absent', 'compte', 'exemple_sortie', 'exemple_rate', 'cle', 'unite', 'lien', 'jeton']);
const apostrophes = s => s.split(/(`[^`]*`)/).map((x, i) => (i % 2 ? x : x.replace(/(\p{L})'(?=[\p{L}\p{N}`«]|$)/gu, '$1’'))).join('');
function typographier(o) {
  for (const [k, v] of Object.entries(o)) {
    if (TECHNIQUE.has(k) || (k === 'nom' && 'url' in o)) continue;
    if (k === 'notions' && Array.isArray(v)) continue;
    if (typeof v === 'string') o[k] = apostrophes(v);
    else if (v && typeof v === 'object') typographier(v);
  }
}

/* Une tâche en option ne compte ni dans la durée d'une étape, ni dans son calibrage : la démo s'en passe. */
const essentielles = e => e.taches.filter(t => !t.option);
const minutes = l => l.reduce((n, t) => n + t.minutes, 0);

/* Nombres calculés dans les textes de commun.json : {{h:9}} heures prévues jusqu'à l'étape 9, {{c:9}} calibrées,
   {{m:9:10}} mois à 10 h par mois, {{seuil:3}} 1,5 fois le prévu, {{chemin:7}} tâches nécessaires avant la démo de l'étape 7,
   {{t:21}} tâches essentielles, {{o:21}} tâches en option, {{oh:21}} heures en option. */
export function calibrer(D, jusqua) {
  const heures = e => minutes(essentielles(e)) / 60;
  const { coefficients, etapes: classe } = D.classes;
  return D.etapes.filter(e => Number(e.id) <= jusqua).reduce((x, e) => {
    const [bas, haut] = coefficients[classe[e.id]];
    return { prevu: x.prevu + heures(e), bas: x.bas + heures(e) * bas, haut: x.haut + heures(e) * haut };
  }, { prevu: 0, bas: 0, haut: 0 });
}

function chiffre(D, quoi, n, x) {
  const c = calibrer(D, n);
  const avant = D.etapes.filter(e => Number(e.id) <= n), options = avant.flatMap(e => e.taches.filter(t => t.option));
  if (quoi === 't') return String(avant.flatMap(essentielles).length);
  if (quoi === 'o') return String(options.length);
  if (quoi === 'oh') return String(Math.round(minutes(options) / 60));
  if (quoi === 'h') return String(Math.round(c.prevu));
  if (quoi === 'c') return `${Math.round(c.bas)} à ${Math.round(c.haut)}`;
  if (quoi === 'm') return `${Math.round(c.bas / x)} à ${Math.round(c.haut / x)}`;
  if (quoi === 'seuil') return String(Math.round(c.prevu * 1.5));
  if (quoi === 'chemin') return chemin(D, String(n));
  throw new Error(`nombre inconnu : ${quoi}`);
}

function chemin(D, etape) {
  const toutes = D.etapes.flatMap(e => e.taches), parId = new Map(toutes.map(t => [t.id, t])), pris = new Set();
  const suivre = id => { if (pris.has(id) || !parId.has(id)) return; pris.add(id); parId.get(id).deps.forEach(suivre); };
  const but = D.etapes.find(e => String(e.id) === etape)?.taches.at(-1);
  if (!but) return 'étape absente';
  suivre(but.id);
  const l = toutes.filter(t => pris.has(t.id)), heures = Math.round(l.reduce((n, t) => n + t.minutes, 0) / 60);
  const parEtape = D.etapes.flatMap(e => {
    const s = e.taches.filter(t => pris.has(t.id));
    if (!s.length) return [];
    return [essentielles(e).every(t => pris.has(t.id)) ? `tout l’essentiel de l’étape ${e.id}` : s.map(t => t.id).join(', ')];
  });
  return `${l.length} tâches, ${heures} h prévues. ${parEtape.join(' ; ')}.`;
}

/* ---------- contrôles ---------- */

export function controler(D) {
  const fautes = [];
  const faute = (id, m) => fautes.push(`${id} : ${m}`);
  const { FIRE2_MACHINE: machine, FIRE2_JUGE: juge } = bacASable(D);
  const vus = new Map();
  const ordre = D.etapes.flatMap(e => e.taches);
  ordre.forEach((t, i) => { if (vus.has(t.id)) faute(t.id, 'identifiant en double'); vus.set(t.id, i); });
  for (const e of D.etapes) {
    for (const k of ['id', 'titre', 'court', 'pourquoi', 'capacite', 'taches']) if (!e[k]) faute(`étape ${e.id}`, `champ ${k} absent`);
    if (e.scene && !machine.SCENES.includes(e.scene)) faute(`étape ${e.id}`, `scène inconnue ${e.scene}`);
    const demos = e.taches.filter(t => t.demo);
    if (demos.some(t => t.option)) faute(`étape ${e.id}`, 'la démo ne peut pas être en option');
    if (demos.length !== 1 || e.taches.at(-1) !== demos[0]) faute(`étape ${e.id}`, 'il faut une seule démo, en dernière tâche');
  }
  for (const [i, t] of ordre.entries()) {
    for (const k of ['titre', 'minutes', 'but', 'pas', 'preuve', 'piece', 'question', 'indices']) if (!t[k]) faute(t.id, `champ ${k} absent`);
    if (t.minutes < 60 || t.minutes > 120) faute(t.id, `durée ${t.minutes} min hors de 60 à 120`);
    if (!machine.SALLES.includes(t.piece)) faute(t.id, `pièce inconnue ${t.piece}`);
    if (t.indices?.length !== 3) faute(t.id, 'il faut trois indices');
    if (!t.question?.points?.length) faute(t.id, 'question sans points de réponse');
    for (const d of t.deps || []) {
      if (!vus.has(d)) faute(t.id, `dépendance inconnue ${d}`);
      else if (vus.get(d) >= i) faute(t.id, `dépend de ${d}, placée après`);
      else if (!t.option && ordre[vus.get(d)].option) faute(t.id, `tâche essentielle qui dépend de ${d}, en option`);
    }
    for (const n of t.notions || []) if (!D.notions[n]) faute(t.id, `notion inconnue ${n}`);
    for (const o of t.ou || []) verifierLien(o.url, t.id, faute);
    const p = t.preuve || {};
    if (!p.commandes || !p.attendu || !p.controles?.length) { faute(t.id, 'preuve incomplète'); continue; }
    for (const c of p.controles) {
      const source = c.motif ?? c.absent ?? c.compte;
      try { new RegExp(source, 'im'); } catch (x) { faute(t.id, `motif invalide « ${source} » : ${x.message}`); continue; }
      if (!c.libelle) faute(t.id, `contrôle sans libellé : ${source}`);
      if (c.motif && (c.min !== undefined || c.max !== undefined) && !groupes(c.motif)) faute(t.id, `borne sans groupe capturant : ${c.motif}`);
      if (new RegExp(source, 'im').test('')) faute(t.id, `motif qui accepte le vide : ${source}`);
    }
    if (p.mesure) { try { if (!groupes(p.mesure.motif)) faute(t.id, 'mesure sans groupe capturant'); } catch (x) { faute(t.id, `motif de mesure : ${x.message}`); } }
    if (!t.exemple_sortie || !t.exemple_rate) { faute(t.id, 'exemples de sortie absents'); continue; }
    const jeton = 'ACDEF', juger = s => juge.juger(t, `fire2-quest ${t.id} ${jeton}\n${s}`, jeton);
    const bon = juger(t.exemple_sortie), rate = juger(t.exemple_rate);
    if (!bon.ok) faute(t.id, `la bonne sortie est refusée : ${bon.controles.filter(c => !c.ok).map(c => `${c.libelle} (${c.aide})`).join(' ; ')}`);
    if (rate.ok) faute(t.id, 'la sortie ratée est acceptée');
    if (p.mesure && bon.mesure === null) faute(t.id, 'la mesure ne se lit pas dans la bonne sortie');
    if (juger('').ok) faute(t.id, 'une sortie vide est acceptée');
    if (juger(p.commandes).ok) faute(t.id, 'coller la commande sans la lancer suffit');
    const syntaxe = spawnSync('bash', ['-n'], { input: `{ echo x\n${p.commandes.trim()}\n} 2>&1 | tee /dev/null`, encoding: 'utf8' });
    if (syntaxe.status) faute(t.id, `commande refusée par bash : ${syntaxe.stderr.trim().slice(0, 160)}`);
    for (const m of JSON.stringify(t).matchAll(/tâches? (\d{1,2}\.\d{1,2})(?![\d.])/g)) if (!vus.has(m[1])) faute(t.id, `renvoi vers la tâche ${m[1]}, qui n'existe pas`);
    lisible(t, faute);
    if (t.seul) for (const x of [...t.pas.flatMap(textes), ...t.indices]) if (/\b(PUT|PATCH|POST)\s+[`/]|curl\s|```/.test(x)) faute(t.id, `indice trop proche de la solution : ${x.slice(0, 80)}`);
  }
  return fautes;
}
/* Un pas est une phrase d'action, ou une action (`fais`) suivie de ses précisions (`points`). Au-delà de ces longueurs, personne ne le lit un soir de semaine. */
const textes = x => (typeof x === 'string' ? [x] : [x.fais, ...x.points]);
const mots = s => s.split(/\s+/).length;
const MOTS = { pas: 70, fais: 45, point: 50, tache: 650, but: 70, pourquoi: 90, attendu: 60, aide: 45, avant: 60 };
function lisible(t, faute) {
  for (const [i, x] of t.pas.entries()) {
    const ou = `pas ${i + 1}`;
    if (typeof x === 'string') { if (mots(x) > MOTS.pas) faute(t.id, `${ou} : ${mots(x)} mots d'un bloc, à découper en « fais » et « points »`); continue; }
    if (!x.fais || !Array.isArray(x.points) || !x.points.length || Object.keys(x).length !== 2) { faute(t.id, `${ou} : il faut « fais » et « points », rien d'autre`); continue; }
    if (mots(x.fais) > MOTS.fais) faute(t.id, `${ou} : « fais » a ${mots(x.fais)} mots, ${MOTS.fais} au plus`);
    for (const [j, y] of x.points.entries()) if (mots(y) > MOTS.point) faute(t.id, `${ou}, point ${j + 1} : ${mots(y)} mots, ${MOTS.point} au plus`);
  }
  const court = (nom, s) => { if (s && mots(s) > MOTS[nom]) faute(t.id, `${nom} : ${mots(s)} mots, ${MOTS[nom]} au plus`); };
  court('but', t.but); court('pourquoi', t.pourquoi); court('attendu', t.preuve?.attendu);
  for (const c of t.preuve?.controles || []) court('aide', c.aide);
  for (const x of [t.preuve?.avant || []].flat()) court('avant', x);
  const total = t.pas.flatMap(textes).reduce((n, x) => n + mots(x), 0);
  if (total > MOTS.tache) faute(t.id, `${total} mots de pas, ${MOTS.tache} au plus`);
}
const groupes = s => new RegExp(`${s}|`).exec('').length - 1;

function verifierLien(url, id, faute) {
  const local = process.env.FIRE2;
  if (!local || !url.startsWith(BASE_FIRE2)) {
    if (/github\.com\/Nallanos\/fire2\/blob\//.test(url) && !url.startsWith(BASE_FIRE2)) faute(id, `lien fire2 non épinglé ${url}`);
    return;
  }
  const [chemin, ancre] = url.slice(BASE_FIRE2.length).split('#');
  const f = join(local, decodeURIComponent(chemin));
  if (!existsSync(f)) { faute(id, `fichier fire2 absent ${chemin}`); return; }
  const n = readFileSync(f, 'utf8').split('\n').length;
  for (const m of (ancre || '').matchAll(/L(\d+)/g)) if (Number(m[1]) > n) faute(id, `ligne ${m[1]} hors de ${chemin} (${n} lignes)`);
}

export function bacASable(D) {
  const w = { FIRE2_DONNEES: D };
  for (const f of ['machine.js', 'juge.js']) vm.runInNewContext(lire(f), { window: w, document: {}, console });
  return w;
}

/* ---------- ROADMAP.md ---------- */

const duree = m => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m / 60} h`);
const ancre = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
const titreEtape = e => `Étape ${e.id}. ${e.titre}`;
const sansAccent = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const fichierEtape = e => `${String(e.id).padStart(2, '0')}-${sansAccent(e.court || e.titre).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.md`;
const titreTache = t => `${t.id} ${t.titre}`;
const GENERE = '<!-- Fichier généré par outils/construire.mjs depuis outils/etapes/*.json : modifie la source, pas ce fichier. -->';

function infos(t) {
  const l = [duree(t.minutes)];
  if (t.demo) l.push('démo de l’étape');
  if (t.option) l.push('en option');
  if (t.seul) l.push('à coder seul');
  if (t.deps?.length) l.push(`après ${t.deps.join(', ')}`);
  return `*${l.join(' ; ')}*`;
}

/* Le document principal : chaque tâche avec son but et ce que montre sa preuve. Le détail (pas, commande, contrôles, indices) est dans roadmap/. */
function markdown(D) {
  const l = [], w = (...x) => l.push(...x);
  const toutes = D.etapes.flatMap(essentielles), options = D.etapes.flatMap(e => e.taches.filter(t => t.option));
  const compte = e => `${essentielles(e).length}${e.taches.length > essentielles(e).length ? ` + ${e.taches.length - essentielles(e).length}` : ''}`;
  w(GENERE, '', '# Feuille de route de fire2', '');
  w(...D.roadmap.intro.flatMap(p => [p, '']));
  w('## Vue d’ensemble', '', `${D.etapes.length} étapes, ${toutes.length} tâches, environ ${Math.round(minutes(toutes) / 60)} heures prévues. Les durées sont des estimations, pas des mesures.`, '');
  if (options.length) w(`S’y ajoutent ${options.length} tâches en option (${Math.round(minutes(options) / 60)} h) : utiles, mais ni la démo de leur étape ni la suite n’en ont besoin. La colonne « Tâches » les compte après le signe +, la durée ne les compte pas.`, '');
  for (const a of D.arcs) {
    w(`**${a.titre}**`, '', '| Étape | Ce que fire2 sait faire à la fin | Tâches | Prévu |', '|---|---|---|---|');
    for (const e of D.etapes.filter(x => a.etapes.includes(String(x.id)))) w(`| [${e.id}. ${e.titre}](#${ancre(titreEtape(e))}) | ${e.capacite} | ${compte(e)} | ${duree(minutes(essentielles(e)))} |`);
    w('');
  }
  for (const s of D.roadmap.sections) w(`## ${s.titre}`, '', ...s.texte.flatMap(p => [p, '']));
  for (const e of D.etapes) {
    const detail = `roadmap/${fichierEtape(e)}`;
    w(`## ${titreEtape(e)}`, '', e.pourquoi, '', `**À la fin** : ${e.capacite}`, '', `**La démo** : ${e.taches.at(-1).demo}`, '');
    if (e.arret) w(`**Si tu t’arrêtes ici** : ${e.arret}`, '');
    w(`Pas à pas, commandes de preuve, liens dans le code, notions et indices : [${detail}](${detail}).`, '');
    for (const t of e.taches) {
      w(`### ${titreTache(t)}`, '', infos(t), '', t.but, '', `**Preuve** : ${t.preuve.attendu} [La commande et ses ${t.preuve.controles.length} contrôles](${detail}#${ancre(titreTache(t))}).`, '');
    }
  }
  return l.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

function markdownEtape(D, e) {
  const l = [], w = (...x) => l.push(...x);
  const i = D.etapes.indexOf(e), lien = (x, mot) => (x ? `[${mot} : ${x.id}. ${x.titre}](${fichierEtape(x)})` : '');
  w(GENERE, '', `# ${titreEtape(e)}`, '', [`[Feuille de route](../ROADMAP.md#${ancre(titreEtape(e))})`, lien(D.etapes[i - 1], 'avant'), lien(D.etapes[i + 1], 'après')].filter(Boolean).join(' · '), '');
  w(e.pourquoi, '', `**À la fin** : ${e.capacite}`, '');
  if (e.arret) w(`**Si tu t’arrêtes ici** : ${e.arret}`, '');
  w('| Tâche | Durée |', '|---|---|', ...e.taches.map(t => `| [${titreTache(t)}](#${ancre(titreTache(t))}) | ${duree(t.minutes)} |`), '');
  for (const t of e.taches) tacheMarkdown(D, t, w);
  const mots = [...new Set(e.taches.flatMap(t => t.notions || []))].map(n => D.notions[n]).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  if (mots.length) w('## Les mots de cette étape', '', ...mots.map(n => `- **${n.titre}** : ${n.texte}${n.lien ? ` ([source](${n.lien}))` : ''}`));
  return l.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

function tacheMarkdown(D, t, w) {
  w(`## ${titreTache(t)}`, '', infos(t), '', t.but, '');
  if (t.pourquoi) w(t.pourquoi, '');
  if (t.seul) w('> Tu codes cette tâche toi-même. Ni les étapes ni les indices ne donnent la solution.', '');
  if (t.demo) w(`**La démo.** ${t.demo}`, '');
  if (t.prediction) w(`**Avant de commencer, parie.** ${t.prediction}`, '');
  w('### Le travail', '', ...t.pas.flatMap((x, i) => (typeof x === 'string' ? [`${i + 1}. ${x}`] : [`${i + 1}. ${x.fais}`, ...x.points.map(y => `   - ${y}`)])), '');
  if (t.ou?.length) w('### Où regarder', '', ...t.ou.map(o => `- [\`${o.nom}\`](${o.url})${o.note ? ` : ${o.note}` : ''}`), '');
  if (t.notions?.length) w(`Notions : ${t.notions.map(n => D.notions[n].titre).join(', ')}.`, '');
  w('### La preuve', '', '```bash', t.preuve.commandes.trim(), '```', '', t.preuve.attendu, '');
  if (t.preuve.avant) w(...(Array.isArray(t.preuve.avant) ? t.preuve.avant.map(x => `- ${x}`) : [t.preuve.avant]), '');
  if (t.preuve.pile) w(D.pile, '');
  w(...t.preuve.controles.map(c => `- [ ] ${c.libelle}`), '');
  w('<details><summary>Trois indices</summary>', '', ...t.indices.map((x, i) => `${i + 1}. ${x}`), '', '</details>', '');
  w('<details><summary>Pour vérifier que c’est compris</summary>', '', t.question.q, '', ...t.question.points.map(x => `- ${x}`), '', '</details>', '');
}

/* ---------- fire2-quest.html ---------- */

/* Les sections de ROADMAP.md reprises dans le jeu : paragraphes, listes et commandes, sans lien (le jeu est hors ligne). */
const sansLiens = s => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
function bloc(s) {
  if (s.startsWith('```')) return { code: s.replace(/^```\w*\n|\n```$/g, '') };
  if (/^- /.test(s)) return { liste: s.split(/\n(?=- )/).map(x => x.slice(2)) };
  /* Un tableau devient une liste : trois colonnes ne tiennent pas dans le panneau d'un téléphone. */
  if (s.startsWith('|')) return { liste: s.split('\n').slice(2).map(l => { const [a, b, ...c] = l.split('|').slice(1, -1).map(x => x.trim()); return `**${a}**, ${b} : ${c.join(', ')}`; }) };
  return { p: s };
}

function html(D) {
  const police = (nom, fichier, extra) => `@font-face{font-family:'${nom}';src:url(data:font/woff2;base64,${readFileSync(join(ICI, 'polices', fichier)).toString('base64')}) format('woff2');font-display:block;${extra}}`;
  const guide = D.roadmap.sections.filter(x => D.guide.includes(x.titre)).map(x => ({ titre: x.titre, blocs: x.texte.map(sansLiens).map(bloc) }));
  const jeu = { arcs: D.arcs, accueil: D.accueil, fin: D.fin, remise: D.remise, pile: D.pile, guide, trousse: lire('f2.sh'), notions: D.notions, etapes: D.etapes.map(e => ({ ...e, taches: e.taches.map(({ exemple_sortie, exemple_rate, ...t }) => t) })) };
  const sansFin = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  const morceaux = {
    '/*POLICES*/': police('Archivo', 'archivo-latin-standard-normal.woff2', 'font-weight:100 900;font-stretch:62% 125%') + police('Red Hat Mono', 'red-hat-mono-latin-wght-normal.woff2', 'font-weight:300 700'),
    '/*CSS*/': lire('quest.css'),
    '/*DONNEES*/': `window.FIRE2_DONNEES=${sansFin(JSON.stringify(jeu))};`,
    '/*MACHINE*/': sansFin(lire('machine.js')),
    '/*JUGE*/': sansFin(lire('juge.js')),
    '/*MOTEUR*/': sansFin(lire('quest.js')),
  };
  return Object.entries(morceaux).reduce((s, [k, v]) => s.replace(k, () => v), lire('gabarit.html'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  /* --etape=6 : ne montre que les fautes d'une étape (les autres peuvent être en chantier). */
  const seule = process.argv.find(a => a.startsWith('--etape='))?.slice(8);
  const D = chargerDonnees(seule);
  const fautes = controler(D).filter(f => !seule || f.startsWith(`${seule}.`) || f.startsWith(`étape ${seule} `));
  if (fautes.length) { console.error(fautes.join('\n')); console.error(`\n${fautes.length} fautes : rien n’a été écrit.`); process.exit(1); }
  const n = D.etapes.reduce((x, e) => x + e.taches.length, 0);
  console.log(`${D.etapes.length} étapes, ${n} tâches : contrôles passés.`);
  if (!process.argv.includes('--verifier')) {
    writeFileSync(join(RACINE, 'ROADMAP.md'), markdown(D));
    rmSync(join(RACINE, 'roadmap'), { recursive: true, force: true });
    mkdirSync(join(RACINE, 'roadmap'));
    for (const e of D.etapes) writeFileSync(join(RACINE, 'roadmap', fichierEtape(e)), markdownEtape(D, e));
    writeFileSync(join(RACINE, 'fire2-quest.html'), html(D));
    console.log('ROADMAP.md, roadmap/ et fire2-quest.html écrits.');
  }
}
