import { Compass } from "lucide-react";
import { ButtonLink, EmptyState } from "../components/ui";
import { useDocumentTitle } from "../lib/hooks";
import { t } from "../i18n";

export function NotFound() {
  useDocumentTitle(t("Page introuvable"));
  return (
    <div className="page container">
      <EmptyState
        as="h1"
        icon={<Compass />}
        title={t("Cette page n'existe pas (ou plus)")}
        action={<ButtonLink to="/">{t("Revenir à l'accueil")}</ButtonLink>}
      >
        {t("Le lien est peut-être incomplet, ou l'offre a été retirée par son émetteur.")}
      </EmptyState>
    </div>
  );
}
