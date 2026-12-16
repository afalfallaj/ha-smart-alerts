/**
 * Smart Alerts v0.3.0 — Modular Mobile-First Admin Manager Panel (<smart-alerts-panel>).
 * Pure ES Module Web Component using persistent Shadow DOM slots & delegated events.
 */

import { esc } from "./sa-icons.js?v=1.0.3";
import {
  ALL_WEEKDAYS,
  DEFAULT_TEMPLATES,
  activeDeviceSet,
  buildDashboardYaml,
  createDraft,
  isDirty,
  normalizeForSave,
  suggestDefaultsFromSelection,
  validateDraft,
} from "./sa-model.js?v=1.0.3";
import { STYLES } from "./sa-styles.js?v=1.0.3";
import {
  renderAlertLists,
  renderAlertsView,
  renderBottomNav,
  renderConditionsSection,
  renderDashboardGuide,
  renderEditorView,
  renderHistoryList,
  renderHistoryView,
  renderLiveSummaryCard,
  renderNotificationPreview,
  renderPickerResults,
  renderSettingsView,
  renderTopbar,
} from "./sa-views.js?v=1.0.3";

class SmartAlertsPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._narrow = false;
    this._view = "alerts";
    this._lastMainTab = "alerts";
    this._search = "";
    this._alertFilter = "all";
    this._historySearch = "";
    this._historyRule = "all";
    this._historyExpandedId = null;
    this._confirmClearHistory = false;
    this._snapshot = null;
    this._draft = null;
    this._tplDraft = null;
    this._focusedTplKey = "alert_title";
    this._previewScenario = "alert";
    this._dashMode = "all";
    this._dashAlertId = "";
    this._dashStyle = "banner";
    this._loading = false;
    this._mounted = false;
    this._lastSig = "";
    this._toastTimer = null;
    this._delTimer = null;
    this._tplSaveTimer = null;

    this._onClick = this._handleClick.bind(this);
    this._onInput = this._handleInput.bind(this);
    this._onChange = this._handleChange.bind(this);
    this._onFocusIn = this._handleFocusIn.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
  }

  connectedCallback() {
    if (!this._mounted) {
      this._mountShell();
      this._mounted = true;
    }
    window.addEventListener("keydown", this._onKeyDown);
    if (this._hass && !this._snapshot) {
      this._fetchSnapshot();
    }
  }

  disconnectedCallback() {
    window.removeEventListener("keydown", this._onKeyDown);
    clearTimeout(this._toastTimer);
    clearTimeout(this._delTimer);
    clearTimeout(this._tplSaveTimer);
  }

  set narrow(val) {
    const next = Boolean(val);
    if (this._narrow !== next) {
      this._narrow = next;
      const mb = this.shadowRoot?.querySelector("ha-menu-button");
      if (mb) mb.narrow = next;
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!hass) return;

    const sig = [
      hass.states?.["sensor.smart_alerts_active"]?.state,
      hass.states?.["sensor.smart_alerts_active"]?.last_updated,
      hass.states?.["switch.smart_alerts_master_mute"]?.state,
    ].join("|");

    if (!this._snapshot) {
      this._renderLoading();
      this._fetchSnapshot();
      this._lastSig = sig;
      return;
    }

    const mb = this.shadowRoot?.querySelector("ha-menu-button");
    if (mb) mb.hass = hass;

    if (sig !== this._lastSig) {
      this._lastSig = sig;
      this._fetchSnapshot();
    } else if (this._view === "editor" && this._draft) {
      this._patchEditorLiveValue();
    }
  }

  _mountShell() {
    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <div class="shell">
        <header class="topbar" data-slot="topbar"></header>
        <main class="viewport" data-slot="main"></main>
        <nav class="bottom-nav" data-slot="bottom-nav"></nav>
      </div>
      <div data-slot="toast" aria-live="polite"></div>
    `;
    this.shadowRoot.addEventListener("click", this._onClick);
    this.shadowRoot.addEventListener("input", this._onInput);
    this.shadowRoot.addEventListener("change", this._onChange);
    this.shadowRoot.addEventListener("focusin", this._onFocusIn);
  }

  _slot(name) {
    return this.shadowRoot?.querySelector(`[data-slot="${name}"]`);
  }

  _viewState() {
    return {
      view: this._view,
      search: this._search,
      alertFilter: this._alertFilter,
      historySearch: this._historySearch,
      historyRule: this._historyRule,
      historyExpandedId: this._historyExpandedId,
      confirmClearHistory: this._confirmClearHistory,
      snapshot: this._snapshot,
      draft: this._draft,
      tplDraft: this._tplDraft,
      focusedTplKey: this._focusedTplKey,
      previewScenario: this._previewScenario,
      dashMode: this._dashMode,
      dashAlertId: this._dashAlertId,
      dashStyle: this._dashStyle,
    };
  }

  async _ws(type, payload = {}) {
    if (!this._hass) return null;
    try {
      return await this._hass.callWS({ type, ...payload });
    } catch (err) {
      this._showToast(err?.message || "Action failed");
      return null;
    }
  }

  async _fetchSnapshot() {
    if (!this._hass || this._loading) return;
    this._loading = true;
    try {
      const snap = await this._ws("smart_alerts/get_snapshot");
      if (!snap) return;
      this._snapshot = snap;
      if (!this._tplDraft) {
        this._tplDraft = { ...DEFAULT_TEMPLATES, ...(snap.settings?.templates || {}) };
      }
      if (!this._dashAlertId && snap.alerts?.length) {
        this._dashAlertId = snap.alerts[0].id;
      }
      if (this._view === "editor") {
        this._patchEditorLiveValue();
        this._patchLiveSummary();
      } else if (this._view === "settings" && this.shadowRoot?.activeElement?.classList?.contains("tpl-input")) {
        // Never rebuild Settings inputs while user is typing in templates
        const dash = this._slot("dashboard-guide");
        if (dash) dash.innerHTML = renderDashboardGuide(this._viewState());
      } else {
        this._renderAll();
      }
    } finally {
      this._loading = false;
    }
  }

  _renderLoading() {
    const main = this._slot("main");
    if (main && !this._snapshot) {
      main.innerHTML = '<div style="padding:48px;text-align:center;color:var(--sa-muted);">Loading Smart Alerts…</div>';
    }
  }

  _renderAll({ resetScroll = false } = {}) {
    if (!this._mounted) return;
    const state = this._viewState();

    const top = this._slot("topbar");
    const main = this._slot("main");
    const nav = this._slot("bottom-nav");

    if (top) {
      top.innerHTML = renderTopbar(state);
      const mb = top.querySelector("ha-menu-button");
      if (mb && this._hass) {
        mb.hass = this._hass;
        mb.narrow = this._narrow;
      }
    }

    if (main) {
      if (this._view === "editor") {
        main.innerHTML = renderEditorView(state);
      } else if (this._view === "history") {
        main.innerHTML = renderHistoryView(state);
      } else if (this._view === "settings") {
        main.innerHTML = renderSettingsView(state);
      } else {
        main.innerHTML = renderAlertsView(state);
      }
    }

    if (nav) {
      if (this._view === "editor") {
        nav.classList.add("hidden");
        nav.innerHTML = "";
      } else {
        nav.classList.remove("hidden");
        nav.innerHTML = renderBottomNav(state);
      }
    }

    if (resetScroll && typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  _patchEditorPreserveScroll() {
    const scrollY = typeof window !== "undefined" ? window.scrollY : 0;
    this._renderAll({ resetScroll: false });
    if (typeof window !== "undefined") {
      window.scrollTo({ top: scrollY, behavior: "instant" });
    }
  }

  _patchLiveSummary() {
    if (!this._draft || this._view !== "editor") return;
    const sumSlot = this._slot("live-summary");
    if (sumSlot) sumSlot.innerHTML = renderLiveSummaryCard(this._draft, this._snapshot);
    const dirtySlot = this._slot("dirty-badge");
    if (dirtySlot) {
      dirtySlot.innerHTML = isDirty(this._draft) ? '<span class="pill pill-warn">Unsaved</span>' : "";
    }
  }

  _patchConditionsAndSummary() {
    if (!this._draft || this._view !== "editor") return;
    const condSlot = this._slot("conditions");
    if (condSlot) condSlot.innerHTML = renderConditionsSection(this._draft, this._snapshot);
    this._patchLiveSummary();
  }

  _patchEditorLiveValue() {
    const valSlot = this._slot("target-live-value");
    if (!valSlot || !this._draft || !this._hass) return;
    const ents = this._draft.form.entities || [];
    if (ents.length === 1) {
      const st = this._hass.states?.[ents[0]];
      if (st) {
        const u = st.attributes?.unit_of_measurement || "";
        valSlot.textContent = `${st.state}${u}`;
      }
    }
  }

  _showToast(msg) {
    const slot = this._slot("toast");
    if (!slot) return;
    slot.innerHTML = msg ? `<div class="toast">${esc(msg)}</div>` : "";
    clearTimeout(this._toastTimer);
    if (msg) {
      this._toastTimer = setTimeout(() => {
        if (slot) slot.innerHTML = "";
      }, 2800);
    }
  }

  _openEditor(alertId = null) {
    if (this._view !== "editor") {
      this._lastMainTab = this._view;
    }
    this._draft = createDraft(this._snapshot, alertId);
    this._view = "editor";
    this._renderAll({ resetScroll: true });
    if (!alertId && this._draft.pickerOpen) {
      requestAnimationFrame(() => this.shadowRoot?.getElementById("picker-search")?.focus());
    }
  }

  _attemptLeaveEditor() {
    if (!this._draft) {
      this._view = this._lastMainTab || "alerts";
      this._renderAll({ resetScroll: true });
      return;
    }
    if (isDirty(this._draft) && !this._draft.confirmDiscard) {
      this._draft.confirmDiscard = true;
      this._patchEditorPreserveScroll();
      if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    this._draft = null;
    this._view = this._lastMainTab || "alerts";
    this._renderAll({ resetScroll: true });
  }

  async _saveEditor() {
    const draft = this._draft;
    if (!draft || draft.saving) return;

    const errors = validateDraft(draft.form);
    if (Object.keys(errors).length) {
      draft.errors = errors;
      this._patchEditorPreserveScroll();
      this._showToast(Object.values(errors)[0]);
      const firstErr = this.shadowRoot?.querySelector(".field-err, .invalid");
      firstErr?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    draft.saving = true;
    draft.errors = {};
    this._renderAll({ resetScroll: false });

    const payload = normalizeForSave(draft.form, this._snapshot);
    const res = await this._ws("smart_alerts/save_alert", { alert: payload });
    draft.saving = false;

    if (res?.snapshot) {
      this._snapshot = res.snapshot;
      this._draft = null;
      this._view = "alerts";
      this._lastMainTab = "alerts";
      this._renderAll({ resetScroll: true });
      this._showToast(`Saved "${payload.name}"`);
    } else {
      this._patchEditorPreserveScroll();
    }
  }

  async _confirmDelete() {
    const id = this._draft?.editingId;
    if (!id) return;
    const res = await this._ws("smart_alerts/delete_alert", { alert_id: id });
    if (res?.snapshot) {
      this._snapshot = res.snapshot;
      this._draft = null;
      this._view = "alerts";
      this._renderAll({ resetScroll: true });
      this._showToast("Alert deleted");
    }
  }

  _scheduleTemplateSave() {
    clearTimeout(this._tplSaveTimer);
    this._tplSaveTimer = setTimeout(() => this._flushTemplateSave(), 450);
  }

  async _flushTemplateSave() {
    if (!this._tplDraft) return;
    const res = await this._ws("smart_alerts/update_settings", {
      settings: { templates: { ...this._tplDraft } },
    });
    if (res?.snapshot) {
      this._snapshot = res.snapshot;
    }
  }

  async _handleClick(e) {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    const act = el.dataset.action;

    if (act === "nav") {
      this._view = el.dataset.tab || "alerts";
      this._lastMainTab = this._view;
      this._confirmClearHistory = false;
      this._renderAll({ resetScroll: true });
      if (this._view === "history") {
        this._fetchSnapshot();
      }
      return;
    }

    if (act === "hist-expand") {
      const id = el.dataset.evid || null;
      this._historyExpandedId = this._historyExpandedId === id ? null : id;
      const slot = this._slot("history-list");
      if (slot) slot.innerHTML = renderHistoryList(this._viewState());
      return;
    }

    if (act === "hist-clear-ask") {
      this._confirmClearHistory = true;
      this._patchEditorPreserveScroll();
      return;
    }

    if (act === "hist-clear-cancel") {
      this._confirmClearHistory = false;
      this._patchEditorPreserveScroll();
      return;
    }

    if (act === "hist-clear-confirm") {
      const res = await this._ws("smart_alerts/clear_history");
      if (res?.snapshot) {
        this._snapshot = res.snapshot;
        this._confirmClearHistory = false;
        this._historyExpandedId = null;
        this._showToast("Alert history cleared");
        this._renderAll({ resetScroll: true });
      }
      return;
    }

    if (act === "hist-reset-filters") {
      this._historySearch = "";
      this._historyRule = "all";
      this._patchEditorPreserveScroll();
      return;
    }

    if (act === "alert-filter") {
      this._alertFilter = el.dataset.filter || "all";
      this._patchEditorPreserveScroll();
      return;
    }

    if (act === "new-alert") {
      this._openEditor(null);
      return;
    }

    if (act === "edit-alert") {
      this._openEditor(el.dataset.id || null);
      return;
    }

    if (act === "toggle-alert") {
      e.stopPropagation();
      const res = await this._ws("smart_alerts/toggle_alert", {
        alert_id: el.dataset.id,
        enabled: el.dataset.cur !== "true",
      });
      if (res?.snapshot) {
        this._snapshot = res.snapshot;
        this._patchEditorPreserveScroll();
      }
      return;
    }

    if (act === "ack-alert") {
      const cur = el.dataset.cur === "true";
      const res = await this._ws("smart_alerts/ack", {
        alert_id: el.dataset.id,
        entity_id: el.dataset.eid || null,
        acked: !cur,
      });
      if (res?.snapshot) {
        this._snapshot = res.snapshot;
        this._showToast(!cur ? "Alert acknowledged" : "Alert un-acknowledged");
        this._patchEditorPreserveScroll();
      }
      return;
    }

    if (act === "snooze-alert") {
      const cur = el.dataset.cur === "true";
      const res = await this._ws("smart_alerts/snooze", {
        alert_id: el.dataset.id,
        entity_id: el.dataset.eid || null,
        minutes: cur ? 0 : 120,
      });
      if (res?.snapshot) {
        this._snapshot = res.snapshot;
        this._showToast(cur ? "Snooze cleared" : "Snoozed for 2 hours");
        this._patchEditorPreserveScroll();
      }
      return;
    }

    if (act === "setting-bool") {
      const key = el.dataset.key;
      const cur = el.dataset.cur === "true";
      const res = await this._ws("smart_alerts/update_settings", { settings: { [key]: !cur } });
      if (res?.snapshot) {
        this._snapshot = res.snapshot;
        this._patchEditorPreserveScroll();
      }
      return;
    }

    if (act === "preview-sc") {
      this._previewScenario = el.dataset.sc || "alert";
      const slot = this._slot("notification-preview");
      if (slot) slot.innerHTML = renderNotificationPreview(this._viewState());
      return;
    }

    if (act === "reset-tpls") {
      this._tplDraft = { ...DEFAULT_TEMPLATES };
      const res = await this._ws("smart_alerts/update_settings", {
        settings: { templates: { ...DEFAULT_TEMPLATES } },
      });
      if (res?.snapshot) {
        this._snapshot = res.snapshot;
        this._showToast("Notification templates reset to defaults");
        this._patchEditorPreserveScroll();
      }
      return;
    }

    if (act === "insert-var") {
      const tok = el.dataset.tok;
      const key = this._focusedTplKey || "alert_title";
      const inp = this.shadowRoot?.querySelector(`.tpl-input[data-tpl-key="${key}"]`);
      if (inp) {
        const start = inp.selectionStart ?? inp.value.length;
        const end = inp.selectionEnd ?? inp.value.length;
        inp.value = inp.value.slice(0, start) + tok + inp.value.slice(end);
        this._tplDraft = { ...(this._tplDraft || DEFAULT_TEMPLATES), [key]: inp.value };
        const pos = start + tok.length;
        inp.focus();
        inp.setSelectionRange(pos, pos);
        const slot = this._slot("notification-preview");
        if (slot) slot.innerHTML = renderNotificationPreview(this._viewState());
        const resetBtn = this.shadowRoot?.getElementById("btn-reset-tpl");
        if (resetBtn) resetBtn.style.opacity = "1";
        this._scheduleTemplateSave();
      }
      return;
    }

    if (act === "test-device") {
      await this._ws("smart_alerts/test_device", { service: el.dataset.svc });
      this._showToast(`Test sent to ${el.dataset.lbl}`);
      return;
    }

    if (act === "dash-mode") {
      this._dashMode = el.dataset.mode || "all";
      const slot = this._slot("dashboard-guide");
      if (slot) slot.innerHTML = renderDashboardGuide(this._viewState());
      return;
    }

    if (act === "dash-style") {
      this._dashStyle = el.dataset.style || "banner";
      const slot = this._slot("dashboard-guide");
      if (slot) slot.innerHTML = renderDashboardGuide(this._viewState());
      return;
    }

    if (act === "copy-yaml") {
      const { yaml } = buildDashboardYaml(
        this._dashMode,
        this._dashAlertId,
        this._dashStyle,
        this._snapshot?.alerts || []
      );
      try {
        await navigator.clipboard?.writeText(yaml);
        this._showToast("Dashboard YAML copied");
      } catch {
        this._showToast("Select & copy the YAML above");
      }
      return;
    }

    // ---- Editor actions ----
    if (!this._draft) return;
    const draft = this._draft;
    const form = draft.form;

    if (act === "editor-back") {
      this._attemptLeaveEditor();
    } else if (act === "discard-cancel") {
      draft.confirmDiscard = false;
      this._patchEditorPreserveScroll();
    } else if (act === "discard-confirm") {
      this._draft = null;
      this._view = this._lastMainTab || "alerts";
      this._renderAll({ resetScroll: true });
    } else if (act === "editor-save") {
      this._saveEditor();
    } else if (act === "picker-open") {
      draft.pickerOpen = true;
      draft.pickerQuery = "";
      draft.pickerShowAll = false;
      this._patchEditorPreserveScroll();
      requestAnimationFrame(() => this.shadowRoot?.getElementById("picker-search")?.focus());
    } else if (act === "picker-done") {
      if (!(form.entities || []).length) return;
      suggestDefaultsFromSelection(form, this._snapshot);
      draft.pickerOpen = false;
      draft.errors = {};
      this._patchEditorPreserveScroll();
    } else if (act === "picker-cat") {
      draft.pickerCat = el.dataset.cat || "all";
      draft.pickerShowAll = false;
      const slot = this._slot("picker-results");
      if (slot) slot.innerHTML = renderPickerResults(draft, this._snapshot);
    } else if (act === "picker-show-all") {
      draft.pickerShowAll = true;
      const slot = this._slot("picker-results");
      if (slot) slot.innerHTML = renderPickerResults(draft, this._snapshot);
    } else if (act === "tray-expand") {
      draft.trayExpanded = !draft.trayExpanded;
      const slot = this._slot("picker-results");
      if (slot) slot.innerHTML = renderPickerResults(draft, this._snapshot);
    } else if (act === "summary-expand") {
      draft.summaryExpanded = !draft.summaryExpanded;
      this._patchEditorPreserveScroll();
    } else if (act === "picker-clear") {
      form.entities = [];
      this._patchEditorPreserveScroll();
    } else if (act === "toggle-entity") {
      const eid = el.dataset.eid;
      if (!eid) return;
      const idx = form.entities.indexOf(eid);
      if (idx >= 0) form.entities.splice(idx, 1);
      else form.entities.push(eid);
      draft.errors = {};
      const slot = this._slot("picker-results");
      if (slot) slot.innerHTML = renderPickerResults(draft, this._snapshot);
      this._patchConditionsAndSummary();
    } else if (act === "icon-picker-toggle") {
      draft.iconPickerOpen = !draft.iconPickerOpen;
      this._patchEditorPreserveScroll();
    } else if (act === "pick-icon") {
      form.icon = el.dataset.icon || "mdi:alert-circle-outline";
      draft.iconPickerOpen = false;
      this._patchEditorPreserveScroll();
    } else if (act === "cond-add") {
      const conds = form.conditions;
      const last = conds[conds.length - 1] || {};
      const nextType =
        last.value_type === "numeric_above"
          ? "numeric_below"
          : last.value_type === "numeric_below"
            ? "numeric_above"
            : last.value_type === "binary_on"
              ? "binary_off"
              : "exact_state";
      conds.push({ attribute: "", value_type: nextType, threshold: 0, target_state: "" });
      draft.errors = {};
      this._patchEditorPreserveScroll();
    } else if (act === "suggest-low-text") {
      form.conditions.push({ attribute: "", value_type: "exact_state", threshold: 0, target_state: "low, critical" });
      draft.errors = {};
      this._patchEditorPreserveScroll();
    } else if (act === "cond-del") {
      const idx = parseInt(el.dataset.idx, 10);
      if (form.conditions.length > 1) {
        form.conditions.splice(idx, 1);
        draft.errors = {};
        this._patchEditorPreserveScroll();
      }
    } else if (act === "editor-toggle") {
      const k = el.dataset.key;
      form[k] = !(form[k] === true || (k === "send_resolved" && form[k] !== false));
      draft.errors = {};
      this._patchEditorPreserveScroll();
    } else if (act === "sched-day") {
      const day = el.dataset.day;
      if (!day) return;
      const cur = new Set(form.schedule_days || []);
      if (cur.has(day)) cur.delete(day);
      else cur.add(day);
      form.schedule_days = ALL_WEEKDAYS.filter((d) => cur.has(d));
      draft.errors = {};
      this._patchEditorPreserveScroll();
    } else if (act === "sched-preset") {
      const preset = el.dataset.preset;
      if (preset === "all") form.schedule_days = [...ALL_WEEKDAYS];
      else if (preset === "weekdays") form.schedule_days = ["mon", "tue", "wed", "thu", "fri"];
      else if (preset === "weekends") form.schedule_days = ["sat", "sun"];
      draft.errors = {};
      this._patchEditorPreserveScroll();
    } else if (act === "pick-dev") {
      const svc = el.dataset.svc;
      const arr = [...(form.devices || [])];
      const idx = arr.indexOf(svc);
      if (idx >= 0) arr.splice(idx, 1);
      else arr.push(svc);
      form.devices = arr;
      this._patchEditorPreserveScroll();
    } else if (act === "devs-toggle-all") {
      const all = (this._snapshot?.devices || []).map((d) => d.service);
      const active = activeDeviceSet(this._snapshot);
      const curCount = (form.devices || []).filter((s) => active.has(s)).length;
      form.devices = curCount === all.length ? [] : all;
      this._patchEditorPreserveScroll();
    } else if (act === "pick-delay") {
      form.delay = el.dataset.val || "5m";
      this._patchEditorPreserveScroll();
    } else if (act === "delete-ask") {
      draft.confirmDelete = true;
      this._patchEditorPreserveScroll();
      clearTimeout(this._delTimer);
      this._delTimer = setTimeout(() => {
        if (this._draft?.confirmDelete) {
          this._draft.confirmDelete = false;
          this._patchEditorPreserveScroll();
        }
      }, 6000);
    } else if (act === "delete-cancel") {
      draft.confirmDelete = false;
      clearTimeout(this._delTimer);
      this._patchEditorPreserveScroll();
    } else if (act === "delete-confirm") {
      clearTimeout(this._delTimer);
      await this._confirmDelete();
    }
  }

  _handleInput(e) {
    const target = e.target;
    if (target.id === "alert-search") {
      this._search = target.value;
      const slot = this._slot("alert-lists");
      if (slot) slot.innerHTML = renderAlertLists(this._viewState());
      return;
    }

    if (target.id === "history-search") {
      this._historySearch = target.value;
      const slot = this._slot("history-list");
      if (slot) slot.innerHTML = renderHistoryList(this._viewState());
      return;
    }

    if (target.classList?.contains("tpl-input")) {
      const k = target.dataset.tplKey;
      this._tplDraft = { ...(this._tplDraft || DEFAULT_TEMPLATES), [k]: target.value };
      const slot = this._slot("notification-preview");
      if (slot) slot.innerHTML = renderNotificationPreview(this._viewState());
      this._scheduleTemplateSave();
      return;
    }

    if (!this._draft) return;
    const draft = this._draft;
    const form = draft.form;

    if (target.id === "picker-search") {
      draft.pickerQuery = target.value;
      draft.pickerShowAll = false;
      const slot = this._slot("picker-results");
      if (slot) slot.innerHTML = renderPickerResults(draft, this._snapshot);
      return;
    }

    if (target.dataset.field) {
      form[target.dataset.field] = target.value;
      this._patchLiveSummary();
      return;
    }

    if (target.dataset.condThreshold !== undefined) {
      const idx = parseInt(target.dataset.condThreshold, 10);
      if (form.conditions[idx]) form.conditions[idx].threshold = target.value;
      this._patchLiveSummary();
      return;
    }

    if (target.dataset.condTarget !== undefined) {
      const idx = parseInt(target.dataset.condTarget, 10);
      if (form.conditions[idx]) form.conditions[idx].target_state = target.value;
      this._patchLiveSummary();
      return;
    }

    if (target.dataset.condCustomAttr !== undefined) {
      const idx = parseInt(target.dataset.condCustomAttr, 10);
      if (form.conditions[idx]) form.conditions[idx].attribute = target.value.trim();
      this._patchLiveSummary();
    }
  }

  async _handleChange(e) {
    const target = e.target;
    if (target.dataset.settingVal) {
      const res = await this._ws("smart_alerts/update_settings", {
        settings: { [target.dataset.settingVal]: target.value },
      });
      if (res?.snapshot) {
        this._snapshot = res.snapshot;
        this._patchEditorPreserveScroll();
      }
      return;
    }

    if (target.dataset.settingInt) {
      const val = parseInt(target.value, 10);
      if (Number.isFinite(val)) {
        const res = await this._ws("smart_alerts/update_settings", {
          settings: { [target.dataset.settingInt]: val },
        });
        if (res?.snapshot) {
          this._snapshot = res.snapshot;
          this._showToast(`Max history set to ${val} events`);
          this._patchEditorPreserveScroll();
        }
      }
      return;
    }

    if (target.hasAttribute("data-history-rule")) {
      this._historyRule = target.value || "all";
      const slot = this._slot("history-list");
      if (slot) slot.innerHTML = renderHistoryList(this._viewState());
      return;
    }

    if (target.classList?.contains("tpl-input")) {
      clearTimeout(this._tplSaveTimer);
      await this._flushTemplateSave();
      return;
    }

    if (target.hasAttribute("data-dash-alert")) {
      this._dashAlertId = target.value;
      const slot = this._slot("dashboard-guide");
      if (slot) slot.innerHTML = renderDashboardGuide(this._viewState());
      return;
    }

    if (!this._draft) return;
    const form = this._draft.form;

    if (target.dataset.condAttr !== undefined) {
      const idx = parseInt(target.dataset.condAttr, 10);
      const cond = form.conditions[idx];
      if (!cond) return;
      if (target.value === "__custom__") {
        cond.customAttr = true;
        cond.attribute = cond.attribute || "";
      } else {
        cond.customAttr = false;
        cond.attribute = target.value;
      }
      this._patchEditorPreserveScroll();
      return;
    }

    if (target.dataset.condVtype !== undefined) {
      const idx = parseInt(target.dataset.condVtype, 10);
      if (form.conditions[idx]) {
        const nextType = target.value;
        form.conditions[idx].value_type = nextType;
        if (nextType === "unavailable" || nextType === "unknown") {
          form.conditions[idx].attribute = "";
          form.conditions[idx].customAttr = false;
          form.conditions[idx].target_state = "";
          form.conditions[idx].threshold = 0;
        }
        this._patchEditorPreserveScroll();
      }
      return;
    }

    if (target.dataset.condGrace !== undefined) {
      const idx = parseInt(target.dataset.condGrace, 10);
      if (form.conditions[idx]) {
        form.conditions[idx].threshold = Math.max(0, parseInt(target.value, 10) || 0);
        this._patchLiveSummary();
      }
      return;
    }

    if (target.dataset.field) {
      form[target.dataset.field] = target.value;
      this._patchLiveSummary();
      return;
    }

    if (target.dataset.fieldSelect) {
      form[target.dataset.fieldSelect] = target.value;
      this._patchEditorPreserveScroll();
      return;
    }

    if (target.dataset.fieldInt) {
      form[target.dataset.fieldInt] = parseInt(target.value, 10);
      this._patchLiveSummary();
    }
  }

  _handleFocusIn(e) {
    if (e.target.classList?.contains("tpl-input")) {
      this._focusedTplKey = e.target.dataset.tplKey || "alert_title";
      const labels = {
        alert_title: "Alert Title",
        alert_message: "Alert Message",
        resolved_title: "Resolved Title",
        resolved_message: "Resolved Message",
      };
      const slot = this._slot("focused-tpl-field");
      if (slot) slot.textContent = labels[this._focusedTplKey] || "Alert Title";
    }
  }

  _handleKeyDown(e) {
    if (this._view !== "editor" || !this._draft) return;
    if (e.key === "Escape") {
      e.preventDefault();
      this._attemptLeaveEditor();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      this._saveEditor();
    }
  }
}

if (!customElements.get("smart-alerts-panel")) {
  customElements.define("smart-alerts-panel", SmartAlertsPanel);
}
