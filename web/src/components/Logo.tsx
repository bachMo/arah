import clsx from "clsx";

import { t } from "../i18n";

export function Logo({ size = 26, className }: { size?: number; className?: string }) {
  return (
    <span className={clsx("logo", className)} style={{ fontSize: size }} aria-label={t("Arah!")}>
      <span className="logo-word">{t("arah")}</span>
      <span className="logo-bang" aria-hidden>
        <span className="logo-bar" />
        <span className="logo-dot" />
      </span>
    </span>
  );
}
