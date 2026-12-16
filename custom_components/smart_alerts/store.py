"""Persistent JSON storage (v2 schema) for Smart Alerts."""

from __future__ import annotations

import copy
import re
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import (
    DEFAULT_MAX_HISTORY,
    DEFAULT_SETTINGS,
    DEFAULT_TEMPLATES,
    STORAGE_KEY,
    STORAGE_VERSION,
    VALUE_TYPE_UNAVAILABLE,
    VALUE_TYPE_UNKNOWN,
    WEEKDAY_KEYS,
)


def _migrate_legacy_health_flags(alert: dict[str, Any]) -> dict[str, Any]:
    """Convert legacy watch_offline/watch_unknown toggles into first-class conditions cleanly."""
    conds = [dict(c) for c in (alert.get("conditions") or []) if isinstance(c, dict)]
    vtypes = {str(c.get("value_type") or "") for c in conds}
    if alert.get("watch_offline") and VALUE_TYPE_UNAVAILABLE not in vtypes:
        conds.append({
            "attribute": "",
            "value_type": VALUE_TYPE_UNAVAILABLE,
            "threshold": float(max(0, int(alert.get("offline_mins") or 30))),
            "target_state": "",
        })
    if alert.get("watch_unknown") and VALUE_TYPE_UNKNOWN not in vtypes:
        conds.append({
            "attribute": "",
            "value_type": VALUE_TYPE_UNKNOWN,
            "threshold": float(max(0, int(alert.get("unknown_mins") or 30))),
            "target_state": "",
        })
    out = dict(alert)
    out["conditions"] = conds
    out["watch_offline"] = False
    out["watch_unknown"] = False
    return out


def _clean_max_history(raw: Any) -> int:
    """Normalize max_history retention count cleanly within 1..1000."""
    try:
        val = int(raw)
        return max(1, min(1000, val))
    except (TypeError, ValueError):
        return DEFAULT_MAX_HISTORY


def _clean_schedule_days(raw: Any) -> list[str]:
    """Normalize schedule weekday keys while preserving canonical Mon..Sun ordering."""
    if raw is None:
        return list(WEEKDAY_KEYS)
    wanted = {str(d).strip().lower() for d in raw} if isinstance(raw, (list, tuple, set)) else set()
    return [d for d in WEEKDAY_KEYS if d in wanted]


def _clean_hhmm(raw: Any, default: str) -> str:
    """Normalize a 24-hour 'HH:MM' string safely."""
    text = str(raw or "").strip()
    if ":" not in text:
        return default
    try:
        h_s, m_s = text.split(":", 1)
        h, m = int(h_s), int(m_s)
        if 0 <= h <= 23 and 0 <= m <= 59:
            return f"{h:02d}:{m:02d}"
    except ValueError:
        pass
    return default


def slugify_alert_id(name: str, existing_ids: set[str] | None = None) -> str:
    """Generate a deterministic, unique slug ID from an alert name."""
    base = re.sub(r"[^a-z0-9]+", "_", (name or "alert").lower()).strip("_") or "alert"
    if not existing_ids or base not in existing_ids:
        return base
    idx = 2
    while f"{base}_{idx}" in existing_ids:
        idx += 1
    return f"{base}_{idx}"


def runtime_key(alert_id: str, entity_id: str) -> str:
    """Return canonical per-sensor runtime storage key."""
    return f"{alert_id}::{entity_id}"


def _clean_settings(raw: dict[str, Any] | None) -> dict[str, Any]:
    """Merge persisted settings with defaults cleanly."""
    settings = copy.deepcopy(DEFAULT_SETTINGS)
    if isinstance(raw, dict):
        raw_tpls = raw.get("templates")
        for k in DEFAULT_SETTINGS:
            if k == "templates":
                continue
            if k in raw:
                settings[k] = raw[k]
        settings["max_history"] = _clean_max_history(settings.get("max_history"))
        if isinstance(raw_tpls, dict):
            tpls = dict(DEFAULT_TEMPLATES)
            for tk in DEFAULT_TEMPLATES:
                if tk in raw_tpls and raw_tpls[tk] is not None:
                    tpls[tk] = str(raw_tpls[tk])
            settings["templates"] = tpls
    return settings


