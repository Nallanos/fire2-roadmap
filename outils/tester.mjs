#!/usr/bin/env node
// Joue à fire2-quest.html dans un vrai Chromium et vérifie les promesses du jeu.
// Usage : node outils/tester.mjs            (après node outils/construire.mjs)
//         PLAYWRIGHT=/dossier/avec/node_modules CHROMIUM=/chemin/chrome node outils/tester.mjs
//         FILTRE='clavier|contraste' node outils/tester.mjs   (une partie des essais)
//         PAGE=/autre/fire2-quest.html ETAPES=/autres/etapes node outils/tester.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chargerDonnees } from './construire.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const requis = createRequire(join(process.env.PLAYWRIGHT || ICI, '/'));
let chromium;
for (const nom of ['playwright', 'playwright-core']) { try { ({ chromium } = requis(nom)); break; } catch { /* on essaie le suivant */ } }
if (!chromium) { console.error('Playwright introuvable. Installe-le hors du dépôt et donne son dossier dans PLAYWRIGHT.'); process.exit(2); }

const PAGE = pathToFileURL(process.env.PAGE || join(ICI, '..', 'fire2-quest.html')).href;
const D = chargerDonnees();
const taches = D.etapes.flatMap(e => e.taches);
const navigateur = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const resultats = [];
const vrai = (x, m) => { if (!x) throw new Error(m); };
const egal = (a, b, m) => { if (a !== b) throw new Error(`${m} : lu ${JSON.stringify(a)}, attendu ${JSON.stringify(b)}`); };

async function essai(nom, f, options = {}) {
  if (process.env.FILTRE && !new RegExp(process.env.FILTRE, 'i').test(nom)) return;
  const contexte = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, offline: true, acceptDownloads: true, ...options });
  const page = await contexte.newPage();
  const erreurs = [], requetes = [];
  page.on('pageerror', e => erreurs.push(e.message));
  page.on('console', m => m.type() === 'error' && erreurs.push(m.text()));
  page.on('request', r => { if (r.url() !== PAGE && !/^(data|blob):/.test(r.url())) requetes.push(r.url()); });
  const debut = performance.now();
  try {
    if (options.avant) await options.avant(page);
    await page.goto(PAGE);
    const detail = await f(page, contexte);
    egal(erreurs.join(' | '), '', 'erreurs de la page');
    egal(requetes.join(' | '), '', 'requêtes réseau');
    resultats.push(true);
    console.log(`ok     ${nom}${detail ? ` (${detail})` : ''}, ${Math.round(performance.now() - debut)} ms`);
  } catch (e) {
    resultats.push(false);
    console.log(`ÉCHEC  ${nom}\n       ${e.message.split('\n').slice(0, 6).join('\n       ')}`);
  }
  await contexte.close();
}

/* ---------- gestes ---------- */

const etat = page => page.evaluate(() => JSON.parse(localStorage.getItem('fire2-quest')));
const xp = page => page.evaluate(() => window.FIRE2_JEU.xpActuel());
const xpDe = t => (t.demo ? 50 : Math.round(t.minutes / 6));
const jeton = (page, id) => page.evaluate(i => window.FIRE2_JEU.jeton(i), id);
const prendre = async (page, id) => {
  await page.click('nav [data-vue=plan]');
  await page.click(`#vue [data-act=tache][data-id="${id}"]`);
};
const soumettre = async (page, texte) => { await page.fill('#collage', texte); await page.click('[data-act=verifier]'); };
const sortie = async (page, t, corps) => `fire2-quest ${t.id} ${await jeton(page, t.id)}\n${corps}`;
const prouver = async (page, t) => soumettre(page, await sortie(page, t, t.exemple_sortie));
const telecharge = async (page, geste) => {
  const [d] = await Promise.all([page.waitForEvent('download'), geste()]);
  return { nom: d.suggestedFilename(), texte: readFileSync(await d.path(), 'utf8') };
};

/* ---------- les promesses ---------- */

const [t1, t2] = taches.filter(t => !t.option);

await essai('premier lancement : 0 XP, une première tâche proposée', async page => {
  egal(await xp(page), 0, 'XP');
  vrai(await page.isVisible('text=Par où commencer'), 'pas d’accueil');
  egal(await page.locator('.choix button').first().getAttribute('data-id'), t1.id, 'première proposition');
  egal(await page.locator('.salle.allumee').count(), 0, 'pièces allumées');
});

