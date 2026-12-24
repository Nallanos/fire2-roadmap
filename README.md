# fire2-roadmap

Mission : trouver comment amener [fire2](https://github.com/Nallanos/fire2) au niveau technique d'E2B, en faire une roadmap, puis transformer cette roadmap en jeu. Tout en français.

## Le résultat

- [`ROADMAP.md`](ROADMAP.md) : les étapes, leur démo, leurs tâches et leurs preuves. Le pas à pas de chaque étape est dans [`roadmap/`](roadmap/).
- [`fire2-quest.html`](fire2-quest.html) : la même feuille de route en jeu. Télécharge le fichier et ouvre-le dans un navigateur : il marche sans serveur ni connexion.
- [`recherche/00-resume.md`](recherche/00-resume.md) : la recherche en deux pages, avec les liens vers les trente et un documents détaillés.
- [`outils/`](outils/) : la source des étapes (`etapes/*.json`), la trousse `f2.sh` que les preuves utilisent, le générateur et les essais du jeu.

Pour corriger une étape, modifie son fichier dans `outils/etapes/`, puis lance `node outils/construire.mjs` : il contrôle tout (dépendances, durées, motifs des preuves) et réécrit la feuille de route et le jeu. La suite de ce fichier est la mission d'origine.

## La mission

**Pour lancer** : dans Claude Code, coller

> Clone https://github.com/Nallanos/fire2-roadmap, lis le README et exécute la mission en entier, avec des workflows et des sous-agents en parallèle.

## Méthode

Budget de tokens illimité : vise la profondeur maximale. Utilise des workflows avec autant de sous-agents en parallèle que utile, et enchaîne les passes : chercher, faire réfuter par des agents neufs, creuser les trous, recommencer jusqu'à ce qu'une passe n'apporte plus rien d'important. Ne pose pas de questions : tranche et note tes hypothèses.

Cherche tout toi-même : lis en entier le code de fire2, celui d'E2B (infra et SDK), celui des alternatives open source, Firecracker, les docs, issues, articles et papiers utiles. Le code fait foi, pas le marketing. Source chaque fait, n'invente rien, dis ce qui reste incertain.

## Ce que tu ne peux pas deviner

- fire2 est développé par une seule personne, sur son temps libre, pour apprendre et faire un portfolio : gratuit, jamais monétisé. But : un projet maintenu, multi-machines, simple à installer, pour des agents de dev.
- Prochaines étapes prévues : réseau, puis snapshots. Conteste cet ordre si tu as des preuves.
- L'auteur code les snapshots lui-même pour apprendre : donne étapes, notions et indices, pas la solution.
- Dis aussi ce qu'il ne faut PAS copier d'E2B.

## Livrables, dans ce dépôt, écrits au fur et à mesure

1. `recherche/` : la recherche complète, avec un résumé de 2 pages (`recherche/00-resume.md`).
2. `ROADMAP.md` : des étapes qui finissent chacune par une démo, découpées en tâches de 1 à 2 h, chacune avec une preuve de réussite vérifiable.
3. `fire2-quest.html` : la roadmap en jeu, en un seul fichier hors ligne, progression sauvegardée et exportable. Conçois toi-même le meilleur game design : étudie ce qui motive vraiment sur la durée, crée plusieurs concepts, fais-les critiquer, garde le meilleur. L'XP se gagne sur preuve, jamais au nombre de commits, et rien ne punit une pause. Teste-le dans un vrai navigateur.

## Rendu

Commits réguliers sur une branche `recherche`, poussée sur ce dépôt si tu y as accès, sinon sur un fork. À la fin, ouvre une pull request vers `main` de ce dépôt.

Sur le dépôt `fire2` lui-même : lecture seule, ni push, ni issue, ni PR. Ne touche pas à l'instance de production.