class _SmartAlertsStorage(Store):
    """HA Store subclass supporting clean reset migration from v1 to v2."""

    async def _async_migrate_func(
        self,
        old_major_version: int,
        old_minor_version: int,
        old_data: dict[str, Any],
    ) -> dict[str, Any]:
        """Reset legacy v1 schema cleanly into an empty v2 store."""
        return {
            "settings": copy.deepcopy(DEFAULT_SETTINGS),
            "alerts": [],
            "runtime": {},
            "history": [],
        }


class SmartAlertsStore:
    """Wraps HA Store for Smart Alerts v2 configuration, runtime state, and alert history."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._store: Store = _SmartAlertsStorage(hass, STORAGE_VERSION, STORAGE_KEY)
        self.data: dict[str, Any] = {
            "settings": copy.deepcopy(DEFAULT_SETTINGS),
            "alerts": [],
            "runtime": {},
            "history": [],
        }

    async def async_load(self) -> dict[str, Any]:
        """Load persisted data and merge defaults cleanly."""
        loaded = await self._store.async_load()
        if isinstance(loaded, dict):
            cleaned_settings = _clean_settings(loaded.get("settings"))
            limit = _clean_max_history(cleaned_settings.get("max_history"))
            raw_hist = [h for h in (loaded.get("history") or []) if isinstance(h, dict)]
            self.data = {
                "settings": cleaned_settings,
                "alerts": [
                    _migrate_legacy_health_flags(a)
                    for a in (loaded.get("alerts") or [])
                    if isinstance(a, dict)
                ],
                "runtime": dict(loaded.get("runtime") or {}),
                "history": raw_hist[:limit],
            }
        return self.data

    async def async_save(self) -> None:
        """Persist current store state to disk."""
        await self._store.async_save(self.data)

    @property
    def settings(self) -> dict[str, Any]:
        """Return global settings dictionary."""
        return self.data["settings"]

    @property
    def alerts(self) -> list[dict[str, Any]]:
        """Return configured alert rules."""
        return self.data["alerts"]

    @property
    def runtime(self) -> dict[str, dict[str, Any]]:
        """Return per-sensor persisted runtime flags (acked, snoozed_until)."""
        return self.data["runtime"]

    @property
    def history(self) -> list[dict[str, Any]]:
        """Return newest-first alert history events."""
        return self.data.setdefault("history", [])

    def get_alert(self, alert_id: str) -> dict[str, Any] | None:
        """Find an alert config by ID."""
        for item in self.alerts:
            if item.get("id") == alert_id:
                return item
        return None

    async def async_upsert_alert(self, payload: dict[str, Any]) -> tuple[dict[str, Any], bool]:
        """Insert or update a unified v2 alert rule. Returns (alert_dict, is_new)."""
        existing_ids = {a["id"] for a in self.alerts if a.get("id")}
        raw_id = str(payload.get("id") or "").strip()
        is_new = not raw_id or raw_id not in existing_ids
        if is_new:
            safe_id = re.sub(r"[^a-z0-9_]+", "_", raw_id.lower()).strip("_") if raw_id else ""
            if safe_id and safe_id not in existing_ids:
                aid = safe_id
            else:
                aid = slugify_alert_id(payload.get("name") or "alert", existing_ids)
        else:
            aid = raw_id

        entities = list(
            dict.fromkeys(
                str(eid).strip()
                for eid in (payload.get("entities") or [])
                if str(eid).strip()
            )
        )

        conditions: list[dict[str, Any]] = []
        for c in (payload.get("conditions") or []):
            if not isinstance(c, dict):
                continue
            vtype = str(c.get("value_type") or "numeric_above")
            if vtype in (VALUE_TYPE_UNAVAILABLE, VALUE_TYPE_UNKNOWN):
                conditions.append({
                    "attribute": "",
                    "value_type": vtype,
                    "threshold": max(0.0, float(c.get("threshold", 0) or 0)),
                    "target_state": "",
                })
            else:
                conditions.append({
                    "attribute": str(c.get("attribute") or "").strip(),
                    "value_type": vtype,
                    "threshold": float(c.get("threshold", 0) or 0),
                    "target_state": str(c.get("target_state") or "").strip(),
                })

        rep = str(payload.get("repeat", "30m") or "30m").strip().lower()
        if rep == "global":
            rep = "30m"

        clean = _migrate_legacy_health_flags({
            "id": aid,
            "name": (payload.get("name") or "Alert").strip(),
            "icon": payload.get("icon") or "mdi:alert-circle-outline",
            "enabled": bool(payload.get("enabled", True)),
            "entities": entities,
            "conditions": conditions,
            "hysteresis": max(0.0, float(payload.get("hysteresis", 0) or 0)),
            "watch_offline": bool(payload.get("watch_offline", False)),
            "offline_mins": max(1, int(payload.get("offline_mins") or 30)),
            "watch_unknown": bool(payload.get("watch_unknown", False)),
            "unknown_mins": max(1, int(payload.get("unknown_mins") or 30)),
            "schedule_enabled": bool(payload.get("schedule_enabled", False)),
            "schedule_days": _clean_schedule_days(payload.get("schedule_days")),
            "schedule_start": _clean_hhmm(payload.get("schedule_start"), "08:00"),
            "schedule_end": _clean_hhmm(payload.get("schedule_end"), "22:00"),
            "delay": str(payload.get("delay", "5m") or "0s"),
            "repeat": rep,
            "send_resolved": bool(payload.get("send_resolved", True)),
            "urgent": bool(payload.get("urgent", False)),
            "devices": list(dict.fromkeys(payload.get("devices") or [])),
        })

        if is_new:
            self.alerts.append(clean)
        else:
            for idx, cur in enumerate(self.alerts):
                if cur.get("id") == aid:
                    self.alerts[idx] = clean
                    break

        await self.async_save()
        return clean, is_new

    async def async_delete_alert(self, alert_id: str) -> bool:
        """Delete an alert config and all its per-sensor persisted runtime flags."""
        before = len(self.alerts)
        self.data["alerts"] = [a for a in self.alerts if a.get("id") != alert_id]
        prefix = f"{alert_id}::"
        for k in [rk for rk in self.runtime if rk == alert_id or rk.startswith(prefix)]:
            self.runtime.pop(k, None)
        removed = len(self.alerts) < before
        if removed:
            await self.async_save()
        return removed

    async def async_update_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        """Update global settings safely (including global notification templates)."""
        allowed = set(DEFAULT_SETTINGS.keys())
        for k, v in patch.items():
            if k not in allowed:
                continue
            if k == "templates" and isinstance(v, dict):
                cur_tpls = dict(self.settings.get("templates") or DEFAULT_TEMPLATES)
                for tk in DEFAULT_TEMPLATES:
                    if tk in v and v[tk] is not None:
                        cur_tpls[tk] = str(v[tk])
                self.settings["templates"] = cur_tpls
            elif k == "max_history":
                limit = _clean_max_history(v)
                self.settings["max_history"] = limit
                self.data["history"] = self.history[:limit]
            else:
                self.settings[k] = v
        await self.async_save()
        return self.settings

    async def async_append_history(self, entry: dict[str, Any]) -> dict[str, Any]:
        """Insert a history event at the front and trim to configured max_history."""
        limit = _clean_max_history(self.settings.get("max_history"))
        hist = self.history
        hist.insert(0, entry)
        if len(hist) > limit:
            self.data["history"] = hist[:limit]
        await self.async_save()
        return entry

    async def async_update_history_delivery(self, event_id: str, delivery: str) -> None:
        """Update delivery summary for an existing history event if still retained."""
        for item in self.history:
            if item.get("id") == event_id:
                item["delivery"] = delivery
                await self.async_save()
                return

    async def async_clear_history(self) -> None:
        """Remove all stored history events."""
        if not self.history:
            return
        self.data["history"] = []
        await self.async_save()

    async def async_set_runtime(
        self,
        key: str,
        acked: bool | None = None,
        snoozed_until: str | None = ...,
    ) -> None:
        """Persist ack/snooze flags across restarts per alert entity."""
        entry = self.runtime.setdefault(key, {})
        if acked is not None:
            entry["acked"] = acked
        if snoozed_until is not ...:
            entry["snoozed_until"] = snoozed_until
        if not entry.get("acked") and not entry.get("snoozed_until"):
            self.runtime.pop(key, None)
        await self.async_save()

    async def async_clear_alert_runtime(self, alert_id: str) -> None:
        """Clear all persisted per-sensor runtime flags belonging to an alert."""
        prefix = f"{alert_id}::"
        stale = [k for k in self.runtime if k == alert_id or k.startswith(prefix)]
        if not stale:
            return
        for k in stale:
            self.runtime.pop(k, None)
        await self.async_save()
