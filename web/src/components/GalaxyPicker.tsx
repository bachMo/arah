import { useMutation, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, Orbit } from "lucide-react";
import { useMemo, useState } from "react";
import { api, errorMessage } from "../lib/api";
import type { ConstellationData, ProfileSuggestion } from "../lib/types";
import { t } from "../i18n";
import { galaxyColor } from "./Constellation3D";
import { Button, Notice, Skeleton } from "./ui";

/**
 * Pour qui ne sait pas se décrire : on montre les galaxies d'offres du moment,
 * la personne choisit celles qui lui parlent et l'agent en tire un premier profil.
 */
export function GalaxyPicker({
  profileKind,
  onPicked,
}: {
  profileKind: "organization" | "candidate";
  onPicked: (suggestion: ProfileSuggestion) => void;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<number[]>([]);
  const map = useQuery({
    queryKey: ["constellation", "picker"],
    queryFn: () => api.get<ConstellationData>("/constellation"),
    enabled: open,
    staleTime: 300_000,
  });
  const galaxies = useMemo(() => {
    if (!map.data) return [];
    return [...map.data.clusters]
      .filter((g) => (g.members?.length ?? 0) >= 3)
      .sort((a, b) => b.size - a.size)
      .slice(0, 8)
      .map((g) => ({
        ...g,
        samples: map.data.nodes.filter((n) => n.cluster === g.id && !n.past).slice(0, 2),
      }));
  }, [map.data]);

  const build = useMutation({
    mutationFn: () => {
      const ids = galaxies.filter((g) => chosen.includes(g.id)).flatMap((g) => g.members ?? []);
      return api.post<ProfileSuggestion>("/profile/from-galaxies", {
        opportunity_ids: ids.slice(0, 600),
        profile_kind: profileKind,
      });
    },
    onSuccess: onPicked,
  });

  if (!open) {
    return (
      <div className="picker-teaser">
        <span className="picker-teaser-icon" aria-hidden>
          <Orbit />
        </span>
        <div>
          <strong>{t("Pas sûr de comment te décrire ?")}</strong>
          <span className="small muted">{t("Choisis parmi les offres du moment celles qui te parlent.")}</span>
        </div>
        <Button variant="soft" onClick={() => setOpen(true)}>
          {t("Choisir sur la carte")}
        </Button>
      </div>
    );
  }

  const toggle = (id: number) => setChosen((list) => (list.includes(id) ? list.filter((v) => v !== id) : [...list, id]));

  return (
    <section className="picker" aria-labelledby="picker-title">
      <div className="picker-head">
        <h3 id="picker-title">{t("Quelles galaxies te parlent ?")}</h3>
        <p className="small muted">{t("Chaque galaxie regroupe des offres qui se ressemblent. Choisis-en une ou plusieurs.")}</p>
      </div>
      {map.isLoading ? (
        <div className="picker-grid">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={120} />
          ))}
        </div>
      ) : galaxies.length === 0 ? (
        <Notice tone="info">{t("Pas encore assez d'offres pour former des galaxies. Décris ton activité à la place.")}</Notice>
      ) : (
        <div className="picker-grid">
          {galaxies.map((g) => {
            const on = chosen.includes(g.id);
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={on}
                className={clsx("picker-tile", on && "is-on")}
                style={{ ["--galaxy" as string]: galaxyColor(g.id) }}
                onClick={() => toggle(g.id)}
              >
                <span className="picker-check" aria-hidden>
                  {on && <Check />}
                </span>
                <span className="picker-label">{t(g.label)}</span>
                <span className="tiny muted">{t("{n} offres ouvertes", { n: g.size })}</span>
                <span className="picker-samples">
                  {g.samples.map((n) => (
                    <span key={n.id}>{n.title}</span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {build.isError && <Notice tone="error">{errorMessage(build.error)}</Notice>}
      <div className="picker-actions">
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t("Fermer")}
        </Button>
        <Button variant="signal" loading={build.isPending} disabled={chosen.length === 0} onClick={() => build.mutate()}>
          {chosen.length
            ? t("Construire mon profil ({n})", { n: chosen.length })
            : t("Choisis au moins une galaxie")}
        </Button>
      </div>
    </section>
  );
}
