import { useCallback, useEffect, useState } from "react";

export interface DashboardFilters {
  commodity: string;
  importer: string;
  year: string; // "latest" | "2024" | "2023" | "2022"
  chokepoint: string; // portid or ""
}

function readFiltersFromUrl(): DashboardFilters {
  const params = new URLSearchParams(window.location.search);
  const rawCommodity = (params.get("commodity") || "").trim();
  const rawImporter = (params.get("importer") || "").trim().toUpperCase();
  const rawYear = (params.get("year") || "latest").trim().toLowerCase();
  const rawChokepoint = (params.get("chokepoint") || "").trim();

  return {
    commodity: /^\d{6}$/.test(rawCommodity) ? rawCommodity : "270900",
    importer: /^[A-Z0-9]{3}$/.test(rawImporter) ? rawImporter : "IND",
    year: /^(latest|\d{4})$/.test(rawYear) ? rawYear : "latest",
    chokepoint: /^chokepoint\d{1,2}$/.test(rawChokepoint) ? rawChokepoint : "",
  };
}

function writeFiltersToUrl(filters: DashboardFilters): void {
  const params = new URLSearchParams();
  if (filters.commodity) params.set("commodity", filters.commodity);
  if (filters.importer) params.set("importer", filters.importer);
  if (filters.year && filters.year !== "latest") params.set("year", filters.year);
  if (filters.chokepoint) params.set("chokepoint", filters.chokepoint);

  const query = params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}`;
  if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(null, "", nextUrl);
  }
}

export function useUrlFilters() {
  const [filters, setFiltersState] = useState<DashboardFilters>(() => readFiltersFromUrl());

  useEffect(() => {
    writeFiltersToUrl(filters);
  }, [filters]);

  useEffect(() => {
    const onPopState = () => setFiltersState(readFiltersFromUrl());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const updateFilters = useCallback((patch: Partial<DashboardFilters>) => {
    setFiltersState((prev) => ({ ...prev, ...patch }));
  }, []);

  return { filters, updateFilters };
}
