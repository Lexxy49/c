"""
Database & Persistence Helper for Lands, Scans, and Proximity Alerts
Synchronizes with cofai_db.json and MySQL if available.
"""

import json
import os
import math
import time
from config import BASE_DIR, DB_CONFIG, get_db_connection

DB_JSON_PATH = os.path.join(BASE_DIR, "cofai_db.json")


def load_db():
    """Loads cofai_db.json safely."""
    if not os.path.exists(DB_JSON_PATH):
        return {
            "users": [],
            "lands": [],
            "predictions": [],
            "alerts": [],
            "datasetItems": [],
            "feedback": []
        }
    try:
        with open(DB_JSON_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"[!] Error reading {DB_JSON_PATH}: {e}")
        return {
            "users": [],
            "lands": [],
            "predictions": [],
            "alerts": [],
            "datasetItems": [],
            "feedback": []
        }


def save_db(data):
    """Saves memory object to cofai_db.json safely."""
    try:
        with open(DB_JSON_PATH, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
        return True
    except Exception as e:
        print(f"[!] Error writing {DB_JSON_PATH}: {e}")
        return False


def haversine_distance(lat1, lon1, lat2, lon2):
    """Calculates the great-circle distance between two points in km."""
    R = 6371.0  # Earth radius in kilometers
    dLat = math.radians(lat2 - lat1)
    dLon = math.radians(lon2 - lon1)
    a = (
        math.sin(dLat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dLon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(R * c, 2)


def get_all_lands():
    db = load_db()
    lands = db.get("lands", [])
    users = {u.get("id"): u.get("name") for u in db.get("users", [])}
    for l in lands:
        if not l.get("farmer_name"):
            l["farmer_name"] = users.get(l.get("farmer_id"), "Registered Farmer")
    return lands


def get_land_by_id(land_id):
    lands = get_all_lands()
    for l in lands:
        if l.get("id") == land_id:
            return l
    return None


def create_land(land_data):
    db = load_db()
    lands = db.get("lands", [])
    users = {u.get("id"): u.get("name") for u in db.get("users", [])}

    # Generate unique ID
    existing_nums = []
    for l in lands:
        lid = l.get("id", "")
        if lid.startswith("LND-"):
            try:
                existing_nums.append(int(lid.replace("LND-", "")))
            except ValueError:
                pass
    next_num = max(existing_nums, default=100) + 1
    new_id = f"LND-{next_num}"

    farmer_id = land_data.get("farmer_id") or "USR-8821"
    farmer_name = land_data.get("farmer_name") or users.get(farmer_id, "Wanjiku Kamau")

    new_land = {
        "id": new_id,
        "farmer_id": farmer_id,
        "farmer_name": farmer_name,
        "land_name": land_data.get("land_name") or f"Land Parcel {new_id}",
        "latitude": float(land_data.get("latitude", -1.1714)),
        "longitude": float(land_data.get("longitude", 36.8356)),
        "area_size": float(land_data.get("area_size", 2.5)),
        "location_description": land_data.get("location_description") or "",
        "coffee_variety": land_data.get("coffee_variety") or "SL28 & Ruiru 11",
        "county": land_data.get("county") or "Kiambu County",
        "status": "Healthy",
        "total_scans": 0,
        "last_scan_date": None,
        "created_at": time.strftime("%Y-%m-%d %H:%M:%S")
    }

    lands.insert(0, new_land)
    db["lands"] = lands
    save_db(db)
    return new_land


def update_land(land_id, updates):
    db = load_db()
    lands = db.get("lands", [])
    for l in lands:
        if l.get("id") == land_id:
            for k, v in updates.items():
                l[k] = v
            db["lands"] = lands
            save_db(db)
            return l
    return None


def delete_land(land_id):
    db = load_db()
    lands = db.get("lands", [])
    initial_len = len(lands)
    lands = [l for l in lands if l.get("id") != land_id]
    if len(lands) < initial_len:
        db["lands"] = lands
        save_db(db)
        return True
    return False


def get_all_alerts():
    db = load_db()
    return db.get("alerts", [])


def mark_alert_read(alert_id):
    db = load_db()
    alerts = db.get("alerts", [])
    for a in alerts:
        if a.get("id") == alert_id or a.get("alert_id") == alert_id:
            a["status"] = "read"
            db["alerts"] = alerts
            save_db(db)
            return True
    return False


def mark_all_alerts_read_for_farmer(farmer_id):
    db = load_db()
    alerts = db.get("alerts", [])
    for a in alerts:
        if not farmer_id or a.get("target_farmer_id") == farmer_id:
            a["status"] = "read"
    db["alerts"] = alerts
    save_db(db)
    return True


DEFAULT_ALERT_SETTINGS = {
    "minInfectedLeaves": 5,
    "minScanAreaHa": 0.5,
    "alertRadiusKm": 10.0,
    "maxAlertsPerTrigger": 25,
    "rollingWindowDays": 7,
    "updatedBy": "System Default",
    "updatedAt": "2026-11-24 00:00:00",
}


def _clamp(val, default_val, min_v, max_v, as_int=False):
    try:
        num = float(val)
        if not math.isfinite(num):
            num = float(default_val)
    except (TypeError, ValueError):
        num = float(default_val)
    num = max(min_v, min(max_v, num))
    return int(round(num)) if as_int else num


def normalize_alert_settings(raw=None):
    src = raw if isinstance(raw, dict) else {}
    return {
        "minInfectedLeaves": _clamp(src.get("minInfectedLeaves", src.get("min_infected_leaves")), DEFAULT_ALERT_SETTINGS["minInfectedLeaves"], 1, 100, as_int=True),
        "minScanAreaHa": round(_clamp(src.get("minScanAreaHa", src.get("min_scan_area_ha")), DEFAULT_ALERT_SETTINGS["minScanAreaHa"], 0.1, 50.0), 2),
        "alertRadiusKm": round(_clamp(src.get("alertRadiusKm", src.get("alert_radius_km")), DEFAULT_ALERT_SETTINGS["alertRadiusKm"], 1.0, 50.0), 1),
        "maxAlertsPerTrigger": _clamp(src.get("maxAlertsPerTrigger", src.get("max_alerts_per_trigger")), DEFAULT_ALERT_SETTINGS["maxAlertsPerTrigger"], 1, 200, as_int=True),
        "rollingWindowDays": _clamp(src.get("rollingWindowDays", src.get("rolling_window_days")), DEFAULT_ALERT_SETTINGS["rollingWindowDays"], 1, 30, as_int=True),
        "updatedBy": str(src.get("updatedBy") or DEFAULT_ALERT_SETTINGS["updatedBy"]),
        "updatedAt": str(src.get("updatedAt") or DEFAULT_ALERT_SETTINGS["updatedAt"]),
    }


def get_alert_settings():
    db = load_db()
    return normalize_alert_settings(db.get("alert_settings") or db.get("alertSettings"))


def save_alert_settings(updates):
    db = load_db()
    current = get_alert_settings()
    merged = dict(current)
    if isinstance(updates, dict):
        merged.update(updates)
    merged["updatedBy"] = (updates or {}).get("updatedBy") or "Agricultural Officer"
    merged["updatedAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
    normalized = normalize_alert_settings(merged)
    db["alert_settings"] = normalized
    save_db(db)
    return normalized


def get_alert_gate_status(origin_scan_id, origin_land_id, disease):
    settings = get_alert_settings()
    origin_land = get_land_by_id(origin_land_id)
    parcel_area = float((origin_land or {}).get("area_size") or 1.0)

    if disease in ["Healthy", "Unknown/Invalid", "Invalid", None, ""]:
        return {
            "triggered": False,
            "parcelInfectedCount": 0,
            "minInfectedLeaves": settings["minInfectedLeaves"],
            "parcelAreaHa": parcel_area,
            "minScanAreaHa": settings["minScanAreaHa"],
            "alertRadiusKm": settings["alertRadiusKm"],
            "maxAlertsPerTrigger": settings["maxAlertsPerTrigger"],
            "rollingWindowDays": settings["rollingWindowDays"],
            "reason": "Healthy or invalid scan does not trigger disease alerts.",
        }

    db = load_db()
    predictions = db.get("predictions", [])
    cutoff_ts = time.time() - (settings["rollingWindowDays"] * 86400)
    matching = []
    for p in predictions:
        if p.get("land_id") != origin_land_id:
            continue
        p_dis = p.get("diseaseClass") or p.get("disease_detected") or ""
        if p_dis not in ["Coffee Leaf Rust", "Spider Mites"]:
            continue
        ts_str = p.get("timestamp") or p.get("scan_date") or ""
        in_window = True
        if ts_str:
            try:
                t_struct = time.strptime(ts_str[:19], "%Y-%m-%d %H:%M:%S")
                in_window = time.mktime(t_struct) >= cutoff_ts
            except Exception:
                in_window = True
        if in_window:
            matching.append(p)

    has_current = any((p.get("id") == origin_scan_id or p.get("scan_id") == origin_scan_id) for p in matching)
    parcel_infected_count = len(matching) + (0 if has_current else 1)

    if parcel_area < settings["minScanAreaHa"]:
        return {
            "triggered": False,
            "parcelInfectedCount": parcel_infected_count,
            "minInfectedLeaves": settings["minInfectedLeaves"],
            "parcelAreaHa": parcel_area,
            "minScanAreaHa": settings["minScanAreaHa"],
            "alertRadiusKm": settings["alertRadiusKm"],
            "maxAlertsPerTrigger": settings["maxAlertsPerTrigger"],
            "rollingWindowDays": settings["rollingWindowDays"],
            "reason": f"Parcel area ({parcel_area} Ha) is below the Officer minimum scan area ({settings['minScanAreaHa']} Ha).",
        }

    if parcel_infected_count < settings["minInfectedLeaves"]:
        return {
            "triggered": False,
            "parcelInfectedCount": parcel_infected_count,
            "minInfectedLeaves": settings["minInfectedLeaves"],
            "parcelAreaHa": parcel_area,
            "minScanAreaHa": settings["minScanAreaHa"],
            "alertRadiusKm": settings["alertRadiusKm"],
            "maxAlertsPerTrigger": settings["maxAlertsPerTrigger"],
            "rollingWindowDays": settings["rollingWindowDays"],
            "reason": f"Logged {parcel_infected_count} of {settings['minInfectedLeaves']} infected leaf scans needed in the last {settings['rollingWindowDays']} days before neighbor alerts dispatch.",
        }

    return {
        "triggered": True,
        "parcelInfectedCount": parcel_infected_count,
        "minInfectedLeaves": settings["minInfectedLeaves"],
        "parcelAreaHa": parcel_area,
        "minScanAreaHa": settings["minScanAreaHa"],
        "alertRadiusKm": settings["alertRadiusKm"],
        "maxAlertsPerTrigger": settings["maxAlertsPerTrigger"],
        "rollingWindowDays": settings["rollingWindowDays"],
        "reason": f"Threshold met ({parcel_infected_count}/{settings['minInfectedLeaves']} infected leaves across {parcel_area} Ha).",
    }


def generate_regional_disease_alerts(origin_scan_id, origin_land_id, disease, radius_km=None):
    """
    Checks Officer alert thresholds (minimum infected leaves & minimum parcel area),
    then locates nearby coffee lands within radius_km up to maxAlertsPerTrigger.
    """
    if disease in ["Healthy", "Unknown/Invalid", "Invalid"]:
        return []

    gate = get_alert_gate_status(origin_scan_id, origin_land_id, disease)
    if not gate["triggered"]:
        return []

    effective_radius = float(radius_km) if radius_km is not None else float(gate["alertRadiusKm"])
    origin_land = get_land_by_id(origin_land_id)
    if not origin_land:
        return []

    origin_lat = origin_land.get("latitude", 0)
    origin_lon = origin_land.get("longitude", 0)
    origin_name = origin_land.get("land_name", origin_land_id)

    db = load_db()
    all_lands = db.get("lands", [])
    users = {u.get("id"): u.get("name") for u in db.get("users", [])}
    alerts = db.get("alerts", [])
    generated = []

    candidates = []
    for target in all_lands:
        if target.get("id") == origin_land_id:
            continue
        dist = haversine_distance(origin_lat, origin_lon, target.get("latitude", 0), target.get("longitude", 0))
        if dist <= effective_radius:
            candidates.append((dist, target))

    candidates.sort(key=lambda item: item[0])
    candidates = candidates[:gate["maxAlertsPerTrigger"]]

    for dist, target in candidates:
        target_id = target.get("id")
        target_farmer_id = target.get("farmer_id") or "USR-8821"
        target_farmer_name = target.get("farmer_name") or users.get(target_farmer_id, "Neighbor Farmer")
        target_land_name = target.get("land_name", target_id)

        alert_id = f"ALT-{int(time.time()) % 100000}-{len(alerts) + 1}"
        severity = "Critical" if dist <= 3.0 else ("High" if dist <= 7.0 else "Medium")

        alert_record = {
            "id": alert_id,
            "alert_id": alert_id,
            "origin_scan_id": origin_scan_id,
            "origin_land_id": origin_land_id,
            "origin_land_name": origin_name,
            "target_farmer_id": target_farmer_id,
            "target_farmer_name": target_farmer_name,
            "target_land_id": target_id,
            "target_land_name": target_land_name,
            "disease_detected": disease,
            "severity": severity,
            "distance_km": dist,
            "radius_km": effective_radius,
            "alert_type": "disease_outbreak",
            "message": f"OUTBREAK ALERT: {disease} threshold reached ({gate['parcelInfectedCount']} infected leaves at {origin_name}, {dist} km from your parcel {target_land_name}). Recommended to inspect lower canopy and apply preventive treatments.",
            "status": "unread",
            "created_at": time.strftime("%Y-%m-%d %H:%M:%S")
        }

        alerts.insert(0, alert_record)
        generated.append(alert_record)

    if generated:
        db["alerts"] = alerts
        save_db(db)

    return generated
