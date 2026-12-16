/**
 * Pure v0.3.0 domain model, Option B attribute helpers, validation, templates, and dashboard snippets.
 */

export const DEFAULT_TEMPLATES = {
  alert_title: "{{ name }}: {{ sensor }} ({{ reading }})",
  alert_message: "{{ reason }} · {{ date }} {{ time }}",
  resolved_title: "Resolved: {{ name }}",
  resolved_message: "{{ sensor }} returned to normal at {{ time }}.",
};

export const TEMPLATE_VARS = [
  { tok: "{{ name }}", desc: "Alert rule name (e.g. Low Battery)" },
  { tok: "{{ sensor }}", desc: "Triggered sensor name (e.g. Hallway Sensor Battery)" },
  { tok: "{{ reading }}", desc: "Triggered reading (e.g. 14% or 27.8°C)" },
  { tok: "{{ reason }}", desc: "Matched rule (e.g. Below 15% or Unreachable > 30m)" },
  { tok: "{{ time }}", desc: "Exact local clock time (e.g. 9:30 AM)" },
  { tok: "{{ date }}", desc: "Local date (e.g. Jan 15, 2026)" },
  { tok: "{{ since }}", desc: "Relative duration (e.g. since 6m ago)" },
];

export const DELAY_OPTIONS = [
  ["Instant", "0s"],
  ["15s", "15s"],
  ["5m", "5m"],
  ["10m", "10m"],
  ["30m", "30m"],
  ["60m", "60m"],
];

export const HEALTH_GRACE_OPTIONS = [
  [0, "Immediately"],
  [5, "For 5 min"],
  [10, "For 10 min"],
  [15, "For 15 min"],
  [30, "For 30 min"],
  [60, "For 60 min"],
];

export function isHealthCond(c) {
  return c?.value_type === "unavailable" || c?.value_type === "unknown";
}

export const REPEAT_OPTIONS = [
  ["off", "Off (notify once)"],
  ["15m", "Every 15m"],
  ["30m", "Every 30m"],
  ["60m", "Every 60m"],
  ["24h", "Every 24h"],
  ["48h", "Every 48h"],
];

export const OFFLINE_MINS_OPTIONS = [10, 15, 30, 60];

export const MAX_HISTORY_OPTIONS = [25, 50, 100, 200, 500];

export const WEEKDAY_OPTIONS = [
  ["mon", "Mon"],
  ["tue", "Tue"],
  ["wed", "Wed"],
  ["thu", "Thu"],
  ["fri", "Fri"],
  ["sat", "Sat"],
  ["sun", "Sun"],
];
export const ALL_WEEKDAYS = WEEKDAY_OPTIONS.map(([k]) => k);

export function formatScheduleSummary(cfg) {
  if (!cfg?.schedule_enabled) return "";
  const rawDays = Array.isArray(cfg.schedule_days) ? cfg.schedule_days : ALL_WEEKDAYS;
  const daySet = new Set(rawDays.map((d) => String(d).toLowerCase()));
  const days = WEEKDAY_OPTIONS.filter(([k]) => daySet.has(k));

  let dayTxt;
  if (days.length === 7) dayTxt = "Every day";
  else if (days.length === 5 && !daySet.has("sat") && !daySet.has("sun")) dayTxt = "Weekdays";
  else if (days.length === 2 && daySet.has("sat") && daySet.has("sun")) dayTxt = "Weekends";
  else if (days.length === 0) dayTxt = "No days";
  else dayTxt = days.map(([, l]) => l).join(", ");

  const start = String(cfg.schedule_start || "08:00");
  const end = String(cfg.schedule_end || "22:00");
  const timeTxt = start && end && start !== end ? `${start}–${end}` : "all day";
  return `${dayTxt} ${timeTxt}`;
}

export const PLAT_LABEL = {
  ios: "iOS",
  android: "Android",
  tv: "TV",
  persistent: "HA",
  generic: "Notify",
};

