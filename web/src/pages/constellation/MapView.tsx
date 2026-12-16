import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BellRing,
  ChevronLeft,
  ChevronRight,
  Orbit,
  Handshake,
  History,
  LocateFixed,
  Minus,
  Pause,
  Play,
  Plus,
  Rocket,
  Search,
  Star,
  ThumbsDown,
  Undo2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Constellation3D, galaxyColor, type MapCommands } from "../../components/Constellation3D";
import { ScoreRing } from "../../components/Opportunity";
import { Button, ButtonLink, EmptyState, Toggle } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { deadlineLabel } from "../../lib/format";
import { useMediaQuery, useTaxonomy } from "../../lib/hooks";
import { useToast } from "../../lib/toast";
import type { ConstellationData, Galaxy, GalaxyWatch, StarNode } from "../../lib/types";
import { t } from "../../i18n";
import { usePersonal, useWatches, watchFor } from "./shared";

type Triage = "priority" | "dismiss";

/** Carte à plat pour les petits écrans : mêmes couleurs, mêmes galaxies cliquables. */
function FlatMap({
  data,
  active,
  onStar,
  onGalaxy,
  dimmed,
}: {
  data: ConstellationData;
  active: number | null;
  onStar: (n: StarNode) => void;
  onGalaxy: (id: number) => void;
  dimmed: (n: StarNode) => boolean;
}) {
  const extent = Math.max(1, ...data.nodes.map((n) => Math.max(Math.abs(n.x), Math.abs(n.y))));
  const px = (v: number) => (v / extent) * 100;
  return (
    <svg className="cst-flat" viewBox="-115 -115 230 230" role="img" aria-label={t("Carte des offres")}>
      {[35, 70, 105].map((r) => (
        <circle key={r} r={r} className="flat-ring" />
      ))}
      {data.nodes.map((n) => (
        <circle
          key={n.id}
          cx={px(n.x)}
          cy={-px(n.y)}
          r={n.past ? 2 : 2.4 + n.size * 3}
          fill={n.past ? "#c9bfae" : galaxyColor(n.cluster)}
          opacity={dimmed(n) ? 0.12 : n.past ? 0.5 : 0.9}
          onClick={() => onStar(n)}
        />
      ))}
      <circle r="4" className="flat-me" />
      {data.clusters.map((c) => (
        <g
          key={c.id}
          className={clsx("flat-label", active === c.id && "is-active")}
          transform={`translate(${px(c.x)} ${-px(c.y) - 9})`}
          onClick={() => onGalaxy(c.id)}
        >
          <text textAnchor="middle" style={{ fill: galaxyColor(c.id) }}>
            {t(c.label).length > 18 ? `${t(c.label).slice(0, 17)}…` : t(c.label)}
          </text>
        </g>
      ))}
    </svg>
  );
}

function GalaxyCard({
  galaxy,
  personal,
  watched,
  onOpen,
}: {
  galaxy: Galaxy;
  personal: boolean;
  watched: boolean;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="galaxy-card" onClick={onOpen} style={{ ["--galaxy" as string]: galaxyColor(galaxy.id) }}>
      <span className="galaxy-dot" aria-hidden />
      <span className="galaxy-card-body">
        <span className="galaxy-card-title">
          {t(galaxy.label)}
          {watched && <BellRing className="galaxy-watched" aria-label={t("Suivie")} />}
        </span>
        <span className="galaxy-card-meta">
          {t("{n} offres ouvertes", { n: galaxy.size })}
          {personal && galaxy.in_radar ? ` · ${t("{n} dans ton radar", { n: galaxy.in_radar })}` : ""}
        </span>
        {galaxy.terms && galaxy.terms.length > 0 && (
          <span className="galaxy-terms">
            {galaxy.terms.slice(0, 3).map((term) => (
              <span key={term}>{term}</span>
            ))}
          </span>
        )}
      </span>
      {personal && galaxy.avg_score != null && (
        <span className="galaxy-score" title={t("Score moyen avec ton profil")}>
          {galaxy.avg_score}
        </span>
      )}
      <ChevronRight className="galaxy-chevron" aria-hidden />
    </button>
  );
}

