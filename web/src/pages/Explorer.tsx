import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search, SearchX, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { OpportunityCard, OpportunitySkeleton } from "../components/Opportunity";
import { Button, EmptyState, Pagination, Select, Tabs } from "../components/ui";
import { api } from "../lib/api";
import { plural } from "../lib/format";
import { useDebounced, useDocumentTitle, useTaxonomy } from "../lib/hooks";
import type { Opportunity, Page } from "../lib/types";
import { t } from "../i18n";

const DEADLINES = [
  { value: "", label: "Toutes les dates" },
  { value: "7", label: "Dans 7 jours" },
  { value: "14", label: "Dans 14 jours" },
  { value: "30", label: "Dans 30 jours" },
];

const CATEGORIES: { value: string; label: string }[] = [
  { value: "", label: "Tout" },
  { value: "job", label: "Offres d'emploi" },
  { value: "tender", label: "Appels d'offres" },
  { value: "grant", label: "Financements" },
  { value: "competition", label: "Concours" },
  { value: "program", label: "Programmes" },
];

const SORTS = [
  { value: "recent", label: "Plus récentes" },
  { value: "deadline", label: "Date limite proche" },
  { value: "budget", label: "Montant le plus élevé" },
  { value: "relevance", label: "Pertinence de la recherche" },
];

