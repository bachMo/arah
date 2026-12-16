import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarClock, History, Repeat, Sparkles } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { EmptyState, Skeleton } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { formatDate, formatShortDate } from "../../lib/format";
import { useTaxonomy } from "../../lib/hooks";
import type { CalendarData, RecurringCall } from "../../lib/types";
import { intlLocale, t } from "../../i18n";
import { SectionHead } from "./shared";

function cadenceLabel(days: number): string {
  if (days >= 330 && days <= 400) return t("chaque année");
  if (days >= 160 && days <= 200) return t("tous les six mois");
  if (days >= 80 && days <= 100) return t("chaque trimestre");
  if (days >= 25 && days <= 35) return t("chaque mois");
  return t("environ tous les {n} jours", { n: days });
}

function monthKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthTitle(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString(intlLocale(), { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function SeriesItem({ item }: { item: RecurringCall }) {
  const { labels } = useTaxonomy();
  const late = new Date(item.expected_at).getTime() < Date.now();
  const last = item.editions[item.editions.length - 1];
  return (
    <li className={clsx("series", item.for_you && "is-for-you")}>
      <div className="series-main">
        <div className="series-tags">
          {item.for_you && <span className="badge badge-signal">{t("Pour toi")}</span>}
          {item.open_now ? (
            <span className="badge badge-leaf">{t("Ouvert en ce moment")}</span>
          ) : late ? (
            <span className="badge badge-sun">{t("Attendu d'un jour à l'autre")}</span>
          ) : (
            <span className="badge">{t("Attendu vers le {date}", { date: formatDate(item.expected_at) })}</span>
          )}
          <span className="tiny muted series-cadence">
            <Repeat aria-hidden className="series-icon" /> {cadenceLabel(item.cadence_days)}
          </span>
        </div>
        <h3>{item.issuer}</h3>
        <p className="small">{item.title}</p>
        <p className="tiny muted">
          {labels.kind[item.kind] ?? item.kind}
          {item.sector ? ` · ${labels.sector[item.sector] ?? item.sector}` : ""}
        </p>
      </div>
      <div className="series-side">
        <span className="tiny muted">{t("Éditions repérées")}</span>
        <div className="series-dates">
          {item.editions.map((e) => (
            <Link key={e.id} to={`/offre/${e.id}`} className="series-date" title={e.title}>
              {formatShortDate(e.date)} {new Date(e.date).getFullYear()}
            </Link>
          ))}
        </div>
        <Link to={`/offre/${last.id}`} className="link small">
          {t("Lire la dernière édition")}
        </Link>
      </div>
    </li>
  );
}

export function CalendarView() {
  const query = useQuery({
    queryKey: ["constellation-calendar"],
    queryFn: () => api.get<CalendarData>("/constellation/calendar"),
    staleTime: 300_000,
  });
  const months = useMemo(() => {
    const groups = new Map<string, RecurringCall[]>();
    for (const item of query.data?.series ?? []) {
      const key = monthKey(item.expected_at);
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()];
  }, [query.data]);

  if (query.isLoading) {
    return (
      <div className="cst-view">
        <Skeleton height={60} />
        <Skeleton height={180} />
      </div>
    );
  }
  if (query.isError || !query.data) {
    return <EmptyState title={t("Calendrier indisponible")}>{errorMessage(query.error)}</EmptyState>;
  }
  const data = query.data;

  return (
    <div className="cst-view">
      <SectionHead title={t("Les appels qui reviennent")}>
        {t(
          "Beaucoup d'émetteurs publient le même type d'appel à date fixe. L'agent les repère pour que tu prépares ton dossier avant l'ouverture.",
        )}
      </SectionHead>
      <p className="memory-note small">
        <History aria-hidden />
        {t("Mémoire de l'agent : {n} jours d'appels. Plus elle est longue, plus les prévisions sont fiables.", {
          n: data.history_days,
        })}
      </p>

      {months.length > 0 ? (
        months.map(([key, items]) => (
          <section key={key} className="month">
            <h3 className="month-title">
              <CalendarClock aria-hidden /> {monthTitle(key)}
            </h3>
            <ul className="series-list">
              {items.map((item) => (
                <SeriesItem key={`${item.issuer}-${item.editions[0]?.id}`} item={item} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <EmptyState icon={<Sparkles />} title={t("Pas encore d'appel récurrent repéré")}>
          {t(
            "Il faut qu'un même émetteur publie au moins deux fois un appel similaire. Le calendrier se remplit tout seul avec le temps.",
          )}
        </EmptyState>
      )}

      {data.recent_closed.length > 0 && (
        <section className="month">
          <SectionHead title={data.personal ? t("Clôturées récemment, et qui te correspondaient") : t("Clôturées récemment")}>
            {t("Pour ne pas les rater à la prochaine édition.")}
          </SectionHead>
          <ul className="closed-list">
            {data.recent_closed.map((o) => (
              <li key={o.id}>
                <Link to={`/offre/${o.id}`}>
                  <span className="closed-title">{o.title}</span>
                  <span className="tiny muted">
                    {o.issuer} · {t("clôturée le {date}", { date: formatDate(o.deadline) })}
                  </span>
                </Link>
                {o.score != null && <span className="galaxy-offer-score">{o.score}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
