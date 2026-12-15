"""
Database & Persistence Helper for Lands, Scans, and Proximity Alerts.
Persists exclusively to Supabase (PostgreSQL PostgREST tables with Cloud Storage fallback).
"""

import math
import time
from config import (
    supabase_is_configured,
    supabase_pg_ready,
    supabase_pg_get,
    supabase_pg_upsert,
    supabase_pg_patch,
    supabase_pg_delete,
    supabase_storage_read_store,
    supabase_storage_write_store,
)


def _empty_store():
    return {
        "users": [],
        "lands": [],
        "predictions": [],
        "scan_reviews": [],
        "alerts": [],
        "dataset_items": [],
        "advisories": [],
        "alert_settings": dict(DEFAULT_ALERT_SETTINGS),
    }


def _normalize_prediction_row(r):
    if not isinstance(r, dict):
        return r
    out = dict(r)
    out.setdefault("diseaseClass", r.get("disease_class") or r.get("disease_detected") or "Healthy")
    out.setdefault("disease_detected", out["diseaseClass"])
    out.setdefault("confidenceScore", r.get("confidence_score") or 0)
    out.setdefault("confidence_score", out["confidenceScore"])
    out.setdefault("imageUrl", r.get("image_url") or r.get("image_path") or "")
    out.setdefault("image_path", out["imageUrl"])
    out.setdefault("timestamp", r.get("scan_date") or "")
    out.setdefault("scan_date", out["timestamp"])
    return out


def load_db():
    """Loads operational collections exclusively from Supabase (Postgres or Cloud Storage)."""
    empty = _empty_store()
    if not supabase_is_configured():
        return empty

    if supabase_pg_ready():
        users, _ = supabase_pg_get("users", "select=*")
        lands, _ = supabase_pg_get("lands", "select=*&order=created_at.desc")
        predictions, _ = supabase_pg_get("predictions", "select=*&order=timestamp.desc")
        scan_reviews, _ = supabase_pg_get("scan_reviews", "select=*")
        alerts, _ = supabase_pg_get("alerts", "select=*&order=created_at.desc")
        dataset_items, _ = supabase_pg_get("dataset_items", "select=*")
        advisories, _ = supabase_pg_get("advisories", "select=*")
        settings_rows, _ = supabase_pg_get("alert_settings", "select=*&limit=1")
        alert_settings = (
            normalize_alert_settings(settings_rows[0])
            if isinstance(settings_rows, list) and settings_rows
            else dict(DEFAULT_ALERT_SETTINGS)
        )
        return {
            "users": users or [],
            "lands": lands or [],
            "predictions": [_normalize_prediction_row(p) for p in (predictions or [])],
            "scan_reviews": scan_reviews or [],
            "alerts": alerts or [],
            "dataset_items": dataset_items or [],
            "advisories": advisories or [],
            "alert_settings": alert_settings,
        }

    store = supabase_storage_read_store()
    if isinstance(store, dict):
        return {
            "users": store.get("users") or [],
            "lands": store.get("lands") or [],
            "predictions": [_normalize_prediction_row(p) for p in (store.get("predictions") or [])],
            "scan_reviews": store.get("scan_reviews") or [],
            "alerts": store.get("alerts") or [],
            "dataset_items": store.get("dataset_items") or store.get("datasetItems") or [],
            "advisories": store.get("advisories") or [],
            "alert_settings": normalize_alert_settings(store.get("alert_settings") or store.get("alertSettings")),
        }

    return empty


def save_db(data):
    """Persists operational store updates to Supabase Cloud Storage or PostgreSQL tables."""
    if not supabase_is_configured() or not isinstance(data, dict):
        return False

    if supabase_pg_ready():
        ok_all = True
        if data.get("lands"):
            ok, _, _ = supabase_pg_upsert("lands", data["lands"])
            ok_all = ok_all and ok
        if data.get("alerts"):
            ok, _, _ = supabase_pg_upsert("alerts", data["alerts"])
            ok_all = ok_all and ok
        if data.get("alert_settings"):
            settings = normalize_alert_settings(data["alert_settings"])
            row = {
                "id": 1,
                "min_infected_leaves": settings["minInfectedLeaves"],
                "min_scan_area_ha": settings["minScanAreaHa"],
                "alert_radius_km": settings["alertRadiusKm"],
                "max_alerts_per_trigger": settings["maxAlertsPerTrigger"],
                "rolling_window_days": settings["rollingWindowDays"],
                "updated_by": settings["updatedBy"],
                "updated_at": settings["updatedAt"],
            }
            ok, _, _ = supabase_pg_upsert("alert_settings", [row])
            ok_all = ok_all and ok
        return ok_all

    return supabase_storage_write_store(data)


