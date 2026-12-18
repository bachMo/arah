import { useMutation, useQuery } from "@tanstack/react-query";
import { CodeXml, CreditCard, Cpu, HeartHandshake, MessageCircle, QrCode, Send, Server, Smartphone } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Field, Input, Notice, Skeleton, Toggle } from "../components/ui";
import { DirectPay, PayLogo, type DirectMethod } from "../components/DirectPay";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate, formatNumber, monthLabel } from "../lib/format";
import { useConfig, useDocumentTitle } from "../lib/hooks";
import { useToast } from "../lib/toast";
import type { DonationState, Transparency } from "../lib/types";
import { t } from "../i18n";

const xof = (v: number) =>
  t("{number} F CFA", {
    number: formatNumber(v),
  });

/** Libellés lisibles des opérations qui font appel à l'IA. */
const AI_PURPOSES: Record<string, string> = {
  enrich: "Analyse des offres",
  match: "Recommandations personnalisées",
  write: "Brouillons de réponse",
  profile: "Lecture des profils et CV",
};

function History({ data }: { data: Transparency["history"] }) {
  const max = Math.max(1, ...data.flatMap((m) => [m.costs_xof, m.donations_xof, m.work_xof ?? 0]));
  return (
    <div className="history-chart" role="img" aria-label={t("Coûts et dons des six derniers mois")}>
      {data.map((m) => (
        <div key={m.month} className="history-col">
          <div className="history-bars">
            <span
              className="bar-cost"
              style={{ height: `${(m.costs_xof / max) * 100}%` }}
              title={t("Coûts : {xof}", {
                xof: xof(m.costs_xof),
              })}
            />
            <span
              className="bar-don"
              style={{ height: `${(m.donations_xof / max) * 100}%` }}
              title={t("Dons : {xof}", {
                xof: xof(m.donations_xof),
              })}
            />
            <span
              className="bar-work"
              style={{ height: `${((m.work_xof ?? 0) / max) * 100}%` }}
              title={t("Travail rémunéré : {xof}", { xof: xof(m.work_xof ?? 0) })}
            />
          </div>
          <span className="history-label">{monthLabel(m.month)}</span>
        </div>
      ))}
    </div>
  );
}

/** Retour de la page de paiement en ligne : on suit l'arrivée du don jusqu'à sa confirmation. */
function OnlineReturn({ ref_ }: { ref_: string }) {
  const state = useQuery({
    queryKey: ["donation", ref_],
    queryFn: () => api.get<DonationState>(`/donations/${encodeURIComponent(ref_)}`),
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 4000 : false),
  });
  if (state.data?.status === "paid") {
    return (
      <Notice tone="success" icon={<HeartHandshake />}>
        {t("Ton don de {xof} est bien arrivé. Merci infiniment !", { xof: xof(state.data.amount_xof) })}
      </Notice>
    );
  }
  if (state.data?.status === "cancelled") {
    return <Notice tone="info">{t("Le paiement n'a pas abouti. Aucun montant n'a été débité.")}</Notice>;
  }
  return <Notice tone="info">{t("On vérifie ton paiement auprès de l'opérateur…")}</Notice>;
}

