from app.config import settings
import logging

logger = logging.getLogger(__name__)

if settings.auth_enabled:
    from onexsec_core_utils.auth_utils import AuthClient
    auth = AuthClient(
        aaa_api_url=settings.aaa_api_url,
        jwt_audience=settings.jwt_audience,
        jwt_issuer=settings.jwt_issuer
    )
else:
    logger.warning("⚠️ AUTH_ENABLED=false — authentication is DISABLED")

    _ANONYMOUS_USER = {
        "user_id": "anonymous",
        "email": "anonymous@local",
        "name": "Anonymous",
        "role": "admin",
        "is_authorized": True,
        "permissions": ["*"],
    }

    class _NoOpAuth:
        """Bypass auth: every request is allowed with a dummy user."""
        def require_authorization(self, service: str, http_method: str, api_path: str):
            async def _noop():
                return _ANONYMOUS_USER
            return _noop

        async def get_current_user(self):
            return _ANONYMOUS_USER

    auth = _NoOpAuth()
