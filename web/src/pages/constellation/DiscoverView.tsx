import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, Globe2, Layers, Sparkles, Tag, Tags } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button, EmptyState, Skeleton } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { deadlineLabel } from "../../lib/format";
import { useToast } from "../../lib/toast";
import type { BlindSpot } from "../../lib/types";
import { t } from "../../i18n";
import { NeedsProfile, SectionHead, usePersonal } from "./shared";

const ICONS: Record<BlindSpot["kind"], ReactNode> = {
  sector: <Layers />,
  country: <Globe2 />,
  opportunity_kind: <Tags />,
  exclude: <Ban />,
  keyword: <Tag />,
};

function wording(spot: BlindSpot): { title: string; why: string; action: string } {
  const label = t(spot.label);
  switch (spot.kind) {
    case "sector":
      return {
        title: t("{n} offres en {label} ressemblent à ton travail", { n: spot.count, label }),
        why: t("Ton profil ne suit pas ce secteur : elles restent loin dans ton radar."),
        action: t("Ajouter « {label} » à mes secteurs", { label }),
      };
    case "country":
      return {
        title: t("{n} offres proches de ton travail, en {label}", { n: spot.count, label }),
        why: t("Ce pays n'est pas dans ta zone : le radar les écarte."),
        action: t("Ajouter {label} à ma zone", { label }),
      };
    case "opportunity_kind":
      return {
        title: t("{n} offres de type « {label} » te correspondent", { n: spot.count, label }),
        why: t("Tu ne suis pas ce type d'offre pour l'instant."),
        action: t("Recevoir aussi : {label}", { label }),
      };
    case "exclude":
      return {
        title: t("{n} offres écartées par ton mot exclu « {label} »", { n: spot.count, label }),
        why: t("Elles ressemblent pourtant à ce que tu fais. Ce mot écarte peut-être trop de choses."),
        action: t("Ne plus exclure « {label} »", { label }),
      };
    default:
      return {
        title: t("{n} offres parlent de « {label} »", { n: spot.count, label }),
        why: t("Ce mot revient dans des offres proches de ton travail, mais pas dans ton profil."),
        action: t("Ajouter le mot-clé « {label} »", { label }),
      };
  }
}

function SpotCard({ spot }: { spot: BlindSpot }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [done, setDone] = useState(false);
  const text = wording(spot);
  const apply = useMutation({
    mutationFn: () => api.post<{ detail: string }>("/constellation/blind-spots/apply", { kind: spot.kind, value: spot.value }),
    onSuccess: () => {
      setDone(true);
      void queryClient.invalidateQueries({ queryKey: ["radar"] });
      void queryClient.invalidateQueries({ queryKey: ["constellation"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  return (
    <article className={`spot-card card is-${spot.kind}`}>
      <div className="spot-head">
        <span className="spot-icon" aria-hidden>
          {ICONS[spot.kind]}
        </span>
        <div>
          <h3>{text.title}</h3>
          <p className="small muted">{text.why}</p>
        </div>
      </div>
      <ul className="spot-samples">
        {spot.samples.map((s) => (
          <li key={s.id}>
            <Link to={`/offre/${s.id}`} className="spot-sample">
              <span>{s.title}</span>
              <span className="tiny muted">
                {s.issuer} · {deadlineLabel(s.deadline).label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {done ? (
        <p className="spot-done">
          <Check aria-hidden /> {t("C'est fait : ton radar se recalcule.")}
        </p>
      ) : (
        <Button variant="soft" block className="btn-wrap spot-action" loading={apply.isPending} onClick={() => apply.mutate()}>
          {text.action}
        </Button>
      )}
    </article>
  );
}

export function DiscoverView() {
  const { ready } = usePersonal();
  const query = useQuery({
    queryKey: ["blind-spots"],
    queryFn: () => api.get<{ items: BlindSpot[]; scanned: number }>("/constellation/blind-spots"),
    enabled: ready,
    staleTime: 60_000,
  });
  if (!ready) return <NeedsProfile what={t("voir ce que ton radar rate")} />;

  return (
    <div className="cst-view">
      <SectionHead title={t("Ce que ton radar rate")}>
        {t(
          "L'agent cherche les offres qui ressemblent à ton travail mais que ton profil écarte, et te dit pourquoi. Un clic pour corriger.",
        )}
      </SectionHead>
      {query.isLoading ? (
        <div className="spot-grid">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={260} />
          ))}
        </div>
      ) : query.isError ? (
        <EmptyState title={t("Analyse impossible pour le moment")}>{errorMessage(query.error)}</EmptyState>
      ) : query.data && query.data.items.length > 0 ? (
        <div className="spot-grid">
          {query.data.items.map((spot) => (
            <SpotCard key={`${spot.kind}:${spot.value}`} spot={spot} />
          ))}
        </div>
      ) : (
        <EmptyState icon={<Sparkles />} title={t("Aucun angle mort repéré")}>
          {t("Ton profil couvre bien les {n} offres ouvertes analysées. L'agent refait le point à chaque visite.", {
            n: query.data?.scanned ?? 0,
          })}
        </EmptyState>
      )}
    </div>
  );
}
