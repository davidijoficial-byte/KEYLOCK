import base64
import binascii
import os
import sqlite3
from pathlib import Path

from flask import Flask, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("KEYLOCK_DB_PATH", str(BASE_DIR / "keylock.db")))

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024

PROFILES = {"david": "David", "jorge": "Jorge"}
MAX_CIPHERTEXT_LENGTH = 1_500_000


def connect_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    with connect_db() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS vaults (
                profile TEXT PRIMARY KEY,
                salt TEXT NOT NULL,
                ciphertext TEXT NOT NULL
            )
        """)


# Initialize on import too, so WSGI hosting also creates the database.
init_db()


def valid_base64(value):
    try:
        return base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        return None


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/vault/<profile>")
def get_vault(profile):
    if profile not in PROFILES:
        return jsonify({"error": "Perfil no válido"}), 404

    with connect_db() as db:
        row = db.execute(
            "SELECT salt, ciphertext FROM vaults WHERE profile = ?",
            (profile,)
        ).fetchone()

    if row is None:
        return jsonify({"exists": False})

    return jsonify({
        "exists": True,
        "salt": row["salt"],
        "ciphertext": row["ciphertext"]
    })


@app.post("/api/vault/<profile>")
def save_vault(profile):
    if profile not in PROFILES:
        return jsonify({"error": "Perfil no válido"}), 404

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Se esperaba un objeto JSON"}), 400

    salt = data.get("salt")
    ciphertext = data.get("ciphertext")

    if not isinstance(salt, str) or not isinstance(ciphertext, str):
        return jsonify({"error": "Datos incompletos"}), 400

    if len(ciphertext) > MAX_CIPHERTEXT_LENGTH:
        return jsonify({"error": "La bóveda es demasiado grande"}), 413

    salt_bytes = valid_base64(salt)
    ciphertext_bytes = valid_base64(ciphertext)

    # A 16-byte salt and a 12-byte AES-GCM IV plus 16-byte tag are required.
    if salt_bytes is None or len(salt_bytes) != 16:
        return jsonify({"error": "Sal de cifrado no válida"}), 400

    if ciphertext_bytes is None or len(ciphertext_bytes) < 28:
        return jsonify({"error": "Contenido cifrado no válido"}), 400

    with connect_db() as db:
        db.execute("""
            INSERT INTO vaults (profile, salt, ciphertext)
            VALUES (?, ?, ?)
            ON CONFLICT(profile) DO UPDATE SET
                salt = excluded.salt,
                ciphertext = excluded.ciphertext
        """, (profile, salt, ciphertext))

    return jsonify({"saved": True})


@app.get("/health")
def health():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
