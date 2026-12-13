import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Download, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Input, Pagination, Select, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { formatNumber, initials, relativeTime } from "../../lib/format";
import { useDebounced } from "../../lib/hooks";
import { KIND_LABELS, type AdminUser, type UserList } from "./types";

const STATES = [
  ["all", "Tous les comptes"],
  ["verified", "Adresse confirmée"],
  ["unverified", "Adresse non confirmée"],
  ["no_profile", "Sans profil"],
  ["inactive", "Inactifs depuis 30 jours"],
  ["suspended", "Suspendus"],
  ["admin", "Administrateurs"],
] as const;

const KINDS = [
  ["all", "Tous les profils"],
  ["organization", "Organisations"],
  ["candidate", "Candidats"],
  ["recruiter", "Recruteurs"],
  ["none", "Sans profil"],
] as const;

const SORTS = [
  ["created", "Inscription la plus récente"],
  ["last_login", "Connexion la plus récente"],
  ["engagement", "Les plus engagés"],
  ["email", "Adresse (A → Z)"],
] as const;

export function UserBadges({ user }: { user: Pick<AdminUser, "is_admin" | "is_active" | "is_verified" | "auth"> }) {
  return (
    <span className="admin-badges">
      {user.is_admin && <span className="badge badge-ink">Admin</span>}
      {!user.is_active && <span className="badge badge-signal">Suspendu</span>}
      {!user.is_verified && <span className="badge badge-sun">Non confirmé</span>}
      {user.auth !== "password" && <span className="badge badge-outline">Google</span>}
    </span>
  );
}

export function UsersTab({ onOpenUser }: { onOpenUser: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState<string>("all");
  const [kind, setKind] = useState<string>("all");
  const [sort, setSort] = useState<string>("created");
  const [page, setPage] = useState(1);
  const search = useDebounced(q, 300);
  useEffect(() => setPage(1), [search, state, kind, sort]);

  const query = useQuery({
    queryKey: ["admin", "users", search, state, kind, sort, page],
    queryFn: () =>
      api.get<UserList>("/admin/users", {
        q: search,
        state,
        kind,
        sort,
        order: sort === "email" ? "asc" : "desc",
        page,
        page_size: 25,
      }),
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <section className="card card-pad admin-users">
      <div className="admin-filters">
        <label className="admin-search">
          <Search aria-hidden />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nom, adresse e-mail, structure, poste…"
            aria-label="Rechercher un compte"
          />
        </label>
        <Select value={state} onChange={(e) => setState(e.target.value)} aria-label="Filtrer par état">
          {STATES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Filtrer par profil">
          {KINDS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Trier">
          {SORTS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <a className="btn btn-ghost" href={api.url("/admin/users.csv")} download>
          <Download aria-hidden /> Exporter (CSV)
        </a>
      </div>

      <p className="small muted admin-count">
        {data ? `${formatNumber(data.total)} compte${data.total > 1 ? "s" : ""}` : "Chargement…"}
        {query.isFetching && data ? " · mise à jour…" : ""}
      </p>

      {!data ? (
        <Skeleton height={420} radius={16} />
      ) : data.items.length === 0 ? (
        <p className="muted admin-empty">Aucun compte ne correspond à ces critères.</p>
      ) : (
        <div className="table-wrap">
          <table className="table admin-table">
            <thead>
              <tr>
                <th>Compte</th>
                <th>Profil</th>
                <th>Inscription</th>
                <th>Dernière connexion</th>
                <th className="num">Offres suivies</th>
                <th>Alertes</th>
                <th aria-label="Ouvrir" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((u) => (
                <tr
                  key={u.id}
                  className={!u.is_active ? "is-muted" : undefined}
                  tabIndex={0}
                  onClick={() => onOpenUser(u.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onOpenUser(u.id);
                  }}
                >
                  <td>
                    <div className="admin-user-cell">
                      <span className="admin-avatar" aria-hidden>
                        {initials(u.full_name, u.email)}
                      </span>
                      <div>
                        <strong>{u.full_name || u.email.split("@")[0]}</strong>
                        <div className="tiny muted cell-wrap">{u.email}</div>
                        <UserBadges user={u} />
                      </div>
                    </div>
                  </td>
                  <td className="col-profile">
                    {u.profile ? (
                      <>
                        <span className="badge badge-outline">{KIND_LABELS[u.profile.kind] ?? u.profile.kind}</span>
                        <div className="tiny muted cell-wrap">{u.profile.name || u.profile.job_title || "–"}</div>
                      </>
                    ) : (
                      <span className="tiny muted">Pas encore de profil</span>
                    )}
                  </td>
                  <td className="nowrap col-created" data-label="Inscription">
                    {relativeTime(u.created_at)}
                    <div className="tiny muted">{u.locale.toUpperCase()}</div>
                  </td>
                  <td className="nowrap" data-label="Connexion">{relativeTime(u.last_login_at)}</td>
                  <td className="num tnum" data-label="Suivies">
                    <strong>{u.engaged}</strong>
                    <span className="muted"> / {u.matches}</span>
                    {u.preparations > 0 && <div className="tiny muted">{u.preparations} prépa.</div>}
                  </td>
                  <td className="nowrap col-alerts" data-label="Alertes">
                    {!u.alert_email || u.alert_frequency === "off" ? (
                      <span className="muted">Coupées</span>
                    ) : u.alert_frequency === "daily" ? (
                      "Chaque jour"
                    ) : (
                      "Chaque semaine"
                    )}
                  </td>
                  <td className="admin-row-open">
                    <ChevronRight aria-hidden />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pages={pages} onChange={setPage} />
    </section>
  );
}
