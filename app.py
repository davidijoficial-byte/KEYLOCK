from pathlib import Path
import sqlite3
from flask import Flask, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "keylock.db"

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024
PROFILES = {"david": "David", "jorge": "Jorge"}


def connect_db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    with connect_db() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS vaults (
                profile TEXT PRIMARY KEY,
                salt TEXT NOT NULL,
                ciphertext TEXT
            )
        """)


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/vault/<profile>")
def get_vault(profile):
    if profile not in PROFILES:
        return jsonify({"error": "Perfil no válido"}), 404
    with connect_db() as db:
        row = db.execute(
            "SELECT salt, ciphertext FROM vaults WHERE profile = ?", (profile,)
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
    data = request.get_json(silent=True) or {}
    salt = data.get("salt")
    ciphertext = data.get("ciphertext")
    if not isinstance(salt, str) or not isinstance(ciphertext, str):
        return jsonify({"error": "Datos incompletos"}), 400
    if len(salt) > 256 or len(ciphertext) > 1_500_000:
        return jsonify({"error": "Datos demasiado grandes"}), 413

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
    init_db()
    app.run(host="0.0.0.0", port=5000, debug=False)
