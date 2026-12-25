# Participer au projet

Merci de votre intérêt ! Vous pouvez aider sans savoir programmer.

## Signaler un problème ou proposer une idée

Ouvrez une « issue » dans l'onglet **Issues** et dites :

1. ce que vous vouliez faire ;
2. ce qui s'est passé ;
3. votre appareil et votre navigateur (par exemple : Android, Chrome).

**Ne publiez jamais le nom, le numéro ou la dette d'un vrai client**, ni dans le texte, ni dans une capture d'écran. Utilisez le carnet d'exemple.

Si vous trouvez une faille qui donne accès au carnet de quelqu'un d'autre, ne la décrivez pas en public : utilisez **Security**, puis **Report a vulnerability** si le bouton est affiché. Sinon, ouvrez une issue qui demande seulement un contact privé.

## Proposer du code

1. Pour un changement important, ouvrez d'abord une issue pour en parler.
2. Créez une branche et gardez un seul sujet par proposition.
3. Écrivez en français simple : textes, noms de fonctions et commentaires.
4. Ajoutez un test dans `tests/calculs.test.js` si vous touchez aux calculs, et lancez `node --test tests/calculs.test.js`.
5. Si vous touchez à `firestore.rules`, lancez aussi les tests de `tests/regles`.
6. Vérifiez l'écran sur une petite largeur (320 pixels) et sur ordinateur.
7. Ouvrez une « pull request » en expliquant ce qui change pour l'utilisateur.

## Règles de fond

- Les montants restent des nombres entiers (voir le début de `calculs.js`).
- Un nom de client s'affiche avec `textContent`, jamais avec `innerHTML`.
- Pas de nouvelle dépendance sans en parler avant.
- À chaque publication, changez `VERSION` dans `sw.js`.
