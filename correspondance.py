"""Retrouve les liens de recettes à partir de leurs noms.

Usage : python correspondance.py noms.txt toutes_les_recettes.txt
Écrit liens.txt (correspondances sûres) et a_verifier.txt (le reste)
dans le dossier de noms.txt.
"""
import difflib
import re
import sys
import unicodedata
from pathlib import Path


def mots(texte):
    texte = texte.lower().replace("œ", "oe").replace("æ", "ae")
    texte = unicodedata.normalize("NFD", texte)
    texte = "".join(c for c in texte if not unicodedata.combining(c))
    return [m for m in re.split(r"[^a-z0-9]+", re.sub(r"['’]", "", texte)) if m and m != "and"]


def main(fichier_noms, fichier_liens):
    catalogue = {}
    for url in Path(fichier_liens).read_text(encoding="utf-8-sig").split():
        m = re.search(r"/recipes/(.+)-([0-9a-f]{24})$", url)
        if m:
            catalogue.setdefault("".join(mots(m[1])), []).append((m[2], url))
    noms = [n.strip() for n in Path(fichier_noms).read_text(encoding="utf-8-sig").splitlines() if n.strip()]
    surs, douteux, absents, multiples = [], [], [], 0
    for nom in noms:
        cle = "".join(mots(nom))
        if cle in catalogue:
            # L'identifiant commence par la date de création : on garde la plus récente.
            surs.append(max(catalogue[cle])[1])
            multiples += len(catalogue[cle]) > 1
            continue
        proches = difflib.get_close_matches(cle, catalogue, n=2, cutoff=0.75)
        if proches:
            douteux.append(nom + "".join(
                f"\n   {difflib.SequenceMatcher(None, cle, p).ratio():.2f} {max(catalogue[p])[1]}" for p in proches))
        else:
            absents.append(nom)
    dossier = Path(fichier_noms).parent
    surs = list(dict.fromkeys(surs))
    (dossier / "liens.txt").write_text("\n".join(surs) + "\n", encoding="utf-8")
    (dossier / "a_verifier.txt").write_text(
        "PROCHES\n" + "\n".join(douteux) + "\n\nINTROUVABLES\n" + "\n".join(absents) + "\n", encoding="utf-8")
    print(f"{len(noms)} noms, {sum(map(len, catalogue.values()))} recettes au catalogue")
    print(f"{len(surs)} liens sûrs (dont {multiples} en plusieurs versions), "
          f"{len(douteux)} proches, {len(absents)} introuvables")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
