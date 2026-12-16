import { useMutation } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ButtonLink, Notice } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { homePath, useAuth } from "../../lib/auth";
import { useDocumentTitle } from "../../lib/hooks";
import type { User } from "../../lib/types";
import { AuthShell } from "./AuthShell";
import { t } from "../../i18n";

export default function Verify() {
  useDocumentTitle(t("Confirmation de l'adresse"));
  const [params] = useSearchParams();
  const { setUser } = useAuth();
  const started = useRef(false);
  const token = params.get("token") ?? "";
  const mutation = useMutation({
    mutationFn: () => api.post<User>("/auth/verify", { token }),
    onSuccess: (user) => setUser(user),
  });
  useEffect(() => {
    if (token && !started.current) {
      started.current = true;
      mutation.mutate();
    }
  }, [token, mutation]);

  return (
    <AuthShell
      title={
        mutation.isSuccess
          ? t("Adresse confirmée")
          : mutation.isError || !token
            ? t("Lien de confirmation invalide")
            : t("Confirmation en cours")
      }
    >
      {mutation.isPending && (
        <div className="row">
          <span className="spinner" /> {t("Vérification du lien…")}
        </div>
      )}
      {mutation.isSuccess && (
        <div className="stack">
          <Notice tone="success" icon={<CheckCircle2 />}>
            {t("Ton compte est activé. Tu peux continuer.")}
          </Notice>
          <ButtonLink to={homePath(mutation.data)} variant="signal">
            {t("Continuer")}
          </ButtonLink>
        </div>
      )}
      {(mutation.isError || !token) && (
        <div className="stack">
          <Notice tone="error">{token ? errorMessage(mutation.error) : t("Ce lien est incomplet.")}</Notice>
          <p className="small muted">
            {t("Le lien a peut-être expiré.")}{" "}
            <Link className="link" to="/confirmer-email">
              {t("Recevoir un nouveau lien")}
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
