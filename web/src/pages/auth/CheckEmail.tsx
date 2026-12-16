import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MailCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Button, Notice } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { homePath, useAuth } from "../../lib/auth";
import { useDocumentTitle } from "../../lib/hooks";
import { safeNext } from "../../lib/safeRedirect";
import { useToast } from "../../lib/toast";
import type { User } from "../../lib/types";
import { AuthShell } from "./AuthShell";
import { t } from "../../i18n";

const COOLDOWN = 60;

/** Raccourci vers la messagerie web de l'adresse, quand on la reconnaît. */
function webmail(email: string): { name: string; url: string } | null {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (domain === "gmail.com" || domain === "googlemail.com") return { name: "Gmail", url: "https://mail.google.com/" };
  if (/^(outlook|hotmail|live|msn)\./.test(domain)) return { name: "Outlook", url: "https://outlook.live.com/mail/" };
  if (domain.startsWith("yahoo.")) return { name: "Yahoo Mail", url: "https://mail.yahoo.com/" };
  if (domain === "icloud.com" || domain === "me.com") return { name: "iCloud Mail", url: "https://www.icloud.com/mail" };
  return null;
}

/** Étape obligatoire après l'inscription : tant que l'adresse n'est pas confirmée, le compte reste ici. */
export default function CheckEmail() {
  useDocumentTitle(t("Confirme ton adresse e-mail"));
  const { user, loading, refresh, logout } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [wait, setWait] = useState(COOLDOWN);
  const [checking, setChecking] = useState(false);

  // Décompte avant de pouvoir renvoyer le lien.
  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);

  // La confirmation se fait souvent depuis le téléphone : on vérifie régulièrement, et au retour sur l'onglet.
  useEffect(() => {
    if (!user || user.is_verified) return;
    const poll = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const id = window.setInterval(poll, 5000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [user, refresh]);

  const resend = useMutation({
    mutationFn: () => api.post<{ detail: string }>("/auth/resend-verification"),
    onSuccess: () => {
      toast.show(t("Nouveau lien envoyé"));
      setWait(COOLDOWN);
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  if (loading) return null;
  if (!user) return <Navigate to="/connexion?suite=%2Fconfirmer-email" replace />;
  // Sans profil, on passe d'abord par l'accueil : le reste n'a pas de sens sans lui.
  if (user.is_verified) {
    const next = user.has_profile ? (safeNext(params.get("suite")) ?? homePath(user)) : homePath(user);
    return <Navigate to={next} replace />;
  }

  const mail = webmail(user.email);

  const check = async () => {
    setChecking(true);
    await refresh();
    setChecking(false);
    // Si c'est confirmé, la page redirige d'elle-même ; sinon on le dit.
    if (!queryClient.getQueryData<User | null>(["me"])?.is_verified) {
      toast.show(t("Adresse pas encore confirmée. Clique sur le lien reçu par e-mail."), "error");
    }
  };

  const changeEmail = async () => {
    await logout();
    navigate("/inscription", { replace: true });
  };

  return (
    <AuthShell
      title={t("Confirme ton e-mail")}
      subtitle={t("Dernière étape avant ton radar : elle est obligatoire pour activer ton compte.")}
    >
      <div className="stack">
        <div className="check-mail">
          <span className="check-mail-icon" aria-hidden>
            <MailCheck />
          </span>
          <div>
            <span className="small muted">{t("Lien envoyé à")}</span>
            <strong className="check-mail-address">{user.email}</strong>
          </div>
        </div>

        <ol className="check-mail-steps">
          <li>{t("Ouvre l'e-mail « Confirme ton adresse e-mail » envoyé par Arah!.")}</li>
          <li>{t("Clique sur le bouton de confirmation. Le lien est valable 48 heures.")}</li>
          <li>{t("Cette page se met à jour toute seule, même si tu confirmes depuis ton téléphone.")}</li>
        </ol>

        {mail && (
          <a className="btn btn-signal btn-block" href={mail.url} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden />
            {t("Ouvrir {name}", { name: mail.name })}
          </a>
        )}
        <Button variant={mail ? "soft" : "signal"} block loading={checking} onClick={check}>
          {t("J'ai confirmé mon adresse")}
        </Button>

        <Notice tone="info">
          {t("Rien reçu ? Regarde dans les spams ou l'onglet Promotions.")}{" "}
          <button
            type="button"
            className="link"
            onClick={() => resend.mutate()}
            disabled={wait > 0 || resend.isPending}
          >
            {wait > 0 ? t("Renvoyer le lien dans {s} s", { s: wait }) : t("Renvoyer le lien")}
          </button>
        </Notice>

        <p className="small muted center">
          {t("Pas la bonne adresse ?")}{" "}
          <button type="button" className="link" onClick={changeEmail}>
            {t("Recommencer avec une autre adresse")}
          </button>
        </p>
      </div>
    </AuthShell>
  );
}
