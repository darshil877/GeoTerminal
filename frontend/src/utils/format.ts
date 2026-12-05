export function formatUsd(val: number | null | undefined): string {
  if (val == null || Number.isNaN(val)) return "No data";
  if (val === 0) return "$0";
  if (val >= 1e12) return `$${(val / 1e12).toFixed(2)}T`;
  if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `$${(val / 1e6).toFixed(1)}M`;
  if (val >= 1e3) return `$${(val / 1e3).toFixed(1)}K`;
  return `$${Number(val).toLocaleString()}`;
}

export function formatPct(val: number | null | undefined, digits = 2): string {
  if (val == null || Number.isNaN(val)) return "Unavailable";
  return `${val.toFixed(digits)}%`;
}

export interface RiskAssessment {
  label: string;
  shortTag: string;
  badgeClass: string;
}

export function getHhiAssessment(
  hhiScore: number | null,
  hhiStatus: string
): RiskAssessment {
  if (hhiScore == null || hhiStatus !== "ok") {
    return {
      label: hhiStatus === "confidential_partners" ? "CONFIDENTIAL" : "UNAVAILABLE",
      shortTag: "N/A",
      badgeClass: "border-slate-600 bg-slate-800/80 text-slate-200",
    };
  }
  if (hhiScore >= 2500) {
    return {
      label: "HIGH CONC.",
      shortTag: "HIGH",
      badgeClass: "border-rose-500/50 bg-rose-500/15 text-rose-200",
    };
  }
  if (hhiScore >= 1500) {
    return {
      label: "MODERATE",
      shortTag: "MOD",
      badgeClass: "border-amber-500/50 bg-amber-500/15 text-amber-200",
    };
  }
  return {
    label: "DIVERSIFIED",
    shortTag: "LOW",
    badgeClass: "border-emerald-500/50 bg-emerald-500/15 text-emerald-200",
  };
}

export function getDisruptionSeverity(pctChange: number | null, status: string): {
  label: string;
  badgeClass: string;
  markerColor: [number, number, number, number];
} {
  if (status !== "ok" || pctChange == null) {
    return {
      label: "NO DATA",
      badgeClass: "border-slate-600 bg-slate-800 text-slate-300",
      markerColor: [148, 163, 184, 200],
    };
  }
  if (pctChange <= -35) {
    return {
      label: "SEVERE DROP",
      badgeClass: "border-rose-500/50 bg-rose-500/20 text-rose-200",
      markerColor: [244, 63, 94, 240],
    };
  }
  if (pctChange <= -10) {
    return {
      label: "ELEVATED",
      badgeClass: "border-amber-500/50 bg-amber-500/20 text-amber-200",
      markerColor: [245, 158, 11, 240],
    };
  }
  if (pctChange >= 15) {
    return {
      label: "SURGE",
      badgeClass: "border-cyan-500/50 bg-cyan-500/20 text-cyan-200",
      markerColor: [34, 211, 238, 230],
    };
  }
  return {
    label: "NORMAL",
    badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
    markerColor: [52, 211, 153, 210],
  };
}

export function getRouteStatusStyle(routeStatus: string): {
  badgeClass: string;
  label: string;
} {
  if (routeStatus === "Mapped") {
    return {
      label: "Modelled",
      badgeClass: "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
    };
  }
  if (routeStatus === "Alternative routes") {
    return {
      label: "Alternatives",
      badgeClass: "border-violet-500/40 bg-violet-500/15 text-violet-200",
    };
  }
  return {
    label: "Unknown",
    badgeClass: "border-amber-500/40 bg-slate-800 text-amber-200",
  };
}