await essai('une preuve ratée ne donne rien et reste au carnet', async page => {
  await prendre(page, t1.id);
  await soumettre(page, await sortie(page, t1, t1.exemple_rate));
  vrai(/Il manque/.test(await page.textContent('#resultat')), 'refus non affiché');
  egal(await xp(page), 0, 'XP');
  await page.click('nav [data-vue=carnet]');
  vrai((await page.textContent('#vue')).includes(t1.id), 'essai absent du carnet');
});

await essai('sans le jeton de cette page, la bonne sortie est refusée', async page => {
  await prendre(page, t1.id);
  await soumettre(page, t1.exemple_sortie);
  egal(await xp(page), 0, 'XP');
  await soumettre(page, `fire2-quest ${t1.id} ZZZZZ\n${t1.exemple_sortie}`);
  egal(await xp(page), 0, 'XP');
  await soumettre(page, await page.evaluate(id => window.FIRE2_JEU.commande(id), t1.id));
  egal(await xp(page), 0, 'XP après avoir collé la commande');
});

await essai('preuve acceptée, rechargement, même progression', async page => {
  await prendre(page, t1.id);
  await prouver(page, t1);
  egal(await xp(page), xpDe(t1), 'XP');
  vrai(await page.isVisible('.succes'), 'pas de retour de réussite');
  await page.click('nav [data-vue=machine]');
  egal(await page.locator('.lampe.prouvee').count(), 1, 'lampes allumées');
  await page.reload();
  egal(await xp(page), xpDe(t1), 'XP après rechargement');
  vrai(await page.isVisible('text=Où tu en étais'), 'pas de reprise');
  await prendre(page, t1.id);
  await prouver(page, t1);
  egal(await xp(page), xpDe(t1), 'rejouer une preuve ne doit pas rapporter deux fois');
});

await essai('la commande copiée porte le jeton', async (page, contexte) => {
  await contexte.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await prendre(page, t1.id);
  const commande = await page.textContent('.preuve pre');
  vrai(commande.includes(`fire2-quest ${t1.id} ${await jeton(page, t1.id)}`), 'jeton absent de la commande');
  await page.click('.preuve .copier');
  await page.waitForFunction(() => /Copié|Sélectionne/.test(document.querySelector('.preuve .copier').textContent));
});

await essai('validation à la main : pièce hachurée, 0 XP', async page => {
  await prendre(page, t1.id);
  await page.click('[data-act=main]');
  await page.fill('#raison', 'court');
  await page.click('[data-act=sceller]');
  egal(Object.keys((await etat(page))?.preuves || {}).length, 0, 'une raison trop courte passe');
  await page.fill('#raison', 'Le serveur répond bien, mais ma version de curl écrit autrement.');
  await page.click('[data-act=sceller]');
  egal(await xp(page), 0, 'XP');
  vrai((await etat(page)).preuves[t1.id].main, 'preuve à la main absente');
});

await essai('export, effacement, import : la partie revient à l’identique', async page => {
  for (const t of [t1, t2]) { await prendre(page, t.id); await prouver(page, t); }
  const avant = await etat(page);
  await page.click('[data-act=donnees]');
  const f = await telecharge(page, () => page.click('#dialogue [data-act=exporter]'));
  vrai(/\.json$/.test(f.nom), `nom de fichier ${f.nom}`);
  await page.click('[data-act=donnees]');
  await page.click('[data-act=zero]');
  await page.click('[data-confirme]');
  egal(await xp(page), 0, 'XP après effacement');
  await page.click('[data-act=donnees]');
  await page.fill('#import-texte', '{"v":1');
  await page.click('[data-act=importer]');
  vrai((await page.textContent('#import-msg')).length > 10, 'JSON cassé accepté sans message');
  await page.fill('#import-texte', '{"autre":"fichier"}');
  await page.click('[data-act=importer]');
  vrai(/fire2-quest/.test(await page.textContent('#import-msg')), 'fichier étranger accepté');
  await page.setInputFiles('#import-fichier', { name: f.nom, mimeType: 'application/json', buffer: Buffer.from(f.texte) });
  await page.waitForFunction(() => document.querySelector('#import-texte').value.includes('"preuves"'));
  await page.click('[data-act=importer]');
  egal(JSON.stringify((await etat(page)).preuves), JSON.stringify(avant.preuves), 'preuves');
  egal(await xp(page), xpDe(t1) + xpDe(t2), 'XP après import');
});