function GalaxyPanel({
  galaxy,
  nodes,
  watch,
  onBack,
  onStar,
}: {
  galaxy: Galaxy;
  nodes: StarNode[];
  watch: GalaxyWatch | null;
  onBack: () => void;
  onStar: (n: StarNode) => void;
}) {
  const { user, ready } = usePersonal();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [all, setAll] = useState(false);
  const [triaged, setTriaged] = useState<Triage | null>(null);
  const open = nodes
    .filter((n) => n.cluster === galaxy.id && !n.past)
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (a.deadline ?? "9").localeCompare(b.deadline ?? "9"));
  const shown = all ? open : open.slice(0, 6);
  const examples = [...(galaxy.members ?? []), ...(galaxy.past_members ?? [])].slice(0, 200);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["galaxy-watches"] });
    void queryClient.invalidateQueries({ queryKey: ["radar"] });
  };
  const follow = useMutation({
    mutationFn: () =>
      watch
        ? api.delete(`/constellation/watches/${watch.id}`)
        : api.post("/constellation/watches", { name: t(galaxy.label), opportunity_ids: examples }),
    onSuccess: () => {
      toast.show(watch ? t("Tu ne suis plus cette galaxie") : t("Galaxie suivie : ses nouvelles offres iront dans ton radar"));
      refresh();
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });
  const triage = useMutation({
    mutationFn: (action: Triage | "reset") =>
      api.post<{ updated: number }>("/constellation/triage", { opportunity_ids: galaxy.members, action }),
    onSuccess: (_, action) => {
      setTriaged(action === "reset" ? null : action);
      void queryClient.invalidateQueries({ queryKey: ["radar"] });
      void queryClient.invalidateQueries({ queryKey: ["constellation"] });
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  return (
    <section className="galaxy-panel" style={{ ["--galaxy" as string]: galaxyColor(galaxy.id) }} aria-labelledby="galaxy-title">
      <button type="button" className="cst-back" onClick={onBack}>
        <ArrowLeft aria-hidden /> {t("Toutes les galaxies")}
      </button>
      <div className="galaxy-panel-head">
        <span className="galaxy-dot is-big" aria-hidden />
        <div>
          <h2 id="galaxy-title">{t(galaxy.label)}</h2>
          <p className="small muted">
            {t("{n} offres ouvertes", { n: galaxy.size })}
            {galaxy.past ? ` · ${t("{n} passées", { n: galaxy.past })}` : ""}
            {galaxy.avg_score != null ? ` · ${t("score moyen {n}", { n: galaxy.avg_score })}` : ""}
          </p>
        </div>
      </div>
      {galaxy.terms && galaxy.terms.length > 0 && (
        <p className="galaxy-terms is-wrap">
          {galaxy.terms.map((term) => (
            <span key={term}>{term}</span>
          ))}
        </p>
      )}

      {ready ? (
        <div className="galaxy-actions">
          <Button
            block
            variant={watch ? "soft" : "signal"}
            icon={watch ? <BellRing /> : <Bell />}
            loading={follow.isPending}
            onClick={() => follow.mutate()}
          >
            {watch ? t("Suivie · arrêter") : t("Suivre cette galaxie")}
          </Button>
          <p className="tiny muted">
            {watch
              ? t("{n} offres repérées pour toi depuis que tu la suis.", { n: watch.hits })
              : t("Chaque matin, les nouvelles offres qui lui ressemblent arrivent dans ton radar.")}
          </p>
          {triaged ? (
            <div className={clsx("triage-done", triaged === "dismiss" && "is-dismiss")}>
              {triaged === "priority" ? <Star aria-hidden /> : <ThumbsDown aria-hidden />}
              <span>
                {triaged === "priority"
                  ? t("Marquée prioritaire : ton radar remonte ce type d'offres.")
                  : t("Écartée : ton radar descend ce type d'offres.")}
              </span>
              <button type="button" className="link" onClick={() => triage.mutate("reset")}>
                <Undo2 aria-hidden /> {t("Annuler")}
              </button>
            </div>
          ) : (
            <div className="triage" role="group" aria-label={t("Trier toute la galaxie")}>
              <button type="button" onClick={() => triage.mutate("priority")} disabled={triage.isPending}>
                <Star aria-hidden /> {t("Ça m'intéresse")}
              </button>
              <button type="button" onClick={() => triage.mutate("dismiss")} disabled={triage.isPending}>
                <ThumbsDown aria-hidden /> {t("Pas pour moi")}
              </button>
            </div>
          )}
        </div>
      ) : (
        !user && (
          <ButtonLink to="/inscription?suite=%2Fconstellation" variant="signal" className="btn-block">
            {t("Suivre et trier : créer mon radar")}
          </ButtonLink>
        )
      )}

      <h3 className="galaxy-list-title">{t("Offres de cette galaxie")}</h3>
      <ul className="galaxy-offers">
        {shown.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => onStar(n)}>
              <span className="galaxy-offer-title">{n.title}</span>
              <span className="tiny muted">
                {n.issuer} · {deadlineLabel(n.deadline).label}
              </span>
            </button>
            {n.score != null && <span className="galaxy-offer-score">{n.score}</span>}
          </li>
        ))}
      </ul>
      {open.length > 6 && (
        <button type="button" className="link small" onClick={() => setAll((v) => !v)}>
          {all ? t("Réduire") : t("Voir les {n} offres", { n: open.length })}
        </button>
      )}
    </section>
  );
}

