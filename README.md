# KEYLOCK

KEYLOCK is a private, two-profile password vault prototype built with Flask and browser-side encryption.

## Current security model
- Fixed profiles: David and Jorge.
- Vault contents are encrypted in the browser with Web Crypto (AES-256-GCM).
- A passphrase is processed with PBKDF2-SHA-256 (600,000 iterations) to derive the encryption key.
- The Flask server stores only the profile salt and encrypted vault payload; it never receives the passphrase or decrypted entries.
- Use a unique, strong passphrase (12+ characters). A six-digit PIN alone is not safe for encrypting a vault and is intentionally not used as the encryption secret.

## Important
This is an initial prototype, not a professionally audited password manager. The vault write API does not yet authenticate users, so anyone who can reach the server may overwrite a profile's encrypted vault. Do not deploy it publicly for real passwords or store real credentials until authentication, rate limiting, backup/recovery, and security testing have been implemented. Use HTTPS in any deployment. Back up your recovery/passphrase information securely; there is no password reset that can recover encrypted data.

## Run locally
```bash
pip install -r requirements.txt
python app.py
```
Then open http://127.0.0.1:5000.

The SQLite database is created automatically in the project directory.
