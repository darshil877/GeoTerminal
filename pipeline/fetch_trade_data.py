import json
import time
import requests
import pandas as pd
from config import PROJECT_NAME, COMMODITIES, REPORTERS, CHOKEPOINT_ROUTES

BASE_COMTRADE_URL = "https://comtradeapi.un.org/public/v1/preview/C/A/HS"

def fetch_gdp_data():
    url = "https://api.worldbank.org/v2/country/IND;USA;CHN;JPN;KOR;DEU;GBR;SAU;ARE;AUS/indicator/NY.GDP.MKTP.CD?format=json&mrnev=1"
    resp = requests.get(url, timeout=20)
    resp.raise_for_status()
    data = resp.json()[1]
    return {item["countryiso3code"]: item["value"] for item in data if item["value"]}

def fetch_comtrade_imports(reporter_code, cmd_code, period="2024"):
    params = {
        "reporterCode": reporter_code,
        "period": period,
        "cmdCode": cmd_code,
        "flowCode": "M",
        "partner2Code": "0",
        "motCode": "0",
        "customsCode": "C00"
    }
    resp = requests.get(BASE_COMTRADE_URL, params=params, timeout=30)
    resp.raise_for_status()
    return resp.json().get("data", [])

def build_risk_dataset():
    print(f"[{PROJECT_NAME}] Fetching World Bank GDP data...")
    gdp_map = fetch_gdp_data()
    output = {"project": PROJECT_NAME, "commodities": {}, "arcs": []}

    for cmd_code, meta in COMMODITIES.items():
        country_profiles = []

        for rep_code, rep_info in REPORTERS.items():
            print(f"[{PROJECT_NAME}] Fetching {meta['name']} imports for {rep_info['name']}...")
            try:
                rows = fetch_comtrade_imports(rep_code, cmd_code, period="2024")
                time.sleep(1.5)
            except Exception as e:
                print(f"[{PROJECT_NAME}] Error fetching {rep_info['iso3']} - {cmd_code}: {e}")
                continue

            bilateral = [
                r for r in rows
                if r.get("partnerCode") != 0 and (r.get("primaryValue") or 0) > 0
            ]
            if not bilateral:
                continue

            df = pd.DataFrame(bilateral)
            df = df.groupby("partnerCode", as_index=False)["primaryValue"].sum()
            total_imports = df["primaryValue"].sum()
            df["share_pct"] = (df["primaryValue"] / total_imports) * 100
            hhi = round((df["share_pct"] ** 2).sum(), 2)

            top_suppliers = df.sort_values("primaryValue", ascending=False).head(5)
            suppliers_list = []

            for _, row in top_suppliers.iterrows():
                p_code = str(int(row["partnerCode"]))
                if p_code in REPORTERS:
                    exp_info = REPORTERS[p_code]
                    chokepoints = CHOKEPOINT_ROUTES.get((exp_info["iso3"], rep_info["iso3"]), ["Open Ocean / Direct"])
                    suppliers_list.append({
                        "exporter_iso3": exp_info["iso3"],
                        "exporter_name": exp_info["name"],
                        "value_usd": round(row["primaryValue"], 2),
                        "share_pct": round(row["share_pct"], 2),
                        "chokepoints": chokepoints
                    })
                    output["arcs"].append({
                        "commodity_code": cmd_code,
                        "commodity_name": meta["name"],
                        "source": [exp_info["lon"], exp_info["lat"]],
                        "target": [rep_info["lon"], rep_info["lat"]],
                        "exporter": exp_info["iso3"],
                        "importer": rep_info["iso3"],
                        "value_usd": round(row["primaryValue"], 2),
                        "share_pct": round(row["share_pct"], 2),
                        "chokepoints": chokepoints,
                        "importer_hhi": hhi
                    })

            gdp = gdp_map.get(rep_info["iso3"], 1)
            import_gdp_ratio = round((total_imports / gdp) * 100, 4)

            country_profiles.append({
                "iso3": rep_info["iso3"],
                "name": rep_info["name"],
                "total_imports_usd": round(total_imports, 2),
                "hhi_score": hhi,
                "import_to_gdp_pct": import_gdp_ratio,
                "top_suppliers": suppliers_list
            })

        output["commodities"][cmd_code] = {
            "name": meta["name"],
            "sector": meta["sector"],
            "countries": sorted(country_profiles, key=lambda x: x["hhi_score"], reverse=True)
        }

    with open("trade_network.json", "w") as f:
        json.dump(output, f, indent=2)
    print(f"[{PROJECT_NAME}] DONE! Saved trade_network.json successfully.")

if __name__ == "__main__":
    build_risk_dataset()