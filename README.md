# HOKAI Launcher

Launcher officiel du serveur Garry's Mod **HOKAI**.

## Télécharger
➡️ [Dernière version](https://github.com/hokaiserveur/launcher/releases/latest) : télécharge `HOKAI-Launcher-Setup-x.y.z.exe` et lance-le.

Windows peut afficher « Windows a protégé votre ordinateur » : clique sur **Informations complémentaires** puis **Exécuter quand même**.

Le launcher se met à jour tout seul.

---
`contenu/actus.json` : actus et patch notes affichées dans le launcher (modifiables ici sans nouvelle version).

---
## Développement

Ce dépôt (code source) est **privé**. Les installateurs et les actus (`contenu/actus.json`) sont publiés dans le dépôt public **hokaiserveur/launcher**.

Code source du launcher (Electron 45), récupéré à l'identique de la version 1.0.0.

```
npm install        # une seule fois
npm start          # lancer le launcher en mode dev
npm run build      # créer l'installateur dans dist/
npm run release    # (en local) créer et publier, GH_TOKEN requis
```

Publication automatique : pousser sur la branche `release` (GitHub Actions compile sous Windows et publie la release).
```
```

- `main.js` : fenêtre, connexion Steam (OpenID), état du serveur (gamedig), candidatures, actus, mises à jour automatiques (electron-updater).
- `preload.js` : pont entre la fenêtre et main.js.
- `renderer/` : interface (HTML, CSS, JS) et images.
- `config.json` : adresse du serveur, Discord, collection Steam, dépôt GitHub, webhook des candidatures.
- `contenu/wiki.html` : règlement / lore intégrés au launcher.

Pour une nouvelle version : changer `version` dans `package.json`, puis `npm run release`. Les launchers déjà installés se mettent à jour tout seuls.
