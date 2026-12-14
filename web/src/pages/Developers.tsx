import clsx from "clsx";
import { Bot, Check, Copy, KeyRound, Lock, Plug, Sparkles } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { GithubIcon } from "../components/icons";
import { useDocumentTitle } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { t } from "../i18n";

type Client = "claude" | "chatgpt" | "claude-code" | "cursor" | "vscode";

const CLIENTS: { value: Client; label: string }[] = [
  { value: "claude", label: "Claude" },
  { value: "chatgpt", label: "ChatGPT" },
  { value: "claude-code", label: "Claude Code" },
  { value: "cursor", label: "Cursor" },
  { value: "vscode", label: "VS Code" },
];

const TOOLS: { name: string; text: string }[] = [
  {
    name: "search_opportunities",
    text: "Cherche dans les offres ouvertes, par mots-clés, type, secteur, pays ou date limite.",
  },
  { name: "get_opportunity", text: "Lit une offre en entier : résumé, pièces à fournir, conditions, liens." },
  { name: "upcoming_deadlines", text: "Liste les offres dont la date limite tombe dans les prochains jours." },
  { name: "market_overview", text: "Donne l'aperçu du marché : secteurs, pays, bailleurs les plus actifs." },
  { name: "list_filters", text: "Donne les valeurs acceptées pour les types, secteurs et pays." },
  { name: "sources_status", text: "Montre les sources suivies et le dernier passage de l'agent." },
];

const PROMPTS = [
  "Quels appels d'offres en numérique au Sénégal se terminent dans les 15 prochains jours ?",
  "Trouve des financements pour une association de femmes au Mali et résume les pièces à fournir.",
  "Montre-moi les offres d'emploi de développeur en télétravail ouvertes depuis l'Afrique de l'Ouest.",
  "Quels bailleurs publient le plus d'offres dans l'agriculture en ce moment ?",
];

function CopyButton({ value, label }: { value: string; label: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => {
        setDone(true);
        toast.show(t("Copié"));
        window.setTimeout(() => setDone(false), 1800);
      },
      () => toast.show(t("Copie impossible"), "error"),
    );
  return (
    <button type="button" className={clsx("mcp-copy", done && "is-done")} onClick={copy} aria-label={label}>
      {done ? <Check /> : <Copy />}
      <span>{done ? t("Copié") : t("Copier")}</span>
    </button>
  );
}

function Code({ value, label }: { value: string; label: string }) {
  return (
    <div className="mcp-code">
      <pre>
        <code>{value}</code>
      </pre>
      <CopyButton value={value} label={label} />
    </div>
  );
}

function Steps({ client, url }: { client: Client; url: string }) {
  if (client === "claude") {
    return (
      <ol className="mcp-steps">
        <li>{t("Ouvre Claude (site ou application), puis Réglages › Connecteurs.")}</li>
        <li>{t("Choisis « Ajouter un connecteur personnalisé ».")}</li>
        <li>{t("Nomme-le Arah! et colle l'adresse du serveur. Aucune clé n'est demandée.")}</li>
        <li>{t("Dans une conversation, active Arah! depuis le menu des outils, puis pose ta question.")}</li>
      </ol>
    );
  }
  if (client === "chatgpt") {
    return (
      <ol className="mcp-steps">
        <li>{t("Ouvre ChatGPT, puis Réglages › Applications et connecteurs.")}</li>
        <li>{t("Dans les paramètres avancés, active le mode développeur.")}</li>
        <li>{t("Crée un connecteur : nom Arah!, adresse du serveur ci-dessus, sans authentification.")}</li>
        <li>{t("Dans une conversation, ajoute Arah! depuis le menu « + », puis pose ta question.")}</li>
      </ol>
    );
  }
  if (client === "claude-code") {
    return (
      <>
        <p className="small muted">{t("Dans un terminal :")}</p>
        <Code value={`claude mcp add --transport http arah ${url}`} label={t("Copier la commande")} />
      </>
    );
  }
  if (client === "cursor") {
    return (
      <>
        <p className="small muted">{t("Dans le fichier ~/.cursor/mcp.json :")}</p>
        <Code value={JSON.stringify({ mcpServers: { arah: { url } } }, null, 2)} label={t("Copier la configuration")} />
      </>
    );
  }
  return (
    <>
      <p className="small muted">{t("Dans le fichier .vscode/mcp.json de ton projet :")}</p>
      <Code
        value={JSON.stringify({ servers: { arah: { type: "http", url } } }, null, 2)}
        label={t("Copier la configuration")}
      />
    </>
  );
}

