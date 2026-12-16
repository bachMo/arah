import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowLeft, ArrowRight, Check, ExternalLink, FileUp, PenLine, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GalaxyPicker } from "../components/GalaxyPicker";
import { EMPTY_PROFILE, ProfileForm, ProfileKindPicker, switchProfileKind } from "../components/ProfileForm";
import { Button, Field, Notice, Textarea } from "../components/ui";
import { api, ApiError, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useConfig, useDocumentTitle } from "../lib/hooks";
import { useToast } from "../lib/toast";
import type { AlertSettings, Profile, ProfileSuggestion } from "../lib/types";
import { t } from "../i18n";

const EXAMPLES: Record<"organization" | "candidate", string> = {
  organization:
    "Je suis développeur freelance à Dakar. Je crée des sites web, des applications mobiles et des chatbots pour des PME et des ONG, surtout dans l'agriculture et la santé. Je peux gérer des projets jusqu'à 50 millions de F CFA au Sénégal et dans la sous-région.",
  candidate:
    "Je suis comptable avec 4 ans d'expérience dans un cabinet à Dakar (OHADA, déclarations fiscales, Sage). Je cherche un CDI ou un CDD dans une entreprise ou une ONG, au Sénégal. J'accepte aussi des missions freelance.",
};

const STEPS = ["Toi", "Ton profil", "Tes alertes"];
const RECRUITER_STEPS = ["Toi", "Ta structure"];

