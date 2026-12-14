import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarClock, Gauge, MailWarning, Radar as RadarIcon, Sparkles, Target, UserRoundCog } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { OpportunityCard, OpportunitySkeleton } from "../components/Opportunity";
import { Button, ButtonLink, EmptyState, Notice, Pagination, Select, Tabs } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate, formatShortDate, plural } from "../lib/format";
import { useDocumentTitle, useTaxonomy } from "../lib/hooks";
import { useToast } from "../lib/toast";
import type { Opportunity, Page, RadarSummary, TimelineItem } from "../lib/types";
import { t } from "../i18n";

type View = "active" | "new" | "interested" | "preparing" | "submitted" | "won" | "ignored";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? t("Bonjour") : h < 18 ? t("Bon après-midi") : t("Bonsoir");
}

function placeRows(items: TimelineItem[], width: number) {
  // Une offre par ligne (diagramme de Gantt) : la barre couvre le temps de préparation estimé,
  // le titre reste lisible à côté de la barre au lieu d'être tronqué dedans.
  return [...items]
    .sort((a, b) => a.days_left - b.days_left)
    .slice(0, 6)
    .map((item) => {
      const end = Math.min(Math.max(item.days_left, 0.5), width);
      const start = Math.max(0, end - Math.max(item.prep_days, 1));
      return { item, start, end, labelLeft: end / width < 0.62 };
    });
}

