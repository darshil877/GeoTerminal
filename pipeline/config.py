PROJECT_NAME = "GeoTerminal"

COMMODITIES = {
    "270900": {"name": "Crude Petroleum Oil", "sector": "Energy"},
    "271111": {"name": "Liquefied Natural Gas (LNG)", "sector": "Energy"},
    "854231": {"name": "Electronic Integrated Circuits (Processors)", "sector": "Semiconductors"},
    "284690": {"name": "Rare-Earth Metal Compounds", "sector": "Critical Minerals"}
}

REPORTERS = {
    "699": {"iso3": "IND", "name": "India", "lat": 20.5937, "lon": 78.9629},
    "842": {"iso3": "USA", "name": "United States", "lat": 37.0902, "lon": -95.7129},
    "156": {"iso3": "CHN", "name": "China", "lat": 35.8617, "lon": 104.1954},
    "392": {"iso3": "JPN", "name": "Japan", "lat": 36.2048, "lon": 138.2529},
    "410": {"iso3": "KOR", "name": "South Korea", "lat": 35.9078, "lon": 127.7669},
    "276": {"iso3": "DEU", "name": "Germany", "lat": 51.1657, "lon": 10.4515},
    "826": {"iso3": "GBR", "name": "United Kingdom", "lat": 55.3781, "lon": -3.4360},
    "682": {"iso3": "SAU", "name": "Saudi Arabia", "lat": 23.8859, "lon": 45.0792},
    "784": {"iso3": "ARE", "name": "UAE", "lat": 23.4241, "lon": 53.8478},
    "36":  {"iso3": "AUS", "name": "Australia", "lat": -25.2744, "lon": 133.7751}
}

CHOKEPOINT_ROUTES = {
    ("SAU", "IND"): ["Strait of Hormuz"],
    ("ARE", "IND"): ["Strait of Hormuz"],
    ("SAU", "CHN"): ["Strait of Hormuz", "Strait of Malacca"],
    ("SAU", "JPN"): ["Strait of Hormuz", "Strait of Malacca"],
    ("SAU", "KOR"): ["Strait of Hormuz", "Strait of Malacca"],
    ("AUS", "CHN"): ["South China Sea"],
    ("AUS", "JPN"): ["Western Pacific"],
    ("CHN", "DEU"): ["Strait of Malacca", "Bab-el-Mandeb", "Suez Canal"],
    ("CHN", "GBR"): ["Strait of Malacca", "Bab-el-Mandeb", "Suez Canal"],
    ("CHN", "USA"): ["Taiwan Strait / East China Sea"],
    ("KOR", "USA"): ["East China Sea"],
}