"""Unit tests for Smart Alerts v0.3.0 (runs without full HA core installed)."""

from __future__ import annotations

import asyncio
from datetime import datetime, time, timezone
from pathlib import Path
import sys
import types
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def _install_ha_stubs() -> None:
    """Install lightweight Home Assistant stubs for isolated unit tests."""
    if "homeassistant" in sys.modules:
        return

    vol = types.ModuleType("voluptuous")
    vol.Schema = lambda s: s
    vol.Required = lambda k, **kw: k
    vol.Optional = lambda k, **kw: k
    vol.Any = lambda *a: a
    vol.Coerce = lambda t: t

    ha = types.ModuleType("homeassistant")
    ha_comp = types.ModuleType("homeassistant.components")
    ha_ws = types.ModuleType("homeassistant.components.websocket_api")
    ha_ws.require_admin = lambda fn: fn
    ha_ws.websocket_command = lambda s: (lambda fn: fn)
    ha_ws.async_response = lambda fn: fn
    ha_ws.ActiveConnection = object
    ha_ws.async_register_command = lambda *a, **k: None
    ha_comp.websocket_api = ha_ws
    ha_fe = types.ModuleType("homeassistant.components.frontend")
    ha_pc = types.ModuleType("homeassistant.components.panel_custom")
    ha_http = types.ModuleType("homeassistant.components.http")
    ha_http.StaticPathConfig = lambda *a, **k: None
    ha_ce = types.ModuleType("homeassistant.config_entries")
    ha_ce.ConfigEntry = object
    ha_const = types.ModuleType("homeassistant.const")
    ha_const.Platform = types.SimpleNamespace(SENSOR="sensor", BINARY_SENSOR="binary_sensor", SWITCH="switch")

    ha_core = types.ModuleType("homeassistant.core")
    ha_helpers = types.ModuleType("homeassistant.helpers")
    ha_storage = types.ModuleType("homeassistant.helpers.storage")
    ha_disp = types.ModuleType("homeassistant.helpers.dispatcher")
    ha_event = types.ModuleType("homeassistant.helpers.event")
    ha_dr = types.ModuleType("homeassistant.helpers.device_registry")
    ha_er = types.ModuleType("homeassistant.helpers.entity_registry")
    ha_util = types.ModuleType("homeassistant.util")
    ha_dt = types.ModuleType("homeassistant.util.dt")

    ha_core.HomeAssistant = object
    ha_core.Event = object
    ha_core.ServiceCall = object
    ha_core.callback = lambda fn: fn

    class FakeStore:
        def __init__(self, hass, version, key):
            self._data = None
            self.version = version

        async def async_load(self):
            return self._data

        async def async_save(self, data):
            self._data = data

    ha_storage.Store = FakeStore
    ha_disp.async_dispatcher_send = lambda *a, **k: None
    ha_disp.async_dispatcher_connect = lambda *a, **k: (lambda: None)

    ha_event.async_call_later = lambda hass, delay, cb: (lambda: None)
    ha_event.async_track_state_change_event = lambda hass, eids, cb: (lambda: None)
    ha_event.async_track_time_interval = lambda hass, cb, interval: (lambda: None)

    def _get_dr(hass):
        if hasattr(hass, "_dev_reg"):
            return hass._dev_reg
        return types.SimpleNamespace(devices={}, async_get=lambda did: None)

    def _get_er(hass):
        if hasattr(hass, "_ent_reg"):
            return hass._ent_reg
        return types.SimpleNamespace(entities={}, async_get=lambda eid: None)

    ha_dr.async_get = _get_dr
    ha_er.async_get = _get_er

    ha_dt.utcnow = lambda: datetime.now(timezone.utc)
    ha_dt.now = lambda: datetime.now(timezone.utc)
    ha_dt.as_local = lambda dt: dt
    ha_dt.parse_datetime = lambda s: datetime.fromisoformat(s) if s else None

    ha_helpers.storage = ha_storage
    ha_helpers.dispatcher = ha_disp
    ha_helpers.event = ha_event
    ha_helpers.device_registry = ha_dr
    ha_helpers.entity_registry = ha_er
    ha_util.dt = ha_dt

    sys.modules.update({
        "voluptuous": vol,
        "homeassistant": ha,
        "homeassistant.components": ha_comp,
        "homeassistant.components.websocket_api": ha_ws,
        "homeassistant.components.frontend": ha_fe,
        "homeassistant.components.panel_custom": ha_pc,
        "homeassistant.components.http": ha_http,
        "homeassistant.config_entries": ha_ce,
        "homeassistant.const": ha_const,
        "homeassistant.core": ha_core,
        "homeassistant.helpers": ha_helpers,
        "homeassistant.helpers.storage": ha_storage,
        "homeassistant.helpers.dispatcher": ha_disp,
        "homeassistant.helpers.event": ha_event,
        "homeassistant.helpers.device_registry": ha_dr,
        "homeassistant.helpers.entity_registry": ha_er,
        "homeassistant.util": ha_util,
        "homeassistant.util.dt": ha_dt,
    })


_install_ha_stubs()

from custom_components.smart_alerts.const import DEFAULT_SETTINGS, DEFAULT_TEMPLATES, parse_delay_seconds  # noqa: E402
from custom_components.smart_alerts.dispatcher import (  # noqa: E402
    async_dispatch_notifications,
    build_platform_payload,
    discover_notify_devices,
    is_in_quiet_hours,
)
from custom_components.smart_alerts.engine import (  # noqa: E402
    SmartAlertsEngine,
    evaluate_condition,
    evaluate_entity_conditions,
    format_clock_time,
    format_local_date,
    is_in_active_schedule,
    render_notification_template,
)
from custom_components.smart_alerts.store import SmartAlertsStore, _SmartAlertsStorage, slugify_alert_id  # noqa: E402