function Timeline({ items }: { items: TimelineItem[] }) {
  const weeks = 8;
  const width = weeks * 7;
  return (
    <div className="timeline card card-pad">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <span className="card-label">{t("Météo des dates limites")}</span>
          <p className="small muted" style={{ marginTop: 4 }}>
            {t("Tes offres suivies et les meilleures nouveautés, avec le temps de préparation estimé.")}
          </p>
        </div>
        <div className="legend-inline">
          <span>
            <i className="ok" /> {t("faisable")}
          </span>
          <span>
            <i className="ko" /> {t("serré")}
          </span>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="small muted" style={{ marginTop: 18 }}>
          {t("Rien à l'horizon pour l'instant. Marque des offres « Intéressé » pour les voir ici.")}
        </p>
      ) : (
        <div className="timeline-scroll">
          <div className="timeline-track">
            <div className="timeline-weeks">
              {Array.from({ length: weeks }, (_, i) => {
                const d = new Date();
                d.setDate(d.getDate() + i * 7);
                return (
                  <span key={i} style={{ left: `${(i / weeks) * 100}%` }}>
                    {i === 0 ? t("Auj.") : formatShortDate(d.toISOString())}
                  </span>
                );
              })}
            </div>
            <div className="timeline-lanes" style={{ height: Math.min(items.length, 6) * 34 + 4 }}>
              {placeRows(items, width).map(({ item, start, end, labelLeft }, row) => (
                <Link
                  key={item.id}
                  to={`/offre/${item.id}`}
                  className={clsx("timeline-row", item.feasible ? "ok" : "ko")}
                  style={{ top: `${row * 34}px` }}
                  title={t("{title} · {date} · {prep_days} j de préparation estimés", {
                    title: item.title,
                    date: formatDate(item.deadline),
                    prep_days: item.prep_days,
                  })}
                >
                  <span
                    className="timeline-bar"
                    style={{
                      left: `${(start / width) * 100}%`,
                      width: `${Math.max(1.4, ((end - start) / width) * 100)}%`,
                    }}
                  />
                  <span
                    className={clsx("timeline-label", !labelLeft && "is-before")}
                    style={
                      labelLeft
                        ? { left: `calc(${(end / width) * 100}% + 8px)` }
                        : { right: `calc(${100 - (start / width) * 100}% + 8px)` }
                    }
                  >
                    <b>{item.title}</b>
                    <em>{formatShortDate(item.deadline)}</em>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Radar() {
  useDocumentTitle(t("Mon radar"));
  const { user } = useAuth();
  const { data: taxonomy } = useTaxonomy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>("active");
  const [sort, setSort] = useState("score");
  const [sector, setSector] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [welcomeUntil] = useState(() => (params.get("bienvenue") ? Date.now() + 25_000 : 0));

  useEffect(() => setPage(1), [view, sort, sector, kind]);

  const summary = useQuery({
    queryKey: ["radar", "summary"],
    queryFn: () => api.get<RadarSummary>("/radar/summary"),
    refetchInterval: (q) => (Date.now() < welcomeUntil && !q.state.data?.active ? 2500 : false),
  });
  const list = useQuery({
    queryKey: ["radar", "list", view, sort, sector, kind, page],
    queryFn: () => api.get<Page<Opportunity>>("/radar", { view, sort, sector, kind, page }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (Date.now() < welcomeUntil && !q.state.data?.total ? 2500 : false),
  });
  const timeline = useQuery({
    queryKey: ["radar", "timeline"],
    queryFn: () => api.get<TimelineItem[]>("/radar/timeline"),
  });

  const feedback = useMutation({
    mutationFn: ({ id, value }: { id: string; value: "relevant" | "not_relevant" }) => {
      const current = list.data?.items.find((o) => o.id === id)?.match?.feedback;
      return api.patch<Opportunity>(`/radar/${id}`, { feedback: current === value ? "none" : value });
    },
    onSuccess: (_, { value }) => {
      queryClient.invalidateQueries({ queryKey: ["radar"] });
      toast.show(
        value === "relevant" ? t("Noté : plus d'offres comme celle-ci.") : t("Noté : l'offre est retirée de ta liste."),
      );
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  const resend = useMutation({
    mutationFn: () => api.post<{ detail: string }>("/auth/resend-verification"),
    onSuccess: (r) => toast.show(r.detail),
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  const tabs = useMemo(() => {
    const counts = summary.data?.counts ?? {};
    return [
      { value: "active" as View, label: t("Actives"), count: summary.data?.active },
      { value: "new" as View, label: t("À voir"), count: counts.new ?? 0 },
      { value: "interested" as View, label: t("Intéressé"), count: counts.interested ?? 0 },
      { value: "preparing" as View, label: t("En préparation"), count: counts.preparing ?? 0 },
      { value: "submitted" as View, label: t("Envoyé"), count: counts.submitted ?? 0 },
      { value: "won" as View, label: t("Gagné"), count: counts.won ?? 0 },
      { value: "ignored" as View, label: t("Ignoré"), count: counts.ignored ?? 0 },
    ];
  }, [summary.data]);

  const firstName = user?.full_name?.split(" ")[0];
  const waiting = Date.now() < welcomeUntil && !list.data?.total;

  if (user && !user.has_profile) {
    return (
      <div className="page container">
        <div className="card">
          <EmptyState
            icon={<UserRoundCog />}
            title={t("Ton radar n'est pas encore réglé")}
            action={
              <ButtonLink to="/bienvenue" variant="signal">
                {t("Décrire mon activité")}
              </ButtonLink>
            }
          >
            {t(
              "Décris ton activité en quelques phrases : l'agent s'occupe du reste et t'affiche tes premières offres.",
            )}
          </EmptyState>
        </div>
      </div>
    );
  }

  return (
    <div className="page radar-page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">
              {formatDate(new Date().toISOString(), { weekday: "long", year: undefined })}
            </span>
            <h1 className="page-title">
              {greeting()}
              {firstName ? `, ${firstName}` : ""}. <span className="serif">{t("Voici ton radar.")}</span>
            </h1>
          </div>
          <div className="row">
            <ButtonLink to="/reglages" variant="ghost" size="sm" icon={<UserRoundCog />}>
              {t("Mon profil")}
            </ButtonLink>
            <ButtonLink to="/constellation" variant="soft" size="sm">
              {t("Vue constellation")}
            </ButtonLink>
          </div>
        </div>

        {user && !user.is_verified && (
          <Notice tone="info" icon={<MailWarning />}>
            <span>
              {t("Confirme ton adresse")} <strong>{user.email}</strong> {t("pour recevoir tes alertes.")}{" "}
              <button type="button" className="link" onClick={() => resend.mutate()} disabled={resend.isPending}>
                {t("Renvoyer l'e-mail")}
              </button>
            </span>
          </Notice>
        )}
        {params.get("bienvenue") && (
          <Notice tone="success" icon={<Sparkles />}>
            <span>
              {t(
                "Bienvenue ! L'agent compare ton profil aux offres ouvertes. Chaque matin, il cherchera les nouvelles pour toi.",
              )}{" "}
              <button type="button" className="link" onClick={() => setParams({}, { replace: true })}>
                {t("Fermer")}
              </button>
            </span>
          </Notice>
        )}

        <div className="kpis">
          <div className="kpi">
            <span className="kpi-icon tone-signal">
              <RadarIcon />
            </span>
            <strong className="tnum">{summary.data?.unseen ?? "–"}</strong>
            <span>{t("offres pas encore vues")}</span>
          </div>
          <div className="kpi">
            <span className="kpi-icon tone-sun">
              <CalendarClock />
            </span>
            <strong className="tnum">{summary.data?.deadlines_this_week ?? "–"}</strong>
            <span>{t("dates limites cette semaine")}</span>
          </div>
          <div className="kpi">
            <span className="kpi-icon tone-leaf">
              <Target />
            </span>
            <strong className="tnum">{summary.data?.best_score ?? "–"}</strong>
            <span>{t("meilleur score actuel")}</span>
          </div>
          <div className="kpi">
            <span className="kpi-icon tone-ocean">
              <Gauge />
            </span>
            <strong className="tnum">{summary.data?.new_today ?? "–"}</strong>
            <span>{t("nouvelles en 24 h")}</span>
          </div>
        </div>

        <Timeline items={timeline.data ?? []} />

        <div className="radar-toolbar">
          <Tabs tabs={tabs} value={view} onChange={setView} />
          <div className="row" style={{ gap: 10 }}>
            <Select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              aria-label={t("Type d'offre")}
              className="sort-select"
            >
              <option value="">{t("Tous types")}</option>
              {taxonomy?.opportunity_kinds
                .filter((k) => k.value !== "other")
                .map((k) => (
                  <option key={k.value} value={k.value}>
                    {t(k.label)}
                  </option>
                ))}
            </Select>
            <Select
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              aria-label={t("Secteur")}
              className="sort-select"
            >
              <option value="">{t("Tous secteurs")}</option>
              {taxonomy?.sectors.map((s) => (
                <option key={s.value} value={s.value}>
                  {t(s.label)}
                </option>
              ))}
            </Select>
            <Select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label={t("Trier")}
              className="sort-select"
            >
              <option value="score">{t("Meilleur score")}</option>
              <option value="deadline">{t("Date limite proche")}</option>
              <option value="recent">{t("Plus récentes")}</option>
            </Select>
          </div>
        </div>

        <div className="opp-list" aria-busy={list.isFetching}>
          {(list.isLoading || waiting) && (
            <>
              {waiting && (
                <div className="scanning">
                  <span className="scanning-ring" /> {t("L'agent analyse les offres ouvertes pour ton profil…")}
                </div>
              )}
              {Array.from({ length: 4 }, (_, i) => (
                <OpportunitySkeleton key={i} />
              ))}
            </>
          )}
          {!waiting &&
            list.data?.items.map((o) => (
              <OpportunityCard
                key={o.id}
                opportunity={o}
                onFeedback={(value) => feedback.mutate({ id: o.id, value })}
              />
            ))}
          {!waiting && list.data && list.data.items.length === 0 && (
            <div className="card">
              <EmptyState
                icon={<RadarIcon />}
                title={view === "active" ? t("Pas encore d'offre pour ton profil") : t("Rien dans cette catégorie")}
                action={
                  view === "active" ? (
                    <div className="row" style={{ justifyContent: "center" }}>
                      <ButtonLink to="/reglages" variant="ghost">
                        {t("Élargir mon profil")}
                      </ButtonLink>
                      <ButtonLink to="/explorer">{t("Explorer toutes les offres")}</ButtonLink>
                    </div>
                  ) : (
                    <Button variant="ghost" onClick={() => setView("active")}>
                      {t("Voir les offres actives")}
                    </Button>
                  )
                }
              >
                {view === "active"
                  ? t("L'agent cherche chaque matin. Ajoute des mots-clés ou des secteurs pour élargir la recherche.")
                  : t("Change le statut d'une offre depuis sa fiche pour la retrouver ici.")}
              </EmptyState>
            </div>
          )}
        </div>
        {list.data && (
          <>
            <Pagination page={list.data.page} pages={list.data.pages} onChange={setPage} />
            {list.data.total > 0 && (
              <p className="tiny muted center" style={{ marginTop: 16 }}>
                {t("{plural} · Les avis « Pertinent » et « Pas pour moi » affinent ton tri.", {
                  plural: plural(list.data.total, "offre"),
                })}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
