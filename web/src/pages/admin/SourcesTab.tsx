import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Field, Input, Select, Skeleton, Textarea, Toggle } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { relativeTime } from "../../lib/format";
import { useToast } from "../../lib/toast";

export type Overview = {
  users: number;
  verified_users: number;
  opportunities: number;
  matches: number;
  source_kinds: { value: string; label: string }[];
  sources: {
    id: string;
    slug: string;
    name: string;
    kind: string;
    url: string;
    enabled: boolean;
    description: string;
    last_status: string;
    last_message: string;
    last_found: number;
    last_run_at: string | null;
  }[];
  ledger: { id: string; kind: "cost" | "donation"; label: string; amount_xof: number; month: string }[];
  pending_donations: {
    id: string;
    ref: string;
    amount_xof: number;
    method: string;
    donor_name: string;
    message: string;
    is_public: boolean;
    payer_phone: string;
    created_at: string;
  }[];
  payment_notices: {
    id: string;
    method: string;
    amount_xof: number | null;
    payer_phone: string;
    payer_name: string;
    reference: string;
    status: "unmatched" | "ambiguous";
    text: string;
    created_at: string;
  }[];
  relay: { enabled: boolean; last_notice_at: string | null };
};

export function useOverview() {
  return useQuery({ queryKey: ["admin", "overview"], queryFn: () => api.get<Overview>("/admin/overview") });
}

export function SourcesTab() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const query = useOverview();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
  const [source, setSource] = useState({ slug: "", name: "", kind: "rss", url: "", description: "", config: "{}" });
  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => api.patch(`/admin/sources/${id}`, { enabled }),
    onSuccess: refresh,
  });
  const addSource = useMutation({
    mutationFn: () => api.post("/admin/sources", { ...source, config: JSON.parse(source.config || "{}") }),
    onSuccess: () => {
      toast.show("Source ajoutée");
      setSource({ slug: "", name: "", kind: "rss", url: "", description: "", config: "{}" });
      refresh();
    },
    onError: (e) => toast.show(e instanceof SyntaxError ? "Configuration JSON invalide" : errorMessage(e), "error"),
  });
  const data = query.data;
  if (!data) return <Skeleton height={400} radius={24} />;
  const errors = data.sources.filter((s) => s.enabled && s.last_status === "error").length;
  return (
    <>
      <p className="small muted admin-lead">
        {data.sources.filter((s) => s.enabled).length} sources actives sur {data.sources.length}
        {errors > 0 ? ` · ${errors} en erreur au dernier passage` : " · aucune erreur au dernier passage"}.
      </p>
      <section className="card card-pad" style={{ marginBottom: 20 }}>
        <h2 className="card-title">Sources</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Source</th>
                <th>Type</th>
                <th>Dernier passage</th>
                <th>Lues</th>
                <th>Active</th>
              </tr>
            </thead>
            <tbody>
              {data.sources.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong>{s.name}</strong>
                    <div className="tiny muted cell-wrap">{s.url || s.slug}</div>
                    {s.last_status === "error" && <div className="tiny cell-wrap" style={{ color: "var(--danger)" }}>{s.last_message.slice(0, 140)}</div>}
                  </td>
                  <td>{s.kind}</td>
                  <td>{relativeTime(s.last_run_at)}</td>
                  <td className="tnum">{s.last_found}</td>
                  <td>
                    <Toggle label={`Activer ${s.name}`} checked={s.enabled} onChange={(enabled) => toggle.mutate({ id: s.id, enabled })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="admin-grid">
    <form
      className="card card-pad stack"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        addSource.mutate();
      }}
    >
      <h2 className="card-title">Ajouter une source</h2>
      <p className="small muted">Vérifie d'abord que les conditions d'utilisation du site autorisent la collecte automatique.</p>
      <div className="form-grid">
        <Field label="Identifiant" hint="minuscules, chiffres et tirets">
          <Input value={source.slug} onChange={(e) => setSource({ ...source, slug: e.target.value.toLowerCase() })} required />
        </Field>
        <Field label="Nom">
          <Input value={source.name} onChange={(e) => setSource({ ...source, name: e.target.value })} required />
        </Field>
        <Field label="Type">
          <Select value={source.kind} onChange={(e) => setSource({ ...source, kind: e.target.value })}>
            {data.source_kinds.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Adresse">
          <Input value={source.url} onChange={(e) => setSource({ ...source, url: e.target.value })} placeholder="https://…/feed/" />
        </Field>
      </div>
      <Field label="Configuration (JSON)" hint='Ex. {"kind": "grant", "country": "SN", "language": "fr"}'>
        <Textarea rows={2} className="mono" value={source.config} onChange={(e) => setSource({ ...source, config: e.target.value })} />
      </Field>
      <Button type="submit" icon={<Plus />} loading={addSource.isPending}>
        Ajouter
      </Button>
    </form>

      </div>
    </>
  );
}
