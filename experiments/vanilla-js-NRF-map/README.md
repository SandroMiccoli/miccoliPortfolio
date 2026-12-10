# NRF Map

Vanilla JS floor plan for NRF. Visitors switch floors, search for a partner, and open that booth’s card. GSAP loads from a CDN. The SVGs and the partner list live in this folder.

Embed it with an **iframe**. The map CSS paints the whole page white and GSAP is global, so dropping the widget into another site leaks styles and scripts. An iframe keeps both contained.

## Iframe

Publish this folder (`index.html`, `css/`, `js/`, `assets/`) at a stable URL and point the iframe at `index.html`.

```html
<iframe
  src="https://example.com/nrf-map/index.html"
  title="NRF partner map"
  style="width: 100%; height: 780px; border: 0;"
></iframe>
```

The height has to be fixed: the map does not push the parent page. `780px` covers the bar, the map, and the zoom buttons on desktop. On a phone, `100vh` or about `900px` keeps the search field and the map on screen.

The iframe does not need to share a domain with the host site. The SVGs load from the script’s own URL, so the folder has to stay intact.

## Directly on the page

Use this only on a page that exists for the map, not as a block inside a layout that already has its own type and background.

1. Copy the contents of `#nrf` into the HTML.
2. Include `css/map.css`.
3. Load GSAP, then the module:

```html
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/gsap.min.js"></script>
<script type="module" src="/nrf-map/js/main.js"></script>
```

`js/main.js` and `js/partners.js` have to stay together. `assets/floor-1.svg` and `assets/floor-3.svg` have to stay one level above `js/`.

## Screensaver

When no one is using the map, it opens one partner after another. It goes through one floor in random order, then the other floor. It starts as soon as the map loads.

Any click, tap, key press or scroll stops it (moving the mouse alone does not), and the visitor takes over from where the map is. After 60 seconds without input it starts again: the search clears, the zoom resets, and the cycle starts over.

While it runs, the booths do not ripple from blue to grey: the booths that change fade together, slowly, and a new floor arrives already grey, and the partner card fades in with a slight scale instead of popping out of the booth, so the cycle stays calm when it repeats. A visitor's own clicks keep the ripple and the pop. Both card motions are in `POPUP_MOTION` in `js/main.js`.

It pauses while the tab is hidden or the map is out of view. Its selections do not send tracking events and are not read aloud by screen readers.

The timings are at the top of the screensaver block in `js/main.js`: `SCREENSAVER_IDLE` (time without input before it starts again), `SCREENSAVER_DWELL` (time each partner stays open), `SCREENSAVER_FIRST` (delay before the first partner opens) and `SCREENSAVER_FADE` (length of the blue/grey crossfade, in seconds).

## Tracking

Page data lives in `js/tracking.js`.

```js
export const page = {
  name: "NRF partner map",
  section: "",
  site: "",
};

export const targetOrigin = "*";
```

Fill `name`, `section`, and `site` with the values from the site that hosts the map. In production, set `targetOrigin` to the parent site’s origin, for example `"https://www.verifone.com"`. The vendor call (gtag, Adobe, and so on) goes in `send()` in that same file.

Every event already leaves through three paths, without editing the rest of the map:

- `window.dataLayer`, for GTM on the iframe page
- the `nrf-track` event on `window`
- `postMessage` to the parent page, when the map is in an iframe

On the parent page:

```js
window.addEventListener("message", (event) => {
  if (event.data?.type !== "nrf-track") return;
  const payload = event.data.payload;
});
```

The payload always includes `event`, `page`, `section`, and `site`, plus the fields for that action.

| Event | When | Extra fields |
| --- | --- | --- |
| `map_view` | The map finished loading | — |
| `booth_select` | A booth was opened | `partner`, `booth`, `floor` |
| `booth_clear` | The selection was closed | `partner`, `booth` |
| `floor_change` | The floor changed | `floor` |
| `search` | The query stopped changing for 400 ms | `query` |
