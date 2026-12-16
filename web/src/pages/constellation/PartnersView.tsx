import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, Handshake, Send, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, EmptyState, Field, Notice, Skeleton, Textarea, Toggle } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { useTaxonomy } from "../../lib/hooks";
import { useToast } from "../../lib/toast";
import type { Partner, PartnersData } from "../../lib/types";
import { t } from "../../i18n";
import { NeedsProfile, SectionHead, usePersonal } from "./shared";

function Visibility({ me }: { me: PartnersData["me"] }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [visible, setVisible] = useState(me.visible);
  const [pitch, setPitch] = useState(me.pitch);
  useEffect(() => {
    setVisible(me.visible);
    setPitch(me.pitch);
  }, [me.visible, me.pitch]);
  const save = useMutation({
    mutationFn: (body: { visible: boolean; pitch: string }) => api.put("/constellation/partners/me", body),
    onSuccess: (_, body) => {
      toast.show(body.visible ? t("Ta structure est visible dans l'annuaire") : t("Ta structure n'apparaît plus"));
      void queryClient.invalidateQueries({ queryKey: ["partners"] });
    },
    onError: (e) => {
      setVisible(me.visible);
      toast.show(errorMessage(e), "error");
    },
  });

  if (!me.eligible) {
    return (
      <Notice tone="info">
        {t("L'annuaire réunit des structures qui répondent ensemble aux appels d'offres. Il n'est pas ouvert aux profils candidats.")}
      </Notice>
    );
  }
  return (
    <section className="visibility card card-pad">
      <div className="visibility-row">
        <span className="visibility-icon" aria-hidden>
          <Building2 />
        </span>
        <div>
          <strong>{t("Apparaître dans l'annuaire")}</strong>
          <p className="small muted">
            {t("Les autres structures voient ton nom, tes secteurs, tes compétences et ta présentation. Jamais ton e-mail.")}
          </p>
        </div>
        <Toggle
          checked={visible}
          label={t("Apparaître dans l'annuaire")}
          disabled={save.isPending}
          onChange={(value) => {
            setVisible(value);
            save.mutate({ visible: value, pitch });
          }}
        />
      </div>
      {visible && (
        <div className="visibility-pitch">
          <Field label={t("Ta présentation en une ou deux phrases")} htmlFor="pitch" hint={t("{n} / 400", { n: pitch.length })}>
            <Textarea
              id="pitch"
              rows={2}
              maxLength={400}
              value={pitch}
              placeholder={t("Ex. Studio dakarois de 6 personnes : plateformes web, SIG et formation. Cherche des partenaires en BTP.")}
              onChange={(e) => setPitch(e.target.value)}
            />
          </Field>
          <Button
            variant="soft"
            size="sm"
            loading={save.isPending}
            disabled={pitch === me.pitch}
            onClick={() => save.mutate({ visible, pitch })}
          >
            {t("Enregistrer")}
          </Button>
        </div>
      )}
    </section>
  );
}

