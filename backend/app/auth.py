import os
import base64
import hashlib
import secrets
import logging
from datetime import datetime, timedelta
from typing import Optional, Tuple

from argon2 import PasswordHasher, Type
from argon2.exceptions import VerifyMismatchError, VerificationError, InvalidHashError
from cryptography.fernet import Fernet, InvalidToken
from dotenv import load_dotenv

logger = logging.getLogger("it_desk.auth")

# Ensure .env is loaded
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT_DIR = os.path.dirname(BACKEND_DIR)
for env_candidate in [os.path.join(BACKEND_DIR, ".env"), os.path.join(ROOT_DIR, ".env")]:
    if os.path.exists(env_candidate):
        load_dotenv(env_candidate)


# ----------------- ARGON2ID PASSWORD HASHER CONFIGURATION -----------------
# Production-grade parameters:
# - Type: Argon2id (hybrid data-dependent / data-independent resistant to side-channel and GPU cracking)
# - Memory cost: 65536 KiB (64 MiB)
# - Time cost: 2 iterations
# - Parallelism: 1 thread
# - Salt length: 16 bytes
# - Hash length: 32 bytes
ph = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=1,
    hash_len=32,
    salt_len=16,
    type=Type.ID
)

# ----------------- SECRET ENCRYPTION AT REST (FERNET / AES-256) -----------------
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SECRET_KEY_FILE = os.path.join(BACKEND_DIR, ".secret_key")

def _get_or_create_master_key() -> bytes:
    """
    Retrieves the 256-bit encryption key for sensitive data at rest (e.g. SMTP passwords, backups).
    Checks SECRET_KEY / ENCRYPTION_KEY env vars first; falls back to protected local keyfile.
    """
    env_key = os.getenv("SECRET_KEY") or os.getenv("ENCRYPTION_KEY")
    if env_key:
        try:
            # If standard Fernet key (32 url-safe base64-encoded bytes)
            raw = env_key.encode("utf-8")
            Fernet(raw)
            return raw
        except Exception:
            # Derive deterministic 32-byte Fernet key from arbitrary passphrase
            derived = hashlib.sha256(env_key.encode("utf-8")).digest()
            return base64.urlsafe_b64encode(derived)

    if os.path.exists(SECRET_KEY_FILE):
        try:
            with open(SECRET_KEY_FILE, "rb") as f:
                k = f.read().strip()
                Fernet(k)
                return k
        except Exception as e:
            logger.warning(f"Existing secret key file invalid, regenerating: {e}")

    # Generate new cryptographically secure 256-bit key
    new_key = Fernet.generate_key()
    try:
        with open(SECRET_KEY_FILE, "wb") as f:
            f.write(new_key)
        # Windows file permission hardening: only current user
        try:
            import subprocess
            subprocess.run(["icacls", SECRET_KEY_FILE, "/inheritance:r", "/grant:r", f"{os.getlogin()}:(R,W)"], capture_output=True)
        except Exception:
            pass
    except Exception as e:
        logger.error(f"Failed to persist secret key file: {e}")
    return new_key

_FERNET_INSTANCE: Optional[Fernet] = None

def get_cipher() -> Fernet:
    global _FERNET_INSTANCE
    if _FERNET_INSTANCE is None:
        key = _get_or_create_master_key()
        _FERNET_INSTANCE = Fernet(key)
    return _FERNET_INSTANCE

def encrypt_secret(plaintext: str) -> str:
    """
    Encrypts sensitive data (e.g. SMTP password) using AES-256 (Fernet).
    """
    if not plaintext:
        return ""
    try:
        cipher = get_cipher()
        encrypted = cipher.encrypt(plaintext.encode("utf-8"))
        return f"enc_v1:{encrypted.decode('ascii')}"
    except Exception as e:
        logger.error(f"Encryption failed: {e}")
        return plaintext

def decrypt_secret(ciphertext: str) -> str:
    """
    Decrypts sensitive data encrypted with encrypt_secret().
    Handles unencrypted values gracefully for migration compatibility.
    """
    if not ciphertext:
        return ""
    if ciphertext.startswith("enc_v1:"):
        token = ciphertext[7:].encode("ascii")
        try:
            cipher = get_cipher()
            decrypted = cipher.decrypt(token)
            return decrypted.decode("utf-8")
        except InvalidToken:
            logger.error("Failed to decrypt secret: Invalid token or master key mismatch.")
            return ""
        except Exception as e:
            logger.error(f"Decryption error: {e}")
            return ""
    # Legacy plaintext fallback for backwards compatibility during migration
    return ciphertext

# ----------------- PASSWORD HASHING & VERIFICATION -----------------

