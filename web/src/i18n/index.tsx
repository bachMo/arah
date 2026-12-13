/**
 * Traductions de l'interface (français, anglais, espagnol).
 *
 * Le texte français sert de clé : `t("Mon radar")` renvoie « My radar » en
 * anglais. Une phrase sans traduction reste en français plutôt que de
 * disparaître. Les variables s'écrivent entre accolades :
 * `t("{count} offres", { count: 3 })`.
 */
import { createContext, Fragment, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type Lang = "fr" | "en" | "es";

export const LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "fr", label: "Français", short: "FR" },
  { code: "en", label: "English", short: "EN" },
  { code: "es", label: "Español", short: "ES" },
];

const LOCALES: Record<Lang, string> = { fr: "fr-FR", en: "en-GB", es: "es-ES" };
const STORAGE_KEY = "arah:lang";
const COOKIE = "arah_lang";
const loaders: Record<Exclude<Lang, "fr">, () => Promise<{ default: Record<string, string> }>> = {
  en: () => import("./en"),
  es: () => import("./es"),
};

let current: Lang = "fr";
let dictionary: Record<string, string> = {};

function isLang(value: string | null | undefined): value is Lang {
  return value === "fr" || value === "en" || value === "es";
}

function stored(): Lang | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
}

/** Langue choisie explicitement sur cet appareil (sélecteur de langue ou lien `?lang=`). */
export function hasStoredLang(): boolean {
  return stored() !== null;
}

function detect(): Lang {
  const fromUrl = new URLSearchParams(window.location.search).get("lang");
  if (isLang(fromUrl)) return fromUrl;
  const saved = stored();
  if (saved) return saved;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = tag.toLowerCase().split("-")[0];
    if (isLang(code)) return code;
  }
  return "fr";
}

export function getLang(): Lang {
  return current;
}

/** Locale pour Intl (dates, nombres). */
export function intlLocale(): string {
  return LOCALES[current];
}

export function t(key: string, values?: Record<string, string | number | null | undefined>): string {
  const text = current === "fr" ? key : (dictionary[key] ?? key);
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = values[name];
    return value === undefined || value === null ? match : String(value);
  });
}

/** Choisit entre singulier et pluriel, puis traduit. */
export function tp(
  count: number,
  singular: string,
  plural: string,
  values?: Record<string, string | number | null | undefined>,
): string {
  return t(Math.abs(count) > 1 ? plural : singular, { count, ...values });
}

async function apply(lang: Lang, remember: boolean): Promise<void> {
  dictionary = lang === "fr" ? {} : (await loaders[lang]()).default;
  current = lang;
  document.documentElement.lang = lang;
  if (remember) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Stockage indisponible (navigation privée) : la langue vaut pour cette visite.
    }
  }
  document.cookie = `${COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
}

/** À appeler avant le premier rendu pour éviter un flash en français. */
export async function initI18n(): Promise<void> {
  const lang = detect();
  const fromUrl = isLang(new URLSearchParams(window.location.search).get("lang"));
  try {
    await apply(lang, fromUrl);
  } catch {
    await apply("fr", false);
  }
}

type LangContext = { lang: Lang; setLang: (lang: Lang) => Promise<void> };
const Context = createContext<LangContext>({ lang: "fr", setLang: async () => undefined });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang>(current);
  const setLang = useCallback(async (next: Lang) => {
    if (next === current) return;
    await apply(next, true);
    setState(next);
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  // Changer de langue redessine toute l'interface avec les nouveaux textes.
  return (
    <Context.Provider value={value}>
      <Fragment key={lang}>{children}</Fragment>
    </Context.Provider>
  );
}

export function useLang(): LangContext {
  return useContext(Context);
}
