"""
Backend Configuration & Shared State for CofAI Agri-Defense
"""

import os
import sys

backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def _load_dotenv_file():
    """Loads environment variables from project root .env without overriding existing process env."""
    env_path = os.path.join(BASE_DIR, ".env")
    if not os.path.exists(env_path):
        return
    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for raw_line in f:
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
    except Exception:
        pass


_load_dotenv_file()

import json
import urllib.request
import urllib.error
from urllib.parse import urlparse

SUPABASE_URL = (os.getenv("SUPABASE_URL") or "").rstrip("/")
SUPABASE_PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY") or ""
SUPABASE_SECRET_KEY = os.getenv("SUPABASE_SECRET_KEY") or ""
SUPABASE_JWKS_URL = os.getenv("SUPABASE_JWKS_URL") or (
    f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json" if SUPABASE_URL else ""
)
SUPABASE_STORAGE_BUCKET = "cofai-data"
SUPABASE_STORAGE_STATE_FILE = "db_state.json"

SUPABASE_CONFIG = {
    "driver": "Supabase",
    "url": SUPABASE_URL,
    "host": urlparse(SUPABASE_URL).hostname or "unconfigured",
    "database": "public (Supabase)",
    "jwksUrl": SUPABASE_JWKS_URL,
    "storageBucket": SUPABASE_STORAGE_BUCKET,
    "configured": bool(SUPABASE_URL and SUPABASE_SECRET_KEY),
}


def supabase_is_configured():
    return bool(SUPABASE_URL and SUPABASE_SECRET_KEY)


def supabase_request(method, path, payload=None, extra_headers=None, timeout=6):
    """Performs an authenticated HTTPS request to Supabase PostgREST, Auth, or Storage APIs."""
    if not supabase_is_configured():
        return 0, None, "Supabase credentials missing in .env"

    url = f"{SUPABASE_URL}{path}"
    headers = {
        "apikey": SUPABASE_SECRET_KEY,
        "Authorization": f"Bearer {SUPABASE_SECRET_KEY}",
    }
    if extra_headers:
        headers.update(extra_headers)

    data_bytes = None
    if payload is not None:
        if isinstance(payload, (bytes, bytearray)):
            data_bytes = bytes(payload)
        elif isinstance(payload, str):
            data_bytes = payload.encode("utf-8")
        else:
            data_bytes = json.dumps(payload).encode("utf-8")
            headers.setdefault("Content-Type", "application/json")

    req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            if not raw.strip():
                return resp.status, None, None
            try:
                return resp.status, json.loads(raw), None
            except Exception:
                return resp.status, raw, None
    except urllib.error.HTTPError as err:
        raw_err = err.read().decode("utf-8", errors="replace") if err.fp else str(err)
        return err.code, None, raw_err
    except Exception as err:
        return 0, None, str(err)


def supabase_pg_ready():
    """Returns True if Supabase public.users table exists and is reachable via PostgREST."""
    if not supabase_is_configured():
        return False
    status, _, _ = supabase_request("GET", "/rest/v1/users?select=id&limit=1")
    return 200 <= status < 300


def supabase_pg_get(table, query=""):
    suffix = f"?{query}" if query else ""
    status, data, err = supabase_request("GET", f"/rest/v1/{table}{suffix}")
    if 200 <= status < 300 and isinstance(data, list):
        return data, None
    return None, err or f"HTTP {status}"


def supabase_pg_upsert(table, rows):
    status, data, err = supabase_request(
        "POST",
        f"/rest/v1/{table}",
        payload=rows,
        extra_headers={
            "Prefer": "resolution=merge-duplicates,return=representation",
            "Content-Type": "application/json",
        },
    )
    return 200 <= status < 300, data, err


def supabase_pg_patch(table, filters_query, payload):
    status, data, err = supabase_request(
        "PATCH",
        f"/rest/v1/{table}?{filters_query}",
        payload=payload,
        extra_headers={
            "Prefer": "return=representation",
            "Content-Type": "application/json",
        },
    )
    return 200 <= status < 300, data, err


def supabase_pg_delete(table, filters_query):
    status, _, err = supabase_request("DELETE", f"/rest/v1/{table}?{filters_query}")
    return 200 <= status < 300, err


