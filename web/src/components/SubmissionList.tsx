import { CheckCircle2, Clock3, Users, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate, plural } from "../lib/format";
import { useTaxonomy } from "../lib/hooks";
import type { JobSubmission } from "../lib/types";
import { t } from "../i18n";

const STATUS: Record<JobSubmission["status"], { label: string; icon: typeof Clock3; tone: string }> = {
  pending: { label: "En attente de validation", icon: Clock3, tone: "badge-sun" },
  approved: { label: "En ligne", icon: CheckCircle2, tone: "badge-leaf" },
  rejected: { label: "Non publiée", icon: XCircle, tone: "badge-signal" },
};

/** Offres proposées par un recruteur, avec leur statut et le nombre de candidats à qui elles ont été proposées. */
export function SubmissionList({ items }: { items: JobSubmission[] }) {
  const { labels } = useTaxonomy();
  return (
    <ul className="submission-list">
      {items.map((s) => {
        const status = STATUS[s.status];
        const Icon = status.icon;
        return (
          <li key={s.id} className="card submission-item">
            <div>
              <strong>{s.title}</strong>
              <span className="small muted">
                {t("{company} · {v} · proposée le {date}", {
                  company: s.company,
                  v: labels.contract[s.contract_type] ?? s.contract_type,
                  date: formatDate(s.created_at),
                })}
              </span>
              {s.status === "approved" && (
                <span className="small submission-reach">
                  <Users />{" "}
                  {t("Proposée à {plural}", {
                    plural: plural(s.candidates, "candidat"),
                  })}
                </span>
              )}
              {s.status === "rejected" && s.review_note && (
                <span className="small">
                  {t("Motif : {review_note}", {
                    review_note: s.review_note,
                  })}
                </span>
              )}
            </div>
            <div className="submission-side">
              <span className={`badge ${status.tone}`}>
                <Icon />
                {t(status.label)}
              </span>
              {s.opportunity_id && (
                <Link className="link small" to={`/offre/${s.opportunity_id}`}>
                  {t("Voir l'offre")}
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
