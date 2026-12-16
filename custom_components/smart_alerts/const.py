"""Constants and pure parsing helpers for Smart Alerts."""

from __future__ import annotations

DOMAIN = "smart_alerts"
VERSION = "1.0.2"
DEFAULT_MAX_HISTORY = 50

STORAGE_KEY = "smart_alerts.data"
STORAGE_VERSION = 2

PANEL_URL_PATH = "smart-alerts"
DEFAULT_TAP_URL = f"/{PANEL_URL_PATH}"
PANEL_TITLE = "Smart Alerts"
PANEL_ICON = "mdi:bell-cog"
STATIC_URL_PATH = "/smart_alerts_static"

SIGNAL_STATE_UPDATED = f"{DOMAIN}_state_updated"
SIGNAL_ALERT_ADDED = f"{DOMAIN}_alert_added"
SIGNAL_ALERT_REMOVED = f"{DOMAIN}_alert_removed"

VALUE_TYPE_NUMERIC_ABOVE = "numeric_above"
VALUE_TYPE_NUMERIC_BELOW = "numeric_below"
VALUE_TYPE_BINARY_ON = "binary_on"
VALUE_TYPE_BINARY_OFF = "binary_off"
VALUE_TYPE_EXACT_STATE = "exact_state"
VALUE_TYPE_UNAVAILABLE = "unavailable"
VALUE_TYPE_UNKNOWN = "unknown"

WEEKDAY_KEYS: tuple[str, ...] = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")

PLATFORM_IOS = "ios"
PLATFORM_ANDROID = "android"
PLATFORM_TV = "tv"
PLATFORM_PERSISTENT = "persistent"
PLATFORM_GENERIC = "generic"

DEFAULT_TEMPLATES: dict[str, str] = {
    "alert_title": "{{ name }}: {{ sensor }} ({{ reading }})",
    "alert_message": "{{ reason }} · {{ date }} {{ time }}",
    "resolved_title": "Resolved: {{ name }}",
    "resolved_message": "{{ sensor }} returned to normal at {{ time }}.",
}

DEFAULT_SETTINGS: dict = {
    "mute_all": False,
    "quiet_hours_enabled": False,
    "quiet_start": "23:00",
    "quiet_end": "07:30",
    "startup_grace_secs": 60,
    "tap_url": DEFAULT_TAP_URL,
    "custom_templates_enabled": False,
    "max_history": DEFAULT_MAX_HISTORY,
    "templates": dict(DEFAULT_TEMPLATES),
}


def parse_delay_seconds(raw: str | int | float | None) -> int:
    """Parse delay values like '10m', '15s', '0s', or integer seconds into seconds."""
    if raw is None:
        return 0
    if isinstance(raw, (int, float)):
        return max(0, int(raw))
    text = str(raw).strip().lower()
    if not text or text in ("0", "0s", "instant", "none"):
        return 0
    if text.endswith("s"):
        try:
            return max(0, int(float(text[:-1])))
        except ValueError:
            return 0
    if text.endswith("m"):
        try:
            return max(0, int(float(text[:-1]) * 60))
        except ValueError:
            return 0
    if text.endswith("h"):
        try:
            return max(0, int(float(text[:-1]) * 3600))
        except ValueError:
            return 0
    try:
        return max(0, int(float(text)))
    except ValueError:
        return 0
