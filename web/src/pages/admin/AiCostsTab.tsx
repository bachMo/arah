import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Coins, Cpu, Gauge, Receipt } from "lucide-react";
import { useState } from "react";
import { BarList, DailyBars } from "../../components/charts";
import { Pagination, Select, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { formatDate, formatNumber } from "../../lib/format";
import { Kpi } from "./OverviewTab";
import { PURPOSE_LABELS, type LlmCosts } from "./types";

const PERIODS = [7, 30, 90] as const;
const PAGE = 50;

const usd = (v: number) => (v >= 0.01 ? `${v.toFixed(2)} $` : `${v.toFixed(4)} $`);
const fcfa = (v: number) => `${formatNumber(Math.round(v))} F`;
const purposeLabel = (p: string) => PURPOSE_LABELS[p] ?? p;

export function AiCostsTab({ onOpenUser }: { onOpenUser: (id: string) => void }) {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [purpose, setPurpose] = useState("");
  const [model, setModel] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin", "llm-costs", days, purpose, model, status, page],
    queryFn: () =>
      api.get<LlmCosts>("/admin/llm-costs", {
        days,
        purpose,
        model,
        status,
        limit: PAGE,
        offset: (page - 1) * PAGE,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const d = query.data;
  // Les listes de filtres viennent de la période entière, sans filtre, pour ne pas se vider.
  const options = useQuery({
    queryKey: ["admin", "llm-costs", "options", days],
    queryFn: () => api.get<LlmCosts>("/admin/llm-costs", { days, limit: 1 }),
  });
  if (!d) return <Skeleton height={520} radius={24} />;
  const pages = Math.max(1, Math.ceil(d.filtered_calls / PAGE));
  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const { totals } = d;

  return (
    <div className="admin-overview">
      <div className="admin-toolbar">
        <p className="small muted">
          Chaque appel à l'IA est enregistré avec le coût réel renvoyé par le fournisseur. Taux appliqué : 1 $ ={" "}
          {formatNumber(d.usd_to_xof)} F.
        </p>
        <div className="segmented" role="group" aria-label="Période">
          {PERIODS.map((p) => (
            <button key={p} type="button" aria-pressed={days === p} onClick={() => reset(() => setDays(p))}>
              {p} j
            </button>
          ))}
        </div>
      </div>

      <div className="admin-kpis">
        <Kpi
          icon={<Coins />}
          label={`Coût sur ${days} jours`}
          value={fcfa(totals.cost_xof)}
          note={usd(totals.cost_usd)}
          tone="signal"
        />
        <Kpi icon={<Receipt />} label="Ce mois-ci" value={fcfa(d.month.cost_xof)} note={usd(d.month.cost_usd)} tone="sun" />
        <Kpi
          icon={<Cpu />}
          label="Appels à l'IA"
          value={totals.calls}
          note={`${formatNumber(totals.tokens_in + totals.tokens_out)} tokens`}
          tone="ocean"
        />
        <Kpi
          icon={<Gauge />}
          label="Coût moyen d'un appel"
          value={usd(totals.avg_cost_usd)}
          note={`${formatNumber(totals.avg_ms)} ms en moyenne`}
          tone="leaf"
        />
        <Kpi
          icon={<AlertTriangle />}
          label="Appels en échec"
          value={totals.failed}
          note={totals.estimated ? `${totals.estimated} coût${totals.estimated > 1 ? "s" : ""} estimé${totals.estimated > 1 ? "s" : ""}` : "tous les coûts sont réels"}
          tone="plum"
        />
      </div>

      <div className="admin-grid-2">
        <section className="card card-pad">
          <div className="admin-card-head">
            <h2 className="card-title">Coût par jour</h2>
          </div>
          <DailyBars
            data={d.daily.map((x) => ({ day: x.day, count: x.cost_xof }))}
            label="Coût de l'IA par jour, en francs CFA"
          />
        </section>
        <section className="card card-pad">
          <div className="admin-card-head">
            <h2 className="card-title">Ce qui coûte le plus</h2>
          </div>
          {d.by_purpose.length ? (
            <BarList
              items={d.by_purpose.map((p) => ({
                label: purposeLabel(p.purpose),
                value: p.cost_xof,
                note: ` · ${formatNumber(p.calls)} appels`,
              }))}
              format={fcfa}
            />
          ) : (
            <p className="small muted">Aucun appel sur la période.</p>
          )}
          {d.by_model.length > 0 && (
            <>
              <h3 className="admin-subtitle">Par modèle</h3>
              <BarList
                items={d.by_model.map((m) => ({ label: m.model, value: m.cost_xof, note: ` · ${formatNumber(m.calls)} appels` }))}
                format={fcfa}
              />
            </>
          )}
        </section>
      </div>

      <section className="card card-pad" style={{ marginTop: 20 }}>
        <div className="admin-card-head">
          <h2 className="card-title">Appel par appel</h2>
        </div>
        <div className="admin-filters admin-filters-3">
          <Select value={purpose} onChange={(e) => reset(() => setPurpose(e.target.value))} aria-label="Filtrer par opération">
            <option value="">Toutes les opérations</option>
            {(options.data?.by_purpose ?? d.by_purpose).map((p) => (
              <option key={p.purpose} value={p.purpose}>
                {purposeLabel(p.purpose)}
              </option>
            ))}
          </Select>
          <Select value={model} onChange={(e) => reset(() => setModel(e.target.value))} aria-label="Filtrer par modèle">
            <option value="">Tous les modèles</option>
            {(options.data?.by_model ?? d.by_model).map((m) => (
              <option key={m.model} value={m.model}>
                {m.model}
              </option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => reset(() => setStatus(e.target.value))} aria-label="Filtrer par état">
            <option value="all">Tous les appels</option>
            <option value="ok">Réussis</option>
            <option value="failed">En échec</option>
            <option value="estimated">Coût estimé</option>
          </Select>
        </div>
        <p className="small muted admin-count">
          {formatNumber(d.filtered_calls)} appel{d.filtered_calls > 1 ? "s" : ""}
          {query.isFetching ? " · mise à jour…" : ""}
        </p>
        {d.calls.length === 0 ? (
          <p className="muted admin-empty">Aucun appel ne correspond à ces critères.</p>
        ) : (
          <div className="table-wrap">
            <table className="table admin-table ai-calls">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Opération</th>
                  <th>Modèle</th>
                  <th className="num">Tokens</th>
                  <th className="num">Coût</th>
                  <th className="num">Durée</th>
                  <th>Compte</th>
                </tr>
              </thead>
              <tbody>
                {d.calls.map((c) => (
                  <tr key={c.id} className={c.ok ? undefined : "is-failed"}>
                    <td className="nowrap" data-label="Date">
                      {formatDate(c.created_at, { month: "short", year: undefined, hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td>
                      <strong>{purposeLabel(c.purpose)}</strong>
                      {!c.ok && <span className="badge badge-signal">Échec</span>}
                      {c.cost_estimated && <span className="badge badge-sun">Estimé</span>}
                      {c.error && <span className="tiny muted ai-error">{c.error}</span>}
                    </td>
                    <td className="cell-wrap" data-label="Modèle">
                      <span className="small">{c.model}</span>
                      {c.generation_id && (
                        <span className="tiny muted mono" title="Identifiant chez le fournisseur">
                          {c.generation_id}
                        </span>
                      )}
                    </td>
                    <td className="num tnum" data-label="Tokens">
                      {formatNumber(c.tokens_in)} / {formatNumber(c.tokens_out)}
                    </td>
                    <td className="num tnum nowrap" data-label="Coût">
                      <strong>{usd(c.cost_usd)}</strong>
                      <span className="tiny muted"> · {fcfa(c.cost_xof)}</span>
                    </td>
                    <td className="num tnum" data-label="Durée">
                      {(c.duration_ms / 1000).toFixed(1)} s
                    </td>
                    <td className="cell-wrap" data-label="Compte">
                      {c.user_id ? (
                        <button type="button" className="link small" onClick={() => onOpenUser(c.user_id!)}>
                          {c.user_email ?? "Compte supprimé"}
                        </button>
                      ) : (
                        <span className="small muted">{c.run_id ? "Veille automatique" : "Système"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={pages} onChange={setPage} />
      </section>
    </div>
  );
}
