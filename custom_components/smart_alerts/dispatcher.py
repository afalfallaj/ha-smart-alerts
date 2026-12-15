"""Live notify target discovery and platform-aware alert dispatcher."""

from __future__ import annotations

from datetime import time
import logging
import re
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .const import (
    DEFAULT_TAP_URL,
    PLATFORM_ANDROID,
    PLATFORM_GENERIC,
    PLATFORM_IOS,
    PLATFORM_PERSISTENT,
    PLATFORM_TV,
)

_LOGGER = logging.getLogger(__name__)

SKIP_NOTIFY_SERVICES = {"notify", "send_message"}


def _parse_hhmm(raw: str | None) -> time | None:
    if not raw or ":" not in raw:
        return None
    try:
        parts = raw.strip().split(":")
        return time(int(parts[0]), int(parts[1]))
    except (ValueError, IndexError):
        return None


def is_in_quiet_hours(now_t: time, quiet_start: str | None, quiet_end: str | None) -> bool:
    """Return True if now_t falls inside the quiet window (supports overnight wrap)."""
    start = _parse_hhmm(quiet_start)
    end = _parse_hhmm(quiet_end)
    if start is None or end is None or start == end:
        return False
    if start > end:
        return now_t >= start or now_t < end
    return start <= now_t < end


def _classify_device(service_name: str, manufacturer: str = "", model: str = "") -> str:
    s = service_name.lower()
    mfg = (manufacturer or "").lower()
    mdl = (model or "").lower()
    if s == "persistent_notification":
        return PLATFORM_PERSISTENT
    if s.startswith("lg_webos_tv_") or "webos" in mfg or "webos" in mdl or "tv" in s.split("_"):
        return PLATFORM_TV
    if s.startswith("mobile_app_"):
        if "apple" in mfg or "iphone" in mdl or "ipad" in mdl or "iphone" in s or "ipad" in s:
            return PLATFORM_IOS
        return PLATFORM_ANDROID
    return PLATFORM_GENERIC


def _dev_slugs(name: str) -> set[str]:
    low = name.lower()
    return {
        low.replace("-", "_").replace(" ", "_"),
        re.sub(r"[^a-z0-9]+", "_", low).strip("_"),
    } - {""}


def discover_notify_devices(hass: HomeAssistant) -> list[dict[str, str]]:
    """Auto-discover all enabled notify services and classify their platform cleanly."""
    notify_services = hass.services.async_services_for_domain("notify")
    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)

    # Iterate DeviceRegistry / EntityRegistry without using deprecated dict mapping methods
    raw_devs = getattr(dev_reg, "devices", None)
    if type(raw_devs) is dict:
        dev_entries = list(raw_devs.values())
    elif raw_devs is not None:
        dev_entries = list(raw_devs)
    else:
        dev_entries = []

    raw_ents = getattr(ent_reg, "entities", None)
    if type(raw_ents) is dict:
        ent_entries = list(raw_ents.values())
    elif raw_ents is not None:
        ent_entries = list(raw_ents)
    else:
        ent_entries = []

    devices_by_slug: dict[str, tuple[str, str, str]] = {}
    disabled_slugs: set[str] = set()
    disabled_dev_ids: set[str] = set()

    for dev in dev_entries:
        did = getattr(dev, "id", None)
        is_disabled = getattr(dev, "disabled_by", None) is not None
        display = getattr(dev, "name_by_user", None) or getattr(dev, "name", None) or ""
        mfg = getattr(dev, "manufacturer", None) or ""
        mdl = getattr(dev, "model", None) or ""
        names = [n for n in (getattr(dev, "name_by_user", None), getattr(dev, "name", None)) if n]
        if is_disabled:
            if did:
                disabled_dev_ids.add(did)
            for nm in names:
                disabled_slugs.update(_dev_slugs(nm))
        elif display:
            for nm in names:
                for sl in _dev_slugs(nm):
                    devices_by_slug[sl] = (display, mfg, mdl)

    # Index notify entities if present in HA 2024+
    ent_by_slug: dict[str, er.RegistryEntry] = {}
    disabled_ent_slugs: set[str] = set()
    for entry in ent_entries:
        if getattr(entry, "domain", None) == "notify":
            sl = entry.entity_id.split(".", 1)[1]
            ent_by_slug[sl] = entry
            if getattr(entry, "disabled_by", None) is not None:
                disabled_ent_slugs.add(sl)

    results: list[dict[str, str]] = [
        {
            "service": "notify.persistent_notification",
            "label": "HA Bell",
            "platform": PLATFORM_PERSISTENT,
            "model": "Home Assistant Notifications",
        }
    ]

    for svc_name in sorted(notify_services.keys()):
        if svc_name in SKIP_NOTIFY_SERVICES or svc_name == "persistent_notification":
            continue
        full_service = f"notify.{svc_name}"
        slug = svc_name.removeprefix("mobile_app_")

        if (
            slug in disabled_slugs
            or svc_name in disabled_slugs
            or svc_name in disabled_ent_slugs
            or slug in disabled_ent_slugs
        ):
            continue

        ent = ent_by_slug.get(svc_name)
        if ent and getattr(ent, "device_id", None) in disabled_dev_ids:
            continue

        label = svc_name
        mfg = ""
        mdl = ""

        if slug in devices_by_slug:
            label, mfg, mdl = devices_by_slug[slug]
        elif ent is not None:
            label = getattr(ent, "name", None) or getattr(ent, "original_name", None) or svc_name
            did = getattr(ent, "device_id", None)
            if did and (d := dev_reg.async_get(did)):
                if getattr(d, "disabled_by", None) is not None:
                    continue
                mfg = d.manufacturer or ""
                mdl = d.model or ""
        else:
            label = slug.replace("_", " ").title()

        platform = _classify_device(svc_name, mfg, mdl)
        results.append(
            {
                "service": full_service,
                "label": label,
                "platform": platform,
                "model": f"{mfg} {mdl}".strip() or platform.upper(),
            }
        )

    order = {PLATFORM_IOS: 0, PLATFORM_ANDROID: 1, PLATFORM_TV: 2, PLATFORM_GENERIC: 3, PLATFORM_PERSISTENT: 4}
    results.sort(key=lambda d: (order.get(d["platform"], 9), d["label"].lower()))
    return results


