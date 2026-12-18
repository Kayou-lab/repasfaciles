// Règles de planification et de calcul de la liste de courses, sans affichage.
export const NB_REPAS = 6; // repas tirés d'un coup
export const MAX_REPAS = 10; // repas possibles dans une semaine, ajoutés un par un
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
function candidates(recettes, semaines, semaine, exclues, tempsMax, accepte) {
  const prises = new Set(exclues);
  for (let i = -ECART_SEMAINES; i <= ECART_SEMAINES; i++) {
    if (i) for (const r of semaines[decaler(semaine, i)]?.repas ?? []) prises.add(r.id);
  }
  return [...recettes.values()].filter(r => !prises.has(r.id) && !/ en extra$/i.test(r.nom)
    && (!tempsMax || (duree(r) && duree(r) <= tempsMax)) && accepte(r));
}

// Tire `nombre` recettes au hasard, dont d'abord jusqu'à `preferes` recettes qui satisfont `prefere`.
export function tirer(recettes, semaines, semaine, nombre,
  { exclues = [], tempsMax = 0, accepte = () => true, prefere = () => false, preferes = 0 } = {}) {
  const reste = candidates(recettes, semaines, semaine, exclues, tempsMax, accepte);
  const favoris = reste.filter(prefere), autres = reste.filter(r => !prefere(r));
  const choix = [], piocher = liste => choix.push(liste.splice(Math.floor(Math.random() * liste.length), 1)[0].id);
  while (choix.length < Math.min(preferes, nombre) && favoris.length) piocher(favoris);
  const tout = [...favoris, ...autres];
  while (choix.length < nombre && tout.length) piocher(tout);
  return choix;
}

// Avis « aime » ou « naime », rangés par nom : HelloFresh publie parfois une recette sous plusieurs
// identifiants, et l'avis vaut pour tous ses exemplaires.
export const cleAvis = nom => (nom ?? "").trim().toLowerCase();
export const avisDe = (avis, recette) => avis?.[cleAvis(recette?.nom)] ?? null;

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

// Mots d'un nom sans accents, majuscules ni pluriel : « Tomates cerises » donne ["tomate", "cerise"].
export function mots(texte) {
  return texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/œ/g, "oe")
    .split(/[^a-z0-9]+/).filter(Boolean).map(m => (m.length > 3 ? m.replace(/(s|x)$/, "") : m));
}

// Ingrédients qui contiennent le mot cherché sans être ce produit : « riz » n'est pas « Vinaigre de riz ».
// N'ajouter que des cas constatés. Clé : ce qui est saisi ; valeurs : mots à trouver dans l'ingrédient.
const FAUX_AMIS = {
  riz: ["vinaigre", "chou fleur"],
  tomate: ["concentré"],
  poulet: ["bouillon"],
  boeuf: ["bouillon"],
  légume: ["bouillon"],
};
const fauxAmis = new Map(Object.entries(FAUX_AMIS).map(([cle, liste]) => [mots(cle).join(" "), liste.map(mots)]));
const contient = (cherches, motsIngredient) => cherches.length > 0 && cherches.every(m => motsIngredient.includes(m));

// Un ingrédient du frigo correspond si tous ses mots sont dans le nom : « poulet » → « Filet de poulet ».
export const correspond = (motsFrigo, motsIngredient) => contient(motsFrigo, motsIngredient)
  && !(fauxAmis.get(motsFrigo.join(" ")) ?? []).some(exception => contient(exception, motsIngredient));

export function ingredientsConnus(recettes) {
  const noms = new Map();
  for (const r of recettes.values()) for (const i of Object.values(r.portions)[0] ?? []) {
    const nom = nomCourant(i.nom.trim());
    noms.set(nom.toLowerCase(), nom);
  }
  return [...noms.values()].sort((a, b) => a.localeCompare(b, "fr"));
}

