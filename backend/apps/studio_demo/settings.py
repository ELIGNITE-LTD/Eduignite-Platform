"""Settings for the isolated DEMO backend used by the Studio recorder.

Everything that could reach the outside world is switched off here, whatever the
environment says: no email, no WhatsApp, no payments, no AI providers, no Firebase,
no Sentry. Use with DJANGO_SETTINGS_MODULE=apps.studio_demo.settings.
"""
import os

os.environ.setdefault('ENVIRONMENT', 'demo')
os.environ['LIBRETRANSLATE_URL'] = 'http://127.0.0.1:9'  # nothing listens: the demo never translates remotely

from config.settings.base import *  # noqa: E402,F401,F403

DEBUG = False
ENVIRONMENT = 'demo'
DEMO_MODE = True
ALLOWED_HOSTS = ['*']

_frontend = os.environ.get('DEMO_FRONTEND_URL', 'http://localhost:3100')
FRONTEND_URL = _frontend
FRONTEND_URLS = [_frontend]
CORS_ALLOWED_ORIGINS = [_frontend]
CORS_ALLOW_ALL_ORIGINS = False
BOTS_PUBLIC_API_URL = os.environ.get('DEMO_API_PUBLIC_URL', 'http://localhost:8001')

# Nothing leaves this machine.
EMAIL_BACKEND = 'django.core.mail.backends.console.EmailBackend'
EMAIL_PROVIDER = 'console'
BREVO_API_KEY = ''
EMAIL_HOST_PASSWORD = ''
EMAIL_HOST_USER = ''
WHATSAPP_API_TOKEN = ''
WHATSAPP_PHONE_NUMBER_ID = ''
TELEGRAM_BOT_TOKEN = ''
GEMINI_API_KEY = ''
GROQ_API_KEY = ''
GROQ_FAST_API_KEY = ''
GROQ_EXAM_API_KEY = ''
GROQ_CAREER_API_KEY = ''
FAPSHI_API_USER = ''
FAPSHI_API_KEY = ''
FAPSHI_SANDBOX_API_USER = ''
FAPSHI_SANDBOX_API_KEY = ''
FAPSHI_WEBHOOK_SECRET = ''
FAPSHI_MODE = 'sandbox'
FCM_SERVER_KEY = ''
AWS_ACCESS_KEY_ID = ''
AWS_SECRET_ACCESS_KEY = ''
SENTRY_DSN = ''
EXECUTIVE_NOTIFY_EMAILS = []

# No Redis in the demo stack: in-process cache/channels, tasks run inline.
CACHES = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
CHANNEL_LAYERS = {'default': {'BACKEND': 'channels.layers.InMemoryChannelLayer'}}
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = False
CELERY_BROKER_URL = 'memory://'
CELERY_RESULT_BACKEND = 'cache+memory://'

SECURE_SSL_REDIRECT = False
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
SECURE_HSTS_SECONDS = 0

# The base throttle table is sized for the public internet; a recorder logs in often.
REST_FRAMEWORK = dict(REST_FRAMEWORK)  # noqa: F405
REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'] = {
    scope: '100000/hour' for scope in REST_FRAMEWORK.get('DEFAULT_THROTTLE_RATES', {})
}

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {'console': {'class': 'logging.StreamHandler'}},
    'root': {'handlers': ['console'], 'level': 'WARNING'},
}
