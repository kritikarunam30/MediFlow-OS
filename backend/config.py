import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env")


def _clean_env(name: str):
    value = os.getenv(name)
    return value.strip() if isinstance(value, str) else None


def _parse_env_list(name: str):
    value = _clean_env(name)
    if not value:
        return []
    return [item.strip() for item in value.split(",") if item.strip()]


def _merge_env_lists(*names: str):
    items = []
    for name in names:
        for value in _parse_env_list(name):
            if value not in items:
                items.append(value)
    return items


class Config:
    """Configuration management for API keys and settings"""
    
    def __init__(self):
        # IBM Watson Speech-to-Text Configuration
        self.ibm_api_key = _clean_env("IBM_SPEECH_TO_TEXT_API_KEY")
        self.ibm_url = _clean_env("IBM_SPEECH_TO_TEXT_URL")
        
        # Grok / Groq API Configuration (fallback for speech-to-text)
        self.grok_api_key = _clean_env("GROK_API_KEY") or _clean_env("XAI_API_KEY")
        self.groq_api_key = _clean_env("GROQ_API_KEY")
        
        # Google Gemini Configuration
        self.gemini_api_key = _clean_env("GEMINI_API_KEY")
        self.gemini_api_keys = _merge_env_lists("GEMINI_API_KEYS", "GEMINI_API_KEY")
        if not self.gemini_api_keys and self.gemini_api_key:
            self.gemini_api_keys = [self.gemini_api_key]
        
        # Twilio WhatsApp Configuration
        self.twilio_account_sid = _clean_env("TWILIO_ACCOUNT_SID")
        self.twilio_auth_token = _clean_env("TWILIO_AUTH_TOKEN")
        self.twilio_whatsapp_number = _clean_env("TWILIO_WHATSAPP_NUMBER")
        
        # Application Configuration
        self.environment = (_clean_env("ENVIRONMENT") or "development").lower()
        self.is_production = self.environment == "production"
        self.timezone = _clean_env("APP_TIMEZONE") or "Asia/Kolkata"
        self.cors_origins = _parse_env_list("CORS_ORIGINS") or [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
        if "*" in self.cors_origins:
            raise RuntimeError("CORS_ORIGINS must list exact origins, not '*'")

        # WhatsApp contacts real phone numbers, so it is off unless explicitly enabled.
        # A public demo must never contact anyone, whatever the other setting says.
        self.demo_mode = (_clean_env("DEMO_MODE") or "").lower() == "true"
        self.whatsapp_enabled = not self.demo_mode and (_clean_env("WHATSAPP_ENABLED") or "").lower() == "true"
        self.whatsapp_webhook_url = _clean_env("WHATSAPP_WEBHOOK_URL")

        # Login tokens
        self.token_hours = int(_clean_env("TOKEN_HOURS") or 8)
        self.secret_key = _clean_env("SECRET_KEY")
        if self.is_production and len(self.secret_key or "") < 32:
            raise RuntimeError("SECRET_KEY of at least 32 characters is required in production")
        if not self.secret_key:
            # Random per process: a forgotten key logs people out instead of
            # leaving a guessable default that lets anyone forge a login.
            self.secret_key = secrets.token_urlsafe(48)

        # Password of every seeded account. Empty means a random one.
        self.seed_password = _clean_env("SEED_PASSWORD") or None
        if self.seed_password and len(self.seed_password) < 8:
            raise RuntimeError("SEED_PASSWORD must be at least 8 characters")

        # Upper bound on AI requests per day across all users (in-memory).
        self.ai_daily_limit = int(_clean_env("AI_DAILY_LIMIT") or 200)
    
    def is_configured(self) -> bool:
        """Check if the app has the minimum AI configuration available"""
        return bool(self.gemini_api_key and (self.is_ibm_configured() or self.is_grok_configured()))
    
    def is_gemini_configured(self) -> bool:
        """Check if Gemini API is configured"""
        return bool(self.gemini_api_keys)

    def get_gemini_api_keys(self):
        """Return Gemini API keys in priority order."""
        return list(self.gemini_api_keys)
    
    def is_ibm_configured(self) -> bool:
        """Check if IBM Watson is configured"""
        return bool(self.ibm_api_key and self.ibm_url)
    
    def is_grok_configured(self) -> bool:
        """Check if Grok / Groq fallback is configured"""
        return bool(self.grok_api_key or self.groq_api_key)

    def is_speech_configured(self) -> bool:
        """Check if at least one speech-to-text provider is configured"""
        return self.is_ibm_configured() or self.is_grok_configured()
    
    def is_twilio_configured(self) -> bool:
        """Check if Twilio WhatsApp is configured"""
        return bool(self.twilio_account_sid and self.twilio_auth_token and self.twilio_whatsapp_number)


# Global config instance
config = Config()

