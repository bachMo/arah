import { useMutation, useQuery } from "@tanstack/react-query";
import { CreditCard, Cpu, HeartHandshake, MessageCircle, QrCode, Server } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Field, Input, Notice, Skeleton, Toggle } from "../components/ui";
import { DirectPay, type DirectMethod } from "../components/DirectPay";
import { api, errorMessage } from "../lib/api";
import { formatDate, formatNumber, monthLabel } from "../lib/format";
import { useConfig, useDocumentTitle } from "../lib/hooks";
import { useToast } from "../lib/toast";
import type { Transparency } from "../lib/types";
import { t } from "../i18n";

const PRESETS = [1000, 2500, 5000, 10000, 25000];
const xof = (v: number) =>
  t("{number} F CFA", {
    number: formatNumber(v),
  });

function History({ data }: { data: Transparency["history"] }) {
  const max = Math.max(1, ...data.flatMap((m) => [m.costs_xof, m.donations_xof]));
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
          </div>
          <span className="history-label">{monthLabel(m.month)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Support() {
  useDocumentTitle(t("Soutenir Arah!"));
  const { data: config } = useConfig();
  const toast = useToast();
  const [params] = useSearchParams();
  const [amount, setAmount] = useState(5000);
  const [custom, setCustom] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [method, setMethod] = useState<DirectMethod | null>(null);
  const query = useQuery({ queryKey: ["transparency"], queryFn: () => api.get<Transparency>("/transparency") });

  const checkout = useMutation({
    mutationFn: () =>
      api.post<{ redirect_url: string }>("/donations/checkout", {
        amount_xof: custom ? Number(custom) : amount,
        donor_name: name,
        message,
        is_public: isPublic,
      }),
    onSuccess: ({ redirect_url }) => {
      window.location.href = redirect_url;
    },
  });

  const month = query.data?.month;
  const goal = Math.max(month?.costs_xof ?? 0, config?.donations.monthly_goal_xof ?? 0);
  const coverage = goal ? Math.min(100, Math.round(((month?.donations_xof ?? 0) / goal) * 100)) : 0;
  const finalAmount = custom ? Number(custom) : amount;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (finalAmount >= 500) checkout.mutate();
  };
  const directs = (["wave", "orange_money"] as const).filter((m) => config?.donations[m]);
  const pick = (m: DirectMethod) => {
    if (finalAmount < 500) return toast.show(t("Le don minimum est de 500 F CFA."), "error");
    setMethod(m);
  };

  return (
    <div className="page support-page">
      <div className="container">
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
                "Arah! est gratuit pour tout le monde et le restera. Le serveur, l'IA et bientôt les messages WhatsApp ont un coût : chaque don, même petit, permet à l'agent de continuer à veiller pour des milliers de structures.",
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
                  <strong className="tnum">{xof(month.donations_xof)}</strong>
                  <span className="muted">
                    {t("reçus sur {xof}", {
                      xof: xof(goal),
                    })}
                  </span>
                </div>
                <div className="meter-bar meter-bar-lg">
                  <span style={{ width: `${coverage}%` }} />
                </div>
                <ul className="cost-lines">
                  {month.lines.map((l) => (
                    <li key={l.label}>
                      <span>{t(l.label)}</span>
                      <strong className="tnum">{xof(l.amount_xof)}</strong>
                    </li>
                  ))}
                  <li>
                    <span>{t("Modèles d'IA")}</span>
                    <strong className="tnum">{xof(month.llm_xof)}</strong>
                  </li>
                  <li className="total">
                    <span>{t("Total des coûts")}</span>
                    <strong className="tnum">{xof(month.costs_xof)}</strong>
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
              <div className="amounts">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="chip"
                    aria-pressed={!custom && amount === p}
                    onClick={() => (setAmount(p), setCustom(""))}
                  >
                    {t("{number} F", {
                      number: formatNumber(p),
                    })}
                  </button>
                ))}
              </div>
              <Field label={t("Autre montant (F CFA)")} htmlFor="custom">
                <Input
                  id="custom"
                  inputMode="numeric"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 7))}
                  placeholder={t("Ex. 3000")}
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
              {finalAmount > 0 && finalAmount < 500 && (
                <p className="tiny muted">{t("Le don minimum est de 500 F CFA.")}</p>
              )}
              {directs.length > 0 && (
                <div className="pay-methods">
                  <span className="field-label">{t("Choisis comment donner")}</span>
                  {directs.map((m) => (
                    <button key={m} type="button" className={`pay-method pay-${m}`} onClick={() => pick(m)}>
                      <span className="pay-mark" aria-hidden />
                      <span className="pay-name">
                        <strong>{m === "wave" ? "Wave" : "Orange Money"}</strong>
                        <span className="tiny muted">{t("QR code ou numéro")}</span>
                      </span>
                      <span className="pay-go">
                        <QrCode aria-hidden />
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {config?.donations.paytech && (
                <>
                  {checkout.isError && <Notice tone="error">{errorMessage(checkout.error)}</Notice>}
                  <Button
                    type="submit"
                    variant={directs.length ? "soft" : "signal"}
                    size="lg"
                    block
                    loading={checkout.isPending}
                    disabled={finalAmount < 500}
                    icon={<CreditCard />}
                  >
                    {t("Payer par carte ou autre moyen")}
                  </Button>
                </>
              )}
              {config && !directs.length && !config.donations.paytech && (
                <Notice tone="info">{t("Les dons seront bientôt ouverts. Merci de ta patience !")}</Notice>
              )}
            </form>
          )}

          <div className="stack" style={{ ["--gap" as string]: "20px" }}>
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
