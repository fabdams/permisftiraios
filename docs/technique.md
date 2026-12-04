# Notes techniques

| Android 1.0.3 | Équivalent PWA |
| --- | --- |
| Accueil, en-tête FTIRA, menu, avertissement révisable, confidentialité | Accueil d’installation en français. Avertissement conservé avec sa révision. Menu avec numéro de version et contrôle des mises à jour. |
| Intervention | Mêmes champs obligatoires. Localisation sur demande, avec coordonnées et précision. Adresse saisie manuellement. |
| Analyse des risques | Huit risques et option exclusive « Aucun risque identifié ». Même protections obligatoires, y compris les deux protections chute et l’heure de ventilation pour le gaz. |
| Préparation | Contrôles de ventilation et d’atmosphère, équipement des intervenants, reprise après alarme. |
| Autorisation | Les quatre conditions, les contrôles d’atmosphère et la confirmation finale bloquent la poursuite si une exigence manque. |
| Signatures et clôture | Deux zones tactiles, horaires facultatifs, remarques. Nouvelle validation des cinq étapes avant export. |
| Urgence | Adresse, GPS, personnes, intervention et risques du brouillon, avec les liens d’appel 112, 18 et 15. |
| Photos | Appareil photo ou photothèque via le sélecteur iOS, 12 photos par permis, légendes, classement par étape et annexe PDF. |
| PDF | Modèle FTIRA original avec les champs renseignés et les signatures tracées dans le navigateur. Aperçu, partage iOS et téléchargement. Les textes trop longs sont reportés dans un complément. |
| Nouveau permis | Confirmation avant effacement du brouillon et des photos de l’application. |

## Publication et stockage

- GitHub Actions installe les dépendances, lance les tests et publie le dossier `dist/` sur GitHub Pages après une mise à jour de `main`. Les demandes de fusion exécutent la vérification.
- Le build produit un fichier JavaScript identifié par son contenu, un manifeste, le QR code haute définition et `version.json`. Le service worker met en cache les ressources de l’application et le modèle PDF.
- IndexedDB conserve un brouillon avec son étape et la révision de l’avertissement. Les images JPEG et leurs métadonnées sont enregistrées dans la même transaction, dans deux magasins. Un conflit entre onglets déclenche un message visible et protège la version enregistrée.
- Pour une nouvelle version, mettre à jour le numéro de version dans `package.json` et le verrou npm, renseigner l’historique, puis publier. Le service worker télécharge la nouvelle version intégralement avant de signaler sa disponibilité. Depuis une fenêtre ouverte, l’utilisateur peut confirmer l’activation après sauvegarde. Lorsque toutes les fenêtres sont fermées, le navigateur peut activer la nouvelle version au prochain lancement.
- Les PDF exportés et les données de permis ne sont pas publiés. Le dépôt public contient les sources de la PWA, les visuels FTIRA et le modèle vide.

## Limites iPhone

- L’ajout à l’écran d’accueil demande l’action de l’utilisateur, puis un premier lancement connecté depuis l’icône.
- Le brouillon est local. iOS pilote le stockage et peut l’effacer, notamment si l’utilisateur supprime les données du site. Conserver les permis terminés dans Fichiers ou dans leur destination de partage.
- En mode avion, la localisation dépend de l’appareil, du signal et des permissions. L’adresse est saisie manuellement. Les liens externes et la recherche de mises à jour utilisent Internet.
- Les emplacements de partage et l’accès à l’appareil photo dépendent d’iOS et de ses autorisations.
