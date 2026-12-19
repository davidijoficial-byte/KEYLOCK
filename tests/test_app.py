import base64
import tempfile
import unittest
from pathlib import Path

import app as keylock_app


class KeylockApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        keylock_app.DB_PATH = Path(self.temp_dir.name) / "test-keylock.db"
        keylock_app.init_db()
        self.client = keylock_app.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_health_endpoint(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["status"], "ok")

    def test_unknown_profile_is_rejected(self):
        response = self.client.get("/api/vault/unknown")
        self.assertEqual(response.status_code, 404)

    def test_new_vault_is_empty(self):
        response = self.client.get("/api/vault/david")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.get_json()["exists"])

    def test_valid_encrypted_payload_can_be_saved(self):
        salt = base64.b64encode(b"s" * 16).decode("ascii")
        ciphertext = base64.b64encode(b"i" * 12 + b"c" * 16).decode("ascii")

        response = self.client.post(
            "/api/vault/david",
            json={"salt": salt, "ciphertext": ciphertext}
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["saved"])

        stored = self.client.get("/api/vault/david").get_json()
        self.assertTrue(stored["exists"])
        self.assertEqual(stored["salt"], salt)
        self.assertEqual(stored["ciphertext"], ciphertext)

    def test_invalid_salt_is_rejected(self):
        response = self.client.post(
            "/api/vault/david",
            json={
                "salt": base64.b64encode(b"short").decode("ascii"),
                "ciphertext": base64.b64encode(b"i" * 28).decode("ascii")
            }
        )
        self.assertEqual(response.status_code, 400)

    def test_invalid_ciphertext_is_rejected(self):
        response = self.client.post(
            "/api/vault/david",
            json={
                "salt": base64.b64encode(b"s" * 16).decode("ascii"),
                "ciphertext": "not-base64!"
            }
        )
        self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
