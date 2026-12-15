/**
 * Icon rendering helpers and HTML escaping for Smart Alerts UI.
 * Uses Home Assistant's native <ha-icon> when mounted inside HA so all 7,000+ MDI icons render,
 * with inline SVG fallbacks for standalone previews or UI chrome glyphs.
 */

export function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const CURATED_ICONS = [
  "mdi:alert-circle-outline",
  "mdi:fridge-alert-outline",
  "mdi:snowflake-alert",
  "mdi:thermometer-alert",
  "mdi:battery-alert-variant-outline",
  "mdi:lock-alert-outline",
  "mdi:water-alert",
  "mdi:wifi-off",
  "mdi:air-conditioner",
  "mdi:heart-pulse",
];

const SVG_PATHS = {
  "mdi:fridge-alert-outline":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm-1 7h14M9 6v2m0 5v3"/>',
  "mdi:snowflake-alert":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M12 2v20m-8.66-5 17.32-10m-17.32 0 17.32 10"/>',
  "mdi:thermometer-alert":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0Z"/>',
  "mdi:battery-alert":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M6 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm13 3h2v4h-2m-8-2v-2m0 5h.01"/>',
  "mdi:battery-alert-variant-outline":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M6 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm13 3h2v4h-2m-8-2v-2m0 5h.01"/>',
  "mdi:lock-alert":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M7 11V7a5 5 0 0 1 10 0v4m-9 0h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z"/>',
  "mdi:lock-alert-outline":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M7 11V7a5 5 0 0 1 10 0v4m-9 0h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z"/>',
  "mdi:water-alert":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M12 2.7C12 2.7 6 9.5 6 14a6 6 0 0 0 12 0c0-4.5-6-11.3-6-11.3Z"/>',
  "mdi:wifi-off":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.6m4.5.4A10 10 0 0 1 19 13m-7 7h.01"/>',
  "mdi:air-conditioner":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M3 6h18v7H3zM7 17c0 2-1 3-1 3m6-3v3m6-3c0 2 1 3 1 3"/>',
  "mdi:heart-pulse":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M3 12h4l3-7 4 14 3-7h4"/>',
  "mdi:alert-outline":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/>',
  "mdi:alert-circle-outline":
    '<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/>',
  bell: '<path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0h6Z"/>',
  cog: '<path stroke-linecap="round" stroke-linejoin="round" d="M10.3 4.3c.4-1.8 3-1.8 3.4 0a1.7 1.7 0 0 0 2.6 1.1c1.5-.9 3.3.9 2.4 2.4a1.7 1.7 0 0 0 1.1 2.6c1.8.4 1.8 3 0 3.4a1.7 1.7 0 0 0-1.1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 0 0-2.6 1.1c-.4 1.8-3 1.8-3.4 0a1.7 1.7 0 0 0-2.6-1.1c-1.5.9-3.3-.9-2.4-2.4a1.7 1.7 0 0 0-1.1-2.6c-1.8-.4-1.8-3 0-3.4a1.7 1.7 0 0 0 1.1-2.6c-.9-1.5.9-3.3 2.4-2.4 1 .6 2.3.1 2.6-1.1Z"/><circle cx="12" cy="12" r="3"/>',
  plus: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 5v14m-7-7h14"/>',
  search: '<path stroke-linecap="round" stroke-linejoin="round" d="m21 21-4.35-4.35M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"/>',
  close: '<path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12"/>',
  back: '<path stroke-linecap="round" stroke-linejoin="round" d="m15 18-6-6 6-6"/>',
  chev: '<path stroke-linecap="round" stroke-linejoin="round" d="m9 6 6 6-6 6"/>',
  check: '<path stroke-linecap="round" stroke-linejoin="round" d="m5 13 4 4L19 7"/>',
  trash: '<path stroke-linecap="round" stroke-linejoin="round" d="M3 6h18M8 6V4h8v2m-1 0v14a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1V6"/>',
  reset: '<path stroke-linecap="round" stroke-linejoin="round" d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5"/>',
  history: '<path stroke-linecap="round" stroke-linejoin="round" d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path stroke-linecap="round" stroke-linejoin="round" d="M3 3v5h5"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 7v5l3 2"/>',
  warning: '<path stroke-linecap="round" stroke-linejoin="round" d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01"/>',
  resolved: '<path stroke-linecap="round" stroke-linejoin="round" d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path stroke-linecap="round" stroke-linejoin="round" d="M22 4 12 14.01l-3-3"/>',
  snooze: '<path stroke-linecap="round" stroke-linejoin="round" d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/>',
};

export function renderIcon(name, size = 20) {
  const s = String(name || "");
  if (s.startsWith("mdi:") && typeof customElements !== "undefined" && customElements.get("ha-icon")) {
    return `<ha-icon icon="${esc(s)}" style="--mdc-icon-size:${size}px;display:inline-flex;align-items:center;justify-content:center;"></ha-icon>`;
  }
  const path = SVG_PATHS[s] || SVG_PATHS["mdi:alert-circle-outline"];
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">${path}</svg>`;
}
