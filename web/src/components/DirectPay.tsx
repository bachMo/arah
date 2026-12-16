import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, ExternalLink, HeartHandshake, Phone } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "../i18n";
import { api, errorMessage } from "../lib/api";
import { formatNumber } from "../lib/format";
import { useToast } from "../lib/toast";
import type { DonationState } from "../lib/types";
import { Button, Field, Input, Notice } from "./ui";

export type DirectMethod = "wave" | "orange_money";

const BRAND: Record<DirectMethod, { name: string; app: string }> = {
  wave: { name: "Wave", app: "Wave" },
  orange_money: { name: "Orange Money", app: "Max it" },
};

/**
 * Logo officiel de l'opérateur, déposé dans public/paiement/ (wave.png, orange_money.png).
 * Tant que le fichier manque, la pastille aux couleurs de l'opérateur reste affichée.
 */
export function PayLogo({ method }: { method: DirectMethod }) {
  const [missing, setMissing] = useState(false);
  return (
    <span className="pay-mark" aria-hidden>
      {!missing && <img src={`/paiement/${method}.png`} alt="" onError={() => setMissing(true)} />}
    </span>
  );
}

/** QR code net, dessiné à partir du lien de paiement (la bibliothèque n'est chargée qu'ici). */
function useQrSvg(link?: string | null) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setSvg(null);
    if (!link) return;
    import("qrcode")
      .then((qr) => qr.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" }))
      .then((out) => alive && setSvg(out))
      .catch(() => alive && setSvg(null));
    return () => {
      alive = false;
    };
  }, [link]);
  return svg;
}

/**
 * Seuls les liens marchands Wave (pay.wave.com) sont de vraies pages web : sur téléphone,
 * ils ouvrent directement l'application. Les liens des QR personnels ne servent qu'au scanner.
 */
export function openableLink(link?: string | null): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    return url.protocol === "https:" && url.hostname === "pay.wave.com" ? url.href : null;
  } catch {
    return null;
  }
}

/** « +221783727298 » devient « +221 78 372 72 98 ». */
export function formatPhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("221") ? digits.slice(3) : digits;
  if (local.length !== 9) return raw;
  const parts = [local.slice(0, 2), local.slice(2, 5), local.slice(5, 7), local.slice(7)].join(" ");
  return digits.startsWith("221") ? `+221 ${parts}` : parts;
}

type Donor = { donor_name: string; message: string; is_public: boolean };

/** Don direct : QR code et numéro du compte Wave ou Orange Money, puis déclaration de l'envoi. */
export function DirectPay({
  method,
  number,
  amount,
  donor,
  holder,
  link,
  onBack,
}: {
  method: DirectMethod;
  number: string;
  holder?: string | null;
  link?: string | null;
  amount: number;
  donor: Donor;
  onBack: () => void;
}) {
  const toast = useToast();
  const brand = BRAND[method];
  const svg = useQrSvg(link);
  const open = openableLink(link);
  const xof = t("{number} F CFA", { number: formatNumber(amount) });
  const pretty = formatPhone(number);

  const [payer, setPayer] = useState("");
  const declare = useMutation({
    mutationFn: () =>
      api.post<DonationState>("/donations/declare", { ...donor, amount_xof: amount, method, payer_phone: payer }),
  });

  const copy = () =>
    navigator.clipboard.writeText(number.replace(/\s/g, "")).then(
      () => toast.show(t("Numéro copié")),
      () => toast.show(t("Copie impossible"), "error"),
    );

  if (declare.isSuccess) {
    return (
      <section className={`card card-pad pay-panel pay-${method} pay-done`} aria-live="polite">
        <span className="pay-done-icon">
          <HeartHandshake aria-hidden />
        </span>
        <h2 className="card-title">{t("Merci infiniment !")}</h2>
        <p className="muted">
          {t(
            "Ton don de {xof} par {name} sera ajouté au compteur dès que j'aurai vu le transfert arriver, en général dans la journée.",
            { xof, name: brand.name },
          )}
        </p>
        <Button variant="ghost" icon={<ArrowLeft />} onClick={onBack}>
          {t("Revenir à la page")}
        </Button>
      </section>
    );
  }

  return (
    <section className={`card card-pad pay-panel pay-${method}`} aria-labelledby="pay-title">
      <button type="button" className="pay-back" onClick={onBack}>
        <ArrowLeft aria-hidden />
        {t("Changer le montant ou le moyen")}
      </button>
      <div className="pay-head">
        <PayLogo method={method} />
        <h2 id="pay-title" className="card-title">
          {t("Envoie {xof} avec {name}", { xof, name: brand.name })}
        </h2>
      </div>

      <div className="pay-body">
        {link && (
          <figure className="pay-qr">
            <div
              className="pay-qr-code"
              role="img"
              aria-label={t("QR code {name} pour envoyer ton don", { name: brand.name })}
              // SVG produit localement par la bibliothèque qrcode à partir du lien configuré.
              dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
            />
            <figcaption className="tiny muted">
              {t("Scanne-le avec l'application {app}.", { app: brand.app })}
            </figcaption>
          </figure>
        )}

        <div className="pay-steps">
          <ol>
            <li>
              {link
                ? t("Ouvre {app} et scanne le QR code, ou envoie au numéro ci-dessous.", { app: brand.app })
                : t("Ouvre {app} et envoie au numéro ci-dessous.", { app: brand.app })}
            </li>
            <li>{t("Saisis {xof} et valide le transfert.", { xof })}</li>
            <li>{t("Reviens ici et touche « J'ai envoyé mon don ».")}</li>
          </ol>

          <div className="pay-number">
            <div>
              <span className="tiny muted">
                {holder
                  ? t("Numéro {name} · {holder}", { name: brand.name, holder })
                  : t("Numéro {name}", { name: brand.name })}
              </span>
              <strong className="mono">{pretty}</strong>
            </div>
            <button type="button" className="btn btn-soft btn-sm" onClick={copy}>
              <Copy aria-hidden />
              {t("Copier")}
            </button>
          </div>
          {open && (
            <a className="btn btn-signal pay-open" href={open} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden />
              {t("Payer avec {app}", { app: brand.app })}
            </a>
          )}
          {method === "orange_money" && (
            <a className="pay-ussd small" href="tel:%23144%23">
              <Phone aria-hidden />
              {t("Sans application : compose #144#")}
            </a>
          )}
        </div>
      </div>

      <Field
        label={t("Numéro qui envoie le don (facultatif)")}
        htmlFor="payer"
        hint={t("Il m'aide à retrouver ton transfert. Il n'est jamais affiché.")}
      >
        <Input
          id="payer"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={payer}
          maxLength={20}
          onChange={(e) => setPayer(e.target.value.replace(/[^\d+ ]/g, ""))}
        />
      </Field>

      {declare.isError && <Notice tone="error">{errorMessage(declare.error)}</Notice>}
      <Button
        variant="signal"
        size="lg"
        block
        icon={<Check />}
        loading={declare.isPending}
        onClick={() => declare.mutate()}
      >
        {t("J'ai envoyé mon don")}
      </Button>
      <p className="tiny muted center">
        {t("Ton don apparaît dans le compteur public une fois le transfert vérifié.")}
      </p>
    </section>
  );
}
