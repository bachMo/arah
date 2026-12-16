import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import {
  AlertTriangle,
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  Coins,
  ExternalLink,
  FileCheck2,
  FileText,
  Handshake,
  HelpCircle,
  ListChecks,
  Link2,
  MapPin,
  Send,
  Footprints,
  ThumbsDown,
  ThumbsUp,
  Wand2,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  DeadlineBadge,
  JobBadges,
  KindBadge,
  OpportunityCard,
  placeLabel,
  ScoreRing,
  STATUS_LABELS,
} from "../components/Opportunity";
import { OfferText } from "../components/OfferText";
import { Button, ButtonLink, EmptyState, Skeleton } from "../components/ui";
import { api, ApiError, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { daysLeft, formatDate, formatMoney, summaryLang, summaryOf } from "../lib/format";
import { useDocumentTitle, useTaxonomy } from "../lib/hooks";
import { useToast } from "../lib/toast";
import type { MatchStatus, Opportunity, OpportunityDetail } from "../lib/types";
import { getLang, t } from "../i18n";
import { translateGenerated } from "../i18n/generated";

const STATUS_FLOW: MatchStatus[] = ["interested", "preparing", "submitted", "won", "lost"];

export default function OpportunityPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const { labels } = useTaxonomy();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);

  const query = useQuery({
    queryKey: ["opportunity", id, user?.id],
    queryFn: () => api.get<OpportunityDetail>(`/opportunities/${id}`),
  });
  const similar = useQuery({
    queryKey: ["similar", id],
    queryFn: () => api.get<Opportunity[]>(`/opportunities/${id}/similar`),
    enabled: query.isSuccess,
  });
  useDocumentTitle(query.data?.title ?? t("Offre"));

  const mutation = useMutation({
    mutationFn: (body: { status?: MatchStatus; feedback?: "relevant" | "not_relevant" | "none" }) =>
      api.patch<Opportunity>(`/radar/${id}`, body),
    onSuccess: (updated, body) => {
      queryClient.setQueryData<OpportunityDetail>(["opportunity", id, user?.id], (old) =>
        old ? { ...old, match: updated.match } : old,
      );
      queryClient.invalidateQueries({ queryKey: ["radar"] });
      if (body.status)
        toast.show(
          t("Statut : {v}", {
            v: t(STATUS_LABELS[body.status]),
          }),
        );
      else if (body.feedback === "relevant") toast.show(t("Noté. L'agent te proposera plus d'offres de ce genre."));
      else if (body.feedback === "not_relevant") toast.show(t("Noté. L'agent en tiendra compte."));
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  if (query.isLoading) {
    return (
      <div className="page container">
        <Skeleton height={20} width={140} />
        <div style={{ height: 18 }} />
        <Skeleton height={56} width="80%" />
        <div style={{ height: 32 }} />
        <Skeleton height={360} radius={24} />
      </div>
    );
  }
  if (query.isError || !query.data) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="page container">
        <EmptyState
          as="h1"
          title={notFound ? t("Cette offre n'existe plus") : t("Impossible de charger cette offre")}
          action={<ButtonLink to="/explorer">{t("Voir les autres offres")}</ButtonLink>}
        >
          {notFound ? t("Elle a peut-être été retirée par son émetteur.") : errorMessage(query.error)}
        </EmptyState>
      </div>
    );
  }

  const o = query.data;
  const match = o.match;
  const remaining = daysLeft(o.deadline_at);
  const closed = remaining !== null && remaining < 0;
  const isJob = o.kind === "job";
  // Un recruteur consulte les offres sans les suivre : pas de score, de statut ni d'aide à la réponse.
  const isRecruiter = user?.profile_kind === "recruiter";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.show(t("Lien copié"));
    } catch {
      toast.show(t("Copie impossible sur ce navigateur"), "error");
    }
  };

  return (
    <div className="page">
      <div className="container">
        <button
          type="button"
          className="back-link"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/explorer"))}
        >
          <ArrowLeft /> {t("Retour")}
        </button>

        <div className="detail-grid">
          <article className="detail-main">
            <div className="row" style={{ gap: 8 }}>
              <KindBadge kind={o.kind} />
              {isJob && <JobBadges contract={o.contract_type} remote={o.remote} />}
              <DeadlineBadge deadline={o.deadline_at} />
              {o.is_demo && <span className="badge badge-outline">{t("Donnée de démonstration")}</span>}
              {o.sectors.map((s) => (
                <span key={s} className="badge badge-outline">
                  {labels.sector[s] ?? s}
                </span>
              ))}
            </div>
            <h1 className="detail-title" lang={o.language}>
              {o.title}
            </h1>

            <dl className="facts">
              <div>
                <dt>
                  <Building2 /> {isJob ? t("Employeur") : t("Émetteur")}
                </dt>
                <dd>{o.issuer || t("Non précisé")}</dd>
              </div>
              <div>
                <dt>
                  <MapPin /> {isJob ? t("Lieu") : t("Pays")}
                </dt>
                <dd>
                  {placeLabel(o, labels.country) || t("Non précisé")}
                  {isJob && o.remote ? t(" · télétravail possible") : ""}
                </dd>
              </div>
              {isJob ? (
                <div>
                  <dt>
                    <BriefcaseBusiness /> {t("Contrat")}
                  </dt>
                  <dd>
                    {o.contract_type ? (labels.contract[o.contract_type] ?? o.contract_type) : t("Non précisé")}
                    {o.experience_level ? ` · ${labels.level[o.experience_level] ?? o.experience_level}` : ""}
                  </dd>
                </div>
              ) : (
                <div>
                  <dt>
                    <Coins /> {t("Montant")}
                  </dt>
                  <dd>{formatMoney(o.budget_amount, o.budget_currency, o.budget_xof)}</dd>
                </div>
              )}
              <div>
                <dt>
                  <CalendarClock /> {t("Date limite")}
                </dt>
                <dd>{o.deadline_at ? formatDate(o.deadline_at) : t("Non précisée")}</dd>
              </div>
            </dl>

            <Brief o={o} remaining={remaining} />

            {isJob && o.apply_info && (
              <section className="detail-section">
                <h2>{t("Comment postuler")}</h2>
                <div className="apply-box">
                  <Send />
                  <OfferText text={o.apply_info} />
                </div>
              </section>
            )}

            {!isJob && o.documents_required.length > 0 && (
              <section className="detail-section">
                <h2>{t("Pièces à fournir")}</h2>
                <ul className="doc-list">
                  {o.documents_required.map((d) => (
                    <li key={d}>
                      <FileCheck2 /> {t(d)}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {o.description && (
              <section className="detail-section">
                <h2>{isJob ? t("Texte complet de l'offre") : t("Texte complet de l'avis")}</h2>
                {expanded && (
                  <OfferText id="full-text" className="detail-description" text={o.description} lang={o.language} />
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="full-text-toggle"
                  aria-expanded={expanded}
                  aria-controls="full-text"
                  icon={<ChevronDown className={clsx("chev", expanded && "is-open")} />}
                  onClick={() => setExpanded((v) => !v)}
                >
                  {expanded
                    ? t("Masquer le texte")
                    : isJob
                      ? t("Voir le texte de l'offre en entier")
                      : t("Voir le texte de l'avis en entier")}
                </Button>
              </section>
            )}

            <div className="source-line">
              <FileText />
              <span>
                {t("Source :")} <strong>{t(o.source.name)}</strong>
                {o.published_at && (
                  <>
                    {" "}
                    {t("· publiée le {date}", {
                      date: formatDate(o.published_at),
                    })}
                  </>
                )}{" "}
                {t("· fiche préparée par {v}", {
                  v: o.enrichment_method || t("l'agent"),
                })}
              </span>
            </div>
            <p className="tiny muted" style={{ marginTop: 8 }}>
              {t(
                "Cette fiche est un résumé automatique. Vérifie toujours les conditions dans l'avis original avant de déposer.",
              )}
            </p>
          </article>

          <aside className="detail-side">
            <div className="card card-pad side-card">
              {isRecruiter ? null : user && match ? (
                <>
                  <div className="side-score">
                    <ScoreRing score={match.score} size={84} stroke={7} />
                    <div>
                      <span className="card-label">{t("Adéquation avec ton profil")}</span>
                      <p className="small muted" style={{ marginTop: 4 }}>
                        {t("Calcul : {method}", {
                          method: match.method,
                        })}
                      </p>
                    </div>
                  </div>
                  <ul className="reasons">
                    {match.reasons.map((r) => (
                      <li key={r}>{translateGenerated(r)}</li>
                    ))}
                  </ul>
                  {match.criteria.length > 0 && (
                    <div className="criteria">
                      {match.criteria.map((c) => (
                        <div
                          key={c.label}
                          className={clsx("criterion", c.met === true && "ok", c.met === false && "ko")}
                        >
                          {c.met === true ? <Check /> : c.met === false ? <X /> : <HelpCircle />}
                          <span>{t(c.label)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {match.risks.length > 0 && (
                    <div className="risks">
                      {match.risks.map((r) => (
                        <div key={r}>
                          <AlertTriangle /> {translateGenerated(r)}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : user ? (
                <div className="stack" style={{ ["--gap" as string]: "10px" }}>
                  <span className="card-label">{t("Adéquation")}</span>
                  <p className="small muted">
                    {t(
                      "Cette offre n'est pas dans ton radar. Marque-la « Intéressé » pour la suivre et obtenir son score.",
                    )}
                  </p>
                </div>
              ) : (
                <div className="stack" style={{ ["--gap" as string]: "12px" }}>
                  <span className="card-label">{t("Est-ce pour toi ?")}</span>
                  <p className="small" style={{ color: "var(--ink-2)" }}>
                    {isJob
                      ? t(
                          "Crée ton radar gratuit : l'agent calcule ton score d'adéquation avec ce poste et t'aide à préparer ta candidature.",
                        )
                      : t(
                          "Crée ton radar gratuit : l'agent calcule ton score d'adéquation, t'explique pourquoi et t'aide à préparer la réponse.",
                        )}
                  </p>
                  <ButtonLink to="/inscription" variant="signal" className="btn-block">
                    {t("Créer mon radar")}
                  </ButtonLink>
                  <ButtonLink to={`/connexion?suite=/offre/${o.id}`} variant="ghost" className="btn-block">
                    {t("J'ai déjà un compte")}
                  </ButtonLink>
                </div>
              )}

              {user && !isRecruiter && (
                <>
                  <hr className="divider" style={{ margin: "20px 0" }} />
                  <span className="card-label">{t("Où en es-tu ?")}</span>
                  <div className="status-picker">
                    {STATUS_FLOW.map((s) => (
                      <button
                        key={s}
                        type="button"
                        className="chip"
                        aria-pressed={match?.status === s}
                        disabled={mutation.isPending}
                        onClick={() => mutation.mutate({ status: s })}
                      >
                        {t(STATUS_LABELS[s])}
                      </button>
                    ))}
                  </div>
                  <div className="feedback-row">
                    <button
                      type="button"
                      className={clsx("feedback-btn", match?.feedback === "relevant" && "is-good")}
                      onClick={() =>
                        mutation.mutate({ feedback: match?.feedback === "relevant" ? "none" : "relevant" })
                      }
                    >
                      <ThumbsUp /> {t("Pertinent")}
                    </button>
                    <button
                      type="button"
                      className={clsx("feedback-btn", match?.feedback === "not_relevant" && "is-bad")}
                      onClick={() =>
                        mutation.mutate({ feedback: match?.feedback === "not_relevant" ? "none" : "not_relevant" })
                      }
                    >
                      <ThumbsDown /> {t("Pas pour moi")}
                    </button>
                  </div>
                  <ButtonLink
                    to={`/preparer/${o.id}`}
                    variant="signal"
                    className="btn-block"
                    icon={<Wand2 />}
                    style={{ marginTop: 16 }}
                    aria-disabled={closed}
                  >
                    {o.has_preparation
                      ? t("Reprendre ma préparation")
                      : isJob
                        ? t("Aide-moi à postuler")
                        : t("Aide-moi à répondre")}
                  </ButtonLink>
                </>
              )}

              <div className="side-links">
                {o.url && (
                  <a className="btn btn-ghost btn-block" href={o.url} target="_blank" rel="noreferrer noopener">
                    <ExternalLink /> {isJob ? t("Voir l'offre originale") : t("Voir l'avis original")}
                  </a>
                )}
                {user?.profile_kind === "organization" && user.has_profile && !isJob && !closed && (
                  <ButtonLink
                    to={`/constellation?vue=partenaires&offre=${o.id}`}
                    variant="ghost"
                    className="btn-block"
                    icon={<Handshake />}
                  >
                    {t("Trouver un partenaire")}
                  </ButtonLink>
                )}
                <Button variant="soft" block icon={<Link2 />} onClick={copyLink}>
                  {t("Copier le lien")}
                </Button>
              </div>
            </div>
          </aside>
        </div>

        {similar.data && similar.data.length > 0 && (
          <section className="similar">
            <h2 className="section-subtitle">{t("Offres similaires")}</h2>
            <div className="opp-list">
              {similar.data.map((s) => (
                <OpportunityCard key={s.id} opportunity={s} compact />
              ))}
            </div>
          </section>
        )}
        <p className="tiny muted" style={{ marginTop: 32 }}>
          {t("Une erreur dans cette fiche ?")}{" "}
          <Link className="link" to="/a-propos">
            {t("Signale-la")}
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

/** Résumé opérationnel : de quoi il s'agit, jusqu'à quand, pour qui, et comment s'y prendre. */
function Brief({ o, remaining }: { o: OpportunityDetail; remaining: number | null }) {
  const lang = getLang();
  const local = lang !== "fr" ? o.brief_i18n?.[lang] : undefined;
  const eligibility = (local?.eligibility?.length ? local.eligibility : o.eligibility).slice(0, 5);
  const eligibilityLang = local?.eligibility?.length ? lang : o.language;
  const given = local?.steps?.length ? local.steps : (o.apply_steps ?? []);
  const stepsLang = local?.steps?.length ? lang : o.language;
  const isJob = o.kind === "job";

  // Sans étapes extraites de l'avis, on reste sur des étapes génériques mais exactes.
  const steps = given.length
    ? given.slice(0, 5)
    : [
        isJob ? t("Lire l'offre en entier sur le site d'origine") : t("Lire l'avis complet sur le site d'origine"),
        ...(!isJob && o.documents_required.length ? [t("Rassembler les pièces demandées")] : []),
        o.deadline_at
          ? t("Déposer ta candidature avant le {date}", { date: formatDate(o.deadline_at) })
          : t("Déposer ta candidature au plus vite"),
      ];

  let when = t("Sans date limite");
  if (remaining !== null) {
    if (remaining < 0) when = t("Clôturée");
    else if (remaining === 0) when = t("Dernier jour");
    else if (remaining === 1) when = t("Demain");
    else when = t("Dans {n} jours", { n: remaining });
  }

  return (
    <section className="brief" aria-labelledby="brief-title">
      <h2 id="brief-title">{t("En bref")}</h2>
      <p className="brief-summary" lang={summaryLang(o)}>
        {summaryOf(o) || t("Résumé indisponible.")}
      </p>

      <div className={clsx("brief-when", remaining !== null && remaining >= 0 && remaining <= 7 && "is-soon")}>
        <CalendarClock aria-hidden />
        <span className="brief-when-label">{t("Date limite")}</span>
        <strong>{o.deadline_at ? formatDate(o.deadline_at) : t("Non précisée")}</strong>
        {o.deadline_at && <span className="brief-when-left">{when}</span>}
      </div>

      <div className="brief-grid">
        <div className="brief-block">
          <h3>
            <ListChecks /> {t("Qui peut postuler")}
          </h3>
          {eligibility.length > 0 ? (
            <ul className="brief-list" lang={eligibilityLang}>
              {eligibility.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t("Conditions non précisées : vérifie-les dans l'avis original.")}</p>
          )}
        </div>

        <div className="brief-block">
          <h3>
            <Footprints /> {t("Comment faire")}
          </h3>
          <ol className="brief-steps" lang={given.length ? stepsLang : undefined}>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