def supabase_ensure_bucket():
    status, buckets, _ = supabase_request("GET", "/storage/v1/bucket")
    if 200 <= status < 300 and isinstance(buckets, list):
        if any(b.get("name") == SUPABASE_STORAGE_BUCKET for b in buckets):
            return True
    create_status, _, _ = supabase_request(
        "POST",
        "/storage/v1/bucket",
        payload={"id": SUPABASE_STORAGE_BUCKET, "name": SUPABASE_STORAGE_BUCKET, "public": False},
    )
    return 200 <= create_status < 300 or create_status == 409


def supabase_storage_read_store():
    """Reads db_state.json from Supabase Cloud Storage bucket cofai-data."""
    if not supabase_is_configured():
        return None
    status, data, _ = supabase_request(
        "GET",
        f"/storage/v1/object/{SUPABASE_STORAGE_BUCKET}/{SUPABASE_STORAGE_STATE_FILE}",
    )
    if 200 <= status < 300 and isinstance(data, dict):
        return data
    return None


def supabase_storage_write_store(store):
    """Writes db_state.json to Supabase Cloud Storage bucket cofai-data."""
    if not supabase_is_configured():
        return False
    supabase_ensure_bucket()
    status, _, err = supabase_request(
        "POST",
        f"/storage/v1/object/{SUPABASE_STORAGE_BUCKET}/{SUPABASE_STORAGE_STATE_FILE}",
        payload=store,
        extra_headers={
            "Content-Type": "application/json",
            "x-upsert": "true",
        },
    )
    if not (200 <= status < 300):
        print(f"[Supabase Storage] Write warning ({status}): {err}")
        return False
    return True


def test_db_connection():
    """Tests the Supabase connection (PostgreSQL tables + Cloud Storage fallback) and returns status details."""
    if not supabase_is_configured():
        return {
            "connected": False,
            "driver": "Supabase",
            "database": "public (Supabase)",
            "host": SUPABASE_CONFIG["host"],
            "mode": "unconfigured",
            "schemaReady": False,
            "error": "SUPABASE_URL or SUPABASE_SECRET_KEY missing in .env",
            "tableCounts": {
                "users": 0,
                "lands": 0,
                "predictions": 0,
                "alerts": 0,
                "datasetItems": 0,
                "advisories": 0,
            },
            "config": SUPABASE_CONFIG,
        }

    schema_ready = supabase_pg_ready()
    mode = "postgres" if schema_ready else "supabase_storage"

    counts = {
        "users": 0,
        "lands": 0,
        "predictions": 0,
        "alerts": 0,
        "datasetItems": 0,
        "advisories": 0,
    }

    if schema_ready:
        for key, table in [
            ("users", "users"),
            ("lands", "lands"),
            ("predictions", "predictions"),
            ("alerts", "alerts"),
            ("datasetItems", "dataset_items"),
            ("advisories", "advisories"),
        ]:
            rows, _ = supabase_pg_get(table, "select=id")
            counts[key] = len(rows) if rows is not None else 0
    else:
        store = supabase_storage_read_store()
        if isinstance(store, dict):
            counts["users"] = len(store.get("users") or [])
            counts["lands"] = len(store.get("lands") or [])
            counts["predictions"] = len(store.get("predictions") or [])
            counts["alerts"] = len(store.get("alerts") or [])
            counts["datasetItems"] = len(store.get("dataset_items") or store.get("datasetItems") or [])
            counts["advisories"] = len(store.get("advisories") or [])

    auth_status, auth_data, _ = supabase_request("GET", "/auth/v1/admin/users?page=1&per_page=100")
    auth_users_count = len((auth_data or {}).get("users") or []) if 200 <= auth_status < 300 and isinstance(auth_data, dict) else 0

    return {
        "connected": True,
        "driver": "Supabase",
        "database": "public (Supabase)",
        "host": SUPABASE_CONFIG["host"],
        "mode": mode,
        "schemaReady": schema_ready,
        "authUsersCount": auth_users_count,
        "tableCounts": counts,
        "config": SUPABASE_CONFIG,
    }

# Candidate template directories for flexible execution
template_dirs = [
    os.path.join(BASE_DIR, "templates"),
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "templates"),
    os.path.join(os.getcwd(), "templates"),
    os.path.join(os.getcwd(), "..", "templates"),
    "templates"
]
valid_template_dirs = []
for d in template_dirs:
    if d not in valid_template_dirs:
        valid_template_dirs.append(d)

