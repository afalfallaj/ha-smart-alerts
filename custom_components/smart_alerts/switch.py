"""Global Smart Alerts switch (Master Mute)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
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
    """Set up global Smart Alerts Master Mute switch and remove legacy send_resolved switch."""
    engine: SmartAlertsEngine = hass.data[DOMAIN]["engine"]
    ent_reg = er.async_get(hass)
    old_eid = ent_reg.async_get_entity_id("switch", DOMAIN, f"{entry.entry_id}_send_resolved")
    if old_eid:
        ent_reg.async_remove(old_eid)
    async_add_entities([
        SmartAlertsSettingSwitch(engine, entry, "mute_all", "Master Mute", "mdi:bell-off"),
    ])


class SmartAlertsSettingSwitch(SwitchEntity):
    """Switch bound to a boolean key in Smart Alerts global settings."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, engine: SmartAlertsEngine, entry: ConfigEntry, key: str, name: str, icon: str) -> None:
        self._engine = engine
        self._key = key
        self._attr_name = name
        self._attr_icon = icon
        self._attr_unique_id = f"{entry.entry_id}_{key}"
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
    def is_on(self) -> bool:
        return bool(self._engine.store.settings.get(self._key, False))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._engine.async_update_settings({self._key: True})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._engine.async_update_settings({self._key: False})
