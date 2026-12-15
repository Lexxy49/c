"""
Authentication & Health Check API Routes
"""

from flask import Blueprint, request, jsonify, session
import numpy as np
from config import CLASSES

auth_bp = Blueprint("auth_routes", __name__)


@auth_bp.route("/api/health", methods=["GET"])
def api_health():
    return jsonify({
        "status": "online",
        "system": "CofAI Machine Learning & Model Training Server",
        "version": "2.4.0",
        "framework": "TensorFlow / Keras + Flask API",
        "classes": CLASSES
    })


@auth_bp.route("/api/auth/login", methods=["POST"])
def auth_login():
    data = request.get_json() or {}
    email = data.get("email", "farmer@kiambu.co.ke")
    role = data.get("role", "Farmer")
    name = email.split("@")[0].replace(".", " ").title() if email else "Coffee Farmer"
    user = {
        "id": f"USR-{np.random.randint(1000, 9999)}",
        "name": name,
        "email": email,
        "phone": "+254 700 123 456",
        "role": role,
        "county": "Kiambu County",
        "avatar": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80",
        "createdDate": "2026-01-28"
    }
    # This Flask route is the local demo login. Supabase Auth is handled by the
    # TypeScript server; keep this cookie session scoped to the Flask app.
    session["user"] = user
    return jsonify({"success": True, "user": user})


@auth_bp.route("/api/auth/me", methods=["GET"])
def auth_me():
    user = session.get("user")
    if not user:
        return jsonify({"success": False, "error": "Not signed in"}), 401
    return jsonify({"success": True, "user": user})


@auth_bp.route("/api/auth/profile", methods=["PUT"])
def auth_update_profile():
    user = session.get("user")
    if not user:
        return jsonify({"success": False, "error": "Not signed in"}), 401

    data = request.get_json() or {}
    for field in ("name", "county", "phone", "farmName"):
        if field in data:
            user[field] = str(data[field]).strip()
    session["user"] = user
    return jsonify({"success": True, "user": user, "message": "Profile updated for this Flask demo session."})


@auth_bp.route("/api/auth/logout", methods=["POST"])
def auth_logout():
    session.pop("user", None)
    return jsonify({"success": True})
