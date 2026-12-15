# Repas faciles

Application qui planifie les repas d'une semaine à l'autre en piochant dans des recettes importées, et qui génère la liste de courses correspondante.

> **État du projet :** première version, prévue pour un seul utilisateur.

## Fonctionnalités

- 6 repas tirés au sort par semaine, sans reprendre une recette des 2 semaines précédentes ou suivantes, avec un temps de réalisation maximum et des étiquettes modifiables (végétarien, asiatique…) au choix.
- Quantités pour 1, 2, 4 ou 6 personnes, réglables repas par repas, et remplacement d'un plat en un clic.
- Liste de courses à cocher, avec une seule ligne par ingrédient, avec les produits de base à part. Un article peut être supprimé pour la semaine ou masqué définitivement.
- Synchronisation entre ordinateur et téléphone avec Firebase.

## Installer l'application

La page (`index.html` et `planning.js`) est statique et peut être hébergée sur GitHub Pages. Les données sont dans Firebase.

1. Créer un projet Firebase avec Firestore et la connexion Google, puis mettre sa configuration dans `index.html`.
2. Dans Firestore > Rules, coller `firestore.rules` en remplaçant l'adresse par celle du compte autorisé, puis publier.
3. Dans Authentication > Settings > Authorized domains, ajouter le domaine de la page.
4. Ouvrir la page, se connecter, puis envoyer les fichiers de `data/recettes/` avec « Ajouter des recettes ».

Pour l'essayer en local : `python -m http.server 8000 --bind 127.0.0.1`, puis ouvrir http://localhost:8000.

## Importer ses recettes HelloFresh

Il faut Python 3.9 ou plus récent, sans autre dépendance. Le script lit les pages publiques des recettes : il ne demande jamais d'identifiants HelloFresh.

### 1. Récupérer les liens de ses recettes

1. Se connecter à hellofresh.fr et ouvrir la page de ses livraisons passées.
2. Faire défiler la page jusqu'à ce que toutes les recettes soient affichées.
3. Ouvrir la console du navigateur (F12, onglet « Console ») et exécuter :

   ```js
   copy([...new Set([...document.querySelectorAll('a[href*="/recipes/"]')].map(a => a.href))].filter(u => /[0-9a-f]{24}/.test(u)).join("\n"))
   ```

4. La liste est alors dans le presse-papiers : la coller dans un fichier `data/liens.txt`. S'il y a plusieurs pages, ajouter leurs liens à la suite.

Si la page ne contient pas de liens, mettre les noms des plats dans `data/plats.txt` (un par ligne) et la liste des liens du catalogue dans `data/toutes_les_recettes.txt`, puis lancer `python correspondance.py data/plats.txt data/toutes_les_recettes.txt`. Le script remplace `data/liens.txt` et note les cas douteux dans `data/a_verifier.txt`.

Une page enregistrée avec Ctrl+S (`.html`) fonctionne aussi à la place de `liens.txt`.

### 2. Lancer l'import

```
python importer_hellofresh.py data/liens.txt --apercu
python importer_hellofresh.py data/liens.txt
```

La première commande affiche les recettes trouvées sans rien importer, ce qui permet de retirer les intrus (suggestions, publicités). La seconde crée un fichier JSON par recette dans `data/recettes/`, avec les ingrédients par nombre de personnes, les étapes, les allergènes et les temps.

Le script attend 2 secondes entre deux pages. Relancé, il ne télécharge que les recettes manquantes ; l'option `--maj` les retélécharge toutes. Les photos des étapes ne sont pas copiées : la page les affiche depuis le site de HelloFresh.

Les recettes restent la propriété de HelloFresh : le dossier `data/` est ignoré par git et ne doit pas être publié.

## Tests

```
python -m unittest
```

## Contribuer

Les idées et les retours sont les bienvenus dans les [issues](https://github.com/Kayou-lab/repasfaciles/issues).
