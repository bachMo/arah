import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { LocaleSync } from "./components/LanguageSwitcher";
import { initI18n, LanguageProvider } from "./i18n";
import { ApiError } from "./lib/api";
import { AuthProvider } from "./lib/auth";
import { reloadForNewVersion } from "./lib/chunkReload";
import { ToastProvider } from "./lib/toast";
import "./styles/global.css";
import "./styles/components.css";
import "./styles/pages.css";
import { Analytics } from "@vercel/analytics/react";

// Après un déploiement, une page restée ouverte cherche d'anciens fichiers : on recharge une fois.
window.addEventListener("vite:preloadError", (event) => {
  if (reloadForNewVersion()) event.preventDefault();
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
  },
});

// La langue est chargée avant le premier affichage pour éviter un flash en français.
void initI18n().then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <AuthProvider>
            <ToastProvider>
              <LocaleSync />
              <App />
              <Analytics />
            </ToastProvider>
          </AuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
});