await essai('temps réel : facultatif, noté sur le reçu, sans effet sur les XP', async page => {
  for (const t of taches.slice(0, 3)) {
    await prendre(page, t.id);
    await prouver(page, t);
    egal(await page.locator('.succes [data-act=temps-reel]').count(), 0, 'le temps est demandé au moment de la réussite');
    await page.click(`.recu [data-act=temps-reel][data-min="240"]`);
  }
  egal(await xp(page), taches.slice(0, 3).reduce((n, t) => n + xpDe(t), 0), 'XP');
  await page.click('nav [data-vue=plan]');
  const rapport = Math.round(7200 / taches.slice(0, 3).reduce((n, t) => n + t.minutes, 0)) / 10;
  const texte = await page.textContent('.rythme');
  vrai(texte.includes(`${rapport.toLocaleString('fr-FR')} fois`), 'le rapport réel sur prévu manque');
  vrai(!/il reste/i.test(texte), 'le jeu affiche un compte à rebours');
});

await essai('une sauvegarde illisible n’est ni écrasée ni perdue', async page => {
  egal(await page.evaluate(() => localStorage.getItem('fire2-quest')), '{"v":1,"preuves":{"1.1"', 'sauvegarde au chargement');
  vrai(await page.isVisible('#alerte-illisible'), 'aucune alerte');
  vrai(!await page.isVisible('#alerte-memoire'), 'fausse alerte sur la mémoire');
  await prendre(page, t1.id);
  await prouver(page, t1);
  egal(await page.evaluate(() => localStorage.getItem('fire2-quest')), '{"v":1,"preuves":{"1.1"', 'sauvegarde après une preuve');
  egal((await telecharge(page, () => page.click('[data-act=garder-illisible]'))).texte, '{"v":1,"preuves":{"1.1"', 'fichier enregistré');
}, { avant: page => page.addInitScript(() => { if (!localStorage.getItem('fire2-quest')) localStorage.setItem('fire2-quest', '{"v":1,"preuves":{"1.1"'); }) });

await essai('import abîmé ou forgé : refusé ou rendu inoffensif, la partie en cours reste', async page => {
  await prendre(page, t1.id);
  await prouver(page, t1);
  const avant = JSON.stringify((await etat(page)).preuves);
  await page.click('[data-act=donnees]');
  for (const mauvais of ['{"v":1,"preuves":{},"essais":{"1.1":5}}', '{"v":1,"preuves":[]}', '{"v":2,"preuves":{}}', `{"v":1,"preuves":{},"essais":{"${t1.id}":[5]}}`]) {
    await page.fill('#import-texte', mauvais);
    await page.click('[data-act=importer]');
    vrai((await page.textContent('#import-msg')).length > 10, `accepté sans message : ${mauvais}`);
    egal(JSON.stringify((await etat(page)).preuves), avant, `preuves après ${mauvais}`);
  }
  await page.fill('#import-texte', JSON.stringify({ v: 1, preuves: { [t1.id]: { le: '2026-12-01T10:00:00Z', sortie: 'x', xp: '<img src=x onerror="window.__xss=1">' } } }));
  await page.click('[data-act=importer]');
  await page.click('nav [data-vue=carnet]');
  await page.waitForTimeout(100);
  vrai(!await page.evaluate(() => window.__xss || document.querySelector('#vue img')), 'du HTML importé s’exécute');
});

await essai('le focus reste en place après un indice, une étape, le temps choisi', async page => {
  await prendre(page, t1.id);
  await page.focus('[data-act=indice]');
  await page.keyboard.press('Enter');
  vrai(await page.evaluate(() => document.activeElement.matches('[data-act=indice]')), 'focus perdu après un indice');
  await page.focus('.etage[data-id="2"]');
  await page.keyboard.press('Enter');
  egal(await page.evaluate(() => document.activeElement.dataset.id), '2', 'focus après une étape');
  await page.click('[data-act=reprise]');
  await page.focus('[data-min="60"]');
  await page.keyboard.press('Enter');
  egal(await page.evaluate(() => document.activeElement.dataset.min), '60', 'focus après le temps');
});

