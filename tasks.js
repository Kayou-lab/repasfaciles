// Accès à Google Tasks avec le jeton OAuth du compte Google connecté (portée « tasks »).
import { MARQUE_TACHE } from "./planning.js";

const API = "https://tasks.googleapis.com/tasks/v1";
export const PORTEE = "https://www.googleapis.com/auth/tasks";
export const TITRE_LISTE = "Courses";

async function appel(jeton, chemin, options = {}) {
  const reponse = await fetch(API + chemin, { ...options, headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" } });
  if (!reponse.ok) {
    const e = new Error(`Google Tasks a répondu ${reponse.status}`);
    e.status = reponse.status;
    throw e;
  }
  return reponse.status === 204 ? null : reponse.json();
}

// Toutes les pages d'une liste de l'API.
async function tout(jeton, chemin) {
  const elements = [];
  let page = "";
  do {
    const d = await appel(jeton, `${chemin}${chemin.includes("?") ? "&" : "?"}maxResults=100${page && `&pageToken=${encodeURIComponent(page)}`}`);
    elements.push(...(d.items ?? []));
    page = d.nextPageToken ?? "";
  } while (page);
  return elements;
}

// La liste « Courses », créée si elle n'existe pas.
export async function liste(jeton) {
  return (await tout(jeton, "/users/@me/lists")).find(l => l.title === TITRE_LISTE)
    ?? appel(jeton, "/users/@me/lists", { method: "POST", body: JSON.stringify({ title: TITRE_LISTE }) });
}

export const taches = (jeton, idListe) => tout(jeton, `/lists/${idListe}/tasks?showCompleted=true&showHidden=true`);

// Remplace les tâches de l'appli par `nouvelles` ; celles ajoutées à la main restent.
export async function remplacer(jeton, idListe, nouvelles) {
  const anciennes = (await taches(jeton, idListe)).filter(t => t.notes?.startsWith(MARQUE_TACHE));
  for (let i = 0; i < anciennes.length; i += 5)
    await Promise.all(anciennes.slice(i, i + 5).map(t => appel(jeton, `/lists/${idListe}/tasks/${t.id}`, { method: "DELETE" })));
  // Une tâche créée se place en haut : à l'envers, pour garder l'ordre alphabétique.
  for (const t of [...nouvelles].reverse())
    await appel(jeton, `/lists/${idListe}/tasks`, { method: "POST", body: JSON.stringify(t) });
}
