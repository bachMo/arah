export type Daily = { day: string; count: number }[];

export type AdminStats = {
  days: number;
  users: {
    total: number;
    verified: number;
    suspended: number;
    admins: number;
    new_7d: number;
    new_30d: number;
    active_today: number;
    active_7d: number;
    active_30d: number;
    with_profile: number;
    google: number;
    alerts_on: number;
    by_kind: Record<string, number>;
    by_org_type: Record<string, number>;
    by_locale: Record<string, number>;
    by_frequency: Record<string, number>;
    signups: Daily;
  };
  opportunities: {
    total: number;
    open: number;
    new_7d: number;
    by_kind: Record<string, number>;
    by_source: { name: string; count: number }[];
    collected: Daily;
  };
  engagement: {
    matches: number;
    notified: number;
    seen: number;
    by_status: Record<string, number>;
    feedback: Record<string, number>;
    engaged_users: number;
    preparations: number;
    vault_documents: number;
    status_changes: Daily;
  };
  agent: {
    runs: number;
    failed_runs: number;
    emails: number;
    reminders: number;
    llm_calls: number;
    llm_cost_usd: number;
    llm_by_purpose: { purpose: string; calls: number; cost_usd: number }[];
    last_run_at: string | null;
  };
  money: { donations_paid_xof: number; donations_count: number; pending_jobs: number };
};

export type AdminUser = {
  id: string;
  email: string;
  full_name: string;
  locale: string;
  is_verified: boolean;
  is_admin: boolean;
  is_active: boolean;
  auth: "google" | "password" | "both";
  created_at: string;
  last_login_at: string | null;
  last_digest_at: string | null;
  alert_frequency: "daily" | "weekly" | "off";
  alert_email: boolean;
  profile: {
    kind: string;
    name: string;
    org_type: string;
    job_title: string;
    sectors: string[];
    countries: string[];
  } | null;
  matches: number;
  engaged: number;
  feedback: number;
  preparations: number;
  documents: number;
};

export type AdminUserDetail = AdminUser & {
  alert_min_score: number;
  reminders_enabled: boolean;
  whatsapp: boolean;
  liked: number;
  disliked: number;
  notified: number;
  llm_calls: number;
  llm_cost_usd: number;
  profile_detail: {
    kind: string;
    name: string;
    org_type: string;
    job_title: string;
    description: string;
    sectors: string[];
    skills: string[];
    countries: string[];
    keywords_include: string[];
    keywords_exclude: string[];
    opportunity_kinds: string[];
    contract_types: string[];
    experience_level: string | null;
    remote_ok: boolean;
    budget_min: number | null;
    budget_max: number | null;
    team_size: number | null;
    updated_at: string;
  } | null;
  matches_list: {
    id: string;
    opportunity_id: string;
    title: string;
    issuer: string;
    kind: string;
    score: number;
    status: string;
    feedback: string | null;
    notified_at: string | null;
    seen_at: string | null;
    updated_at: string;
    deadline_at: string | null;
  }[];
  preparations_list: { opportunity_id: string; title: string; method: string; validated_at: string | null; updated_at: string }[];
  documents_list: { doc_type: string; label: string; expires_on: string | null }[];
  notifications_list: { kind: string; channel: string; created_at: string }[];
  submissions_list: { id: string; title: string; company: string; status: string; created_at: string }[];
};

export type UserList = { total: number; page: number; page_size: number; items: AdminUser[] };

export type ActivityEvent = {
  at: string;
  type: "signup" | "status" | "feedback" | "preparation" | "document" | "job_post" | "donation" | "run";
  user?: { id: string; email: string; name: string };
  opportunity?: { id: string; title: string };
  status?: string;
  feedback?: string | null;
  detail?: string;
  amount_xof?: number;
  stats?: Record<string, number>;
};

export const STATUS_LABELS: Record<string, string> = {
  new: "Proposée",
  interested: "Intéressé",
  preparing: "En préparation",
  submitted: "Envoyé",
  won: "Gagné",
  lost: "Perdu",
  ignored: "Écartée",
};

export const KIND_LABELS: Record<string, string> = {
  organization: "Organisation",
  candidate: "Candidat",
  recruiter: "Recruteur",
  none: "Sans profil",
};

export const LOCALE_LABELS: Record<string, string> = { fr: "Français", en: "English", es: "Español" };

export type LlmCostCall = {
  id: string;
  created_at: string;
  purpose: string;
  provider: string;
  model: string;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  cost_xof: number;
  cost_estimated: boolean;
  generation_id: string;
  duration_ms: number;
  ok: boolean;
  error: string;
  user_id: string | null;
  user_email: string | null;
  run_id: string | null;
};

export type LlmCosts = {
  usd_to_xof: number;
  days: number;
  totals: {
    calls: number;
    failed: number;
    estimated: number;
    cost_usd: number;
    cost_xof: number;
    avg_cost_usd: number;
    tokens_in: number;
    tokens_out: number;
    avg_ms: number;
  };
  month: { cost_usd: number; cost_xof: number };
  daily: { day: string; calls: number; cost_usd: number; cost_xof: number }[];
  by_purpose: {
    purpose: string;
    calls: number;
    failed: number;
    cost_usd: number;
    cost_xof: number;
    avg_cost_usd: number;
    avg_ms: number;
    avg_tokens: number;
  }[];
  by_model: { model: string; calls: number; cost_usd: number; cost_xof: number }[];
  calls: LlmCostCall[];
  filtered_calls: number;
};

/** Libellés des opérations qui font appel à l'IA. */
export const PURPOSE_LABELS: Record<string, string> = {
  enrich: "Analyse des offres",
  match: "Recommandations personnalisées",
  write: "Brouillons de réponse",
  profile: "Lecture des profils et CV",
};
