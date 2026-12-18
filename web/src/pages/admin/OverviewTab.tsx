import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Bot, CheckCircle2, FileText, Mail, Radar, UserCheck, Users } from "lucide-react";
import { useState } from "react";
import { BarList, DailyBars } from "../../components/charts";
import { Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { formatNumber, relativeTime } from "../../lib/format";
import { useTaxonomy } from "../../lib/hooks";
import { KIND_LABELS, LOCALE_LABELS, PURPOSE_LABELS, type AdminStats } from "./types";

const PERIODS = [7, 30, 90] as const;

function pct(part: number, total: number) {
  return total ? `${Math.round((part / total) * 100)} %` : "–";
}

function sum(daily: { count: number }[]) {
  return daily.reduce((acc, d) => acc + d.count, 0);
}

export function Kpi({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  note?: string;
  tone?: "signal" | "leaf" | "ocean" | "plum" | "sun";
}) {
  return (
    <div className={`admin-kpi${tone ? ` tone-${tone}` : ""}`}>
      <span className="admin-kpi-icon">{icon}</span>
      <strong className="tnum">{typeof value === "number" ? formatNumber(value) : value}</strong>
      <span className="admin-kpi-label">{label}</span>
      {note && <span className="admin-kpi-note">{note}</span>}
    </div>
  );
}

export function OverviewTab({
  goTo,
}: {
  onOpenUser: (id: string) => void;
  goTo: (tab: "comptes" | "activite" | "agent" | "emplois" | "finances" | "couts-ia") => void;
}) {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const { labels } = useTaxonomy();
  const query = useQuery({
    queryKey: ["admin", "stats", days],
    queryFn: () => api.get<AdminStats>("/admin/stats", { days }),
    refetchInterval: 60_000,
  });
  const s = query.data;
  if (!s) return <Skeleton height={520} radius={24} />;

  const { users, opportunities, engagement, agent, money } = s;
  const st = engagement.by_status;
  const engagedCount = ["interested", "preparing", "submitted", "won", "lost"].reduce((n, k) => n + (st[k] ?? 0), 0);
  const prepared = ["preparing", "submitted", "won", "lost"].reduce((n, k) => n + (st[k] ?? 0), 0);
  const sent = ["submitted", "won", "lost"].reduce((n, k) => n + (st[k] ?? 0), 0);
  const funnel = [
    { label: "Offres proposées aux comptes", value: engagement.matches },
    { label: "Envoyées par e-mail", value: engagement.notified },
    { label: "Ouvertes sur le site", value: engagement.seen },
    { label: "Suivies (Intéressé et plus)", value: engagedCount },
    { label: "Réponse en préparation", value: prepared },
    { label: "Dossier envoyé", value: sent },
    { label: "Gagnées", value: st.won ?? 0 },
  ];

  const kindItems = Object.entries(users.by_kind)
    .map(([k, v]) => ({ label: KIND_LABELS[k] ?? k, value: v }))
    .sort((a, b) => b.value - a.value);
  const localeItems = Object.entries(users.by_locale)
    .map(([k, v]) => ({ label: LOCALE_LABELS[k] ?? k, value: v }))
    .sort((a, b) => b.value - a.value);
  const orgItems = Object.entries(users.by_org_type)
    .map(([k, v]) => ({ label: labels.org[k] ?? k, value: v }))
    .sort((a, b) => b.value - a.value);
  const kindOpp = Object.entries(opportunities.by_kind)
    .map(([k, v]) => ({ label: labels.kind[k] ?? k, value: v }))
    .sort((a, b) => b.value - a.value);
  const liked = engagement.feedback.relevant ?? 0;
  const disliked = engagement.feedback.not_relevant ?? 0;

  return (
    <div className="admin-overview">
      <div className="admin-toolbar">
        <p className="small muted">
          Chiffres en direct, actualisés chaque minute. Dernière veille : {relativeTime(agent.last_run_at)}.
        </p>
        <div className="segmented" role="group" aria-label="Période">
          {PERIODS.map((p) => (
            <button key={p} type="button" aria-pressed={days === p} onClick={() => setDays(p)}>
              {p} j
            </button>
          ))}
        </div>
      </div>

      <div className="admin-kpis">
        <Kpi icon={<Users />} label="Comptes" value={users.total} note={`+${users.new_7d} cette semaine`} tone="signal" />
        <Kpi
          icon={<UserCheck />}
          label="Actifs sur 7 jours"
          value={users.active_7d}
          note={`${pct(users.active_7d, users.total)} des comptes · ${users.active_today} aujourd'hui`}
          tone="ocean"
        />
        <Kpi
          icon={<CheckCircle2 />}
          label="Adresses confirmées"
          value={users.verified}
          note={`${pct(users.verified, users.total)} · ${users.alerts_on} reçoivent les alertes`}
          tone="leaf"
        />
        <Kpi
          icon={<Radar />}
          label="Offres ouvertes"
          value={opportunities.open}
          note={`+${opportunities.new_7d} collectées cette semaine`}
          tone="sun"
        />
        <Kpi
          icon={<FileText />}
          label="Comptes qui suivent une offre"
          value={engagement.engaged_users}
          note={`${engagement.preparations} préparations · ${engagement.vault_documents} pièces au coffre`}
          tone="plum"
        />
        <Kpi
          icon={<Mail />}
          label={`E-mails envoyés (${days} j)`}
          value={agent.emails + agent.reminders}
          note={`${agent.emails} résumés · ${agent.reminders} rappels`}
        />
      </div>

      <div className="admin-grid-2">
        <section className="card card-pad">
          <div className="admin-card-head">
            <h2 className="card-title">Inscriptions</h2>
            <button type="button" className="link small" onClick={() => goTo("comptes")}>
              Voir les comptes <ArrowUpRight aria-hidden />
            </button>
          </div>
          <p className="admin-big tnum">
            {formatNumber(sum(users.signups))} <span className="muted small">sur {days} jours</span>
          </p>
          <DailyBars data={users.signups} label="Inscriptions par jour" />
        </section>
        <section className="card card-pad">
          <div className="admin-card-head">
            <h2 className="card-title">Offres collectées</h2>
            <button type="button" className="link small" onClick={() => goTo("agent")}>
              Voir les sources <ArrowUpRight aria-hidden />
            </button>
          </div>
          <p className="admin-big tnum">
            {formatNumber(sum(opportunities.collected))} <span className="muted small">sur {days} jours</span>
          </p>
          <DailyBars data={opportunities.collected} color="#2457c5" label="Offres collectées par jour" />
        </section>
      </div>

      <div className="admin-grid-3">
        <section className="card card-pad">
          <h2 className="card-title">Du radar au dossier envoyé</h2>
          <p className="small muted admin-card-lead">Ce que les comptes font des offres que l'agent leur propose.</p>
          <BarList items={funnel} max={Math.max(1, engagement.matches)} />
        </section>
        <section className="card card-pad">
          <h2 className="card-title">Qui utilise Arah!</h2>
          <p className="small muted admin-card-lead">
            {users.with_profile} profils remplis sur {users.total} comptes · {users.google} via Google.
          </p>
          <BarList items={kindItems} />
          {orgItems.length > 0 && (
            <>
              <h3 className="admin-subtitle">Types de structures</h3>
              <BarList items={orgItems} />
            </>
          )}
        </section>
        <section className="card card-pad">
          <h2 className="card-title">Langues et alertes</h2>
          <p className="small muted admin-card-lead">Langue choisie sur le site, reprise pour les e-mails.</p>
          <BarList items={localeItems} />
          <h3 className="admin-subtitle">Avis sur les offres proposées</h3>
          <div className="admin-feedback">
            <div>
              <strong className="tnum">{liked}</strong>
              <span>Pertinent</span>
            </div>
            <div className="admin-feedback-bar" aria-hidden>
              <span style={{ width: `${liked + disliked ? (liked / (liked + disliked)) * 100 : 50}%` }} />
            </div>
            <div>
              <strong className="tnum">{disliked}</strong>
              <span>Pas pour moi</span>
            </div>
          </div>
        </section>
      </div>

      <div className="admin-grid-3">
        <section className="card card-pad">
          <h2 className="card-title">Offres ouvertes par type</h2>
          <BarList items={kindOpp} />
        </section>
        <section className="card card-pad">
          <h2 className="card-title">Sources les plus productives</h2>
          <p className="small muted admin-card-lead">Offres ajoutées sur {days} jours.</p>
          {opportunities.by_source.length ? (
            <BarList items={opportunities.by_source.slice(0, 8).map((x) => ({ label: x.name, value: x.count }))} />
          ) : (
            <p className="small muted">Aucune offre ajoutée sur la période.</p>
          )}
        </section>
        <section className="card card-pad">
          <div className="admin-card-head">
            <h2 className="card-title">Agent et budget</h2>
            <Bot aria-hidden className="muted" />
          </div>
          <dl className="admin-facts">
            <div>
              <dt>Veilles et rappels lancés</dt>
              <dd className="tnum">
                {agent.runs}
                {agent.failed_runs > 0 && <span className="badge badge-signal">{agent.failed_runs} en échec</span>}
              </dd>
            </div>
            <div>
              <dt>Appels à l'IA</dt>
              <dd className="tnum">{formatNumber(agent.llm_calls)}</dd>
            </div>
            <div>
              <dt>Coût de l'IA</dt>
              <dd className="tnum">{agent.llm_cost_usd.toFixed(2)} $</dd>
            </div>
            <div>
              <dt>Dons reçus (total)</dt>
              <dd className="tnum">
                {formatNumber(money.donations_paid_xof)} F · {money.donations_count} don{money.donations_count > 1 ? "s" : ""}
              </dd>
            </div>
            <div>
              <dt>Offres d'emploi à valider</dt>
              <dd className="tnum">
                {money.pending_jobs > 0 ? (
                  <button type="button" className="link" onClick={() => goTo("emplois")}>
                    {money.pending_jobs} en attente
                  </button>
                ) : (
                  0
                )}
              </dd>
            </div>
          </dl>
          {agent.llm_by_purpose.length > 0 && (
            <>
              <h3 className="admin-subtitle">
                Coût de l'IA par usage{" "}
                <button type="button" className="link small" onClick={() => goTo("couts-ia")}>
                  voir le détail
                </button>
              </h3>
              <BarList
                items={agent.llm_by_purpose.map((p) => ({
                  label: PURPOSE_LABELS[p.purpose] ?? p.purpose,
                  value: p.cost_usd,
                  note: ` · ${p.calls} appels`,
                }))}
                format={(v) => `${v.toFixed(3)} $`}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
