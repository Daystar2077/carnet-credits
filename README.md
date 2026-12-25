<img src="icones/icone-192.png" alt="" width="96">

# Carnet de crédits

Un carnet pour les petits commerces : noter qui doit combien, enregistrer les paiements et préparer un rappel WhatsApp. En français, sur téléphone et ordinateur.

**[Ouvrir l'outil](https://daystar2077.github.io/carnet-credits/)**

> **Version d'essai.** L'outil est en cours de test. N'y mettez pas encore les données de vrais clients.

## Ce que fait l'outil

- Noter les crédits et les paiements, même partiels : le reste dû se calcule tout seul.
- Fixer une date limite et voir qui est en retard, et depuis combien de jours.
- Fixer un plafond de crédit par client.
- Préparer un rappel WhatsApp, que le commerçant relit et envoie lui-même.
- Donner un relevé PDF au client, et exporter un tableau pour Excel.
- Retrouver son carnet sur tous ses appareils, et continuer à noter sans Internet.
- FCFA, euro et onze autres devises.

## Où vont les données

Il faut un compte (Google ou e-mail). Chaque carnet est rangé dans une base Firebase. Les règles du fichier [`firestore.rules`](firestore.rules) réservent chaque carnet à son propriétaire. La personne qui administre le projet Firebase peut techniquement voir les données. On peut supprimer son compte et ses données depuis les réglages.

Le détail est dans la [page de confidentialité](https://daystar2077.github.io/carnet-credits/confidentialite.html).

## Lancer l'outil sur son ordinateur

Il n'y a rien à compiler. Il faut seulement un petit serveur local, par exemple avec Python :

```
python3 -m http.server 8000
```

Ouvrez ensuite `http://localhost:8000`.

Pour utiliser votre propre base, créez un projet Firebase, activez Authentication (Google et e-mail) et Firestore, publiez le contenu de `firestore.rules`, puis remplacez les valeurs de [`config.js`](config.js). Ces valeurs ne sont pas secrètes : ce sont les règles qui protègent les données.

## Les fichiers

| Fichier | Rôle |
| --- | --- |
| `calculs.js` | Montants, soldes, retards, relevés. Aucun affichage. |
| `app.js` | Les écrans et les boutons. |
| `base.js` | Les comptes et la base en ligne. |
| `style.css` | L'apparence. |
| `sw.js` | L'ouverture sans Internet. |
| `firestore.rules` | Qui a le droit de lire et d'écrire. |
| `firebase/firebase.js` | La bibliothèque Firebase, regroupée à partir de `firebase/entree.js`. |

## Tester

Les calculs, avec [Node.js](https://nodejs.org) 22 ou plus :

```
node --test tests/calculs.test.js
```

Les règles de sécurité (il faut aussi Java 21 ou plus) :

```
cd tests/regles
npm install
npm test
```

## Participer

Les idées et les signalements de bugs sont bienvenus. Voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Code sous [licence MIT](LICENSE). Firebase est sous [licence Apache 2.0](firebase/LICENCE-APACHE.txt) et la police Figtree sous [licence OFL](polices/LICENCE-OFL.txt).
