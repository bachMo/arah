import { RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { useRouteError } from "react-router-dom";
import { isChunkError, reloadForNewVersion } from "../lib/chunkReload";
import { Button, ButtonLink, EmptyState } from "./ui";

export function RouteError() {
  const error = useRouteError();
  const chunk = isChunkError(error);

  useEffect(() => {
    if (chunk) reloadForNewVersion();
  }, [chunk]);

  if (import.meta.env.DEV) console.error(error);

  return (
    <div className="page container">
      <EmptyState
        as="h1"
        icon={chunk ? <RefreshCw /> : <TriangleAlert />}
        title={
          chunk
            ? "Arah! vient d'être mis à jour"
            : "Oups, cette page a rencontré un problème"
        }
        action={
          <div
            style={{
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
              justifyContent: "center",
            }}
          >
            <Button
              icon={<RefreshCw />}
              onClick={() => window.location.reload()}
            >
              Recharger la page
            </Button>
            <ButtonLink to="/" variant="ghost">
              Revenir à l'accueil
            </ButtonLink>
          </div>
        }
      >
        {chunk
          ? "Une nouvelle version du site est en ligne. Recharge la page pour en profiter."
          : "Recharge la page. Si le problème continue, reviens à l'accueil et réessaie dans un instant."}
      </EmptyState>
    </div>
  );
}