def save_prediction_record(record):
    """Saves a prediction record directly to Supabase (Postgres predictions table or Cloud Storage)."""
    if not supabase_is_configured():
        return False

    if supabase_pg_ready():
        row = {
            "id": record.get("id"),
            "scan_id": record.get("scan_id") or record.get("id"),
            "land_id": record.get("land_id"),
            "land_name": record.get("land_name"),
            "farmer_id": record.get("farmer_id"),
            "farmer_name": record.get("farmer_name"),
            "user_id": record.get("userId") or record.get("farmer_id"),
            "user_name": record.get("userName") or record.get("farmer_name"),
            "user_role": record.get("userRole") or "Farmer",
            "image_id": record.get("imageId"),
            "image_url": record.get("imageUrl"),
            "image_path": record.get("image_path") or record.get("imageUrl"),
            "disease_class": record.get("diseaseClass"),
            "disease_detected": record.get("disease_detected") or record.get("diseaseClass"),
            "confidence_score": record.get("confidenceScore"),
            "probabilities": record.get("probabilities") or {},
            "prediction_time_ms": record.get("predictionTimeMs") or 120,
            "engine": record.get("engine") or "Python Flask Inference",
            "treatment": record.get("treatment") or {},
            "timestamp": record.get("timestamp"),
            "scan_date": record.get("scan_date") or record.get("timestamp"),
            "location": record.get("location"),
            "latitude": record.get("latitude"),
            "longitude": record.get("longitude"),
            "image_quality": record.get("imageQuality"),
            "resolution": record.get("resolution"),
        }
        ok, _, _ = supabase_pg_upsert("predictions", [row])
        return ok

    db = load_db()
    preds = db.get("predictions", [])
    preds.insert(0, record)
    db["predictions"] = preds
    return supabase_storage_write_store(db)


def haversine_distance(lat1, lon1, lat2, lon2):
    """Calculates the great-circle distance between two points in km."""
    R = 6371.0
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
        "created_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }

    if supabase_pg_ready():
        supabase_pg_upsert("lands", [new_land])
        return new_land

    lands.insert(0, new_land)
    db["lands"] = lands
    supabase_storage_write_store(db)
    return new_land


def update_land(land_id, updates):
    if supabase_pg_ready():
        ok, rows, _ = supabase_pg_patch("lands", f"id=eq.{land_id}", updates)
        if ok and isinstance(rows, list) and rows:
            return rows[0]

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
    if supabase_pg_ready():
        ok, _ = supabase_pg_delete("lands", f"id=eq.{land_id}")
        return ok

    db = load_db()
    lands = db.get("lands", [])
    initial_len = len(lands)
    lands = [l for l in lands if l.get("id") != land_id]
    if len(lands) < initial_len:
        db["lands"] = lands
        supabase_storage_write_store(db)
        return True
    return False


def get_all_alerts():
    db = load_db()
    return db.get("alerts", [])


def mark_alert_read(alert_id):
    if supabase_pg_ready():
        ok, _, _ = supabase_pg_patch("alerts", f"id=eq.{alert_id}", {"status": "read"})
        return ok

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
    if supabase_pg_ready():
        flt = f"target_farmer_id=eq.{farmer_id}" if farmer_id else "status=eq.unread"
        ok, _, _ = supabase_pg_patch("alerts", flt, {"status": "read"})
        return ok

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
        "updatedBy": str(src.get("updatedBy") or src.get("updated_by") or DEFAULT_ALERT_SETTINGS["updatedBy"]),
        "updatedAt": str(src.get("updatedAt") or src.get("updated_at") or DEFAULT_ALERT_SETTINGS["updatedAt"]),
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
            "created_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        }

        alerts.insert(0, alert_record)
        generated.append(alert_record)

    if generated:
        if supabase_pg_ready():
            supabase_pg_upsert("alerts", generated)
        else:
            db["alerts"] = alerts
            save_db(db)

    return generated