export function activeDeviceSet(snapshot) {
  return new Set((snapshot?.devices || []).map((d) => d.service));
}

export function entityMap(snapshot) {
  const m = {};
  for (const e of snapshot?.entities || []) {
    m[e.id] = e;
  }
  return m;
}

export function getEntityFieldInfo(ent, attrName) {
  if (!ent) return { present: false, raw: null, unit: "" };
  const attr = String(attrName || "").trim();
  if (!attr) {
    return { present: true, raw: ent.value, unit: ent.unit || "" };
  }
  const attrs = ent.attrs || {};
  if (Object.prototype.hasOwnProperty.call(attrs, attr) && attrs[attr] !== null && attrs[attr] !== undefined) {
    const low = attr.toLowerCase();
    const unit = low.includes("temp") ? (ent.unit || "°C") : low.includes("battery") || low.includes("humidity") ? "%" : "";
    return { present: true, raw: String(attrs[attr]), unit };
  }
  return { present: false, raw: null, unit: "" };
}

export function discoverAttributes(snapshot, entityIds) {
  const map = entityMap(snapshot);
  const counts = new Map();
  for (const eid of entityIds || []) {
    const ent = map[eid];
    if (!ent?.attrs) continue;
    for (const k of Object.keys(ent.attrs)) {
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count, total: (entityIds || []).length }));
}

export function inferUnitForCondition(snapshot, entityIds, cond) {
  const map = entityMap(snapshot);
  const units = new Set();
  for (const eid of entityIds || []) {
    const info = getEntityFieldInfo(map[eid], cond?.attribute || "");
    if (info.present && info.unit) units.add(info.unit);
  }
  return units.size === 1 ? Array.from(units)[0] : "";
}

export function analyzeConditionCoverage(snapshot, entityIds, cond) {
  const total = (entityIds || []).length;
  if (!total) return { kind: "empty", matched: 0, total: 0, nonNumeric: 0, missingAttr: 0, hasNumericAndText: false };
  if (isHealthCond(cond)) {
    return { kind: "full", matched: total, total, nonNumeric: 0, missingAttr: 0, hasNumericAndText: false };
  }
  const map = entityMap(snapshot);
  const isNum = cond.value_type === "numeric_above" || cond.value_type === "numeric_below";
  const attr = String(cond.attribute || "").trim();
  let matched = 0;
  let missingAttr = 0;
  let nonNumeric = 0;

  for (const eid of entityIds) {
    const ent = map[eid];
    if (!ent) {
      missingAttr++;
      continue;
    }
    const info = getEntityFieldInfo(ent, attr);
    if (!info.present) {
      missingAttr++;
      continue;
    }
    if (isNum) {
      const low = String(info.raw ?? "").trim().toLowerCase();
      if (low === "unavailable" || low === "unknown" || low === "") {
        matched++; // Offline/unknown is still a compatible numeric entity at runtime
        continue;
      }
      const num = parseFloat(info.raw);
      if (!Number.isFinite(num)) {
        nonNumeric++;
        continue;
      }
    }
    matched++;
  }
  const hasNumericAndText = isNum && matched > 0 && nonNumeric > 0 && !attr;
  if (matched === total) return { kind: "full", matched, total, nonNumeric, missingAttr, hasNumericAndText };
  if (matched === 0) return { kind: "none", matched, total, nonNumeric, missingAttr, hasNumericAndText };
  return { kind: "partial", matched, total, nonNumeric, missingAttr, hasNumericAndText };
}

export function countEntityMix(snapshot, entityIds) {
  const map = entityMap(snapshot);
  let num = 0;
  let txt = 0;
  let bin = 0;
  for (const eid of entityIds || []) {
    const e = map[eid];
    if (!e) continue;
    if (e.kind === "numeric") num++;
    else if (e.kind === "binary") bin++;
    else txt++;
  }
  const parts = [];
  if (num) parts.push(`${num} numeric`);
  if (txt) parts.push(`${txt} text/state`);
  if (bin) parts.push(`${bin} binary`);
  return parts.join(" · ");
}

