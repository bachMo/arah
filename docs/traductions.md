# Traductions

Arah! est disponible en français, en anglais et en espagnol.

## Site (web)

- Le texte français sert de clé : dans le code, on écrit `t("Mon radar")`.
- Les traductions sont dans `web/src/i18n/en.ts` et `web/src/i18n/es.ts`, sous la forme `"texte français": "traduction"`.
- Une phrase sans traduction s'affiche en français : rien ne casse, mais pense à l'ajouter aux deux fichiers.
- Les variables s'écrivent entre accolades : `t("{count} offres", { count })`, et la traduction garde les mêmes noms.
- Les messages de l'API (en français) sont traduits à leur arrivée dans `web/src/lib/api.ts`.
- Les raisons d'un score produites par l'agent sont reconnues et traduites dans `web/src/i18n/generated.ts`.

La langue est choisie dans l'ordre : lien `?lang=en`, choix fait sur l'appareil, langue du navigateur, puis le français. Pour un compte connecté, elle est enregistrée sur le compte.

## E-mails (backend)

- Les e-mails partent dans la langue du compte (`users.locale`).
- Les textes sont traduits avec `tr(locale, "texte français")`, défini dans `backend/app/core/i18n.py`, et utilisables dans les gabarits avec `{{ _("texte") }}`.

## Ajouter une langue

1. Ajouter le code dans `LANGS` et `loaders` (`web/src/i18n/index.tsx`) et créer le dictionnaire correspondant.
2. Ajouter la langue dans `LOCALES` et une table dans `backend/app/core/i18n.py`, puis dans `LocaleIn` et `RegisterIn` (`backend/app/schemas.py`).
