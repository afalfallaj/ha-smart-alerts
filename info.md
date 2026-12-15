## Smart Alerts Integration

A mobile-first alerting and notification manager for Home Assistant with a built-in sidebar panel and dashboard-ready entities.

### What it does
- Provides a built-in **Smart Alerts** sidebar UI (**Alerts**, **History**, and **Settings** tabs) with a 3-step rule editor
- Monitors any entity state or attribute across single or multi-sensor groups without YAML or hardcoded entity IDs
- Tracks, notifies, snoozes, acknowledges, and resolves each triggered sensor independently
- Supports per-rule **Active Schedule** (days of the week and hours, including overnight windows), **Offline / Unknown** monitoring, and hysteresis
- Auto-discovers Home Assistant notification targets with global **Quiet Hours** and customizable templates
- Stores a searchable **Alert History** timeline with configurable retention

### Requirements
- Home Assistant 2025.8.0 or newer
- Active Home Assistant `notify.*` integration (Companion App, TV, or Persistent Notifications) for push delivery (optional — dashboard entities always update)
