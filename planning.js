// Règles de planification et de calcul de la liste de courses, sans affichage.
export const NB_REPAS = 6;
const ECART_SEMAINES = 2;

// Les semaines sont identifiées par la date de leur lundi (AAAA-MM-JJ).
export function lundi(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export function decaler(semaine, nombre) {
  const d = new Date(semaine + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 7 * nombre);
  return d.toISOString().slice(0, 10);
}

// Temps total en minutes, ou 0 s'il n'est pas indiqué.
export function duree(recette) {
  const m = recette?.temps_total?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/);
  return m ? (m[1] ?? 0) * 60 + +(m[2] ?? 0) : 0;
}

// Recettes possibles : ni dans la semaine (`exclues`), ni dans les 2 semaines avant ou après.
function candidates(recettes, semaines, semaine, exclues, tempsMax) {
  const prises = new Set(exclues);
  for (let i = -ECART_SEMAINES; i <= ECART_SEMAINES; i++) {
    if (i) for (const r of semaines[decaler(semaine, i)]?.repas ?? []) prises.add(r.id);
  }
  return [...recettes.values()].filter(r => !prises.has(r.id) && !/ en extra$/i.test(r.nom)
    && (!tempsMax || (duree(r) && duree(r) <= tempsMax)));
}

export function tirer(recettes, semaines, semaine, nombre, { exclues = [], tempsMax = 0 } = {}) {
  const reste = candidates(recettes, semaines, semaine, exclues, tempsMax);
  const choix = [];
  while (choix.length < nombre && reste.length) {
    choix.push(reste.splice(Math.floor(Math.random() * reste.length), 1)[0].id);
  }
  return choix;
}

export function ingredients(recette, personnes) {
  const exact = recette.portions[personnes];
  if (exact) return exact;
  const [base, liste] = Object.entries(recette.portions)[0];
  return liste.map(i => ({ ...i, quantite: (i.quantite * personnes) / base }));
}

// Noms différents d'un même produit chez HelloFresh. N'ajouter que de vrais équivalents.
const SYNONYMES = {
  "(mini) concombre": "Concombre",
  "bouillon cube légumes": "Cube de bouillon de légumes",
  "bouillon cube volaille": "Cube de bouillon de volaille",
  "mélange d'épices africaines": "Épices africaines",
  "pain de campagne tranché": "Pain de campagne",
  "tofu nature": "Tofu",
  "vinaigre balsamique blanc / riz": "Vinaigre balsamique blanc ou de riz",
  "épices à l'italienne": "Épices italiennes",
};
export const nomCourant = nom => SYNONYMES[nom.toLowerCase().replace("’", "'")] ?? nom;

// Une ligne par ingrédient. Seules les cuillères sont converties (1 cs = 3 cc) : les autres
// unités restent côte à côte, car le poids d'un sachet ou d'un pot n'est pas connu.
export function courses(recettes, repas) {
  const lignes = new Map();
  for (const { id, personnes } of repas) {
    const recette = recettes.get(id);
    if (!recette) continue;
    for (const i of ingredients(recette, personnes)) {
      const nom = nomCourant(i.nom), cle = nom.toLowerCase();
      const ligne = lignes.get(cle) ?? { cle, nom, fourni: false, note: "", totaux: new Map() };
      lignes.set(cle, ligne);
      ligne.fourni ||= !!i.fourni;
      if (!i.quantite) { ligne.note ||= i.unite ?? ""; continue; }
      const [unite, facteur] = i.unite === "cs" ? ["cc", 3] : [i.unite ?? "", 1];
      ligne.totaux.set(unite, (ligne.totaux.get(unite) ?? 0) + i.quantite * facteur);
    }
  }
  return [...lignes.values()].map(({ totaux, ...ligne }) => ({
    ...ligne,
    quantites: [...totaux].map(([unite, total]) => {
      const quantite = Math.round(total * 100) / 100;
      // On n'achète pas 0,66 pièce : arrondi au-dessus, une fois le total fait.
      return { unite, quantite: ligne.fourni && unite.endsWith("(s)") ? Math.ceil(quantite) : quantite };
    }),
  })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

// Texte d'une ligne de courses, par exemple « 150 g + 1 pot » ou « 1 cs + 2 cc ».
export function quantites({ quantites, note }) {
  const parts = quantites.flatMap(q => {
    if (q.unite !== "cc" || q.quantite < 3) return [q];
    const cs = Math.floor(q.quantite / 3);
    return [{ unite: "cs", quantite: cs }, { unite: "cc", quantite: Math.round((q.quantite - 3 * cs) * 100) / 100 }].filter(x => x.quantite);
  });
  return parts.map(quantite).join(" + ") || note;
}

export function quantite({ quantite, unite }) {
  if (!quantite) return unite ?? "";
  const u = (unite ?? "").replace("(s)", quantite >= 2 ? "s" : "");
  return `${quantite.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${u}`.trim();
}