def build_platform_payload(
    platform: str,
    title: str,
    message: str,
    tag: str,
    urgent: bool,
    resolved: bool,
    tap_url: str,
) -> tuple[str, str, dict[str, Any]] | None:
    """Return (domain, service, service_data) formatted cleanly for target platform."""
    out_title = title

    if platform == PLATFORM_PERSISTENT:
        if resolved:
            return ("persistent_notification", "dismiss", {"notification_id": tag})
        return ("persistent_notification", "create", {"notification_id": tag, "title": title, "message": message})

    if platform == PLATFORM_TV:
        if resolved:
            return None  # Do not interrupt TV viewing for resolved toasts
        return ("notify", "", {"message": f"{title}: {message}"})

    if platform == PLATFORM_IOS:
        level = "time-sensitive" if (urgent and not resolved) else "active"
        return (
            "notify",
            "",
            {
                "title": out_title,
                "message": message,
                "data": {
                    "tag": tag,
                    "group": "smart_alerts",
                    "url": tap_url or DEFAULT_TAP_URL,
                    "push": {"interruption-level": level},
                },
            },
        )

    if platform == PLATFORM_ANDROID:
        channel = "smart_alerts_urgent" if (urgent and not resolved) else "smart_alerts_general"
        return (
            "notify",
            "",
            {
                "title": out_title,
                "message": message,
                "data": {
                    "tag": tag,
                    "group": "smart_alerts",
                    "clickAction": tap_url or DEFAULT_TAP_URL,
                    "channel": channel,
                    "importance": "high",
                    "priority": "high",
                    "ttl": 0,
                },
            },
        )

    return ("notify", "", {"title": out_title, "message": message})


async def async_dispatch_notifications(
    hass: HomeAssistant,
    settings: dict[str, Any],
    target_services: list[str],
    *,
    title: str,
    message: str,
    tag: str,
    urgent: bool = False,
    resolved: bool = False,
    is_test: bool = False,
    now_t: time | None = None,
) -> int:
    """Send notifications to selected devices respecting mute, resolved, quiet hours, and platform formats."""
    if not target_services:
        return 0

    if not is_test:
        if settings.get("mute_all"):
            return 0
        if not urgent and not resolved and settings.get("quiet_hours_enabled", False):
            from homeassistant.util import dt as dt_util

            cur_t = now_t or dt_util.now().time()
            if is_in_quiet_hours(cur_t, settings.get("quiet_start"), settings.get("quiet_end")):
                return 0

    discovered = {d["service"]: d for d in discover_notify_devices(hass)}
    tap_url = settings.get("tap_url") or DEFAULT_TAP_URL
    sent = 0

    for full_svc in target_services:
        meta = discovered.get(full_svc)
        if not meta:
            continue
        svc_slug = full_svc.split(".", 1)[1] if "." in full_svc else full_svc
        platform = meta["platform"]

        built = build_platform_payload(platform, title, message, tag, urgent, resolved, tap_url)
        if built is None:
            continue
        domain, fixed_service, data = built
        service = fixed_service or svc_slug
        try:
            await hass.services.async_call(domain, service, data, blocking=False)
            sent += 1
        except Exception as err:  # noqa: BLE001 - isolate one unreachable device
            _LOGGER.warning("Smart Alerts failed notifying %s: %s", full_svc, err)

    return sent
