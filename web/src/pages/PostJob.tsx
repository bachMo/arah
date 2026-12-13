import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MailWarning, Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { SubmissionList } from "../components/SubmissionList";
import { Button, ButtonLink, ChipGroup, Field, Input, Notice, Select, Textarea, Toggle } from "../components/ui";
import { api, ApiError, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDocumentTitle, useTaxonomy } from "../lib/hooks";
import { useToast } from "../lib/toast";
import type { JobSubmission, Profile } from "../lib/types";
import { t } from "../i18n";

type Form = {
  title: string;
  company: string;
  contract_type: string;
  experience_level: string;
  country: string;
  location: string;
  remote: boolean;
  sectors: string[];
  description: string;
  apply_url: string;
  apply_email: string;
  deadline: string;
};

const EMPTY: Form = {
  title: "",
  company: "",
  contract_type: "cdi",
  experience_level: "",
  country: "SN",
  location: "",
  remote: false,
  sectors: [],
  description: "",
  apply_url: "",
  apply_email: "",
  deadline: "",
};

export default function PostJob() {
  useDocumentTitle(t("Publier une offre d'emploi"));
  const { user } = useAuth();

  return (
    <div className="page">
      <div className="container container-narrow">
        <div className="page-head">
          <div>
            <span className="eyebrow">{t("Recruteurs")}</span>
            <h1 className="page-title">
              {t("Publie ton offre,")} <span className="serif">{t("gratuitement.")}</span>
            </h1>
            <p className="lead">
              {t(
                "Arah! la propose directement aux candidats dont le profil correspond : métier, compétences, contrat, niveau, lieu. Chaque offre est relue avant sa mise en ligne.",
              )}
            </p>
          </div>
        </div>
        {user ? (
          <SubmissionForm verified={user.is_verified} email={user.email} />
        ) : (
          <div className="card card-pad stack">
            <p>
              {t(
                "Pour publier une offre, crée ton compte gratuit ou connecte-toi. Il sert aussi à suivre la validation de tes offres.",
              )}
            </p>
            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              <ButtonLink to="/inscription?suite=/publier-une-offre" variant="signal">
                {t("Créer mon compte")}
              </ButtonLink>
              <ButtonLink to="/connexion?suite=/publier-une-offre" variant="ghost">
                {t("J'ai déjà un compte")}
              </ButtonLink>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SubmissionForm({ verified, email }: { verified: boolean; email: string }) {
  const { data: taxonomy } = useTaxonomy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form>({ ...EMPTY, apply_email: email });
  const [sent, setSent] = useState(false);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const mine = useQuery({
    queryKey: ["submissions"],
    queryFn: () => api.get<JobSubmission[]>("/jobs/submissions/mine"),
  });
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api.get<Profile | null>("/profile") });
  const prefilled = useRef(false);
  const fromProfile = (p: Profile | null | undefined): Partial<Form> => {
    if (!p || p.profile_kind !== "recruiter") return {};
    const country = p.countries.find((c) => !["AO", "AF", "INT"].includes(c));
    return { company: p.organization_name, sectors: p.sectors.slice(0, 3), ...(country ? { country } : {}) };
  };
  useEffect(() => {
    if (prefilled.current || !profile.data) return;
    prefilled.current = true;
    setForm((f) => ({ ...f, ...fromProfile(profile.data) }));
  }, [profile.data]);
  const submit = useMutation({
    mutationFn: () =>
      api.post<JobSubmission>("/jobs/submissions", {
        ...form,
        experience_level: form.experience_level || null,
        apply_email: form.apply_email.trim() || null,
        deadline: form.deadline || null,
      }),
    onSuccess: () => {
      setSent(true);
      setForm({ ...EMPTY, apply_email: email, ...fromProfile(profile.data) });
      queryClient.invalidateQueries({ queryKey: ["submissions"] });
      toast.show(t("Offre envoyée. Tu recevras un e-mail dès qu'elle sera validée."));
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
  });
  const errors = submit.error instanceof ApiError ? submit.error.fields : {};

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };

  return (
    <>
      {sent && (
        <Notice tone="success" icon={<CheckCircle2 />}>
          {t("Ton offre est bien reçue. Elle sera relue puis publiée, et tu recevras un e-mail à chaque étape.")}
        </Notice>
      )}
      {!verified && (
        <Notice tone="info" icon={<MailWarning />}>
          {t("Confirme ton adresse e-mail (lien envoyé à")} <strong>{email}</strong>
          {t(") pour pouvoir publier une offre.")}
        </Notice>
      )}

      <form className="card card-pad profile-form" onSubmit={onSubmit}>
        <div className="form-grid">
          <Field label={t("Intitulé du poste")} htmlFor="title" error={errors.title}>
            <Input
              id="title"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder={t("Ex. Comptable confirmé·e")}
              required
              maxLength={300}
            />
          </Field>
          <Field label={t("Entreprise ou organisation")} htmlFor="company" error={errors.company}>
            <Input
              id="company"
              value={form.company}
              onChange={(e) => set("company", e.target.value)}
              required
              maxLength={200}
            />
          </Field>
        </div>

        <div className="form-grid">
          <Field label={t("Contrat")} htmlFor="contract" error={errors.contract_type}>
            <Select id="contract" value={form.contract_type} onChange={(e) => set("contract_type", e.target.value)}>
              {taxonomy?.contract_types.map((c) => (
                <option key={c.value} value={c.value}>
                  {t(c.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Expérience demandée")} htmlFor="level">
            <Select id="level" value={form.experience_level} onChange={(e) => set("experience_level", e.target.value)}>
              <option value="">{t("Non précisée")}</option>
              {taxonomy?.experience_levels.map((l) => (
                <option key={l.value} value={l.value}>
                  {t(l.label)}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="form-grid">
          <Field label={t("Pays")} htmlFor="country">
            <Select id="country" value={form.country} onChange={(e) => set("country", e.target.value)}>
              {taxonomy?.countries
                .filter((c) => !["AO", "AF", "INT"].includes(c.value))
                .map((c) => (
                  <option key={c.value} value={c.value}>
                    {t(c.label)}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={t("Ville")} htmlFor="city">
            <Input
              id="city"
              value={form.location}
              onChange={(e) => set("location", e.target.value)}
              placeholder={t("Ex. Dakar")}
              maxLength={160}
            />
          </Field>
        </div>

        <div className="toggle-row">
          <div>
            <strong>{t("Télétravail possible")}</strong>
            <span className="small muted">{t("Le poste peut s'exercer à distance, en partie ou en totalité.")}</span>
          </div>
          <Toggle label={t("Télétravail possible")} checked={form.remote} onChange={(v) => set("remote", v)} />
        </div>

        <Field label={t("Secteurs")} hint={t("Jusqu'à 3.")}>
          <ChipGroup
            options={taxonomy?.sectors ?? []}
            value={form.sectors}
            onChange={(v) => set("sectors", v)}
            max={3}
          />
        </Field>

        <Field
          label={t("Description du poste")}
          htmlFor="desc"
          hint={t("Missions, profil recherché, conditions. {length} / 12000 caractères (80 au minimum).", {
            length: form.description.length,
          })}
          error={errors.description}
        >
          <Textarea
            id="desc"
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            rows={9}
            maxLength={12000}
            required
          />
        </Field>

        <div className="form-grid">
          <Field
            label={t("Lien pour postuler")}
            htmlFor="url"
            hint={t("Facultatif si tu indiques un e-mail.")}
            error={errors.apply_url}
          >
            <Input
              id="url"
              type="url"
              value={form.apply_url}
              onChange={(e) => set("apply_url", e.target.value)}
              placeholder="https://"
            />
          </Field>
          <Field label={t("E-mail de candidature")} htmlFor="mail" error={errors.apply_email}>
            <Input
              id="mail"
              type="email"
              value={form.apply_email}
              onChange={(e) => set("apply_email", e.target.value)}
            />
          </Field>
        </div>

        <Field
          label={t("Date limite de candidature")}
          htmlFor="deadline"
          hint={t("Facultatif.")}
          error={errors.deadline}
        >
          <Input id="deadline" type="date" value={form.deadline} onChange={(e) => set("deadline", e.target.value)} />
        </Field>

        {submit.isError && <Notice tone="error">{errorMessage(submit.error)}</Notice>}

        <p className="tiny muted">
          {t("En publiant, tu confirmes que l'offre est réelle, gratuite pour les candidats et conforme aux")}{" "}
          <Link className="link" to="/conditions">
            {t("conditions d'utilisation")}
          </Link>
          .
        </p>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <Button
            type="submit"
            variant="signal"
            size="lg"
            icon={<Send />}
            loading={submit.isPending}
            disabled={!verified}
          >
            {t("Envoyer pour validation")}
          </Button>
        </div>
      </form>

      {mine.data && mine.data.length > 0 && (
        <section className="submissions">
          <div className="row" style={{ justifyContent: "space-between", gap: 12 }}>
            <h2 className="section-subtitle">{t("Mes offres proposées")}</h2>
            <Link className="link small" to="/mes-offres">
              {t("Tout voir")}
            </Link>
          </div>
          <SubmissionList items={mine.data.slice(0, 5)} />
        </section>
      )}
    </>
  );
}