export function entityMatchesCategory(ent, cat) {
  if (cat === "all") return true;
  if (cat === "battery") return ent.device_class === "battery" || ent.id.includes("battery");
  if (cat === "temp") return ent.device_class === "temperature" || ent.id.includes("temperature");
  if (cat === "lock") return ent.domain === "lock";
  if (cat === "binary") return ent.domain === "binary_sensor";
  if (cat === "climate") return ent.domain === "climate";
  return true;
}

export function hasNumericCondition(form) {
  return (form.conditions || []).some((c) => c.value_type === "numeric_above" || c.value_type === "numeric_below");
}

export function createDraft(snapshot, alertId = null) {
  const existing = alertId ? (snapshot?.alerts || []).find((a) => a.id === alertId) : null;
  const active = activeDeviceSet(snapshot);

  const form = existing
    ? JSON.parse(JSON.stringify(existing))
    : {
        id: null,
        name: "",
        icon: "mdi:alert-circle-outline",
        enabled: true,
        entities: [],
        conditions: [{ attribute: "", value_type: "numeric_above", threshold: 0, target_state: "" }],
        hysteresis: 0.5,
        watch_offline: false,
        offline_mins: 30,
        watch_unknown: false,
        unknown_mins: 30,
        schedule_enabled: false,
        schedule_days: [...ALL_WEEKDAYS],
        schedule_start: "08:00",
        schedule_end: "22:00",
        delay: "5m",
        repeat: "30m",
        send_resolved: true,
        urgent: false,
        devices: [],
      };

  form.entities = Array.isArray(form.entities) ? form.entities : [];
  form.conditions = Array.isArray(form.conditions)
    ? form.conditions.map((c) => ({
        attribute: isHealthCond(c) ? "" : String(c.attribute || ""),
        value_type: c.value_type || "numeric_above",
        threshold: c.threshold ?? 0,
        target_state: isHealthCond(c) ? "" : String(c.target_state || ""),
      }))
    : [];
  const hasOff = form.conditions.some((c) => c.value_type === "unavailable");
  const hasUnk = form.conditions.some((c) => c.value_type === "unknown");
  if (form.watch_offline && !hasOff) {
    form.conditions.push({ attribute: "", value_type: "unavailable", threshold: Number(form.offline_mins || 30), target_state: "" });
  }
  if (form.watch_unknown && !hasUnk) {
    form.conditions.push({ attribute: "", value_type: "unknown", threshold: Number(form.unknown_mins || 30), target_state: "" });
  }
  form.repeat = !form.repeat || form.repeat === "global" ? "30m" : form.repeat;
  form.send_resolved = form.send_resolved !== false;
  form.watch_offline = false;
  form.offline_mins = Number(form.offline_mins || 30);
  form.watch_unknown = false;
  form.unknown_mins = Number(form.unknown_mins || 30);
  form.schedule_enabled = Boolean(form.schedule_enabled);
  form.schedule_days = Array.isArray(form.schedule_days)
    ? ALL_WEEKDAYS.filter((d) => form.schedule_days.includes(d))
    : [...ALL_WEEKDAYS];
  form.schedule_start = form.schedule_start || "08:00";
  form.schedule_end = form.schedule_end || "22:00";
  form.devices = (form.devices || []).filter((s) => active.has(s));

  return {
    editingId: alertId,
    form,
    initialJson: JSON.stringify(canonicalForm(form)),
    pickerOpen: !existing,
    pickerQuery: "",
    pickerCat: "all",
    pickerShowAll: false,
    trayExpanded: false,
    summaryExpanded: false,
    iconPickerOpen: false,
    confirmDelete: false,
    confirmDiscard: false,
    errors: {},
    saving: false,
  };
}