export default function Support() {
  useDocumentTitle(t("Soutenir Arah!"));
  const { data: config } = useConfig();
  const toast = useToast();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [custom, setCustom] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [method, setMethod] = useState<DirectMethod | null>(null);
  const query = useQuery({ queryKey: ["transparency"], queryFn: () => api.get<Transparency>("/transparency") });

  const checkout = useMutation({
    mutationFn: () =>
      api.post<{ redirect_url: string }>(online === "paydunya" ? "/donations/paydunya" : "/donations/checkout", {
        amount_xof: finalAmount,
        donor_name: name,
        message,
        is_public: isPublic,
      }),
    onSuccess: ({ redirect_url }) => {
      window.location.href = redirect_url;
    },
  });

  const month = query.data?.month;
  const costs = month?.costs_xof ?? 0;
  const donations = month?.donations_xof ?? 0;
  // Les dons couvrent d'abord les coûts du mois ; ce qui reste rémunère le travail sur Arah!.
  const work = month?.work_xof ?? Math.max(0, donations - costs);
  const coverage = costs > 0 ? Math.min(100, Math.round((donations / costs) * 100)) : donations > 0 ? 100 : 0;
  const aiLines = month?.llm_lines ?? [];
  const finalAmount = Number(custom) || 0;
  const paydunya = config?.donations.paydunya;
  // En mode démonstration, le paiement PayDunya n'est proposé qu'aux administrateurs, pour tester.
  const online =
    paydunya === "live" || (paydunya === "test" && user?.is_admin)
      ? "paydunya"
      : config?.donations.paytech
        ? "paytech"
        : null;

  const needAmount = () => {
    if (finalAmount > 0) return true;
    toast.show(t("Indique le montant que tu veux donner."), "error");
    document.getElementById("custom")?.focus();
    return false;
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (online && needAmount()) checkout.mutate();
  };
  const directs = (["wave", "orange_money"] as const).filter((m) => config?.donations[m]);
  const pick = (m: DirectMethod) => {
    if (needAmount()) setMethod(m);
  };

  return (
    <div className="page support-page">
      <div className="container">
        {params.get("don") && <OnlineReturn ref_={params.get("don")!} />}
        {params.get("merci") && (
          <Notice tone="success" icon={<HeartHandshake />}>
            {t("Merci infiniment pour ton don ! Il apparaîtra dans le compteur dès sa confirmation par PayTech.")}
          </Notice>
        )}
        {params.get("annule") && (
          <Notice tone="info">{t("Le paiement a été annulé. Aucun montant n'a été débité.")}</Notice>
        )}

        <div className="support-hero">
          <div>
            <span className="eyebrow">{t("Soutenir le projet")}</span>
            <h1 className="page-title">
              {t("Garde le guetteur")} <span className="serif">{t("éveillé.")}</span>
            </h1>
            <p className="lead">
              {t(
                "Arah! est gratuit pour tout le monde et le restera. Tes dons servent à deux choses : payer ce qui fait tourner la plateforme, et rémunérer le travail de celui qui la construit et la fait vivre au quotidien.",
              )}
            </p>
            <div className="fund-list">
              <div>
                <Server />
                <span>
                  <strong>{t("Le serveur")}</strong> {t("qui fait tourner l'agent chaque matin")}
                </span>
              </div>
              <div>
                <Cpu />
                <span>
                  <strong>{t("L'IA")}</strong> {t("qui résume, note et rédige les brouillons")}
                </span>
              </div>
              <div>
                <MessageCircle />
                <span>
                  <strong>{t("Les alertes WhatsApp")}</strong>
                  {t(", activées dès que les dons couvrent les frais de Meta")}
                </span>
              </div>
              <div className="fund-work">
                <CodeXml />
                <span>
                  <strong>{t("Le travail sur Arah!")}</strong>{" "}
                  {t("conception, code, nouvelles sources, corrections et support, assurés aujourd'hui par une seule personne")}
                </span>
              </div>
            </div>
          </div>

          <div className="card card-pad meter-card">
            <span className="card-label">
              {month
                ? t("Ce mois-ci · {monthlabel}", {
                    monthlabel: monthLabel(query.data!.history.at(-1)!.month),
                  })
                : t("Ce mois-ci")}
            </span>
            {month ? (
              <>
                <div className="meter-big">
                  <strong className="tnum">{xof(donations)}</strong>
                  <span className="muted">{t("reçus ce mois-ci")}</span>
                </div>

                <section className="split-block">
                  <div className="split-head">
                    <span>{t("Coûts du mois")}</span>
                    <strong className="tnum">{xof(costs)}</strong>
                  </div>
                  <div
                    className="meter-bar"
                    role="progressbar"
                    aria-label={t("Coûts du mois couverts par les dons")}
                    aria-valuenow={coverage}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span style={{ width: `${coverage}%` }} />
                  </div>
                  <p className="tiny muted">
                    {coverage >= 100
                      ? t("Coûts couverts à 100 %. Merci !")
                      : t("Coûts couverts à {coverage} %", { coverage })}
                  </p>
                  <ul className="cost-lines">
                    {month.lines.map((l) => (
                      <li key={l.label}>
                        <span>{t(l.label)}</span>
                        <strong className="tnum">{xof(l.amount_xof)}</strong>
                      </li>
                    ))}
                    {aiLines.length ? (
                      aiLines.map((l) => (
                        <li key={l.purpose}>
                          <span>
                            {t("IA · {label}", { label: t(AI_PURPOSES[l.purpose] ?? "Autres usages de l'IA") })}
                          </span>
                          <strong className="tnum">{xof(l.amount_xof)}</strong>
                        </li>
                      ))
                    ) : (
                      <li>
                        <span>{t("Modèles d'IA")}</span>
                        <strong className="tnum">{xof(month.llm_xof)}</strong>
                      </li>
                    )}
                  </ul>
                </section>

                <section className="split-block split-work">
                  <div className="split-head">
                    <span>{t("Travail sur Arah!")}</span>
                    <strong className="tnum">{xof(work)}</strong>
                  </div>
                  <p className="small muted">
                    {t("La part des dons qui reste une fois les coûts payés. Elle rémunère le développement, les nouvelles sources et la maintenance.")}
                  </p>
                </section>

                <ul className="cost-lines">
                  <li className="total">
                    <span>{t("Total des dons")}</span>
                    <strong className="tnum">{xof(donations)}</strong>
                  </li>
                </ul>

                {query.data && <History data={query.data.history} />}
                <div className="legend-inline">
                  <span>
                    <i className="cost" /> {t("coûts")}
                  </span>
                  <span>
                    <i className="don" /> {t("dons")}
                  </span>
                  <span>
                    <i className="work" /> {t("travail rémunéré")}
                  </span>
                </div>
              </>
            ) : (
              <Skeleton height={260} />
            )}
          </div>
        </div>

        <div className="donate-grid">
          {method && config?.donations[method] ? (
            <DirectPay
              method={method}
              number={config.donations[method]!}
              amount={finalAmount}
              holder={config.donations.account_name}
              link={config.donations[`${method}_link`]}
              donor={{ donor_name: name, message, is_public: isPublic }}
              onBack={() => setMethod(null)}
            />
          ) : (
            <form className="card card-pad stack donate-form" onSubmit={submit}>
              <h2 className="card-title">{t("Faire un don")}</h2>
              <Field
                label={t("Montant de ton don (F CFA)")}
                htmlFor="custom"
                hint={t("Donne ce que tu veux : chaque franc compte.")}
              >
                <Input
                  id="custom"
                  inputMode="numeric"
                  autoComplete="off"
                  value={custom}
                  onChange={(e) =>
                    setCustom(
                      e.target.value
                        .replace(/\D/g, "")
                        .replace(/^0+/, "")
                        .slice(0, 7),
                    )
                  }
                />
              </Field>
              <div className="form-grid">
                <Field label={t("Ton nom (facultatif)")} htmlFor="dname">
                  <Input id="dname" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field label={t("Un petit mot (facultatif)")} htmlFor="dmsg">
                  <Input id="dmsg" value={message} maxLength={280} onChange={(e) => setMessage(e.target.value)} />
                </Field>
              </div>
              <label className="setting-row" style={{ padding: 0, border: 0 }}>
                <span className="small">{t("Afficher mon nom et mon message parmi les donateurs")}</span>
                <Toggle label={t("Don public")} checked={isPublic} onChange={setIsPublic} />
              </label>
              {directs.length > 0 && (
                <div className="pay-methods">
                  <span className="field-label">{t("Choisis comment donner")}</span>
                  {directs.map((m) => (
                    <button key={m} type="button" className={`pay-method pay-${m}`} onClick={() => pick(m)}>
                      <PayLogo method={m} />
                      <span className="pay-name">
                        <strong>{m === "wave" ? "Wave" : "Orange Money"}</strong>
                        <span className="tiny muted">
                          {config?.donations[`${m}_link`] ? t("QR code ou numéro") : t("Envoi au numéro")}
                        </span>
                      </span>
                      <span className="pay-go">
                        {config?.donations[`${m}_link`] ? <QrCode aria-hidden /> : <Send aria-hidden />}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {online && (
                <>
                  {checkout.isError && <Notice tone="error">{errorMessage(checkout.error)}</Notice>}
                  <Button
                    type="submit"
                    variant={directs.length ? "soft" : "signal"}
                    size="lg"
                    block
                    loading={checkout.isPending}
                    icon={online === "paydunya" ? <Smartphone /> : <CreditCard />}
                  >
                    {online === "paydunya"
                      ? t("Payer en ligne : Wave, Orange Money ou carte")
                      : t("Payer par carte ou autre moyen")}
                  </Button>
                  {online === "paydunya" && paydunya === "test" && (
                    <p className="tiny muted center">
                      {t("Mode test : visible des administrateurs seulement, aucun argent ne circule.")}
                    </p>
                  )}
                </>
              )}
              {config && !directs.length && !online && (
                <Notice tone="info">{t("Les dons seront bientôt ouverts. Merci de ta patience !")}</Notice>
              )}
            </form>
          )}

          <div className="stack" style={{ ["--gap" as string]: "20px" }}>
            <section className="card card-pad don-flow">
              <span className="card-label">{t("Où va ton don ?")}</span>
              <ol>
                <li>
                  <strong>{t("D'abord, les coûts du mois.")}</strong>
                  <span className="small muted">
                    {t("Serveur, modèles d'IA et bientôt WhatsApp : tant qu'ils ne sont pas couverts, chaque don y va en priorité.")}
                  </span>
                </li>
                <li>
                  <strong>{t("Ensuite, le travail sur Arah!")}</strong>
                  <span className="small muted">
                    {t("Une fois les coûts couverts, le reste rémunère les heures passées à développer, ajouter des sources, corriger et répondre aux utilisateurs. C'est ce qui permet au projet de durer et de s'améliorer.")}
                  </span>
                </li>
              </ol>
              <p className="tiny muted">
                {t("Tout reste visible : chaque mois, le compteur montre ce qui a couvert les coûts et ce qui a rémunéré le travail.")}
              </p>
            </section>
            <section className="card card-pad">
              <span className="card-label">{t("Ils font vivre Arah!")}</span>
              {query.data?.donors.length ? (
                <ul className="donors">
                  {query.data.donors.map((d, i) => (
                    <li key={`${d.name}-${i}`}>
                      <span className="donor-avatar">{d.name.slice(0, 1).toUpperCase()}</span>
                      <div>
                        <strong>{d.name}</strong>
                        {d.message && <span className="small muted">« {d.message} »</span>}
                      </div>
                      <span className="tiny muted">{d.date ? formatDate(d.date, { year: undefined }) : ""}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="small muted" style={{ marginTop: 10 }}>
                  {t("Sois la première personne à soutenir le projet ce mois-ci.")}
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
