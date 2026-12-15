import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button, Field, Input, Select, Skeleton } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { formatDate, formatNumber, relativeTime } from "../../lib/format";
import { useToast } from "../../lib/toast";
import { useOverview } from "./SourcesTab";

export function FinanceTab() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const query = useOverview();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
  const [entry, setEntry] = useState({ kind: "cost", label: "", amount_xof: "" });
  const addEntry = useMutation({
    mutationFn: () =>
      api.post("/admin/ledger", {
        month: new Date().toISOString().slice(0, 8) + "01",
        kind: entry.kind,
        label: entry.label,
        amount_xof: Number(entry.amount_xof),
      }),
    onSuccess: () => {
      toast.show("Ligne ajoutée au compteur public");
      setEntry({ kind: "cost", label: "", amount_xof: "" });
      refresh();
      queryClient.invalidateQueries({ queryKey: ["transparency"] });
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });
  const removeEntry = useMutation({
    mutationFn: (id: string) => api.delete(`/admin/ledger/${id}`),
    onSuccess: refresh,
  });
  const review = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "confirm" | "reject" }) =>
      api.post(`/admin/donations/${id}/${action}`, action === "confirm" ? {} : undefined),
    onSuccess: (_, { action }) => {
      toast.show(action === "confirm" ? "Don confirmé et ajouté au compteur" : "Don écarté");
      refresh();
      queryClient.invalidateQueries({ queryKey: ["transparency"] });
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });
  const notice = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "record" | "ignore" }) =>
      api.post(`/admin/payment-notices/${id}/${action}`),
    onSuccess: (_, { action }) => {
      toast.show(action === "record" ? "Don anonyme ajouté au compteur" : "Notification ignorée");
      refresh();
      queryClient.invalidateQueries({ queryKey: ["transparency"] });
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });
  const data = query.data;
  if (!data) return <Skeleton height={300} radius={24} />;
  return (
    <>
      <section className="card card-pad stack" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <h2 className="card-title">Vérification automatique des dons</h2>
          <span className={`badge ${data.relay.enabled ? "badge-leaf" : "badge-sun"}`}>
            {data.relay.enabled ? "Activée" : "Désactivée"}
          </span>
        </div>
        <p className="small muted">
          {data.relay.enabled
            ? data.relay.last_notice_at
              ? `Dernière notification reçue du téléphone ${relativeTime(data.relay.last_notice_at)}. Les dons déclarés sont confirmés dès que le transfert correspondant arrive.`
              : "Aucune notification reçue pour l'instant : vérifie que l'application de relais tourne sur le téléphone."
            : "Renseigne DONATION_RELAY_TOKEN et installe une application de relais sur le téléphone qui reçoit les dons."}
        </p>
        {data.payment_notices.length > 0 && (
          <>
            <p className="small">
              Transferts reçus sans déclaration correspondante. Enregistre-les comme dons anonymes ou ignore-les.
            </p>
            <ul className="ledger">
              {data.payment_notices.map((n) => (
                <li key={n.id}>
                  <span className={`badge ${n.method === "Wave" ? "badge-ocean" : "badge-sun"}`}>{n.method}</span>
                  <span title={n.text}>
                    {n.payer_name || n.payer_phone || "Expéditeur inconnu"} · {formatDate(n.created_at)}
                    {n.status === "ambiguous" && <span className="tiny muted"> · plusieurs dons possibles</span>}
                  </span>
                  <strong className="tnum">{n.amount_xof ? `${formatNumber(n.amount_xof)} F` : "?"}</strong>
                  <button
                    type="button"
                    className="icon-btn subtle"
                    aria-label="Enregistrer comme don anonyme"
                    title="Enregistrer comme don anonyme"
                    disabled={notice.isPending || !n.amount_xof}
                    onClick={() => notice.mutate({ id: n.id, action: "record" })}
                  >
                    <Plus />
                  </button>
                  <button
                    type="button"
                    className="icon-btn subtle"
                    aria-label="Ignorer"
                    title="Ignorer"
                    disabled={notice.isPending}
                    onClick={() => notice.mutate({ id: n.id, action: "ignore" })}
                  >
                    <X />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {data.pending_donations.length > 0 && (
        <section className="card card-pad stack" style={{ marginBottom: 20 }}>
          <h2 className="card-title">Dons à confirmer</h2>
          <p className="small muted">
            Ces personnes disent avoir envoyé un don par Wave ou Orange Money, mais aucun transfert correspondant n'est
            encore arrivé. Vérifie la réception sur ton téléphone, puis confirme : le don rejoint le compteur public.
          </p>
          <ul className="ledger">
            {data.pending_donations.map((d) => (
              <li key={d.id}>
                <span className={`badge ${d.method === "Wave" ? "badge-ocean" : "badge-sun"}`}>{d.method}</span>
                <span>
                  {d.donor_name || "Anonyme"}
                  {!d.is_public && " (privé)"} · {formatDate(d.created_at)}
                  {d.payer_phone && <span className="tiny muted"> · depuis le {d.payer_phone}</span>}
                  {d.message && <span className="tiny muted"> « {d.message} »</span>}
                </span>
                <strong className="tnum">{formatNumber(d.amount_xof)} F</strong>
                <button
                  type="button"
                  className="icon-btn subtle"
                  aria-label="Confirmer la réception"
                  title="Confirmer la réception"
                  disabled={review.isPending}
                  onClick={() => review.mutate({ id: d.id, action: "confirm" })}
                >
                  <Check />
                </button>
                <button
                  type="button"
                  className="icon-btn subtle"
                  aria-label="Écarter : rien reçu"
                  title="Écarter : rien reçu"
                  disabled={review.isPending}
                  onClick={() => review.mutate({ id: d.id, action: "reject" })}
                >
                  <X />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card card-pad stack">
        <h2 className="card-title">Compteur public du mois</h2>
        <p className="small muted">
          Coûts du serveur et dons reçus hors du site. Les coûts d'IA et les dons vérifiés automatiquement (relais du
          téléphone, paiement en ligne) sont comptés tout seuls.
        </p>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            addEntry.mutate();
          }}
        >
          <Field label="Type">
            <Select value={entry.kind} onChange={(e) => setEntry({ ...entry, kind: e.target.value })}>
              <option value="cost">Coût</option>
              <option value="donation">Don direct</option>
            </Select>
          </Field>
          <Field label="Libellé">
            <Input
              value={entry.label}
              onChange={(e) => setEntry({ ...entry, label: e.target.value })}
              placeholder="Serveur VPS"
              required
            />
          </Field>
          <Field label="Montant (F CFA)">
            <Input
              inputMode="numeric"
              value={entry.amount_xof}
              onChange={(e) => setEntry({ ...entry, amount_xof: e.target.value.replace(/\D/g, "") })}
              required
            />
          </Field>
          <div style={{ alignSelf: "end" }}>
            <Button type="submit" loading={addEntry.isPending}>
              Ajouter
            </Button>
          </div>
        </form>
        <ul className="ledger">
          {data.ledger.map((l) => (
            <li key={l.id}>
              <span className={`badge ${l.kind === "cost" ? "badge-signal" : "badge-leaf"}`}>
                {l.kind === "cost" ? "Coût" : "Don"}
              </span>
              <span>{l.label}</span>
              <strong className="tnum">{formatNumber(l.amount_xof)} F</strong>
              <button
                type="button"
                className="icon-btn subtle"
                aria-label="Supprimer"
                onClick={() => removeEntry.mutate(l.id)}
              >
                <Trash2 />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