function canonicalForm(form) {
  return {
    name: form.name,
    icon: form.icon,
    entities: [...(form.entities || [])],
    conditions: (form.conditions || []).map((c) => ({
      attribute: String(c.attribute || "").trim(),
      value_type: c.value_type,
      threshold: Number(c.threshold || 0),
      target_state: String(c.target_state || "").trim(),
    })),
    hysteresis: Number(form.hysteresis || 0),
    watch_offline: Boolean(form.watch_offline),
    offline_mins: Number(form.offline_mins || 30),
    watch_unknown: Boolean(form.watch_unknown),
    unknown_mins: Number(form.unknown_mins || 30),
    schedule_enabled: Boolean(form.schedule_enabled),
    schedule_days: ALL_WEEKDAYS.filter((d) => (form.schedule_days || []).includes(d)),
    schedule_start: String(form.schedule_start || "08:00"),
    schedule_end: String(form.schedule_end || "22:00"),
    delay: form.delay,
    repeat: form.repeat,
    send_resolved: form.send_resolved !== false,
    urgent: Boolean(form.urgent),
    devices: [...(form.devices || [])].sort(),
  };
}

export function isDirty(draft) {
  if (!draft) return false;
  return JSON.stringify(canonicalForm(draft.form)) !== draft.initialJson;
}

export function suggestDefaultsFromSelection(form, snapshot) {
  const map = entityMap(snapshot);
  const picked = (form.entities || []).map((id) => map[id]).filter(Boolean);
  if (!picked.length) return;

  if (!String(form.name || "").trim() && picked.length === 1) {
    form.name = picked[0].name;
  }

  // Auto-seed condition defaults only when creating a fresh rule and user hasn't customized yet
  if (!form.id && form.conditions.length === 1) {
    const c0 = form.conditions[0];
    const hasBat = picked.some((e) => e.device_class === "battery" || e.id.includes("battery"));
    const hasTemp = picked.some((e) => e.device_class === "temperature");
    const hasLock = picked.every((e) => e.domain === "lock");
    const hasBin = picked.every((e) => e.kind === "binary");

    if (hasBat && Number(c0.threshold || 0) === 0 && !c0.attribute) {
      c0.value_type = "numeric_below";
      c0.threshold = 15;
      form.hysteresis = 3;
      form.icon = "mdi:battery-alert-variant-outline";
    } else if (hasLock && c0.value_type === "numeric_above") {
      c0.value_type = "exact_state";
      c0.target_state = "jammed";
      form.icon = "mdi:lock-alert-outline";
    } else if (hasBin && c0.value_type === "numeric_above") {
      c0.value_type = "binary_on";
      form.icon = "mdi:alert-circle-outline";
    } else if (hasTemp && picked.length === 1 && Number(c0.threshold || 0) === 0) {
      const num = parseFloat(picked[0].value);
      c0.value_type = "numeric_above";
      c0.threshold = Number.isFinite(num) ? Number((num + 5).toFixed(1)) : 10;
      form.hysteresis = 0.5;
      form.icon = picked[0].name.toLowerCase().includes("freezer") ? "mdi:snowflake-alert" : "mdi:thermometer-alert";
    }
  }
}

export function validateDraft(form) {
  const errors = {};
  if (!(form.entities || []).length) {
    errors.target = "Select at least one sensor or entity to watch.";
  }
  const conds = form.conditions || [];
  if (!conds.length) {
    errors.conditions = "Add at least one trigger condition.";
  }
  if (form.schedule_enabled && !(form.schedule_days || []).length) {
    errors.schedule_days = "Select at least one active day.";
  }
  conds.forEach((c, idx) => {
    if (c.value_type === "exact_state" && !String(c.target_state || "").trim()) {
      errors[`cond_${idx}`] = "Enter one or more state values (e.g. low, critical, jammed).";
    } else if (
      (c.value_type === "numeric_above" || c.value_type === "numeric_below") &&
      (c.threshold === "" || Number.isNaN(Number(c.threshold)))
    ) {
      errors[`cond_${idx}`] = "Enter a valid number.";
    }
  });
  return errors;
}

