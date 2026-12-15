"""Admin-only WebSocket API for the Smart Alerts Manager UI panel."""

from __future__ import annotations

from typing import Any
import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN
from .engine import SmartAlertsEngine


def _get_engine(hass: HomeAssistant) -> SmartAlertsEngine | None:
    return hass.data.get(DOMAIN, {}).get("engine")


def async_register_websocket_api(hass: HomeAssistant) -> None:
    """Register all Smart Alerts WebSocket commands."""
    websocket_api.async_register_command(hass, ws_get_snapshot)
    websocket_api.async_register_command(hass, ws_save_alert)
    websocket_api.async_register_command(hass, ws_delete_alert)
    websocket_api.async_register_command(hass, ws_toggle_alert)
    websocket_api.async_register_command(hass, ws_ack_alert)
    websocket_api.async_register_command(hass, ws_snooze_alert)
    websocket_api.async_register_command(hass, ws_update_settings)
    websocket_api.async_register_command(hass, ws_clear_history)
    websocket_api.async_register_command(hass, ws_test_device)



@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/get_snapshot"})
@callback
def ws_get_snapshot(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    connection.send_result(msg["id"], engine.get_admin_snapshot())



@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/save_alert",
        vol.Required("alert"): dict,
    }
)
@websocket_api.async_response
async def ws_save_alert(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    saved = await engine.async_save_alert(msg["alert"])
    connection.send_result(msg["id"], {"alert": saved, "snapshot": engine.get_admin_snapshot()})



@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/delete_alert",
        vol.Required("alert_id"): str,
    }
)
@websocket_api.async_response
async def ws_delete_alert(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    await engine.async_delete_alert(msg["alert_id"])
    connection.send_result(msg["id"], {"snapshot": engine.get_admin_snapshot()})



@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/toggle_alert",
        vol.Required("alert_id"): str,
        vol.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def ws_toggle_alert(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    await engine.async_toggle_alert(msg["alert_id"], msg["enabled"])
    connection.send_result(msg["id"], {"snapshot": engine.get_admin_snapshot()})



@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/ack",
        vol.Required("alert_id"): str,
        vol.Optional("acked", default=True): bool,
        vol.Optional("entity_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_ack_alert(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    await engine.async_ack(msg["alert_id"], msg["acked"], msg.get("entity_id"))
    connection.send_result(msg["id"], {"snapshot": engine.get_admin_snapshot()})



@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/snooze",
        vol.Required("alert_id"): str,
        vol.Optional("minutes", default=120): int,
        vol.Optional("entity_id"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def ws_snooze_alert(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    if msg["minutes"] <= 0:
        await engine.async_clear_snooze(msg["alert_id"], msg.get("entity_id"))
    else:
        await engine.async_snooze(msg["alert_id"], msg["minutes"], msg.get("entity_id"))
    connection.send_result(msg["id"], {"snapshot": engine.get_admin_snapshot()})



@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/update_settings",
        vol.Required("settings"): dict,
    }
)
@websocket_api.async_response
async def ws_update_settings(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    await engine.async_update_settings(msg["settings"])
    connection.send_result(msg["id"], {"snapshot": engine.get_admin_snapshot()})



@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/clear_history"})
@websocket_api.async_response
async def ws_clear_history(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    await engine.async_clear_history()
    connection.send_result(msg["id"], {"snapshot": engine.get_admin_snapshot()})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/test_device",
        vol.Required("service"): str,
    }
)
@websocket_api.async_response
async def ws_test_device(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    engine = _get_engine(hass)
    if not engine:
        connection.send_error(msg["id"], "not_loaded", "Smart Alerts engine not loaded")
        return
    sent = await engine.async_test_device(msg["service"])
    connection.send_result(msg["id"], {"sent": sent})
