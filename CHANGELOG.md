# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [v1.0.3] - 2026-12-16

### Features
* feat: make offline and unknown trigger conditions with phone delay

## [v1.0.2] - 2026-12-15

* Update README and manifest links to use the correct repository name

## [v1.0.1] - 2026-12-15

* first commit

## [v1.0.0] - 2026-12-15

### Features
* feat: unified multi-sensor rules supporting main entity states and discovered/custom attributes with safe heterogeneous skipping
* feat: mobile-first 3-tab sidebar Admin Panel (`Alerts`, `History`, `Settings`) with guided `Watch -> Trigger -> Notify` editor
* feat: independent per-sensor firing, hysteresis, trigger delay, repeat reminders, acknowledge, 2h snooze, and resolved alerts
* feat: separated `Unavailable / Offline` and `Unknown` state health monitoring with configurable grace periods
* feat: per-alert **Active Schedule** (day-of-week & time window filtering with overnight wrap support)
* feat: **Alert History** timeline with search, rule filter, expandable delivery/duration details, and configurable retention limit (default 50 events)
* feat: global **Mute All**, **Quiet Hours**, **Notification Templates** with live preview, auto-discovered notify devices, and **Add to Your Dashboard** YAML generator
* feat: exposed `sensor.smart_alerts_active`, `binary_sensor.smart_alert_<id>`, `switch.smart_alerts_master_mute`, and `smart_alerts.*` services
