import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button, Field, Input, Notice } from "../../components/ui";
import { api, ApiError, errorMessage } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useConfig, useDocumentTitle } from "../../lib/hooks";
import { safeNext } from "../../lib/safeRedirect";
import type { User } from "../../lib/types";
import { AuthShell, GoogleButton, OrDivider } from "./AuthShell";
import { getLang, t } from "../../i18n";

function strength(password: string): { score: number; label: string } {
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-zA-Z]/.test(password) && /\d/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;
  return { score, label: [t("Trop court"), t("Faible"), t("Correct"), t("Solide"), t("Excellent")][score] };
}

export default function Register() {
  useDocumentTitle(t("Créer mon radar"));
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { setUser } = useAuth();
  const { data: config } = useConfig();
  const [form, setForm] = useState({ full_name: "", email: "", password: "" });
  const [accepted, setAccepted] = useState(false);

  const mutation = useMutation({
    mutationFn: () => api.post<User>("/auth/register", { ...form, locale: getLang() }),
    onSuccess: (user) => {
      setUser(user);
      const next = safeNext(params.get("suite")) ?? "/bienvenue";
      navigate(`/confirmer-email?suite=${encodeURIComponent(next)}`, { replace: true });
    },
  });
  const fields = mutation.error instanceof ApiError ? mutation.error.fields : {};
  const pwd = strength(form.password);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (accepted) mutation.mutate();
  };

  return (
    <AuthShell title={t("Crée ton radar")} subtitle={t("Gratuit, sans carte bancaire, pour toujours.")}>
      {config?.google_enabled && (
        <>
          <GoogleButton />
          <OrDivider />
        </>
      )}
      <form className="stack" onSubmit={submit} noValidate>
        <Field label={t("Ton nom ou celui de ta structure")} htmlFor="name">
          <Input
            id="name"
            autoComplete="name"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
          />
        </Field>
        <Field
          label={t("Adresse e-mail")}
          htmlFor="email"
          error={fields.email}
          hint={t("C'est là que l'agent t'enverra tes alertes.")}
        >
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </Field>
        <Field label={t("Mot de passe")} htmlFor="password" error={fields.password}>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          {form.password && (
            <div className="strength" data-score={pwd.score}>
              <span />
              <span />
              <span />
              <span />
              <em>{t(pwd.label)}</em>
            </div>
          )}
        </Field>
        <label className="check-line">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <span>
            {t("J'accepte les")}{" "}
            <Link to="/conditions" className="link">
              {t("conditions d'utilisation")}
            </Link>{" "}
            {t("et la")}{" "}
            <Link to="/confidentialite" className="link">
              {t("politique de confidentialité")}
            </Link>
            .
          </span>
        </label>
        {mutation.isError && !Object.keys(fields).length && (
          <Notice tone="error">{errorMessage(mutation.error)}</Notice>
        )}
        <Button type="submit" variant="signal" size="lg" block loading={mutation.isPending} disabled={!accepted}>
          {t("Créer mon radar")}
        </Button>
      </form>
      <p className="auth-switch">
        {t("Déjà inscrit ?")}{" "}
        <Link to="/connexion" className="link">
          {t("Se connecter")}
        </Link>
      </p>
    </AuthShell>
  );
}
