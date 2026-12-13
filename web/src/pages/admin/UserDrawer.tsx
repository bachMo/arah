import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CheckCircle2,
  ExternalLink,
  Mail,
  RotateCcw,
  Shield,
  ShieldOff,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Input, Skeleton } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { formatDate, formatNumber, formatXof, initials, relativeTime } from "../../lib/format";
import { useTaxonomy } from "../../lib/hooks";
import { useToast } from "../../lib/toast";
import { KIND_LABELS, LOCALE_LABELS, STATUS_LABELS, type AdminUserDetail } from "./types";
import { UserBadges } from "./UsersTab";

const STATUS_TONE: Record<string, string> = {
  interested: "badge-ocean",
  preparing: "badge-plum",
  submitted: "badge-sun",
  won: "badge-leaf",
  lost: "badge-outline",
  ignored: "badge-outline",
  new: "badge-outline",
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Chips({ items, map }: { items: string[]; map?: Record<string, string> }) {
  if (!items.length) return <span className="muted">–</span>;
  return (
    <span className="admin-chips">
      {items.map((i) => (
        <span key={i} className="chip-static">
          {map?.[i] ?? i}
        </span>
      ))}
    </span>
  );
}

export default function UserDrawer({ userId, onClose }: { userId: string; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const { labels } = useTaxonomy();
  const panel = useRef<HTMLDivElement>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState("");
  const query = useQuery({
    queryKey: ["admin", "user", userId],
    queryFn: () => api.get<AdminUserDetail>(`/admin/users/${userId}`),
  });
  const u = query.data;
  const isMe = me?.id === userId;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    panel.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin"] });
  };
  const patch = useMutation({
    mutationFn: (body: Partial<Pick<AdminUserDetail, "is_verified" | "is_admin" | "is_active">>) =>
      api.patch<{ detail: string }>(`/admin/users/${userId}`, body),
    onSuccess: (r) => {
      toast.show(r.detail);
      refresh();
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });
  const resend = useMutation({
    mutationFn: () => api.post<{ detail: string }>(`/admin/users/${userId}/resend-verification`),
    onSuccess: (r) => toast.show(r.detail),
    onError: (e) => toast.show(errorMessage(e), "error"),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/admin/users/${userId}`),
    onSuccess: () => {
      toast.show("Compte supprimé");
      refresh();
      onClose();
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  const p = u?.profile_detail;
  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        ref={panel}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        tabIndex={-1}
      >
        <header className="drawer-head">
          {u ? (
            <div className="admin-user-cell">
              <span className="admin-avatar admin-avatar-lg" aria-hidden>
                {initials(u.full_name, u.email)}
              </span>
              <div>
                <h2 id="drawer-title">{u.full_name || u.email.split("@")[0]}</h2>
                <a className="small link" href={`mailto:${u.email}`}>
                  {u.email}
                </a>
                <UserBadges user={u} />
              </div>
            </div>
          ) : (
            <h2 id="drawer-title">Compte</h2>
          )}
          <button type="button" className="icon-btn" aria-label="Fermer" onClick={onClose}>
            <X />
          </button>
        </header>

        {!u ? (
          <div className="drawer-body">
            {query.isError ? <p className="muted">{errorMessage(query.error)}</p> : <Skeleton height={360} radius={16} />}
          </div>
        ) : (
          <div className="drawer-body">
            <div className="drawer-actions">
              {!u.is_verified && (
                <>
                  <Button size="sm" variant="ghost" icon={<Mail />} loading={resend.isPending} onClick={() => resend.mutate()}>
                    Renvoyer la confirmation
                  </Button>
                  <Button size="sm" variant="ghost" icon={<CheckCircle2 />} onClick={() => patch.mutate({ is_verified: true })}>
                    Confirmer l'adresse
                  </Button>
                </>
              )}
              {!isMe && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={u.is_admin ? <ShieldOff /> : <Shield />}
                    onClick={() => patch.mutate({ is_admin: !u.is_admin })}
                  >
                    {u.is_admin ? "Retirer l'accès admin" : "Donner l'accès admin"}
                  </Button>
                  <Button
                    size="sm"
                    variant={u.is_active ? "ghost" : "soft"}
                    icon={u.is_active ? <Ban /> : <RotateCcw />}
                    onClick={() => patch.mutate({ is_active: !u.is_active })}
                  >
                    {u.is_active ? "Suspendre" : "Réactiver"}
                  </Button>
                  <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => setConfirmDelete((v) => !v)}>
                    Supprimer
                  </Button>
                </>
              )}
            </div>
            {confirmDelete && (
              <div className="drawer-danger">
                <p className="small">
                  Le compte, son profil, ses offres suivies, ses préparations et son coffre seront supprimés
                  définitivement. Tape l'adresse <strong>{u.email}</strong> pour confirmer.
                </p>
                <div className="row">
                  <Input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Adresse à confirmer" />
                  <Button
                    variant="danger"
                    disabled={typed.trim().toLowerCase() !== u.email}
                    loading={remove.isPending}
                    onClick={() => remove.mutate()}
                  >
                    Supprimer définitivement
                  </Button>
                </div>
              </div>
            )}

            <div className="drawer-stats">
              {[
                ["Proposées", u.matches],
                ["Suivies", u.engaged],
                ["Préparations", u.preparations],
                ["Pièces au coffre", u.documents],
              ].map(([label, value]) => (
                <div key={label as string}>
                  <strong className="tnum">{formatNumber(value as number)}</strong>
                  <span>{label}</span>
                </div>
              ))}
            </div>

            <section className="drawer-section">
              <h3>Compte</h3>
              <dl className="admin-facts">
                <Fact label="Inscrit">
                  {formatDate(u.created_at)} · {relativeTime(u.created_at)}
                </Fact>
                <Fact label="Dernière connexion">{relativeTime(u.last_login_at)}</Fact>
                <Fact label="Connexion">
                  {u.auth === "google" ? "Google" : u.auth === "both" ? "Google et mot de passe" : "Mot de passe"}
                </Fact>
                <Fact label="Langue">{LOCALE_LABELS[u.locale] ?? u.locale}</Fact>
                <Fact label="Alertes">
                  {!u.alert_email || u.alert_frequency === "off"
                    ? "Coupées"
                    : `${u.alert_frequency === "daily" ? "Chaque jour" : "Chaque semaine"} · score ≥ ${u.alert_min_score}`}
                </Fact>
                <Fact label="Dernier résumé envoyé">{relativeTime(u.last_digest_at)}</Fact>
                <Fact label="Rappels de dates limites">{u.reminders_enabled ? "Activés" : "Coupés"}</Fact>
                <Fact label="Avis donnés">
                  {u.liked} pertinent · {u.disliked} pas pour moi
                </Fact>
                <Fact label="Usage de l'IA">
                  {u.llm_calls} appels · {u.llm_cost_usd.toFixed(3)} $
                </Fact>
              </dl>
            </section>

            <section className="drawer-section">
              <h3>Profil</h3>
              {!p ? (
                <p className="small muted">Ce compte n'a pas encore rempli son profil.</p>
              ) : (
                <dl className="admin-facts">
                  <Fact label="Type">
                    {KIND_LABELS[p.kind] ?? p.kind}
                    {p.kind === "organization" && p.org_type ? ` · ${labels.org[p.org_type] ?? p.org_type}` : ""}
                  </Fact>
                  {p.name && <Fact label={p.kind === "candidate" ? "Nom" : "Structure"}>{p.name}</Fact>}
                  {p.job_title && <Fact label="Poste recherché">{p.job_title}</Fact>}
                  <Fact label="Secteurs">
                    <Chips items={p.sectors} map={labels.sector} />
                  </Fact>
                  <Fact label="Pays">
                    <Chips items={p.countries} map={labels.country} />
                  </Fact>
                  {p.skills.length > 0 && (
                    <Fact label="Compétences">
                      <Chips items={p.skills} />
                    </Fact>
                  )}
                  {p.keywords_include.length > 0 && (
                    <Fact label="Mots-clés suivis">
                      <Chips items={p.keywords_include} />
                    </Fact>
                  )}
                  {p.opportunity_kinds.length > 0 && (
                    <Fact label="Types d'offres">
                      <Chips items={p.opportunity_kinds} map={labels.kind} />
                    </Fact>
                  )}
                  {(p.budget_min || p.budget_max) && (
                    <Fact label="Budget">
                      {formatXof(p.budget_min)} – {formatXof(p.budget_max)}
                    </Fact>
                  )}
                  {p.description && (
                    <Fact label="Présentation">
                      <span className="drawer-quote">{p.description}</span>
                    </Fact>
                  )}
                  <Fact label="Profil mis à jour">{relativeTime(p.updated_at)}</Fact>
                </dl>
              )}
            </section>

            <section className="drawer-section">
              <h3>Offres proposées et suivies</h3>
              {u.matches_list.length === 0 ? (
                <p className="small muted">Aucune offre proposée pour l'instant.</p>
              ) : (
                <ul className="drawer-list">
                  {u.matches_list.slice(0, 25).map((m) => (
                    <li key={m.id}>
                      <span className={`score-pill tnum score-${m.score >= 75 ? "high" : m.score >= 55 ? "mid" : "low"}`}>{m.score}</span>
                      <div>
                        <Link to={`/offre/${m.opportunity_id}`} className="drawer-link" onClick={onClose}>
                          {m.title}
                        </Link>
                        <div className="tiny muted">
                          {m.issuer || labels.kind[m.kind] || m.kind} · {relativeTime(m.updated_at)}
                          {m.notified_at ? " · envoyée par e-mail" : ""}
                          {m.feedback === "relevant" ? " · 👍" : m.feedback === "not_relevant" ? " · 👎" : ""}
                        </div>
                      </div>
                      <span className={`badge ${STATUS_TONE[m.status] ?? "badge-outline"}`}>{STATUS_LABELS[m.status] ?? m.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {u.preparations_list.length > 0 && (
              <section className="drawer-section">
                <h3>Préparations</h3>
                <ul className="drawer-list">
                  {u.preparations_list.map((prep) => (
                    <li key={prep.opportunity_id}>
                      <div>
                        <Link to={`/offre/${prep.opportunity_id}`} className="drawer-link" onClick={onClose}>
                          {prep.title}
                        </Link>
                        <div className="tiny muted">
                          {prep.method || "–"} · mise à jour {relativeTime(prep.updated_at)}
                        </div>
                      </div>
                      {prep.validated_at && <span className="badge badge-leaf">Validée</span>}
                    </li>
                  ))}
                </ul>
                <p className="tiny muted">Le contenu des lettres reste privé : seul le titre de l'offre est visible ici.</p>
              </section>
            )}

            {u.documents_list.length > 0 && (
              <section className="drawer-section">
                <h3>Coffre</h3>
                <ul className="drawer-list">
                  {u.documents_list.map((d, i) => (
                    <li key={i}>
                      <div>
                        <strong className="small">{d.label || labels.doc[d.doc_type] || d.doc_type}</strong>
                        <div className="tiny muted">{d.expires_on ? `expire le ${formatDate(d.expires_on)}` : "sans date d'expiration"}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {u.submissions_list.length > 0 && (
              <section className="drawer-section">
                <h3>Offres d'emploi publiées</h3>
                <ul className="drawer-list">
                  {u.submissions_list.map((s) => (
                    <li key={s.id}>
                      <div>
                        <strong className="small">{s.title}</strong>
                        <div className="tiny muted">
                          {s.company} · {relativeTime(s.created_at)}
                        </div>
                      </div>
                      <span className="badge badge-outline">{s.status}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {u.notifications_list.length > 0 && (
              <section className="drawer-section">
                <h3>Rappels envoyés</h3>
                <ul className="drawer-list compact">
                  {u.notifications_list.map((n, i) => (
                    <li key={i}>
                      <span className="small">{n.kind.replace("deadline-J", "Date limite J-").replace("vault-J", "Coffre J-")}</span>
                      <span className="tiny muted">
                        {n.channel} · {relativeTime(n.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <p className="tiny muted drawer-foot">
              <ExternalLink aria-hidden /> Identifiant du compte : <code>{u.id}</code>
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
