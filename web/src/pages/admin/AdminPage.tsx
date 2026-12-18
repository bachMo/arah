import { useMutation, useQuery } from "@tanstack/react-query";
import { Activity, BarChart3, Bot, Briefcase, Cpu, Play, Users as UsersIcon, Wallet } from "lucide-react";
import { lazy, Suspense } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { SubmissionQueue } from "../../components/SubmissionQueue";
import { Button, Notice, Skeleton } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { useDocumentTitle } from "../../lib/hooks";
import { useToast } from "../../lib/toast";
import type { JobSubmission } from "../../lib/types";
import "../../styles/admin.css";
import { ActivityTab } from "./ActivityTab";
import { AiCostsTab } from "./AiCostsTab";
import { FinanceTab } from "./FinanceTab";
import { OverviewTab } from "./OverviewTab";
import { SourcesTab } from "./SourcesTab";
import { UsersTab } from "./UsersTab";

const UserDrawer = lazy(() => import("./UserDrawer"));

const TABS = [
  { value: "apercu", label: "Vue d'ensemble", icon: BarChart3 },
  { value: "comptes", label: "Comptes", icon: UsersIcon },
  { value: "activite", label: "Activité", icon: Activity },
  { value: "agent", label: "Agent & sources", icon: Bot },
  { value: "emplois", label: "Offres d'emploi", icon: Briefcase },
  { value: "finances", label: "Finances", icon: Wallet },
  { value: "couts-ia", label: "Coûts IA", icon: Cpu },
] as const;

type Tab = (typeof TABS)[number]["value"];

export default function AdminPage() {
  useDocumentTitle("Administration");
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.value === params.get("onglet"))?.value ?? "apercu") as Tab;
  const userId = params.get("compte");
  const pending = useQuery({
    queryKey: ["admin", "submissions"],
    queryFn: () => api.get<JobSubmission[]>("/admin/submissions"),
  });

  const setTab = (value: Tab) => {
    const next = new URLSearchParams(params);
    next.set("onglet", value);
    setParams(next, { replace: true });
  };
  const openUser = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("compte", id);
    else next.delete("compte");
    setParams(next);
  };

  const run = useMutation({
    mutationFn: (kind: "veille" | "rappels") => api.post<{ detail: string }>("/admin/run", undefined, { kind }),
    onSuccess: (r) => toast.show(r.detail),
    onError: (e) => toast.show(errorMessage(e), "error"),
  });

  return (
    <div className="page admin-page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">Réservé à l'équipe</span>
            <h1 className="page-title">
              Admini<span className="serif">stration</span>
            </h1>
          </div>
          <div className="row">
            <Button
              variant="ghost"
              icon={<Play />}
              loading={run.isPending && run.variables === "rappels"}
              onClick={() => run.mutate("rappels")}
            >
              Lancer les rappels
            </Button>
            <Button
              variant="signal"
              icon={<Play />}
              loading={run.isPending && run.variables === "veille"}
              onClick={() => run.mutate("veille")}
            >
              Lancer la veille
            </Button>
          </div>
        </div>
        {run.isSuccess && (
          <Notice tone="info">
            Suis l'exécution en direct sur le{" "}
            <Link to="/journal" className="link">
              journal de l'agent
            </Link>
            .
          </Notice>
        )}

        <nav className="admin-tabs" role="tablist" aria-label="Sections de l'administration">
          {TABS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className="admin-tab"
              onClick={() => setTab(value)}
            >
              <Icon aria-hidden />
              {label}
              {value === "emplois" && !!pending.data?.length && <span className="admin-tab-count">{pending.data.length}</span>}
            </button>
          ))}
        </nav>

        <div className="admin-panel" role="tabpanel">
          {tab === "apercu" && <OverviewTab onOpenUser={openUser} goTo={setTab} />}
          {tab === "comptes" && <UsersTab onOpenUser={openUser} />}
          {tab === "activite" && <ActivityTab onOpenUser={openUser} />}
          {tab === "agent" && <SourcesTab />}
          {tab === "emplois" && <SubmissionQueue />}
          {tab === "finances" && <FinanceTab />}
          {tab === "couts-ia" && <AiCostsTab onOpenUser={openUser} />}
        </div>
      </div>
      {userId && (
        <Suspense fallback={<div className="drawer-backdrop"><Skeleton height={200} /></div>}>
          <UserDrawer userId={userId} onClose={() => openUser(null)} />
        </Suspense>
      )}
    </div>
  );
}
