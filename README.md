# <img src="https://raw.githubusercontent.com/afalfallaj/ha-smart-alerts/main/custom_components/smart_alerts/brand/icon.png" alt="logo" width="64"/> Smart Alerts for Home Assistant

[![HACS][hacs-badge]][hacs-url]
[![GitHub Release][release-badge]][release-url]
[![License][license-badge]](LICENSE)

**A zero-hardcoding, mobile-first alerting, history, and notification manager for Home Assistant.**

---

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Installation](#installation)
- [Configuration & Usage](#configuration--usage)
- [Entities & Services](#entities--services)
- [Dashboard Card Examples](#dashboard-card-examples)
- [Troubleshooting](#troubleshooting)
- [Requirements](#requirements)
- [Contributing](#contributing)
- [License](#license)
- [Disclaimer](#disclaimer)
- [Support](#support)

---

## Features

- **Built-in Admin Panel (`Smart Alerts` sidebar):** Clean 3-tab mobile-first UI (**Alerts**, **History**, **Settings**) with a guided 3-step **What to Watch → Trigger Conditions → Notify & Timing** editor.
- **Unified Multi-Sensor Rules:** Watch a single sensor or a group of sensors under one rule using OR conditions (`Goes Above`, `Drops Below`, `Turns ON`, `Turns OFF`, or comma-separated `Matches State`) against either the main `state` or any discovered/custom entity attribute — with safe heterogeneous skipping when an entity lacks an attribute or is non-numeric.
- **Per-Sensor Independent Lifecycle:** Multi-sensor rules track, fire, delay, repeat, acknowledge, snooze (2h), and resolve each triggered sensor independently with unique per-sensor notification tags.
- **Separated Health Monitoring:** Optional per-rule **Unavailable / Offline** and **Unknown** state monitoring with configurable grace times and anti-flapping hysteresis.
- **Per-Alert Active Schedule:** Optional day-of-week and hour filtering (including overnight windows like `22:00–07:00`) per rule so alerts only evaluate during active hours and clear silently outside the window.
- **Alert History Timeline:** Searchable, rule-filterable history of triggered alerts, deliveries, acknowledgements, snoozes, and recoveries with configurable retention limit in Settings (default `50` events).
- **Auto-Discovered Notification Targets:** Enabled Companion App phones, TVs, and Home Assistant persistent notifications are discovered automatically with platform-aware payloads (iOS `time-sensitive` + `url`, Android `ttl: 0` + `clickAction` + channel, TV toast, HA persistent notification), plus global **Mute All**, **Quiet Hours**, and customizable **Notification Templates** with live preview.
- **Dashboard-Agnostic:** Smart Alerts never alters your dashboards directly — it exposes clean Home Assistant entities and services plus a built-in **Add to Your Dashboard** YAML generator in **Settings**.

---

## Screenshots

| Alerts Overview (Desktop) | Mobile View |
| :---: | :---: |
| <img src="https://raw.githubusercontent.com/afalfallaj/ha-smart-alerts/main/docs/screenshots/alerts_desktop.png" alt="Smart Alerts Overview (Desktop)" width="560"/> | <img src="https://raw.githubusercontent.com/afalfallaj/ha-smart-alerts/main/docs/screenshots/alerts_mobile.png" alt="Smart Alerts Mobile View" width="210"/> |

### 3-Step Rule Editor (Watch → Trigger → Notify & Active Schedule)
<img src="https://raw.githubusercontent.com/afalfallaj/ha-smart-alerts/main/docs/screenshots/editor_desktop.png" alt="Smart Alerts 3-Step Rule Editor" width="840"/>

### Alert History Timeline
<img src="https://raw.githubusercontent.com/afalfallaj/ha-smart-alerts/main/docs/screenshots/history_desktop.png" alt="Smart Alerts History Tab" width="840"/>

### Settings, Notification Preview & Device Discovery
<img src="https://raw.githubusercontent.com/afalfallaj/ha-smart-alerts/main/docs/screenshots/settings_desktop.png" alt="Smart Alerts Settings Tab" width="840"/>

---

## Installation

### HACS Installation (Recommended)

1. Open **HACS** in your Home Assistant instance.
2. Go to **Integrations**.
3. Click the three dots in the top right corner and select **Custom repositories**.
4. Add `https://github.com/afalfallaj/ha-smart-alerts` and select **Integration** as the category.
5. Click **Add**.
6. Search for **Smart Alerts** and install it.
7. **Restart Home Assistant**.
8. Go to **Settings → Devices & Services → Add Integration → Smart Alerts** and submit.

### Manual Installation

1. Copy the `custom_components/smart_alerts` folder into your Home Assistant `/config/custom_components/smart_alerts/` directory.
2. **Restart Home Assistant**.
3. Go to **Settings → Devices & Services → Add Integration → Smart Alerts** and submit.
4. Open **Smart Alerts** from the sidebar to create alert rules and select notification targets.

> **Note**: `custom_components/smart_alerts/brand/` ships icon/logo images built from the
> open-source `mdi:bell-cog` glyph ([Material Design Icons](https://github.com/Templarian/MaterialDesign),
> Apache 2.0 — see `brand/SOURCE.md`) so HACS and Home Assistant display a native icon instead of a
> fallback placeholder.

---

## Configuration & Usage

1. **Create an Alert (`+ New Alert`):**
   - **Step 1 — What to Watch:** Search and pick one or multiple entities across domains (`sensor`, `binary_sensor`, `lock`, `cover`, `switch`, `climate`, etc.).
   - **Step 2 — Trigger Conditions:** Set alert name/icon, one or more OR trigger conditions (state or attribute), optional hysteresis buffer, **Offline / Unknown** monitoring grace periods, and optional **Active Schedule** (days & hours).
   - **Step 3 — Notify & Timing:** Select notification targets (or leave empty for dashboard-only tracking), trigger delay (`Instant`, `15s`, `5m`, `10m`, `30m`), repeat reminder interval (`Off`, `15m`..`48h`), resolved notifications, and Urgent Quiet Hours bypass.
2. **History Tab:** Inspect recent triggers, resolved recoveries, acknowledgements, and snoozes, filter by rule or text, or clear history.
3. **Settings Tab:** Control **Mute All Notifications**, **Quiet Hours**, **Max History Events** (default `50`), **Customize Notification Format**, test discovered notify devices, and copy ready-to-paste dashboard YAML.

> **iOS Tip (Skip "Confirm before opening URL" popup):** Tapping a push notification navigates directly to `/smart-alerts`. On iPhone/iPad, open the **Home Assistant** app → **Settings → Companion App → Notifications** and toggle **Confirm before opening URL** **OFF** to jump straight into Smart Alerts without a confirmation prompt.

---

## Entities & Services

### Exposed Entities
- `sensor.smart_alerts_active` — State is the count of active, non-snoozed firing alerts. `attributes.alerts` holds `{ id, entity_id, key, name, sensor, reading, reason, since, last_changed, urgent, acked, snoozed_until, push_sent, icon, category }` sorted by urgency and time.
- `binary_sensor.smart_alert_<id>` — Problem binary sensor created automatically for each alert rule (`alert_id`, `firing_count`, `reading`, `reason`, `since`, `last_changed`, `urgent`, `acked`, `affected_entities`).
- `switch.smart_alerts_master_mute` — Global switch to mute all outgoing alert notifications while keeping alert evaluation and dashboard entities active.

### Services
- `smart_alerts.ack` — Acknowledge an active alert (`alert_id`, optional `entity_id`, optional `acked`).
- `smart_alerts.snooze` — Temporarily snooze an active alert and hide it from the active dashboard feed (`alert_id`, optional `entity_id`, `minutes`).
- `smart_alerts.clear_snooze` — Resume a snoozed alert immediately (`alert_id`, optional `entity_id`).
- `smart_alerts.test_device` — Send a platform-formatted test alert to any discovered notify `service`.

---

## Dashboard Card Examples

### Auto-Hiding All Active Alerts Banner (Stock Markdown Card)
```yaml
type: markdown
visibility:
  - condition: numeric_state
    entity: sensor.smart_alerts_active
    above: 0
content: >
  {% for a in state_attr('sensor.smart_alerts_active', 'alerts') or [] %}
  **{{ a.name }}: {{ a.sensor }}** — {{ a.reading }}
  {{ a.reason }}{% if a.since %} · {{ a.since }}{% endif %}
  {% endfor %}
```

### Specific Alert Tile Card With Tap-to-Acknowledge
```yaml
type: tile
entity: binary_sensor.smart_alert_low_battery
name: Low Battery
state_content:
  - state
  - reading
tap_action:
  action: perform-action
  perform_action: smart_alerts.ack
  data:
    alert_id: low_battery
```

---

## Troubleshooting

### Enable Debug Logging
Add the following to your Home Assistant `configuration.yaml`, restart, and inspect **Settings → System → Logs**:

```yaml
logger:
  default: info
  logs:
    custom_components.smart_alerts: debug
```

---

## Requirements

- Home Assistant `2025.8.0` or newer

---

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add or update unit tests in `tests/` (`python3 -m unittest discover -s tests -v`)
5. Submit a pull request

---

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

## Disclaimer

*USE AT YOUR OWN RISK* This project is a personal hobby project provided for experimental purposes only. Its code is written and maintained with AI assistance rather than by hand line-by-line; it's reviewed before merging, but you should still read the source and test thoroughly in your own environment.

---

## Support

- Create an issue on [GitHub Issues](https://github.com/afalfallaj/ha-smart-alerts/issues) for bugs or feature requests.

[hacs-badge]: https://img.shields.io/badge/HACS-Custom-41BDF5.svg
[hacs-url]: https://github.com/hacs/integration
[release-badge]: https://img.shields.io/github/v/release/afalfallaj/ha-smart-alerts
[release-url]: https://github.com/afalfallaj/ha-smart-alerts/releases
[license-badge]: https://img.shields.io/github/license/afalfallaj/ha-smart-alerts