def hash_password(password: str) -> str:
    """
    Hashes a password using Argon2id with 64MB memory cost, 2 iterations.
    Format: $argon2id$v=19$m=65536,t=2,p=1$...
    """
    if not password:
        return ""
    return ph.hash(password)

def verify_password(plain_password: str, stored_hash: str) -> Tuple[bool, bool]:
    """
    Verifies a password against a stored hash.
    Returns:
        (is_valid: bool, needs_rehash: bool)
    
    Security controls:
    - Verifies Argon2id hashes natively.
    - Transparently verifies legacy PBKDF2 hashes and flags needs_rehash=True
      so the caller can automatically upgrade the stored hash to Argon2id.
    - NEVER accepts plaintext passwords (plaintext fallback strictly rejected).
    """
    if not stored_hash or not plain_password:
        return False, False

    # 1. Argon2id / Argon2 verification
    if stored_hash.startswith("$argon2"):
        try:
            ph.verify(stored_hash, plain_password)
            needs_rehash = ph.check_needs_rehash(stored_hash)
            return True, needs_rehash
        except VerifyMismatchError:
            return False, False
        except (VerificationError, InvalidHashError) as err:
            logger.warning(f"Argon2 verification failed: {err}")
            return False, False

    # 2. Legacy PBKDF2-HMAC-SHA256 verification (migration bridge)
    if stored_hash.startswith("pbkdf2_sha256$"):
        try:
            parts = stored_hash.split("$")
            if len(parts) == 4:
                iterations = int(parts[1])
                salt = base64.b64decode(parts[2].encode("ascii"))
                expected_hash = base64.b64decode(parts[3].encode("ascii"))
                actual_hash = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt, iterations)
                if secrets.compare_digest(actual_hash, expected_hash):
                    # Password is valid; flag that it needs upgrade to Argon2id
                    return True, True
                return False, False
        except Exception as e:
            logger.warning(f"Legacy PBKDF2 verification error: {e}")
            return False, False

    # 3. Plaintext passwords are strictly rejected in production
    logger.warning("Rejected unhashed / legacy password format.")
    return False, False

# ----------------- LOGIN THROTTLING & ACCOUNT LOCKOUT -----------------
MAX_FAILED_LOGIN_ATTEMPTS = 5
LOCKOUT_DURATION_MINUTES = 15

def is_account_locked(user_obj) -> Tuple[bool, Optional[str]]:
    """
    Checks if a user account is currently locked due to excessive failed attempts.
    Returns (is_locked: bool, lockout_message: Optional[str]).
    """
    if not user_obj:
        return False, None

    locked_until_str = getattr(user_obj, "locked_until", None)
    if not locked_until_str:
        return False, None

    try:
        lockout_dt = datetime.strptime(locked_until_str, "%Y-%m-%d %H:%M:%S")
        now = datetime.now()
        if now < lockout_dt:
            rem_seconds = int((lockout_dt - now).total_seconds())
            rem_minutes = max(1, round(rem_seconds / 60))
            return True, f"Account temporarily locked due to multiple failed login attempts. Try again in {rem_minutes} minute(s)."
        else:
            # Lockout expired; reset counter
            user_obj.locked_until = None
            user_obj.failed_login_attempts = 0
            return False, None
    except Exception:
        return False, None

def record_failed_login(user_obj) -> int:
    """
    Increments failed login counter. If threshold reached, applies lockout.
    Returns updated failed attempt count.
    """
    if not user_obj:
        return 0

    attempts = getattr(user_obj, "failed_login_attempts", 0) or 0
    attempts += 1
    user_obj.failed_login_attempts = attempts
    user_obj.last_failed_login_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    if attempts >= MAX_FAILED_LOGIN_ATTEMPTS:
        lockout_time = datetime.now() + timedelta(minutes=LOCKOUT_DURATION_MINUTES)
        user_obj.locked_until = lockout_time.strftime("%Y-%m-%d %H:%M:%S")
        logger.warning(f"User account '{getattr(user_obj, 'username', 'unknown')}' LOCKED until {user_obj.locked_until} ({attempts} failed attempts).")

    return attempts

def reset_failed_logins(user_obj):
    """
    Resets failed login counter upon successful authentication.
    """
    if not user_obj:
        return
    user_obj.failed_login_attempts = 0
    user_obj.locked_until = None
    user_obj.last_failed_login_at = None

# ----------------- SESSION TOKEN HELPERS -----------------

def generate_access_token() -> str:
    """Generates a high-entropy 256-bit cryptographic access token."""
    return f"atk_{secrets.token_hex(32)}"

def generate_refresh_token() -> str:
    """Generates a high-entropy 384-bit cryptographic refresh token."""
    return f"rtk_{secrets.token_hex(48)}"
