import { useQuery } from "@tanstack/react-query";
import { LogIn, UserRoundCog } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink, EmptyState } from "../../components/ui";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type { ConstellationData, Galaxy, GalaxyWatch } from "../../lib/types";
import { t } from "../../i18n";

export function useConstellation(past: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["constellation", user?.id, past],
    queryFn: () => api.get<ConstellationData>(`/constellation${past ? "?past=true" : ""}`),
    staleTime: 120_000,
    placeholderData: (previous) => previous,
  });
}

/** Le compte peut-il utiliser les outils personnels (profil réglé, adresse confirmée, pas recruteur) ? */
export function usePersonal() {
  const { user } = useAuth();
  const ready = Boolean(user?.is_verified && user.has_profile && user.profile_kind !== "recruiter");
  return { user, ready };
}

export function useWatches(enabled: boolean) {
  return useQuery({
    queryKey: ["galaxy-watches"],
    queryFn: () => api.get<GalaxyWatch[]>("/constellation/watches"),
    enabled,
    staleTime: 60_000,
  });
}

/** Les galaxies sont recalculées à chaque visite : une galaxie suivie est celle qui partage le plus d'exemples. */
export function watchFor(watches: GalaxyWatch[] | undefined, galaxy: Galaxy | null | undefined): GalaxyWatch | null {
  if (!watches?.length || !galaxy?.members?.length) return null;
  const members = new Set([...(galaxy.members ?? []), ...(galaxy.past_members ?? [])]);
  let best: GalaxyWatch | null = null;
  let bestShare = 0;
  for (const watch of watches) {
    const shared = watch.example_ids.filter((id) => members.has(id)).length;
    const share = shared / Math.max(1, watch.example_ids.length);
    if (share > bestShare) {
      best = watch;
      bestShare = share;
    }
  }
  return bestShare >= 0.3 ? best : null;
}

/** Ce qui s'affiche quand une vue demande un compte prêt. */
export function NeedsProfile({ what }: { what: string }) {
  const { user } = useAuth();
  if (!user) {
    return (
      <EmptyState
        icon={<LogIn />}
        title={t("Connecte-toi pour {what}", { what })}
        action={<ButtonLink to="/inscription?suite=%2Fconstellation">{t("Créer mon radar gratuit")}</ButtonLink>}
      >
        {t("La carte se règle sur ton profil : c'est lui qui dit ce qui te correspond.")}
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={<UserRoundCog />}
      title={t("Règle d'abord ton profil")}
      action={<ButtonLink to="/bienvenue">{t("Régler mon profil")}</ButtonLink>}
    >
      {t("Quelques phrases suffisent. Ensuite, la carte te montre ce que tu rates.")}
    </EmptyState>
  );
}

export function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="cst-section-head">
      <h2>{title}</h2>
      {children && <p className="muted">{children}</p>}
    </div>
  );
}
