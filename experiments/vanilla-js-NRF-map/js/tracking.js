/**
 * Page tracking for the NRF map.
 * Fill `page` with the host site's values. Put the vendor call in `send`.
 * The map already pushes each event to `window.dataLayer`, dispatches
 * `nrf-track` on `window`, and postMessages the parent when embedded.
 */

export const page = {
  name: "NRF partner map",
  section: "",
  site: "",
};

/** Origin that may receive tracking messages. Use the parent site origin in production. */
export const targetOrigin = "*";

function send(payload) {
  // gtag("event", payload.event, payload);
  // adobeDataLayer.push(payload);
}

export function track(event, data = {}) {
  const payload = {
    event,
    page: page.name,
    section: page.section,
    site: page.site,
    ...data,
  };

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
  window.dispatchEvent(new CustomEvent("nrf-track", { detail: payload }));

  if (window.parent !== window) {
    window.parent.postMessage({ type: "nrf-track", payload }, targetOrigin);
  }

  send(payload);
}