await essai('le mot laissé revient à la reprise, avec la date de la dernière preuve', async page => {
  await prendre(page, t1.id);
  await prouver(page, t1);
  await page.click('.succes [data-act=prendre]');
  await page.fill('#mot', 'relire le Makefile avant de commencer');
  await page.reload();
  const texte = await page.textContent('.reprise');
  vrai(texte.includes('relire le Makefile'), 'le mot est absent');
  vrai(texte.includes(new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })), 'la date est absente');
});

await essai('la première étape finie : le jeu le dit, et le plan garde l’acquis', async page => {
  const e = D.etapes[0];
  for (const t of e.taches) { await prendre(page, t.id); await prouver(page, t); }
  vrai((await page.textContent('.succes h2')).includes('Étape 1 terminée'), 'fin d’étape non dite');
  await page.click('nav [data-vue=plan]');
  egal(await page.locator('.plan-etape.finie .acquis').count(), 1, 'acquis au plan');
});

await essai('la trousse f2.sh s’enregistre depuis le jeu, à l’identique', async page => {
  await page.click('.remise summary');
  const { nom, texte } = await telecharge(page, () => page.click('.reprise [data-act=trousse]'));
  egal(nom, 'f2.sh', 'nom');
  egal(texte, readFileSync(join(ICI, 'f2.sh'), 'utf8'), 'contenu');
});

await essai('quatre cents jours de pause : rien ne baisse, aucun reproche', async page => {
  await prendre(page, t1.id);
  await prouver(page, t1);
  const [avant, points] = [await etat(page), await xp(page)];
  await page.clock.install({ time: Date.now() + 400 * 864e5 });
  await page.reload();
  egal(await xp(page), points, 'XP');
  egal(JSON.stringify((await etat(page)).preuves), JSON.stringify(avant.preuves), 'preuves');
  const texte = await page.evaluate(() => document.body.innerText);
  const reproche = texte.match(/en retard|jours? sans|absen(t|ce) depuis|série (perdue|de)|tu as manqué|il y a \d+ jours/i);
  vrai(!reproche, `reproche trouvé : ${reproche?.[0]}`);
});

await essai('un secret collé par erreur n’entre pas dans la sauvegarde', async page => {
  await prendre(page, t1.id);
  await soumettre(page, await sortie(page, t1, `${t1.exemple_sortie}\nAuthorization: Bearer abcdefghijklmnop1234\npassword=hunter2hunter2`));
  const brut = JSON.stringify(await etat(page));
  vrai(!/abcdefghijklmnop1234|hunter2/.test(brut), 'secret enregistré');
});

await essai('navigateur qui refuse d’enregistrer : le jeu le dit et l’export marche', async page => {
  vrai(await page.isVisible('#alerte-memoire'), 'aucune alerte');
  await prendre(page, t1.id);
  await prouver(page, t1);
  egal(await xp(page), xpDe(t1), 'XP en mémoire');
  await page.click('[data-act=donnees]');
  const f = await telecharge(page, () => page.click('#dialogue [data-act=exporter]'));
  vrai(JSON.parse(f.texte).preuves[t1.id], 'export vide');
}, { avant: page => page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('refus', 'QuotaExceededError'); }; }) });

await essai('au clavier seul : prouver la première tâche', async page => {
  const versFocus = async (selecteur, max = 60) => {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(s => document.activeElement?.matches(s), selecteur)) return;
    }
    throw new Error(`${selecteur} n’est pas atteint au clavier`);
  };
  await versFocus('.choix button');
  await page.keyboard.press('Enter');
  await versFocus('#collage');
  await page.keyboard.insertText(await sortie(page, t1, t1.exemple_sortie));
  await versFocus('[data-act=verifier]');
  await page.keyboard.press('Enter');
  egal(await xp(page), xpDe(t1), 'XP');
  vrai(await page.evaluate(() => document.activeElement.matches('.succes')), 'le focus ne suit pas la réussite');
  await page.focus('.salle[tabindex="0"]');
  const depart = await page.evaluate(() => document.activeElement.dataset.salle);
  await page.keyboard.press('ArrowRight');
  vrai(await page.evaluate(() => document.activeElement.dataset.salle) !== depart, 'les flèches ne changent pas de pièce');
});

