/**
 * Textes produits par l'agent (raisons d'un score, critères, risques).
 * Ils sont enregistrés en français ; on reconnaît leur forme pour les traduire.
 */
import { t } from ".";

const PATTERNS: [RegExp, string, ((value: string) => string)?][] = [
  [/^Contrat recherché : (.+)$/, "Contrat recherché : {0}", (v) => t(v)],
  [/^Contrat proposé : (.+), différent de ce que tu cherches$/, "Contrat proposé : {0}, différent de ce que tu cherches", (v) => t(v)],
  [/^Expérience demandée : (.+)$/, "Expérience demandée : {0}", (v) => t(v.charAt(0).toUpperCase() + v.slice(1)).toLowerCase()],
  [/^Contient un mot-clé que tu as exclu : « (.+) »$/, "Contient un mot-clé que tu as exclu : « {0} »"],
  [/^Mots-clés trouvés : (.+)$/, "Mots-clés trouvés : {0}"],
  [/^Dans ton secteur : (.+)$/, "Dans ton secteur : {0}", (v) => t(v)],
  [/^Pays couvert : (.+)$/, "Pays couvert : {0}", (v) => t(v)],
  [/^Offre ouverte à ta région \((.+)\)$/, "Offre ouverte à ta région ({0})", (v) => t(v)],
  [/^Hors de ta zone : (.+)$/, "Hors de ta zone : {0}", (v) => t(v)],
  [/^Montant élevé pour ta structure \((.+)\)$/, "Montant élevé pour ta structure ({0})"],
  [/^Montant sous ta fourchette \((.+)\)$/, "Montant sous ta fourchette ({0})"],
  [/^Montant dans ta fourchette \((.+)\)$/, "Montant dans ta fourchette ({0})"],
  [/^Délai court : (\d+) jours pour préparer le dossier$/, "Délai court : {0} jours pour préparer le dossier"],
  // Messages de validation de l'API
  [/^Trop court : au moins (\d+) caractères\.$/, "Trop court : au moins {n} caractères.", undefined],
  [/^Trop long : au plus (\d+) caractères\.$/, "Trop long : au plus {n} caractères.", undefined],
];

export function translateGenerated(text: string): string {
  for (const [pattern, key, mapValue] of PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      const value = mapValue ? mapValue(match[1]) : match[1];
      return t(key, { 0: value, n: value });
    }
  }
  return t(text);
}