export default function Explorer() {
  useDocumentTitle(t("Explorer les offres"));
  const [params, setParams] = useSearchParams();
  const { data: taxonomy } = useTaxonomy();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [showFilters, setShowFilters] = useState(false);
  const debounced = useDebounced(search, 350);

  const filters = {
    q: params.get("q") ?? "",
    sector: params.get("secteur") ?? "",
    country: params.get("pays") ?? "",
    kind: params.get("type") ?? "",
    contract: params.get("contrat") ?? "",
    remote: params.get("teletravail") ?? "",
    deadline_within: params.get("delai") ?? "",
    sort: params.get("tri") ?? "recent",
    page: Number(params.get("page") ?? 1),
  };

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (debounced !== filters.q)
      update({ q: debounced, tri: debounced && filters.sort === "recent" ? "relevance" : filters.sort });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const query = useQuery({
    queryKey: ["opportunities", filters],
    queryFn: () =>
      api.get<Page<Opportunity>>("/opportunities", {
        q: filters.q,
        sector: filters.sector,
        country: filters.country,
        kind: filters.kind,
        contract: filters.kind === "job" ? filters.contract : "",
        remote: filters.kind === "job" && filters.remote ? "true" : "",
        deadline_within: filters.deadline_within,
        sort: filters.sort,
        page: filters.page,
      }),
    placeholderData: keepPreviousData,
  });

  const activeCount = [
    filters.sector,
    filters.country,
    filters.kind,
    filters.contract,
    filters.remote,
    filters.deadline_within,
  ].filter(Boolean).length;
  const isJobs = filters.kind === "job";

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">{t("Toutes les offres ouvertes")}</span>
            <h1 className="page-title">
              {t("Explorer")} <span className="serif">{isJobs ? t("les offres d'emploi") : t("les opportunités")}</span>
            </h1>
            <p className="lead">
              {t("{v} Crée ton radar pour les voir triés selon ton profil.", {
                v: isJobs
                  ? t(
                      "CDI, CDD, stages, alternances, missions freelance et volontariats, collectés chaque jour ou publiés par les recruteurs.",
                    )
                  : t("Appels d'offres, financements, concours, programmes et offres d'emploi collectés chaque jour."),
              })}
            </p>
          </div>
        </div>

        <div className="explorer-tabs">
          <Tabs
            tabs={CATEGORIES}
            value={filters.kind}
            onChange={(value) => update({ type: value, contrat: "", teletravail: "" })}
          />
        </div>

        <div className="explorer-bar card">
          <label className="search-field">
            <Search />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isJobs
                  ? t("Rechercher : comptable, développeur, communication…")
                  : t("Rechercher : plateforme web, solaire, formation…")
              }
              aria-label={t("Rechercher une offre")}
            />
          </label>
          <Button
            variant="soft"
            className="filters-toggle"
            icon={<SlidersHorizontal />}
            onClick={() => setShowFilters((v) => !v)}
          >
            {t("Filtres{v}", {
              v: activeCount ? ` (${activeCount})` : "",
            })}
          </Button>
          <div className={`explorer-filters ${showFilters ? "is-open" : ""}`}>
            <Select
              value={filters.sector}
              onChange={(e) => update({ secteur: e.target.value })}
              aria-label={t("Secteur")}
            >
              <option value="">{t("Tous les secteurs")}</option>
              {taxonomy?.sectors.map((s) => (
                <option key={s.value} value={s.value}>
                  {t(s.label)}
                </option>
              ))}
            </Select>
            <Select value={filters.country} onChange={(e) => update({ pays: e.target.value })} aria-label={t("Pays")}>
              <option value="">{t("Tous les pays")}</option>
              {taxonomy?.countries.map((c) => (
                <option key={c.value} value={c.value}>
                  {t(c.label)}
                </option>
              ))}
            </Select>
            <Select
              value={filters.kind}
              onChange={(e) => update({ type: e.target.value })}
              aria-label={t("Type d'offre")}
            >
              <option value="">{t("Tous les types")}</option>
              {taxonomy?.opportunity_kinds.map((k) => (
                <option key={k.value} value={k.value}>
                  {t(k.label)}
                </option>
              ))}
            </Select>
            {isJobs && (
              <>
                <Select
                  value={filters.contract}
                  onChange={(e) => update({ contrat: e.target.value })}
                  aria-label={t("Contrat")}
                >
                  <option value="">{t("Tous les contrats")}</option>
                  {taxonomy?.contract_types.map((c) => (
                    <option key={c.value} value={c.value}>
                      {t(c.label)}
                    </option>
                  ))}
                </Select>
                <Select
                  value={filters.remote}
                  onChange={(e) => update({ teletravail: e.target.value })}
                  aria-label={t("Télétravail")}
                >
                  <option value="">{t("Sur place ou à distance")}</option>
                  <option value="1">{t("Télétravail possible")}</option>
                </Select>
              </>
            )}
            <Select
              value={filters.deadline_within}
              onChange={(e) => update({ delai: e.target.value })}
              aria-label={t("Date limite")}
            >
              {DEADLINES.map((d) => (
                <option key={d.value} value={d.value}>
                  {t(d.label)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="results-head">
          <span className="muted">
            {query.data ? plural(query.data.total, t("offre trouvée"), t("offres trouvées")) : t("Recherche…")}
          </span>
          <div className="row" style={{ gap: 10 }}>
            {activeCount > 0 && (
              <button type="button" className="link small" onClick={() => setParams(filters.q ? { q: filters.q } : {})}>
                {t("Effacer les filtres")}
              </button>
            )}
            <Select
              value={filters.sort}
              onChange={(e) => update({ tri: e.target.value })}
              aria-label={t("Trier")}
              className="sort-select"
            >
              {SORTS.filter((s) => s.value !== "relevance" || filters.q).map((s) => (
                <option key={s.value} value={s.value}>
                  {t(s.label)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="opp-list" aria-busy={query.isFetching}>
          {query.isLoading && Array.from({ length: 5 }, (_, i) => <OpportunitySkeleton key={i} />)}
          {query.data?.items.map((o) => (
            <OpportunityCard key={o.id} opportunity={o} />
          ))}
          {query.data && !query.data.items.length && (
            <div className="card">
              <EmptyState icon={<SearchX />} title={t("Aucune offre ne correspond")}>
                {t("Essaie d'autres mots-clés ou retire un filtre. L'agent ajoute de nouvelles offres chaque matin.")}
              </EmptyState>
            </div>
          )}
          {query.isError && (
            <div className="card">
              <EmptyState
                title={t("Impossible de charger les offres")}
                action={<Button onClick={() => query.refetch()}>{t("Réessayer")}</Button>}
              >
                {t("Vérifie ta connexion et réessaie.")}
              </EmptyState>
            </div>
          )}
        </div>
        {query.data && (
          <Pagination page={query.data.page} pages={query.data.pages} onChange={(p) => update({ page: String(p) })} />
        )}
      </div>
    </div>
  );
}