await essai('mouvement réduit : aucune animation ne tourne', async page => {
  await prendre(page, t1.id);
  await prouver(page, t1);
  await page.click('nav [data-vue=machine]');
  egal(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0, 'animations en cours');
}, { reducedMotion: 'reduce' });

for (const [largeur, hauteur] of [[320, 640], [390, 844], [768, 1024], [1280, 720], [1920, 1080]]) {
  await essai(`écran de ${largeur} × ${hauteur} : rien ne déborde`, async page => {
    await prendre(page, t1.id);
    await prouver(page, t1);
    for (const vue of ['machine', 'plan', 'carnet', 'instruments', 'notions']) {
      await page.click(`nav [data-vue=${vue}]`);
      const trop = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      vrai(trop <= 0, `vue ${vue} : ${trop} px de trop`);
      const coupes = await page.evaluate(() => [...document.querySelectorAll('#panneau, #vue')].filter(e => getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1).map(e => `${e.id} ${e.scrollWidth - e.clientWidth} px`));
      egal(coupes.join(', '), '', `vue ${vue}, défilement horizontal`);
      const vide = largeur > 1000 ? await page.evaluate(() => document.documentElement.scrollHeight - innerHeight) : 0;
      vrai(vide <= 0, `vue ${vue} : la page défile de ${vide} px sous le jeu`);
    }
  }, { viewport: { width: largeur, height: hauteur } });
}

