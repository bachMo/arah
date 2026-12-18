import { useConfig, useDocumentTitle } from "../lib/hooks";

import { t } from "../i18n";

type PageKey = "about" | "privacy" | "terms";

const TITLES: Record<PageKey, [string, string]> = {
  about: ["À propos", "d'Arah!"],
  privacy: ["Politique", "de confidentialité"],
  terms: ["Conditions", "d'utilisation"],
};

export default function Legal({ page }: { page: PageKey }) {
  const [first, second] = TITLES[page].map((part) => t(part));
  useDocumentTitle(`${first} ${second}`);
  const { data: config } = useConfig();
  const contact = config?.contact_email ?? "";
  const github = config?.github_url ?? "";

  return (
    <div className="page">
      <div className="container container-narrow prose">
        <span className="eyebrow">{t("Le projet")}</span>
        <h1 className="page-title">
          {first} <span className="serif">{second}</span>
        </h1>

        {page === "about" && (
          <>
            <p className="lead">
              {t(
                "« Arah ! », c'est le cri du guetteur qui prévient : attention, regarde ! L'agent fait exactement ça avec les opportunités.",
              )}
            </p>
            <h2>{t("Pourquoi ce projet")}</h2>
            <p>
              {t(
                "Appels d'offres, financements, concours et programmes sont publiés sur des dizaines de sites, avec des conditions et des dates limites différentes. Chercher prend des heures, et beaucoup d'opportunités sont ratées, surtout par les petites structures qui n'ont pas d'équipe dédiée.",
              )}
            </p>
            <p>
              {t(
                "Arah! fait cette veille pour toi, chaque matin, explique pourquoi une offre te correspond et t'aide à préparer ta réponse. Il ne fait jamais rien d'irréversible sans ton accord.",
              )}
            </p>
            <h2>{t("Gratuit et open source")}</h2>
            <p>
              {t(
                "Toutes les fonctions sont gratuites pour tout le monde. Le code est public : tu peux le lire, l'améliorer, ajouter une source ou héberger ta propre instance. Le projet vit grâce aux dons : ils couvrent d'abord les coûts de fonctionnement, puis rémunèrent le travail de développement et de maintenance. Les coûts comme les dons sont affichés publiquement chaque mois.",
              )}
            </p>
            <h2>{t("Contribuer")}</h2>
            <p>
              {t("Signale une erreur dans une fiche, propose une source ou une amélioration sur")}{" "}
              <a className="link" href={github} target="_blank" rel="noreferrer">
                {t("GitHub")}
              </a>
              {contact && (
                <>
                  {t(", ou écris à")}{" "}
                  <a className="link" href={`mailto:${contact}`}>
                    {contact}
                  </a>
                </>
              )}
              .
            </p>
          </>
        )}

        {page === "privacy" && (
          <>
            <p className="lead">
              {t("Arah! collecte le minimum nécessaire pour te rendre service, et rien n'est revendu.")}
            </p>
            <h2>{t("Ce que nous conservons")}</h2>
            <ul>
              <li>{t("Ton adresse e-mail, ton nom et ton mot de passe (chiffré, jamais lisible).")}</li>
              <li>
                {t(
                  "Ton profil de veille : secteurs, compétences, pays, mots-clés, montants visés, présentation et références.",
                )}
              </li>
              <li>
                {t("Les offres que tu suis, tes avis (« pertinent », « pas pour moi ») et tes brouillons de réponse.")}
              </li>
              <li>
                {t("Les informations de ton coffre : type de document, numéro et dates. Aucun fichier n'est stocké.")}
              </li>
            </ul>
            <h2>{t("À quoi elles servent")}</h2>
            <p>
              {t(
                "Uniquement à trier les offres pour toi, t'envoyer tes alertes et rappels, et préparer tes brouillons. Pour ces deux dernières fonctions, ton profil et le texte de l'offre peuvent être transmis au fournisseur de modèles d'IA configuré par l'instance, le temps du traitement.",
              )}
            </p>
            <h2>{t("Ce qui est public")}</h2>
            <p>
              {t(
                "Le journal de l'agent et le compteur des coûts et des dons sont publics, mais ne contiennent aucune donnée personnelle. Ton nom n'apparaît parmi les donateurs que si tu l'as choisi.",
              )}
            </p>
            <h2>{t("L'annuaire des partenaires")}</h2>
            <p>
              {t(
                "Si ta structure choisit d'y apparaître, les autres membres connectés voient son nom, ses secteurs, ses pays, ses compétences, sa taille et sa présentation. Jamais ton adresse e-mail : elle n'est transmise que lorsque tu envoies toi-même une demande, pour qu'on puisse te répondre. Tu peux t'en retirer à tout moment depuis la Constellation.",
              )}
            </p>
            <h2>{t("Tes droits")}</h2>
            <p>
              {t(
                "Depuis tes réglages, tu peux à tout moment télécharger toutes tes données, modifier ton profil, désactiver les alertes ou supprimer définitivement ton compte. Chaque e-mail contient un lien de désinscription en un clic.",
              )}
            </p>
            <h2>{t("Cookies")}</h2>
            <p>
              {t(
                "Deux cookies, indispensables : l'un garde ta session ouverte, l'autre retient la langue du site. Aucun cookie publicitaire ni de mesure d'audience tierce.",
              )}
            </p>
          </>
        )}

        {page === "terms" && (
          <>
            <p className="lead">
              {t("Arah! est un service gratuit, fourni tel quel, pour t'aider à trouver et préparer des opportunités.")}
            </p>
            <h2>{t("Les offres")}</h2>
            <p>
              {t(
                "Les offres proviennent de sources publiques. Les fiches sont des résumés automatiques qui peuvent contenir des erreurs : vérifie toujours les conditions, les pièces et la date limite dans l'avis original avant de déposer. Les offres restent la propriété de leurs émetteurs.",
              )}
            </p>
            <h2>{t("Les scores et les brouillons")}</h2>
            <p>
              {t(
                "Les scores d'adéquation et les brouillons de réponse sont des aides à la décision. Ils sont toujours à relire : tu restes seul responsable de ce que tu soumets.",
              )}
            </p>
            <h2>{t("Utilisation correcte")}</h2>
            <p>
              {t(
                "Pas d'utilisation abusive : création massive de comptes, collecte automatisée du site, tentative de contourner les limites d'utilisation de l'IA. Les comptes concernés peuvent être suspendus.",
              )}
            </p>
            <h2>{t("Logiciel libre")}</h2>
            <p>
              {t(
                "Le code d'Arah! est publié sous licence MIT. Tu peux l'utiliser, le modifier et l'héberger librement, dans le respect de cette licence.",
              )}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
