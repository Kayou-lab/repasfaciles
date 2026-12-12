import json
import unittest

from importer_hellofresh import en_texte, extraire_liens, extraire_recette

ID = "0123456789abcdef01234567"


class TestImport(unittest.TestCase):
    def test_liens(self):
        texte = f'<a href="/recipes/riz-{ID}?x=1"> https:\\/\\/www.hellofresh.fr\\/recipes\\/riz-{ID} /recipes/rapides'
        self.assertEqual(extraire_liens(texte), {ID: f"https://www.hellofresh.fr/recipes/riz-{ID}"})

    def test_lien_sans_nom(self):
        self.assertEqual(extraire_liens(f"/recipes/{ID}"), {ID: f"https://www.hellofresh.fr/recipes/recette-{ID}"})

    def test_texte(self):
        self.assertEqual(en_texte("<ul>\n<li>L&#39;ail</li><li>Le riz</li></ul>"), "L'ail\nLe riz")

    def test_recette(self):
        recette = {
            "id": f"{ID}-fr-FR", "name": "Riz ", "totalTime": "PT30M", "prepTime": "PT40M",
            "ingredients": [{"id": "a", "name": "Piment ", "shipped": True}],
            "yields": [{"yields": 2, "ingredients": [{"id": "a", "amount": 0.33000001311302185, "unit": "pièce(s)"}]}],
            "steps": [{"instructionsHTML": "<p>Cuire</p>", "images": [{"path": "/x/step-1.jpg"}]}, {"instructionsHTML": "Servir"}],
        }
        donnees = {"props": {"pageProps": {"ssrPayload": {"recipe": recette}}}}
        page = f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(donnees)}</script>'
        r = extraire_recette(page, "url")
        self.assertEqual((r["id"], r["nom"], r["temps_total"]), (ID, "Riz", "PT40M"))
        self.assertEqual(r["portions"]["2"][0]["quantite"], 0.33)
        self.assertEqual(r["etapes"], ["Cuire", "Servir"])
        self.assertTrue(r["images_etapes"][0].endswith("/hellofresh_s3/x/step-1.jpg"))
        self.assertIsNone(r["images_etapes"][1])

    def test_page_sans_recette(self):
        with self.assertRaises(ValueError):
            extraire_recette("<html></html>", "url")


if __name__ == "__main__":
    unittest.main()
