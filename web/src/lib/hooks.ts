import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import type { PublicConfig, Taxonomy } from "./types";
import { getLang, intlLocale, t } from "../i18n";

export function useConfig() {
  return useQuery({ queryKey: ["config"], queryFn: () => api.get<PublicConfig>("/config"), staleTime: Infinity });
}

type Option = { value: string; label: string };

/** Nom d'un pays dans la langue du site (codes ISO), sinon la traduction du libellé. */
function countryName(option: Option): string {
  if (getLang() !== "fr" && /^[A-Z]{2}$/.test(option.value)) {
    try {
      const name = new Intl.DisplayNames([intlLocale()], { type: "region" }).of(option.value);
      if (name && name !== option.value) return name;
    } catch {
      // Navigateur sans Intl.DisplayNames : on garde la traduction du libellé.
    }
  }
  return t(option.label);
}

function translateTaxonomy(data: Taxonomy): Taxonomy {
  const tr = (list: Option[]) => list.map((o) => ({ ...o, label: t(o.label) }));
  return {
    ...data,
    sectors: tr(data.sectors),
    countries: data.countries.map((o) => ({ ...o, label: countryName(o) })),
    org_types: tr(data.org_types),
    opportunity_kinds: tr(data.opportunity_kinds),
    profile_kinds: tr(data.profile_kinds),
    contract_types: tr(data.contract_types),
    experience_levels: tr(data.experience_levels),
    doc_types: tr(data.doc_types),
  };
}

export function useTaxonomy() {
  const query = useQuery({
    queryKey: ["taxonomy"],
    queryFn: () => api.get<Taxonomy>("/taxonomy"),
    staleTime: Infinity,
    select: translateTaxonomy,
  });
  const labels = useMemo(() => {
    const data = query.data;
    const toMap = (list?: { value: string; label: string }[]) =>
      Object.fromEntries((list ?? []).map((o) => [o.value, o.label])) as Record<string, string>;
    return {
      sector: toMap(data?.sectors),
      country: toMap(data?.countries),
      kind: toMap(data?.opportunity_kinds),
      org: toMap(data?.org_types),
      doc: toMap(data?.doc_types),
      contract: toMap(data?.contract_types),
      level: toMap(data?.experience_levels),
    };
  }, [query.data]);
  return { ...query, labels };
}

export function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = title
      ? t("{title} · Arah!", {
          title,
        })
      : t("Arah!");
    return () => {
      document.title = previous;
    };
  }, [title]);
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const targets = node.querySelectorAll<HTMLElement>(".reveal");
    if (!("IntersectionObserver" in window)) {
      targets.forEach((item) => item.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    targets.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  });
  return ref;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

export function useCountUp(target: number, duration = 1200): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!target) {
      setValue(0);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}
