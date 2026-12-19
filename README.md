# KEYLOCK

KEYLOCK is a two-profile password-vault prototype for David and Jorge, built with Flask and browser-side encryption.

## Current security model
- Fixed profiles: David and Jorge.
- Vault contents are encrypted in the browser with Web Crypto (AES-256-GCM).
- A passphrase is processed with PBKDF2-SHA-256 (600,000 iterations) to derive the encryption key.
- The Flask server stores the profile salt and encrypted vault payload; it does not receive the passphrase or decrypted entries.
- Use a unique, strong passphrase (12+ characters). A six-digit PIN alone is not safe for encrypting a vault.

## Security warning
This is an experimental prototype, not a professionally audited password manager. The vault write API does not authenticate users, so anyone who can reach the server may overwrite a profile's encrypted vault. Do not store real credentials or reuse real passwords. HTTPS does not solve this API authorization issue. Authentication, rate limiting, backup/recovery, persistent storage, and security testing are still required.

## Temporary Render demo
The repository includes a `render.yaml` blueprint and Gunicorn configuration for a temporary demo.
- Render's free web service uses ephemeral local storage. SQLite data can be lost when the service restarts or is redeployed.
- Do not use the free demo to store real passwords or important data.
- Use only fictional test entries and a unique test passphrase.
- The public demo is accessible to anyone who has its URL and its API currently permits overwriting either profile.

To deploy: open https://dashboard.render.com/blueprints, connect the GitHub repository `davidijoficial-byte/KEYLOCK`, review the blueprint, and create the service. Wait for the first deployment to finish, then open its `.onrender.com` URL.

## Run locally
```bash
pip install -r requirements.txt
python app.py
```
Then open http://127.0.0.1:5000.

The SQLite database is created automatically. Set `KEYLOCK_DB_PATH` to choose another database path.
