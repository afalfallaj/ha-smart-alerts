"""Dynamic per-alert binary_sensor entities for Smart Alerts."""

from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DOMAIN, SIGNAL_ALERT_ADDED, SIGNAL_ALERT_REMOVED, SIGNAL_STATE_UPDATED, VERSION
from .engine import AlertRuntimeState, SmartAlertsEngine, format_since


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up one binary_sensor per configured Smart Alert and react to live add/delete."""
    engine: SmartAlertsEngine = hass.data[DOMAIN]["engine"]
    entities_by_id: dict[str, SmartAlertBinarySensor] = {}

    initial = []
    for cfg in engine.store.alerts:
        ent = SmartAlertBinarySensor(engine, entry, cfg["id"])
        entities_by_id[cfg["id"]] = ent
        initial.append(ent)
    async_add_entities(initial)

    @callback
    def _on_added(cfg: dict[str, Any]) -> None:
        aid = cfg["id"]
        if aid in entities_by_id:
            return
        ent = SmartAlertBinarySensor(engine, entry, aid)
        entities_by_id[aid] = ent
        async_add_entities([ent])

    @callback
    def _on_removed(aid: str) -> None:
        ent = entities_by_id.pop(aid, None)
        if not ent:
            return
        ent_reg = er.async_get(hass)
        if ent.entity_id and ent_reg.async_get(ent.entity_id):
            ent_reg.async_remove(ent.entity_id)

    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_ALERT_ADDED, _on_added))
    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_ALERT_REMOVED, _on_removed))


class SmartAlertBinarySensor(BinarySensorEntity):
    """Problem binary_sensor representing one configured Smart Alert rule."""

    _attr_has_entity_name = True
    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _attr_should_poll = False

    def __init__(self, engine: SmartAlertsEngine, entry: ConfigEntry, alert_id: str) -> None:
        self._engine = engine
        self._alert_id = alert_id
        self._attr_unique_id = f"{entry.entry_id}_alert_{alert_id}"
        self.entity_id = f"binary_sensor.smart_alert_{alert_id}"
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
    def _cfg(self) -> dict[str, Any] | None:
        return self._engine.store.get_alert(self._alert_id)

    @property
    def _rt(self) -> AlertRuntimeState:
        return self._engine.runtime.get(self._alert_id) or AlertRuntimeState()

    @property
    def name(self) -> str:
        return (self._cfg or {}).get("name") or self._alert_id

    @property
    def icon(self) -> str:
        return (self._cfg or {}).get("icon") or "mdi:alert-circle-outline"

    @property
    def is_on(self) -> bool:
        cfg = self._cfg
        return bool(cfg and cfg.get("enabled", True) and self._rt.any_active)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        cfg = self._cfg or {}
        rt = self._rt
        active_pairs = [(eid, est) for eid, est in rt.entities.items() if est.active]
        affected = [eid for eid, _ in active_pairs]
        first_est = active_pairs[0][1] if active_pairs else None
        if len(active_pairs) > 1:
            reading = f"{len(active_pairs)} firing"
        elif first_est:
            reading = first_est.reading
        else:
            reading = "Normal"

        return {
            "alert_id": self._alert_id,
            "firing_count": len(active_pairs),
            "reading": reading,
            "reason": first_est.reason if first_est else "",
            "since": format_since(first_est.active_since) if first_est else "",
            "last_changed": first_est.active_since.isoformat() if (first_est and first_est.active_since) else None,
            "urgent": bool(cfg.get("urgent", False)),
            "acked": all(est.acked for _, est in active_pairs) if active_pairs else False,
            "affected_entities": affected,
        }
