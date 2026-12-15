"""
CofAI Agri-Defense Flask Backend Application Server
Combines modular blueprints for Page Serving, Auth, Lands & Regional Outbreak Alerts, Deep Learning Prediction, and ML Pipeline.
"""

from flask import Flask
from flask_cors import CORS
from jinja2 import ChoiceLoader, FileSystemLoader, Undefined
import os
import sys
import json

# Ensure backend directory and parent directory are in Python path
backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from config import BASE_DIR, valid_template_dirs
from routes.page_routes import page_bp
from routes.auth_routes import auth_bp
from routes.predict_routes import predict_bp
from routes.ml_routes import ml_bp
from routes.land_routes import land_bp

# Initialize Flask Application instance
app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static"),
    static_url_path="/static"
)
app.secret_key = os.environ.get("SESSION_SECRET") or os.urandom(32)
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")
def nunjucks_dump(value):
    if value is None or isinstance(value, Undefined):
        return "null"
    return json.dumps(value)

app.jinja_env.filters["dump"] = nunjucks_dump
app.jinja_loader = ChoiceLoader([FileSystemLoader(d) for d in valid_template_dirs])
CORS(app)

# Register Modular Blueprints for simplified debugging & route isolation
app.register_blueprint(page_bp)
app.register_blueprint(auth_bp)
app.register_blueprint(predict_bp)
app.register_blueprint(ml_bp)
app.register_blueprint(land_bp)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", os.environ.get("FLASK_PORT", 3000)))
    print(f"[*] Starting CofAI Modular Flask Server on port {port}...")
    print(f"[*] Frontend Templates serving from: {os.path.join(BASE_DIR, 'templates')}")
    print(f"[*] Static Assets serving from: {os.path.join(BASE_DIR, 'static')}")
    app.run(host="0.0.0.0", port=port, debug=True)
