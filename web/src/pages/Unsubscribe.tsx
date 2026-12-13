import { BellOff, CircleAlert } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { ButtonLink, EmptyState } from "../components/ui";
import { useDocumentTitle } from "../lib/hooks";
import { t } from "../i18n";

export default function Unsubscribe() {
  useDocumentTitle(t("Désinscription"));
  const [params] = useSearchParams();
  const ok = params.get("ok") === "1";
  return (
    <div className="page container">
      <div className="card" style={{ maxWidth: 620, margin: "0 auto" }}>
        <EmptyState
          as="h1"
          icon={ok ? <BellOff /> : <CircleAlert />}
          title={ok ? t("C'est noté, tu ne recevras plus d'alertes") : t("Ce lien de désinscription n'est pas valide")}
          action={<ButtonLink to="/reglages">{t("Régler mes alertes")}</ButtonLink>}
        >
          {ok
            ? t(
                "Ton radar reste accessible à tout moment. Tu peux réactiver les alertes quand tu veux depuis tes réglages.",
              )
            : t("Connecte-toi et désactive les alertes depuis tes réglages.")}
        </EmptyState>
      </div>
    </div>
  );
}
