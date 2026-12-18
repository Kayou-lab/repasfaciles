// Recettes rangées par paquets : un document Firestore contient une vingtaine de recettes en JSON,
// pour lire tout le catalogue en NB_PAQUETS lectures au lieu d'une lecture par recette.
export const NB_PAQUETS = 256;
export const TAILLE_MAX = 900000; // octets ; un document Firestore est limité à 1 Mio
const TAILLE_LOT = 8000000; // une écriture groupée est limitée à 10 Mio

const octets = texte => new TextEncoder().encode(texte).length;

// Nom du paquet d'une recette, toujours le même pour un même identifiant (hachage FNV-1a).
export function paquetDe(id) {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return "p" + String(h % NB_PAQUETS).padStart(3, "0");
}

// Fichier importé acceptable : une recette HelloFresh issue du script d'import.
export const recetteValide = r =>
  /^[0-9a-f]{24}$/.test(r?.id) && !!r.nom && !!r.portions && !!r.etapes && /^https:\/\/www\.hellofresh\.fr\//.test(r.url);

// Met à jour `paquets` (Map nom → recettes) avec les changements d'un instantané Firestore.
export function appliquerChangements(paquets, changements) {
  for (const { type, id, json } of changements) {
    if (type === "removed") paquets.delete(id);
    else paquets.set(id, JSON.parse(json ?? "[]"));
  }
  return paquets;
}

// Toutes les recettes de plusieurs ensembles de paquets ; les derniers l'emportent à identifiant égal.
export function recettesDe(...ensembles) {
  const recettes = new Map();
  for (const paquets of ensembles) for (const liste of paquets.values()) for (const r of liste) recettes.set(r.id, r);
  return recettes;
}

// Paquets à réécrire pour ajouter ou remplacer `nouvelles` : [[nom, json]], chaque json sous TAILLE_MAX.
export function paquetsAEcrire(existants, nouvelles) {
  const modifies = new Map();
  for (const r of nouvelles) {
    const nom = paquetDe(r.id);
    if (!modifies.has(nom)) modifies.set(nom, new Map((existants.get(nom) ?? []).map(x => [x.id, x])));
    modifies.get(nom).set(r.id, r);
  }
  return [...modifies].map(([nom, recettes]) => {
    const json = JSON.stringify([...recettes.values()]);
    if (octets(json) > TAILLE_MAX) throw new Error(`Le paquet ${nom} dépasse la taille permise par Firestore.`);
    return [nom, json];
  });
}

// Découpe les paquets à écrire en lots qui respectent la taille maximale d'une écriture groupée.
export function lots(paquets, max = TAILLE_LOT) {
  const resultat = [];
  let lot = [], taille = 0;
  for (const p of paquets) {
    const t = octets(p[1]);
    if (lot.length && taille + t > max) { resultat.push(lot); lot = []; taille = 0; }
    lot.push(p); taille += t;
  }
  if (lot.length) resultat.push(lot);
  return resultat;
}

// Adresse e-mail d'un membre, telle que Google la donne (en minuscules), ou null si elle n'en est pas une.
export function adresseMembre(texte) {
  const adresse = String(texte ?? "").trim().toLowerCase();
  return /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(adresse) ? adresse : null;
}
