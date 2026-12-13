import clsx from "clsx";
import { Check, Globe } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { hasStoredLang, LANGS, t, useLang, type Lang } from "../i18n";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { User } from "../lib/types";

/** Change la langue du site et, pour un compte connecté, celle de ses e-mails. */
export function useChangeLang() {
  const { lang, setLang } = useLang();
  const { user, setUser } = useAuth();
  return async (next: Lang) => {
    if (next === lang) return;
    if (user) {
      const updated = await api.put<User>("/auth/locale", { locale: next }).catch(() => null);
      if (updated) setUser(updated);
    }
    await setLang(next);
  };
}

/** Sur un nouvel appareil, on reprend la langue du compte ; sinon le choix fait ici est enregistré sur le compte. */
export function LocaleSync() {
  const { lang, setLang } = useLang();
  const { user, setUser } = useAuth();
  const synced = useRef<string | null>(null);
  useEffect(() => {
    if (!user || synced.current === user.id || !user.locale) return;
    synced.current = user.id;
    if (user.locale === lang) return;
    if (hasStoredLang()) {
      void api
        .put<User>("/auth/locale", { locale: lang })
        .then(setUser)
        .catch(() => undefined);
    } else {
      void setLang(user.locale);
    }
  }, [user, lang, setLang, setUser]);
  return null;
}

export function LanguageMenu({ className }: { className?: string }) {
  const { lang } = useLang();
  const change = useChangeLang();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = LANGS.find((l) => l.code === lang) ?? LANGS[0];

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={clsx("lang-menu", className)} ref={ref}>
      <button
        type="button"
        className="lang-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("Langue : {lang}", { lang: current.label })}
        onClick={() => setOpen((v) => !v)}
      >
        <Globe aria-hidden />
        <span>{current.short}</span>
      </button>
      {open && (
        <div className="menu lang-list" role="menu">
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              role="menuitemradio"
              aria-checked={l.code === lang}
              lang={l.code}
              onClick={() => {
                setOpen(false);
                void change(l.code);
              }}
            >
              <span>{l.label}</span>
              {l.code === lang && <Check aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Version en ligne (menu mobile, pied de page). */
export function LanguageInline({ className }: { className?: string }) {
  const { lang } = useLang();
  const change = useChangeLang();
  return (
    <div className={clsx("lang-inline", className)} role="group" aria-label={t("Langue du site")}>
      <Globe aria-hidden />
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          aria-pressed={l.code === lang}
          onClick={() => void change(l.code)}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
