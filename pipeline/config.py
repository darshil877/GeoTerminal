from pathlib import Path

PROJECT_NAME = "GeoTerminal"

PIPELINE_DIR = Path(__file__).resolve().parent
CACHE_DIR = PIPELINE_DIR / ".cache"
OUTPUT_DIR = PIPELINE_DIR / "output"
ENV_FILE = PIPELINE_DIR / ".env"
ROUTE_MAPPING_FILE = PIPELINE_DIR / "route_mapping.json"

COMTRADE_AUTH_URL = "https://comtradeapi.un.org/data/v1/get/C/A/HS"
COMTRADE_PARTNER_AREAS_URL = "https://comtradeapi.un.org/files/v1/app/reference/partnerAreas.json"
COMTRADE_REPORTERS_URL = "https://comtradeapi.un.org/files/v1/app/reference/Reporters.json"

WORLDBANK_BASE_URL = "https://api.worldbank.org/v2"
PORTWATCH_CHOKEPOINTS_URL = (
    "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/"
    "PortWatch_chokepoints_database/FeatureServer/0/query"
)
PORTWATCH_DAILY_URL = (
    "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/"
    "Daily_Chokepoints_Data/FeatureServer/0/query"
)

# Configurable scope: 15 reporters (including India), 8 HS6 commodities, latest 3 years
TARGET_YEARS = ["2024", "2023", "2022"]
LATEST_N_YEARS = 3
GDP_YEAR_RANGE = "2019:2025"

# Rate limiting, retries, and quota guardrails
COMTRADE_DAILY_LIMIT = 500
COMTRADE_MAX_RECORDS = 250000
COMTRADE_MIN_INTERVAL_SEC = 1.2
WORLDBANK_MIN_INTERVAL_SEC = 0.25
PORTWATCH_MIN_INTERVAL_SEC = 0.25
REQUEST_TIMEOUT_SEC = 30
MAX_RETRIES = 4
BACKOFF_BASE_SEC = 2.0

# PortWatch disruption baseline (pre-Red Sea crisis 2023 baseline) and retention window
CHOKEPOINT_BASELINE_START = "2023-01-01"
CHOKEPOINT_BASELINE_END = "2023-11-30"
PORTWATCH_KEEP_DAYS = 400

# Top suppliers kept per country/commodity/year AFTER computing HHI over ALL partners
TOP_SUPPLIERS_LIMIT = 10
HHI_MIN_COVERAGE_PCT = 95.0

COMMODITIES = {
    "270900": {"name": "Crude Petroleum Oil", "sector": "Energy"},
    "271111": {"name": "Liquefied Natural Gas (LNG)", "sector": "Energy"},
    "271019": {"name": "Refined Petroleum Oils", "sector": "Energy"},
    "854231": {"name": "Electronic Integrated Circuits (Processors)", "sector": "Semiconductors"},
    "854232": {"name": "Electronic Integrated Circuits (Memories)", "sector": "Semiconductors"},
    "284690": {"name": "Rare-Earth Metal Compounds", "sector": "Critical Minerals"},
    "260300": {"name": "Copper Ores & Concentrates", "sector": "Critical Minerals"},
    "100199": {"name": "Wheat & Meslin", "sector": "Food Security"},
}

