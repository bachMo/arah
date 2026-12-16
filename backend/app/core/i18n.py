"""Langue des messages envoyés aux utilisateurs (e-mails).

Le français sert de clé : `tr("en", "Ouvrir mon radar")` renvoie la version
anglaise, ou le français si la traduction manque. Les variables s'écrivent
entre accolades : `tr(locale, "Bienvenue, {name} !", name=...)`.
"""

from __future__ import annotations

from typing import Any

LOCALES = ("fr", "en", "es")
DEFAULT_LOCALE = "fr"


def normalize_locale(value: str | None) -> str:
    code = (value or "").strip().lower().replace("_", "-").split("-")[0]
    return code if code in LOCALES else DEFAULT_LOCALE


_EN: dict[str, str] = {
    # Pied de page
    "{app_name} est une plateforme gratuite et open source de veille d'appels d'offres et de financements, qui vit grâce aux dons.": "{app_name} is a free, open source platform that watches calls for tenders and funding. It runs on donations.",
    "Soutenir le projet": "Support the project",
    "Code source": "Source code",
    "Ne plus recevoir ces alertes": "Stop these alerts",
    "Régler mes alertes": "Alert settings",
    # Résumé
    "{count} opportunité pour toi, dont « {title} ».": "{count} opportunity for you: “{title}”.",
    "{count} opportunités pour toi, dont « {title} ».": "{count} opportunities for you, including “{title}”.",
    "{count} opportunité pour toi": "{count} opportunity for you",
    "{count} opportunités pour toi": "{count} opportunities for you",
    "{count} opportunité pour {name}": "{count} opportunity for {name}",
    "{count} opportunités pour {name}": "{count} opportunities for {name}",
    "L'agent a parcouru {count} source et retenu celles qui correspondent le mieux à ton profil.": "The agent went through {count} source and kept the ones that best match your profile.",
    "L'agent a parcouru {count} sources et retenu celles qui correspondent le mieux à ton profil.": "The agent went through {count} sources and kept the ones that best match your profile.",
    "Ouvrir mon radar": "Open my radar",
    "résumé du jour": "daily digest",
    "résumé de la semaine": "weekly digest",
    "Ton radar : {url}": "Your radar: {url}",
    "Ne plus recevoir ces alertes : {url}": "Stop these alerts: {url}",
    "dernier jour": "last day",
    "demain": "tomorrow",
    "J-{days} · {date}": "D-{days} · {date}",
    # Rappels
    "Rappel": "Reminder",
    "J-{days} · {title}": "D-{days} · {title}",
    "Date limite demain : {title}": "Deadline tomorrow: {title}",
    "Date limite dans {days} jours : {title}": "Deadline in {days} days: {title}",
    "Émetteur : {issuer}": "Issuer: {issuer}",
    "Dépôt attendu le {date}.": "Submission due on {date}.",
    "Ton brouillon de réponse t'attend : vérifie les pièces et la matrice d'exigences avant d'envoyer.": "Your draft is waiting: check the documents and the requirements matrix before you submit.",
    "Reprendre ma préparation": "Resume my preparation",
    "{label} expire aujourd'hui": "{label} expires today",
    "{label} expire dans {days} jours": "{label} expires in {days} days",
    "Date d'expiration : {date}.": "Expiry date: {date}.",
    "Pense à la renouveler : une pièce périmée à la date limite peut faire rejeter un dossier.": "Remember to renew it: an expired document on the deadline can get a bid rejected.",
    "Ouvrir mon coffre": "Open my vault",
    # Mot de passe
    "Choisis un nouveau mot de passe": "Choose a new password",
    "Choisis un nouveau mot de passe.": "Choose a new password.",
    "Nouveau mot de passe": "New password",
    "Tu as demandé à réinitialiser ton mot de passe. Clique sur le bouton pour en choisir un nouveau.": "You asked to reset your password. Click the button to choose a new one.",
    "Choisir un mot de passe": "Choose a password",
    "Ce lien est valable 2 heures et ne fonctionne qu'une fois. Si tu n'es pas à l'origine de cette demande, ignore ce message : ton mot de passe reste inchangé.": "This link is valid for 2 hours and works only once. If you didn't ask for this, ignore this email: your password stays the same.",
    "Pour choisir un nouveau mot de passe, ouvre ce lien (valable 2 heures, une seule fois) :": "To choose a new password, open this link (valid for 2 hours, single use):",
    "Si tu n'es pas à l'origine de cette demande, ignore ce message.": "If you didn't ask for this, ignore this email.",
    # Confirmation
    "Confirme ton adresse e-mail": "Confirm your email address",
    "Confirme ton adresse pour recevoir tes alertes.": "Confirm your address to receive your alerts.",
    "Bienvenue, {name} !": "Welcome, {name}!",
    "Bienvenue !": "Welcome!",
    "Confirme ton adresse e-mail pour que l'agent puisse t'envoyer les opportunités qui te correspondent.": "Confirm your email address so the agent can send you the opportunities that match you.",
    "Confirmer mon adresse": "Confirm my address",
    "Ce lien est valable 48 heures. Si tu n'as pas créé de compte, ignore simplement ce message.": "This link is valid for 48 hours. If you didn't create an account, just ignore this email.",
    "Confirme ton adresse e-mail pour recevoir tes alertes :": "Confirm your email address to receive your alerts:",
    "Ce lien est valable 48 heures. Si tu n'as pas créé de compte, ignore ce message.": "This link is valid for 48 hours. If you didn't create an account, ignore this email.",
    # Offres d'emploi
    "Ton offre est en ligne": "Your job post is live",
    "Ton offre n'a pas été publiée": "Your job post was not published",
    "Ton offre a été validée : elle est visible sur {app_name} et proposée aux profils qui lui correspondent.": "Your job post was approved: it is live on {app_name} and suggested to matching profiles.",
    "Après relecture, ton offre n'a pas été publiée.": "After review, your job post was not published.",
    "Voir l'offre": "View the job",
    "Proposer une nouvelle offre": "Post a new job",
    # Pièces du coffre
    "Registre du commerce (RCCM)": "Trade register (RCCM)",
    "Attestation fiscale / quitus": "Tax clearance certificate",
    "Attestation IPRES": "IPRES certificate",
    "Attestation Caisse de sécurité sociale": "Social security certificate",
    "Attestation d'assurance": "Insurance certificate",
    "Statuts": "Articles of association",
    "États financiers": "Financial statements",
    "Attestations de bonne exécution": "Certificates of completion",
    "Agrément / licence": "Licence / accreditation",
    "Autre document": "Other document",
    # Annuaire des partenaires
    "{sender} aimerait répondre avec toi à une offre.": "{sender} would like to bid with you on an opportunity.",
    "Une structure veut s'associer avec toi": "An organisation wants to team up with you",
    "{sender} t'a trouvé dans l'annuaire des partenaires d'Arah! et aimerait en parler.": "{sender} found you in the Arah! partner directory and would like to talk.",
    "À propos de l'offre :": "About the opportunity:",
    "Pour lui répondre, réponds simplement à cet e-mail : ta réponse arrivera à {email}.": "To reply, just answer this email: your reply will go to {email}.",
    "Tu reçois ce message parce que ta structure est visible dans l'annuaire des partenaires. Tu peux la masquer à tout moment depuis la Constellation.": "You're receiving this because your organisation is listed in the partner directory. You can hide it at any time from the Constellation.",
    "Proposition de partenariat · {sender}": "Partnership request · {sender}",
    "Ouvrir l'annonce": "Open the notice",
}

