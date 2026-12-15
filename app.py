"""
CofAI Agri-Defense Root Flask Entry Point
Redirects execution to backend/app.py while ensuring templates and static folders are loaded correctly.
"""

import sys
import os

# Ensure backend directory is in Python path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "backend"))

from app import app, BASE_DIR

if __name__ == "__main__":
    port = int(os.environ.get("PORT", os.environ.get("FLASK_PORT", 3000)))
    print(f"[*] Starting CofAI Root Flask Application on port {port}...")
    print(f"[*] Templates Directory: {os.path.join(BASE_DIR, 'templates')}")
    print(f"[*] Static Assets Directory: {os.path.join(BASE_DIR, 'static')}")
    app.run(host="0.0.0.0", port=port, debug=True)
