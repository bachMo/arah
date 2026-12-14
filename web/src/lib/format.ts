import { intlLocale, t, getLang } from "../i18n";

export function formatNumber(value: number | null | undefined): string {
  return value == null ? "—" : new Intl.NumberFormat(intlLocale()).format(value).replace(/\u202f/g, " ");
}

export function formatXof(
  value: number | null | undefined,
  { short = true, zero = false }: { short?: boolean; zero?: boolean } = {},
): string {
  if (value == null || value === 0) return zero ? t("{amount} F CFA", { amount: "0" }) : t("Montant non précisé");
  if (short) {
    if (value >= 1_000_000_000) return t("{amount} Md F CFA", { amount: trim(value / 1_000_000_000) });
    if (value >= 1_000_000) return t("{amount} M F CFA", { amount: trim(value / 1_000_000) });
    if (value >= 10_000) return t("{amount} k F CFA", { amount: trim(value / 1_000) });
  }
  return t("{amount} F CFA", { amount: formatNumber(value) });
}

export function formatMoney(amount: number | null, currency: string | null, xof: number | null): string {
  if (amount == null || !currency) return formatXof(xof);
  if (currency === "XOF") return formatXof(amount);
  const symbol = currency === "EUR" ? "€" : currency === "USD" ? "$" : currency;
  const label = amount >= 1_000_000 ? `${trim(amount / 1_000_000)} M` : formatNumber(amount);
  return `${label} ${symbol}`;
}

function trim(value: number): string {
  return value.toLocaleString(intlLocale(), { maximumFractionDigits: value < 10 ? 1 : 0 });
}

const DAY = 86_400_000;

export function daysLeft(iso: string | null): number | null {
  if (!iso) return null;
  const end = new Date(iso);
  const today = new Date();
  const a = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / DAY);
}

/** « J-7 » en français, « D-7 » en anglais et en espagnol. */
export function dayCountdown(days: number): string {
  return t("J-{days}", { days });
}

export function deadlineLabel(iso: string | null): { label: string; tone: "danger" | "warn" | "ok" | "none" } {
  const days = daysLeft(iso);
  if (days === null) return { label: t("Sans date limite"), tone: "none" };
  if (days < 0) return { label: t("Clôturée"), tone: "none" };
  if (days === 0) return { label: t("Dernier jour"), tone: "danger" };
  if (days === 1) return { label: t("Demain"), tone: "danger" };
  if (days <= 7) return { label: dayCountdown(days), tone: "danger" };
  if (days <= 21) return { label: dayCountdown(days), tone: "warn" };
  return { label: dayCountdown(days), tone: "ok" };
}

export function formatDate(iso: string | null, options: Intl.DateTimeFormatOptions = {}): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(intlLocale(), { day: "numeric", month: "long", year: "numeric", ...options });
}

export function formatShortDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(intlLocale(), { day: "numeric", month: "short" });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit" });
}

export function relativeTime(iso: string | null): string {
  if (!iso) return t("jamais");
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return t("à l'instant");
  if (minutes < 60) return t("il y a {minutes} min", { minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("il y a {hours} h", { hours });
  const days = Math.round(hours / 24);
  if (days < 30) return t("il y a {days} j", { days });
  return formatDate(iso);
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatNumber(count)} ${t(count > 1 ? pluralForm : singular)}`;
}

export function monthLabel(ym: string): string {
  const [year, month] = ym.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString(intlLocale(), { month: "short" }).replace(".", "");
}

export function scoreTone(score: number): "high" | "mid" | "low" {
  return score >= 75 ? "high" : score >= 55 ? "mid" : "low";
}

export function initials(name: string, email: string): string {
  const source = name.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** Résumé d'une offre dans la langue du site quand l'Analyste l'a traduit, sinon le résumé d'origine. */
export function summaryOf(o: { summary: string; summary_i18n?: Record<string, string> }): string {
  const lang = getLang();
  return (lang !== "fr" && o.summary_i18n?.[lang]) || o.summary;
}

/** Langue réelle du résumé affiché (attribut lang), pour les lecteurs d'écran et la traduction du navigateur. */
export function summaryLang(o: { summary_i18n?: Record<string, string>; language?: string }): string | undefined {
  const lang = getLang();
  if (lang !== "fr" && o.summary_i18n?.[lang]) return lang;
  if (o.summary_i18n && Object.keys(o.summary_i18n).length) return "fr";
  return o.language;
}
