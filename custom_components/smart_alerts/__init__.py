"""Smart Alerts custom integration entrypoint."""

from __future__ import annotations

from pathlib import Path
import voluptuous as vol

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall

from .const import DOMAIN, PANEL_ICON, PANEL_TITLE, PANEL_URL_PATH, STATIC_URL_PATH, VERSION
from .engine import SmartAlertsEngine
from .store import SmartAlertsStore
from .websocket_api import async_register_websocket_api

PLATFORMS: list[Platform] = [Platform.SENSOR, Platform.BINARY_SENSOR, Platform.SWITCH]
__version__ = VERSION


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Smart Alerts from a config entry."""
    store = SmartAlertsStore(hass)
    await store.async_load()

    engine = SmartAlertsEngine(hass, store)
    hass.data.setdefault(DOMAIN, {})
    hass.data[DOMAIN]["engine"] = engine
    hass.data[DOMAIN]["store"] = store

    if not hass.data[DOMAIN].get("ws_registered"):
        async_register_websocket_api(hass)
        hass.data[DOMAIN]["ws_registered"] = True

    frontend_dir = Path(__file__).parent / "frontend"
    if not hass.data[DOMAIN].get("static_registered"):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL_PATH, str(frontend_dir), cache_headers=False)]
        )
        hass.data[DOMAIN]["static_registered"] = True

    if PANEL_URL_PATH not in hass.data.get("frontend_panels", {}):
        await panel_custom.async_register_panel(
            hass,
            webcomponent_name="smart-alerts-panel",
            frontend_url_path=PANEL_URL_PATH,
            sidebar_title=PANEL_TITLE,
            sidebar_icon=PANEL_ICON,
            module_url=f"{STATIC_URL_PATH}/smart-alerts-panel.js?v={VERSION}",
            require_admin=True,
            embed_iframe=False,
        )

    await engine.async_start()
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    _async_register_services(hass)
    return True


def _async_register_services(hass: HomeAssistant) -> None:
    if hass.services.has_service(DOMAIN, "ack"):
        return

    async def _handle_ack(call: ServiceCall) -> None:
        if eng := hass.data.get(DOMAIN, {}).get("engine"):
            await eng.async_ack(call.data["alert_id"], call.data.get("acked", True), call.data.get("entity_id"))

    async def _handle_snooze(call: ServiceCall) -> None:
        if eng := hass.data.get(DOMAIN, {}).get("engine"):
            await eng.async_snooze(call.data["alert_id"], int(call.data.get("minutes", 120)), call.data.get("entity_id"))

    async def _handle_clear_snooze(call: ServiceCall) -> None:
        if eng := hass.data.get(DOMAIN, {}).get("engine"):
            await eng.async_clear_snooze(call.data["alert_id"], call.data.get("entity_id"))

    async def _handle_test_device(call: ServiceCall) -> None:
        if eng := hass.data.get(DOMAIN, {}).get("engine"):
            await eng.async_test_device(call.data["service"])

    hass.services.async_register(
        DOMAIN, "ack", _handle_ack,
        schema=vol.Schema({
            vol.Required("alert_id"): str,
            vol.Optional("acked", default=True): bool,
            vol.Optional("entity_id"): str,
        }),
    )
    hass.services.async_register(
        DOMAIN, "snooze", _handle_snooze,
        schema=vol.Schema({
            vol.Required("alert_id"): str,
            vol.Optional("minutes", default=120): vol.Coerce(int),
            vol.Optional("entity_id"): str,
        }),
    )
    hass.services.async_register(
        DOMAIN, "clear_snooze", _handle_clear_snooze,
        schema=vol.Schema({vol.Required("alert_id"): str, vol.Optional("entity_id"): str}),
    )
    hass.services.async_register(
        DOMAIN, "test_device", _handle_test_device,
        schema=vol.Schema({vol.Required("service"): str}),
    )


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload Smart Alerts cleanly."""
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if engine := hass.data.get(DOMAIN, {}).pop("engine", None):
        await engine.async_stop()
    hass.data.get(DOMAIN, {}).pop("store", None)

    for svc in ("ack", "snooze", "clear_snooze", "test_device"):
        if hass.services.has_service(DOMAIN, svc):
            hass.services.async_remove(DOMAIN, svc)

    try:
        frontend.async_remove_panel(hass, PANEL_URL_PATH)
    except Exception:  # noqa: BLE001
        pass

    return unload_ok