# Verified active UN Comtrade reporter codes (entryExpiredDate is None in Reporters.json)
REPORTERS = {
    "699": {"iso3": "IND", "name": "India", "lat": 20.5937, "lon": 78.9629},
    "842": {"iso3": "USA", "name": "United States", "lat": 37.0902, "lon": -95.7129},
    "156": {"iso3": "CHN", "name": "China", "lat": 35.8617, "lon": 104.1954},
    "392": {"iso3": "JPN", "name": "Japan", "lat": 36.2048, "lon": 138.2529},
    "410": {"iso3": "KOR", "name": "South Korea", "lat": 35.9078, "lon": 127.7669},
    "276": {"iso3": "DEU", "name": "Germany", "lat": 51.1657, "lon": 10.4515},
    "826": {"iso3": "GBR", "name": "United Kingdom", "lat": 55.3781, "lon": -3.4360},
    "682": {"iso3": "SAU", "name": "Saudi Arabia", "lat": 23.8859, "lon": 45.0792},
    "784": {"iso3": "ARE", "name": "United Arab Emirates", "lat": 23.4241, "lon": 53.8478},
    "36":  {"iso3": "AUS", "name": "Australia", "lat": -25.2744, "lon": 133.7751},
    "702": {"iso3": "SGP", "name": "Singapore", "lat": 1.3521, "lon": 103.8198},
    "76":  {"iso3": "BRA", "name": "Brazil", "lat": -14.2350, "lon": -51.9253},
    "528": {"iso3": "NLD", "name": "Netherlands", "lat": 52.1326, "lon": 5.2913},
    "251": {"iso3": "FRA", "name": "France", "lat": 46.2276, "lon": 2.2137},
    "360": {"iso3": "IDN", "name": "Indonesia", "lat": -0.7893, "lon": 113.9213},
}

# UN Comtrade aggregate / special partner codes excluded from bilateral totals & HHI.
# Note: 490 ("Other Asia, nes" / S19) is used by UN Comtrade for Taiwan and is kept
# as a bilateral partner (not an aggregate of multiple economies).
AGGREGATE_PARTNER_CODES = {
    0,    # World
    471,  # CACM, nes
    472,  # Africa CAMEU region, nes
    473,  # LAIA, nes
    492,  # Europe EU, nes
    527,  # Oceania, nes
    568,  # Other Europe, nes
    577,  # Other Africa, nes
    636,  # Rest of America, nes
    637,  # North America and Central America, nes
    697,  # Europe EFTA, nes
    711,  # Southern African Customs Union (...1999)
    837,  # Bunkers
    838,  # Free Zones
    839,  # Special Categories
    879,  # Western Asia, nes
    899,  # Areas, nes
}

# Explicit coordinates for trade partners absent from World Bank /v2/country
NON_WB_PARTNER_COORDS = {
    "S19": {"name": "Other Asia, nes (Taiwan)", "lat": 23.6978, "lon": 120.9605},
    "TWN": {"name": "Taiwan", "lat": 23.6978, "lon": 120.9605},
    "VAT": {"name": "Holy See", "lat": 41.9029, "lon": 12.4534},
    "MSR": {"name": "Montserrat", "lat": 16.7425, "lon": -62.1874},
    "SHN": {"name": "Saint Helena", "lat": -15.9650, "lon": -5.7089},
    "FLK": {"name": "Falkland Islands", "lat": -51.7963, "lon": -59.5236},
    "COK": {"name": "Cook Islands", "lat": -21.2367, "lon": -159.7777},
    "NIU": {"name": "Niue", "lat": -19.0544, "lon": -169.8672},
    "WLF": {"name": "Wallis and Futuna", "lat": -13.7687, "lon": -177.1561},
    "SPM": {"name": "Saint Pierre and Miquelon", "lat": 46.8852, "lon": -56.3159},
    "BES": {"name": "Bonaire, Sint Eustatius and Saba", "lat": 12.1784, "lon": -68.2385},
    "AIA": {"name": "Anguilla", "lat": 18.2206, "lon": -63.0686},
}

# Composite Risk Score definition (explicitly surfaced in UI & API)
COMPOSITE_RISK_WEIGHTS = {
    "hhi_norm": 0.50,
    "import_gdp_norm": 0.25,
    "chokepoint_exposure": 0.25,
}
COMPOSITE_RISK_FORMULA = (
    "100 * (0.50 * min(HHI / 10000, 1) + 0.25 * min(ImportToGDP_pct / 5.0, 1) "
    "+ 0.25 * ChokepointExposedShare)"
)
