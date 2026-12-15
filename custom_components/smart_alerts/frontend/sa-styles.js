/**
 * Design tokens & responsive styles for Smart Alerts v0.3.0.
 * Zero nested scroll traps; seamless Light & Dark HA themes; >=44px mobile touch targets.
 */

export const STYLES = `
:host {
  display: block;
  min-height: 100%;
  --sa-bg: var(--primary-background-color, #111318);
  --sa-card: var(--card-background-color, #1c1f26);
  --sa-surface: var(--secondary-background-color, #171a21);
  --sa-border: var(--divider-color, rgba(128, 128, 128, 0.22));
  --sa-text: var(--primary-text-color, #eef2f6);
  --sa-muted: var(--secondary-text-color, #9aa4b8);
  --sa-primary: var(--primary-color, #03a9f4);
  --sa-on-primary: var(--text-primary-color, #ffffff);
  --sa-err: var(--error-color, #ef4444);
  --sa-warn: var(--warning-color, #f59e0b);
  --sa-ok: var(--success-color, #22c55e);

  --sa-r-sm: 10px;
  --sa-r-md: 14px;
  --sa-r-lg: 16px;
  --sa-ring: 0 0 0 3px color-mix(in srgb, var(--sa-primary) 24%, transparent);

  background: var(--sa-bg);
  color: var(--sa-text);
  font-family: var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif);
  -webkit-font-smoothing: antialiased;
  overflow-x: clip;
}
*, *::before, *::after { box-sizing: border-box; }

.shell { min-height: 100dvh; display: flex; flex-direction: column; }
.viewport { flex: 1; min-width: 0; }

/* Topbar */
.topbar {
  position: sticky; top: 0; z-index: 20; min-height: 56px;
  background: var(--sa-card); border-bottom: 1px solid var(--sa-border);
  padding: 8px 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
}
.top-left { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; }
.top-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.app-icon {
  width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--sa-primary) 16%, transparent); color: var(--sa-primary);
}
.title-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; }
h1 { margin: 0; font-size: 17px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.topbar .pill { white-space: nowrap; flex-shrink: 0; }

/* Segmented controls */
.seg {
  display: inline-flex; padding: 3px; border-radius: 12px;
  background: var(--sa-surface); border: 1px solid var(--sa-border);
}
.seg button {
  border: 0; background: transparent; color: var(--sa-muted);
  padding: 8px 14px; min-height: 36px; border-radius: 9px;
  font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap;
}
.seg button.on { background: var(--sa-primary); color: var(--sa-on-primary); }
.seg.full { display: grid; grid-template-columns: 1fr 1fr; width: 100%; }

/* Buttons */
button { font-family: inherit; }
.btn-primary {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  border: 0; border-radius: 12px; padding: 9px 16px; min-height: 40px;
  background: var(--sa-primary); color: var(--sa-on-primary);
  font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap;
}
.btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
.btn-sec {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  border: 1px solid var(--sa-border); border-radius: 12px; padding: 8px 12px; min-height: 40px;
  background: var(--sa-card); color: var(--sa-text);
  font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap;
}
.btn-sec:hover { border-color: var(--sa-primary); }
.btn-ghost {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  border: 0; border-radius: 10px; padding: 8px 10px; min-height: 38px;
  background: transparent; color: var(--sa-text); font-size: 13px; font-weight: 600; cursor: pointer;
}
.btn-ghost:hover { background: color-mix(in srgb, var(--sa-text) 8%, transparent); }
.btn-danger {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  border: 1px solid color-mix(in srgb, var(--sa-err) 38%, var(--sa-border));
  background: color-mix(in srgb, var(--sa-err) 10%, var(--sa-card));
  color: var(--sa-err); border-radius: 12px; padding: 10px 14px; min-height: 44px;
  font-size: 13px; font-weight: 600; cursor: pointer;
}
.btn-danger.solid { background: var(--sa-err); color: #fff; border-color: var(--sa-err); }
.btn-danger:disabled, .btn-sec:disabled { opacity: 0.45; cursor: not-allowed; pointer-events: none; }

/* Pills & Badges */
.pill {
  display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 10px;
  font-size: 12px; font-weight: 600; line-height: 1.3; max-width: 100%; white-space: nowrap;
}
.pill-err { background: color-mix(in srgb, var(--sa-err) 16%, transparent); color: var(--sa-err); }
.pill-warn { background: color-mix(in srgb, var(--sa-warn) 16%, transparent); color: var(--sa-warn); }
.pill-ok { background: color-mix(in srgb, var(--sa-ok) 16%, transparent); color: var(--sa-ok); }
.pill-primary { background: color-mix(in srgb, var(--sa-primary) 16%, transparent); color: var(--sa-primary); }
.pill-muted { background: color-mix(in srgb, var(--sa-text) 8%, transparent); color: var(--sa-muted); }

/* Main list & settings content */
.content {
  width: 100%; max-width: 880px; margin: 0 auto; padding: 16px 18px 36px;
  display: flex; flex-direction: column; gap: 16px; min-width: 0;
}
.content.settings-wide { max-width: 1040px; }
.sec-head {
  font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
  color: var(--sa-muted); padding: 0 4px; margin-bottom: 6px;
}
.card-group {
  border-radius: var(--sa-r-lg); border: 1px solid var(--sa-border);
  background: var(--sa-card); overflow: hidden;
}
.card-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 12px 14px; min-height: 60px; border-top: 1px solid var(--sa-border);
  cursor: pointer; transition: background 120ms;
}
.card-row:first-child { border-top: 0; }
.card-row:hover { background: color-mix(in srgb, var(--sa-text) 3%, transparent); }
.card-row.static { cursor: default; min-height: 54px; flex-wrap: wrap; }
.card-row.static:hover { background: transparent; }
.card-row.picked { background: color-mix(in srgb, var(--sa-primary) 11%, var(--sa-card)); }
.card-row.off { opacity: 0.56; }
.row-left { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; }
.row-icon {
  width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
}
.row-text { min-width: 0; flex: 1; }
.row-title { font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.row-sub {
  font-size: 12.5px; color: var(--sa-muted); margin-top: 2px;
  white-space: normal; line-height: 1.38; word-break: break-word;
}

/* Active banners */
.active-card {
  border-radius: var(--sa-r-lg); border: 1px solid; padding: 14px;
  display: flex; flex-direction: column; gap: 12px;
}
.active-card.err {
  background: color-mix(in srgb, var(--sa-err) 11%, var(--sa-card));
  border-color: color-mix(in srgb, var(--sa-err) 38%, var(--sa-border));
}
.active-card.warn {
  background: color-mix(in srgb, var(--sa-warn) 11%, var(--sa-card));
  border-color: color-mix(in srgb, var(--sa-warn) 38%, var(--sa-border));
}
.ok-banner {
  border-radius: var(--sa-r-lg); padding: 13px 14px; display: flex; align-items: center; gap: 10px;
  background: color-mix(in srgb, var(--sa-ok) 12%, var(--sa-card));
  border: 1px solid color-mix(in srgb, var(--sa-ok) 34%, var(--sa-border));
  font-size: 14px; font-weight: 500;
}
.act-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

/* Toggles & Checkboxes & Inputs */
.toggle {
  width: 46px; height: 28px; border-radius: 999px; border: 0; padding: 0; position: relative;
  flex-shrink: 0; cursor: pointer; transition: background 150ms;
  background: color-mix(in srgb, var(--sa-text) 22%, transparent);
}
.toggle[data-on="true"] { background: var(--sa-primary); }
.toggle span {
  position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%;
  background: var(--sa-card); transition: transform 150ms; box-shadow: 0 1px 3px rgba(0,0,0,0.25);
}
.toggle[data-on="true"] span { transform: translateX(18px); background: var(--sa-on-primary); }

.check-box {
  width: 22px; height: 22px; border-radius: 7px; border: 1.5px solid var(--sa-border);
  background: var(--sa-surface); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.check-box.on { background: var(--sa-primary); border-color: var(--sa-primary); color: var(--sa-on-primary); }

.search-wrap { position: relative; }
.search-icon {
  position: absolute; left: 12px; top: 50%; transform: translateY(-50%);
  color: var(--sa-muted); pointer-events: none; display: inline-flex;
}
.input, select {
  width: 100%; min-height: 42px; padding: 9px 12px; border-radius: 12px;
  border: 1px solid var(--sa-border); background-color: var(--sa-surface);
  color: var(--sa-text); font-size: 14px; font-family: inherit; outline: none;
  transition: border-color 120ms, box-shadow 120ms;
}
select {
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  padding-right: 36px;
  cursor: pointer;
  line-height: 1.3;
  text-overflow: ellipsis;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%238a94a6' stroke-width='2.3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 12px center;
  background-size: 15px 15px;
}
select option { background-color: var(--sa-card); color: var(--sa-text); }
.input.search { padding-left: 38px; border-radius: 14px; background-color: var(--sa-card); }
.input:focus, select:focus { border-color: var(--sa-primary); box-shadow: var(--sa-ring); }
.input.invalid { border-color: var(--sa-err); }
.input.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
.compact-select { width: auto; min-width: 100px; flex-shrink: 0; }
.time-range { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; flex-shrink: 0; }
.time-input { width: auto; min-width: 104px; min-height: 38px; padding: 6px 10px; font-size: 13.5px; }

/* Option B Compact Attribute Pill Select */
.attr-select {
  width: auto; min-height: 32px; height: 32px; max-width: 220px; padding: 4px 28px 4px 10px;
  border-radius: 8px; border: 1px solid var(--sa-border);
  background-color: var(--sa-card);
  background-position: right 8px center;
  background-size: 13px 13px;
  color: var(--sa-muted);
  font-size: 12px; font-weight: 600; cursor: pointer;
}
.attr-select.active {
  border-color: color-mix(in srgb, var(--sa-primary) 55%, var(--sa-border));
  background-color: color-mix(in srgb, var(--sa-primary) 14%, var(--sa-card));
  color: var(--sa-primary);
}

/* Chips & Filter Strips */
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.filter-strip { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
.filter-strip::-webkit-scrollbar { display: none; }
.chip {
  border: 1px solid var(--sa-border); background: var(--sa-surface); color: var(--sa-text);
  border-radius: 12px; padding: 7px 12px; min-height: 38px;
  font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap;
  display: inline-flex; align-items: center; gap: 5px;
}
.chip.on {
  border-color: var(--sa-primary);
  background: color-mix(in srgb, var(--sa-primary) 16%, var(--sa-card));
  color: var(--sa-primary);
}
.var-chip {
  border: 1px solid var(--sa-border); background: var(--sa-surface); color: var(--sa-primary);
  border-radius: 8px; padding: 5px 9px; min-height: 32px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; font-weight: 600;
  cursor: pointer; display: inline-flex; align-items: center;
}
.var-chip:hover {
  border-color: var(--sa-primary);
  background: color-mix(in srgb, var(--sa-primary) 12%, var(--sa-surface));
}
.check-circle {
  width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid var(--sa-border);
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.check-circle.on { background: var(--sa-primary); border-color: var(--sa-primary); color: var(--sa-on-primary); }

/* Coverage Hint Callout */
.cov-strip {
  border-radius: 10px; padding: 8px 10px; font-size: 12px; line-height: 1.4;
  display: flex; flex-direction: column; gap: 6px;
  background: color-mix(in srgb, var(--sa-primary) 9%, var(--sa-card));
  border: 1px solid color-mix(in srgb, var(--sa-primary) 24%, var(--sa-border));
}
.cov-strip.warn {
  background: color-mix(in srgb, var(--sa-warn) 12%, var(--sa-card));
  border-color: color-mix(in srgb, var(--sa-warn) 34%, var(--sa-border));
  color: var(--sa-warn);
}

/* Dashboard guide & code block */
.info-note {
  border-radius: var(--sa-r-lg); border: 1px solid var(--sa-border); background: var(--sa-card);
  padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0;
}
.dash-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; align-items: end; }
code { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; }
.code-block {
  margin: 0; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--sa-border);
  background: var(--sa-surface); color: var(--sa-text);
  font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; line-height: 1.45;
  max-width: 100%; overflow-x: auto; white-space: pre;
}

/* Templates 2-col grid */
.tpl-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); gap: 18px; align-items: start; }
.preview-card {
  background: var(--sa-card); border: 1px solid var(--sa-border); border-radius: 14px;
  padding: 14px; display: flex; align-items: flex-start; gap: 11px;
}

/* Alert History */
.hist-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.hist-title { font-size: 16px; font-weight: 700; }
.confirm-bar {
  border-radius: var(--sa-r-md); padding: 11px 14px;
  background: color-mix(in srgb, var(--sa-err) 11%, var(--sa-card));
  border: 1px solid color-mix(in srgb, var(--sa-err) 36%, var(--sa-border));
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
}
.search-row { display: flex; gap: 8px; align-items: center; }
.search-row .search-wrap { flex: 1; }
.rule-select { width: auto; min-width: 170px; max-width: 240px; border-radius: 14px; background-color: var(--sa-card); font-weight: 600; }
.hist-item { border-top: 1px solid var(--sa-border); }
.hist-item:first-child { border-top: 0; }
.hist-row {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  padding: 12px 14px; min-height: 60px; cursor: pointer; transition: background 120ms;
}
.hist-row:hover { background: color-mix(in srgb, var(--sa-text) 3%, transparent); }
.row-right {
  display: flex; flex-direction: column; align-items: flex-end; gap: 3px;
  flex-shrink: 0; text-align: right; padding-top: 1px;
}
.evt-time { font-size: 12.5px; font-weight: 600; color: var(--sa-text); white-space: nowrap; }
.evt-ago { font-size: 11.5px; color: var(--sa-muted); white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
.hist-detail {
  background: var(--sa-surface); border-top: 1px dashed var(--sa-border);
  padding: 11px 14px 12px 64px; display: flex; flex-direction: column; gap: 8px;
}
.detail-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px 14px; }
.detail-lbl { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--sa-muted); }
.detail-val { font-size: 12.5px; color: var(--sa-text); margin-top: 2px; word-break: break-word; }
.detail-val.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }

/* Bottom Nav (Mobile main views only) */
.bottom-nav {
  position: sticky; bottom: 0; z-index: 20; display: none; grid-template-columns: repeat(3, 1fr);
  background: var(--sa-card); border-top: 1px solid var(--sa-border);
}
.bottom-nav.hidden { display: none !important; }
.bottom-nav button {
  border: 0; background: transparent; color: var(--sa-muted); min-height: 58px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  font-size: 12px; font-weight: 600; cursor: pointer; position: relative;
}
.bottom-nav button.on { color: var(--sa-primary); }
.nav-badge {
  position: absolute; top: 6px; margin-left: 22px; padding: 1px 6px; border-radius: 999px;
  font-size: 11px; line-height: 15px; background: var(--sa-err); color: #fff;
}

/* ================= FULL-PAGE IN-PANEL EDITOR ================= */
.editor-wrap {
  width: 100%; max-width: 1120px; margin: 0 auto; padding: 18px 20px 44px;
  display: flex; flex-direction: column; gap: 16px; min-width: 0;
}
.editor-grid {
  display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 20px; align-items: start;
}
.editor-left, .editor-right { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.editor-right { position: sticky; top: 72px; }

.sec-card {
  border-radius: var(--sa-r-lg); border: 1px solid var(--sa-border);
  background: var(--sa-card); padding: 16px; display: flex; flex-direction: column; gap: 14px; min-width: 0;
}
.sec-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.sec-badge { display: flex; align-items: center; gap: 8px; }
.step-num {
  width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--sa-primary) 16%, transparent);
  color: var(--sa-primary); font-size: 12px; font-weight: 700;
}
.sec-title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: var(--sa-muted); }

.sub-box {
  border-radius: var(--sa-r-md); border: 1px solid var(--sa-border);
  background: var(--sa-surface); padding: 12px; display: flex; flex-direction: column; gap: 10px;
}
.cond-card {
  border-radius: 12px; border: 1px solid var(--sa-border); background: var(--sa-surface);
  padding: 12px; display: flex; flex-direction: column; gap: 10px;
}
.cond-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.cond-inputs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.cond-del {
  border: 0; background: transparent; color: var(--sa-muted); cursor: pointer;
  padding: 6px 10px; min-height: 36px; border-radius: 8px; font-size: 12px; font-weight: 600;
}
.cond-del:hover { color: var(--sa-err); background: color-mix(in srgb, var(--sa-err) 10%, transparent); }
.or-sep {
  display: flex; align-items: center; gap: 10px;
  font-size: 11px; font-weight: 700; color: var(--sa-muted); letter-spacing: .06em;
}
.or-sep::before, .or-sep::after { content: ""; flex: 1; height: 1px; background: var(--sa-border); }
.btn-add-cond {
  width: 100%; border: 1px dashed var(--sa-border); background: transparent;
  color: var(--sa-primary); border-radius: 12px; padding: 10px 12px; min-height: 44px;
  font-size: 13px; font-weight: 600; cursor: pointer;
}
.btn-add-cond:hover { border-color: var(--sa-primary); background: color-mix(in srgb, var(--sa-primary) 6%, transparent); }

.name-icon-row { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 10px; align-items: end; }
.icon-btn {
  width: 46px; height: 42px; border-radius: 12px; border: 1px solid var(--sa-border);
  background: var(--sa-surface); color: var(--sa-primary);
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.icon-btn:hover { border-color: var(--sa-primary); }
.icon-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); gap: 8px;
  padding: 10px; border-radius: 12px; border: 1px solid var(--sa-border); background: var(--sa-surface);
}
.icon-opt {
  height: 44px; border-radius: 10px; border: 1px solid transparent; background: var(--sa-card);
  color: var(--sa-text); display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.icon-opt.on {
  border-color: var(--sa-primary); color: var(--sa-primary);
  background: color-mix(in srgb, var(--sa-primary) 14%, var(--sa-card));
}

.field-lbl { font-size: 12px; font-weight: 600; color: var(--sa-muted); margin-bottom: 5px; }
.field-help { font-size: 11.5px; color: var(--sa-muted); margin-top: 4px; line-height: 1.4; }
.field-err { font-size: 12px; color: var(--sa-err); font-weight: 600; }

.opt-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; flex-wrap: wrap; }
.opt-row select { width: auto; min-width: 144px; flex-shrink: 0; }

.summary-card {
  border-radius: var(--sa-r-lg);
  border: 1px solid color-mix(in srgb, var(--sa-primary) 34%, var(--sa-border));
  background: color-mix(in srgb, var(--sa-primary) 7%, var(--sa-card));
  padding: 14px 16px; display: flex; flex-direction: column; gap: 10px;
}
.summary-text { font-size: 13.5px; line-height: 1.5; color: var(--sa-text); }
.warn-callout {
  border-radius: 10px; padding: 9px 11px; font-size: 12px; line-height: 1.4;
  background: color-mix(in srgb, var(--sa-warn) 14%, var(--sa-card));
  border: 1px solid color-mix(in srgb, var(--sa-warn) 36%, var(--sa-border));
  color: var(--sa-warn); font-weight: 500;
}
.discard-bar {
  border-radius: var(--sa-r-md); padding: 12px 14px;
  background: color-mix(in srgb, var(--sa-warn) 14%, var(--sa-card));
  border: 1px solid color-mix(in srgb, var(--sa-warn) 40%, var(--sa-border));
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
}
.danger-box {
  border-radius: var(--sa-r-lg); border: 1px solid color-mix(in srgb, var(--sa-err) 26%, var(--sa-border));
  background: var(--sa-card); padding: 14px 16px;
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
}

.mobile-save-bar {
  display: none; position: sticky; bottom: 0; z-index: 20;
  background: var(--sa-card); border-top: 1px solid var(--sa-border); padding: 10px 12px; gap: 10px;
}
.mobile-save-bar .btn-primary { flex: 1; min-height: 46px; font-size: 14px; }

/* Toast */
.toast {
  position: fixed; bottom: 72px; left: 50%; transform: translateX(-50%); z-index: 40;
  background: var(--sa-card); border: 1px solid var(--sa-primary); border-radius: 14px;
  padding: 10px 16px; font-size: 13px; font-weight: 600; box-shadow: 0 10px 25px rgba(0,0,0,0.35);
  max-width: 90vw; text-align: center;
}

@media (max-width: 879px) {
  .editor-grid, .tpl-grid { grid-template-columns: minmax(0, 1fr); }
  .editor-right { position: static; }
  .editor-wrap { padding: 12px 12px 24px; }
  .mobile-save-bar { display: flex; }
}
@media (max-width: 680px) {
  .desktop-nav { display: none !important; }
  .bottom-nav { display: grid; }
  .content { padding: 12px 12px 24px; }
  .cond-inputs { grid-template-columns: minmax(0, 1fr); }
  .search-row { flex-direction: column; align-items: stretch; }
  .rule-select { width: 100%; max-width: none; }
  .hist-detail { padding-left: 14px; }
  .input, select { font-size: 16px; }
  .attr-select { font-size: 12.5px; }
  .time-input { font-size: 15px; }
}
@media (max-width: 480px) {
  .topbar { padding: 8px 12px; gap: 6px; }
  .topbar .btn-primary { padding: 8px 11px; }
  .app-icon { width: 32px; height: 32px; }
}
`;
