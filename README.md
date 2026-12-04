# Permis de pénétrer FTIRA pour iPhone

[Ouvrir l’application](https://fabdams.github.io/permisftiraios/) · [QR code d’installation](https://fabdams.github.io/permisftiraios/qr-installation.png)

Dans Safari sur iPhone, ouvrez le lien ou scannez le QR code. Touchez **Partager**, **Sur l’écran d’accueil**, puis **Ajouter**. Si Safari propose **Ouvrir comme app web**, activez l’option. Ouvrez ensuite **Permis FTIRA** depuis son icône avec Internet et attendez la mention **Prêt pour le mode hors connexion**.

Le permis se remplit en cinq étapes. Le brouillon, les signatures et les photos sont conservés dans le stockage local de l’application. Après la validation des étapes et des signatures, enregistrez le PDF dans Fichiers ou partagez-le. Le document doit suivre la procédure de l’employeur, qui délivre le permis avant toute entrée en espace confiné.

## Développement

Le projet est indépendant de l’app Android et de FTIRA Hub. Node.js 24 et npm suffisent sur le poste de développement.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run preview
```

La prévisualisation écoute sur `http://127.0.0.1:4173/permisftiraios/`, sous le même chemin que GitHub Pages. Pour les tests de bout en bout :

```sh
npx playwright install chromium webkit
npm run test:e2e
```

- [Notes techniques et correspondance Android](docs/technique.md)
- [Recette sur iPhone et tests automatisés](docs/recette-iphone.md)
- [Historique des versions](CHANGELOG.md)
