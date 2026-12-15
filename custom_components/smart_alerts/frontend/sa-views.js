/**
 * Pure HTML template renderers for Smart Alerts v0.3.0 views and targeted DOM slots.
 */

import { CURATED_ICONS, esc, renderIcon } from "./sa-icons.js?v=1.0.2";
import {
  DEFAULT_TEMPLATES,
  DELAY_OPTIONS,
  MAX_HISTORY_OPTIONS,
  OFFLINE_MINS_OPTIONS,
  PLAT_LABEL,
  REPEAT_OPTIONS,
  TEMPLATE_VARS,
  WEEKDAY_OPTIONS,
  activeDeviceSet,
  analyzeConditionCoverage,
  buildDashboardYaml,
  buildHumanSummary,
  countEntityMix,
  discoverAttributes,
  entityMap,
  entityMatchesCategory,
  formatScheduleSummary,
  hasNumericCondition,
  inferUnitForCondition,
  isDirty,
  renderTemplateString,
  shortSummary,
} from "./sa-model.js?v=1.0.2";

export function renderTopbar(state) {
  const { view, snapshot, draft } = state;
  if (view === "editor" && draft) {
    const title = draft.editingId ? draft.form.name || "Edit Alert" : "New Alert";
    const dirty = isDirty(draft);
    return `
      <div class="top-left">
        <button class="btn-ghost" data-action="editor-back" aria-label="Back to alerts">${renderIcon("back", 18)} Back</button>
        <div class="title-wrap">
          <h1>${esc(title)}</h1>
          <span data-slot="dirty-badge">${dirty ? '<span class="pill pill-warn">Unsaved</span>' : ""}</span>
        </div>
      </div>
      <div class="top-right">
        <button class="btn-primary" data-action="editor-save" ${draft.saving ? "disabled" : ""}>
          ${draft.saving ? "Saving..." : "Save Alert"}
        </button>
      </div>
    `;
  }

  const activeCount = snapshot?.dashboard?.active_count || 0;
  return `
    <div class="top-left">
      <ha-menu-button></ha-menu-button>
      <div class="app-icon">${renderIcon("bell", 18)}</div>
      <div class="title-wrap">
        <h1>Smart Alerts</h1>
        <span class="pill ${activeCount ? "pill-warn" : "pill-ok"}">${activeCount ? `${activeCount} Active` : "All clear"}</span>
      </div>
    </div>
    <div class="top-right">
      <div class="seg desktop-nav">
        <button class="${view === "alerts" ? "on" : ""}" data-action="nav" data-tab="alerts">Alerts</button>
        <button class="${view === "history" ? "on" : ""}" data-action="nav" data-tab="history">History</button>
        <button class="${view === "settings" ? "on" : ""}" data-action="nav" data-tab="settings">Settings</button>
      </div>
      <button class="btn-primary" data-action="new-alert">${renderIcon("plus", 16)} New Alert</button>
    </div>
  `;
}

export function renderBottomNav(state) {
  const { view, snapshot } = state;
  const activeCount = snapshot?.dashboard?.active_count || 0;
  return `
    <button class="${view === "alerts" ? "on" : ""}" data-action="nav" data-tab="alerts">
      ${activeCount ? `<span class="nav-badge">${activeCount}</span>` : ""}
      ${renderIcon("bell", 20)}<span>Alerts</span>
    </button>
    <button class="${view === "history" ? "on" : ""}" data-action="nav" data-tab="history">
      ${renderIcon("history", 20)}<span>History</span>
    </button>
    <button class="${view === "settings" ? "on" : ""}" data-action="nav" data-tab="settings">
      ${renderIcon("cog", 20)}<span>Settings</span>
    </button>
  `;
}

export function renderAlertsView(state) {
  const alerts = state.snapshot?.alerts || [];
  const activeAlertCount = alerts.filter((a) => a.enabled && (a.runtime?.firing || []).some((f) => !f.snoozed)).length;
  const multiCount = alerts.filter((a) => (a.entities || []).length > 1).length;
  const disabledCount = alerts.filter((a) => !a.enabled).length;
  const flt = state.alertFilter || "all";

  return `
    <div class="content">
      <div data-slot="active-banner">
        ${renderActiveBanner(state)}
      </div>

      <div style="display:flex;flex-direction:column;gap:9px;">
        <div class="search-wrap">
          <span class="search-icon">${renderIcon("search", 16)}</span>
          <input id="alert-search" class="input search" placeholder="Search alerts or watched sensors..." value="${esc(state.search)}" />
        </div>
        <div class="filter-strip" data-slot="alert-filters">
          <button class="chip ${flt === "all" ? "on" : ""}" data-action="alert-filter" data-filter="all">All (${alerts.length})</button>
          <button class="chip ${flt === "active" ? "on" : ""}" data-action="alert-filter" data-filter="active">Active (${activeAlertCount})</button>
          <button class="chip ${flt === "multi" ? "on" : ""}" data-action="alert-filter" data-filter="multi">Multi-Sensor (${multiCount})</button>
          ${disabledCount > 0 ? `<button class="chip ${flt === "disabled" ? "on" : ""}" data-action="alert-filter" data-filter="disabled">Disabled (${disabledCount})</button>` : ""}
        </div>
      </div>

      <div data-slot="alert-lists" style="display:flex;flex-direction:column;gap:12px;">
        ${renderAlertLists(state)}
      </div>
    </div>
  `;
}