export function normalizeForSave(form, snapshot) {
  const active = activeDeviceSet(snapshot);
  const map = entityMap(snapshot);
  const entities = [...new Set((form.entities || []).map((s) => String(s).trim()).filter(Boolean))];
  const conditions = (form.conditions || []).map((c) =>
    isHealthCond(c)
      ? {
          attribute: "",
          value_type: c.value_type,
          threshold: Math.max(0, Number(c.threshold || 0)),
          target_state: "",
        }
      : {
          attribute: String(c.attribute || "").trim(),
          value_type: c.value_type || "numeric_above",
          threshold: Number(c.threshold || 0),
          target_state: String(c.target_state || "").trim(),
        }
  );

  let name = String(form.name || "").trim();
  if (!name) {
    name = entities.length === 1 ? map[entities[0]]?.name || "Alert" : "Smart Alert";
  }

  return {
    id: form.id || undefined,
    name,
    icon: form.icon || "mdi:alert-circle-outline",
    enabled: form.enabled !== false,
    entities,
    conditions,
    hysteresis: Math.max(0, Number(form.hysteresis || 0)),
    watch_offline: false,
    offline_mins: Number(form.offline_mins || 30),
    watch_unknown: false,
    unknown_mins: Number(form.unknown_mins || 30),
    schedule_enabled: Boolean(form.schedule_enabled),
    schedule_days: ALL_WEEKDAYS.filter((d) => (form.schedule_days || []).includes(d)),
    schedule_start: String(form.schedule_start || "08:00"),
    schedule_end: String(form.schedule_end || "22:00"),
    delay: String(form.delay || "5m"),
    repeat: !form.repeat || form.repeat === "global" ? "30m" : form.repeat,
    send_resolved: form.send_resolved !== false,
    urgent: Boolean(form.urgent),
    devices: (form.devices || []).filter((s) => active.has(s)),
  };
}

function formatCondText(c, snapshot, entities) {
  if (c.value_type === "unavailable") {
    const mins = Math.max(0, Number(c.threshold || 0));
    return mins > 0 ? `Offline > ${mins}m` : "Goes Offline";
  }
  if (c.value_type === "unknown") {
    const mins = Math.max(0, Number(c.threshold || 0));
    return mins > 0 ? `Unknown > ${mins}m` : "Becomes Unknown";
  }
  const u = inferUnitForCondition(snapshot, entities, c);
  const fld = c.attribute ? `${c.attribute} ` : "";
  if (c.value_type === "numeric_above") return `${fld}> ${c.threshold ?? 0}${u}`;
  if (c.value_type === "numeric_below") return `${fld}< ${c.threshold ?? 0}${u}`;
  if (c.value_type === "binary_on") return `${fld}turns ON`;
  if (c.value_type === "binary_off") return `${fld}turns OFF`;
  return `${fld}matches "${c.target_state || "?"}"`;
}

export function shortSummary(alert, snapshot) {
  const map = entityMap(snapshot);
  const ents = alert.entities || [];

  const parts = (alert.conditions || []).map((c) => formatCondText(c, snapshot, ents));
  if (alert.watch_offline && !(alert.conditions || []).some((c) => c.value_type === "unavailable")) {
    parts.push(`Offline > ${alert.offline_mins || 30}m`);
  }
  if (alert.watch_unknown && !(alert.conditions || []).some((c) => c.value_type === "unknown")) {
    parts.push(`Unknown > ${alert.unknown_mins || 30}m`);
  }
  const schedTxt = alert.schedule_enabled ? formatScheduleSummary(alert) : "";
  const condStr = (parts.length ? parts.join(" or ") : "No conditions") + (schedTxt ? ` · ${schedTxt}` : "");

  if (ents.length === 1) {
    const nm = map[ents[0]]?.name || ents[0];
    return `${nm} · ${condStr}`;
  }
  return condStr;
}

