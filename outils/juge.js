/* Le juge : décide si une sortie collée prouve une tâche. Aucun DOM, aucun état : le même code sert au jeu et aux tests. */
window.FIRE2_JUGE = (() => {
'use strict';

const EXTRAIT_MAX = 4000;

const nettoyer = s => s
  .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '')
  .replace(/\u001b\][^\u0007\u001b]{0,2048}(?:\u0007|\u001b\\)?/g, '')
  .replace(/\r\n?/g, '\n');

const SECRETS = [
  /\b(Bearer\s+)[\w.~+/=-]{12,}/gi, /\b(ts(?:key|auth)-)[\w-]+/g, /\b(gh[pousr]_)\w{16,}/g, /\b(github_pat_)\w+/g,
  /\b(sk-)[\w-]{16,}/g, /((?:password|passwd|token|secret|api[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',}]{6,}/gi,
  /(-----BEGIN [A-Z ]*PRIVATE KEY-----)[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(\w{1,20}:\/\/[^:@\s/]{0,100}:)[^@\s]{1,200}(?=@)/g, /\b(Authorization:\s*(?:Basic|Digest)\s+)[^\n]+/gi, /\b((?:Set-)?Cookie:\s*)[^\n]+/gi,
  /\b(AKIA)[0-9A-Z]{16}\b/g, /\b(eyJ)[\w-]{8,}\.[\w-]+\.[\w-]+/g, /\b(xox[abprs]-)[\w-]+/g,
];
const masquer = s => SECRETS.reduce((x, r) => x.replace(r, '$1[masqué]'), s);

const motif = (source, drapeaux = 'im') => new RegExp(source, drapeaux);
const nombre = s => Number(String(s).replace(/[\s_]/g, '').replace(',', '.'));

function juger(t, brut, j) {
  const texte = nettoyer(brut);
  /* La commande est parfois recopiée avec sa sortie : la ligne `echo` ne compte pas comme jeton imprimé. */
  const imprime = texte.split('\n').some(l => l.includes(`fire2-quest ${t.id} ${j}`) && !/\becho\b/.test(l));
  const controles = [{
    libelle: `la sortie porte le jeton ${j}`, ok: imprime,
    aide: imprime ? '' : 'Relance la commande copiée depuis cette page : c’est elle qui imprime le jeton.',
  }];
  /* On juge ce qui suit le jeton : une vieille sortie collée au-dessus ne compte pas. */
  const depart = imprime ? texte.lastIndexOf(`fire2-quest ${t.id} ${j}`) : 0;
  const sortie = texte.slice(depart);
  for (const c of t.preuve.controles) {
    let ok = false, aide = c.aide || '';
    if (c.absent) {
      const m = sortie.match(motif(c.absent));
      ok = !m;
      if (m) aide = `Trouvé : « ${m[0].trim().slice(0, 120)} ». ${aide}`;
    } else if (c.compte) {
      const n = (sortie.match(motif(c.compte, 'gim')) || []).length;
      ok = n >= (c.min ?? 1) && n <= (c.max ?? Infinity);
      if (!ok) aide = `Trouvé ${n} fois, attendu ${c.max === undefined ? `au moins ${c.min ?? 1}` : `entre ${c.min ?? 0} et ${c.max}`}. ${aide}`;
    } else {
      const m = sortie.match(motif(c.motif));
      ok = Boolean(m);
      if (m && (c.min !== undefined || c.max !== undefined)) {
        const v = nombre(m[1]);
        ok = Number.isFinite(v) && v >= (c.min ?? -Infinity) && v <= (c.max ?? Infinity);
        if (!ok) aide = `Lu ${m[1]}, attendu ${c.min !== undefined ? `au moins ${c.min}` : ''}${c.min !== undefined && c.max !== undefined ? ' et ' : ''}${c.max !== undefined ? `au plus ${c.max}` : ''}. ${aide}`;
      }
    }
    controles.push({ libelle: c.libelle, ok, aide: ok ? '' : aide });
  }
  let mesure = null;
  if (t.preuve.mesure) {
    const m = sortie.match(motif(t.preuve.mesure.motif));
    const v = m ? nombre(m[1]) : NaN;
    if (Number.isFinite(v)) mesure = v;
  }
  return { ok: controles.every(c => c.ok), controles, mesure, extrait: extraire(sortie) };
}

function extraire(s) {
  const propre = masquer(s).trim();
  return propre.length <= EXTRAIT_MAX ? propre
    : propre.slice(0, EXTRAIT_MAX / 2) + '\n[… coupé …]\n' + propre.slice(-EXTRAIT_MAX / 2);
}

return { nettoyer, masquer, extraire, juger };
})();
