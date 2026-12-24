/* La machine : coupe de l'architecture réelle de fire2, dessinée en SVG.
   Une pièce = une salle. Une tâche = une lampe dans la salle. La salle s'éclaire quand toutes ses lampes sont prouvées.
   Interface : monter(el,{choisir}), actualiser({statuts,courante,zone,eclat,finies,calme}), scene(etape), exporterSVG(mesures). */
window.FIRE2_MACHINE = (() => {
'use strict';

const D = window.FIRE2_DONNEES;
const L = 1240, H = 872, SOL = 700;

/* ---------- plan des salles : [id, nom, x, y, l, h, icône, existe déjà dans fire2] ---------- */
const SALLES = [
  ['c.agent', 'Agent de dev', 30, 44, 126, 104, 'agent', 1],
  ['c.sdk', 'SDK E2B', 164, 44, 126, 104, 'prise', 0],

  ['o.api', 'API', 40, 230, 118, 104, 'porte', 1],
  ['o.cles', 'Clés|et quotas', 166, 230, 118, 104, 'cle', 1],
  ['o.console', 'Console', 40, 342, 118, 104, 'ecran', 1],
  ['o.file', 'File de|travaux', 166, 342, 118, 104, 'file', 1],
  ['o.base', 'Postgres', 40, 454, 118, 104, 'base', 1],
  ['o.place', 'Placement', 166, 454, 118, 104, 'aiguille', 1],
  ['o.modeles', 'Modèles', 40, 566, 118, 104, 'moule', 0],
  ['o.routeur', 'Routeur|de ports', 166, 566, 118, 104, 'routeur', 0],

  ['w.porte', 'Porte gRPC', 382, 140, 103, 100, 'verrou', 1],
  ['w.pouls', 'Heartbeats', 493, 140, 103, 100, 'pouls', 1],
  ['w.mgr', 'Gestionnaire', 604, 140, 103, 100, 'chef', 1],
  ['w.shim', 'Shim', 715, 140, 103, 100, 'gant', 1],
  ['w.jailer', 'Jailer', 826, 140, 103, 100, 'cage', 1],

  ['v.noyau', 'Noyau', 394, 282, 96, 100, 'puce', 1],
  ['v.exec', 'Exec', 498, 282, 96, 100, 'invite', 1],
  ['v.fichiers', 'Fichiers', 602, 282, 96, 100, 'dossier', 0],
  ['v.image', 'Image|outillée', 394, 390, 96, 100, 'outils', 0],
  ['v.taille', 'CPU et|mémoire', 498, 390, 96, 100, 'jauge', 0],
  ['v.eth', 'eth0', 602, 390, 96, 100, 'fiche', 0],

  ['n.netns', 'Netns, tap', 730, 258, 96, 76, 'tap', 0],
  ['n.nat', 'NAT', 833, 258, 96, 76, 'nat', 0],
  ['n.dns', 'DNS', 730, 342, 96, 76, 'dns', 0],
  ['n.mur', 'Pare-feu', 833, 342, 96, 76, 'mur', 0],
  ['n.entree', 'Entrées', 730, 426, 96, 76, 'entree', 0],
  ['n.coffre', 'Coffre', 833, 426, 96, 76, 'coffre', 0],

  ['d.thin', 'Pool dm-thin', 382, 522, 177, 72, 'disque', 1],
  ['d.snap', 'Snapshot disque', 567, 522, 177, 72, 'calque', 0],
  ['m.gel', 'Pause et reprise', 752, 522, 177, 72, 'gel', 0],
  ['m.clone', 'Clones', 382, 602, 177, 72, 'clones', 0],
  ['m.identite', 'Identité au réveil', 567, 602, 177, 72, 'empreinte', 0],
  ['m.paresse', 'Mémoire paresseuse', 752, 602, 177, 72, 'pages', 0],

  ['i.net', 'Internet', 1000, 52, 212, 104, 'monde', 0],
  ['i.prive', 'Réseaux privés', 1000, 176, 212, 80, 'barriere', 0],

  ['x.enrole', 'Enrôlement', 1002, 372, 100, 100, 'poignee', 0],
  ['x.vm', 'Machine 2', 1110, 372, 100, 100, 'batiment', 0],
  ['x.affinite', 'Affinité', 1002, 480, 100, 100, 'aimant', 0],
  ['x.drain', 'Vidange', 1110, 480, 100, 100, 'vidange', 0],
  ['x.objets', 'Stockage partagé', 1002, 588, 208, 86, 'tonneaux', 0],

  ['f.licence', 'Licence', 30, 758, 140, 100, 'papier', 0],
  ['f.ci', 'CI', 179, 758, 140, 100, 'feux', 0],
  ['f.kvm', 'Banc KVM', 328, 758, 140, 100, 'banc', 0],
  ['f.versions', 'Firecracker', 477, 758, 140, 100, 'flamme', 1],
  ['f.doctor', 'doctor', 626, 758, 140, 100, 'stetho', 0],
  ['f.install', 'Installation', 775, 758, 140, 100, 'caisse', 1],
  ['f.mesure', 'Mesures', 924, 758, 140, 100, 'chrono', 0],
  ['f.docs', 'Docs, releases', 1073, 758, 139, 100, 'livre', 1],
].map(([id, nom, x, y, l, h, icone, existe]) => ({ id, nom: nom.replace('|', ' '), lignes: nom.split('|'), x, y, l, h, icone, existe: Boolean(existe) }));
const parSalle = new Map(SALLES.map(s => [s.id, s]));

/* ---------- icônes au trait, grille de 24 ---------- */
const ICONES = {
  agent: 'M4 5h16v11H4zM8 20h8M12 16v4M7.5 9l2 1.8-2 1.8M12 13h4',
  prise: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  porte: 'M6 21V3h12v18M3 21h18M15 12h.01',
  cle: 'M8 15a4 4 0 1 1 3.4-6.1L20 9v3h-2.5v2.5h-3V12h-3A4 4 0 0 1 8 15zM8 11h.01',
  ecran: 'M3 5h18v12H3zM9 21h6M7 13l3-3 2.5 2L17 8',
  file: 'M3 6h11M3 12h11M3 18h11M18 5v13M15.5 15.5L18 18l2.5-2.5',
  base: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.700 3.100 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3.100 3 7 3s7-1.300 7-3',
  aiguille: 'M12 21v-7M12 14L5 7M12 14l7-7M5 11V7h4M19 11V7h-4',
  moule: 'M4 8h16v12H4zM8 8V4h8v4M8 14h8',
  routeur: 'M12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 9V3M12 21v-6M9 12H3M21 12h-6',
  verrou: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2.500',
  pouls: 'M2 12h5l2.500-6 4 12 2.500-6h6',
  chef: 'M12 3v5M5 21v-5h14v5M12 8v8M9 3h6M5 21h.01M12 21v-5',
  gant: 'M7 21v-6L4 11l2-1 3 2.500V5a1.500 1.500 0 0 1 3 0v5M12 5a1.500 1.500 0 0 1 3 0v5M15 7a1.500 1.500 0 0 1 3 0v8l-1 6',
  cage: 'M4 4h16v16H4zM8 4v16M12 4v16M16 4v16',
  puce: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  invite: 'M3 5h18v14H3zM7 10l3 2.500L7 15M12.500 15H17',
  dossier: 'M3 6h6l2 2.500h10V19H3z',
  outils: 'M14.500 6.500a4 4 0 0 1 5-3l-2.500 2.500 1.500 1.500L21 5a4 4 0 0 1-5 5L8 19a2 2 0 0 1-3-3z',
  jauge: 'M4 18a8.500 8.500 0 1 1 16 0M12 15l4-5M4 18h3M17 18h3',
  fiche: 'M5 8h14v9H5zM9 8V5h6v3M9 13v4M12 13v4M15 13v4',
  tap: 'M4 12h6M14 12h6M10 7v10M14 7v10',
  nat: 'M4 8h13M14 5l3 3-3 3M20 16H7M10 13l-3 3 3 3',
  dns: 'M4 6h10M4 12h7M4 18h10M17 9l3 3-3 3',
  mur: 'M3 6h18v12H3zM3 12h18M9 6v6M15 6v6M6 12v6M12 12v6M18 12v6',
  entree: 'M12 4h8v16h-8M3 12h11M11 9l3 3-3 3',
  coffre: 'M4 5h16v14H4zM12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 9V7M15 12h2',
  disque: 'M4 5h16v14H4zM4 14h16M16 16.500h.01M8 9h5',
  calque: 'M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  gel: 'M12 3v18M4.200 7.500l15.600 9M4.200 16.500l15.600-9M9.500 4.500L12 7l2.500-2.500M9.500 19.500L12 17l2.500 2.500',
  clones: 'M9 9h11v11H9zM5.500 15H4V4h11v1.500',
  empreinte: 'M6 18c1-2 1.500-4 1.500-6a4.500 4.500 0 0 1 9 0c0 3-.5 5.500-1.500 8M12 12c0 3.500-.7 6-2 8.500M4.500 9a8 8 0 0 1 14.500-1',
  pages: 'M5 3h9l5 5v13H5zM14 3v5h5M9 13h6M9 17h3',
  monde: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3.500 6 3.500 9s-.5 6-3.500 9c-3-3-3.500-6-3.500-9s.5-6 3.500-9z',
  barriere: 'M3 9h18v5H3zM6 14v6M18 14v6M7 14l5-5M12 14l5-5',
  poignee: 'M3 8l5-2 4 3 4-3 5 2v7l-4 1-5 4-5-4-4-1zM12 9l-2.500 3 2 1.500L14 12',
  batiment: 'M5 21V4h9v17M14 10h5v11M3 21h18M8 8h3M8 12h3M8 16h3',
  aimant: 'M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0zM5 8h4M15 8h4',
  vidange: 'M4 5h16l-6 8v5l-4 2v-7z',
  tonneaux: 'M4 7h7v12H4zM13 7h7v12h-7zM4 11h7M4 15h7M13 11h7M13 15h7',
  papier: 'M6 3h12v18H6zM9 8h6M9 12h6M13.500 17m-1.500 0a1.500 1.500 0 1 0 3 0 1.500 1.500 0 1 0-3 0',
  feux: 'M8 3h8v18H8zM12 7h.01M12 12h.01M12 17h.01',
  banc: 'M3 9h18v3H3zM6 12v8M18 12v8M9 9V5h6v4',
  flamme: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2.500 1.500-4 2.500-5 .5 2 1.500 2.500 2 2.500C11 9 10.500 6 12 3z',
  stetho: 'M6 3v6a4 4 0 0 0 8 0V3M10 13v3a4 4 0 0 0 8 0v-3M18 11m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  caisse: 'M4 8h16v12H4zM4 8l3-4h10l3 4M12 4v9M9.500 11L12 13.500l2.500-2.500',
  chrono: 'M12 8a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM12 11v4l2.500 1.500M10 3h4M12 3v5',
  livre: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14',
};

/* ---------- tuyaux : [id, de, vers, tracé] ---------- */
const TUYAUX = [
  ['demande', 'c.agent', 'o.api', 'M70 148V230'],
  ['sdk', 'c.sdk', 'o.api', 'M227 148V169H112V230'],
  ['ordre', 'o.place', 'w.porte', 'M284 490H334V190H382'],
  ['corridor', 'w.porte', 'w.jailer', 'M434 190H877'],
  ['demarrage', 'w.jailer', 'v.noyau', 'M877 240V248H442V282'],
  ['sortie', 'v.eth', 'n.netns', 'M698 440H714V296H730'],
  ['vers-nat', 'n.netns', 'n.nat', 'M826 296H833'],
  ['internet', 'n.nat', 'i.net', 'M929 296H960V104H1000'],
  ['refus', 'n.mur', 'i.prive', 'M929 380H980V216H1000'],
  ['racine', 'd.thin', 'v.image', 'M442 522V490'],
  ['photo', 'd.thin', 'd.snap', 'M559 558H567'],
  ['reveil', 'm.gel', 'v.taille', 'M840 522V507H546V490'],
  ['copie', 'd.snap', 'm.clone', 'M640 594V598H470V602'],
  ['partage', 'm.identite', 'x.objets', 'M655 674V687H1106V674'],
  ['tailnet', 'o.place', 'x.enrole', 'M284 530H312V716H966V422H1002'],
  ['pages', 'm.paresse', 'v.taille', 'M929 638H948V507H546V490'],
  ['retour', 'n.entree', 'o.routeur', 'M730 464H720V507H352V618H284'],
];

/* ---------- ce que chaque étape met en mouvement ---------- */
const SCENES = {
  requete: [['demande', 0], ['ordre', 900], ['corridor', 1900], ['demarrage', 2900]],
  refus: [['sortie', 0], ['refus', 800, 'refus'], ['refus', 1700, 'refus']],
  garde: [['ordre', 0, 'refus'], ['ordre', 1300], ['corridor', 2300]],
  paquets: [['sortie', 0], ['vers-nat', 700], ['internet', 900], ['refus', 1900, 'refus']],
  entrant: [['retour', 0, 'inverse'], ['sortie', 1500, 'inverse']],
  disque: [['racine', 0], ['photo', 800], ['copie', 1300]],
  gel: [['reveil', 0]],
  clones: [['copie', 0], ['copie', 300], ['copie', 600]],
  pages: [['pages', 0], ['pages', 350], ['pages', 700]],
  tailnet: [['tailnet', 0], ['partage', 1600]],
  sdk: [['sdk', 0], ['ordre', 900], ['corridor', 1800]],
};

const NS = 'http://www.w3.org/2000/svg';
const echap = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const tachesDe = new Map(SALLES.map(s => [s.id, []]));
for (const e of D.etapes) for (const t of e.taches) tachesDe.get(t.piece)?.push({ ...t, etape: e.id });
const etapeParId = new Map(D.etapes.map(e => [e.id, e]));
const sallesDe = id => [...new Set((etapeParId.get(id)?.taches || []).map(t => t.piece))].map(p => parSalle.get(p)).filter(Boolean);

let racine, svg, choisir, dernier = null, vueActuelle = [0, 0, L, H], animation = 0, premier = true;

/* ---------- dessin ---------- */

const STYLE = `
.mur{fill:none;stroke:#6f9f9b;stroke-width:2.5}.dalle{stroke:#3d6a69;stroke-width:2.5}.interieur{fill:#102b2e}.terre{fill:#091a1c}
.mur.fin{stroke-width:1.5}.nom-lieu{font-weight:650;font-size:18px;font-stretch:108%;fill:#cfe3dd}.nom-lieu.petit{font-size:14px}.salle rect.fond{fill:#1b3f42;stroke:#3d6a69;stroke-width:1.5}
.salle.absente rect.fond{fill:#112e31;stroke-dasharray:5 5}.salle .glyphe{fill:none;stroke:#8fb8b3;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.salle.absente .glyphe{stroke:#5f8f8c}.salle .nom{font-size:15.5px;font-weight:520;letter-spacing:-.01em;fill:#d5e6e0}.salle.absente .nom{fill:#a9c6c1}
.salle .halo{opacity:0;pointer-events:none;transition:opacity .9s}.salle .lampe{fill:#0b1f21;stroke:#6f9f9b;stroke-width:1.2}.salle .lampe.prouvee{fill:#ffcf4a;stroke:#ffe9a8}
.salle .lampe.main{fill:url(#hachure);stroke:#ffcf4a}.salle .lampe.encours{stroke:#eaf3ee;stroke-width:2}.salle .lampe.option{stroke-dasharray:2 1.500}.salle .lampe.option.prouvee,.salle .lampe.option.main{stroke-dasharray:none}
.salle.partielle rect.fond{fill:#3a4a2f;stroke:#9c8a45}.salle.partielle .glyphe{stroke:#ffe9a8}.salle.partielle .nom{fill:#fff6dc}
.salle.allumee rect.fond{fill:url(#lumiere);stroke:#ffe9a8;stroke-dasharray:none}.salle.allumee .glyphe{stroke:#3a2a05}.salle.allumee .nom{fill:#221804;font-weight:650}
.salle.allumee .halo{opacity:1}.salle.allumee .lampe.prouvee{fill:#fff6d8;stroke:#7a5a10}
.salle.hachuree rect.fond{fill:url(#hachure-large);stroke:#ffcf4a}
.tuyau{fill:none;stroke:#2b5355;stroke-width:4;stroke-linejoin:round;transition:stroke .8s}.tuyau.actif{stroke:#c79a35}
.vise{fill:none;stroke:#eaf3ee;stroke-width:2.5}`;

function salleSVG(s) {
  const ts = tachesDe.get(s.id), bas = s.h < 80, e = bas ? 26 : 34;
  /* Trois rangées de lampes au plus : au-delà, des lampes plus petites, pour ne jamais couvrir le nom. */
  const colonnes = pas => Math.min(8, Math.floor((s.l - 32 - e) / pas) + 1);
  const lignesMax = bas ? 2 : 3, petites = Math.ceil(ts.length / colonnes(13)) > lignesMax;
  const [pas, rang, lg, ht] = petites ? [9.500, 12, 7, 9] : [13, 16, 9, 12], parLigne = petites ? Math.max(colonnes(pas), Math.ceil(ts.length / (lignesMax + 1))) : colonnes(pas);
  const lampes = ts.map((t, i) => {
    const r = Math.floor(i / parLigne), c = i % parLigne;
    /* Une tâche en option a une lampe ronde. */
    return `<rect class="lampe${t.option ? ' option' : ''}" data-tache="${t.id}" x="${s.x + s.l - 9 - lg - c * pas}" y="${s.y + 10 + (t.option ? (ht - lg) / 2 : 0) + r * rang}" width="${lg}" height="${t.option ? lg : ht}" rx="${t.option ? lg / 2 : 1.500}"/>`;
  }).join('');
  const texte = s.lignes.map((x, i) => `<text class="nom" x="${s.x + 11}" y="${s.y + s.h - 12 - (s.lignes.length - 1 - i) * 17}">${echap(x)}</text>`).join('');
  return `<g class="salle" data-salle="${s.id}" ${ts.length ? 'role="button" tabindex="-1"' : ''}>
    <rect class="halo" x="${s.x - 40}" y="${s.y - 40}" width="${s.l + 80}" height="${s.h + 80}" fill="url(#halo)"/>
    <rect class="fond" x="${s.x}" y="${s.y}" width="${s.l}" height="${s.h}" rx="4"/>
    <path class="glyphe" transform="translate(${s.x + 9} ${s.y + 8}) scale(${e / 24})" d="${ICONES[s.icone]}"/>
    ${lampes}${texte}</g>`;
}

/* Décor : nuit, collines, bâtiments en coupe, terre. Rien ici ne porte d'information. */
function decor() {
  const etoiles = [[330, 34], [420, 66], [512, 22], [640, 58], [742, 18], [850, 74], [905, 30], [355, 92], [590, 88], [960, 20], [312, 160], [700, -40], [180, -30], [1080, -60], [430, -90], [900, -110]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.300 : 2}" fill="#8fb8b3"/>`).join('');
  const cailloux = [[60, 902], [240, 884], [420, 912], [610, 890], [800, 908], [990, 884], [1170, 906], [140, 940], [520, 948], [890, 944]]
    .map(([x, y], i) => `<path d="M${x} ${y}q${10 + i % 4 * 3}-9 ${24 + i % 3 * 5} 0" fill="none" stroke="#1f4144" stroke-width="2"/>`).join('');
  return `
    <rect x="-900" y="-900" width="${L + 1800}" height="${SOL + 910}" fill="#0b1f21"/>
    <rect id="aube" x="-900" y="180" width="${L + 1800}" height="${SOL - 180}" fill="url(#ciel)" opacity="0"/>${etoiles}
    <path d="M-900 ${SOL}V560Q-400 470-60 560T330 540T700 500T980 440T1330 520T2140 480V${SOL}Z" fill="#0f2a2c"/>
    <rect class="terre" x="-900" y="${SOL}" width="${L + 1800}" height="1200"/>${cailloux}
    <path class="dalle" d="M-900 ${SOL}H${L + 900}"/>

    <path d="M44 148V190M276 148V190" stroke="#3d6a69" stroke-width="3"/>
    <rect class="interieur" x="30" y="190" width="264" height="${SOL - 190}"/><path class="mur" d="M30 ${SOL}V190H294V${SOL}M18 190H306"/>
    <text class="nom-lieu" text-anchor="end" x="284" y="216">Orchestrateur</text>

    <rect class="interieur" x="372" y="100" width="567" height="${SOL - 100}"/><path class="mur" d="M372 ${SOL}V100H939V${SOL}M360 100H951"/>
    <path class="mur" d="M868 100V72h26V100M862 72h38M420 100V84h52V100"/>
    <text class="nom-lieu" x="384" y="126">Worker</text>
    <rect x="384" y="256" width="324" height="244" rx="10" fill="#0c2325" stroke="#6f9f9b" stroke-width="2.500"/>
    <text class="nom-lieu petit" text-anchor="end" x="696" y="275">microVM</text>
    <path class="dalle" d="M372 513H939"/>

    <rect class="interieur" x="992" y="330" width="228" height="${SOL - 330}"/><path class="mur" d="M992 ${SOL}V330H1220V${SOL}M982 330H1230"/>
    <path class="mur" d="M1176 330V308h20V330"/>
    <text class="nom-lieu" x="1002" y="357">Deuxième worker</text>
    <path d="M1000 52V34h22V18h20V34h26V26h30V8h18V26h26V38h24V20h22V38h24V52" fill="#112e31" stroke="#5f8f8c" stroke-width="2"/>
    <path class="mur fin" d="M1000 268H1212M1012 262v12M1052 262v12M1092 262v12M1132 262v12M1172 262v12M1202 262v12"/>
    <text class="nom-lieu" x="30" y="745">Fondations</text>
    <g id="jumelles"></g>`;
}

function svgComplet() {
  return `<svg xmlns="${NS}" viewBox="0 0 ${L} ${H}" role="group" focusable="false" aria-label="Coupe de la machine fire2. Les flèches passent d’une salle à l’autre, Entrée ouvre sa tâche." preserveAspectRatio="xMidYMid meet">
  <defs><style>${STYLE}</style>
    <linearGradient id="lumiere" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#f3b431"/></linearGradient>
    <linearGradient id="ciel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf4a" stop-opacity="0"/><stop offset="1" stop-color="#ffb347" stop-opacity=".55"/></linearGradient>
    <radialGradient id="halo"><stop offset=".35" stop-color="#ffcf4a" stop-opacity=".34"/><stop offset="1" stop-color="#ffcf4a" stop-opacity="0"/></radialGradient>
    <pattern id="hachure" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#0b1f21"/><rect width="1.800" height="4" fill="#ffcf4a"/></pattern>
    <pattern id="hachure-large" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="#23484a"/><rect width="2.500" height="9" fill="#ffcf4a" fill-opacity=".45"/></pattern>
  </defs>
  ${decor()}
  <g id="tuyaux">${TUYAUX.map(([id, , , d]) => `<path class="tuyau" id="tuyau-${id}" d="${d}"/>`).join('')}</g>
  <g id="salles">${SALLES.map(salleSVG).join('')}</g>
  <g id="vifs"></g><g id="viseur"></g></svg>`;
}

function monter(el, options) {
  racine = el; choisir = options.choisir; premier = true;
  el.innerHTML = `${svgComplet()}
    <div class="mach-barre"><div id="legende" aria-hidden="true">
      <span><svg viewBox="0 0 20 13"><rect x="1" y="1" width="18" height="11" rx="2" fill="#112e31" stroke="#5f8f8c" stroke-dasharray="3 3"/></svg>à construire</span>
      <span><svg viewBox="0 0 20 13"><rect x="1" y="1" width="18" height="11" rx="2" fill="#1b3f42" stroke="#6f9f9b"/></svg>existe, sans preuve</span>
      <span><svg viewBox="0 0 20 13"><rect x="1" y="1" width="18" height="11" rx="2" fill="#3a4a2f" stroke="#9c8a45"/></svg>en partie prouvé</span>
      <span><svg viewBox="0 0 20 13"><rect x="1" y="1" width="18" height="11" rx="2" fill="#ffcf4a"/></svg>prouvé</span>
      <span><svg viewBox="0 0 20 13"><rect x="1" y="1" width="18" height="11" rx="2" fill="url(#hachure-large)" stroke="#ffcf4a"/></svg>validé à la main</span>
      <span><svg viewBox="0 0 20 13"><rect x="5" y="1" width="9" height="11" rx="1.500" fill="#0b1f21" stroke="#6f9f9b"/></svg>une tâche</span>${D.etapes.some(e => e.taches.some(t => t.option)) ? `
      <span><svg viewBox="0 0 20 13"><circle cx="10" cy="6.500" r="4.500" fill="#0b1f21" stroke="#6f9f9b" stroke-dasharray="2 1.500"/></svg>en option</span>` : ''}</div>
    <div class="mach-outils"><button type="button" data-machine="tout" hidden>Voir toute la machine</button><button type="button" data-machine="rejouer" hidden>Faire tourner</button></div></div>
    <div id="bulle" hidden></div>`;
  svg = el.querySelector('svg');
  vueActuelle = [0, 0, L, H];
  const premiereSalle = svg.querySelector('.salle[role]');
  premiereSalle?.setAttribute('tabindex', '0');
  svg.addEventListener('click', ev => { const g = ev.target.closest('.salle[role]'); if (g) ouvrir(g.dataset.salle, ev.target.dataset.tache); });
  svg.addEventListener('keydown', clavier);
  svg.addEventListener('pointermove', ev => { const g = ev.target.closest?.('.salle[role]'); g ? bulle(g.dataset.salle, ev.clientX, ev.clientY) : cacherBulle(); });
  svg.addEventListener('pointerleave', cacherBulle);
  svg.addEventListener('focusin', ev => {
    const g = ev.target.closest('.salle'); if (!g) return;
    for (const x of svg.querySelectorAll('.salle[role]')) x.setAttribute('tabindex', x === g ? '0' : '-1');
    if (g.matches(':focus-visible')) { const b = g.querySelector('.fond').getBoundingClientRect(); bulle(g.dataset.salle, b.left + b.width / 2, b.bottom); }
  });
  svg.addEventListener('focusout', cacherBulle);
  el.addEventListener('click', ev => {
    const b = ev.target.closest('[data-machine]'); if (!b) return;
    if (b.dataset.machine === 'tout') { dernier.zone = null; libre = true; actualiser({ ...dernier, zone: null, eclat: null }); racine.dispatchEvent(new CustomEvent('machine-tout', { bubbles: true })); }
    if (b.dataset.machine === 'rejouer') scene(dernier.zone);
  });
}
let libre = false;

/* Entrée sur une salle : la première tâche ouverte, sinon la première non prouvée, sinon la dernière. */
function ouvrir(id, tache) {
  const ts = tachesDe.get(id); if (!ts?.length) return;
  const st = dernier.statuts;
  const t = ts.find(x => x.id === tache) || ts.find(x => ['encours', 'ouverte'].includes(st[x.id])) || ts.find(x => st[x.id] === 'apres') || ts[ts.length - 1];
  cacherBulle();
  choisir(t.id);
}

/* Flèches : la salle la plus proche dans la direction demandée. */
function clavier(ev) {
  const g = ev.target.closest('.salle[role]'); if (!g) return;
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ouvrir(g.dataset.salle); return; }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key]; if (!dir) return;
  ev.preventDefault();
  const a = parSalle.get(g.dataset.salle), ax = a.x + a.l / 2, ay = a.y + a.h / 2;
  let mieux = null, score = Infinity;
  for (const s of SALLES) {
    if (s === a || !tachesDe.get(s.id).length) continue;
    const dx = s.x + s.l / 2 - ax, dy = s.y + s.h / 2 - ay, long = dx * dir[0] + dy * dir[1], travers = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
    if (long > 5 && long + travers * 2.500 < score) { score = long + travers * 2.500; mieux = s; }
  }
  if (mieux) svg.querySelector(`[data-salle="${mieux.id}"]`).focus();
}