export default function Developers() {
  useDocumentTitle(t("Arah! dans ton assistant IA"));
  const [client, setClient] = useState<Client>("claude");
  const url = `${window.location.origin}/api/mcp`;

  return (
    <div className="page mcp-page">
      <div className="container">
        <section className="mcp-hero">
          <div>
            <span className="eyebrow">{t("Serveur MCP")}</span>
            <h1 className="page-title">
              {t("Demande à ton assistant")} <span className="serif">{t("les offres du jour.")}</span>
            </h1>
            <p className="lead">
              {t(
                "Arah! a un serveur MCP public et gratuit. Branche-le à Claude, ChatGPT, Cursor ou VS Code : ton assistant peut chercher les appels d'offres, financements et emplois ouverts, lire une offre en entier et lister les dates limites proches.",
              )}
            </p>
            <ul className="mcp-badges">
              <li>
                <Lock /> {t("Lecture seule")}
              </li>
              <li>
                <KeyRound /> {t("Sans compte ni clé")}
              </li>
              <li>
                <Sparkles /> {t("Offres publiques uniquement")}
              </li>
            </ul>
          </div>
          <div className="card card-pad mcp-url-card">
            <span className="card-label">{t("Adresse du serveur")}</span>
            <div className="mcp-url">
              <Plug />
              <code>{url}</code>
            </div>
            <CopyButton value={url} label={t("Copier l'adresse du serveur")} />
            <p className="tiny muted">
              {t(
                "Transport HTTP (Streamable HTTP), sans authentification. Tes données personnelles ne passent jamais par ce serveur.",
              )}
            </p>
          </div>
        </section>

        <section className="card card-pad mcp-setup">
          <div className="mcp-setup-head">
            <div>
              <span className="card-label">{t("Le brancher en une minute")}</span>
              <h2 className="card-title">{t("Choisis ton assistant")}</h2>
            </div>
            <div className="tabs mcp-tabs" role="tablist">
              {CLIENTS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="tab"
                  className="tab"
                  aria-selected={client === c.value}
                  onClick={() => setClient(c.value)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <Steps client={client} url={url} />
          <p className="tiny muted mcp-note">
            {t(
              "Les menus changent parfois d'une version à l'autre : cherche « connecteur » ou « MCP » dans les réglages de ton assistant.",
            )}
          </p>
        </section>

        <section className="mcp-grid">
          <div>
            <span className="eyebrow">{t("Ce que ton assistant peut faire")}</span>
            <h2 className="section-title">
              {t("Six outils,")} <span className="serif">{t("tous en lecture.")}</span>
            </h2>
            <ul className="mcp-tools">
              {TOOLS.map((tool) => (
                <li key={tool.name}>
                  <code>{tool.name}</code>
                  <span>{t(tool.text)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <span className="eyebrow">{t("Essaie par exemple")}</span>
            <h2 className="section-title">
              {t("Pose ta question")} <span className="serif">{t("comme à un collègue.")}</span>
            </h2>
            <ul className="mcp-prompts">
              {PROMPTS.map((p) => (
                <li key={p}>
                  <Bot />
                  <span>{t(p)}</span>
                  <CopyButton value={t(p)} label={t("Copier l'exemple")} />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mcp-foot">
          <p className="small muted">
            {t("Ton assistant renvoie toujours vers la fiche Arah! et l'avis original : vérifie-le avant de déposer.")}{" "}
            {t("Pour suivre tes propres offres avec un score, crée ton radar.")}{" "}
            <Link to="/inscription">{t("Créer mon radar")}</Link>
          </p>
          <a
            className="btn btn-ghost btn-sm"
            href="https://github.com/bachMo/arah/blob/main/backend/app/api/mcp.py"
            target="_blank"
            rel="noreferrer"
          >
            <GithubIcon /> {t("Code du serveur")}
          </a>
        </section>
      </div>
    </div>
  );
}
