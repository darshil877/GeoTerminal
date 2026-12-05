import { z } from "zod";

const SupplierSchema = z.object({
  exporter_iso3: z.string().min(1),
  exporter_name: z.string().min(1),
  value_usd: z.number().nonnegative(),
  share_pct: z.number().min(0).max(100),
  chokepoints: z.array(z.string()),
});

const CountrySchema = z.object({
  iso3: z.string().min(1),
  name: z.string().min(1),
  total_imports_usd: z.number().nonnegative(),
  hhi_score: z.number().min(0).max(10000),
  import_to_gdp_pct: z.number().nonnegative(),
  top_suppliers: z.array(SupplierSchema),
});

const CommoditySchema = z.object({
  name: z.string().min(1),
  sector: z.string().min(1),
  countries: z.array(CountrySchema),
});

const ArcSchema = z.object({
  commodity_code: z.string().min(1),
  commodity_name: z.string().min(1),
  source: z.tuple([z.number(), z.number()]),
  target: z.tuple([z.number(), z.number()]),
  exporter: z.string().min(1),
  importer: z.string().min(1),
  value_usd: z.number().nonnegative(),
  share_pct: z.number().min(0).max(100),
  chokepoints: z.array(z.string()),
  importer_hhi: z.number().min(0).max(10000),
});

export const TradeNetworkSchema = z.object({
  project: z.string().min(1),
  commodities: z.record(z.string(), CommoditySchema),
  arcs: z.array(ArcSchema),
});

export function validateTradeNetwork(raw) {
  const result = TradeNetworkSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .slice(0, 5)
      .map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "(root)";
        return `${path}: ${issue.message}`;
      })
      .join(" | ");
    throw new Error(`Invalid trade_network.json schema — ${details}`);
  }
  return result.data;
}