MODEL_PATH = os.path.join(os.path.dirname(__file__), "coffee_disease_model.h5")
CLASSES = ["Healthy", "Coffee Leaf Rust", "Spider Mites", "Unknown/Invalid"]

# Import custom ML modules dynamically
try:
    from model import CoffeeClassifierCNN, load_coffee_model
    from train import train_local_model, scan_dataset_directory
    from evaluate import generate_confusion_matrix, calculate_metrics
except ImportError:
    try:
        from backend.model import CoffeeClassifierCNN, load_coffee_model
        from backend.train import train_local_model, scan_dataset_directory
        from backend.evaluate import generate_confusion_matrix, calculate_metrics
    except ImportError:
        CoffeeClassifierCNN = None
        load_coffee_model = None
        train_local_model = None
        scan_dataset_directory = None
        generate_confusion_matrix = None
        calculate_metrics = None

# Global model state tracker
training_status = {
    "is_training": False,
    "current_epoch": 0,
    "total_epochs": 25,
    "current_loss": 0.142,
    "current_accuracy": 0.948,
    "message": "Model ready for local inference or retrain."
}

# Detailed disease & treatment knowledge base
DISEASE_DETAILS = {
    "Healthy": {
        "id": "Healthy",
        "name": "Healthy Coffee Plant",
        "scientificName": "Coffea arabica / Coffea canephora",
        "description": "Leaf surface exhibits robust chlorophyll pigmentation with intact cell walls, even cuticle thickness, and zero signs of hemileia vastatrix rust pustules or spider mite stippling.",
        "symptoms": ["Lush dark green foliage with glossy cuticle layer", "Normal venation and symmetrical leaf surface", "Absence of lesions, rust spores, or yellow halos"],
        "causes": ["Optimal soil moisture and nutrient balance", "Proper shade canopy management"],
        "severity": "None",
        "earlyWarningSigns": {
            "stage": "Stage 0 - Vigilant Maintenance",
            "visualCues": ["Glossy waxy cuticle", "Intact green leaf veins", "Normal stomatal aperture without stippling"],
            "incubationDays": 0,
            "environmentalTriggers": {"humidity": "40% - 65%", "leafWetness": "< 2 hours", "temp": "18-23°C", "shadeCondition": "35-40%"},
            "fieldScoutingChecklist": ["Bi-weekly zigzag scout across 20 bushes/Ha", "Check leaf undersides on 5 leaves/tier"],
            "alertMessage": "Foliage in peak health. Maintain preventative cultural hygiene."
        },
        "excisionAndRemoval": {
            "waterProtocols": {
                "directive": "Maintain Ground Drip Irrigation & Minimize Free Canopy Wetness",
                "technique": "Direct water at root zone via drip lines; avoid overhead sprinkler wetting of foliage.",
                "spiderMitesWaterJet": {"nozzlePressure": "N/A - Baseline", "timing": "Morning root saturation", "purpose": "Maintain leaf turgor", "frequency": "Weekly"},
                "rustWaterCaution": {"warning": "Avoid foliar wetting", "explanation": "Leaf wetness > 6h triggers spore germination", "permittedUsage": "Ground drip only"}
            },
            "sanitationPruningStages": {
                "mild": {"range": "0% - 5%", "action": "Desuckering", "tool": "Sterilized bypass shears", "steps": ["Remove vertical water shoots"], "disposal": "Field mulch"},
                "moderate": {"range": "5% - 15%", "action": "Canopy Aeration & Skirt Lifting", "tool": "Pruning saw", "steps": ["Lift lower canopy 30cm"], "disposal": "Compost"},
                "severe": {"range": "N/A", "action": "Standard 5-year cycle", "tool": "Saw", "steps": ["Cycle older wood"], "disposal": "Firewood"},
                "toolSterilization": "Dip tools in 70% alcohol or 1:10 bleach solution."
            },
            "internetAgronomicPractices": {
                "source": "KALRO / CABI / World Coffee Research",
                "practices": ["Regulate agroforestry shade to 35-45%", "Foliar zinc & boron spray", "Napier grass windbreak borders"]
            }
        },
        "recommendedTreatment": ["Maintain scheduled organic mulch and canopy pruning", "Continue regular biometric leaf surveillance every 14 days"],
        "preventionMethods": ["Foliar nutrition checks", "Ensure 50-60% shade canopy"],
        "organicOptions": ["Maintain organic mulch layer"],
        "chemicalOptions": ["N/A - Plant is Healthy"]
    },
    "Coffee Leaf Rust": {
        "id": "Coffee Leaf Rust",
        "name": "Coffee Leaf Rust",
        "scientificName": "Hemileia vastatrix",
        "description": "A devastating fungal pathogen causing powdery orange-yellow spots on the underside of coffee leaves, leading to premature defoliation and yield reduction.",
        "symptoms": ["Powdery orange spots on lower leaf surface", "Yellow chlorotic halos on upper leaf surface", "Early leaf drop"],
        "causes": ["High humidity (>80%) and warm temperatures (15-28°C)", "Wind and splash dispersion of urediniospores"],
        "severity": "High",
        "earlyWarningSigns": {
            "stage": "Stage 0 - Incipient Pre-Sporulation (Chlorotic Fleck Stage)",
            "visualCues": [
                "Translucent pale yellow chlorotic pinhead flecks (1-3mm) on upper leaf surface",
                "Absence of powdery orange pustules on underside (spores incubating in mesophyll)",
                "Faint translucent circular halos visible against sunlight"
            ],
            "incubationDays": 21,
            "latencyWindow": "14 to 42 days latent incubation inside leaf before spore explosion",
            "environmentalTriggers": {
                "humidity": "> 80% Relative Humidity for 48 consecutive hours",
                "leafWetness": "> 6 continuous hours of nocturnal leaf wetness (dew or drizzle)",
                "temp": "21°C - 25°C optimal germination bracket",
                "shadeCondition": "> 50% dense unpruned canopy trapping micro-humidity"
            },
            "fieldScoutingChecklist": [
                "Backlit examination of upper foliage against daylight",
                "Scout lower canopy tier first (closest to soil splash)",
                "Check valley-floor parcel sections with prolonged morning mist"
            ],
            "alertMessage": "CRITICAL EARLY WARNING: Chlorotic flecks detected without sporulation! Immediate pinpoint excision and copper-wash halts 95% of spore outbreaks."
        },
        "excisionAndRemoval": {
            "waterProtocols": {
                "directive": "STRICT WATER CAUTION: NEVER SPRAY WATER-JET ON SPORULATING RUST",
                "technique": "Overhead water sprays act as dispersal vectors! Water must strictly serve as a carrier for calibrated copper or bio-fungicide sprays.",
                "spiderMitesWaterJet": {
                    "nozzlePressure": "PROHIBITED FOR RUST: Water droplets shatter spore pustules and splash millions of urediniospores onto adjacent healthy branches.",
                    "timing": "Do NOT wash foliage with water during active rust sporulation.",
                    "purpose": "Water droplets provide the exact free moisture film required for fungal appressoria penetration.",
                    "frequency": "Convert immediately to ground drip irrigation."
                },
                "rustWaterCaution": {
                    "warning": "FATAL DISPERSAL HAZARD: Rain splash and overhead irrigation are the #1 vectors of coffee rust epidemics.",
                    "explanation": "Hemileia vastatrix requires 2-4 hours of liquid water film on the leaf underside to germinate and penetrate stomata.",
                    "permittedUsage": "Water must only be used to dissolve Copper Oxychloride 50 WP (2.5g/L) or Bordeaux Mixture (1%)."
                }
            },
            "sanitationPruningStages": {
                "mild": {
                    "range": "< 15% Leaf Area Affected (Stage 1: Spot Excision)",
                    "action": "Pinpoint Leaf Excision & Immediate Airtight Bagging",
                    "tool": "Bypass secateurs sterilized in 70% alcohol",
                    "steps": [
                        "Clip individual infected leaves with a 2-3 cm buffer into green healthy tissue",
                        "Deposit severed leaves DIRECTLY into a sealable polythene bag at the bush (never let leaves fall to soil bed)",
                        "Seal bag immediately to prevent air currents from carrying detached urediniospores",
                        "Disinfect secateurs in alcohol dip before touching the next bush"
                    ],
                    "disposal": "Bury in pit at least 50 cm (2 feet) deep and cover with quicklime, or incinerate in a closed burner downwind."
                },
                "moderate": {
                    "range": "15% - 40% Infection (Stage 2: Lateral Branch Pruning)",
                    "action": "Selective Lateral Branch Cutback, Skirt Pruning & Desuckering",
                    "tool": "Sanitized bypass pruners and curved pruning saw",
                    "steps": [
                        "Cut affected primary lateral branches 5 cm back into clean, symptom-free green wood beyond the last lesion",
                        "Perform Skirt Pruning: prune all lower branches within 35-40 cm of soil surface to eliminate rain-splash spore rebound",
                        "Desucker all vertical water shoots in tree center to open canopy to solar UV radiation and wind currents",
                        "Within 24 hours of cutting, spray entire bush with Copper Oxychloride 50 WP (50g per 20L water) to cauterize wound sites"
                    ],
                    "disposal": "Bag prunings immediately, transport out of orchard, and safely incinerate or deep-bury."
                },
                "severe": {
                    "range": "> 40% Infection or Dieback (Stage 3: Stumping / Rejuvenation)",
                    "action": "Stumping (Rejuvenation Pruning) & Tree Wound Cauterization",
                    "tool": "Disinfected bow saw or chainsaw, tree wound paste",
                    "steps": [
                        "Cut the main coffee trunk 30-45 cm (12-18 inches) above soil level at a sharp 45-degree angle slanting away from prevailing rains (sheds water and prevents stem rot)",
                        "Immediately paint the cut surface with thick Copper Oxychloride paste or agricultural wound sealant to prevent wood rot and stem borer beetles",
                        "Allow 2-3 vigorous new suckers to emerge; select the 2 strongest stems for subsequent crop cycle",
                        "Rake up and destroy all fallen leaf litter under the bush perimeter"
                    ],
                    "disposal": "Complete incineration of diseased limbs downwind outside coffee plantation."
                },
                "toolSterilization": "Dip cutting tools in 70% Isopropyl Alcohol or 1:10 household bleach solution for 30 seconds between EVERY coffee bush."
            },
            "internetAgronomicPractices": {
                "source": "KALRO Coffee Research Institute & CABI Plantwise / World Coffee Research Protocols",
                "practices": [
                    "Agroforestry Canopy Calibration: Maintain 35-45% shade (e.g. Grevillea robusta); heavy shade >60% creates a persistent dew chamber that accelerates rust by 300%.",
                    "Nutritional Cuticle Fortification: Apply foliar Potassium (K) and Calcium (Ca) to thicken epidermal cell walls, mechanically resisting fungal appressorium penetration.",
                    "Hyperparasitic Biological Control: Introduce Lecanicillium lecanii (white halo fungus) which naturally parasitizes and mummifies Hemileia vastatrix spore pustules during humid weather.",
                    "Planting Resistant Cultivars: Replace old susceptible Arabica (SL28, SL34) with certified Batian or Ruiru 11 hybrids with composite SH-gene resistance."
                ]
            }
        },
        "recommendedTreatment": ["Apply copper-based fungicides (Bordeaux mixture 1%)", "Prune dense branches to improve airflow"],
        "preventionMethods": ["Plant rust-resistant varieties (Ruiru 11, Batian)", "Maintain proper tree spacing (2x2m)"],
        "organicOptions": ["Bordeaux mixture", "Neem oil spray"],
        "chemicalOptions": ["Copper Oxychloride 50% WP", "Triadimefon 25% EC"]
    },
    "Spider Mites": {
        "id": "Spider Mites",
        "name": "Red Spider Mite Infestation",
        "scientificName": "Oligonychus coffeae",
        "description": "Microscopic arachnid pests that pierce leaf cells to extract sap, causing bronzing, stippling, and fine silken webbing across upper leaf surfaces.",
        "symptoms": ["Bronze or rusty-brown leaf discoloration", "Yellow stippling/speckling along leaf veins", "Fine silk webbing on leaf underside"],
        "causes": ["Dry, dusty conditions and hot weather", "Pesticide misuse destroying natural predators"],
        "severity": "Moderate",
        "earlyWarningSigns": {
            "stage": "Stage 0 - Microscopic Stippling & Foliar Luster Loss",
            "visualCues": [
                "Subtle pinprick yellow stippling along midrib and secondary lateral veins",
                "Loss of natural waxy sheen/luster on upper foliage (leaves appear dull and dusty)",
                "Microscopic silken strands spanning leaf petiole crevices visible with 10x hand lens",
                "Active nymph clusters along lower leaf veins before broad bronzing occurs"
            ],
            "incubationDays": 7,
            "latencyWindow": "5 to 9 days from egg to reproductive adult under warm weather (>26°C)",
            "environmentalTriggers": {
                "humidity": "< 50% Dry Ambient Relative Humidity",
                "leafWetness": "< 1 hour wetness (prolonged drought > 10 consecutive rainless days)",
                "temp": "> 27°C ambient temperature accelerates egg incubation by 250%",
                "shadeCondition": "Zero or sparse canopy shade exposing leaves to intense thermal stress and dust"
            },
            "fieldScoutingChecklist": [
                "Tap foliage over white paper sheet and look for moving reddish-brown specks",
                "Inspect bushes directly bordering unpaved dirt roads (dust vectors)",
                "Check upper canopy leaves directly exposed to full afternoon sun"
            ],
            "alertMessage": "EARLY WARNING: Vein stippling and micro-webbing detected! High-pressure water spraying on leaf undersides will disrupt colonies and destroy eggs without requiring chemical acaricides."
        },
        "excisionAndRemoval": {
            "waterProtocols": {
                "directive": "PRIMARY NON-CHEMICAL INTERVENTION: HIGH-PRESSURE WATER-JET WASH",
                "technique": "Spray pressurized water streams directly at leaf undersides where colonies reside.",
                "spiderMitesWaterJet": {
                    "nozzlePressure": "15 - 20 PSI (Pencil-stream or coarse fan nozzle)",
                    "timing": "Early morning (06:00 - 08:30) before ambient heat peaks",
                    "purpose": "Physically dislodges adult mites, shreds protective silk webs, drowns eggs, and raises boundary micro-humidity which halts mite egg viability",
                    "frequency": "Repeat every 3 to 4 days for 2 cycles to interrupt hatching eggs"
                },
                "rustWaterCaution": {
                    "warning": "Coordinate with Rust Status: Ensure plot does not have concurrent rust infection before widespread water blasting.",
                    "explanation": "High water impact is benign for mites but would splash rust spores if rust pustules are present.",
                    "permittedUsage": "Use targeted water-jet specifically on mite-flagged bushes."
                }
            },
            "sanitationPruningStages": {
                "mild": {
                    "range": "< 15% Leaf Area Damaged (Stage 1: Water Wash & Targeted Picking)",
                    "action": "Water-Jet Foliar Wash & Selective Plucking of Webbed Leaves",
                    "tool": "High-pressure knapsack sprayer with clean water, secateurs",
                    "steps": [
                        "Direct high-pressure clean water spray upward against undersides of affected leaves",
                        "Manually pinch off leaves with dense web mats and place into bucket of soapy water",
                        "Apply neem oil emulsion (10ml neem oil + 2ml liquid soap per liter of water) 2 hours after water spray dries"
                    ],
                    "disposal": "Submerge plucked leaves into soapy water bucket to drown mites; do not leave on ground."
                },
                "moderate": {
                    "range": "15% - 40% Leaf Bronzing (Stage 2: Branch Pruning & Canopy Irrigation)",
                    "action": "Selective Branch Pruning & Overhead Micro-Sprinkler Irrigation",
                    "tool": "Sterilized bypass shears, misting nozzle",
                    "steps": [
                        "Snip severely bronzed, brittle twigs back to healthy node with active sap flow",
                        "Clear dead inner twigs that harbor dormant mite overwintering colonies",
                        "Apply potassium salt of fatty acids (insecticidal soap 20g/L) or Abamectin 1.8% EC (1ml/L)",
                        "Damp down surrounding farm roads and pathways with water to suppress dust clouds"
                    ],
                    "disposal": "Burn or deep-bury brittle twigs away from coffee field."
                },
                "severe": {
                    "range": "> 40% Defoliation & Scorching (Stage 3: Severe Pruning & Predatory Release)",
                    "action": "Corrective Heavy Pruning & Biological Predatory Mite Inoculation",
                    "tool": "Pruning saw, shears, acaricide spray",
                    "steps": [
                        "Cut back scorched, defoliated branches into second-year wood to stimulate vigorous flush",
                        "Spray selective acaricide (Spiromesifen 22.9% SC at 0.8ml/L) ensuring total underside coverage",
                        "Introduce predatory phytoseiid mites (Phytoseiulus persimilis or Neoseiulus californicus) 14 days after acaricide application",
                        "Apply generous organic mulch and irrigate root zone to relieve tree water deficit"
                    ],
                    "disposal": "Bag and safely incinerate heavily webbed branches."
                },
                "toolSterilization": "Wipe secateurs with 70% alcohol between trees to avoid transferring microscopic mite eggs."
            },
            "internetAgronomicPractices": {
                "source": "CABI Invasive Species Compendium / KALRO Horticultural & Coffee Research Protocols",
                "practices": [
                    "Dust-Suppression Vegetative Windbreaks: Plant thick rows of Napier grass (Pennisetum purpureum) along farm roadsides to filter 90% of road dust that triggers mite blooms.",
                    "Roadside Water Damping: Lightly spray water on dirt access tracks during dry harvest seasons to eliminate dust plumes.",
                    "Predator Conservation: Avoid broad-spectrum synthetic pyrethroids (e.g. Cypermethrin) which kill beneficial predatory thrips, ladybird beetles (Stethorus), and phytoseiid mites.",
                    "Foliar Potassium Silicate: Spray soluble potassium silicate (2g/L) to deposit hard silica crystals in leaf epidermis, breaking mite piercing mouthparts."
                ]
            }
        },
        "recommendedTreatment": ["Apply miticide/acaricide targeted for spider mites", "Spray high-pressure water streams on lower canopy"],
        "preventionMethods": ["Preserve predatory phytoseiid mites", "Avoid broad-spectrum synthetic insecticides"],
        "organicOptions": ["Insecticidal Soap", "Neem seed extract"],
        "chemicalOptions": ["Abamectin 1.8% EC", "Spirodiclofen 240 SC"]
    },
    "Invalid": {
        "id": "Unknown/Invalid",
        "name": "Unknown / Invalid Input Image",
        "scientificName": "Non-Coffee Leaf or Low Quality Image",
        "description": "The uploaded image could not be verified as a valid coffee leaf sample due to poor lighting, severe blurriness, extreme occlusion, or non-agricultural subject matter.",
        "symptoms": ["Absence of identifiable leaf foliage features", "Model confidence score below 0.60 threshold", "Out of focus image or non-leaf object photographed"],
        "causes": ["Camera misaligned or shaky", "Non-leaf subject photographed", "Low resolution or poor lighting"],
        "severity": "Low",
        "recommendedTreatment": ["Re-photograph leaf in well-lit natural daylight", "Ensure coffee leaf occupies >70% of frame"],
        "preventionMethods": ["Use auto-focus before capturing", "Position camera 15-20cm directly above leaf surface"],
        "organicOptions": ["Retake photo in clear natural light"],
        "chemicalOptions": ["N/A"]
    },
    "Unknown/Invalid": {
        "id": "Unknown/Invalid",
        "name": "Unknown / Invalid Input Image",
        "scientificName": "Non-Coffee Leaf or Low Quality Image",
        "description": "The uploaded image could not be verified as a valid coffee leaf sample due to poor lighting, severe blurriness, extreme occlusion, or non-agricultural subject matter.",
        "symptoms": ["Absence of identifiable leaf foliage features", "Model confidence score below 0.60 threshold", "Out of focus image or non-leaf object photographed"],
        "causes": ["Camera misaligned or shaky", "Non-leaf subject photographed", "Low resolution or poor lighting"],
        "severity": "Low",
        "recommendedTreatment": ["Re-photograph leaf in well-lit natural daylight", "Ensure coffee leaf occupies >70% of frame"],
        "preventionMethods": ["Use auto-focus before capturing", "Position camera 15-20cm directly above leaf surface"],
        "organicOptions": ["Retake photo in clear natural light"],
        "chemicalOptions": ["N/A"]
    }
}

DATASET_ITEMS = []

HISTORY_RECORDS = []

