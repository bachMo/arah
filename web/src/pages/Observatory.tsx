import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, FileWarning, Lightbulb, Lock, Minus, Sparkle } from "lucide-react";
import { useState } from "react";
import { AreaChart, BarList, Donut, SkillRadar } from "../components/charts";
import { ButtonLink, Select, Skeleton } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatNumber, formatXof } from "../lib/format";
import { useDocumentTitle, useTaxonomy } from "../lib/hooks";
import type { Observatory as ObservatoryData, Position } from "../lib/types";
import { t, tp } from "../i18n";

function Trend({ value, previous }: { value: number; previous: number }) {
  if (previous === 0) return <span className="trend flat">{t("nouveau")}</span>;
  const pct = Math.round(value * 100);
  if (Math.abs(pct) < 5)
    return (
      <span className="trend flat">
        <Minus /> {t("stable")}
      </span>
    );
  return pct > 0 ? (
    <span className="trend up">
      <ArrowUpRight /> +{pct} %
    </span>
  ) : (
    <span className="trend down">
      <ArrowDownRight /> {pct} %
    </span>
  );
}

function MyPosition() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["observatory", "me"],
    queryFn: () => api.get<Position>("/observatory/me"),
    enabled: Boolean(user),
  });
  if (!user) {
    return (
      <section className="position card card-pad position-locked">
        <Lock />
        <div>
          <h2 className="card-title">{t("Ta position sur le marché")}</h2>
          <p className="small muted">
            {t(
              "Part des offres de ton secteur auxquelles tu peux répondre, ton score moyen, et surtout ce qui te manque pour en débloquer davantage.",
            )}
          </p>
        </div>
        <ButtonLink to="/inscription" variant="signal" size="sm">
          {t("Créer mon radar")}
        </ButtonLink>
      </section>
    );
  }
  if (query.isLoading) return <Skeleton height={300} radius={24} />;
  const data = query.data;
  if (!data || !data.ready) {
    return (
      <section className="position card card-pad position-locked">
        <Lightbulb />
        <div>
          <h2 className="card-title">{t("Ta position sur le marché")}</h2>
          <p className="small muted">{t("Choisis au moins un secteur dans ton profil pour voir ta position.")}</p>
        </div>
        <ButtonLink to="/reglages" size="sm">
          {t("Compléter mon profil")}
        </ButtonLink>
      </section>
    );
  }
  return (
    <section className="position card card-pad">
      <div className="position-head">
        <div>
          <span className="eyebrow">{t("Ma position")}</span>
          <h2 className="section-subtitle" style={{ marginTop: 10 }}>
            {t("Tu peux répondre à")} <span className="serif accent">{Math.round(data.share * 100)} %</span>{" "}
            {t("des offres de ton secteur.")}
          </h2>
          <p className="small muted">
            {t(
              "{number} offres avec un score d'au moins 60 sur {number2} publiées ces 4 derniers mois · score moyen {avg_score}/100.",
              {
                number: formatNumber(data.eligible_offers),
                number2: formatNumber(data.sector_offers),
                avg_score: data.avg_score,
              },
            )}
          </p>
        </div>
      </div>
      <div className="position-grid">
        <div>
          <span className="card-label">{t("Ce qui te manque")}</span>
          {data.gaps.length === 0 ? (
            <p className="small muted" style={{ marginTop: 12 }}>
              {t("Rien de flagrant : ton profil couvre bien ce que demandent les offres de ton secteur.")}
            </p>
          ) : (
            <ul className="gaps">
              {data.gaps.map((g) => (
                <li key={`${g.kind}-${t(g.label)}`}>
                  <span className={clsx("gap-icon", g.kind)}>
                    {g.kind === "document" ? <FileWarning /> : <Sparkle />}
                  </span>
                  <div>
                    <strong>{t(g.label)}</strong>
                    <span className="small muted">
                      {g.kind === "document"
                        ? tp(
                            g.offers,
                            "Ajoute-le à ton coffre (ou vérifie sa validité) : {count} offre le demande.",
                            "Ajoute-le à ton coffre (ou vérifie sa validité) : {count} offres le demandent.",
                          )
                        : t("Compétence demandée dans {count} offres de ton secteur, absente de ton profil.", {
                            count: g.offers,
                          })}
                    </span>
                  </div>
                  <span className="gap-count tnum">+{g.offers}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="radar-wrap">
          <span className="card-label">{t("Compétences demandées / ton profil")}</span>
          <SkillRadar items={data.radar} />
          <div className="legend-inline center">
            <span>
              <i className="demand" /> {t("demandé")}
            </span>
            <span>
              <i className="mine" /> {t("dans ton profil")}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Observatory() {
  useDocumentTitle(t("Observatoire du marché"));
  const { data: taxonomy } = useTaxonomy();
  const [sector, setSector] = useState("");
  const query = useQuery({
    queryKey: ["observatory", sector],
    queryFn: () => api.get<ObservatoryData>("/observatory", { sector }),
  });
  const data = query.data;

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">{t("Observatoire")}</span>
            <h1 className="page-title">
              {t("Comprendre")} <span className="serif">{t("ton marché")}</span>
            </h1>
            <p className="lead">
              {t(
                "Les tendances des appels d'offres et financements collectés par l'agent : secteurs qui montent, bailleurs actifs, montants, et ta position.",
              )}
            </p>
          </div>
          <Select
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            aria-label={t("Filtrer par secteur")}
            style={{ maxWidth: 280 }}
          >
            <option value="">{t("Tous les secteurs")}</option>
            {taxonomy?.sectors.map((s) => (
              <option key={s.value} value={s.value}>
                {t(s.label)}
              </option>
            ))}
          </Select>
        </div>

        <div className="kpis">
          {[
            [t("Offres ouvertes"), data ? formatNumber(data.totals.open) : "–"],
            [t("Montant en jeu"), data ? formatXof(data.totals.open_budget_xof) : "–"],
            [t("Nouvelles cette semaine"), data ? formatNumber(data.totals.this_week) : "–"],
            [t("Sources suivies"), data ? formatNumber(data.totals.sources) : "–"],
          ].map(([label, value]) => (
            <div key={label} className="kpi kpi-plain">
              <strong className="tnum">{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>

        <MyPosition />

        <div className="obs-grid">
          <section className="card card-pad obs-wide">
            <span className="card-label">{t("Offres publiées par mois")}</span>
            {data ? <AreaChart data={data.monthly} /> : <Skeleton height={220} />}
          </section>

          <section className="card card-pad">
            <span className="card-label">{t("Secteurs · tendance sur 30 jours")}</span>
            {data ? (
              <ul className="sector-trends">
                {data.by_sector.slice(0, 9).map((s) => (
                  <li key={s.value}>
                    <span>{t(s.label)}</span>
                    <span className="tnum muted small">{formatNumber(s.count)}</span>
                    <Trend value={s.trend} previous={s.previous} />
                  </li>
                ))}
              </ul>
            ) : (
              <Skeleton height={260} />
            )}
          </section>

          <section className="card card-pad">
            <span className="card-label">{t("Types d'offres")}</span>
            {data ? (
              <Donut items={data.by_kind.map((k) => ({ label: k.label, value: k.count }))} centerLabel={t("offres")} />
            ) : (
              <Skeleton height={200} />
            )}
          </section>

          <section className="card card-pad">
            <span className="card-label">{t("Émetteurs les plus actifs")}</span>
            {data ? (
              <BarList items={data.top_issuers.map((i) => ({ label: i.label, value: i.count }))} />
            ) : (
              <Skeleton height={240} />
            )}
          </section>

          <section className="card card-pad">
            <span className="card-label">{t("Où sont publiées les offres")}</span>
            {data ? (
              <BarList items={data.by_country.map((c) => ({ label: c.label, value: c.count }))} />
            ) : (
              <Skeleton height={240} />
            )}
          </section>

          <section className="card card-pad">
            <span className="card-label">{t("Montant moyen par secteur")}</span>
            {data ? (
              <BarList
                items={data.by_sector
                  .filter((s) => s.avg_budget_xof)
                  .sort((a, b) => (b.avg_budget_xof ?? 0) - (a.avg_budget_xof ?? 0))
                  .slice(0, 8)
                  .map((s) => ({ label: s.label, value: s.avg_budget_xof ?? 0 }))}
                format={(v) => formatXof(v)}
              />
            ) : (
              <Skeleton height={240} />
            )}
          </section>

          <section className="card card-pad">
            <span className="card-label">{t("Mots-clés qui émergent")}</span>
            {data ? (
              data.emerging_keywords.length ? (
                <div className="keyword-cloud">
                  {data.emerging_keywords.map((k, i) => (
                    <span key={k.label} style={{ fontSize: `${Math.max(14, 24 - i * 1.1)}px` }}>
                      {t(k.label)}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="small muted">{t("Pas encore assez d'historique.")}</p>
              )
            ) : (
              <Skeleton height={160} />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