function StarCard({ node, galaxy, onClose, onGalaxy }: { node: StarNode; galaxy?: Galaxy; onClose: () => void; onGalaxy: () => void }) {
  const { labels } = useTaxonomy();
  const { ready } = usePersonal();
  return (
    <aside className="star-card card" aria-live="polite">
      <button type="button" className="icon-btn star-close" aria-label={t("Fermer")} onClick={onClose}>
        <X />
      </button>
      <span className="star-card-meta">
        {node.past ? t("Clôturée") : deadlineLabel(node.deadline).label}
        {node.sector && ` · ${labels.sector[node.sector] ?? node.sector}`}
      </span>
      <h2>{node.title}</h2>
      <p className="small muted">{node.issuer}</p>
      {node.score != null && (
        <div className="row star-card-score">
          <ScoreRing score={node.score} size={46} />
          <span className="small">{t("d'adéquation avec ton profil")}</span>
        </div>
      )}
      <div className="star-card-actions">
        <Link to={`/offre/${node.id}`} className="btn btn-block">
          {t("Voir la fiche")} <ArrowUpRight />
        </Link>
        {galaxy && (
          <button type="button" className="btn btn-soft btn-block" onClick={onGalaxy}>
            <span className="galaxy-dot" style={{ ["--galaxy" as string]: galaxyColor(galaxy.id) }} aria-hidden />
            {t("Sa galaxie : {name}", { name: t(galaxy.label) })}
          </button>
        )}
        {ready && !node.past && (
          <Link to={`/constellation?vue=partenaires&offre=${node.id}`} className="btn btn-ghost btn-block">
            <Handshake /> {t("Trouver un partenaire")}
          </Link>
        )}
      </div>
    </aside>
  );
}