_ES: dict[str, str] = {
    "{app_name} est une plateforme gratuite et open source de veille d'appels d'offres et de financements, qui vit grâce aux dons.": "{app_name} es una plataforma gratuita y de código abierto que vigila licitaciones y financiaciones. Vive gracias a las donaciones.",
    "Soutenir le projet": "Apoyar el proyecto",
    "Code source": "Código fuente",
    "Ne plus recevoir ces alertes": "Dejar de recibir estas alertas",
    "Régler mes alertes": "Ajustar mis alertas",
    "{count} opportunité pour toi, dont « {title} ».": "{count} oportunidad para ti: «{title}».",
    "{count} opportunités pour toi, dont « {title} ».": "{count} oportunidades para ti, entre ellas «{title}».",
    "{count} opportunité pour toi": "{count} oportunidad para ti",
    "{count} opportunités pour toi": "{count} oportunidades para ti",
    "{count} opportunité pour {name}": "{count} oportunidad para {name}",
    "{count} opportunités pour {name}": "{count} oportunidades para {name}",
    "L'agent a parcouru {count} source et retenu celles qui correspondent le mieux à ton profil.": "El agente revisó {count} fuente y se quedó con las que mejor encajan con tu perfil.",
    "L'agent a parcouru {count} sources et retenu celles qui correspondent le mieux à ton profil.": "El agente revisó {count} fuentes y se quedó con las que mejor encajan con tu perfil.",
    "Ouvrir mon radar": "Abrir mi radar",
    "résumé du jour": "resumen del día",
    "résumé de la semaine": "resumen de la semana",
    "Ton radar : {url}": "Tu radar: {url}",
    "Ne plus recevoir ces alertes : {url}": "Dejar de recibir estas alertas: {url}",
    "dernier jour": "último día",
    "demain": "mañana",
    "J-{days} · {date}": "Faltan {days} días · {date}",
    "Rappel": "Recordatorio",
    "J-{days} · {title}": "Faltan {days} días · {title}",
    "Date limite demain : {title}": "Fecha límite mañana: {title}",
    "Date limite dans {days} jours : {title}": "Fecha límite en {days} días: {title}",
    "Émetteur : {issuer}": "Emisor: {issuer}",
    "Dépôt attendu le {date}.": "Entrega prevista el {date}.",
    "Ton brouillon de réponse t'attend : vérifie les pièces et la matrice d'exigences avant d'envoyer.": "Tu borrador te espera: revisa los documentos y la matriz de requisitos antes de enviar.",
    "Reprendre ma préparation": "Retomar mi preparación",
    "{label} expire aujourd'hui": "{label} caduca hoy",
    "{label} expire dans {days} jours": "{label} caduca en {days} días",
    "Date d'expiration : {date}.": "Fecha de caducidad: {date}.",
    "Pense à la renouveler : une pièce périmée à la date limite peut faire rejeter un dossier.": "Acuérdate de renovarlo: un documento caducado en la fecha límite puede hacer que rechacen una candidatura.",
    "Ouvrir mon coffre": "Abrir mi archivo",
    "Choisis un nouveau mot de passe": "Elige una nueva contraseña",
    "Choisis un nouveau mot de passe.": "Elige una nueva contraseña.",
    "Nouveau mot de passe": "Nueva contraseña",
    "Tu as demandé à réinitialiser ton mot de passe. Clique sur le bouton pour en choisir un nouveau.": "Has pedido restablecer tu contraseña. Pulsa el botón para elegir una nueva.",
    "Choisir un mot de passe": "Elegir una contraseña",
    "Ce lien est valable 2 heures et ne fonctionne qu'une fois. Si tu n'es pas à l'origine de cette demande, ignore ce message : ton mot de passe reste inchangé.": "Este enlace es válido durante 2 horas y solo funciona una vez. Si no lo has pedido tú, ignora este mensaje: tu contraseña no cambia.",
    "Pour choisir un nouveau mot de passe, ouvre ce lien (valable 2 heures, une seule fois) :": "Para elegir una nueva contraseña, abre este enlace (válido 2 horas, un solo uso):",
    "Si tu n'es pas à l'origine de cette demande, ignore ce message.": "Si no lo has pedido tú, ignora este mensaje.",
    "Confirme ton adresse e-mail": "Confirma tu correo electrónico",
    "Confirme ton adresse pour recevoir tes alertes.": "Confirma tu dirección para recibir tus alertas.",
    "Bienvenue, {name} !": "¡Te damos la bienvenida, {name}!",
    "Bienvenue !": "¡Te damos la bienvenida!",
    "Confirme ton adresse e-mail pour que l'agent puisse t'envoyer les opportunités qui te correspondent.": "Confirma tu correo para que el agente pueda enviarte las oportunidades que encajan contigo.",
    "Confirmer mon adresse": "Confirmar mi dirección",
    "Ce lien est valable 48 heures. Si tu n'as pas créé de compte, ignore simplement ce message.": "Este enlace es válido durante 48 horas. Si no has creado una cuenta, simplemente ignora este mensaje.",
    "Confirme ton adresse e-mail pour recevoir tes alertes :": "Confirma tu correo para recibir tus alertas:",
    "Ce lien est valable 48 heures. Si tu n'as pas créé de compte, ignore ce message.": "Este enlace es válido durante 48 horas. Si no has creado una cuenta, ignora este mensaje.",
    "Ton offre est en ligne": "Tu oferta está publicada",
    "Ton offre n'a pas été publiée": "Tu oferta no se ha publicado",
    "Ton offre a été validée : elle est visible sur {app_name} et proposée aux profils qui lui correspondent.": "Tu oferta ha sido aprobada: ya es visible en {app_name} y se propone a los perfiles que encajan.",
    "Après relecture, ton offre n'a pas été publiée.": "Tras revisarla, tu oferta no se ha publicado.",
    "Voir l'offre": "Ver la oferta",
    "Proposer une nouvelle offre": "Publicar una nueva oferta",
    "Registre du commerce (RCCM)": "Registro mercantil (RCCM)",
    "Attestation fiscale / quitus": "Certificado de estar al corriente con Hacienda",
    "Attestation IPRES": "Certificado IPRES",
    "Attestation Caisse de sécurité sociale": "Certificado de la Seguridad Social",
    "Attestation d'assurance": "Certificado de seguro",
    "Statuts": "Estatutos",
    "États financiers": "Estados financieros",
    "Attestations de bonne exécution": "Certificados de buena ejecución",
    "Agrément / licence": "Homologación / licencia",
    "Autre document": "Otro documento",
    # Annuaire des partenaires
    "{sender} aimerait répondre avec toi à une offre.": "{sender} quiere presentarse contigo a una oportunidad.",
    "Une structure veut s'associer avec toi": "Una organización quiere asociarse contigo",
    "{sender} t'a trouvé dans l'annuaire des partenaires d'Arah! et aimerait en parler.": "{sender} te encontró en el directorio de socios de Arah! y quiere hablar contigo.",
    "À propos de l'offre :": "Sobre la oportunidad:",
    "Pour lui répondre, réponds simplement à cet e-mail : ta réponse arrivera à {email}.": "Para responder, contesta a este correo: tu respuesta llegará a {email}.",
    "Tu reçois ce message parce que ta structure est visible dans l'annuaire des partenaires. Tu peux la masquer à tout moment depuis la Constellation.": "Recibes este mensaje porque tu organización aparece en el directorio de socios. Puedes ocultarla en cualquier momento desde la Constelación.",
    "Proposition de partenariat · {sender}": "Propuesta de asociación · {sender}",
    "Ouvrir l'annonce": "Abrir el anuncio",
}

_TABLES = {"en": _EN, "es": _ES}


def tr(locale: str | None, text: str, **values: Any) -> str:
    table = _TABLES.get(normalize_locale(locale), {})
    translated = table.get(text, text)
    return translated.format(**values) if values else translated


def plural(locale: str | None, count: int, singular: str, plural_form: str, **values: Any) -> str:
    return tr(locale, singular if count <= 1 else plural_form, count=count, **values)