for (const largeur of [390, 320]) await essai(`toutes les fiches, à ${largeur} px de large : lisibles, sans rien qui déborde`, async page => {
  const textes = x => (typeof x === 'string' ? [x] : [x.fais, ...x.points]);
  await page.click('nav [data-vue=plan]');
  for (const t of taches) {
    await prendre(page, t.id);
    const vu = await page.evaluate(() => {
      const fiche = document.querySelector('.fiche'), large = fiche.closest('#panneau, #vue') || document.body;
      return {
        lignes: fiche.querySelectorAll('.pas li').length,
        texte: fiche.textContent,
        pile: Boolean(fiche.querySelector('.pile')),
        trop: Math.max(document.documentElement.scrollWidth - innerWidth, large.scrollWidth - large.clientWidth),
      };
    });
    egal(vu.lignes, t.pas.flatMap(textes).length, `${t.id}, lignes de pas affichées`);
    egal(vu.pile, t.preuve.pile === true, `${t.id}, rappel de mettre la pile d’essai à jour`);
    vrai(!/undefined|\[object|\*\*|NaN/.test(vu.texte.replace(/NaN|undefined/g, m => (JSON.stringify(t).includes(m) ? '' : m)).replace(/\*\*/g, m => (JSON.stringify(t).includes(m) ? '' : m))), `${t.id}, texte mal rendu`);
    vrai(vu.trop <= 0, `${t.id} : ${vu.trop} px de trop`);
  }
  return `${taches.length} fiches`;
}, { viewport: { width: largeur, height: 844 } });

await essai('navigateur en retard : le cadrage du schéma reste valable', async page => {
  await prendre(page, t1.id);
  await page.click('nav [data-vue=machine]');
  await page.waitForTimeout(1300);
  const largeur = async () => Number((await page.getAttribute('#machine svg[role=group]', 'viewBox')).split(' ')[2]);
  const serre = await largeur();
  await page.click('[data-machine=tout]');
  await page.waitForTimeout(1300);
  vrai(await largeur() > serre, 'la vue entière ne s’est pas ouverte');
}, { viewport: { width: 900, height: 900 }, avant: page => page.addInitScript(() => {
  const vraie = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = f => vraie(t => f(t - 300));
}) });

await essai('contraste : tout texte visible atteint 4,5:1 (3:1 en grand)', async page => {
  await prendre(page, t1.id);
  await prouver(page, t1);
  const fautes = new Set();
  for (const vue of ['machine', 'plan', 'carnet', 'instruments', 'notions']) {
    await page.click(`nav [data-vue=${vue}]`);
    for (const f of await page.evaluate(() => {
      const lire = c => { const m = c.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0]; return { r: m[0], v: m[1], b: m[2], a: m[3] ?? 1 }; };
      const lum = c => [c.r, c.v, c.b].map(x => x / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
      const fond = e => { for (; e; e = e.parentElement) { const c = lire(getComputedStyle(e).backgroundColor); if (c.a > 0.99) return c; } return { r: 11, v: 31, b: 33 }; };
      const l = [];
      const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (marcheur.nextNode()) {
        const e = marcheur.currentNode.parentElement;
        if (!marcheur.currentNode.textContent.trim() || e.closest('svg, script, style, noscript, .sr, [hidden], dialog:not([open])') || !e.checkVisibility()) continue;
        const s = getComputedStyle(e), a = lum(lire(s.color)), b = lum(fond(e)), taux = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const grand = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
        if (taux < (grand ? 3 : 4.5)) l.push(`${taux.toFixed(2)} « ${marcheur.currentNode.textContent.trim().slice(0, 40)} »`);
      }
      return l;
    })) fautes.add(`${vue} ${f}`);
  }
  egal([...fautes].join(' ; '), '', 'textes trop pâles');
});

await essai('les tâches en option ne retiennent rien : l’essentiel seul mène à Plein jour', async page => {
  const options = taches.filter(t => t.option);
  if (!options.length) return 'aucune option dans cette version';
  await page.evaluate(ids => {
    const preuves = Object.fromEntries(window.FIRE2_JEU.taches.filter(t => !ids.includes(t.id)).map(t => [t.id, { le: '2026-12-01T10:00:00Z', sortie: 'x', xp: window.FIRE2_JEU.xpDe(t) }]));
    localStorage.setItem('fire2-quest', JSON.stringify({ v: 1, preuves, courante: null }));
  }, options.map(t => t.id));
  await page.reload();
  vrai((await page.textContent('#xp')).includes('Plein jour'), 'dernier palier non atteint');
  vrai(await page.isVisible('.reprise [data-act=exporter-svg]'), 'pas de bouton d’export à la fin');
  vrai(await page.locator('.choix button').count() > 0, 'les options ne sont plus proposées');
  return `${options.length} options`;
});

await essai('partie complète : chaque preuve passe, chaque démo tourne, Plein jour', async page => {
  const total = taches.reduce((n, t) => n + xpDe(t), 0);
  let attendu = 0;
  await prendre(page, t1.id);
  for (let i = 0; i < taches.length; i++) {
    const id = await page.getAttribute('#panneau', 'data-tache');
    const t = taches.find(x => x.id === id);
    await prouver(page, t);
    attendu += xpDe(t);
    egal(await xp(page), attendu, `XP après ${id}`);
    if (t.demo) { await page.click('[data-act=scene]'); await page.waitForTimeout(60); }
    if (i < taches.length - 1) await page.click('.succes [data-act=prendre]');
  }
  egal(await xp(page), total, 'XP final');
  vrai((await page.textContent('#xp')).includes('Plein jour'), 'dernier palier non atteint');
  egal(await page.locator('.lampe:not(.prouvee)').count(), 0, 'lampes éteintes');
  await page.click('[data-act=donnees]');
  const svg = await telecharge(page, () => page.click('#dialogue [data-act=exporter-svg]'));
  vrai(await page.evaluate(s => !new DOMParser().parseFromString(s, 'image/svg+xml').querySelector('parsererror'), svg.texte), 'SVG mal formé');
  if (!await page.isVisible('#dialogue [data-act=exporter-carnet]')) await page.click('[data-act=donnees]');
  const md = await telecharge(page, () => page.click('#dialogue [data-act=exporter-carnet]'));
  vrai(taches.every(t => md.texte.includes(t.id)), 'carnet incomplet');
  const poids = await page.evaluate(() => localStorage.getItem('fire2-quest').length);
  vrai(poids < 4_000_000, `sauvegarde de ${poids} caractères`);
  return `${taches.length} preuves, ${total} XP, sauvegarde de ${Math.round(poids / 1024)} Kio`;
});

await navigateur.close();
const rates = resultats.filter(x => !x).length;
console.log(`\n${resultats.length - rates} essais réussis sur ${resultats.length}.`);
process.exit(rates ? 1 : 0);