export function renderActiveBanner(state) {
  const alerts = state.snapshot?.alerts || [];
  const visibleFiring = [];
  for (const a of alerts) {
    if (!a.enabled) continue;
    for (const f of a.runtime?.firing || []) {
      if (!f.snoozed) visibleFiring.push({ alert: a, f });
    }
  }

  if (!visibleFiring.length) {
    return `
      <div class="ok-banner">
        <span style="color:var(--sa-ok);display:inline-flex;">${renderIcon("check", 20)}</span>
        <span>Everything looks normal right now.</span>
      </div>
    `;
  }

  return `
    <div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:0 4px;margin-bottom:6px;">
        <span class="sec-head" style="margin:0;color:var(--sa-warn);">
          Active Now (${visibleFiring.length} Sensor${visibleFiring.length === 1 ? "" : "s"} Firing)
        </span>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${visibleFiring.map(({ alert: a, f }) => `
          <div class="active-card ${a.urgent ? "err" : "warn"}">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
              <div class="row-left">
                <div class="row-icon" style="background:var(--sa-card);color:${a.urgent ? "var(--sa-err)" : "var(--sa-warn)"};">${renderIcon(a.icon, 20)}</div>
                <div class="row-text">
                  <div class="row-title">
                    <span>${esc(a.name)}${f.sensor && f.sensor !== a.name ? ` — ${esc(f.sensor)}` : ""}</span>
                    <span class="pill ${a.urgent ? "pill-err" : "pill-warn"}">${esc(f.reading)}</span>
                    ${f.acked ? '<span class="pill pill-ok">Acked</span>' : ""}
                  </div>
                  <div class="row-sub">${esc(f.reason)}${f.since ? ` · ${esc(f.since)}` : ""}</div>
                </div>
              </div>
              <button class="btn-sec" style="min-height:36px;padding:6px 12px;" data-action="edit-alert" data-id="${esc(a.id)}">Edit</button>
            </div>
            <div class="act-btns">
              <button class="btn-sec" data-action="ack-alert" data-id="${esc(a.id)}" data-eid="${esc(f.entity_id)}" data-cur="${Boolean(f.acked)}">
                ${f.acked ? "Un-Ack" : "Acknowledge"}
              </button>
              <button class="btn-sec" data-action="snooze-alert" data-id="${esc(a.id)}" data-eid="${esc(f.entity_id)}" data-cur="${Boolean(f.snoozed_until)}">
                ${f.snoozed_until ? "Resume" : "Snooze 2h"}
              </button>
            </div>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

export function renderAlertLists(state) {
  const { snapshot, search, alertFilter } = state;
  const alerts = snapshot?.alerts || [];
  const map = entityMap(snapshot);
  const q = (search || "").toLowerCase().trim();
  const flt = alertFilter || "all";

  const filtered = alerts.filter((a) => {
    const activeFiring = (a.runtime?.firing || []).some((f) => !f.snoozed);
    if (flt === "active" && !(a.enabled && activeFiring)) return false;
    if (flt === "multi" && (a.entities || []).length <= 1) return false;
    if (flt === "disabled" && a.enabled) return false;
    if (!q) return true;
    if (a.name.toLowerCase().includes(q)) return true;
    return (a.entities || []).some((eid) => {
      const e = map[eid];
      return eid.toLowerCase().includes(q) || (e && e.name.toLowerCase().includes(q));
    });
  });

  return `
    <div>
      <div class="sec-head">Alerts (${filtered.length})</div>
      ${filtered.length ? `
        <div class="card-group">
          ${filtered.map((a) => {
            const ents = a.entities || [];
            const firingItems = (a.runtime?.firing || []).filter((f) => !f.snoozed);
            const isActive = a.enabled && firingItems.length > 0;
            const cls = isActive ? (a.urgent ? "pill-err" : "pill-warn") : "pill-muted";
            const scopePill = ents.length > 1 ? `<span class="pill pill-muted">${ents.length} sensors</span>` : "";
            const statusPill = isActive
              ? `<span class="pill ${a.urgent ? "pill-err" : "pill-warn"}">${firingItems.length > 1 ? `${firingItems.length} firing` : esc(firingItems[0].reading)}</span>`
              : (!a.enabled
                  ? '<span class="pill pill-muted">Disabled</span>'
                  : (a.schedule_enabled && a.runtime?.in_schedule === false
                      ? '<span class="pill pill-muted">Outside schedule</span>'
                      : ""));
            return `
              <div class="card-row ${a.enabled ? "" : "off"}" data-action="edit-alert" data-id="${esc(a.id)}">
                <div class="row-left">
                  <div class="row-icon ${cls}">${renderIcon(a.icon, 20)}</div>
                  <div class="row-text">
                    <div class="row-title">
                      <span>${esc(a.name)}</span>
                      ${scopePill}
                      ${statusPill}
                    </div>
                    <div class="row-sub">${esc(shortSummary(a, snapshot))}</div>
                  </div>
                </div>
                <button class="toggle" data-action="toggle-alert" data-id="${esc(a.id)}" data-cur="${a.enabled}" data-on="${a.enabled}" aria-label="Enable ${esc(a.name)}"><span></span></button>
              </div>
            `;
          }).join("")}
        </div>
      ` : `
        <div class="info-note" style="text-align:center;">
          <strong>${alerts.length ? "No matching alerts" : "No alerts configured yet"}</strong>
          <div>${alerts.length ? "Try clearing your search or filter." : "Tap <b>+ New Alert</b> above to watch any sensor or group of sensors."}</div>
        </div>
      `}
    </div>
  `;
}

// ================= HISTORY VIEW =================

function historyEventStyle(ev) {
  if (ev.event_type === "triggered") {
    return {
      icon: "warning",
      iconBg: ev.urgent ? "color-mix(in srgb, var(--sa-err) 16%, transparent)" : "color-mix(in srgb, var(--sa-warn) 16%, transparent)",
      iconColor: ev.urgent ? "var(--sa-err)" : "var(--sa-warn)",
      pillCls: ev.urgent ? "pill-err" : "pill-warn",
      pillTxt: ev.urgent ? "Urgent" : "Triggered",
    };
  }
  if (ev.event_type === "resolved") {
    return {
      icon: "resolved",
      iconBg: "color-mix(in srgb, var(--sa-ok) 16%, transparent)",
      iconColor: "var(--sa-ok)",
      pillCls: "pill-ok",
      pillTxt: "Resolved",
    };
  }
  if (ev.event_type === "acked") {
    return {
      icon: "check",
      iconBg: "color-mix(in srgb, var(--sa-primary) 16%, transparent)",
      iconColor: "var(--sa-primary)",
      pillCls: "pill-primary",
      pillTxt: "Acked",
    };
  }
  return {
    icon: "snooze",
    iconBg: "color-mix(in srgb, var(--sa-text) 10%, transparent)",
    iconColor: "var(--sa-muted)",
    pillCls: "pill-muted",
    pillTxt: "Snoozed",
  };
}

export function renderHistoryList(state) {
  const events = state.snapshot?.history || [];
  const q = (state.historySearch || "").toLowerCase().trim();
  const ruleFlt = state.historyRule || "all";
  const expandedId = state.historyExpandedId || null;

  const filtered = events.filter((ev) => {
    if (ruleFlt !== "all" && ev.alert_id !== ruleFlt) return false;
    if (!q) return true;
    return (
      String(ev.alert_name || "").toLowerCase().includes(q) ||
      String(ev.sensor || "").toLowerCase().includes(q) ||
      String(ev.reason || "").toLowerCase().includes(q) ||
      String(ev.entity_id || "").toLowerCase().includes(q)
    );
  });

  if (!filtered.length) {
    const hasFilters = Boolean(q || ruleFlt !== "all");
    return `
      <div class="info-note" style="text-align:center;align-items:center;">
        <strong style="font-size:15px;">${events.length ? "No matching events" : "No alert history yet"}</strong>
        <div style="font-size:13px;color:var(--sa-muted);max-width:420px;line-height:1.45;">
          ${events.length
            ? "No stored events match your current search or filter."
            : "Triggered alerts, resolved recoveries, acknowledgements, and snoozes appear here automatically."}
        </div>
        ${hasFilters ? '<button class="btn-sec" data-action="hist-reset-filters">Reset Filters</button>' : ""}
      </div>
    `;
  }

  const groups = [];
  for (const ev of filtered) {
    const day = ev.day_group || ev.date || "Recent";
    let g = groups.find((x) => x.day === day);
    if (!g) {
      g = { day, items: [] };
      groups.push(g);
    }
    g.items.push(ev);
  }

  return groups.map((g) => `
    <div>
      <div class="sec-head" style="display:flex;align-items:center;justify-content:space-between;">
        <span>${esc(g.day)}</span>
        <span>${g.items.length} event${g.items.length === 1 ? "" : "s"}</span>
      </div>
      <div class="card-group">
        ${g.items.map((ev) => {
          const st = historyEventStyle(ev);
          const open = expandedId === ev.id;
          const title = ev.sensor && ev.sensor !== ev.alert_name ? `${ev.alert_name} — ${ev.sensor}` : ev.alert_name;
          const subParts = [ev.reason, ev.duration, ev.delivery].filter(Boolean);
          return `
            <div class="hist-item">
              <div class="hist-row" data-action="hist-expand" data-evid="${esc(ev.id)}">
                <div class="row-left" style="align-items:flex-start;">
                  <div class="row-icon" style="width:38px;height:38px;margin-top:1px;background:${st.iconBg};color:${st.iconColor};">${renderIcon(st.icon, 18)}</div>
                  <div class="row-text">
                    <div class="row-title">
                      <span>${esc(title)}</span>
                      <span class="pill ${st.pillCls}">${st.pillTxt}</span>
                      ${ev.reading ? `<span class="pill pill-muted">${esc(ev.reading)}</span>` : ""}
                    </div>
                    <div class="row-sub">${esc(subParts.join(" · "))}</div>
                  </div>
                </div>
                <div class="row-right">
                  <span class="evt-time">${esc(ev.time || "")}</span>
                  <span class="evt-ago">
                    ${esc(ev.ago || "")}
                    <span style="display:inline-flex;transform:rotate(${open ? "-90deg" : "90deg"});transition:transform 140ms;">${renderIcon("chev", 13)}</span>
                  </span>
                </div>
              </div>
              ${open ? `
                <div class="hist-detail">
                  <div class="detail-grid">
                    <div>
                      <div class="detail-lbl">Entity ID</div>
                      <div class="detail-val mono">${esc(ev.entity_id)}</div>
                    </div>
                    <div>
                      <div class="detail-lbl">Timestamp</div>
                      <div class="detail-val">${esc([ev.date, ev.time].filter(Boolean).join(" "))}</div>
                    </div>
                    ${ev.delivery ? `
                      <div>
                        <div class="detail-lbl">Delivery</div>
                        <div class="detail-val">${esc(ev.delivery)}</div>
                      </div>
                    ` : ""}
                    ${ev.duration ? `
                      <div>
                        <div class="detail-lbl">Duration</div>
                        <div class="detail-val">${esc(ev.duration)}</div>
                      </div>
                    ` : ""}
                  </div>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `).join("");
}

export function renderHistoryView(state) {
  const events = state.snapshot?.history || [];
  const rulesMap = new Map();
  for (const a of state.snapshot?.alerts || []) rulesMap.set(a.id, a.name);
  for (const ev of events) {
    if (ev.alert_id && !rulesMap.has(ev.alert_id)) rulesMap.set(ev.alert_id, ev.alert_name || ev.alert_id);
  }
  const ruleFlt = state.historyRule || "all";

  return `
    <div class="content">
      <div class="hist-head">
        <span class="hist-title">Alert History</span>
        <button class="btn-danger" style="min-height:38px;padding:7px 12px;" data-action="hist-clear-ask" ${events.length === 0 ? "disabled" : ""}>Clear History</button>
      </div>

      ${state.confirmClearHistory ? `
        <div class="confirm-bar">
          <span style="font-size:13px;font-weight:600;color:var(--sa-err);">Clear all ${events.length} alert history events?</span>
          <div style="display:flex;gap:8px;">
            <button class="btn-sec" style="min-height:34px;padding:5px 12px;" data-action="hist-clear-cancel">Cancel</button>
            <button class="btn-danger solid" style="min-height:34px;padding:5px 12px;" data-action="hist-clear-confirm">Clear All</button>
          </div>
        </div>
      ` : ""}

      <div class="search-row">
        <div class="search-wrap">
          <span class="search-icon">${renderIcon("search", 16)}</span>
          <input id="history-search" class="input search" placeholder="Search by alert, sensor, or reason..." value="${esc(state.historySearch)}" />
        </div>
        <select class="rule-select" data-history-rule aria-label="Filter history by alert rule">
          <option value="all" ${ruleFlt === "all" ? "selected" : ""}>All Rules (${rulesMap.size})</option>
          ${Array.from(rulesMap.entries()).map(([id, name]) => `
            <option value="${esc(id)}" ${ruleFlt === id ? "selected" : ""}>${esc(name)}</option>
          `).join("")}
        </select>
      </div>

      <div data-slot="history-list" style="display:flex;flex-direction:column;gap:14px;">
        ${renderHistoryList(state)}
      </div>
    </div>
  `;
}

// ================= SETTINGS VIEW =================

export function renderNotificationPreview(state) {
  const tpls = state.tplDraft || state.snapshot?.settings?.templates || DEFAULT_TEMPLATES;
  const scKind = state.previewScenario || "alert";
  const isResolved = scKind === "resolved";
  const ctx = {
    name: "Low Battery",
    sensor: "Hallway Sensor Battery",
    reading: isResolved ? "100%" : "14%",
    reason: "Below 15%",
    time: isResolved ? "10:15 AM" : "9:30 AM",
    date: "Jan 15, 2026",
    since: isResolved ? "just now" : "since 6m ago",
  };
  const titleText =
    renderTemplateString(
      isResolved ? tpls.resolved_title : tpls.alert_title,
      ctx
    ) || "(empty title)";
  const msgText =
    renderTemplateString(
      isResolved ? tpls.resolved_message : tpls.alert_message,
      ctx
    ) || "(empty message)";

  return `
    <div style="display:flex;flex-direction:column;gap:12px;">
      <span class="sec-head" style="margin:0;">Notification Preview</span>
      <div class="seg full">
        <button class="${!isResolved ? "on" : ""}" style="padding:6px 8px;font-size:12px;" data-action="preview-sc" data-sc="alert">Alert</button>
        <button class="${isResolved ? "on" : ""}" style="padding:6px 8px;font-size:12px;" data-action="preview-sc" data-sc="resolved">Resolved</button>
      </div>
      <div class="preview-card">
        <div class="row-icon ${isResolved ? "pill-ok" : "pill-primary"}" style="width:34px;height:34px;">
          ${renderIcon(isResolved ? "check" : "bell", 17)}
        </div>
        <div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:4px;">
          <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">
            <div style="font-size:14px;font-weight:700;line-height:1.3;word-break:break-word;">${esc(titleText)}</div>
            <span style="font-size:12px;color:var(--sa-muted);white-space:nowrap;">now</span>
          </div>
          <div style="font-size:13px;line-height:1.4;color:var(--sa-muted);word-break:break-word;">${esc(msgText)}</div>
        </div>
      </div>
      <div style="font-size:12px;color:var(--sa-muted);line-height:1.45;">
        ${isResolved
          ? "Resolved push sent per sensor when it returns to normal."
          : "Sent per triggered sensor (repeat reminders resend this same format)."}
      </div>
    </div>
  `;
}

export function renderDashboardGuide(state) {
  const alerts = state.snapshot?.alerts || [];
  let alertId = state.dashAlertId || alerts[0]?.id || "low_battery";
  if (alerts.length && !alerts.some((a) => a.id === alertId)) {
    alertId = alerts[0].id;
  }
  const mode = state.dashMode || "all";
  const style = state.dashStyle || "banner";
  const { entityId, yaml } = buildDashboardYaml(mode, alertId, style, alerts);

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <div>
        <div style="font-size:15px;font-weight:700;">Add to Your Dashboard</div>
        <div style="font-size:12.5px;color:var(--sa-muted);margin-top:2px;">
          Smart Alerts updates Home Assistant entities automatically — copy a ready card for any dashboard.
        </div>
      </div>
      <span class="pill pill-muted" style="font-family:ui-monospace,SFMono-Regular,monospace;">${esc(entityId)}</span>
    </div>

    <div class="seg full">
      <button class="${mode === "all" ? "on" : ""}" data-action="dash-mode" data-mode="all">All Active Alerts</button>
      <button class="${mode === "specific" ? "on" : ""}" data-action="dash-mode" data-mode="specific">Specific Alert</button>
    </div>

    ${mode === "specific" ? `
      <div class="dash-grid">
        <div>
          <div class="field-lbl">Choose Alert</div>
          <select data-dash-alert>
            ${alerts.map((a) => `<option value="${esc(a.id)}" ${alertId === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("") || '<option value="">No alerts yet</option>'}
          </select>
        </div>
        <div>
          <div class="field-lbl">Card Style</div>
          <div class="seg full">
            <button class="${style === "banner" ? "on" : ""}" style="padding:7px 8px;font-size:12px;" data-action="dash-style" data-style="banner">Auto-Hide Banner</button>
            <button class="${style === "tile" ? "on" : ""}" style="padding:7px 8px;font-size:12px;" data-action="dash-style" data-style="tile">Simple Tile Card</button>
          </div>
        </div>
      </div>
    ` : `
      <div style="font-size:12.5px;color:var(--sa-muted);">
        Displays every currently firing sensor alert in one card and automatically hides when everything is normal.
      </div>
    `}

    <pre class="code-block"><code>${esc(yaml)}</code></pre>

    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <span style="font-size:12px;color:var(--sa-muted);">Dashboard → Edit → Add Card → Manual → Paste YAML</span>
      <button class="btn-primary" style="min-height:36px;padding:6px 14px;" data-action="copy-yaml">Copy YAML</button>
    </div>
  `;
}

export function renderSettingsView(state) {
  const s = state.snapshot?.settings || {};
  const tpls = state.tplDraft || s.templates || DEFAULT_TEMPLATES;
  const isDefaultTpl =
    tpls.alert_title === DEFAULT_TEMPLATES.alert_title &&
    tpls.alert_message === DEFAULT_TEMPLATES.alert_message &&
    tpls.resolved_title === DEFAULT_TEMPLATES.resolved_title &&
    tpls.resolved_message === DEFAULT_TEMPLATES.resolved_message;
  const devices = state.snapshot?.devices || [];
  const fieldLabels = {
    alert_title: "Alert Title",
    alert_message: "Alert Message",
    resolved_title: "Resolved Title",
    resolved_message: "Resolved Message",
  };

  return `
    <div class="content settings-wide">
      <div>
        <div class="sec-head">Notifications</div>
        <div class="card-group">
          <div class="card-row static">
            <div class="row-text"><div class="row-title">Mute All Notifications</div><div class="row-sub">Alerts keep tracking status here without phone/TV pushes</div></div>
            <button class="toggle" data-action="setting-bool" data-key="mute_all" data-cur="${Boolean(s.mute_all)}" data-on="${Boolean(s.mute_all)}"><span></span></button>
          </div>
          <div class="card-row static">
            <div class="row-text"><div class="row-title">Quiet Hours</div><div class="row-sub">Silence non-urgent alerts on a schedule</div></div>
            <button class="toggle" data-action="setting-bool" data-key="quiet_hours_enabled" data-cur="${Boolean(s.quiet_hours_enabled)}" data-on="${Boolean(s.quiet_hours_enabled)}"><span></span></button>
          </div>
          ${s.quiet_hours_enabled ? `
            <div class="card-row static">
              <div class="row-title">Schedule</div>
              <div class="time-range">
                <input type="time" class="input time-input" data-setting-val="quiet_start" value="${esc(s.quiet_start || "23:00")}" />
                <span style="color:var(--sa-muted);font-size:12px;">–</span>
                <input type="time" class="input time-input" data-setting-val="quiet_end" value="${esc(s.quiet_end || "07:30")}" />
              </div>
            </div>
          ` : ""}
        </div>
      </div>

      <div>
        <div class="sec-head">History</div>
        <div class="card-group">
          <div class="card-row static">
            <div class="row-text">
              <div class="row-title">Max History Events</div>
              <div class="row-sub">Maximum number of recent alert events to keep</div>
            </div>
            <select class="compact-select" data-setting-int="max_history" aria-label="Max history events">
              ${(() => {
                const curMax = Number(s.max_history || 50);
                const opts = MAX_HISTORY_OPTIONS.includes(curMax)
                  ? MAX_HISTORY_OPTIONS
                  : [...MAX_HISTORY_OPTIONS, curMax].sort((a, b) => a - b);
                return opts.map((n) => `<option value="${n}" ${curMax === n ? "selected" : ""}>${n}</option>`).join("");
              })()}
            </select>
          </div>
        </div>
      </div>

      <!-- Global Notification Format -->
      <section class="sec-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div>
            <div style="font-size:15px;font-weight:700;">Customize Notification Format</div>
            <div style="font-size:12.5px;color:var(--sa-muted);margin-top:2px;">Override the default notification title and message layout</div>
          </div>
          <button class="toggle" data-action="setting-bool" data-key="custom_templates_enabled" data-cur="${Boolean(s.custom_templates_enabled)}" data-on="${Boolean(s.custom_templates_enabled)}"><span></span></button>
        </div>

        ${s.custom_templates_enabled ? `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border-top:1px solid var(--sa-border);padding-top:12px;">
            <span style="font-size:12.5px;color:var(--sa-muted);">Tap any variable chip to insert it at your cursor.</span>
            <button id="btn-reset-tpl" class="btn-sec" style="min-height:34px;padding:5px 11px;font-size:12.5px;${isDefaultTpl ? "opacity:0.45;" : ""}" data-action="reset-tpls">
              ${renderIcon("reset", 14)} Reset to Defaults
            </button>
          </div>

          <div class="tpl-grid">
            <div style="display:flex;flex-direction:column;gap:12px;">
              <div class="sub-box" style="gap:8px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <span style="font-size:12px;color:var(--sa-muted);font-weight:600;">Insert variable into:</span>
                  <span data-slot="focused-tpl-field" class="pill pill-primary">${esc(fieldLabels[state.focusedTplKey] || "Alert Title")}</span>
                </div>
                <div class="chips" style="gap:6px;">
                  ${TEMPLATE_VARS.map((v) => `
                    <button class="var-chip" data-action="insert-var" data-tok="${esc(v.tok)}" title="${esc(v.desc)}" onmousedown="event.preventDefault()">${esc(v.tok)}</button>
                  `).join("")}
                </div>
              </div>

              ${[
                ["alert_title", "Alert Title"],
                ["alert_message", "Alert Message"],
                ["resolved_title", "Resolved Title"],
                ["resolved_message", "Resolved Message"],
              ].map(([k, lbl]) => `
                <div>
                  <div class="field-lbl">${lbl}</div>
                  <input class="input mono tpl-input" data-tpl-key="${k}" value="${esc(tpls[k] || "")}" />
                </div>
              `).join("")}
            </div>

            <div class="sub-box" data-slot="notification-preview">
              ${renderNotificationPreview(state)}
            </div>
          </div>
        ` : `
          <div style="font-size:12.5px;color:var(--sa-muted);background:var(--sa-surface);border:1px solid var(--sa-border);border-radius:10px;padding:10px 12px;">
            Using default format: <b>Low Battery: Hallway Sensor Battery (14%)</b> · Below 15% · Jan 15, 2026 9:30 AM
          </div>
        `}
      </section>

      <div>
        <div class="sec-head">Detected Devices (${devices.length})</div>
        <div class="card-group">
          ${devices.map((d) => `
            <div class="card-row static">
              <div class="row-left">
                <span class="pill pill-muted">${PLAT_LABEL[d.platform] || "Notify"}</span>
                <div class="row-text">
                  <div class="row-title">${esc(d.label)}</div>
                  <div class="row-sub">${esc(d.model || d.service)}</div>
                </div>
              </div>
              <button class="btn-sec" data-action="test-device" data-svc="${esc(d.service)}" data-lbl="${esc(d.label)}">Test</button>
            </div>
          `).join("") || '<div style="padding:14px;font-size:13px;color:var(--sa-muted);">No notification devices found.</div>'}
        </div>
      </div>

      <section class="info-note" data-slot="dashboard-guide">
        ${renderDashboardGuide(state)}
      </section>
    </div>
  `;
}

// ================= EDITOR VIEW =================

export function renderLiveSummaryCard(draft, snapshot) {
  const sum = buildHumanSummary(draft.form, snapshot);
  const healthOnly = !(draft.form.conditions || []).length;
  const opts = [];
  opts.push(`Repeat: ${draft.form.repeat === "off" ? "Off" : `Every ${draft.form.repeat}`}`);
  opts.push(draft.form.send_resolved !== false ? "Resolved ON" : "Resolved OFF");
  if (draft.form.urgent) opts.push("Urgent");
  if (healthOnly) opts.push("Health-Only");
  if (draft.form.schedule_enabled) opts.push(`Schedule: ${formatScheduleSummary(draft.form)}`);

  return `
    <div class="summary-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <span class="sec-title" style="color:var(--sa-primary);">Rule Summary</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="pill pill-muted">${(draft.form.entities || []).length} sensor${(draft.form.entities || []).length === 1 ? "" : "s"}</span>
          ${sum.isMultiSensor ? '<span class="pill pill-primary">Per-sensor notify</span>' : ""}
        </div>
      </div>
      <div class="summary-text">
        Notify <b>${sum.devNames.length ? esc(sum.devNames.join(", ")) : "no devices"}</b>
        ${sum.delayTxt ? `<b>${esc(sum.delayTxt)}</b>` : ""}
        when <b>${esc(sum.targetText)}</b> ${esc(sum.condText)}${sum.isMultiSensor ? " — notified per sensor" : ""}.
      </div>
      <div class="chips" style="gap:6px;">
        ${opts.map((o) => `<span class="pill pill-muted">${esc(o)}</span>`).join("")}
      </div>
      ${sum.hasNoDevices ? `
        <div class="warn-callout">No devices selected — alert will still update Home Assistant dashboard entities without phone pushes.</div>
      ` : ""}
    </div>
  `;
}

export function renderPickerResults(draft, snapshot) {
  const { form, pickerQuery, pickerCat, pickerShowAll, trayExpanded } = draft;
  const sel = form.entities || [];
  const selSet = new Set(sel);
  const entities = snapshot?.entities || [];
  const map = entityMap(snapshot);
  const q = (pickerQuery || "").toLowerCase().trim();
  const cat = pickerCat || "all";

  const matches = entities.filter((e) => {
    if (cat === "selected") {
      if (!selSet.has(e.id)) return false;
    } else if (!entityMatchesCategory(e, cat)) {
      return false;
    }
    if (!q) return true;
    return e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q);
  });
  const limit = pickerShowAll ? matches.length : 10;
  const shown = matches.slice(0, limit);

  const chipLimit = trayExpanded ? sel.length : 6;
  const shownChips = sel.slice(0, chipLimit);
  const hiddenCount = sel.length - shownChips.length;

  return `
    ${sel.length > 0 ? `
      <div class="sub-box" style="gap:8px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="font-size:12px;font-weight:700;color:var(--sa-muted);">SELECTED (${sel.length})</span>
          <div style="display:flex;align-items:center;gap:8px;">
            ${sel.length > 6 ? `<button class="btn-ghost" style="min-height:28px;padding:2px 8px;font-size:12px;color:var(--sa-primary);" data-action="tray-expand">${trayExpanded ? "Collapse" : `+${hiddenCount} more`}</button>` : ""}
            <button class="btn-ghost" style="min-height:28px;padding:2px 8px;font-size:12px;color:var(--sa-err);" data-action="picker-clear">Clear all</button>
          </div>
        </div>
        <div class="chips" style="gap:6px;">
          ${shownChips.map((eid) => {
            const e = map[eid];
            return `
              <button class="chip" style="min-height:30px;padding:3px 9px;font-size:12px;background:var(--sa-card);" data-action="toggle-entity" data-eid="${esc(eid)}">
                <span>${esc(e?.name || eid)}</span>
                <span style="color:var(--sa-muted);font-weight:700;">×</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    ` : ""}

    <div class="chips" style="gap:6px;">
      ${[
        ["all", "All"],
        ["battery", "Battery"],
        ["temp", "Temp"],
        ["lock", "Lock"],
        ["binary", "Binary"],
        ["climate", "Climate"],
        ["selected", `Selected (${sel.length})`],
      ].map(([k, l]) => `<button class="chip ${cat === k ? "on" : ""}" style="min-height:34px;padding:5px 11px;" data-action="picker-cat" data-cat="${k}">${l}</button>`).join("")}
    </div>

    <div class="card-group">
      ${shown.map((e) => {
        const on = selSet.has(e.id);
        const attrCount = Object.keys(e.attrs || {}).length;
        return `
          <div class="card-row ${on ? "picked" : ""}" style="min-height:54px;" data-action="toggle-entity" data-eid="${esc(e.id)}">
            <div class="row-left">
              <span class="check-box ${on ? "on" : ""}">${on ? renderIcon("check", 14) : ""}</span>
              <div class="row-text">
                <div class="row-title" style="font-size:13.5px;">${esc(e.name)}</div>
                <div class="row-sub">${esc(e.id)} · ${esc(e.kind)}${attrCount > 0 ? ` · ${attrCount} attrs` : ""}</div>
              </div>
            </div>
            <span class="pill pill-muted">${esc(e.value)}${esc(e.unit)}</span>
          </div>
        `;
      }).join("") || '<div style="padding:14px;font-size:13px;color:var(--sa-muted);">No matching entities.</div>'}
    </div>

    ${!pickerShowAll && matches.length > 10 ? `
      <button class="btn-sec" style="width:100%;" data-action="picker-show-all">Show all ${matches.length} entities</button>
    ` : ""}

    <div style="display:flex;justify-content:flex-end;">
      <button class="btn-primary" data-action="picker-done" ${sel.length === 0 ? "disabled" : ""}>
        ${sel.length === 0 ? "Select at least 1 sensor" : `Done selecting (${sel.length})`}
      </button>
    </div>
  `;
}

export function renderConditionsSection(draft, snapshot) {
  const { form, errors } = draft;
  const conds = form.conditions || [];
  const ents = form.entities || [];
  const discAttrs = discoverAttributes(snapshot, ents);
  const discSet = new Set(discAttrs.map((a) => a.name));
  const anyHealth = Boolean(form.watch_offline || form.watch_unknown);
  const canSuggestLowText =
    conds.some((c) => !c.attribute && (c.value_type === "numeric_below" || c.value_type === "numeric_above") && analyzeConditionCoverage(snapshot, ents, c).hasNumericAndText) &&
    !conds.some((c) => c.value_type === "exact_state");

  if (!conds.length) {
    return `
      <div class="sub-box" style="border-style:dashed;text-align:center;align-items:center;padding:16px;gap:10px;">
        <div style="font-size:13px;font-weight:600;color:${anyHealth ? "var(--sa-text)" : "var(--sa-err)"};">
          ${anyHealth
            ? "No value trigger — watching Offline / Unknown health only."
            : "Add at least one trigger condition below, or turn on Offline / Unknown monitoring."}
        </div>
        <button class="btn-sec" style="min-height:36px;" data-action="cond-add">${renderIcon("plus", 15)} Add value condition</button>
      </div>
    `;
  }

  return `
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${conds.map((c, idx) => {
        const attr = String(c.attribute || "").trim();
        const isCustom = Boolean(c.customAttr || (attr && !discSet.has(attr)));
        const selVal = isCustom ? "__custom__" : attr;
        const unit = inferUnitForCondition(snapshot, ents, c);
        const cov = analyzeConditionCoverage(snapshot, ents, c);
        const isBin = c.value_type === "binary_on" || c.value_type === "binary_off";
        const canRemove = conds.length > 1 || anyHealth;

        return `
          ${idx > 0 ? '<div class="or-sep">OR</div>' : ""}
          <div class="cond-card">
            <div class="cond-head">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span style="font-size:11px;font-weight:700;color:var(--sa-muted);text-transform:uppercase;">Condition ${idx + 1}</span>
                <select class="attr-select ${attr || isCustom ? "active" : ""}" data-cond-attr="${idx}" aria-label="Watch main state or attribute">
                  <option value="" ${selVal === "" ? "selected" : ""}>Field: State (main)</option>
                  ${discAttrs.length ? `
                    <optgroup label="Discovered Attributes">
                      ${discAttrs.map((a) => `
                        <option value="${esc(a.name)}" ${selVal === a.name ? "selected" : ""}>
                          Attr: ${esc(a.name)}${a.total > 1 ? ` (${a.count}/${a.total})` : ""}
                        </option>
                      `).join("")}
                    </optgroup>
                  ` : ""}
                  <optgroup label="Custom">
                    <option value="__custom__" ${selVal === "__custom__" ? "selected" : ""}>Custom attribute…</option>
                  </optgroup>
                </select>
              </div>
              ${canRemove ? `<button class="cond-del" data-action="cond-del" data-idx="${idx}">Remove</button>` : ""}
            </div>

            ${isCustom ? `
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="font-size:12px;color:var(--sa-muted);white-space:nowrap;">Attribute:</span>
                <input class="input" style="min-height:36px;padding:6px 10px;font-size:13px;" data-cond-custom-attr="${idx}" placeholder="e.g. battery_level, current_position" value="${esc(attr)}" />
              </div>
            ` : ""}

            <div class="cond-inputs" style="${isBin ? "grid-template-columns:1fr;" : ""}">
              <select data-cond-vtype="${idx}">
                ${[
                  ["numeric_above", "Goes Above (>)"],
                  ["numeric_below", "Drops Below (<)"],
                  ["binary_on", "Turns ON"],
                  ["binary_off", "Turns OFF"],
                  ["exact_state", "Matches State"],
                ].map(([k, l]) => `<option value="${k}" ${c.value_type === k ? "selected" : ""}>${l}</option>`).join("")}
              </select>
              ${c.value_type === "numeric_above" || c.value_type === "numeric_below" ? `
                <div style="display:flex;gap:8px;align-items:center;">
                  <input type="number" step="0.5" class="input ${errors[`cond_${idx}`] ? "invalid" : ""}" data-cond-threshold="${idx}" value="${esc(c.threshold ?? 0)}" />
                  ${unit ? `<span class="pill pill-muted">${esc(unit)}</span>` : ""}
                </div>
              ` : c.value_type === "exact_state" ? `
                <input class="input ${errors[`cond_${idx}`] ? "invalid" : ""}" data-cond-target="${idx}" placeholder="e.g. low, critical, jammed" value="${esc(c.target_state || "")}" />
              ` : ""}
            </div>

            ${c.value_type === "exact_state" ? `
              <div style="font-size:11.5px;color:var(--sa-muted);">Comma-separated values match any (case-insensitive).</div>
            ` : ""}

            ${errors[`cond_${idx}`] ? `<div class="field-err">${esc(errors[`cond_${idx}`])}</div>` : ""}

            ${cov.kind === "partial" || cov.kind === "none" ? `
              <div class="cov-strip ${cov.kind === "none" ? "warn" : ""}">
                <div>
                  ${cov.kind === "none"
                    ? `None of the ${cov.total} selected sensors currently match (${cov.missingAttr ? `${cov.missingAttr} missing "${esc(attr)}"` : `${cov.nonNumeric} non-numeric`}).`
                    : `Applies to <b>${cov.matched} of ${cov.total}</b> sensors — ${cov.nonNumeric ? `${cov.nonNumeric} text sensor${cov.nonNumeric === 1 ? "" : "s"} skipped safely` : `${cov.missingAttr} without "${esc(attr)}" skipped safely`}.`}
                </div>
                ${cov.hasNumericAndText && canSuggestLowText ? `
                  <div>
                    <button class="chip" style="min-height:30px;padding:3px 10px;font-size:12px;border-color:var(--sa-primary);color:var(--sa-primary);" data-action="suggest-low-text">
                      + Add Matches State: "low, critical"
                    </button>
                  </div>
                ` : ""}
              </div>
            ` : ""}
          </div>
        `;
      }).join("")}
      <button class="btn-add-cond" data-action="cond-add">+ Add another condition (OR)</button>
    </div>
  `;
}

export function renderEditorView(state) {
  const { snapshot, draft } = state;
  if (!draft) return "";
  const { form, editingId, pickerOpen, summaryExpanded, iconPickerOpen, confirmDelete, confirmDiscard, errors } = draft;
  const map = entityMap(snapshot);
  const devices = snapshot?.devices || [];
  const ents = form.entities || [];
  const singleEnt = ents.length === 1 ? map[ents[0]] : null;
  const activeSet = activeDeviceSet(snapshot);
  const selectedDevs = (form.devices || []).filter((s) => activeSet.has(s));
  const showHyst = hasNumericCondition(form);
  const healthOnly = !(form.conditions || []).length;

  return `
    <div class="editor-wrap">
      ${confirmDiscard ? `
        <div class="discard-bar">
          <span style="font-size:13px;font-weight:600;">Discard unsaved changes?</span>
          <div style="display:flex;gap:8px;">
            <button class="btn-sec" style="min-height:36px;" data-action="discard-cancel">Keep Editing</button>
            <button class="btn-danger solid" style="min-height:36px;" data-action="discard-confirm">Discard</button>
          </div>
        </div>
      ` : ""}

      <div class="editor-grid">
        <div class="editor-left">
          <!-- 1. WATCH -->
          <section class="sec-card">
            <div class="sec-card-head">
              <div class="sec-badge">
                <span class="step-num">1</span>
                <span class="sec-title">What to Watch</span>
              </div>
              ${!pickerOpen && ents.length ? `
                <button class="btn-sec" style="min-height:34px;padding:5px 12px;font-size:12px;" data-action="picker-open">Edit Sensors</button>
              ` : ""}
            </div>

            ${!pickerOpen && ents.length ? `
              <div class="sub-box" style="gap:10px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
                  <div class="row-left">
                    <div class="row-icon pill-primary">${renderIcon(form.icon, 20)}</div>
                    <div class="row-text">
                      <div class="row-title">${singleEnt ? esc(singleEnt.name) : `${ents.length} sensors selected`}</div>
                      <div class="row-sub">${singleEnt ? esc(singleEnt.id) : esc(countEntityMix(snapshot, ents))}</div>
                    </div>
                  </div>
                  ${singleEnt ? `
                    <span class="pill pill-muted" data-slot="target-live-value">${esc(singleEnt.value ?? "—")}${esc(singleEnt.unit || "")}</span>
                  ` : ""}
                </div>
                ${ents.length > 1 ? `
                  <div class="chips" style="gap:6px;">
                    ${ents.slice(0, summaryExpanded ? ents.length : 4).map((eid) => {
                      const e = map[eid];
                      return `<span class="pill pill-muted">${esc(e?.name || eid)} <b>${esc(e?.value ?? "")}${esc(e?.unit || "")}</b></span>`;
                    }).join("")}
                    ${ents.length > 4 ? `
                      <button type="button" class="pill pill-primary" style="border:0;cursor:pointer;" data-action="summary-expand">
                        ${summaryExpanded ? "Show less" : `+${ents.length - 4} more`}
                      </button>
                    ` : ""}
                  </div>
                ` : ""}
              </div>
            ` : `
              <div class="search-wrap">
                <span class="search-icon">${renderIcon("search", 16)}</span>
                <input id="picker-search" class="input search" placeholder="Search sensors, batteries, locks, climate..." value="${esc(draft.pickerQuery)}" />
              </div>
              <div data-slot="picker-results" style="display:flex;flex-direction:column;gap:10px;">
                ${renderPickerResults(draft, snapshot)}
              </div>
            `}
            ${errors.target ? `<div class="field-err">${esc(errors.target)}</div>` : ""}
          </section>

          <!-- 2. TRIGGER -->
          <section class="sec-card">
            <div class="sec-card-head">
              <div class="sec-badge">
                <span class="step-num">2</span>
                <span class="sec-title">Trigger Conditions</span>
              </div>
            </div>

            <div class="name-icon-row">
              <button class="icon-btn" data-action="icon-picker-toggle" title="Choose icon" aria-label="Choose icon">
                ${renderIcon(form.icon, 20)}
              </button>
              <div>
                <div class="field-lbl">Alert Name</div>
                <input class="input" data-field="name" value="${esc(form.name)}" placeholder="e.g. Low Battery" />
              </div>
            </div>

            ${iconPickerOpen ? `
              <div class="icon-grid">
                ${CURATED_ICONS.map((ic) => `
                  <button class="icon-opt ${form.icon === ic ? "on" : ""}" data-action="pick-icon" data-icon="${esc(ic)}" title="${esc(ic)}">
                    ${renderIcon(ic, 20)}
                  </button>
                `).join("")}
              </div>
            ` : ""}

            <div data-slot="conditions">
              ${renderConditionsSection(draft, snapshot)}
            </div>
            ${errors.conditions ? `<div class="field-err">${esc(errors.conditions)}</div>` : ""}

            ${showHyst ? `
              <div>
                <div class="field-lbl">Hysteresis Buffer</div>
                <input type="number" step="0.5" min="0" class="input" data-field="hysteresis" value="${esc(form.hysteresis)}" />
                <div class="field-help">Recovery buffer per sensor before clearing (prevents rapid flip-flop near threshold).</div>
              </div>
            ` : ""}

            <div class="sub-box">
              <div class="opt-row">
                <div>
                  <div style="font-size:13.5px;font-weight:600;">Warn if Unavailable / Offline</div>
                  <div style="font-size:12px;color:var(--sa-muted);">Alert per sensor when state becomes unavailable</div>
                </div>
                <button class="toggle" data-action="editor-toggle" data-key="watch_offline" data-on="${Boolean(form.watch_offline)}"><span></span></button>
              </div>
              ${form.watch_offline ? `
                <div class="opt-row" style="border-top:1px solid var(--sa-border);padding-top:10px;">
                  <span style="font-size:13px;color:var(--sa-muted);">Offline Grace Time</span>
                  <select data-field-int="offline_mins">
                    ${OFFLINE_MINS_OPTIONS.map((m) => `<option value="${m}" ${Number(form.offline_mins || 30) === m ? "selected" : ""}>${m} min</option>`).join("")}
                  </select>
                </div>
              ` : ""}

              <div class="opt-row" style="border-top:1px solid var(--sa-border);padding-top:10px;">
                <div>
                  <div style="font-size:13.5px;font-weight:600;">Warn if State is Unknown</div>
                  <div style="font-size:12px;color:var(--sa-muted);">Alert per sensor when state reports unknown</div>
                </div>
                <button class="toggle" data-action="editor-toggle" data-key="watch_unknown" data-on="${Boolean(form.watch_unknown)}"><span></span></button>
              </div>
              ${form.watch_unknown ? `
                <div class="opt-row" style="border-top:1px solid var(--sa-border);padding-top:10px;">
                  <span style="font-size:13px;color:var(--sa-muted);">Unknown Grace Time</span>
                  <select data-field-int="unknown_mins">
                    ${OFFLINE_MINS_OPTIONS.map((m) => `<option value="${m}" ${Number(form.unknown_mins || 30) === m ? "selected" : ""}>${m} min</option>`).join("")}
                  </select>
                </div>
              ` : ""}
            </div>

            <div class="sub-box">
              <div class="opt-row">
                <div>
                  <div style="font-size:13.5px;font-weight:600;">Active Schedule</div>
                  <div style="font-size:12px;color:var(--sa-muted);">Only trigger alert during specific days and hours</div>
                </div>
                <button class="toggle" data-action="editor-toggle" data-key="schedule_enabled" data-on="${Boolean(form.schedule_enabled)}"><span></span></button>
              </div>
              ${form.schedule_enabled ? `
                <div style="border-top:1px solid var(--sa-border);padding-top:10px;display:flex;flex-direction:column;gap:10px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                    <span class="field-lbl" style="margin:0;">ACTIVE DAYS</span>
                    <div style="display:flex;gap:4px;">
                      <button type="button" class="btn-ghost" style="min-height:28px;padding:2px 8px;font-size:12px;color:var(--sa-primary);" data-action="sched-preset" data-preset="all">All</button>
                      <button type="button" class="btn-ghost" style="min-height:28px;padding:2px 8px;font-size:12px;color:var(--sa-primary);" data-action="sched-preset" data-preset="weekdays">Weekdays</button>
                      <button type="button" class="btn-ghost" style="min-height:28px;padding:2px 8px;font-size:12px;color:var(--sa-primary);" data-action="sched-preset" data-preset="weekends">Weekends</button>
                    </div>
                  </div>
                  <div class="chips" style="gap:6px;">
                    ${WEEKDAY_OPTIONS.map(([key, lbl]) => {
                      const on = (form.schedule_days || []).includes(key);
                      return `<button type="button" class="chip ${on ? "on" : ""}" style="min-height:34px;padding:5px 10px;font-size:12.5px;" data-action="sched-day" data-day="${key}">${lbl}</button>`;
                    }).join("")}
                  </div>
                  ${errors.schedule_days ? `<div class="field-err">${esc(errors.schedule_days)}</div>` : ""}
                  <div class="opt-row">
                    <span style="font-size:13px;color:var(--sa-muted);">Active Hours</span>
                    <div class="time-range">
                      <input type="time" class="input time-input" data-field="schedule_start" value="${esc(form.schedule_start || "08:00")}" />
                      <span style="color:var(--sa-muted);font-size:12px;">–</span>
                      <input type="time" class="input time-input" data-field="schedule_end" value="${esc(form.schedule_end || "22:00")}" />
                    </div>
                  </div>
                  <div class="field-help" style="margin:0;">Outside this window, the alert will not trigger and state changes are ignored. Supports overnight ranges (e.g. 22:00–07:00).</div>
                </div>
              ` : ""}
            </div>
          </section>
        </div>

        <div class="editor-right">
          <div data-slot="live-summary">${renderLiveSummaryCard(draft, snapshot)}</div>

          <!-- 3. NOTIFY -->
          <section class="sec-card">
            <div class="sec-card-head">
              <div class="sec-badge">
                <span class="step-num">3</span>
                <span class="sec-title">Notify &amp; Timing</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="font-size:12px;color:var(--sa-muted);">${selectedDevs.length} selected</span>
                ${devices.length >= 2 ? `
                  <button class="btn-ghost" style="min-height:32px;padding:4px 8px;font-size:12px;color:var(--sa-primary);" data-action="devs-toggle-all">
                    ${selectedDevs.length === devices.length ? "Clear" : "All"}
                  </button>
                ` : ""}
              </div>
            </div>

            <div class="card-group">
              ${devices.map((d) => {
                const on = selectedDevs.includes(d.service);
                return `
                  <div class="card-row static" style="cursor:pointer;" data-action="pick-dev" data-svc="${esc(d.service)}">
                    <div class="row-left">
                      <span class="pill pill-muted">${PLAT_LABEL[d.platform] || "Notify"}</span>
                      <div class="row-text">
                        <div class="row-title">${esc(d.label)}</div>
                        <div class="row-sub">${esc(d.model || d.service)}</div>
                      </div>
                    </div>
                    <span class="check-circle ${on ? "on" : ""}">${on ? renderIcon("check", 14) : ""}</span>
                  </div>
                `;
              }).join("") || '<div style="padding:14px;font-size:13px;color:var(--sa-muted);">No active notification devices available.</div>'}
            </div>

            ${!healthOnly ? `
              <div>
                <div class="field-lbl">Wait before notifying phones</div>
                <div class="chips">
                  ${DELAY_OPTIONS.map(([lblTxt, val]) => `<button class="chip ${form.delay === val ? "on" : ""}" data-action="pick-delay" data-val="${val}">${lblTxt}</button>`).join("")}
                </div>
                <div class="field-help">Must stay triggered this long before pushing (cancels if it clears early).</div>
              </div>
            ` : `
              <div style="font-size:12px;color:var(--sa-muted);background:var(--sa-surface);padding:9px 11px;border-radius:10px;border:1px solid var(--sa-border);">
                Offline &amp; Unknown grace times in Step 2 control notification delay.
              </div>
            `}

            <div class="sub-box">
              <div class="opt-row">
                <span style="font-size:13.5px;font-weight:500;">Repeat Reminder</span>
                <select data-field-select="repeat">
                  ${REPEAT_OPTIONS.map(([val, lblTxt]) => `<option value="${val}" ${form.repeat === val ? "selected" : ""}>${lblTxt}</option>`).join("")}
                </select>
              </div>
              <div class="opt-row" style="border-top:1px solid var(--sa-border);padding-top:10px;">
                <div>
                  <div style="font-size:13.5px;font-weight:500;">Send Resolved Alert</div>
                  <div style="font-size:12px;color:var(--sa-muted);">Notify per sensor when it returns to normal</div>
                </div>
                <button class="toggle" data-action="editor-toggle" data-key="send_resolved" data-on="${form.send_resolved !== false}"><span></span></button>
              </div>
              <div class="opt-row" style="border-top:1px solid var(--sa-border);padding-top:10px;">
                <div>
                  <div style="font-size:13.5px;font-weight:500;">Urgent Alert</div>
                  <div style="font-size:12px;color:var(--sa-muted);">Break through Quiet Hours</div>
                </div>
                <button class="toggle" data-action="editor-toggle" data-key="urgent" data-on="${Boolean(form.urgent)}"><span></span></button>
              </div>
            </div>
          </section>

          ${editingId ? `
            <div class="danger-box">
              ${confirmDelete ? `
                <span style="font-size:13px;font-weight:600;color:var(--sa-err);">Delete this alert permanently?</span>
                <div style="display:flex;gap:8px;">
                  <button class="btn-sec" style="min-height:38px;" data-action="delete-cancel">Cancel</button>
                  <button class="btn-danger solid" style="min-height:38px;" data-action="delete-confirm">Delete</button>
                </div>
              ` : `
                <div>
                  <div style="font-size:13px;font-weight:600;">Delete Alert</div>
                  <div style="font-size:11.5px;color:var(--sa-muted);">Removes rule and its HA entity</div>
                </div>
                <button class="btn-danger" data-action="delete-ask">${renderIcon("trash", 15)} Delete</button>
              `}
            </div>
          ` : ""}
        </div>
      </div>

      <div class="mobile-save-bar">
        <button class="btn-sec" data-action="editor-back">Cancel</button>
        <button class="btn-primary" data-action="editor-save" ${draft.saving ? "disabled" : ""}>
          ${draft.saving ? "Saving..." : "Save Alert"}
        </button>
      </div>
    </div>
  `;
}
