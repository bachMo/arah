/**
 * Textes produits par l'agent (raisons d'un score, critères, risques).
 * Ils sont enregistrés en français ; on reconnaît leur forme pour les traduire.
 */
import { t, tp } from ".";

const PATTERNS: [RegExp, string, ((value: string) => string)?][] = [
  [/^Contrat recherché : (.+)$/, "Contrat recherché : {0}", (v) => t(v)],
  [
    /^Contrat proposé : (.+), différent de ce que tu cherches$/,
    "Contrat proposé : {0}, différent de ce que tu cherches",
    (v) => t(v),
  ],
  [
    /^Expérience demandée : (.+)$/,
    "Expérience demandée : {0}",
    (v) => t(v.charAt(0).toUpperCase() + v.slice(1)).toLowerCase(),
  ],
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

/**
 * Messages du journal de l'agent. Ils sont enregistrés en français, avec leurs nombres :
 * on reconnaît chaque forme et on la reconstruit dans la langue du site (en français, le texte reste identique).
 */
export function translateLog(message: string): string {
  let m: RegExpMatchArray | null;
  const n = (value: string) => Number(value);

  if ((m = message.match(/^Début de la veille : (\d+) sources? à parcourir\.$/))) {
    return tp(
      n(m[1]),
      "Début de la veille : {count} source à parcourir.",
      "Début de la veille : {count} sources à parcourir.",
    );
  }
  if ((m = message.match(/^(.+) : source injoignable \((\w+)\)\.$/))) {
    return t("{name} : source injoignable ({error}).", { name: t(m[1]), error: m[2] });
  }
  if ((m = message.match(/^(.+) : type de source inconnu \((.+)\)\.$/))) {
    return t("{name} : type de source inconnu ({kind}).", { name: t(m[1]), kind: m[2] });
  }
  if (
    (m = message.match(
      /^(.+) : (\d+) offres? lues?, (\d+) nouvelles?(?:, dont (\d+) avec le texte complet de l'annonce)?\.$/,
    ))
  ) {
    const read = tp(n(m[2]), "{name} : {count} offre lue", "{name} : {count} offres lues", { name: t(m[1]) });
    const fresh = tp(n(m[3]), "{count} nouvelle", "{count} nouvelles");
    const full = m[4] ? t(", dont {count} avec le texte complet de l'annonce", { count: m[4] }) : "";
    return `${read}, ${fresh}${full}.`;
  }
  if ((m = message.match(/^Offres écartées : (.+)\.$/))) {
    const details = m[1]
      .split(", ")
      .map((part) => {
        const p = part.match(/^(\d+) (.+)$/);
        return p ? `${p[1]} ${t(p[2])}` : part;
      })
      .join(", ");
    return t("Offres écartées : {details}.", { details });
  }
  if (
    (m = message.match(
      /^(\d+) offres? résumées?(?:, dont (\d+) avec l'IA\.| (par règles \(IA non configurée\))\.|\.)$/,
    ))
  ) {
    const base = tp(n(m[1]), "{count} offre résumée", "{count} offres résumées");
    if (m[2]) return base + t(", dont {count} avec l'IA.", { count: m[2] });
    if (m[3]) return base + t(" par règles (IA non configurée).");
    return `${base}.`;
  }
  if (
    (m = message.match(
      /^Score calculé pour (\d+) profils? sur (\d+) offres ouvertes : (\d+) correspondances?(?:, dont (\d+) affinées par l'IA)?\.$/,
    ))
  ) {
    const profiles = tp(n(m[1]), "Score calculé pour {count} profil", "Score calculé pour {count} profils");
    const offers = t(" sur {count} offres ouvertes : ", { count: m[2] });
    const matches = tp(n(m[3]), "{count} correspondance", "{count} correspondances");
    const refined = m[4] ? t(", dont {count} affinées par l'IA", { count: m[4] }) : "";
    return `${profiles}${offers}${matches}${refined}.`;
  }
  if ((m = message.match(/^Résumés envoyés : (\d+) e-mails?(?: et (\d+) messages? WhatsApp)?\.$/))) {
    const mails = tp(n(m[1]), "{count} e-mail", "{count} e-mails");
    const wa = m[2] ? t(" et ") + tp(n(m[2]), "{count} message WhatsApp", "{count} messages WhatsApp") : "";
    return t("Résumés envoyés : {details}.", { details: mails + wa });
  }
  if ((m = message.match(/^Rappels envoyés : (\d+)\.$/))) return t("Rappels envoyés : {count}.", { count: m[1] });
  if ((m = message.match(/^Étape « (.+) » interrompue : (\w+)\.$/))) {
    return t("Étape « {name} » interrompue : {error}.", { name: t(m[1]), error: m[2] });
  }
  if ((m = message.match(/^Rappels interrompus : (\w+)\.$/)))
    return t("Rappels interrompus : {error}.", { error: m[1] });
  return t(message);
}