class FakeState:
    def __init__(self, entity_id: str, state: str, **attrs):
        self.entity_id = entity_id
        self.domain = entity_id.split(".", 1)[0]
        self.state = state
        self.attributes = attrs


class FakeHass:
    def __init__(self):
        self._states: dict[str, FakeState] = {}
        self.service_calls: list[tuple[str, str, dict]] = []
        self.notify_services: dict[str, dict] = {
            "mobile_app_phone_ios": {},
            "mobile_app_phone_android": {},
            "lg_webos_tv_living_room": {},
            "persistent_notification": {},
        }
        self.states = types.SimpleNamespace(
            get=lambda eid: self._states.get(eid),
            async_all=lambda: list(self._states.values()),
        )
        self.services = types.SimpleNamespace(
            async_services_for_domain=lambda dom: self.notify_services if dom == "notify" else {},
            async_call=self._async_call,
        )
        self.bus = types.SimpleNamespace(async_listen=lambda *a, **k: (lambda: None))
        self.tasks = []

    async def _async_call(self, domain, service, data, blocking=False):
        self.service_calls.append((domain, service, data))

    def async_create_task(self, coro):
        task = asyncio.ensure_future(coro)
        self.tasks.append(task)
        return task


class SmartAlertsV3Tests(unittest.TestCase):
    def test_delay_parser_and_slugify(self):
        self.assertEqual(parse_delay_seconds("10m"), 600)
        self.assertEqual(parse_delay_seconds("15s"), 15)
        self.assertEqual(parse_delay_seconds("Instant"), 0)
        self.assertEqual(parse_delay_seconds("24h"), 86400)
        self.assertEqual(slugify_alert_id("Fridge Warm!"), "fridge_warm")
        self.assertEqual(slugify_alert_id("Fridge Warm", {"fridge_warm"}), "fridge_warm_2")

    def test_mixed_multi_sensor_evaluation_and_guards(self):
        cfg = {
            "hysteresis": 3.0,
            "conditions": [
                {"attribute": "", "value_type": "numeric_below", "threshold": 15.0, "target_state": ""},
                {"attribute": "", "value_type": "exact_state", "threshold": 0.0, "target_state": "low, critical"},
            ],
        }
        # Numeric battery at 14% triggers Condition 0
        trig, off, unk, rd, rsn, act = evaluate_entity_conditions(cfg, "14", {"unit_of_measurement": "%"})
        self.assertTrue(trig)
        self.assertFalse(off)
        self.assertFalse(unk)
        self.assertEqual(rd, "14%")
        self.assertEqual(rsn, "Below 15%")
        self.assertEqual(act, {0: True, 1: False})

        # Hysteresis holds 17% (< 15 + 3) once active, clears at 18%
        trig2, _, _, _, _, act2 = evaluate_entity_conditions(cfg, "17", {"unit_of_measurement": "%"}, prev_cond_active=act)
        self.assertTrue(trig2)
        trig3, _, _, _, _, act3 = evaluate_entity_conditions(cfg, "18", {"unit_of_measurement": "%"}, prev_cond_active=act2)
        self.assertFalse(trig3)

        # Text battery at "low" skips numeric Condition 0 cleanly and matches Condition 1
        trig_t, _, _, rd_t, rsn_t, act_t = evaluate_entity_conditions(cfg, "low", {})
        self.assertTrue(trig_t)
        self.assertEqual(rd_t, "low")
        self.assertEqual(rsn_t, 'Matches "low, critical"')
        self.assertEqual(act_t, {0: False, 1: True})

        # Text battery at "normal" is safe (no error, no false alert)
        trig_ok, _, _, _, _, _ = evaluate_entity_conditions(cfg, "normal", {})
        self.assertFalse(trig_ok)

        # Unavailable & Unknown NEVER trigger numeric thresholds and are distinguished cleanly
        t_u, is_off, is_unk, rd_u, _, _ = evaluate_entity_conditions(cfg, "unavailable", {"unit_of_measurement": "%"})
        self.assertFalse(t_u)
        self.assertTrue(is_off)
        self.assertFalse(is_unk)
        self.assertEqual(rd_u, "Unavailable")

        t_k, is_off2, is_unk2, rd_k, _, _ = evaluate_entity_conditions(cfg, "unknown", {"unit_of_measurement": "%"})
        self.assertFalse(t_k)
        self.assertFalse(is_off2)
        self.assertTrue(is_unk2)
        self.assertEqual(rd_k, "Unknown")

    def test_option_b_attribute_matching_and_skip_missing(self):
        cfg = {
            "hysteresis": 0.5,
            "conditions": [
                {"attribute": "current_temperature", "value_type": "numeric_above", "threshold": 27.0, "target_state": ""},
                {"attribute": "hvac_action", "value_type": "exact_state", "threshold": 0.0, "target_state": "idle"},
            ],
        }
        # Entity with current_temperature > 27 triggers with unit °C
        trig, _, _, rd, rsn, act = evaluate_entity_conditions(
            cfg, "cool", {"current_temperature": 27.8, "hvac_action": "cooling", "unit_of_measurement": "°C"}
        )
        self.assertTrue(trig)
        self.assertEqual(rd, "27.8°C")
        self.assertIn("current_temperature Above 27", rsn)
        self.assertEqual(act, {0: True, 1: False})

        # Entity where only Condition 1 matches ("idle") reports Condition 1 reading/reason
        trig2, _, _, rd2, rsn2, _ = evaluate_entity_conditions(
            cfg, "cool", {"current_temperature": 24.0, "hvac_action": "idle", "unit_of_measurement": "°C"}
        )
        self.assertTrue(trig2)
        self.assertEqual(rd2, "idle")
        self.assertEqual(rsn2, 'hvac_action Matches "idle"')

        # Heterogenous entity WITHOUT current_temperature or hvac_action skips both safely
        trig3, _, _, _, _, _ = evaluate_entity_conditions(cfg, "on", {"battery_level": 80})
        self.assertFalse(trig3)

        # Direct single evaluate_condition check on missing attribute
        self.assertEqual(
            evaluate_condition({"attribute": "battery_level", "value_type": "numeric_below", "threshold": 20}, "on", {}),
            (False, "", ""),
        )

    def test_per_sensor_lifecycle_repeat_ack_snooze_and_resolved(self):
        async def _run():
            hass = FakeHass()
            hass._states["sensor.bat_a"] = FakeState("sensor.bat_a", "12", unit_of_measurement="%", friendly_name="Sensor A")
            hass._states["sensor.bat_b"] = FakeState("sensor.bat_b", "low", friendly_name="Sensor B")
            hass._states["sensor.bat_c"] = FakeState("sensor.bat_c", "90", unit_of_measurement="%", friendly_name="Sensor C")

            store = SmartAlertsStore(hass)
            await store.async_load()
            store.settings["mute_all"] = False
            store.settings["startup_grace_secs"] = 0

            cfg, _ = await store.async_upsert_alert({
                "id": "low_batteries",
                "name": "Low Battery",
                "entities": ["sensor.bat_a", "sensor.bat_b", "sensor.bat_c"],
                "conditions": [
                    {"attribute": "", "value_type": "numeric_below", "threshold": 15.0, "target_state": ""},
                    {"attribute": "", "value_type": "exact_state", "threshold": 0.0, "target_state": "low, critical"},
                ],
                "hysteresis": 3.0,
                "delay": "0s",
                "repeat": "30m",
                "send_resolved": True,
                "devices": ["notify.mobile_app_phone_ios"],
            })

            engine = SmartAlertsEngine(hass, store)
            await engine.async_start()
            await asyncio.sleep(0)

            rt = engine.runtime["low_batteries"]
            self.assertTrue(rt.any_active)
            self.assertTrue(rt.entities["sensor.bat_a"].active)
            self.assertTrue(rt.entities["sensor.bat_b"].active)
            self.assertFalse(rt.entities["sensor.bat_c"].active)

            # Two separate notifications pushed — unique per-sensor tags
            self.assertEqual(len(hass.service_calls), 2)
            tags = {c[2]["data"]["tag"] for c in hass.service_calls}
            self.assertEqual(tags, {"smart_alert_low_batteries_sensor_bat_a", "smart_alert_low_batteries_sensor_bat_b"})
            titles = {c[2]["title"] for c in hass.service_calls}
            self.assertIn("Low Battery: Sensor A (12%)", titles)
            self.assertIn("Low Battery: Sensor B (low)", titles)

            # Repeat reminder resends EXACT SAME alert message without "Reminder: " prefix
            first_title = next(c[2]["title"] for c in hass.service_calls if c[2]["data"]["tag"].endswith("bat_a"))
            first_msg = next(c[2]["message"] for c in hass.service_calls if c[2]["data"]["tag"].endswith("bat_a"))
            await engine._async_send_entity_push(cfg, "sensor.bat_a", rt.entities["sensor.bat_a"], is_repeat=True)
            self.assertEqual(hass.service_calls[-1][2]["title"], first_title)
            self.assertEqual(hass.service_calls[-1][2]["message"], first_msg)

            # Ack only Sensor A -> Sensor B stays un-acked
            await engine.async_ack("low_batteries", True, entity_id="sensor.bat_a")
            self.assertTrue(rt.entities["sensor.bat_a"].acked)
            self.assertFalse(rt.entities["sensor.bat_b"].acked)

            # Snooze only Sensor B -> dashboard hides Sensor B while Sensor A remains visible
            await engine.async_snooze("low_batteries", 120, entity_id="sensor.bat_b")
            dash = engine.get_dashboard_payload()
            self.assertEqual(dash["active_count"], 1)
            self.assertEqual(dash["total_firing_count"], 2)
            self.assertEqual(dash["alerts"][0]["entity_id"], "sensor.bat_a")
            self.assertEqual(dash["snoozed_alerts"][0]["entity_id"], "sensor.bat_b")

            # Sensor A returns to normal (85%) -> resolved notification for Sensor A ONLY; Sensor B remains active
            hass._states["sensor.bat_a"] = FakeState("sensor.bat_a", "85", unit_of_measurement="%", friendly_name="Sensor A")
            before_res = len(hass.service_calls)
            await engine._async_evaluate_for_entity("sensor.bat_a")
            self.assertFalse(rt.entities["sensor.bat_a"].active)
            self.assertTrue(rt.entities["sensor.bat_b"].active)
            self.assertEqual(len(hass.service_calls), before_res + 1)
            res_call = hass.service_calls[-1][2]
            self.assertEqual(res_call["title"], "Resolved: Low Battery")
            self.assertIn("Sensor A returned to normal at ", res_call["message"])
            self.assertEqual(res_call["data"]["tag"], "smart_alert_low_batteries_sensor_bat_a")

            await engine.async_stop()
            if hass.tasks:
                await asyncio.gather(*hass.tasks, return_exceptions=True)

        asyncio.run(_run())

    def test_global_notification_templates_and_fallback(self):
        ctx = {
            "name": "Fridge Warm",
            "sensor": "Fridge Sensor",
            "reading": "10.5°C",
            "reason": "Above 9°C",
            "time": "9:30 AM",
            "date": "Jan 15, 2026",
            "since": "just now",
        }
        self.assertEqual(
            render_notification_template(DEFAULT_TEMPLATES["alert_title"], ctx, DEFAULT_TEMPLATES["alert_title"]),
            "Fridge Warm: Fridge Sensor (10.5°C)",
        )
        self.assertEqual(
            render_notification_template(DEFAULT_TEMPLATES["alert_message"], ctx, DEFAULT_TEMPLATES["alert_message"]),
            "Above 9°C · Jan 15, 2026 9:30 AM",
        )
        # Empty custom template falls back safely
        self.assertEqual(
            render_notification_template("   ", ctx, DEFAULT_TEMPLATES["resolved_title"]),
            "Resolved: Fridge Warm",
        )

        async def _run():
            hass = FakeHass()
            hass._states["sensor.fridge"] = FakeState("sensor.fridge", "11.0", unit_of_measurement="°C", friendly_name="Fridge")
            store = SmartAlertsStore(hass)
            await store.async_load()
            store.settings["mute_all"] = False
            store.settings["startup_grace_secs"] = 0
            store.settings["custom_templates_enabled"] = False
            store.settings["templates"] = {
                **DEFAULT_TEMPLATES,
                "alert_title": "CUSTOM {{ name }}",
                "alert_message": "Val={{ reading }} ({{ since }})",
            }

            cfg, _ = await store.async_upsert_alert({
                "id": "fridge",
                "name": "Fridge Warm",
                "entities": ["sensor.fridge"],
                "conditions": [{"attribute": "", "value_type": "numeric_above", "threshold": 9.0, "target_state": ""}],
                "delay": "0s",
                "repeat": "off",
                "devices": ["notify.mobile_app_phone_ios"],
            })
            engine = SmartAlertsEngine(hass, store)
            await engine.async_start()
            await asyncio.sleep(0)

            # Toggle OFF -> ignores custom templates and uses DEFAULT_TEMPLATES
            self.assertEqual(hass.service_calls[-1][2]["title"], "Fridge Warm: Fridge (11°C)")

            # Toggle ON -> uses saved custom templates
            store.settings["custom_templates_enabled"] = True
            rt = engine.runtime["fridge"]
            await engine._async_send_entity_push(cfg, "sensor.fridge", rt.entities["sensor.fridge"], is_repeat=False)
            self.assertEqual(hass.service_calls[-1][2]["title"], "CUSTOM Fridge Warm")
            self.assertIn("Val=11°C", hass.service_calls[-1][2]["message"])

            await engine.async_stop()
            if hass.tasks:
                await asyncio.gather(*hass.tasks, return_exceptions=True)

        asyncio.run(_run())

    def test_editing_threshold_revalidates_and_clears_without_stale_hysteresis(self):
        async def _run():
            hass = FakeHass()
            hass._states["sensor.hallway_battery"] = FakeState("sensor.hallway_battery", "17", unit_of_measurement="%", friendly_name="Hallway Battery")
            store = SmartAlertsStore(hass)
            await store.async_load()
            store.settings["mute_all"] = True

            cfg, _ = await store.async_upsert_alert({
                "id": "low_batteries",
                "name": "Low Battery",
                "entities": ["sensor.hallway_battery"],
                "conditions": [{"attribute": "", "value_type": "numeric_below", "threshold": 20.0, "target_state": ""}],
                "hysteresis": 3.0,
                "delay": "0s",
                "repeat": "off",
            })
            engine = SmartAlertsEngine(hass, store)
            await engine.async_start()
            self.assertTrue(engine.runtime["low_batteries"].entities["sensor.hallway_battery"].active)

            # Edit 20 -> 15: 17% is inside 15..18 hysteresis band, MUST clear immediately
            edited = dict(cfg)
            edited["conditions"] = [{"attribute": "", "value_type": "numeric_below", "threshold": 15.0, "target_state": ""}]
            await engine.async_save_alert(edited)
            self.assertFalse(engine.runtime["low_batteries"].entities["sensor.hallway_battery"].active)
            self.assertFalse(engine.runtime["low_batteries"].any_active)

            await engine.async_stop()
            if hass.tasks:
                await asyncio.gather(*hass.tasks, return_exceptions=True)

        asyncio.run(_run())

    def test_health_only_and_separated_unknown_vs_offline(self):
        async def _run():
            hass = FakeHass()
            hass._states["sensor.s_off"] = FakeState("sensor.s_off", "unavailable", friendly_name="Off Sensor")
            hass._states["sensor.s_unk"] = FakeState("sensor.s_unk", "unknown", friendly_name="Unk Sensor")
            store = SmartAlertsStore(hass)
            await store.async_load()
            store.settings["mute_all"] = False
            store.settings["startup_grace_secs"] = 0

            # 1) Legacy watch_offline flag auto-migrates into 'unavailable' condition on save
            off_cfg, _ = await store.async_upsert_alert({
                "id": "off_only",
                "name": "Offline",
                "entities": ["sensor.s_off", "sensor.s_unk"],
                "conditions": [],
                "watch_offline": True,
                "offline_mins": 10,
                "watch_unknown": False,
                "delay": "0s",
                "devices": ["notify.mobile_app_phone_ios"],
            })
            self.assertEqual(off_cfg["conditions"][0]["value_type"], "unavailable")
            self.assertEqual(off_cfg["conditions"][0]["threshold"], 10.0)
            self.assertFalse(off_cfg["watch_offline"])

            # 2) Direct 'unknown' condition with 10m grace -> ignores "unavailable"
            await store.async_upsert_alert({
                "id": "unk_only",
                "name": "Unknown",
                "entities": ["sensor.s_off", "sensor.s_unk"],
                "conditions": [{"attribute": "", "value_type": "unknown", "threshold": 10.0, "target_state": ""}],
                "delay": "0s",
            })

            # 3) Immediate offline condition (threshold=0) WITH 5m phone delay -> active immediately, push deferred
            hass._states["sensor.s_now"] = FakeState("sensor.s_now", "unavailable", friendly_name="Instant Off")
            await store.async_upsert_alert({
                "id": "off_delayed_push",
                "name": "Offline Delayed Push",
                "entities": ["sensor.s_now"],
                "conditions": [{"attribute": "", "value_type": "unavailable", "threshold": 0.0, "target_state": ""}],
                "delay": "5m",
                "devices": ["notify.mobile_app_phone_ios"],
            })

            engine = SmartAlertsEngine(hass, store)
            await engine.async_start()
            await asyncio.sleep(0)

            # off_delayed_push is immediately active on dashboard, but push waits for 5m delay (push_timer set, no push yet)
            est_now = engine.runtime["off_delayed_push"].entities["sensor.s_now"]
            self.assertTrue(est_now.active)
            self.assertTrue(est_now.offline_triggered)
            self.assertEqual(est_now.reason, "Unavailable / Offline")
            self.assertIsNotNone(est_now.push_timer)
            self.assertEqual(len(hass.service_calls), 0)

            # Backdate timers past 10m grace for off_only & unk_only
            for aid in ("off_only", "unk_only"):
                for est in engine.runtime[aid].entities.values():
                    if est.offline_since is not None:
                        est.offline_since -= 700
                    if est.unknown_since is not None:
                        est.unknown_since -= 700
            await engine.async_evaluate_all()

            rt_off = engine.runtime["off_only"]
            self.assertTrue(rt_off.entities["sensor.s_off"].active)
            self.assertTrue(rt_off.entities["sensor.s_off"].offline_triggered)
            self.assertFalse(rt_off.entities["sensor.s_unk"].active)

            rt_unk = engine.runtime["unk_only"]
            self.assertTrue(rt_unk.entities["sensor.s_unk"].active)
            self.assertTrue(rt_unk.entities["sensor.s_unk"].unknown_triggered)
            self.assertFalse(rt_unk.entities["sensor.s_off"].active)

            await engine.async_stop()
            if hass.tasks:
                await asyncio.gather(*hass.tasks, return_exceptions=True)

        asyncio.run(_run())

    def test_hidden_entities_filtered_attrs_and_disabled_devices(self):
        async def _run():
            hass = FakeHass()
            hass._states["climate.living"] = FakeState(
                "climate.living",
                "cool",
                current_temperature=26.4,
                hvac_action="cooling",
                friendly_name="Living AC",
                icon="mdi:air-conditioner",
                supported_features=9,
            )
            hass._states["sensor.hidden_diag"] = FakeState("sensor.hidden_diag", "ok", friendly_name="Hidden")
            reg_map = {
                "climate.living": types.SimpleNamespace(domain="climate", hidden_by=None),
                "sensor.hidden_diag": types.SimpleNamespace(domain="sensor", hidden_by="user"),
            }
            hass._ent_reg = types.SimpleNamespace(entities=reg_map, async_get=lambda eid: reg_map.get(eid))

            dev_map = {
                "d1": types.SimpleNamespace(id="d1", name="phone_ios", name_by_user=None, disabled_by=None, manufacturer="Apple", model="iPhone"),
                "d2": types.SimpleNamespace(id="d2", name="phone_android", name_by_user=None, disabled_by="user", manufacturer="Generic", model="Android Phone"),
            }
            hass._dev_reg = types.SimpleNamespace(devices=dev_map, async_get=lambda did: dev_map.get(did))

            devs = discover_notify_devices(hass)
            svcs = {d["service"] for d in devs}
            self.assertIn("notify.mobile_app_phone_ios", svcs)
            self.assertNotIn("notify.mobile_app_phone_android", svcs)

            store = SmartAlertsStore(hass)
            await store.async_load()
            engine = SmartAlertsEngine(hass, store)
            snap = engine.get_admin_snapshot()
            self.assertNotIn("labels", snap)
            ids = {e["id"]: e for e in snap["entities"]}
            self.assertNotIn("sensor.hidden_diag", ids)
            self.assertIn("current_temperature", ids["climate.living"]["attrs"])
            self.assertNotIn("friendly_name", ids["climate.living"]["attrs"])
            self.assertNotIn("supported_features", ids["climate.living"]["attrs"])

        asyncio.run(_run())

    def test_quiet_hours_and_platform_payloads(self):
        self.assertFalse(DEFAULT_SETTINGS["quiet_hours_enabled"])
        self.assertEqual(DEFAULT_SETTINGS["tap_url"], "/smart-alerts")
        self.assertTrue(is_in_quiet_hours(time(23, 30), "23:00", "07:30"))
        self.assertFalse(is_in_quiet_hours(time(12, 0), "23:00", "07:30"))

        ios = build_platform_payload("ios", "Resolved: Fridge Warm", "Fridge returned to normal at 1:30 PM.", "tag1", True, True, "")
        self.assertEqual(ios[2]["title"], "Resolved: Fridge Warm")  # Must NOT double-prefix Resolved:
        self.assertEqual(ios[2]["data"]["url"], "/smart-alerts")
        android = build_platform_payload("android", "Alert", "Body", "tag1", True, False, "")
        self.assertEqual(android[2]["data"]["clickAction"], "/smart-alerts")
        tv_res = build_platform_payload("tv", "Resolved: Fridge Warm", "OK", "tag1", False, True, "")
        self.assertIsNone(tv_res)

    def test_v2_storage_migration_and_explicit_id(self):
        async def _run():
            hass = FakeHass()
            st = _SmartAlertsStorage(hass, 2, "smart_alerts.data")
            migrated = await st._async_migrate_func(1, 1, {"alerts": [{"id": "old", "mode": "pool"}]})
            self.assertEqual(migrated["alerts"], [])
            self.assertFalse(migrated["settings"]["custom_templates_enabled"])
            self.assertEqual(migrated["settings"]["templates"], DEFAULT_TEMPLATES)

            store = SmartAlertsStore(hass)
            await store.async_load()
            clean, is_new = await store.async_upsert_alert({
                "id": "low_batteries",
                "name": "Low Battery",
                "entities": ["sensor.a"],
                "conditions": [],
                "watch_offline": True,
            })
            self.assertTrue(is_new)
            self.assertEqual(clean["id"], "low_batteries")
            self.assertEqual(clean["conditions"][0]["value_type"], "unavailable")
            self.assertEqual(clean["conditions"][0]["threshold"], 30.0)

            # Stored v2 alert with legacy watch_offline / watch_unknown auto-migrates on async_load()
            store._store._data = {
                "settings": dict(DEFAULT_SETTINGS),
                "alerts": [{
                    "id": "legacy_health",
                    "name": "Legacy",
                    "entities": ["sensor.a"],
                    "conditions": [],
                    "watch_offline": True,
                    "offline_mins": 15,
                    "watch_unknown": True,
                    "unknown_mins": 60,
                }],
                "runtime": {},
                "history": [],
            }
            await store.async_load()
            loaded_types = {c["value_type"]: c["threshold"] for c in store.alerts[0]["conditions"]}
            self.assertEqual(loaded_types, {"unavailable": 15.0, "unknown": 60.0})
            self.assertFalse(store.alerts[0]["watch_offline"])
            self.assertFalse(store.alerts[0]["watch_unknown"])

        asyncio.run(_run())

    def test_editing_active_rule_retriggers_push_and_grace_revalidation(self):
        async def _run():
            hass = FakeHass()
            hass._states["sensor.hallway_battery"] = FakeState(
                "sensor.hallway_battery", "17", unit_of_measurement="%", friendly_name="Hallway Battery"
            )
            hass._states["sensor.door_lock"] = FakeState(
                "sensor.door_lock", "unavailable", friendly_name="Door Lock"
            )

            store = SmartAlertsStore(hass)
            await store.async_load()
            store.settings["mute_all"] = False
            store.settings["startup_grace_secs"] = 0

            cfg, _ = await store.async_upsert_alert({
                "id": "low_batteries",
                "name": "Low Battery",
                "entities": ["sensor.hallway_battery"],
                "conditions": [{"attribute": "", "value_type": "numeric_below", "threshold": 20.0, "target_state": ""}],
                "hysteresis": 3.0,
                "delay": "0s",
                "repeat": "off",
                "send_resolved": True,
                "devices": ["notify.mobile_app_phone_ios"],
            })
            off_cfg, _ = await store.async_upsert_alert({
                "id": "offline_sensors",
                "name": "Offline",
                "entities": ["sensor.door_lock"],
                "conditions": [{"attribute": "", "value_type": "unavailable", "threshold": 30.0, "target_state": ""}],
                "devices": [],
            })

            engine = SmartAlertsEngine(hass, store)
            await engine.async_start()
            await asyncio.sleep(0)

            est = engine.runtime["low_batteries"].entities["sensor.hallway_battery"]
            self.assertTrue(est.active)
            self.assertTrue(est.push_sent)
            self.assertEqual(hass.service_calls[-1][1], "mobile_app_phone_ios")

            # 1) Edit while active (change device to phone_android & hysteresis to 1): must re-trigger push cleanly
            edited = dict(cfg)
            edited["devices"] = ["notify.mobile_app_phone_android"]
            edited["hysteresis"] = 1.0
            await engine.async_save_alert(edited)
            await asyncio.sleep(0)
            self.assertTrue(est.active)
            self.assertTrue(est.push_sent)
            self.assertEqual(hass.service_calls[-1][1], "mobile_app_phone_android")

            # 2) Edit threshold 20 -> 15: must clear immediately AND send resolved to phone_android
            edited2 = dict(edited)
            edited2["conditions"] = [{"attribute": "", "value_type": "numeric_below", "threshold": 15.0, "target_state": ""}]
            await engine.async_save_alert(edited2)
            self.assertFalse(est.active)
            self.assertEqual(hass.service_calls[-1][1], "mobile_app_phone_android")
            self.assertEqual(hass.service_calls[-1][2]["title"], "Resolved: Low Battery")

            # 3) Grace-time revalidation on an already-offline sensor (15m elapsed)
            off_est = engine.runtime["offline_sensors"].entities["sensor.door_lock"]
            self.assertFalse(off_est.active)
            off_est.offline_since -= 900  # 15 minutes ago

            off_10 = dict(off_cfg)
            off_10["conditions"] = [{"attribute": "", "value_type": "unavailable", "threshold": 10.0, "target_state": ""}]
            await engine.async_save_alert(off_10)
            self.assertTrue(off_est.active)
            self.assertEqual(off_est.reason, "Unreachable > 10m")

            off_30 = dict(off_cfg)
            off_30["conditions"] = [{"attribute": "", "value_type": "unavailable", "threshold": 30.0, "target_state": ""}]
            await engine.async_save_alert(off_30)
            self.assertFalse(off_est.active)

            await engine.async_stop()
            if hass.tasks:
                await asyncio.gather(*hass.tasks, return_exceptions=True)

        asyncio.run(_run())

    def test_active_schedule_window_and_engine_lifecycle(self):
        # 1) Pure window checks: disabled, same-day, empty days, full-day, and overnight wrap
        self.assertTrue(is_in_active_schedule({"schedule_enabled": False}, datetime(2026, 12, 14, 3, 0, tzinfo=timezone.utc)))

        same_day = {
            "schedule_enabled": True,
            "schedule_days": ["mon", "wed"],
            "schedule_start": "08:00",
            "schedule_end": "22:00",
        }
        # 2026-12-14 is Monday, 2026-12-15 is Tuesday
        self.assertFalse(is_in_active_schedule(same_day, datetime(2026, 12, 14, 7, 59, tzinfo=timezone.utc)))
        self.assertTrue(is_in_active_schedule(same_day, datetime(2026, 12, 14, 8, 0, tzinfo=timezone.utc)))
        self.assertTrue(is_in_active_schedule(same_day, datetime(2026, 12, 14, 21, 59, tzinfo=timezone.utc)))
        self.assertFalse(is_in_active_schedule(same_day, datetime(2026, 12, 14, 22, 0, tzinfo=timezone.utc)))
        self.assertFalse(is_in_active_schedule(same_day, datetime(2026, 12, 15, 12, 0, tzinfo=timezone.utc)))

        self.assertFalse(
            is_in_active_schedule(
                {"schedule_enabled": True, "schedule_days": [], "schedule_start": "08:00", "schedule_end": "22:00"},
                datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc),
            )
        )

        full_day = {
            "schedule_enabled": True,
            "schedule_days": ["sat", "sun"],
            "schedule_start": "00:00",
            "schedule_end": "00:00",
        }
        # 2026-12-19 is Saturday
        self.assertTrue(is_in_active_schedule(full_day, datetime(2026, 12, 19, 15, 0, tzinfo=timezone.utc)))
        self.assertFalse(is_in_active_schedule(full_day, datetime(2026, 12, 14, 15, 0, tzinfo=timezone.utc)))

        overnight = {
            "schedule_enabled": True,
            "schedule_days": ["fri"],
            "schedule_start": "22:00",
            "schedule_end": "07:00",
        }
        # 2026-12-18 is Friday, 2026-12-19 is Saturday
        self.assertTrue(is_in_active_schedule(overnight, datetime(2026, 12, 18, 23, 30, tzinfo=timezone.utc)))
        self.assertTrue(is_in_active_schedule(overnight, datetime(2026, 12, 19, 2, 0, tzinfo=timezone.utc)))
        self.assertFalse(is_in_active_schedule(overnight, datetime(2026, 12, 18, 2, 0, tzinfo=timezone.utc)))
        self.assertFalse(is_in_active_schedule(overnight, datetime(2026, 12, 19, 23, 30, tzinfo=timezone.utc)))
        self.assertFalse(is_in_active_schedule(overnight, datetime(2026, 12, 19, 7, 0, tzinfo=timezone.utc)))

        # 2) End-to-end engine lifecycle across schedule entry and exit
        async def _run():
            dt_mod = sys.modules["homeassistant.util.dt"]
            orig_utcnow = dt_mod.utcnow
            cur_now = [datetime(2026, 12, 14, 7, 30, tzinfo=timezone.utc)]  # Monday 07:30 (outside 08:00-22:00)
            dt_mod.utcnow = lambda: cur_now[0]
            try:
                hass = FakeHass()
                hass._states["binary_sensor.back_door"] = FakeState(
                    "binary_sensor.back_door", "on", friendly_name="Back Door"
                )
                store = SmartAlertsStore(hass)
                await store.async_load()
                store.settings["mute_all"] = False
                store.settings["startup_grace_secs"] = 0

                await store.async_upsert_alert({
                    "id": "door_schedule",
                    "name": "Door Open",
                    "entities": ["binary_sensor.back_door"],
                    "conditions": [{"attribute": "", "value_type": "binary_on", "threshold": 0.0, "target_state": ""}],
                    "schedule_enabled": True,
                    "schedule_days": ["mon"],
                    "schedule_start": "08:00",
                    "schedule_end": "22:00",
                    "delay": "0s",
                    "repeat": "off",
                    "send_resolved": True,
                    "devices": ["notify.mobile_app_phone_ios"],
                })

                engine = SmartAlertsEngine(hass, store)
                await engine.async_start()
                await asyncio.sleep(0)

                est = engine.runtime["door_schedule"].entities["binary_sensor.back_door"]
                self.assertFalse(est.active)
                self.assertEqual(est.reading, "Outside schedule")
                self.assertEqual(len(hass.service_calls), 0)
                snap_out = engine.get_admin_snapshot()
                self.assertFalse(snap_out["alerts"][0]["runtime"]["in_schedule"])

                # Enter schedule (Monday 09:00): activates and sends 1 push
                cur_now[0] = datetime(2026, 12, 14, 9, 0, tzinfo=timezone.utc)
                await engine.async_evaluate_all()
                await asyncio.sleep(0)
                self.assertTrue(est.active)
                self.assertTrue(est.push_sent)
                self.assertEqual(len(hass.service_calls), 1)
                self.assertTrue(engine.get_admin_snapshot()["alerts"][0]["runtime"]["in_schedule"])

                # Exit schedule while sensor is still ON (Monday 22:05): clears silently WITHOUT sending false Resolved push
                cur_now[0] = datetime(2026, 12, 14, 22, 5, tzinfo=timezone.utc)
                await engine.async_evaluate_all()
                await asyncio.sleep(0)
                self.assertFalse(est.active)
                self.assertEqual(est.reading, "Outside schedule")
                self.assertEqual(len(hass.service_calls), 1)

                await engine.async_stop()
                if hass.tasks:
                    await asyncio.gather(*hass.tasks, return_exceptions=True)
            finally:
                dt_mod.utcnow = orig_utcnow

        asyncio.run(_run())

    def test_alert_history_recording_cap_persistence_and_clear(self):
        self.assertEqual(DEFAULT_SETTINGS["max_history"], 50)

        async def _run():
            hass = FakeHass()
            hass._states["sensor.startup_temp"] = FakeState(
                "sensor.startup_temp", "35", unit_of_measurement="°C", friendly_name="Startup Sensor"
            )
            hass._states["sensor.fridge_temp"] = FakeState(
                "sensor.fridge_temp", "4.0", unit_of_measurement="°C", friendly_name="Kitchen Fridge"
            )
            store = SmartAlertsStore(hass)
            await store.async_load()
            store.settings["mute_all"] = False
            store.settings["startup_grace_secs"] = 0

            await store.async_upsert_alert({
                "id": "startup_alert",
                "name": "Startup Alert",
                "entities": ["sensor.startup_temp"],
                "conditions": [{"attribute": "", "value_type": "numeric_above", "threshold": 30.0, "target_state": ""}],
                "delay": "0s",
                "repeat": "off",
                "devices": [],
            })
            await store.async_upsert_alert({
                "id": "fridge_warm",
                "name": "Fridge Warm",
                "entities": ["sensor.fridge_temp"],
                "conditions": [{"attribute": "", "value_type": "numeric_above", "threshold": 8.0, "target_state": ""}],
                "hysteresis": 0.5,
                "delay": "0s",
                "repeat": "off",
                "send_resolved": True,
                "devices": ["notify.mobile_app_phone_ios"],
            })

            engine = SmartAlertsEngine(hass, store)
            await engine.async_start()
            await asyncio.sleep(0)

            # Startup firing must NOT emit spurious startup history records
            self.assertEqual(len(store.history), 0)

            # Runtime trigger -> delivery summary updates -> ack -> snooze -> resolve
            hass._states["sensor.fridge_temp"] = FakeState(
                "sensor.fridge_temp", "10.5", unit_of_measurement="°C", friendly_name="Kitchen Fridge"
            )
            await engine._async_evaluate_for_entity("sensor.fridge_temp")
            await asyncio.sleep(0)
            self.assertEqual(len(store.history), 1)
            self.assertEqual(store.history[0]["event_type"], "triggered")
            self.assertIn("Notified 1 device", store.history[0]["delivery"])

            await engine.async_ack("fridge_warm", True, entity_id="sensor.fridge_temp")
            await engine.async_snooze("fridge_warm", 120, entity_id="sensor.fridge_temp")

            hass._states["sensor.fridge_temp"] = FakeState(
                "sensor.fridge_temp", "4.2", unit_of_measurement="°C", friendly_name="Kitchen Fridge"
            )
            await engine._async_evaluate_for_entity("sensor.fridge_temp")
            await asyncio.sleep(0)

            types_desc = [e["event_type"] for e in store.history]
            self.assertEqual(types_desc, ["resolved", "snoozed", "acked", "triggered"])
            self.assertTrue(store.history[0]["duration"])
            self.assertIn("Resolved push sent", store.history[0]["delivery"])

            snap = engine.get_admin_snapshot()
            self.assertEqual(len(snap["history"]), 4)
            self.assertEqual(snap["history"][0]["day_group"], "Today")
            self.assertTrue(snap["history"][0]["time"])
            self.assertTrue(snap["history"][0]["ago"])

            # Lowering max_history trims existing list immediately and caps future entries
            await engine.async_update_settings({"max_history": 2})
            self.assertEqual(len(store.history), 2)
            self.assertEqual([e["event_type"] for e in store.history], ["resolved", "snoozed"])

            hass._states["sensor.fridge_temp"] = FakeState(
                "sensor.fridge_temp", "11.0", unit_of_measurement="°C", friendly_name="Kitchen Fridge"
            )
            await engine._async_evaluate_for_entity("sensor.fridge_temp")
            await asyncio.sleep(0)
            self.assertEqual(len(store.history), 2)
            self.assertEqual([e["event_type"] for e in store.history], ["triggered", "resolved"])

            await engine.async_clear_history()
            self.assertEqual(store.history, [])

            await engine.async_stop()
            if hass.tasks:
                await asyncio.gather(*hass.tasks, return_exceptions=True)

        asyncio.run(_run())


if __name__ == "__main__":
    unittest.main()
