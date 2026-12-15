import clsx from "clsx";
import { Moon, Sun } from "lucide-react";
import { t } from "../i18n";
import { useTheme } from "../lib/theme";

/** Bouton rond de l'en-tête : bascule entre le mode clair et le mode sombre. */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const label = theme === "dark" ? t("Passer en mode clair") : t("Passer en mode sombre");
  return (
    <button type="button" className={clsx("theme-btn", className)} onClick={toggle} aria-label={label} title={label}>
      {theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </button>
  );
}
