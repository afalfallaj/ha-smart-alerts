"""Core Smart Alerts v2 evaluation engine: unified multi-sensor rules, Option B attributes, per-sensor lifecycle & templates."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
import logging
import re
from typing import Any, Callable
import uuid

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.util import dt as dt_util

from .const import (
    DEFAULT_TEMPLATES,
    DOMAIN,
    SIGNAL_ALERT_ADDED,
    SIGNAL_ALERT_REMOVED,
    SIGNAL_STATE_UPDATED,
    VALUE_TYPE_BINARY_OFF,
    VALUE_TYPE_BINARY_ON,
    VALUE_TYPE_EXACT_STATE,
    VALUE_TYPE_NUMERIC_ABOVE,
    VALUE_TYPE_NUMERIC_BELOW,
    VALUE_TYPE_UNAVAILABLE,
    VALUE_TYPE_UNKNOWN,
    WEEKDAY_KEYS,
    parse_delay_seconds,
)
from .dispatcher import _parse_hhmm, async_dispatch_notifications, discover_notify_devices, is_in_quiet_hours
from .store import SmartAlertsStore, runtime_key, slugify_alert_id

_LOGGER = logging.getLogger(__name__)

OFFLINE_STATES = {"unavailable", ""}
UNKNOWN_STATES = {"unknown"}
UNAVAILABLE_STATES = OFFLINE_STATES | UNKNOWN_STATES

IGNORED_META_ATTRS = {
    "friendly_name",
    "icon",
    "entity_picture",
    "supported_features",
    "attribution",
    "device_class",
    "state_class",
    "unit_of_measurement",
    "options",
    "assumed_state",
    "editable",
    "id",
    "restored",
    "hvac_modes",
    "fan_modes",
    "swing_modes",
    "preset_modes",
    "supported_color_modes",
    "effect_list",
}

_VAR_RE = re.compile(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}")


def _try_float(raw: Any) -> float | None:
    if raw is None or str(raw).strip().lower() in UNAVAILABLE_STATES:
        return None
    try:
        return float(raw)
    except (ValueError, TypeError):
        return None


def format_since(since: datetime | None, now: datetime | None = None) -> str:
    """Format human-readable duration since trigger time (for live dashboard UI)."""
    if since is None:
        return ""
    ref = now or dt_util.utcnow()
    mins = max(0, int((ref - since).total_seconds() // 60))
    if mins < 1:
        return "just now"
    if mins < 60:
        return f"since {mins}m ago"
    if mins < 1440:
        return f"since {mins // 60}h ago"
    return f"since {mins // 1440}d ago"


def format_ago(dt_val: datetime | None, now: datetime | None = None) -> str:
    """Format short relative time (e.g. 'just now', '12m ago', '2h ago')."""
    if dt_val is None:
        return ""
    ref = now or dt_util.utcnow()
    mins = max(0, int((ref - dt_val).total_seconds() // 60))
    if mins < 1:
        return "just now"
    if mins < 60:
        return f"{mins}m ago"
    if mins < 1440:
        return f"{mins // 60}h ago"
    return f"{mins // 1440}d ago"


def format_duration(start_dt: datetime | None, end_dt: datetime | None = None) -> str:
    """Format elapsed active duration (e.g. '4m active', '1h 12m active')."""
    if start_dt is None:
        return ""
    ref = end_dt or dt_util.utcnow()
    mins = max(0, int((ref - start_dt).total_seconds() // 60))
    if mins < 1:
        return "<1m active"
    if mins < 60:
        return f"{mins}m active"
    hours, rem_m = divmod(mins, 60)
    if hours < 24:
        return f"{hours}h {rem_m}m active" if rem_m else f"{hours}h active"
    days, rem_h = divmod(hours, 24)
    return f"{days}d {rem_h}h active" if rem_h else f"{days}d active"


def format_day_group(dt_val: datetime | None, now: datetime | None = None) -> str:
    """Group date label as Today, Yesterday, or formatted local date."""
    if dt_val is None:
        return ""
    local_dt = dt_util.as_local(dt_val)
    local_now = dt_util.as_local(now or dt_util.utcnow())
    delta_days = (local_now.date() - local_dt.date()).days
    if delta_days == 0:
        return "Today"
    if delta_days == 1:
        return "Yesterday"
    return format_local_date(dt_val)


def is_in_active_schedule(cfg: dict[str, Any], now_utc: datetime | None = None) -> bool:
    """Return True if alert schedule is disabled or current local day/time is inside window."""
    if not cfg.get("schedule_enabled", False):
        return True
    days = {str(d).lower() for d in (cfg.get("schedule_days") or []) if str(d).lower() in WEEKDAY_KEYS}
    if not days:
        return False

    local_dt = dt_util.as_local(now_utc or dt_util.utcnow())
    today_key = WEEKDAY_KEYS[local_dt.weekday()]
    yesterday_key = WEEKDAY_KEYS[(local_dt.weekday() - 1) % 7]

    start = _parse_hhmm(cfg.get("schedule_start"))
    end = _parse_hhmm(cfg.get("schedule_end"))
    if start is None or end is None or start == end:
        return today_key in days

    cur_t = local_dt.time()
    if start < end:
        return today_key in days and start <= cur_t < end
    # Overnight range (e.g. 22:00 -> 07:00): after midnight belongs to the day the window started.
    if cur_t >= start:
        return today_key in days
    if cur_t < end:
        return yesterday_key in days
    return False


def format_clock_time(dt_val: datetime | None) -> str:
    """Format exact local clock time (e.g. '9:30 AM')."""
    if dt_val is None:
        return ""
    local_dt = dt_util.as_local(dt_val)
    return local_dt.strftime("%I:%M %p").lstrip("0")


def format_local_date(dt_val: datetime | None) -> str:
    """Format local calendar date (e.g. 'Jan 15, 2026')."""
    if dt_val is None:
        return ""
    local_dt = dt_util.as_local(dt_val)
    return f"{local_dt.strftime('%b')} {local_dt.day}, {local_dt.year}"


def render_notification_template(template_str: str | None, ctx: dict[str, str], fallback: str) -> str:
    """Render one of the 7 supported notification variables with guaranteed fallback."""
    def _sub(raw_tpl: str) -> str:
        return _VAR_RE.sub(lambda m: ctx.get(m.group(1), m.group(0)), raw_tpl).strip()

    tpl = str(template_str or "").strip()
    if tpl:
        rendered = _sub(tpl)
        if rendered:
            return rendered
    return _sub(fallback)


def _infer_attr_unit(attr_name: str, attrs: dict[str, Any] | None = None) -> str:
    low = attr_name.lower()
    if "temp" in low:
        return str((attrs or {}).get("unit_of_measurement") or "°C")
    if "battery" in low or "humidity" in low:
        return "%"
    return ""


def extract_entity_field(
    state_str: str | None,
    attrs: dict[str, Any] | None,
    attribute: str = "",
) -> tuple[bool, str | None, str]:
    """Extract main state or optional attribute value + inferred unit.

    Returns (is_present, raw_string_or_none, unit).
    Entities lacking the requested attribute return (False, None, "") so callers safely skip.
    """
    attrs = attrs or {}
    attr = (attribute or "").strip()
    if not attr:
        return (True, state_str, str(attrs.get("unit_of_measurement") or ""))
    if attr not in attrs or attrs[attr] is None:
        return (False, None, "")
    val = attrs[attr]
    if isinstance(val, bool):
        raw = "on" if val else "off"
    else:
        raw = str(val)
    return (True, raw, _infer_attr_unit(attr, attrs))


def evaluate_condition(
    cond: dict[str, Any],
    state_str: str | None,
    attrs: dict[str, Any] | None,
    *,
    hysteresis: float = 0.0,
    was_on: bool = False,
) -> tuple[bool, str, str]:
    """Evaluate a single condition against an entity's main state or attribute cleanly.

    Returns (triggered, reading, reason). Incompatible/missing attributes safely return triggered=False.
    """
    attr = str(cond.get("attribute") or "").strip()
    vtype = str(cond.get("value_type") or VALUE_TYPE_NUMERIC_ABOVE)
    present, raw_val, unit = extract_entity_field(state_str, attrs, attr)
    if not present:
        return (False, "", "")

    if raw_val is None or str(raw_val).strip().lower() in OFFLINE_STATES:
        low_s = "" if raw_val is None else str(raw_val).strip().lower()
        if vtype == VALUE_TYPE_EXACT_STATE:
            raw_target = str(cond.get("target_state") or "").strip()
            targets = [t.strip().lower() for t in raw_target.split(",") if t.strip()]
            if low_s and low_s in targets:
                return (True, "Unavailable", f'{attr + " " if attr else ""}Matches "{raw_target}"')
        return (False, "Unavailable", "")

    raw_s = str(raw_val).strip()
    low_s = raw_s.lower()

    if low_s in UNKNOWN_STATES:
        if vtype == VALUE_TYPE_EXACT_STATE:
            raw_target = str(cond.get("target_state") or "").strip()
            targets = [t.strip().lower() for t in raw_target.split(",") if t.strip()]
            if "unknown" in targets:
                return (True, "Unknown", f'{attr + " " if attr else ""}Matches "{raw_target}"')
        return (False, "Unknown", "")

    if vtype in (VALUE_TYPE_NUMERIC_ABOVE, VALUE_TYPE_NUMERIC_BELOW):
        val = _try_float(raw_s)
        if val is None:
            return (False, raw_s, "")  # Heterogeneous safety: skip non-numeric entities cleanly
        thr = float(cond.get("threshold", 0) or 0)
        hyst = max(0.0, float(hysteresis or 0))
        reading = f"{val:g}{unit}"
        prefix = f"{attr} " if attr else ""
        if vtype == VALUE_TYPE_NUMERIC_ABOVE:
            cutoff = thr - hyst if was_on else thr
            return (val > cutoff, reading, f"{prefix}Above {thr:g}{unit}")
        cutoff = thr + hyst if was_on else thr
        return (val < cutoff, reading, f"{prefix}Below {thr:g}{unit}")

    prefix = f"{attr} " if attr else ""
    if vtype == VALUE_TYPE_BINARY_ON:
        return (low_s == "on", raw_s.upper() if not attr else raw_s, f"{prefix}State is ON")

    if vtype == VALUE_TYPE_BINARY_OFF:
        return (low_s == "off", raw_s.upper() if not attr else raw_s, f"{prefix}State is OFF")

    if vtype == VALUE_TYPE_EXACT_STATE:
        raw_target = str(cond.get("target_state") or "").strip()
        targets = [t.strip().lower() for t in raw_target.split(",") if t.strip()]
        if targets and low_s in targets:
            return (True, raw_s, f'{prefix}Matches "{raw_target}"')
        return (False, raw_s, "")

    return (False, raw_s, "")


def evaluate_entity_conditions(
    cfg: dict[str, Any],
    state_str: str | None,
    attrs: dict[str, Any] | None,
    prev_cond_active: dict[int, bool] | None = None,
) -> tuple[bool, bool, bool, str, str, dict[int, bool]]:
    """Evaluate all OR conditions on one entity with per-condition hysteresis.

    Returns (triggered, is_offline, is_unknown, reading, reason, new_cond_active).
    Supports 0 conditions (health-only rules watching Offline / Unknown).
    """
    low_main = "" if state_str is None else str(state_str).strip().lower()
    is_offline = state_str is None or low_main in OFFLINE_STATES
    is_unknown = state_str is not None and low_main in UNKNOWN_STATES

    conds = [c for c in (cfg.get("conditions") or []) if isinstance(c, dict)]
    if not conds:
        rd = "Unavailable" if is_offline else ("Unknown" if is_unknown else (str(state_str).strip() or "Normal"))
        return (False, is_offline, is_unknown, rd, "", {})

    prev_map = prev_cond_active or {}
    new_active: dict[int, bool] = {}
    matched_reasons: list[str] = []
    matched_reading = ""
    fallback_reading = ""
    hyst = max(0.0, float(cfg.get("hysteresis", 0) or 0))

    for idx, cond in enumerate(conds):
        if str(cond.get("value_type") or "") in (VALUE_TYPE_UNAVAILABLE, VALUE_TYPE_UNKNOWN):
            new_active[idx] = False
            continue
        trig, rd, rsn = evaluate_condition(
            cond,
            state_str,
            attrs,
            hysteresis=hyst,
            was_on=bool(prev_map.get(idx, False)),
        )
        new_active[idx] = bool(trig)
        if rd and not fallback_reading:
            fallback_reading = rd
        if trig:
            if rd and not matched_reading:
                matched_reading = rd
            if rsn and rsn not in matched_reasons:
                matched_reasons.append(rsn)

    if matched_reasons:
        return (True, is_offline, is_unknown, matched_reading or fallback_reading or "Triggered", " · ".join(matched_reasons), new_active)

    if is_offline:
        return (False, True, False, "Unavailable", "Sensor unreachable", new_active)
    if is_unknown:
        return (False, False, True, "Unknown", "State unknown", new_active)
    return (False, False, False, fallback_reading or str(state_str or "Normal"), "", new_active)


@dataclass
class EntityAlertState:
    """Independent runtime state for a single entity watched by an alert rule."""

    active: bool = False
    offline_triggered: bool = False
    unknown_triggered: bool = False
    active_since: datetime | None = None
    reading: str = "Normal"
    reason: str = ""
    cond_active: dict[int, bool] = field(default_factory=dict)
    offline_since: float | None = None
    unknown_since: float | None = None
    push_sent: bool = False
    acked: bool = False
    snoozed_until: datetime | None = None
    last_history_id: str | None = None
    push_timer: Callable[[], None] | None = None
    repeat_timer: Callable[[], None] | None = None


@dataclass
class AlertRuntimeState:
    """Per-alert container holding independent EntityAlertState entries."""

    entities: dict[str, EntityAlertState] = field(default_factory=dict)

    @property
    def any_active(self) -> bool:
        return any(est.active for est in self.entities.values())


class SmartAlertsEngine:
    """Evaluates unified alerts per-entity, manages independent timers, and renders global templates."""

    def __init__(self, hass: HomeAssistant, store: SmartAlertsStore) -> None:
        self.hass = hass
        self.store = store
        self.runtime: dict[str, AlertRuntimeState] = {}
        self._unsub_state: Callable[[], None] | None = None
        self._unsub_tick: Callable[[], None] | None = None
        self._started_at: float = 0.0

    async def async_start(self) -> None:
        """Initialize per-entity runtime entries, restore ack/snooze, bind listeners, and evaluate."""
        self._started_at = dt_util.utcnow().timestamp()
        for cfg in self.store.alerts:
            self._init_alert_runtime(cfg)

        self._unsub_tick = async_track_time_interval(self.hass, self._handle_periodic_tick, timedelta(minutes=1))
        self._rebind_state_listener()
        await self.async_evaluate_all(is_startup=True)

    async def async_stop(self) -> None:
        """Cancel all entity timers and event listeners cleanly."""
        if self._unsub_state:
            self._unsub_state()
            self._unsub_state = None
        if self._unsub_tick:
            self._unsub_tick()
            self._unsub_tick = None
        for rt in self.runtime.values():
            for est in rt.entities.values():
                self._cancel_entity_timers(est)

    def _init_entity_state(self, alert_id: str, entity_id: str) -> EntityAlertState:
        saved = self.store.runtime.get(runtime_key(alert_id, entity_id), {})
        snooze_dt = dt_util.parse_datetime(saved["snoozed_until"]) if saved.get("snoozed_until") else None
        if snooze_dt and snooze_dt <= dt_util.utcnow():
            snooze_dt = None
        return EntityAlertState(acked=bool(saved.get("acked", False)), snoozed_until=snooze_dt)

    def _init_alert_runtime(self, cfg: dict[str, Any]) -> AlertRuntimeState:
        aid = cfg["id"]
        rt = AlertRuntimeState()
        for eid in cfg.get("entities") or []:
            rt.entities[eid] = self._init_entity_state(aid, eid)
        self.runtime[aid] = rt
        return rt

    @staticmethod
    def _cancel_entity_timers(est: EntityAlertState) -> None:
        if est.push_timer:
            est.push_timer()
            est.push_timer = None
        if est.repeat_timer:
            est.repeat_timer()
            est.repeat_timer = None

    def _watched_entity_ids(self) -> list[str]:
        watched: set[str] = set()
        for cfg in self.store.alerts:
            if cfg.get("enabled", True):
                watched.update(cfg.get("entities") or [])
        return sorted(watched)

    def _rebind_state_listener(self) -> None:
        if self._unsub_state:
            self._unsub_state()
            self._unsub_state = None
        watched = self._watched_entity_ids()
        if watched:
            self._unsub_state = async_track_state_change_event(self.hass, watched, self._handle_state_change)

    @callback
    def _handle_state_change(self, event: Event) -> None:
        eid = event.data.get("entity_id")
        if eid:
            self.hass.async_create_task(self._async_evaluate_for_entity(eid))

    @callback
    def _handle_periodic_tick(self, _now: datetime) -> None:
        self.hass.async_create_task(self._async_periodic_check())

    async def _async_periodic_check(self) -> None:
        now = dt_util.utcnow()
        changed = False
        for cfg in self.store.alerts:
            aid = cfg["id"]
            rt = self.runtime.get(aid)
            if not rt:
                continue
            for eid, est in rt.entities.items():
                if est.snoozed_until and est.snoozed_until <= now:
                    est.snoozed_until = None
                    await self.store.async_set_runtime(runtime_key(aid, eid), snoozed_until=None)
                    changed = True
        await self.async_evaluate_all()
        if changed:
            async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)

    async def _async_evaluate_for_entity(self, entity_id: str) -> None:
        updated = False
        now = dt_util.utcnow()
        now_ts = now.timestamp()
        for cfg in self.store.alerts:
            if not cfg.get("enabled", True):
                continue
            if entity_id in (cfg.get("entities") or []):
                rt = self.runtime.get(cfg["id"]) or self._init_alert_runtime(cfg)
                est = rt.entities.get(entity_id)
                if est is None:
                    est = self._init_entity_state(cfg["id"], entity_id)
                    rt.entities[entity_id] = est
                await self._async_evaluate_entity(cfg, est, entity_id, now, now_ts, is_startup=False)
                updated = True
        if updated:
            async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)

    async def async_evaluate_all(self, *, is_startup: bool = False) -> None:
        """Evaluate every configured alert rule across all watched entities."""
        for cfg in self.store.alerts:
            await self._async_evaluate_alert(cfg, is_startup=is_startup)
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)

    async def _async_evaluate_alert(
        self,
        cfg: dict[str, Any],
        *,
        is_startup: bool = False,
        is_rule_save: bool = False,
    ) -> None:
        aid = cfg["id"]
        rt = self.runtime.get(aid) or self._init_alert_runtime(cfg)
        now = dt_util.utcnow()
        now_ts = now.timestamp()
        target_eids = list(cfg.get("entities") or [])
        target_set = set(target_eids)

        # Prune entities removed from this alert rule
        for stale_eid in [e for e in rt.entities if e not in target_set]:
            stale_est = rt.entities.pop(stale_eid)
            self._cancel_entity_timers(stale_est)
            self.store.runtime.pop(runtime_key(aid, stale_eid), None)

        if not cfg.get("enabled", True):
            for eid, est in rt.entities.items():
                await self._transition_entity_clear(cfg, eid, est)
                est.reading = "Disabled"
                est.reason = ""
                est.offline_since = None
                est.unknown_since = None
                est.cond_active.clear()
            return

        for eid in target_eids:
            est = rt.entities.get(eid)
            if est is None:
                est = self._init_entity_state(aid, eid)
                rt.entities[eid] = est
            await self._async_evaluate_entity(
                cfg, est, eid, now, now_ts, is_startup=is_startup, is_rule_save=is_rule_save
            )

    async def _async_evaluate_entity(
        self,
        cfg: dict[str, Any],
        est: EntityAlertState,
        eid: str,
        now: datetime,
        now_ts: float,
        *,
        is_startup: bool,
        is_rule_save: bool = False,
    ) -> None:
        aid = cfg["id"]
        if not is_in_active_schedule(cfg, now):
            if est.active or est.push_timer or est.repeat_timer:
                await self._transition_entity_clear(cfg, eid, est, send_resolved=False)
            else:
                est.cond_active.clear()
            est.reading = "Outside schedule"
            est.reason = ""
            est.offline_since = None
            est.unknown_since = None
            return

        st_obj = self.hass.states.get(eid)
        st_val = st_obj.state if st_obj else None
        attrs = dict(st_obj.attributes) if st_obj else {}

        triggered, is_offline, is_unknown, reading, reason, new_cond_active = evaluate_entity_conditions(
            cfg, st_val, attrs, prev_cond_active=est.cond_active
        )
        est.cond_active = new_cond_active

        conds = [c for c in (cfg.get("conditions") or []) if isinstance(c, dict)]
        off_conds = [c for c in conds if str(c.get("value_type") or "") == VALUE_TYPE_UNAVAILABLE]
        unk_conds = [c for c in conds if str(c.get("value_type") or "") == VALUE_TYPE_UNKNOWN]
        off_mins = (
            min(max(0, int(float(c.get("threshold") or 0))) for c in off_conds)
            if off_conds
            else (max(0, int(cfg.get("offline_mins") or 30)) if cfg.get("watch_offline") else None)
        )
        unk_mins = (
            min(max(0, int(float(c.get("threshold") or 0))) for c in unk_conds)
            if unk_conds
            else (max(0, int(cfg.get("unknown_mins") or 30)) if cfg.get("watch_unknown") else None)
        )

        new_active = False
        offline_hit = False
        unknown_hit = False

        if triggered:
            est.offline_since = None
            est.unknown_since = None
            new_active = True
        elif is_offline and off_mins is not None:
            est.unknown_since = None
            if off_mins == 0:
                new_active = True
                offline_hit = True
                reading = "Offline"
                reason = "Unavailable / Offline"
            else:
                if est.offline_since is None:
                    est.offline_since = now_ts
                if (now_ts - est.offline_since) >= off_mins * 60:
                    new_active = True
                    offline_hit = True
                    reading = "Offline"
                    reason = f"Unreachable > {off_mins}m"
        elif is_unknown and unk_mins is not None:
            est.offline_since = None
            if unk_mins == 0:
                new_active = True
                unknown_hit = True
                reading = "Unknown"
                reason = "State is Unknown"
            else:
                if est.unknown_since is None:
                    est.unknown_since = now_ts
                if (now_ts - est.unknown_since) >= unk_mins * 60:
                    new_active = True
                    unknown_hit = True
                    reading = "Unknown"
                    reason = f"Unknown > {unk_mins}m"
        else:
            est.offline_since = None
            est.unknown_since = None

        est.reading = reading
        est.reason = reason
        est.offline_triggered = offline_hit
        est.unknown_triggered = unknown_hit

        if new_active and not est.active:
            est.active = True
            est.active_since = now
            est.acked = False
            await self.store.async_set_runtime(runtime_key(aid, eid), acked=False)
            if not is_startup:
                devs = cfg.get("devices") or []
                init_delivery = "Dashboard only" if not devs else "Pending push"
                est.last_history_id = await self._record_history(
                    alert_id=aid,
                    alert_name=cfg["name"],
                    entity_id=eid,
                    sensor=self._friendly_name(eid),
                    event_type="triggered",
                    urgent=bool(cfg.get("urgent", False)),
                    reading=reading,
                    reason=reason,
                    delivery=init_delivery,
                    timestamp=now,
                )
            self._schedule_push(
                cfg,
                eid,
                est,
                now_ts=now_ts,
                is_startup=is_startup,
                skip_delay=False,
            )
        elif new_active and est.active and is_rule_save:
            est.push_sent = False
            est.acked = False
            await self.store.async_set_runtime(runtime_key(aid, eid), acked=False)
            self._schedule_push(
                cfg,
                eid,
                est,
                now_ts=now_ts,
                is_startup=False,
                skip_delay=False,
            )
        elif not new_active and est.active:
            await self._transition_entity_clear(cfg, eid, est)

    async def _record_history(
        self,
        *,
        alert_id: str,
        alert_name: str,
        entity_id: str,
        sensor: str,
        event_type: str,
        urgent: bool,
        reading: str,
        reason: str,
        duration: str = "",
        delivery: str = "",
        timestamp: datetime | None = None,
    ) -> str:
        ev_id = f"ev_{uuid.uuid4().hex[:12]}"
        ts = (timestamp or dt_util.utcnow()).isoformat()
        await self.store.async_append_history({
            "id": ev_id,
            "timestamp": ts,
            "alert_id": alert_id,
            "alert_name": alert_name,
            "entity_id": entity_id,
            "sensor": sensor,
            "event_type": event_type,
            "urgent": bool(urgent),
            "reading": str(reading or ""),
            "reason": str(reason or ""),
            "duration": str(duration or ""),
            "delivery": str(delivery or ""),
        })
        return ev_id

    async def _transition_entity_clear(
        self,
        cfg: dict[str, Any],
        eid: str,
        est: EntityAlertState,
        *,
        send_resolved: bool = True,
    ) -> None:
        was_active = est.active
        was_pushed = est.push_sent
        prev_since = est.active_since
        prev_reading = est.reading or "Normal"
        self._cancel_entity_timers(est)
        est.active = False
        est.offline_triggered = False
        est.unknown_triggered = False
        est.active_since = None
        est.push_sent = False
        est.acked = False
        est.last_history_id = None
        est.cond_active.clear()
        await self.store.async_set_runtime(runtime_key(cfg["id"], eid), acked=False)

        now = dt_util.utcnow()
        res_sent = 0
        if send_resolved and was_pushed and cfg.get("send_resolved", True):
            ctx = {
                "name": cfg["name"],
                "sensor": self._friendly_name(eid),
                "reading": prev_reading,
                "reason": est.reason or "Returned to normal",
                "time": format_clock_time(now),
                "date": format_local_date(now),
                "since": "just now",
            }
            tpls = self._active_templates()
            title = render_notification_template(tpls.get("resolved_title"), ctx, DEFAULT_TEMPLATES["resolved_title"])
            msg = render_notification_template(tpls.get("resolved_message"), ctx, DEFAULT_TEMPLATES["resolved_message"])
            res_sent = await async_dispatch_notifications(
                self.hass,
                self.store.settings,
                cfg.get("devices") or [],
                title=title,
                message=msg,
                tag=f"smart_alert_{cfg['id']}_{slugify_alert_id(eid)}",
                urgent=False,
                resolved=True,
            )

        if send_resolved and was_active:
            res_delivery = (
                f"Resolved push sent to {res_sent} device{'s' if res_sent != 1 else ''}"
                if res_sent > 0
                else "Cleared (no resolved push)"
            )
            await self._record_history(
                alert_id=cfg["id"],
                alert_name=cfg["name"],
                entity_id=eid,
                sensor=self._friendly_name(eid),
                event_type="resolved",
                urgent=False,
                reading=prev_reading,
                reason="Returned to normal",
                duration=format_duration(prev_since, now),
                delivery=res_delivery,
                timestamp=now,
            )

    def _active_templates(self) -> dict[str, str]:
        if not self.store.settings.get("custom_templates_enabled", False):
            return DEFAULT_TEMPLATES
        raw = self.store.settings.get("templates")
        if isinstance(raw, dict):
            return {**DEFAULT_TEMPLATES, **raw}
        return DEFAULT_TEMPLATES

    def _schedule_push(
        self,
        cfg: dict[str, Any],
        eid: str,
        est: EntityAlertState,
        *,
        now_ts: float,
        is_startup: bool,
        skip_delay: bool,
    ) -> None:
        self._cancel_entity_timers(est)
        delay_secs = 0 if skip_delay else parse_delay_seconds(cfg.get("delay"))
        grace = max(0, int(self.store.settings.get("startup_grace_secs", 60) or 0))
        elapsed_boot = max(0.0, now_ts - self._started_at)
        if grace > 0 and (is_startup or elapsed_boot < grace):
            rem_grace = max(1, int(grace - elapsed_boot))
            delay_secs = max(delay_secs, rem_grace)

        async def _fire(_now: Any) -> None:
            est.push_timer = None
            await self._async_send_entity_push(cfg, eid, est, is_repeat=False)

        if delay_secs == 0:
            self.hass.async_create_task(_fire(None))
        else:
            est.push_timer = async_call_later(self.hass, delay_secs, lambda _dt: self.hass.async_create_task(_fire(_dt)))

    async def _async_send_entity_push(
        self,
        cfg: dict[str, Any],
        eid: str,
        est: EntityAlertState,
        *,
        is_repeat: bool,
    ) -> None:
        now = dt_util.utcnow()
        if not est.active or not cfg.get("enabled", True) or not is_in_active_schedule(cfg, now):
            return
        if est.snoozed_until and est.snoozed_until > now:
            return
        if is_repeat and est.acked:
            return

        ref_dt = est.active_since or now
        ctx = {
            "name": cfg["name"],
            "sensor": self._friendly_name(eid),
            "reading": est.reading,
            "reason": est.reason,
            "time": format_clock_time(ref_dt),
            "date": format_local_date(ref_dt),
            "since": format_since(est.active_since, now),
        }
        tpls = self._active_templates()
        # Repeat reminders resend the exact same alert format (no separate reminder category/prefix)
        title = render_notification_template(tpls.get("alert_title"), ctx, DEFAULT_TEMPLATES["alert_title"])
        msg = render_notification_template(tpls.get("alert_message"), ctx, DEFAULT_TEMPLATES["alert_message"])

        devs = cfg.get("devices") or []
        sent = await async_dispatch_notifications(
            self.hass,
            self.store.settings,
            devs,
            title=title,
            message=msg,
            tag=f"smart_alert_{cfg['id']}_{slugify_alert_id(eid)}",
            urgent=bool(cfg.get("urgent", False)),
            resolved=False,
        )
        if sent > 0:
            est.push_sent = True

        if not is_repeat and est.last_history_id:
            if not devs:
                delivery = "Dashboard only"
            elif self.store.settings.get("mute_all"):
                delivery = "Suppressed (Muted)"
            elif (
                not cfg.get("urgent", False)
                and self.store.settings.get("quiet_hours_enabled", False)
                and is_in_quiet_hours(
                    dt_util.as_local(now).time(),
                    self.store.settings.get("quiet_start"),
                    self.store.settings.get("quiet_end"),
                )
            ):
                delivery = "Suppressed (Quiet Hours)"
            elif sent > 0:
                disc = {d["service"]: d["label"] for d in discover_notify_devices(self.hass)}
                labels = [disc[s] for s in devs if s in disc]
                lbl_txt = f" ({', '.join(labels[:3])}{', ...' if len(labels) > 3 else ''})" if labels else ""
                delivery = f"Notified {sent} device{'s' if sent != 1 else ''}{lbl_txt}"
            else:
                delivery = "No active devices reached"
            await self.store.async_update_history_delivery(est.last_history_id, delivery)

        repeat_mins = self._effective_repeat_mins(cfg)
        if repeat_mins > 0 and est.active and not est.acked:
            est.repeat_timer = async_call_later(
                self.hass,
                repeat_mins * 60,
                lambda _dt: self.hass.async_create_task(self._async_send_entity_push(cfg, eid, est, is_repeat=True)),
            )

    def _effective_repeat_mins(self, cfg: dict[str, Any]) -> int:
        rep = str(cfg.get("repeat", "30m") or "30m").lower()
        if rep == "off":
            return 0
        secs = parse_delay_seconds(rep)
        return max(0, secs // 60)

    def _friendly_name(self, entity_id: str) -> str:
        st = self.hass.states.get(entity_id)
        if st and st.attributes.get("friendly_name"):
            return str(st.attributes["friendly_name"])
        return entity_id

    # --- Public Control Methods (WS & Services) ---

    async def async_save_alert(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Save/hot-reload a unified alert rule, resetting stale hysteresis while preserving push/grace continuity."""
        clean, is_new = await self.store.async_upsert_alert(payload)
        aid = clean["id"]
        if is_new:
            self._init_alert_runtime(clean)
            async_dispatcher_send(self.hass, SIGNAL_ALERT_ADDED, clean)
        else:
            rt = self.runtime.get(aid) or self._init_alert_runtime(clean)
            for est in rt.entities.values():
                self._cancel_entity_timers(est)
                est.cond_active.clear()
        self._rebind_state_listener()
        await self._async_evaluate_alert(clean, is_rule_save=True)
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)
        return clean

    async def async_delete_alert(self, alert_id: str) -> bool:
        """Delete an alert and remove its binary_sensor entity cleanly."""
        rt = self.runtime.pop(alert_id, None)
        if rt:
            for est in rt.entities.values():
                self._cancel_entity_timers(est)
        removed = await self.store.async_delete_alert(alert_id)
        if removed:
            self._rebind_state_listener()
            async_dispatcher_send(self.hass, SIGNAL_ALERT_REMOVED, alert_id)
            async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)
        return removed

    async def async_toggle_alert(self, alert_id: str, enabled: bool) -> dict[str, Any] | None:
        cfg = self.store.get_alert(alert_id)
        if not cfg:
            return None
        cfg["enabled"] = bool(enabled)
        await self.store.async_save()
        self._rebind_state_listener()
        await self._async_evaluate_alert(cfg)
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)
        return cfg

    def _target_entities_for_control(self, rt: AlertRuntimeState, entity_id: str | None) -> list[tuple[str, EntityAlertState]]:
        if entity_id:
            est = rt.entities.get(entity_id)
            return [(entity_id, est)] if est else []
        active_pairs = [(eid, est) for eid, est in rt.entities.items() if est.active]
        return active_pairs if active_pairs else list(rt.entities.items())

    async def async_ack(self, alert_id: str, acked: bool = True, entity_id: str | None = None) -> bool:
        rt = self.runtime.get(alert_id)
        cfg = self.store.get_alert(alert_id)
        if not rt:
            return False
        targets = self._target_entities_for_control(rt, entity_id)
        if not targets:
            return False
        now = dt_util.utcnow()
        for eid, est in targets:
            est.acked = bool(acked)
            if acked and est.repeat_timer:
                est.repeat_timer()
                est.repeat_timer = None
            await self.store.async_set_runtime(runtime_key(alert_id, eid), acked=bool(acked))
            if acked and est.active and cfg:
                await self._record_history(
                    alert_id=alert_id,
                    alert_name=cfg["name"],
                    entity_id=eid,
                    sensor=self._friendly_name(eid),
                    event_type="acked",
                    urgent=False,
                    reading=est.reading,
                    reason="Acknowledged · repeats paused",
                    duration=format_duration(est.active_since, now),
                    delivery="User action",
                    timestamp=now,
                )
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)
        return True

    async def async_snooze(self, alert_id: str, minutes: int = 120, entity_id: str | None = None) -> bool:
        rt = self.runtime.get(alert_id)
        cfg = self.store.get_alert(alert_id)
        if not rt:
            return False
        targets = self._target_entities_for_control(rt, entity_id)
        if not targets:
            return False
        mins = max(1, minutes)
        now = dt_util.utcnow()
        until = now + timedelta(minutes=mins)
        dur_lbl = f"{mins // 60}h" if mins % 60 == 0 else f"{mins}m"
        for eid, est in targets:
            est.snoozed_until = until
            await self.store.async_set_runtime(runtime_key(alert_id, eid), snoozed_until=until.isoformat())
            if est.active and cfg:
                await self._record_history(
                    alert_id=alert_id,
                    alert_name=cfg["name"],
                    entity_id=eid,
                    sensor=self._friendly_name(eid),
                    event_type="snoozed",
                    urgent=False,
                    reading=est.reading,
                    reason=f"Snoozed for {dur_lbl}",
                    duration=format_duration(est.active_since, now),
                    delivery="Hidden from dashboard & pushes muted",
                    timestamp=now,
                )
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)
        return True

    async def async_clear_history(self) -> None:
        await self.store.async_clear_history()
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)

    async def async_clear_snooze(self, alert_id: str, entity_id: str | None = None) -> bool:
        rt = self.runtime.get(alert_id)
        cfg = self.store.get_alert(alert_id)
        if not rt or not cfg:
            return False
        targets = self._target_entities_for_control(rt, entity_id)
        if not targets:
            return False
        for eid, est in targets:
            est.snoozed_until = None
            await self.store.async_set_runtime(runtime_key(alert_id, eid), snoozed_until=None)
        await self._async_evaluate_alert(cfg)
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)
        return True

    async def async_update_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        settings = await self.store.async_update_settings(patch)
        await self.async_evaluate_all()
        return settings

    async def async_test_device(self, service: str) -> int:
        return await async_dispatch_notifications(
            self.hass,
            self.store.settings,
            [service],
            title="Smart Alerts Test",
            message="Test notification routing from Smart Alerts.",
            tag="smart_alerts_test",
            urgent=True,
            resolved=False,
            is_test=True,
        )

    def get_dashboard_payload(self) -> dict[str, Any]:
        """Build per-sensor payload for sensor.smart_alerts_active (snoozed hidden from alerts[])."""
        now = dt_util.utcnow()
        active_list: list[dict[str, Any]] = []
        snoozed_list: list[dict[str, Any]] = []
        total_firing = 0

        for cfg in self.store.alerts:
            aid = cfg["id"]
            if not cfg.get("enabled", True):
                continue
            rt = self.runtime.get(aid)
            if not rt:
                continue
            for eid in cfg.get("entities") or []:
                est = rt.entities.get(eid)
                if not est or not est.active:
                    continue
                total_firing += 1
                is_snoozed = bool(est.snoozed_until and est.snoozed_until > now)
                sensor_name = self._friendly_name(eid)
                item = {
                    "id": aid,
                    "entity_id": eid,
                    "key": runtime_key(aid, eid),
                    "name": cfg["name"],
                    "sensor": sensor_name,
                    "reading": est.reading,
                    "reason": est.reason,
                    "since": format_since(est.active_since, now),
                    "last_changed": est.active_since.isoformat() if est.active_since else None,
                    "urgent": bool(cfg.get("urgent", False)),
                    "acked": est.acked,
                    "snoozed_until": est.snoozed_until.isoformat() if is_snoozed else None,
                    "push_sent": est.push_sent,
                    "icon": cfg.get("icon") or "mdi:alert-circle-outline",
                    "category": "offline" if est.offline_triggered else ("unknown" if est.unknown_triggered else "alert"),
                }
                if is_snoozed:
                    snoozed_list.append(item)
                else:
                    active_list.append(item)

        active_list.sort(key=lambda x: (not x["urgent"], x["last_changed"] or "", x["sensor"].lower()))
        return {
            "active_count": len(active_list),
            "urgent_count": sum(1 for x in active_list if x["urgent"]),
            "unacked_count": sum(1 for x in active_list if not x["acked"]),
            "total_firing_count": total_firing,
            "alerts": active_list,
            "snoozed_alerts": snoozed_list,
        }

    def get_admin_snapshot(self) -> dict[str, Any]:
        """Return complete snapshot for the bundled Smart Alerts Manager UI panel."""
        now = dt_util.utcnow()
        ent_reg = er.async_get(self.hass)

        configured_eids: set[str] = set()
        for a in self.store.alerts:
            configured_eids.update(a.get("entities") or [])

        entities = []
        for st in self.hass.states.async_all():
            dom = st.domain
            if dom not in ("sensor", "binary_sensor", "lock", "cover", "switch", "input_boolean", "input_number", "climate"):
                continue
            if st.entity_id.startswith((f"sensor.{DOMAIN}_", f"binary_sensor.{DOMAIN}_", "binary_sensor.smart_alert_")):
                continue
            reg_entry = ent_reg.async_get(st.entity_id) if hasattr(ent_reg, "async_get") else ent_reg.entities.get(st.entity_id)
            if reg_entry and getattr(reg_entry, "hidden_by", None) is not None and st.entity_id not in configured_eids:
                continue
            unit = st.attributes.get("unit_of_measurement")
            kind = "binary" if dom in ("binary_sensor", "switch", "input_boolean") else (
                "numeric" if (unit is not None or _try_float(st.state) is not None) else "state"
            )

            clean_attrs: dict[str, Any] = {}
            for ak, av in (st.attributes or {}).items():
                if ak in IGNORED_META_ATTRS:
                    continue
                if isinstance(av, (str, int, float, bool)) and av is not None:
                    if isinstance(av, str) and len(av) > 80:
                        continue
                    clean_attrs[ak] = av

            entities.append({
                "id": st.entity_id,
                "name": st.attributes.get("friendly_name") or st.entity_id,
                "domain": dom,
                "kind": kind,
                "value": st.state,
                "unit": unit or "",
                "device_class": st.attributes.get("device_class") or "",
                "attrs": clean_attrs,
            })
        entities.sort(key=lambda x: x["name"].lower())

        discovered_devices = discover_notify_devices(self.hass)
        active_services = {d["service"] for d in discovered_devices}

        alerts_out = []
        for cfg in self.store.alerts:
            aid = cfg["id"]
            rt = self.runtime.get(aid) or AlertRuntimeState()
            firing = []
            for eid in cfg.get("entities") or []:
                est = rt.entities.get(eid)
                if not est or not est.active or not cfg.get("enabled", True):
                    continue
                is_snoozed = bool(est.snoozed_until and est.snoozed_until > now)
                firing.append({
                    "entity_id": eid,
                    "sensor": self._friendly_name(eid),
                    "reading": est.reading,
                    "reason": est.reason,
                    "since": format_since(est.active_since, now),
                    "acked": est.acked,
                    "snoozed": is_snoozed,
                    "snoozed_until": est.snoozed_until.isoformat() if is_snoozed else None,
                    "offline_triggered": est.offline_triggered,
                    "unknown_triggered": est.unknown_triggered,
                })

            alerts_out.append({
                **cfg,
                "devices": [s for s in (cfg.get("devices") or []) if s in active_services],
                "runtime": {
                    "active": len(firing) > 0,
                    "in_schedule": is_in_active_schedule(cfg, now),
                    "firing_count": len(firing),
                    "firing": firing,
                },
            })

        history_out = []
        for item in self.store.history:
            ts_dt = dt_util.parse_datetime(item.get("timestamp"))
            history_out.append({
                **item,
                "time": format_clock_time(ts_dt),
                "date": format_local_date(ts_dt),
                "day_group": format_day_group(ts_dt, now),
                "ago": format_ago(ts_dt, now),
            })

        return {
            "settings": dict(self.store.settings),
            "alerts": alerts_out,
            "devices": discovered_devices,
            "entities": entities,
            "dashboard": self.get_dashboard_payload(),
            "history": history_out,
        }
