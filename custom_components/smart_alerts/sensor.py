"""Unified summary sensor entity for dashboards to consume Smart Alerts."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN, SIGNAL_STATE_UPDATED, VERSION
from .engine import SmartAlertsEngine


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up Smart Alerts summary sensor."""
    engine: SmartAlertsEngine = hass.data[DOMAIN]["engine"]
    async_add_entities([SmartAlertsActiveSensor(engine, entry)])


class SmartAlertsActiveSensor(SensorEntity):
    """Unified sensor.smart_alerts_active exposing active alerts & counts for any dashboard."""

    _attr_has_entity_name = True
    _attr_name = "Active"
    _attr_icon = "mdi:bell-alert"
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_should_poll = False

    def __init__(self, engine: SmartAlertsEngine, entry: ConfigEntry) -> None:
        self._engine = engine
        self._attr_unique_id = f"{entry.entry_id}_active"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)},
            name="Smart Alerts",
            manufacturer="Smart Alerts",
            sw_version=VERSION,
            entry_type=DeviceEntryType.SERVICE,
        )

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(
            async_dispatcher_connect(self.hass, SIGNAL_STATE_UPDATED, self._handle_update)
        )

    @callback
    def _handle_update(self) -> None:
        self.async_write_ha_state()

    @property
    def native_value(self) -> int:
        return self._engine.get_dashboard_payload()["active_count"]

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return self._engine.get_dashboard_payload()
