"""Importe des recettes HelloFresh (hellofresh.fr) en JSON.

Usage : python importer_hellofresh.py liens.txt [autres fichiers...]

Les fichiers peuvent être des listes de liens ou des pages web enregistrées :
tous les liens de recettes qu'ils contiennent sont importés, une seule fois.
"""
import argparse
import html
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

LIEN = re.compile(r"/recipes/([a-z0-9-]+-)?([0-9a-f]{24})(?![0-9a-z])")
IMAGES = "https://img.hellofresh.com/f_auto,fl_lossy,q_auto,w_640/hellofresh_s3"
DONNEES = re.compile(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)


def extraire_liens(texte):
    """Renvoie {identifiant: url}, dans l'ordre d'apparition."""
    texte = html.unescape(texte).replace("\\/", "/")
    liens = {}
    for slug, ident in LIEN.findall(texte):
        # Sans texte devant l'identifiant, le site renvoie une page sans recette ;
        # n'importe quel texte convient, il redirige vers la bonne adresse.
        liens.setdefault(ident, f"https://www.hellofresh.fr/recipes/{slug or 'recette-'}{ident}")
    return liens


def en_texte(fragment):
    """Convertit le HTML d'une étape en lignes de texte."""
    fragment = re.sub(r"<br\s*/?>|</(li|p)>", "\n", fragment or "")
    texte = html.unescape(re.sub(r"<[^>]+>", "", fragment)).replace("\xa0", " ")
    return "\n".join(l.strip() for l in texte.splitlines() if l.strip())


def arrondir(quantite):
    return None if quantite is None else round(quantite, 2)


def noms(elements):
    return [e["name"].strip() for e in elements or []]


def image(etape):
    """Adresse de la première image de l'étape, ou None."""
    chemin = next((i.get("path") for i in etape.get("images") or []), None)
    return IMAGES + chemin if chemin else None


def extraire_recette(page, url):
    bloc = DONNEES.search(page)
    if not bloc:
        raise ValueError("données de recette introuvables dans la page")
    try:
        r = json.loads(bloc.group(1))["props"]["pageProps"]["ssrPayload"]["recipe"]
        ingredients = {i["id"]: i for i in r["ingredients"]}
        return {
            "id": r["id"][:24],
            "nom": r["name"].strip(),
            "sous_titre": r.get("headline"),
            "url": url,
            # Inversés dans les données HelloFresh : la page affiche prepTime comme total.
            "temps_total": r.get("prepTime"),
            "temps_preparation": r.get("totalTime"),
            "difficulte": r.get("difficulty"),
            "tags": noms(r.get("tags")),
            "cuisines": noms(r.get("cuisines")),
            "allergenes": noms(r.get("allergens")),
            "ustensiles": noms(r.get("utensils")),
            # Quantités exactes données pour chaque nombre de personnes.
            "portions": {
                str(y["yields"]): [
                    {
                        "id": q["id"],
                        "nom": ingredients[q["id"]]["name"].strip(),
                        "quantite": arrondir(q.get("amount")),
                        "unite": q.get("unit"),
                        "fourni": ingredients[q["id"]].get("shipped"),
                    }
                    for q in y["ingredients"]
                ]
                for y in r["yields"]
            },
            "etapes": [en_texte(e.get("instructionsHTML")) for e in r["steps"]],
            "images_etapes": [image(e) for e in r["steps"]],
        }
    except (KeyError, TypeError) as e:
        raise ValueError(f"format de page inattendu ({e!r})") from e


def telecharger(url):
    requete = urllib.request.Request(url, headers={"User-Agent": "recipe-importer/1.0"})
    with urllib.request.urlopen(requete, timeout=30) as reponse:
        return reponse.read().decode("utf-8")


def main():
    p = argparse.ArgumentParser(description="Importe des recettes HelloFresh en JSON.")
    p.add_argument("fichiers", nargs="+", type=Path, help="listes de liens ou pages enregistrées")
    p.add_argument("--sortie", type=Path, default=Path(__file__).parent / "data" / "recettes")
    p.add_argument("--pause", type=float, default=2, help="secondes entre deux pages (défaut : 2)")
    p.add_argument("--maj", action="store_true", help="retélécharge aussi les recettes déjà présentes")
    p.add_argument("--apercu", action="store_true", help="affiche les liens trouvés sans rien importer")
    args = p.parse_args()

    liens = {}
    for fichier in args.fichiers:
        for ident, url in extraire_liens(fichier.read_text(encoding="utf-8-sig")).items():
            liens.setdefault(ident, url)
    print(f"{len(liens)} recette(s) trouvée(s)")
    if args.apercu:
        print("\n".join(liens.values()))
        return 0
    if not liens:
        return 1

    args.sortie.mkdir(parents=True, exist_ok=True)
    importees = deja = echecs = 0
    for ident, url in liens.items():
        cible = args.sortie / f"{ident}.json"
        if cible.exists() and not args.maj:
            deja += 1
            continue
        if importees or echecs:
            time.sleep(args.pause)
        try:
            recette = extraire_recette(telecharger(url), url)
        except (OSError, ValueError) as e:
            echecs += 1
            print(f"ÉCHEC  {url} : {e}", file=sys.stderr)
            if isinstance(e, urllib.error.HTTPError) and e.code in (403, 429):
                print("Le site refuse les requêtes : arrêt. Réessaie plus tard.", file=sys.stderr)
                break
            continue
        cible.write_text(json.dumps(recette, ensure_ascii=False, indent=2), encoding="utf-8")
        importees += 1
        print(f"OK     {recette['nom']}")
    print(f"{importees} importée(s), {deja} déjà présente(s), {echecs} échec(s)")
    return 1 if echecs else 0


if __name__ == "__main__":
    sys.exit(main())