export function buildHumanSummary(form, snapshot) {
  const map = entityMap(snapshot);
  const devices = snapshot?.devices || [];
  const active = activeDeviceSet(snapshot);
  const ents = form.entities || [];

  const targetText =
    ents.length === 0
      ? "Pick sensors to watch"
      : ents.length === 1
        ? map[ents[0]]?.name || ents[0]
        : `any of ${ents.length} sensors`;

  const condParts = (form.conditions || []).map((c) => {
    if (c.value_type === "unavailable") {
      const mins = Math.max(0, Number(c.threshold || 0));
      return mins > 0 ? `is offline > ${mins}m` : "goes offline";
    }
    if (c.value_type === "unknown") {
      const mins = Math.max(0, Number(c.threshold || 0));
      return mins > 0 ? `is unknown > ${mins}m` : "becomes unknown";
    }
    const u = inferUnitForCondition(snapshot, ents, c);
    const fld = c.attribute ? `${c.attribute} ` : "";
    if (c.value_type === "numeric_above") return `${fld}goes above ${c.threshold ?? 0}${u}`;
    if (c.value_type === "numeric_below") return `${fld}drops below ${c.threshold ?? 0}${u}`;
    if (c.value_type === "binary_on") return `${fld}turns ON`;
    if (c.value_type === "binary_off") return `${fld}turns OFF`;
    return `${fld}matches "${c.target_state || "?"}"`;
  });
  if (form.watch_offline && !(form.conditions || []).some((c) => c.value_type === "unavailable")) {
    condParts.push(`is offline > ${form.offline_mins || 30}m`);
  }
  if (form.watch_unknown && !(form.conditions || []).some((c) => c.value_type === "unknown")) {
    condParts.push(`is unknown > ${form.unknown_mins || 30}m`);
  }

  const condText = condParts.length ? condParts.join(" OR ") : "no condition configured";
  const pickedDevs = (form.devices || []).filter((s) => active.has(s));
  const devNames = pickedDevs.map((s) => devices.find((d) => d.service === s)?.label || s);
  const delayTxt = form.delay === "0s" ? "immediately" : `after ${form.delay || "5m"}`;

  return {
    targetText,
    condText,
    delayTxt,
    devNames,
    hasNoDevices: pickedDevs.length === 0,
    isMultiSensor: ents.length > 1,
  };
}

export function renderTemplateString(tpl, ctx) {
  return String(tpl || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (orig, key) =>
    Object.prototype.hasOwnProperty.call(ctx, key) ? String(ctx[key]) : orig
  );
}

export function buildDashboardYaml(mode, alertId, style, alerts) {
  if (mode === "all") {
    return {
      entityId: "sensor.smart_alerts_active",
      yaml: `type: markdown
visibility:
  - condition: numeric_state
    entity: sensor.smart_alerts_active
    above: 0
content: >
  {% for a in state_attr('sensor.smart_alerts_active', 'alerts') or [] %}
  **{{ a.name }}: {{ a.sensor }}** — {{ a.reading }}
  {{ a.reason }}{% if a.since %} · {{ a.since }}{% endif %}
  {% endfor %}`,
    };
  }
  const obj = (alerts || []).find((a) => a.id === alertId) || alerts?.[0] || { id: "low_battery", name: "Low Battery" };
  const entityId = `binary_sensor.smart_alert_${obj.id}`;
  if (style === "tile") {
    return {
      entityId,
      yaml: `type: tile
entity: ${entityId}
name: ${obj.name}
state_content:
  - state
  - reading`,
    };
  }
  return {
    entityId,
    yaml: `type: markdown
visibility:
  - condition: state
    entity: ${entityId}
    state: "on"
content: >
  **${obj.name}** — {{ state_attr('${entityId}', 'reading') }}
  {{ state_attr('${entityId}', 'reason') }}{% set s = state_attr('${entityId}', 'since') %}{% if s %} · {{ s }}{% endif %}`,
  };
}