const MOTS = { prouvee: 'prouvée', main: 'à la main', encours: 'en cours', ouverte: 'ouverte', apres: 'plus tard' };
function bulle(id, cx, cy) {
  const s = parSalle.get(id), ts = tachesDe.get(id), b = racine.querySelector('#bulle'), r = racine.getBoundingClientRect();
  const f = ts.filter(t => ['prouvee', 'main'].includes(dernier.statuts[t.id])).length;
  if (b.dataset.id !== id) {
    b.innerHTML = `<b>${echap(s.nom)}</b>${f} sur ${ts.length} ${ts.length > 1 ? 'tâches prouvées' : 'tâche prouvée'}${ts.slice(0, 5).map(t => `<br>${t.id} ${echap(t.titre).replace(/`/g, '')}, ${MOTS[dernier.statuts[t.id]]}`).join('')}${ts.length > 5 ? '<br>…' : ''}`;
    b.dataset.id = id;
  }
  b.hidden = false;
  const x = Math.min(Math.max(8, cx - r.left + 14), r.width - b.offsetWidth - 8);
  const dessous = cy - r.top + 18, y = dessous + b.offsetHeight > r.height - 8 ? cy - r.top - b.offsetHeight - 14 : dessous;
  b.style.left = `${x}px`; b.style.top = `${Math.max(8, y)}px`;
}
function cacherBulle() { const b = racine.querySelector('#bulle'); b.hidden = true; b.dataset.id = ''; }

/* ---------- mise à jour ---------- */

function etatSalle(s, statuts) {
  const toutes = tachesDe.get(s.id), sures = toutes.filter(t => !t.option), ts = sures.length ? sures : toutes;
  const faite = t => statuts[t.id] === 'prouvee' || statuts[t.id] === 'main';
  if (!toutes.some(faite)) return s.existe ? 'construite' : 'absente';
  if (!ts.every(faite)) return 'partielle';
  return ts.some(t => statuts[t.id] === 'main') ? 'hachuree' : 'allumee';
}

function actualiser(e) {
  if (e.zone !== dernier?.zone) libre = false;
  dernier = e;
  const calme = e.calme || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let faites = 0, total = 0;
  for (const s of SALLES) {
    const g = svg.querySelector(`[data-salle="${s.id}"]`), ts = tachesDe.get(s.id), etat = etatSalle(s, e.statuts);
    g.setAttribute('class', `salle ${etat}`);
    for (const t of ts) {
      total++; if (e.statuts[t.id] === 'prouvee') faites++;
      g.querySelector(`[data-tache="${t.id}"]`).setAttribute('class', `lampe${t.option ? ' option' : ''} ${e.statuts[t.id]}`);
    }
    const f = ts.filter(t => e.statuts[t.id] === 'prouvee').length, main = ts.filter(t => e.statuts[t.id] === 'main').length;
    if (ts.length) g.setAttribute('aria-label', `${s.nom}, ${f} sur ${ts.length} prouvées${main ? `, ${main} à la main` : ''}${ts.some(t => t.id === e.courante) ? ', tâche en cours' : ''}${etat === 'absente' ? ', à construire' : ''}`);
  }
  const vif = s => ['allumee', 'hachuree', 'partielle'].includes(etatSalle(parSalle.get(s), e.statuts));
  for (const [id, a, b] of TUYAUX) svg.querySelector(`#tuyau-${id}`).classList.toggle('actif', vif(a) && vif(b));
  svg.querySelector('#aube').setAttribute('opacity', total ? (faites / total) ** 1.500 : 0);
  viser(e.courante);
  cadrer(e, calme);
  ambiance(e, calme);
  const outils = racine.querySelectorAll('[data-machine]');
  outils[0].hidden = vueActuelleEstTout();
  outils[1].hidden = !(e.zone && e.finies.has(e.zone) && etapeParId.get(e.zone)?.scene && !calme);
  if (e.eclat && !calme) eclat(e.eclat);
  premier = false;
}

function viser(tache) {
  const v = svg.querySelector('#viseur'), t = tache && D.etapes.flatMap(x => x.taches).find(x => x.id === tache), s = t && parSalle.get(t.piece);
  v.innerHTML = s ? `<path class="vise" d="${coins(s)}"/>` : '';
}
/* Quatre coins autour de la salle de la tâche en cours. */
function coins({ x, y, l, h }) {
  const m = 5, c = 14, a = x - m, b = y - m, d = x + l + m, e = y + h + m;
  return `M${a} ${b + c}V${b}H${a + c}M${d - c} ${b}H${d}V${b + c}M${d} ${e - c}V${e}H${d - c}M${a + c} ${e}H${a}V${e - c}`;
}

let cible = [0, 0, L, H];
/* Sous cette largeur, la machine entière rend les noms illisibles : on cadre sur la salle en cours. */
const etroit = () => racine.clientWidth < 700 || innerWidth <= 1000;
const vueActuelleEstTout = () => cible[2] >= L;
function cadrer(e, calme) {
  const petit = etroit();
  let salles = e.zone ? sallesDe(e.zone) : [];
  if (petit && !salles.length && !libre && e.courante) {
    const et = D.etapes.find(x => x.taches.some(t => t.id === e.courante));
    const s = et && parSalle.get(et.taches.find(t => t.id === e.courante).piece);
    if (s) salles = [s];
  }
  const nouvelle = salles.length ? boite(salles, petit) : [0, 0, L, H];
  allerVers(nouvelle, calme);
}
function allerVers(nouvelle, calme) {
  if (nouvelle.join() === cible.join() && !premier) return;
  cible = nouvelle;
  const depart = [...vueActuelle];
  cancelAnimationFrame(animation);
  if (calme || premier) { poser(cible); return; }
  const t0 = performance.now(), duree = 650;
  const pas = t => {
    /* L'heure donnée par le navigateur est celle du début de l'image : elle peut précéder t0. */
    const k = Math.min(1, Math.max(0, (t - t0) / duree)), f = 1 - (1 - k) ** 4;
    poser(depart.map((v, i) => v + (cible[i] - v) * f));
    if (k < 1) animation = requestAnimationFrame(pas);
  };
  animation = requestAnimationFrame(pas);
}
const poser = v => { vueActuelle = v; svg.setAttribute('viewBox', v.map(n => Math.round(n * 10) / 10).join(' ')); };
function boite(salles, petit, m = 46) {
  let x = Math.min(...salles.map(s => s.x)) - m, y = Math.min(...salles.map(s => s.y)) - m;
  let l = Math.max(...salles.map(s => s.x + s.l)) + m - x, h = Math.max(...salles.map(s => s.y + s.h)) + m - y;
  const min = petit ? Math.max(430, Math.min(900, racine.clientWidth / 0.85)) : 640;
  if (l < min) { x -= (min - l) / 2; l = min; }
  const format = svg.clientWidth / Math.max(1, svg.clientHeight) || L / H;
  if (l / h < format) { x -= (h * format - l) / 2; l = h * format; } else { y -= (l / format - h) / 2; h = l / format; }
  if (l > L * 0.92) return [0, 0, L, H];
  return [Math.min(Math.max(x, -m / 2), L + m / 2 - l), Math.min(Math.max(y, 0), Math.max(0, H - h)), l, h];
}

/* Une preuve vient d'être acceptée : la lampe s'allume et éclaire autour d'elle. */
function eclat(id) {
  const lampe = svg.querySelector(`[data-tache="${id}"]`); if (!lampe) return;
  const x = Number(lampe.getAttribute('x')) + 4, y = Number(lampe.getAttribute('y')) + 5.500;
  const c = document.createElementNS(NS, 'circle');
  c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 6); c.setAttribute('fill', 'url(#halo)');
  svg.querySelector('#vifs').append(c);
  c.animate([{ r: '6px', opacity: 1 }, { r: '260px', opacity: 0 }], { duration: 1500, easing: 'cubic-bezier(.16,1,.3,1)' }).finished.then(() => c.remove(), () => c.remove());
}

