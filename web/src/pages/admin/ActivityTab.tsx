import { useQuery } from "@tanstack/react-query";
import { Bot, Briefcase, FilePlus2, HandCoins, Heart, PenLine, ThumbsDown, ThumbsUp, UserPlus } from "lucide-react";
import { Fragment } from "react";
import { Link } from "react-router-dom";
import { Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { formatDate, formatTime, formatXof } from "../../lib/format";
import { useTaxonomy } from "../../lib/hooks";
import { STATUS_LABELS, type ActivityEvent } from "./types";

const ICONS = {
  signup: UserPlus,
  status: Heart,
  feedback: ThumbsUp,
  preparation: PenLine,
  document: FilePlus2,
  job_post: Briefcase,
  donation: HandCoins,
  run: Bot,
} as const;

function dayKey(iso: string) {
  return iso.slice(0, 10);
}

export function ActivityTab({ onOpenUser }: { onOpenUser: (id: string) => void }) {
  const { labels } = useTaxonomy();
  const query = useQuery({
    queryKey: ["admin", "activity"],
    queryFn: () => api.get<ActivityEvent[]>("/admin/activity", { limit: 150 }),
    refetchInterval: 30_000,
  });
  if (!query.data) return <Skeleton height={480} radius={24} />;
  const events = query.data;

  const who = (e: ActivityEvent) =>
    e.user ? (
      <button type="button" className="activity-user" onClick={() => onOpenUser(e.user!.id)}>
        {e.user.name || e.user.email}
      </button>
    ) : null;
  const offer = (e: ActivityEvent) =>
    e.opportunity ? (
      <Link to={`/offre/${e.opportunity.id}`} className="activity-offer">
        « {e.opportunity.title} »
      </Link>
    ) : null;

  const describe = (e: ActivityEvent) => {
    switch (e.type) {
      case "signup":
        return (
          <>
            {who(e)} a créé un compte{e.detail ? ` avec ${e.detail}` : ""}.
          </>
        );
      case "status":
        return (
          <>
            {who(e)} a passé {offer(e)} en <strong>{STATUS_LABELS[e.status ?? ""] ?? e.status}</strong>.
          </>
        );
      case "feedback":
        return (
          <>
            {who(e)} a jugé {offer(e)} <strong>{e.feedback === "relevant" ? "pertinente" : "pas pour lui ou elle"}</strong>.
          </>
        );
      case "preparation":
        return (
          <>
            {who(e)} a lancé le Rédacteur pour {offer(e)}
            {e.detail ? <span className="muted"> ({e.detail})</span> : null}.
          </>
        );
      case "document":
        return (
          <>
            {who(e)} a ajouté une pièce au coffre : {labels.doc[e.detail ?? ""] ?? e.detail}.
          </>
        );
      case "job_post":
        return (
          <>
            Offre d'emploi proposée : <strong>{e.detail}</strong> <span className="muted">({e.status})</span>.
          </>
        );
      case "donation":
        return (
          <>
            Don reçu : <strong>{formatXof(e.amount_xof ?? 0)}</strong>
            {e.detail ? ` de ${e.detail}` : ""}.
          </>
        );
      case "run": {
        const s = e.stats ?? {};
        const parts = [
          s.new_opportunities ? `${s.new_opportunities} nouvelles offres` : "",
          s.matches ? `${s.matches} correspondances` : "",
          s.emails ? `${s.emails} e-mails` : "",
          s.reminders ? `${s.reminders} rappels` : "",
        ].filter(Boolean);
        return (
          <>
            {e.detail === "rappels" ? "Rappels" : "Veille"} {e.status === "failed" ? "en échec" : "terminée"}
            {parts.length ? ` : ${parts.join(", ")}` : ""}.
          </>
        );
      }
    }
  };

  let lastDay = "";
  return (
    <section className="card card-pad">
      <div className="admin-card-head">
        <h2 className="card-title">Ce qui se passe sur Arah!</h2>
        <span className="small muted">Actualisé toutes les 30 secondes</span>
      </div>
      {events.length === 0 ? (
        <p className="muted">Pas encore d'activité.</p>
      ) : (
        <ol className="activity">
          {events.map((e, i) => {
            const day = dayKey(e.at);
            const header = day !== lastDay;
            lastDay = day;
            const Icon = e.type === "feedback" && e.feedback === "not_relevant" ? ThumbsDown : ICONS[e.type];
            return (
              <Fragment key={`${e.type}-${e.at}-${i}`}>
                {header && (
                  <li className="activity-day">{formatDate(e.at, { weekday: "long", day: "numeric", month: "long" })}</li>
                )}
                <li className={`activity-item type-${e.type}${e.status === "failed" ? " is-failed" : ""}`}>
                  <span className="activity-icon" aria-hidden>
                    <Icon />
                  </span>
                  <p>{describe(e)}</p>
                  <time className="tiny muted tnum" dateTime={e.at}>
                    {formatTime(e.at)}
                  </time>
                </li>
              </Fragment>
            );
          })}
        </ol>
      )}
    </section>
  );
}
