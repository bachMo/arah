import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { FileBadge2, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, EmptyState, Field, Input, Select, Skeleton, Textarea } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { daysLeft, formatDate } from "../lib/format";
import { useDocumentTitle, useTaxonomy } from "../lib/hooks";
import { useToast } from "../lib/toast";
import type { VaultDocument } from "../lib/types";
import { t, tp } from "../i18n";

type Form = Omit<VaultDocument, "id" | "updated_at">;
const EMPTY: Form = { doc_type: "ninea", label: "", reference: "", issued_on: null, expires_on: null, notes: "" };

function expiry(doc: VaultDocument): { label: string; tone: "ok" | "warn" | "danger" | "none" } {
  const days = daysLeft(doc.expires_on);
  if (days === null) return { label: t("Sans expiration"), tone: "none" };
  if (days < 0)
    return {
      label: t("Expiré depuis {v} j", {
        v: -days,
      }),
      tone: "danger",
    };
  if (days <= 30)
    return {
      label: t("Expire dans {days} j", {
        days,
      }),
      tone: "warn",
    };
  return {
    label: t("Valide jusqu'au {date}", {
      date: formatDate(doc.expires_on),
    }),
    tone: "ok",
  };
}

export default function Vault() {
  useDocumentTitle(t("Coffre de documents"));
  const { data: taxonomy, labels } = useTaxonomy();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const docs = useQuery({ queryKey: ["vault"], queryFn: () => api.get<VaultDocument[]>("/vault") });
  const save = useMutation({
    mutationFn: (body: Form) => (editing ? api.put(`/vault/${editing}`, body) : api.post("/vault", body)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vault"] });
      toast.show(editing ? t("Document mis à jour") : t("Document ajouté au coffre"));
      setForm(null);
      setEditing(null);
    },
    onError: (e) => toast.show(errorMessage(e), "error"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/vault/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vault"] });
      toast.show(t("Document retiré"));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form) save.mutate({ ...form, issued_on: form.issued_on || null, expires_on: form.expires_on || null });
  };

  const expiringSoon = (docs.data ?? []).filter((d) => {
    const days = daysLeft(d.expires_on);
    return days !== null && days <= 30;
  }).length;

  return (
    <div className="page">
      <div className="container container-mid">
        <div className="page-head">
          <div>
            <span className="eyebrow">{t("Tes pièces administratives")}</span>
            <h1 className="page-title">
              {t("Coffre")} <span className="serif">{t("de documents")}</span>
            </h1>
            <p className="lead">
              {t(
                "Note tes attestations et leurs dates d'expiration : l'agent te prévient 30 et 7 jours avant, et l'observatoire te dit quelles pièces débloqueraient plus d'offres.",
              )}
            </p>
          </div>
          {!form && (
            <Button variant="signal" icon={<Plus />} onClick={() => setForm(EMPTY)}>
              {t("Ajouter un document")}
            </Button>
          )}
        </div>

        <div className="vault-note">
          <ShieldCheck />
          <span>
            {t("Pour ta sécurité, le coffre garde les")} <strong>{t("informations")}</strong>{" "}
            {t("(numéro, dates), pas les fichiers. Conserve les originaux de ton côté.")}
          </span>
        </div>

        {form && (
          <form className="card card-pad vault-form" onSubmit={submit}>
            <h2 className="card-title">{editing ? t("Modifier le document") : t("Nouveau document")}</h2>
            <div className="form-grid">
              <Field label={t("Type de document")} htmlFor="type">
                <Select
                  id="type"
                  value={form.doc_type}
                  onChange={(e) => setForm({ ...form, doc_type: e.target.value })}
                >
                  {taxonomy?.doc_types.map((d) => (
                    <option key={d.value} value={d.value}>
                      {t(d.label)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t("Libellé (facultatif)")} htmlFor="label">
                <Input
                  id="label"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder={t("Ex. Quitus fiscal 2026")}
                />
              </Field>
              <Field label={t("Numéro ou référence")} htmlFor="ref">
                <Input
                  id="ref"
                  value={form.reference}
                  onChange={(e) => setForm({ ...form, reference: e.target.value })}
                />
              </Field>
              <Field label={t("Délivré le")} htmlFor="issued">
                <Input
                  id="issued"
                  type="date"
                  value={form.issued_on ?? ""}
                  onChange={(e) => setForm({ ...form, issued_on: e.target.value })}
                />
              </Field>
              <Field label={t("Expire le")} htmlFor="expires" hint={t("Laisse vide si le document n'expire pas.")}>
                <Input
                  id="expires"
                  type="date"
                  value={form.expires_on ?? ""}
                  onChange={(e) => setForm({ ...form, expires_on: e.target.value })}
                />
              </Field>
            </div>
            <Field label={t("Notes")} htmlFor="notes">
              <Textarea
                id="notes"
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Field>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <Button variant="ghost" onClick={() => (setForm(null), setEditing(null))}>
                {t("Annuler")}
              </Button>
              <Button type="submit" variant="signal" loading={save.isPending}>
                {t("Enregistrer")}
              </Button>
            </div>
          </form>
        )}

        {expiringSoon > 0 && (
          <p className="small" style={{ margin: "8px 0 16px", color: "var(--sun-ink)" }}>
            {tp(
              expiringSoon,
              "{count} document expire bientôt ou est déjà périmé.",
              "{count} documents expirent bientôt ou sont déjà périmés.",
            )}
          </p>
        )}

        <div className="vault-list">
          {docs.isLoading && Array.from({ length: 3 }, (_, i) => <Skeleton key={i} height={84} radius={20} />)}
          {docs.data?.map((doc) => {
            const status = expiry(doc);
            return (
              <div key={doc.id} className={clsx("vault-item card", `is-${status.tone}`)}>
                <span className="vault-icon">
                  <FileBadge2 />
                </span>
                <div className="vault-body">
                  <strong>{doc.label || labels.doc[doc.doc_type] || doc.doc_type}</strong>
                  <span className="small muted">
                    {labels.doc[doc.doc_type]}
                    {doc.reference && ` · n° ${doc.reference}`}
                  </span>
                </div>
                <span
                  className={clsx(
                    "badge",
                    { ok: "badge-leaf", warn: "badge-sun", danger: "badge-signal", none: "" }[status.tone],
                  )}
                >
                  {t(status.label)}
                </span>
                <div className="vault-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t("Modifier")}
                    onClick={() => {
                      setEditing(doc.id);
                      setForm({
                        doc_type: doc.doc_type,
                        label: doc.label,
                        reference: doc.reference,
                        issued_on: doc.issued_on,
                        expires_on: doc.expires_on,
                        notes: doc.notes,
                      });
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    <Pencil />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t("Supprimer")}
                    onClick={() => window.confirm(t("Retirer ce document du coffre ?")) && remove.mutate(doc.id)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            );
          })}
          {docs.data && docs.data.length === 0 && !form && (
            <div className="card">
              <EmptyState
                icon={<FileBadge2 />}
                title={t("Ton coffre est vide")}
                action={<Button onClick={() => setForm(EMPTY)}>{t("Ajouter mon premier document")}</Button>}
              >
                {t(
                  "NINEA, RCCM, quitus fiscal, attestations IPRES et CSS : ajoute-les pour ne plus jamais déposer une pièce périmée.",
                )}
              </EmptyState>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