/* ---------- vie de la machine ---------- */

function voyage(idTuyau, delai, sorte, lenteur) {
  const p = svg.querySelector(`#tuyau-${idTuyau}`); if (!p) return;
  const long = p.getTotalLength(), c = document.createElementNS(NS, 'circle');
  c.setAttribute('r', 9); c.setAttribute('stroke', '#0b1f21'); c.setAttribute('stroke-width', 4); c.setAttribute('fill', sorte === 'refus' ? '#ff7a59' : '#f4fffc'); c.setAttribute('opacity', 0);
  svg.querySelector('#vifs').append(c);
  const t0 = performance.now() + delai, d = Math.max(420, Math.min(1300, long * 2.600)) * lenteur;
  const pas = t => {
    if (!c.isConnected) return;
    const k = (t - t0) / d;
    if (k < 0) { requestAnimationFrame(pas); return; }
    if (k >= 1) { c.remove(); return; }
    /* Un paquet refusé s'arrête avant l'arrivée et revient. */
    const u = sorte === 'refus' ? (k < 0.55 ? k * 1.500 : 0.825 - (k - 0.55) * 1.800) : sorte === 'inverse' ? 1 - k : k;
    const q = p.getPointAtLength(Math.max(0, u) * long);
    c.setAttribute('cx', q.x); c.setAttribute('cy', q.y); c.setAttribute('opacity', k > 0.85 ? (1 - k) / 0.15 : 1);
    requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}

function jouer(nom, lenteur = 1) {
  if (!SCENES[nom]) return;
  for (const [t, delai, sorte] of SCENES[nom]) voyage(t, delai * lenteur, sorte, lenteur);
  if (nom === 'gel') geler();
  if (nom === 'clones') jumelles();
}
function geler() {
  const s = [...svg.querySelectorAll('[data-salle^="v."]')];
  for (const g of s) g.animate([{ opacity: 1, filter: 'saturate(1)' }, { opacity: .35, filter: 'saturate(0)', offset: .25 }, { opacity: .35, filter: 'saturate(0)', offset: .65 }, { opacity: 1, filter: 'saturate(1)' }], { duration: 2600, easing: 'ease-in-out' });
}
function jumelles() {
  const g = svg.querySelector('#jumelles');
  g.innerHTML = [1, 2, 3].map(i => `<rect x="${384 - i * 9}" y="${256 - i * 9}" width="324" height="244" rx="10" fill="none" stroke="#ffcf4a" stroke-width="2"/>`).join('');
  [...g.children].forEach((r, i) => r.animate([{ opacity: 0 }, { opacity: .8, offset: .3 }, { opacity: 0 }], { duration: 2400, delay: i * 220, fill: 'both' }));
}

/* À la demande : trois passages, au ralenti, cadrés sur les pièces que la scène traverse. */
const LENTEUR = 1.600;
let minuterie = 0, reprise = 0;
function scene(etape) {
  const nom = etapeParId.get(etape)?.scene;
  if (!nom || dernier?.calme || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const vues = new Set(SCENES[nom].flatMap(([t]) => TUYAUX.find(x => x[0] === t).slice(1, 3)));
  if (nom === 'gel' || nom === 'clones') for (const s of SALLES) if (s.id.startsWith('v.')) vues.add(s.id);
  allerVers(boite([...vues].map(p => parSalle.get(p)), etroit(), 70), false);
  racine.querySelector('[data-machine=tout]').hidden = vueActuelleEstTout();
  clearInterval(minuterie); clearTimeout(reprise);
  const duree = 1700 * LENTEUR + LENTEUR * Math.max(...SCENES[nom].map(x => x[1]));
  let n = 0;
  const encore = () => { if (!svg.isConnected || n++ === 3) { if (svg.isConnected) ambiance(dernier, false); return; } jouer(nom, LENTEUR); reprise = setTimeout(encore, duree); };
  reprise = setTimeout(encore, 500);
}

/* Les étapes finies vivent toutes seules, à tour de rôle, rarement. */
let tour = 0;
function ambiance(e, calme) {
  clearInterval(minuterie); clearTimeout(reprise);
  if (calme) { svg.querySelector('#vifs').innerHTML = ''; return; }
  const vivantes = D.etapes.filter(x => e.finies.has(x.id) && x.scene).map(x => x.scene);
  if (!vivantes.length) return;
  minuterie = setInterval(() => { if (!document.hidden && svg.isConnected) jouer(vivantes[tour++ % vivantes.length]); }, 5200);
}

/* ---------- export ---------- */

function exporterSVG(mesures) {
  if (!svg?.isConnected) return svgHorsPage(mesures);
  return finaliser(svg, mesures);
}
function svgHorsPage(mesures) {
  const boiteTemp = document.createElement('div'); boiteTemp.innerHTML = svgComplet();
  const s = boiteTemp.querySelector('svg');
  for (const salle of SALLES) {
    const g = s.querySelector(`[data-salle="${salle.id}"]`);
    g.setAttribute('class', `salle ${etatSalle(salle, dernier.statuts)}`);
    for (const t of tachesDe.get(salle.id)) g.querySelector(`[data-tache="${t.id}"]`).setAttribute('class', `lampe${t.option ? ' option' : ''} ${dernier.statuts[t.id]}`);
  }
  return finaliser(s, mesures);
}
function finaliser(source, mesures) {
  const c = source.cloneNode(true), n = Math.min(mesures.length, 4);
  c.setAttribute('viewBox', `0 0 ${L} ${H + (n ? 56 : 0)}`); c.setAttribute('width', L); c.setAttribute('height', H + (n ? 56 : 0));
  c.querySelector('defs').insertAdjacentHTML('afterend', '<rect x="-900" y="-900" width="3040" height="2700" fill="#091a1c"/>');
  for (const x of c.querySelectorAll('#vifs,#viseur,#jumelles')) x.innerHTML = '';
  for (const x of c.querySelectorAll('[tabindex],[role=button]')) { x.removeAttribute('tabindex'); x.removeAttribute('role'); }
  c.querySelector('style').textContent += 'text{font-family:Archivo,system-ui,sans-serif}';
  if (n) {
    const g = document.createElementNS(NS, 'g');
    g.innerHTML = mesures.slice(-n).map((m, i) => `<text x="${30 + i * (L - 60) / n}" y="${H + 20}" fill="#eaf3ee" font-size="20" font-weight="650">${echap(m.valeur.toLocaleString('fr-FR'))} ${echap(m.unite)}</text><text x="${30 + i * (L - 60) / n}" y="${H + 42}" fill="#a9c6c1" font-size="13">${echap(m.nom.length > 40 ? `${m.nom.slice(0, 39)}…` : m.nom)}</text>`).join('');
    c.append(g);
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(c);
}

return { monter, actualiser, scene, exporterSVG, nomSalle: id => parSalle.get(id).nom, SALLES: SALLES.map(s => s.id), SCENES: Object.keys(SCENES) };
})();