export default function Onboarding() {
  useDocumentTitle(t("Bienvenue"));
  const { refresh } = useAuth();
  const { data: config } = useConfig();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [description, setDescription] = useState("");
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [method, setMethod] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Pick<AlertSettings, "alert_frequency" | "alert_min_score">>({
    alert_frequency: "daily",
    alert_min_score: 60,
  });

  const existing = useQuery({ queryKey: ["profile"], queryFn: () => api.get<Profile | null>("/profile") });
  useEffect(() => {
    if (existing.data) {
      setProfile({ ...EMPTY_PROFILE, ...existing.data });
      setDescription(existing.data.description);
    }
  }, [existing.data]);

  const applySuggestion = (s: ProfileSuggestion, text: string) => {
    const { method: m, description: summary, ...fields } = s;
    const intro = summary || text;
    setProfile((p) => ({
      ...p,
      ...fields,
      organization_name: fields.organization_name || p.organization_name,
      description: intro,
      budget_min: fields.budget_min ?? p.budget_min,
      budget_max: fields.budget_max ?? p.budget_max,
    }));
    setDescription(intro);
    setMethod(m);
    setStep(1);
  };
  const suggest = useMutation({
    mutationFn: () =>
      api.post<ProfileSuggestion>("/profile/suggest", { description, profile_kind: profile.profile_kind }),
    onSuccess: (s) => applySuggestion(s, description),
  });
  // Import d'un CV (PDF ou Word) ou d'un profil LinkedIn enregistré en PDF : l'agent préremplit le profil.
  const fileInput = useRef<HTMLInputElement>(null);
  const importCv = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("document", file);
      form.append("profile_kind", profile.profile_kind === "candidate" ? "candidate" : "organization");
      return api.post<ProfileSuggestion>("/profile/import", form);
    },
    onSuccess: (s) => {
      applySuggestion(s, "");
      setMethod(`${s.method} · ${t("CV importé")}`);
    },
  });

  const finish = useMutation({
    mutationFn: async () => {
      await api.put("/profile", { ...profile, description: profile.description || description });
      if (profile.profile_kind === "recruiter") return;
      const current = await api.get<AlertSettings>("/settings/alerts");
      await api.put("/settings/alerts", { ...current, ...alerts });
    },
    onSuccess: async () => {
      await refresh();
      if (profile.profile_kind === "recruiter") {
        toast.show(t("Ton espace recruteur est prêt. Publie ta première offre."));
        navigate("/publier-une-offre", { replace: true });
        return;
      }
      queryClient.invalidateQueries({ queryKey: ["radar"] });
      toast.show(t("Ton radar est prêt. L'agent cherche tes premières offres…"));
      navigate("/radar?bienvenue=1", { replace: true });
    },
  });
  const finishErrors = finish.error instanceof ApiError ? finish.error.fields : {};
  const isCandidate = profile.profile_kind === "candidate";
  const isRecruiter = profile.profile_kind === "recruiter";
  const example = t(EXAMPLES[isCandidate ? "candidate" : "organization"]);
  const steps = isRecruiter ? RECRUITER_STEPS : STEPS;
  const canContinue = isRecruiter
    ? profile.organization_name.trim().length > 1
    : isCandidate
      ? profile.job_title.trim().length > 0 || profile.skills.length > 0
      : profile.sectors.length > 0 || profile.skills.length > 0 || profile.keywords_include.length > 0;

  return (
    <div className="page onboarding">
      <div className="container container-narrow">
        <div className="steps" aria-label={t("Étapes")}>
          {steps.map((label, i) => (
            <div key={label} className={clsx("step", i === step && "is-current", i < step && "is-done")}>
              <span className="step-num">{i < step ? <Check /> : i + 1}</span>
              <span className="step-label">{t(label)}</span>
            </div>
          ))}
        </div>

        {step === 0 && (
          <section className="onboarding-card card card-pad">
            <span className="eyebrow">{t("Étape 1")}</span>
            <h1 className="onboarding-title">
              {t("Que cherches-tu")} <span className="serif">{t("sur Arah! ?")}</span>
            </h1>
            <ProfileKindPicker
              value={profile.profile_kind}
              onChange={(kind) => setProfile((p) => switchProfileKind(p, kind))}
            />
            {isRecruiter ? (
              <>
                <p className="muted">
                  {t(
                    "Tu publies tes offres d'emploi, elles sont relues puis proposées directement aux candidats dont le profil correspond. Arah! ne te cherchera pas d'opportunités et ne t'enverra pas d'alertes.",
                  )}
                </p>
                <div className="onboarding-actions">
                  <span />
                  <Button variant="signal" size="lg" onClick={() => setStep(1)}>
                    {t("Continuer")} <ArrowRight />
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="muted">
                  {isCandidate
                    ? t(
                        "Raconte ton parcours en quelques phrases : ton métier, ton expérience, les contrats que tu cherches, où tu veux travailler.",
                      )
                    : t(
                        "Raconte ce que tu fais en quelques phrases : ton métier, tes clients, tes secteurs, où tu interviens, les montants que tu peux porter.",
                      )}
                  {config?.llm.enabled
                    ? t(" L'agent remplit ton profil, tu corriges.")
                    : t(" On en déduit un premier profil, tu corriges.")}
                </p>
                <div className={clsx("cv-import", importCv.isPending && "is-busy")}>
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) importCv.mutate(file);
                      e.target.value = "";
                    }}
                  />
                  <span className="cv-import-icon" aria-hidden>
                    <FileUp />
                  </span>
                  <div className="cv-import-text">
                    <strong>{isCandidate ? t("Importe ton CV") : t("Importe ta plaquette ou ton CV")}</strong>
                    <span className="small muted">
                      {t("PDF ou Word, 5 Mo maximum. Ton profil LinkedIn marche aussi, en PDF.")}
                    </span>
                  </div>
                  <Button
                    variant="soft"
                    loading={importCv.isPending}
                    onClick={() => fileInput.current?.click()}
                  >
                    {importCv.isPending ? t("Lecture…") : t("Choisir un fichier")}
                  </Button>
                </div>
                <LinkedInGuide />
                {importCv.isError && <Notice tone="error">{errorMessage(importCv.error)}</Notice>}
                <div className="or-sep" aria-hidden>
                  <span>{t("ou raconte-le")}</span>
                </div>
                <Field
                  label={isCandidate ? t("Ton parcours") : t("Ton activité")}
                  htmlFor="desc"
                  hint={t("{length} / 6000 caractères", { length: description.length })}
                >
                  <Textarea
                    id="desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={6}
                    maxLength={6000}
                    placeholder={example}
                  />
                </Field>
                {!description && (
                  <button type="button" className="link small" onClick={() => setDescription(example)}>
                    {t("Utiliser l'exemple")}
                  </button>
                )}
                {suggest.isError && <Notice tone="error">{errorMessage(suggest.error)}</Notice>}
                <div className="onboarding-actions">
                  <Button variant="ghost" icon={<PenLine />} onClick={() => setStep(1)}>
                    {t("Remplir moi-même")}
                  </Button>
                  <Button
                    variant="signal"
                    size="lg"
                    icon={<Sparkles />}
                    loading={suggest.isPending}
                    disabled={description.trim().length < 20}
                    onClick={() => suggest.mutate()}
                  >
                    {t("Remplir mon profil")}
                  </Button>
                </div>
                <GalaxyPicker
                  profileKind={isCandidate ? "candidate" : "organization"}
                  onPicked={(s) => {
                    applySuggestion(s, s.description ?? "");
                    setMethod(t("choisi sur la carte"));
                  }}
                />
              </>
            )}
          </section>
        )}

        {step === 1 && (
          <section className="onboarding-card card card-pad">
            <span className="eyebrow">{t("Étape 2")}</span>
            <h1 className="onboarding-title">
              {isRecruiter ? (
                <>
                  {t("Présente ta structure.")} <span className="serif">{t("Elle pré-remplit tes offres.")}</span>
                </>
              ) : (
                <>
                  {t("Vérifie ton profil.")} <span className="serif">{t("C'est lui qui guide le tri.")}</span>
                </>
              )}
            </h1>
            {method && (
              <Notice tone="success" icon={<Sparkles />}>
                {t("Profil pré-rempli ({method}). Corrige ce qui ne va pas, ajoute ce qui manque.", {
                  method,
                })}
              </Notice>
            )}
            <ProfileForm value={profile} onChange={setProfile} errors={finishErrors} advanced={false} />
            {isRecruiter && finish.isError && <Notice tone="error">{errorMessage(finish.error)}</Notice>}
            <div className="onboarding-actions">
              <Button variant="ghost" icon={<ArrowLeft />} onClick={() => setStep(0)}>
                {t("Retour")}
              </Button>
              {isRecruiter ? (
                <Button
                  variant="signal"
                  size="lg"
                  disabled={!canContinue}
                  loading={finish.isPending}
                  onClick={() => finish.mutate()}
                >
                  {t("Publier ma première offre")} <ArrowRight />
                </Button>
              ) : (
                <Button variant="signal" size="lg" disabled={!canContinue} onClick={() => setStep(2)}>
                  {t("Continuer")} <ArrowRight />
                </Button>
              )}
            </div>
            {!canContinue && (
              <p className="small muted">
                {isRecruiter
                  ? t("Indique le nom de ta structure.")
                  : isCandidate
                    ? t("Indique au moins le métier recherché ou une compétence.")
                    : t("Choisis au moins un secteur ou une compétence.")}
              </p>
            )}
          </section>
        )}

        {step === 2 && (
          <section className="onboarding-card card card-pad">
            <span className="eyebrow">{t("Étape 3")}</span>
            <h1 className="onboarding-title">
              {t("Quand veux-tu")} <span className="serif">{t("être prévenu ?")}</span>
            </h1>
            <div className="choice-grid">
              {(
                [
                  ["daily", t("Chaque matin"), t("Le résumé du jour, seulement s'il y a du nouveau.")],
                  ["weekly", t("Chaque lundi"), t("Un récapitulatif de la semaine.")],
                  ["off", t("Jamais"), t("Tu consultes ton radar quand tu veux.")],
                ] as const
              ).map(([value, title, text]) => (
                <button
                  key={value}
                  type="button"
                  className="choice"
                  aria-pressed={alerts.alert_frequency === value}
                  onClick={() => setAlerts({ ...alerts, alert_frequency: value })}
                >
                  <strong>{title}</strong>
                  <span>{text}</span>
                </button>
              ))}
            </div>
            <Field
              label={t("Seuil d'alerte : {alert_min_score} / 100", {
                alert_min_score: alerts.alert_min_score,
              })}
              hint={t("Tu ne reçois que les offres au-dessus de ce score.")}
            >
              <input
                type="range"
                min={30}
                max={90}
                step={5}
                value={alerts.alert_min_score}
                onChange={(e) => setAlerts({ ...alerts, alert_min_score: Number(e.target.value) })}
                aria-label={t("Seuil d'alerte")}
              />
            </Field>
            <Notice tone="info">
              {t("Les rappels de dates limites (J-7, J-3, J-1) sont activés pour les offres que tu suis.{v}", {
                v: config?.whatsapp_enabled
                  ? ""
                  : " " + t("Les alertes WhatsApp arriveront dès que les dons le permettront."),
              })}
            </Notice>
            {finish.isError && <Notice tone="error">{errorMessage(finish.error)}</Notice>}
            <div className="onboarding-actions">
              <Button variant="ghost" icon={<ArrowLeft />} onClick={() => setStep(1)}>
                {t("Retour")}
              </Button>
              <Button variant="signal" size="lg" loading={finish.isPending} onClick={() => finish.mutate()}>
                {t("Voir mes offres")} <ArrowRight />
              </Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** Pas d'API LinkedIn ouverte pour lire un parcours : on guide vers l'export PDF du profil. */
function LinkedInGuide() {
  return (
    <details className="li-guide">
      <summary>{t("Comment récupérer mon profil LinkedIn en PDF ?")}</summary>
      <div className="li-guide-body">
        <div>
          <h3>{t("Sur ordinateur")}</h3>
          <ol>
            <li>
              {t("Ouvre")}{" "}
              <a className="link li-guide-link" href="https://www.linkedin.com/in/me/" target="_blank" rel="noopener noreferrer">
                {t("ton profil LinkedIn")}
                <ExternalLink aria-hidden className="li-guide-ext" />
              </a>
              .
            </li>
            <li>{t("Sous ta photo, clique sur « Plus » (parfois « Ressources »).")}</li>
            <li>{t("Choisis « Enregistrer au format PDF » : le fichier se télécharge.")}</li>
            <li>{t("Reviens ici, touche « Choisir un fichier » et sélectionne ce PDF.")}</li>
          </ol>
        </div>
        <div>
          <h3>{t("Sur téléphone")}</h3>
          <ol>
            <li>{t("L'application LinkedIn ne permet pas l'export : ouvre linkedin.com dans Safari ou Chrome.")}</li>
            <li>
              {t(
                "Affiche la version ordinateur (Safari : « aA » puis « Site pour ordinateur » ; Chrome : ⋮ puis « Version pour ordinateur »).",
              )}
            </li>
            <li>{t("Suis les mêmes étapes : le PDF arrive dans tes téléchargements (Fichiers sur iPhone).")}</li>
          </ol>
        </div>
      </div>
    </details>
  );
}