export function MapView({
  data,
  loading,
  past,
  onPast,
}: {
  data: ConstellationData | undefined;
  loading: boolean;
  past: boolean;
  onPast: (v: boolean) => void;
}) {
  const small = useMediaQuery("(max-width: 900px)");
  const { user, ready } = usePersonal();
  const watches = useWatches(ready);
  // La galaxie ouverte vit dans l'adresse : le bouton Retour du navigateur la referme, et on peut la partager.
  const [params, setParams] = useSearchParams();
  const raw = params.get("galaxie");
  const active = raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
  const setActive = useCallback(
    (id: number | null) => {
      const next = new URLSearchParams(params);
      if (id === null) next.delete("galaxie");
      else next.set("galaxie", String(id));
      // Passer d'une galaxie à une autre ne crée pas d'étape d'historique en plus.
      setParams(next, { replace: id !== null && active !== null });
    },
    [params, setParams, active],
  );
  const [star, setStar] = useState<StarNode | null>(null);
  const [search, setSearch] = useState("");

  const galaxies = useMemo(() => {
    const list = [...(data?.clusters ?? [])];
    list.sort((a, b) =>
      data?.personal ? (b.avg_score ?? -1) - (a.avg_score ?? -1) || b.size - a.size : b.size - a.size,
    );
    const q = search.trim().toLowerCase();
    return q
      ? list.filter((g) => [t(g.label), ...(g.terms ?? [])].some((v) => v.toLowerCase().includes(q)))
      : list;
  }, [data, search]);
  const visibleIds = useMemo(() => new Set(galaxies.map((g) => g.id)), [galaxies]);
  const activeGalaxy = data?.clusters.find((c) => c.id === active) ?? null;

  const dimmed = useCallback(
    (n: StarNode) => (active !== null ? n.cluster !== active : !visibleIds.has(n.cluster)),
    [active, visibleIds],
  );
  const colorOf = useCallback((n: StarNode) => galaxyColor(n.cluster), []);
  const openGalaxy = useCallback(
    (id: number) => {
      setActive(id);
      setStar(null);
    },
    [setActive],
  );
  const commands = useRef<MapCommands | null>(null);
  const [rotating, setRotating] = useState(true);
  // Sur grand écran, la liste flotte au-dessus de la scène : on peut la ranger pour profiter du cosmos.
  const [listOpen, setListOpen] = useState(true);
  useEffect(() => {
    if (active !== null) setListOpen(true);
  }, [active]);

  // Échap referme d'abord la fiche de l'offre, puis la galaxie ouverte.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (star) setStar(null);
      else if (active !== null) setActive(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [star, active, setActive]);

  const recenter = () => {
    setActive(null);
    setStar(null);
    commands.current?.reset();
  };

  if (!data || data.nodes.length === 0) {
    return (
      <div className="cst-empty">
        {loading ? (
          <div className="constellation-loading">
            <span className="scanning-ring" /> {t("Calcul de la constellation…")}
          </div>
        ) : (
          <EmptyState title={t("Pas encore assez d'offres")}>
            {t("L'agent n'a pas encore collecté assez d'offres pour dessiner la constellation.")}
          </EmptyState>
        )}
      </div>
    );
  }

  const stage = (
    <div className="cst-stage">
      {small ? (
        <FlatMap data={data} active={active} onStar={setStar} onGalaxy={openGalaxy} dimmed={dimmed} />
      ) : (
        <Constellation3D
          data={data}
          onSelect={setStar}
          dimmed={dimmed}
          colorOf={colorOf}
          onSelectCluster={openGalaxy}
          activeCluster={active}
          commands={commands}
        />
      )}
      <div className="cst-tools">
        {!small && (
          <div className="cst-tool-group" role="group" aria-label={t("Navigation dans la carte")}>
            <button type="button" className="cst-tool" onClick={() => commands.current?.zoom(0.75)} title={t("Zoomer")} aria-label={t("Zoomer")}>
              <Plus aria-hidden />
            </button>
            <button type="button" className="cst-tool" onClick={() => commands.current?.zoom(1.3)} title={t("Dézoomer")} aria-label={t("Dézoomer")}>
              <Minus aria-hidden />
            </button>
            <button type="button" className="cst-tool" onClick={recenter} title={t("Recentrer la carte")} aria-label={t("Recentrer la carte")}>
              <LocateFixed aria-hidden />
            </button>
            <button
              type="button"
              className="cst-tool"
              aria-pressed={!rotating}
              title={rotating ? t("Arrêter la rotation") : t("Relancer la rotation")}
              aria-label={rotating ? t("Arrêter la rotation") : t("Relancer la rotation")}
              onClick={() => {
                commands.current?.setRotate(!rotating);
                setRotating(!rotating);
              }}
            >
              {rotating ? <Pause aria-hidden /> : <Play aria-hidden />}
            </button>
          </div>
        )}
        <ButtonLink to="/constellation/univers" variant="signal" size="sm" icon={<Rocket />} className="cst-immersive">
          {t("Entrer dans l'univers")}
        </ButtonLink>
      </div>
      <div className="cst-stage-hint tiny">
        {data.personal
          ? t("Au centre : ton profil. Plus une offre est proche, plus elle te correspond.")
          : t("Chaque point est une offre ; les offres proches se ressemblent.")}
      </div>
      {!small && !listOpen && (
        <button type="button" className="cst-list-pill" onClick={() => setListOpen(true)}>
          <Orbit aria-hidden />
          {t("{n} galaxies", { n: data.clusters.length })}
          <ChevronRight aria-hidden />
        </button>
      )}
      {star && (
        <StarCard
          node={star}
          galaxy={data.clusters.find((c) => c.id === star.cluster)}
          onClose={() => setStar(null)}
          onGalaxy={() => openGalaxy(star.cluster)}
        />
      )}
    </div>
  );

  return (
    <div className="cst-map">
      <aside className={clsx("cst-side", !listOpen && "is-hidden")}>
        {!small && (
          <button
            type="button"
            className="cst-side-hide"
            onClick={() => setListOpen(false)}
            aria-label={t("Ranger le panneau")}
            title={t("Ranger le panneau")}
          >
            <ChevronLeft aria-hidden />
          </button>
        )}
        {activeGalaxy ? (
          <GalaxyPanel
            galaxy={activeGalaxy}
            nodes={data.nodes}
            watch={watchFor(watches.data, activeGalaxy)}
            onBack={() => setActive(null)}
            onStar={setStar}
          />
        ) : (
          <>
            {!user && (
              <div className="cst-cta">
                <LocateFixed aria-hidden />
                <div>
                  <strong>{t("Place ton profil au centre")}</strong>
                  <span className="small muted">
                    {t("Les offres qui te correspondent se rapprochent, et tu peux suivre ou trier des galaxies entières.")}
                  </span>
                  <ButtonLink to="/inscription?suite=%2Fconstellation" variant="signal" size="sm">
                    {t("Créer mon radar gratuit")}
                  </ButtonLink>
                </div>
              </div>
            )}
            <div className="cst-side-head">
              <h2>{t("{n} galaxies", { n: data.clusters.length })}</h2>
              <p className="small muted">
                {t("Les offres qui se ressemblent forment une galaxie. Ouvre-en une pour la suivre ou la trier.")}
              </p>
            </div>
            <label className="cst-search">
              <Search aria-hidden />
              <input
                type="search"
                value={search}
                placeholder={t("Chercher un thème")}
                aria-label={t("Chercher un thème")}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <div className="cst-past">
              <History aria-hidden />
              <span className="small">{t("Montrer les offres passées")}</span>
              <Toggle checked={past} onChange={onPast} label={t("Montrer les offres passées")} />
            </div>
            <div className="galaxy-list">
              {galaxies.map((g) => (
                <GalaxyCard
                  key={g.id}
                  galaxy={g}
                  personal={data.personal}
                  watched={Boolean(watchFor(watches.data, g))}
                  onOpen={() => openGalaxy(g.id)}
                />
              ))}
              {galaxies.length === 0 && <p className="small muted">{t("Aucune galaxie ne correspond.")}</p>}
            </div>
          </>
        )}
      </aside>
      {stage}
    </div>
  );
}
