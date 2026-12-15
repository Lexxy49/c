"""
Frontend Page & Template Rendering Routes
"""

from flask import Blueprint, render_template, send_from_directory, jsonify, session, redirect, url_for
import os
import random
from config import BASE_DIR, valid_template_dirs

page_bp = Blueprint("page_routes", __name__)


@page_bp.route("/Datasets/<path:filepath>", methods=["GET"])
@page_bp.route("/datasets/<path:filepath>", methods=["GET"])
def serve_dataset_file(filepath):
    datasets_dir = os.path.abspath(os.path.join(BASE_DIR, "Datasets"))
    if not os.path.exists(datasets_dir):
        datasets_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../Datasets"))

    exact_path = os.path.abspath(os.path.join(datasets_dir, filepath))
    if exact_path.startswith(datasets_dir) and os.path.isfile(exact_path):
        return send_from_directory(datasets_dir, filepath)

    # If a hardcoded/legacy filename was requested and doesn't exist in local Datasets/,
    # pick a random real image from Datasets/ matching the disease keyword.
    lower_req = filepath.lower()
    if "rust" in lower_req:
        keyword = "rust"
    elif "mite" in lower_req:
        keyword = "mite"
    elif "invalid" in lower_req or "unknown" in lower_req:
        keyword = "invalid"
    else:
        keyword = "healthy"

    matching = []
    all_imgs = []
    for root, _, files in os.walk(datasets_dir):
        rel_root = os.path.relpath(root, datasets_dir).replace("\\", "/").lower()
        for f in files:
            if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                rel_p = os.path.relpath(os.path.join(root, f), datasets_dir).replace("\\", "/")
                all_imgs.append(rel_p)
                if keyword in rel_root or keyword in f.lower():
                    matching.append(rel_p)

    pool = matching if matching else all_imgs
    if pool:
        return send_from_directory(datasets_dir, random.choice(pool))

    return jsonify({"error": f"Dataset image '{filepath}' not found"}), 404


@page_bp.route("/", methods=["GET"])
@page_bp.route("/index.html", methods=["GET"])
def serve_index():
    try:
        return render_template("index.html", currentUser=session.get("user"))
    except Exception as e:
        print(f"[!] Warning rendering index.html template: {e}")
        for d in valid_template_dirs:
            target_path = os.path.join(d, "index.html")
            if os.path.exists(target_path):
                return send_from_directory(d, "index.html")
        return jsonify({"error": "index.html template not found"}), 404


@page_bp.route("/templates/<path:filename>", methods=["GET"])
def serve_template(filename):
    current_user = session.get("user")
    if filename in ("profile.html", "dashboard.html") and not current_user:
        return redirect(url_for("page_routes.serve_page", page="login"))
    try:
        return render_template(filename, currentUser=current_user)
    except Exception:
        for d in valid_template_dirs:
            target_path = os.path.join(d, filename)
            if os.path.exists(target_path):
                return send_from_directory(d, filename)
        return jsonify({"error": f"Template '{filename}' not found"}), 404


@page_bp.route("/<page>.html", methods=["GET"])
@page_bp.route("/<page>", methods=["GET"])
def serve_page(page):
    if page.startswith("api"):
        return jsonify({"error": "API route not found"}), 404
    template_file = f"{page}.html" if not page.endswith(".html") else page
    current_user = session.get("user")
    if template_file in ("profile.html", "dashboard.html") and not current_user:
        return redirect(url_for("page_routes.serve_page", page="login"))
    try:
        return render_template(template_file, currentUser=current_user)
    except Exception:
        for d in valid_template_dirs:
            target_path = os.path.join(d, template_file)
            if os.path.exists(target_path):
                return send_from_directory(d, template_file)
        return jsonify({"error": f"Page '{template_file}' not found"}), 404