function PartnerCard({ partner, opportunityId }: { partner: Partner; opportunityId?: string }) {
  const { labels } = useTaxonomy();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(
    opportunityId
      ? t("Bonjour, nous préparons une réponse à cette offre et vos compétences complètent les nôtres. Seriez-vous partants pour en discuter ?")
      : t("Bonjour, nos activités se complètent et nous aimerions répondre ensemble à certains appels. Seriez-vous partants pour en discuter ?"),
  );
  const send = useMutation({
    mutationFn: () =>
      api.post<{ detail: string }>(`/constellation/partners/${partner.id}/contact`, {
        message,
        opportunity_id: opportunityId ?? null,
      }),
    onSuccess: (r) => {
      toast.show(r.detail);
      setOpen(false);
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  return (
    <article className="partner card">
      <div className="partner-head">
        <span className="partner-avatar" aria-hidden>
          {partner.name.slice(0, 2).toUpperCase()}
        </span>
        <div className="partner-id">
          <h3>{partner.name}</h3>
          <p className="tiny muted">
            {labels.org[partner.org_type] ?? partner.org_type}
            {partner.team_size ? ` · ${t("{n} personnes", { n: partner.team_size })}` : ""}
          </p>
        </div>
        {partner.fit != null && (
          <span className="partner-fit" title={t("Correspondance de cette structure avec l'offre")}>
            {partner.fit}
          </span>
        )}
      </div>
      {partner.pitch && <p className="partner-pitch">{partner.pitch}</p>}
      {(partner.brings.length > 0 || partner.shared_sectors.length > 0 || partner.shared_countries.length > 0 || (partner.fit ?? 0) >= 60) && (
        <ul className="partner-reasons">
          {partner.brings.length > 0 && (
            <li>
              <Check aria-hidden /> {t("T'apporte : {list}", { list: partner.brings.join(", ") })}
            </li>
          )}
          {(partner.fit ?? 0) >= 60 && (
            <li>
              <Check aria-hidden /> {t("Correspond à l'offre à {n} %", { n: partner.fit })}
            </li>
          )}
          {partner.shared_sectors.length > 0 && (
            <li>
              <Check aria-hidden />{" "}
              {t("Même secteur que toi : {list}", {
                list: partner.shared_sectors.map((s) => labels.sector[s] ?? s).join(", "),
              })}
            </li>
          )}
          {partner.shared_countries.length > 0 && (
            <li>
              <Check aria-hidden />{" "}
              {t("Présent aussi : {list}", {
                list: partner.shared_countries.map((c) => labels.country[c] ?? c).join(", "),
              })}
            </li>
          )}
        </ul>
      )}
      <div className="partner-chips">
        {partner.sectors.map((s) => (
          <span key={s} className="partner-chip">
            {labels.sector[s] ?? s}
          </span>
        ))}
        {partner.countries.map((c) => (
          <span key={c} className="partner-chip is-muted">
            {labels.country[c] ?? c}
          </span>
        ))}
      </div>
      {open ? (
        <div className="partner-contact">
          <Field label={t("Ton message")} htmlFor={`msg-${partner.id}`} hint={t("Ton adresse e-mail lui sera transmise pour qu'il puisse te répondre.")}>
            <Textarea
              id={`msg-${partner.id}`}
              rows={4}
              maxLength={1500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          <div className="row">
            <Button variant="signal" icon={<Send />} loading={send.isPending} disabled={message.trim().length < 20} onClick={() => send.mutate()}>
              {t("Envoyer")}
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t("Annuler")}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="soft" block icon={<Handshake />} onClick={() => setOpen(true)}>
          {t("Proposer de s'associer")}
        </Button>
      )}
    </article>
  );
}

export function PartnersView() {
  const { ready } = usePersonal();
  const [params, setParams] = useSearchParams();
  const offer = params.get("offre") ?? undefined;
  const query = useQuery({
    queryKey: ["partners", offer],
    queryFn: () => api.get<PartnersData>("/constellation/partners", offer ? { opportunity_id: offer } : undefined),
    enabled: ready,
  });
  if (!ready) return <NeedsProfile what={t("trouver des partenaires")} />;

  const clearOffer = () => {
    const next = new URLSearchParams(params);
    next.delete("offre");
    setParams(next, { replace: true });
  };

  return (
    <div className="cst-view">
      <SectionHead title={t("Répondre à plusieurs")}>
        {t(
          "Beaucoup d'appels d'offres demandent un groupement ou des compétences que tu n'as pas seul. Trouve les structures qui complètent la tienne.",
        )}
      </SectionHead>
      {query.data && <Visibility me={query.data.me} />}

      {query.data?.opportunity && (
        <div className="partner-offer">
          <Handshake aria-hidden />
          <span className="small">
            {t("Partenaires pour")} <Link to={`/offre/${query.data.opportunity.id}`} className="link">{query.data.opportunity.title}</Link>
          </span>
          <button type="button" className="icon-btn" aria-label={t("Voir tous les partenaires")} onClick={clearOffer}>
            <X />
          </button>
        </div>
      )}

      {query.isLoading ? (
        <div className="partner-grid">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={240} />
          ))}
        </div>
      ) : query.isError ? (
        <EmptyState title={t("Annuaire indisponible")}>{errorMessage(query.error)}</EmptyState>
      ) : query.data && query.data.items.length > 0 ? (
        <div className="partner-grid">
          {query.data.items.map((p) => (
            <PartnerCard key={p.id} partner={p} opportunityId={offer} />
          ))}
        </div>
      ) : (
        <EmptyState icon={<Users />} title={t("L'annuaire démarre")}>
          {query.data?.me.visible
            ? t("Tu es parmi les premières structures visibles. Les suivantes apparaîtront ici.")
            : t("Aucune structure n'est encore visible. Active ta visibilité pour être la première qu'on trouve.")}
        </EmptyState>
      )}
    </div>
  );
}
