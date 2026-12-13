/**
 * Adresse de retour après connexion (`?suite=`). On n'accepte qu'un chemin
 * interne : pas de « //site.com », pas de « /\site.com » (que les navigateurs
 * lisent comme un autre site), pas de caractères de contrôle.
 */
export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/")) return null;
  if (value.startsWith("//") || value.includes("\\")) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}
