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

export function courses(recettes, repas) {
  const total = new Map();
  for (const { id, personnes } of repas) {
    const recette = recettes.get(id);
    if (!recette) continue;
    for (const i of ingredients(recette, personnes)) {
      const cle = `${i.nom.toLowerCase()}|${i.unite ?? ""}`;
      const ligne = total.get(cle) ?? { cle, nom: i.nom, unite: i.unite, quantite: 0, fourni: false };
      ligne.quantite += i.quantite ?? 0;
      ligne.fourni ||= !!i.fourni;
      total.set(cle, ligne);
    }
  }
  for (const l of total.values()) {
    l.quantite = Math.round(l.quantite * 100) / 100;
    // On n'achète pas 0,66 pièce : arrondi au-dessus, une fois le total fait.
    if (l.fourni && l.unite?.endsWith("(s)")) l.quantite = Math.ceil(l.quantite);
  }
  return [...total.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export function quantite({ quantite, unite }) {
  if (!quantite) return unite ?? "";
  const u = (unite ?? "").replace("(s)", quantite >= 2 ? "s" : "");
  return `${quantite.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${u}`.trim();
}