// Recettes classées par nombre d'ingrédients du frigo utilisés, puis par nombre d'ingrédients
// fournis manquants. Les produits de base (non fournis par HelloFresh) ne comptent pas comme manquants.
export function recettesDuFrigo(recettes, frigo, nombre) {
  const cherches = frigo.map(f => ({ nom: f, mots: mots(f) })).filter(f => f.mots.length);
  if (!cherches.length) return [];
  const resultats = [];
  for (const r of recettes.values()) {
    if (/ en extra$/i.test(r.nom)) continue;
    const presents = [], manquants = [], utilises = new Set();
    for (const i of Object.values(r.portions)[0] ?? []) {
      const motsIngredient = mots(nomCourant(i.nom));
      const trouves = cherches.filter(f => correspond(f.mots, motsIngredient));
      trouves.forEach(f => utilises.add(f.nom));
      if (trouves.length) presents.push(i.nom);
      else if (i.fourni) manquants.push(i.nom);
    }
    if (utilises.size) resultats.push({ recette: r, presents, manquants, utilises: utilises.size });
  }
  // HelloFresh republie parfois une recette sous un autre identifiant : un seul exemplaire par nom.
  const vus = new Set();
  return resultats.sort((a, b) => b.utilises - a.utilises || a.manquants.length - b.manquants.length
    || a.recette.nom.localeCompare(b.recette.nom, "fr"))
    .filter(x => !vus.has(x.recette.nom.toLowerCase()) && vus.add(x.recette.nom.toLowerCase())).slice(0, nombre);
}

// Les quantités cochées sont retenues : si le besoin augmente, l'article se décoche.
export const estCoche = (plan, l) => Array.isArray(plan?.coches?.[l.cle])
  && l.quantites.every(q => plan.coches[l.cle].find(a => a.unite === q.unite)?.quantite >= q.quantite);

// Google Tasks : chaque tâche envoyée porte en note la semaine et la clé de son article,
// ce qui permet de retrouver les tâches de l'appli sans toucher à celles ajoutées à la main.
export const MARQUE_TACHE = "Repas faciles · ";
export function lireNote(notes) {
  const m = /^Repas faciles · (\d{4}-\d{2}-\d{2}) · (.+)$/.exec(notes ?? "");
  return m ? { semaine: m[1], cle: m[2] } : null;
}
export const tachesCourses = (lignes, semaine, plan) => lignes.map(l => ({
  title: quantites(l) ? `${l.nom} — ${quantites(l)}` : l.nom,
  notes: `${MARQUE_TACHE}${semaine} · ${l.cle}`,
  status: estCoche(plan, l) ? "completed" : "needsAction",
}));
// Clés des articles de la semaine cochés dans Google Tasks.
export const clesCocheesDansTasks = (taches, semaine) => taches
  .filter(t => t.status === "completed").map(t => lireNote(t.notes)).filter(n => n?.semaine === semaine).map(n => n.cle);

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

// Étiquettes de départ, tirées des cuisines et étiquettes HelloFresh. Les cuisines s'additionnent
// entre elles ; les critères (et les étiquettes créées) restreignent le choix.
export const ETIQUETTES = {
  vegetarien: { nom: "Végétarien", type: "critere", tags: ["Végétarien", "Plant-based"] },
  epice: { nom: "Épicé", type: "critere", tags: ["Épicé"] },
  asiatique: { nom: "Asiatique", type: "cuisine",
    cuisines: ["Asiatique", "Chinoise", "Japonaise", "Thaï", "Indonesian", "Taiwanese", "Vietnamese", "Indienne"] },
  fusion: { nom: "Fusion", type: "cuisine", cuisines: ["Fusion", "Fusion cuisine"] },
  italienne: { nom: "Italienne", type: "cuisine", cuisines: ["Italienne"] },
  francaise: { nom: "Française", type: "cuisine", cuisines: ["Française"] },
  latine: { nom: "Amérique latine", type: "cuisine", cuisines: ["Mexicaine", "Sydamerikansk", "South American", "Argentinsk"] },
};

// `perso` : modifications enregistrées, par identifiant ; null = étiquette supprimée.
export function etiquettes(perso = {}) {
  return [...new Set([...Object.keys(ETIQUETTES), ...Object.keys(perso)])]
    .filter(id => perso[id] !== null)
    .map(id => ({ id, type: "critere", ...ETIQUETTES[id], ...perso[id] }))
    .filter(e => e.nom)
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export function aEtiquette(etiquette, recette) {
  if (etiquette.ajouts?.[recette.id]) return true;
  if (etiquette.retraits?.[recette.id]) return false;
  return (etiquette.cuisines ?? []).some(c => recette.cuisines?.includes(c))
    || (etiquette.tags ?? []).some(t => recette.tags?.includes(t));
}

export function filtre(liste, actives) {
  const choisies = liste.filter(e => actives[e.id]);
  const cuisines = choisies.filter(e => e.type === "cuisine");
  const criteres = choisies.filter(e => e.type !== "cuisine");
  return r => (!cuisines.length || cuisines.some(e => aEtiquette(e, r))) && criteres.every(e => aEtiquette(e, r));
}
