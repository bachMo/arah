import { ArrowRight, CalendarRange, Compass, Handshake, Map as MapIcon, Rocket } from "lucide-react";
import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useDocumentTitle } from "../lib/hooks";
import { t } from "../i18n";
import { CalendarView } from "./constellation/CalendarView";
import { DiscoverView } from "./constellation/DiscoverView";
import { MapView } from "./constellation/MapView";
import { PartnersView } from "./constellation/PartnersView";
import { useConstellation } from "./constellation/shared";

type View = "carte" | "decouvrir" | "calendrier" | "partenaires";

const VIEWS: { value: View; label: string; hint: string; icon: ReactNode }[] = [
  { value: "carte", label: "Carte", hint: "Les galaxies d'offres", icon: <MapIcon /> },
  { value: "decouvrir", label: "Ce que tu rates", hint: "Tes angles morts", icon: <Compass /> },
  { value: "calendrier", label: "Calendrier", hint: "Les appels qui reviennent", icon: <CalendarRange /> },
  { value: "partenaires", label: "Partenaires", hint: "Répondre à plusieurs", icon: <Handshake /> },
];

export default function ConstellationPage() {
  useDocumentTitle(t("Constellation des offres"));
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find((v) => v.value === params.get("vue"))?.value ?? "carte";
  const [past, setPast] = useState(false);
  const map = useConstellation(past);

  const go = (next: View) => {
    const query = new URLSearchParams(params);
    if (next === "carte") query.delete("vue");
    else query.set("vue", next);
    if (next !== "partenaires") query.delete("offre");
    if (next !== "carte") query.delete("galaxie");
    setParams(query);
  };

  return (
    // La carte occupe tout l'écran, titre et onglets flottent par-dessus : on explore le cosmos.
    <div className={clsx("cst", view === "carte" && "is-immersive")}>
      <header className="cst-head">
        <div className="cst-title">
          <span className="eyebrow">{t("Constellation")}</span>
          <h1>
            {map.data?.personal ? t("Ta carte") : t("La carte")} <span className="serif">{t("des opportunités")}</span>
          </h1>
          {/* L'entrée dans l'univers 3D est l'expérience phare : visible dès l'arrivée, sur toutes les vues. */}
          <Link to="/constellation/univers" className="cst-enter">
            <span className="cst-enter-icon" aria-hidden>
              <Rocket />
            </span>
            <span className="cst-enter-text">
              <strong>{t("Entrer dans l'univers")}</strong>
              <span>{t("Explore les offres en 3D")}</span>
            </span>
            <ArrowRight className="cst-enter-arrow" aria-hidden />
          </Link>
        </div>
        <nav className="cst-tabs" role="tablist" aria-label={t("Vues de la constellation")}>
          {VIEWS.map((v) => (
            <button
              key={v.value}
              type="button"
              role="tab"
              aria-selected={view === v.value}
              className="cst-tab"
              onClick={() => go(v.value)}
            >
              <span className="cst-tab-icon" aria-hidden>
                {v.icon}
              </span>
              <span className="cst-tab-text">
                <strong>{t(v.label)}</strong>
                <span>{t(v.hint)}</span>
              </span>
            </button>
          ))}
        </nav>
      </header>

      <div className="cst-body" role="tabpanel">
        {view === "carte" && <MapView data={map.data} loading={map.isLoading} past={past} onPast={setPast} />}
        {view === "decouvrir" && <DiscoverView />}
        {view === "calendrier" && <CalendarView />}
        {view === "partenaires" && <PartnersView />}
      </div>
    </div>
  );
}
