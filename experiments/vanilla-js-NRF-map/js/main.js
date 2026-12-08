import { partners } from "./partners.js";
import { track } from "./tracking.js";

const gsap = window.gsap;
const SVG_NS = "http://www.w3.org/2000/svg";
const BLUE = "#1234FF";
const DIM = "#D9D9D9";
const PAD = 3;
// The stage has Floor 3's proportions, the wider plan. Floor 1 is narrower: its SVG sits centred
// in the same frame (preserveAspectRatio meet), and the pan limits stop at its own edges.
const MAP_W = 1839;
const MAP_H = 792;
const HOME_FILL = "#6EFFD2";
const mobileQuery = window.matchMedia("(max-width: 720px)");

function isMobile() {
  return mobileQuery.matches;
}

const root = document.querySelector("#nrf");
const stage = document.querySelector("#nrf-stage");
const loading = document.querySelector("#nrf-loading");
const popup = document.querySelector("#nrf-popup");
const status = document.querySelector("#nrf-status");
const tabs = {
  1: document.querySelector("#nrf-tab-1"),
  3: document.querySelector("#nrf-tab-3"),
};
const hosts = {
  1: document.querySelector("#nrf-floor-1"),
  3: document.querySelector("#nrf-floor-3"),
};

const floors = {};
let current = 3;
let selected = null;
let motion = null;
let popupTween = null;
let animating = false;
let query = "";
// True while the screensaver drives the map: its selections are not the visitor's,
// so they stay out of analytics and out of the screen reader's live region.
let auto = false;
const view = { x: 0, y: 0, scale: 1 };
const MIN_SCALE = 1;
const MAX_SCALE = 4;
const world = document.querySelector("#nrf-world");
const viewport = document.querySelector("#nrf-viewport");
const search = document.querySelector("#nrf-search");
const searchbox = document.querySelector("#nrf-searchbox");
const suggest = document.querySelector("#nrf-suggest");
const results = document.querySelector("#nrf-results");
let listOpen = false;
const count = document.querySelector("#nrf-count");
const zoomIn = document.querySelector("#nrf-zoom-in");
const zoomOut = document.querySelector("#nrf-zoom-out");
const zoomFit = document.querySelector("#nrf-zoom-fit");

if (!gsap) throw new Error("GSAP failed to load");

gsap.defaults({ overwrite: "auto" });

function emit(name, data) {
  if (!auto) track(name, data);
}

function announce(text) {
  if (!auto) status.textContent = text;
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function assetUrl(file) {
  return new URL(`../assets/${file}`, import.meta.url).href;
}

function namespaceSvg(svg, prefix) {
  svg.querySelectorAll("[id]").forEach((el) => {
    el.id = prefix + el.id;
  });
  svg.querySelectorAll("*").forEach((el) => {
    for (const attr of [...el.attributes]) {
      let next = attr.value;
      if (next.includes("url(#")) {
        next = next.replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${id.startsWith(prefix) ? id : prefix + id})`);
      }
      const isHref = attr.name === "href" || attr.name.endsWith(":href");
      if (isHref && next.startsWith("#")) {
        const id = next.slice(1);
        next = `#${id.startsWith(prefix) ? id : prefix + id}`;
      }
      if (next !== attr.value) el.setAttribute(attr.name, next);
    }
  });
}

function markFor(name) {
  const words = name.trim().split(/\s+/);
  if (words.length === 1 && name.length <= 4) return name.toUpperCase();
  return words
    .slice(0, 2)
    .map((word) => word[0] || "")
    .join("")
    .toUpperCase();
}

function prepareBooth(group, prefix) {
  const booth = group.id.slice(prefix.length).replace(/^partner_/, "");
  const partner = partners[booth];
  if (!partner) return null;

  const fill = group.querySelector("rect");
  if (!fill) return null;
  fill.classList.add("booth-fill");

  const ring = document.createElementNS(SVG_NS, "rect");
  const x = parseFloat(fill.getAttribute("x"));
  const y = parseFloat(fill.getAttribute("y"));
  const width = parseFloat(fill.getAttribute("width"));
  const height = parseFloat(fill.getAttribute("height"));
  ring.setAttribute("x", x - PAD);
  ring.setAttribute("y", y - PAD);
  ring.setAttribute("width", width + PAD * 2);
  ring.setAttribute("height", height + PAD * 2);
  ring.setAttribute("rx", "4");
  ring.setAttribute("class", "booth-ring");
  ring.setAttribute("pointer-events", "none");
  group.appendChild(ring);

  group.classList.add("booth");
  group.dataset.booth = booth;
  group.setAttribute("role", "button");
  group.setAttribute("tabindex", "0");
  group.setAttribute("aria-pressed", "false");
  group.setAttribute("aria-label", `${partner.name}, booth ${partner.booth}`);
  return group;
}

function mountSvg(svgText, floorId) {
  const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) {
    throw new Error(`Floor ${floorId} SVG could not be read`);
  }
  const prefix = `f${floorId}-`;
  const svg = document.importNode(doc.documentElement, true);
  namespaceSvg(svg, prefix);
  svg.classList.add("nrf-svg");
  hosts[floorId].appendChild(svg);

  const booths = [...svg.querySelectorAll(`[id^="${prefix}partner_"]`)]
    .map((group) => prepareBooth(group, prefix))
    .filter(Boolean);

  const box = svg.viewBox.baseVal;
  floors[floorId] = {
    id: floorId,
    el: hosts[floorId],
    w: box && box.width ? box.width : MAP_W,
    h: box && box.height ? box.height : MAP_H,
    booths,
    fills: booths.map((booth) => booth.querySelector(".booth-fill")),
  };
}

async function loadFloor(floorId, file) {
  const response = await fetch(assetUrl(file));
  if (!response.ok) throw new Error(`Floor ${floorId} failed to load`);
  mountSvg(await response.text(), floorId);
}

function staggerOrder(booths) {
  try {
    return [...booths].sort((a, b) => distance(a) - distance(b));
  } catch {
    return booths;
  }
}

function distance(booth) {
  const point = centerOf(booth);
  const box = booth.ownerSVGElement.viewBox.baseVal;
  const x = point.x - box.width / 2;
  const y = point.y - box.height / 2;
  return x * x + y * y;
}

function centerOf(booth) {
  const box = booth.getBBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function byDistanceFrom(origin, booths) {
  let point;
  try {
    point = centerOf(origin);
  } catch {
    return [...booths];
  }
  return [...booths].sort((a, b) => {
    try {
      const ca = centerOf(a);
      const cb = centerOf(b);
      const da = (ca.x - point.x) ** 2 + (ca.y - point.y) ** 2;
      const db = (cb.x - point.x) ** 2 + (cb.y - point.y) ** 2;
      return da - db;
    } catch {
      return 0;
    }
  });
}

function fillsOf(booths) {
  return booths.map((booth) => booth.querySelector(".booth-fill"));
}

function setTab(floorId) {
  for (const id of [1, 3]) {
    const tab = tabs[id];
    const selectedTab = id === floorId;
    tab.setAttribute("aria-selected", selectedTab ? "true" : "false");
    tab.tabIndex = selectedTab ? 0 : -1;
  }
}

function normalizedQuery() {
  return query.trim().toLowerCase();
}

function matchesQuery(partner, q = normalizedQuery()) {
  if (!q) return true;
  return `${partner.name} ${partner.booth}`.toLowerCase().includes(q);
}

function desiredFill(booth) {
  const q = normalizedQuery();
  const partner = partners[booth.dataset.booth];
  const match = !q || matchesQuery(partner, q);
  if (booth === selected) return BLUE;
  if (!match) return DIM;
  if (!q && selected) return DIM;
  return BLUE;
}

function resetFloor(floor, fill = null) {
  gsap.killTweensOf(floor.fills);
  floor.fills.forEach((item) => {
    gsap.set(item, { fill: fill || desiredFill(item.closest(".booth")) });
  });
  floor.booths.forEach((booth) => {
    booth.classList.remove("is-selected");
    booth.setAttribute("aria-pressed", "false");
  });
}

// Logos are paths inside assets/, resolved like the floor SVGs so embeds keep working.
function logoUrl(path) {
  return /^(https?:)?\/\//.test(path) ? path : assetUrl(path);
}

// Warm the cache after the map is up so a card's logo is ready the moment it opens.
const preloaded = [];
function preloadLogos() {
  for (const partner of Object.values(partners)) {
    if (!partner.logo) continue;
    const img = new Image();
    img.decoding = "async";
    img.src = logoUrl(partner.logo);
    preloaded.push(img);
  }
}

function fillPopup(partner) {
  const name = document.querySelector("#nrf-popup-name");
  const meta = document.querySelector("#nrf-popup-meta");
  const text = document.querySelector("#nrf-popup-text");
  const mark = document.querySelector("#nrf-popup-mark");
  const logo = document.querySelector("#nrf-popup-logo");
  const link = document.querySelector("#nrf-popup-link");

  name.textContent = partner.name;
  meta.textContent = partner.category
    ? `Booth ${partner.booth} · ${partner.category}`
    : `Booth ${partner.booth}`;
  text.textContent = partner.description;
  mark.textContent = markFor(partner.name);

  const frame = logo.parentElement;
  if (partner.logo) {
    const url = logoUrl(partner.logo);
    logo.hidden = false;
    mark.hidden = true;
    frame.classList.add("has-logo");
    // The <img> is reused, so it keeps showing the previous logo until the new one arrives.
    // Hide it until this logo is ready; the frame has a fixed size, so nothing shifts.
    logo.style.visibility = "hidden";
    logo.onload = () => {
      if (logo.dataset.want === url) logo.style.visibility = "";
    };
    logo.onerror = () => {
      if (logo.dataset.want !== url) return;
      logo.hidden = true;
      mark.hidden = false;
      frame.classList.remove("has-logo");
    };
    logo.dataset.want = url;
    logo.src = url;
    if (logo.complete && logo.naturalWidth) logo.style.visibility = "";
  } else {
    logo.hidden = true;
    logo.removeAttribute("src");
    delete logo.dataset.want;
    mark.hidden = false;
    frame.classList.remove("has-logo");
  }

  if (partner.href) {
    link.hidden = false;
    link.href = partner.href;
  } else {
    link.hidden = true;
    link.removeAttribute("href");
  }
}

function measurePopup(booth) {
  popup.classList.remove("is-docked");
  popup.dataset.side = "right";

  const stageBox = stage.getBoundingClientRect();
  const boothBox = booth.getBoundingClientRect();
  const width = popup.offsetWidth;
  const height = popup.offsetHeight;
  const gap = 16;
  const margin = 8;
  if (isMobile()) {
    // Phone: the card spans the map's width and sits across its top edge.
    popup.classList.add("is-docked", "is-top");
    popup.dataset.side = "top";
    return { x: 0, y: -Math.round(popup.offsetHeight / 2), side: "top" };
  }
  popup.classList.remove("is-top");

  const dock = stageBox.width < 780 || height + margin * 2 > stageBox.height;

  if (dock) {
    popup.classList.add("is-docked");
    popup.dataset.side = "bottom";
    return { x: 0, y: 0, side: "bottom" };
  }

  const boothCy = boothBox.top + boothBox.height / 2 - stageBox.top;
  const boothRight = boothBox.right - stageBox.left;
  const boothLeft = boothBox.left - stageBox.left;
  let side = "right";
  let x = boothRight + gap;
  if (x + width > stageBox.width - margin) {
    side = "left";
    x = boothLeft - gap - width;
  }
  if (x < margin) {
    side = "bottom";
    x = Math.min(Math.max(margin, (stageBox.width - width) / 2), stageBox.width - width - margin);
  }

  let y = boothCy - height / 2;
  y = Math.min(Math.max(margin, y), Math.max(margin, stageBox.height - height - margin));
  popup.dataset.side = side;

  if (side !== "bottom") {
    const tail = Math.min(Math.max(28, boothCy - y), Math.max(28, height - 28));
    popup.style.setProperty("--tail-y", `${tail}px`);
  }
  return { x, y, side };
}

function popupOrigin(side) {
  const tail = popup.style.getPropertyValue("--tail-y") || "50%";
  if (side === "left") return `right ${tail}`;
  if (side === "bottom") return "center bottom";
  if (side === "top") return "center center";
  return `left ${tail}`;
}

function stopPopupTween() {
  if (popupTween) popupTween.kill();
  popupTween = null;
}

// How the card opens and closes. A visitor's click gets a quick pop from the booth; the
// screensaver, which repeats it every few seconds, gets a slow fade with a slight scale.
const POPUP_MOTION = {
  click: {
    grow: { from: { autoAlpha: 1, scale: 0.12 }, duration: 0.26, ease: "back.out(1.6)" },
    shrink: { to: { autoAlpha: 0, scale: 0.12 }, duration: 0.16, ease: "power2.in" },
  },
  screensaver: {
    grow: { from: { autoAlpha: 0, scale: 0.94 }, duration: 0.7, ease: "power3.out" },
    shrink: { to: { autoAlpha: 0, scale: 0.97 }, duration: 0.4, ease: "sine.inOut" },
  },
};

function growPopup(booth, motion = POPUP_MOTION.click) {
  const partner = partners[booth.dataset.booth];
  fillPopup(partner);
  popup.setAttribute("aria-hidden", "false");
  popup.classList.add("is-open");
  const placed = measurePopup(booth);
  const origin = popupOrigin(placed.side);
  const reduce = prefersReducedMotion();
  // Position is set apart from the tween, so a pan can move the card while it is still opening.
  gsap.set(popup, { x: placed.x, y: placed.y, transformOrigin: origin });
  popupTween = gsap.fromTo(
    popup,
    reduce ? { autoAlpha: 1, scale: 1 } : motion.grow.from,
    { autoAlpha: 1, scale: 1, duration: reduce ? 0 : motion.grow.duration, ease: motion.grow.ease, overwrite: true }
  );
}

function shrinkPopup(onComplete, motion = POPUP_MOTION.click) {
  const reduce = prefersReducedMotion();
  if (reduce || Number(gsap.getProperty(popup, "opacity")) < 0.05) {
    gsap.set(popup, { autoAlpha: 0, scale: 1 });
    if (onComplete) onComplete();
    return;
  }
  popupTween = gsap.to(popup, {
    ...motion.shrink.to,
    duration: motion.shrink.duration,
    ease: motion.shrink.ease,
    overwrite: true,
    onComplete,
  });
}

// Keeps the open card beside its booth during a pan or zoom without cutting short its tween.
function followPopup(booth) {
  if (!popupTween || !popupTween.isActive()) {
    placePopup(booth, { animate: false });
    return;
  }
  const placed = measurePopup(booth);
  gsap.set(popup, { x: placed.x, y: placed.y, transformOrigin: popupOrigin(placed.side) });
}

function placePopup(booth, { animate = true } = {}) {
  const motion = auto ? POPUP_MOTION.screensaver : POPUP_MOTION.click;
  stopPopupTween();
  if (!animate) {
    const partner = partners[booth.dataset.booth];
    fillPopup(partner);
    popup.setAttribute("aria-hidden", "false");
    popup.classList.add("is-open");
    const placed = measurePopup(booth);
    gsap.set(popup, {
      autoAlpha: 1,
      x: placed.x,
      y: placed.y,
      scale: 1,
      transformOrigin: popupOrigin(placed.side),
    });
    return;
  }
  const visible = popup.classList.contains("is-open") && Number(gsap.getProperty(popup, "opacity")) > 0.05;
  if (!visible) {
    growPopup(booth, motion);
    return;
  }
  shrinkPopup(() => growPopup(booth, motion), motion);
}

function paintBooths(origin) {
  const reduce = prefersReducedMotion();
  const loaded = [floors[1], floors[3]].filter(Boolean);
  const fills = loaded.flatMap((floor) => floor.fills);
  gsap.killTweensOf(fills);
  loaded
    .filter((floor) => floor.id !== current)
    .forEach((floor) => {
      floor.fills.forEach((fill) => {
        gsap.set(fill, { fill: desiredFill(fill.closest(".booth")) });
      });
    });
  const visible = floors[current];
  if (!visible) return;
  if (auto) {
    // Screensaver: no wave. Every booth that changes fades at once, slowly, so the
    // blue/grey swap stays calm when it repeats every few seconds.
    gsap.to(visible.fills, {
      fill: (index, target) => desiredFill(target.closest(".booth")),
      duration: reduce ? 0 : SCREENSAVER_FADE,
      ease: "sine.inOut",
    });
    return;
  }
  const ordered = origin ? byDistanceFrom(origin, visible.booths) : staggerOrder(visible.booths);
  gsap.to(fillsOf(ordered), {
    fill: (index, target) => desiredFill(target.closest(".booth")),
    duration: reduce ? 0 : 0.14,
    stagger: { amount: reduce ? 0 : 0.28, from: "start" },
    ease: "power2.out",
  });
}

function markQueryState() {
  const q = normalizedQuery();
  [floors[1], floors[3]].filter(Boolean).forEach((floor) => {
    floor.booths.forEach((booth) => {
      const match = !q || matchesQuery(partners[booth.dataset.booth], q);
      const filteredOut = Boolean(q) && !match && booth !== selected;
      booth.classList.toggle("is-filtered-out", filteredOut);
      booth.tabIndex = filteredOut ? -1 : 0;
      if (filteredOut) booth.setAttribute("aria-hidden", "true");
      else booth.removeAttribute("aria-hidden");
      if (filteredOut && document.activeElement === booth) search.focus();
    });
  });
}

function selectBooth(booth) {
  if (animating || !booth || booth === selected) return;
  const floor = floors[current];
  if (!floor.booths.includes(booth)) return;
  const partner = partners[booth.dataset.booth];
  if (!partner) return;

  selected = booth;
  floor.booths.forEach((item) => {
    const on = item === booth;
    item.classList.toggle("is-selected", on);
    item.setAttribute("aria-pressed", on ? "true" : "false");
  });

  paintBooths(booth);
  placePopup(booth);
  syncList();
  announce(`${partner.name}, booth ${partner.booth}`);
  emit("booth_select", {
    partner: partner.name,
    booth: partner.booth,
    floor: partner.floor,
  });
}

function clearSelection({ restoreFocus = false, animate = true, paint = true } = {}) {
  if (!selected) return;
  const booth = selected;
  const floor = floors[current];
  selected = null;
  floor.booths.forEach((item) => {
    item.classList.remove("is-selected");
    item.setAttribute("aria-pressed", "false");
  });

  if (!paint) {
    /* The caller repaints the booths itself. */
  } else if (animate) paintBooths(booth);
  else {
    [floors[1], floors[3]].filter(Boolean).forEach((item) => {
      item.fills.forEach((fill) => gsap.set(fill, { fill: desiredFill(fill.closest(".booth")) }));
    });
  }
  popup.classList.remove("is-open");
  popup.setAttribute("aria-hidden", "true");
  stopPopupTween();
  shrinkPopup(null, auto ? POPUP_MOTION.screensaver : POPUP_MOTION.click);
  syncList();
  announce("Selection cleared");
  emit("booth_clear", { partner: partners[booth.dataset.booth]?.name || "", booth: booth.dataset.booth });
  if (restoreFocus) booth.focus({ preventScroll: true });
}

function showFloor(floorId) {
  floorId = Number(floorId);
  if (!floors[floorId] || animating) return Promise.resolve();
  if (floorId === current) return Promise.resolve();
  // Screensaver: the outgoing floor fades out as it is (grey, last booth blue) and the incoming
  // one arrives grey, since a booth is about to open. No flash of blue on either side.
  const quiet = auto;
  clearSelection({ animate: false, paint: !quiet });
  const outgoing = floors[current];
  const incoming = floors[floorId];
  current = floorId;
  resetView();
  setTab(floorId);
  emit("floor_change", { floor: floorId });

  if (motion) motion.kill();
  const reduce = prefersReducedMotion();
  const dir = floorId > outgoing.id ? 1 : -1;

  gsap.set(outgoing.el, { autoAlpha: 1, y: 0 });
  gsap.set(outgoing.booths, { autoAlpha: 1, y: 0, clearProps: "transform,opacity,visibility" });
  gsap.set(incoming.el, { autoAlpha: 0, y: 0 });
  if (!quiet) resetFloor(outgoing);
  resetFloor(incoming, quiet ? DIM : null);
  incoming.el.classList.remove("is-inactive");
  incoming.el.style.zIndex = "2";
  outgoing.el.style.zIndex = "1";

  return new Promise((resolve) => {
    function finishFloorChange() {
      if (quiet) resetFloor(outgoing);
      gsap.set(outgoing.el, { autoAlpha: 0 });
      outgoing.el.classList.add("is-inactive");
      gsap.set(outgoing.el, { y: 0 });
      gsap.set(incoming.el, { autoAlpha: 1, y: 0 });
      gsap.set(incoming.booths, { autoAlpha: 1, clearProps: "transform,opacity,visibility" });
      animating = false;
      setTabsDisabled(false);
      resolve();
    }

    if (reduce) {
      gsap.set(outgoing.el, { autoAlpha: 0, y: 0 });
      gsap.set(incoming.el, { autoAlpha: 1, y: 0 });
      gsap.set(incoming.booths, { autoAlpha: 1, y: 0 });
      outgoing.el.classList.add("is-inactive");
      if (quiet) resetFloor(outgoing);
      resolve();
      return;
    }

    animating = true;
    setTabsDisabled(true);
    gsap.set(incoming.booths, { autoAlpha: 0, y: 12 });

    motion = gsap.timeline({
      defaults: { ease: "power2.out" },
      onComplete: finishFloorChange,
    });
    motion.addLabel("leave", 0);
    motion.to(outgoing.el, { autoAlpha: 0, y: -16 * dir, duration: 0.42, ease: "power2.inOut" }, "leave");
    motion.addLabel("enter", 0.12);
    motion.fromTo(incoming.el, { autoAlpha: 0, y: 18 * dir }, { autoAlpha: 1, y: 0, duration: 0.5 }, "enter");
    motion.to(
      staggerOrder(incoming.booths),
      {
      autoAlpha: 1,
      y: 0,
      duration: 0.5,
      stagger: { amount: 0.42, from: "start" },
      ease: "power3.out",
      clearProps: "transform,opacity,visibility",
      },
      "enter+=0.08"
    );
  });
}

function setTabsDisabled(disabled) {
  tabs[1].disabled = disabled;
  tabs[3].disabled = disabled;
}

function playIntro() {
  const floor = floors[3];
  const reduce = prefersReducedMotion();
  root.classList.add("is-ready");
  stage.setAttribute("aria-busy", "false");
  if (loading) loading.hidden = true;

  gsap.set(floors[1].el, { autoAlpha: 0 });
  floors[1].el.classList.remove("is-inactive");
  floors[1].el.classList.add("is-inactive");
  gsap.set(floor.el, { autoAlpha: 1, y: 0 });

  if (reduce) {
    gsap.set(floor.booths, { autoAlpha: 1, y: 0 });
    return;
  }

  motion = gsap.from(staggerOrder(floor.booths), {
    autoAlpha: 0,
    y: 14,
    duration: 0.55,
    stagger: { amount: 0.6, from: "start" },
    ease: "power3.out",
    clearProps: "transform,opacity,visibility",
  });
}

let suppressClick = false;

function boothAt(event) {
  const fromTarget = event.target.closest?.(".booth");
  if (fromTarget) return fromTarget;
  const under = document.elementFromPoint(event.clientX, event.clientY);
  return under?.closest?.(".booth") || null;
}

function onMapClick(event) {
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  if (animating) return;
  if (event.target.closest(".nrf-popup, .nrf-floors, .nrf-zoom, .nrf-searchbox")) return;
  const booth = boothAt(event);
  if (booth) {
    setListOpen(false);
    selectBooth(booth);
    return;
  }
  clearSelection();
}

function onKeydown(event) {
  if (event.target.closest("#nrf-search")) {
    if (event.key === "Escape" && search.value) {
      query = "";
      search.value = "";
      applyQuery();
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape" && listOpen) {
      setListOpen(false);
      event.stopPropagation();
    }
    return;
  }
  if (event.key === "Escape") {
    clearSelection({ restoreFocus: true });
    return;
  }
  if (event.key === "+" || event.key === "=") {
    event.preventDefault();
    zoomBy(ZOOM_STEP);
    return;
  }
  if (event.key === "-" || event.key === "_") {
    event.preventDefault();
    zoomBy(1 / ZOOM_STEP);
    return;
  }
  if (event.key === "0") {
    event.preventDefault();
    resetView(true);
    return;
  }
  const booth = event.target.closest(".booth");
  if (!booth || booth.classList.contains("is-filtered-out")) return;
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    selectBooth(booth);
  }
}

function onTabKeydown(event) {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  event.preventDefault();
  const next = event.key === "ArrowRight" ? (current === 1 ? 3 : 1) : current === 3 ? 1 : 3;
  showFloor(next);
  tabs[next].focus();
}

// The map covers the stage at scale 1. On desktop the stage has the map's ratio, so this is
// the stage itself; on a phone the stage is portrait, so the map fills its height and pans sideways.
function baseSize() {
  const fit = Math.max(stage.clientWidth / MAP_W, stage.clientHeight / MAP_H);
  return { w: MAP_W * fit, h: MAP_H * fit, fit };
}

// Where the current floor's plan sits inside the world at scale 1. A floor narrower than the
// stage is centred by its SVG (preserveAspectRatio meet), leaving white bands at the sides.
function floorBox() {
  const base = baseSize();
  const floor = floors[current];
  const fw = floor?.w || MAP_W;
  const fh = floor?.h || MAP_H;
  const k = Math.min(base.w / fw, base.h / fh);
  return { k, x: (base.w - fw * k) / 2, y: (base.h - fh * k) / 2, w: fw * k, h: fh * k };
}

function canPan() {
  const box = floorBox();
  return box.w * view.scale > stage.clientWidth + 1 || box.h * view.scale > stage.clientHeight + 1;
}

// Pan limits follow the plan, not the world, so the white bands never scroll into view.
// A plan smaller than the stage on one axis stays centred on that axis.
function clampAxis(pos, size, offset, length, scale) {
  const span = length * scale;
  if (span <= size) return (size - span) / 2 - offset * scale;
  return Math.min(-offset * scale, Math.max(size - (offset + length) * scale, pos));
}

function clampView() {
  const box = floorBox();
  view.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale));
  view.x = clampAxis(view.x, stage.clientWidth, box.x, box.w, view.scale);
  view.y = clampAxis(view.y, stage.clientHeight, box.y, box.h, view.scale);
}

// Where scale 1 starts: centred on the Verifone booth when this floor has it, else the middle.
function homeX() {
  const box = floorBox();
  const width = stage.clientWidth;
  let cx = (floors[current]?.w || MAP_W) / 2;
  const home = floors[current]?.el.querySelector(`rect[fill="${HOME_FILL}"]`);
  if (home) cx = parseFloat(home.getAttribute("x")) + parseFloat(home.getAttribute("width")) / 2;
  return clampAxis(width / 2 - (box.x + cx * box.k), width, box.x, box.w, 1);
}

function homeY() {
  const box = floorBox();
  return clampAxis(0, stage.clientHeight, box.y, box.h, 1);
}

function syncZoomButtons() {
  zoomIn.disabled = view.scale >= MAX_SCALE - 0.001;
  zoomOut.disabled = view.scale <= MIN_SCALE + 0.001;
  zoomFit.disabled = view.scale === 1 && Math.abs(view.x - homeX()) < 1 && Math.abs(view.y - homeY()) < 1;
  stage.classList.toggle("is-zoomed", view.scale > 1);
}

const ZOOM_EASE = "sine.inout";
const ZOOM_DURATION = 0.8;
const WHEEL_DURATION = 0.6;
const WHEEL_SENSITIVITY = 0.0025;
// Each +/− click (and keyboard +/−) zooms by this factor. Lower = subtler.
const ZOOM_STEP = 1.5;

function applyView({ animate = false, duration = ZOOM_DURATION, ease = ZOOM_EASE } = {}) {
  clampView();
  const vars = {
    x: view.x,
    y: view.y,
    width: baseSize().w * view.scale,
    height: baseSize().h * view.scale,
    force3D: false,
    overwrite: "auto",
    onUpdate() {
      if (selected) followPopup(selected);
    },
  };
  if (animate && !prefersReducedMotion()) {
    gsap.to(world, { ...vars, duration, ease });
  } else {
    gsap.killTweensOf(world);
    gsap.set(world, vars);
    if (selected) followPopup(selected);
  }
  syncZoomButtons();
}

function resetView(animate = false) {
  view.scale = 1;
  view.x = homeX();
  view.y = homeY();
  applyView({ animate });
}

function zoomAt(clientX, clientY, nextScale, animate = false, motionVars = {}) {
  const rect = stage.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
  const wx = (px - view.x) / view.scale;
  const wy = (py - view.y) / view.scale;
  view.scale = scale;
  view.x = px - wx * scale;
  view.y = py - wy * scale;
  applyView({ animate, ...motionVars });
}

function zoomBy(factor) {
  const rect = stage.getBoundingClientRect();
  zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, view.scale * factor, true);
}

function revealBooth(booth) {
  const stageBox = stage.getBoundingClientRect();
  const boothBox = booth.getBoundingClientRect();
  const pad = 24;
  const inside =
    boothBox.left >= stageBox.left + pad &&
    boothBox.right <= stageBox.right - pad &&
    boothBox.top >= stageBox.top + pad &&
    boothBox.bottom <= stageBox.bottom - pad;
  if (inside) return;
  view.x += stageBox.left + stageBox.width / 2 - (boothBox.left + boothBox.width / 2);
  view.y += stageBox.top + stageBox.height / 2 - (boothBox.top + boothBox.height / 2);
  applyView({ animate: !prefersReducedMotion() });
}

function partnerList() {
  return Object.values(partners).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

function renderList() {
  const q = normalizedQuery();
  const items = partnerList().filter((partner) => matchesQuery(partner, q));
  results.replaceChildren();
  count.textContent = items.length === 1 ? "1 partner" : `${items.length} partners`;
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "nrf-empty";
    empty.textContent = "No partners found.";
    results.append(empty);
    return;
  }
  for (const floorId of [1, 3]) {
    const group = items.filter((partner) => partner.floor === floorId);
    if (!group.length) continue;
    const heading = document.createElement("h2");
    heading.className = "nrf-results__floor";
    heading.textContent = `Floor ${floorId}`;
    const list = document.createElement("ul");
    group.forEach((partner) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "nrf-result";
      button.dataset.booth = partner.booth;
      button.dataset.floor = String(partner.floor);
      const name = document.createElement("span");
      name.className = "nrf-result__name";
      name.textContent = partner.name;
      const booth = document.createElement("span");
      booth.className = "nrf-result__booth";
      booth.textContent = partner.booth;
      button.append(name, booth);
      item.append(button);
      list.append(item);
    });
    results.append(heading, list);
  }
  syncList();
}

function setListOpen(open) {
  listOpen = open;
  suggest.hidden = !open;
  search.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) syncList();
}

function syncList() {
  if (!listOpen) return;
  results.querySelectorAll(".nrf-result").forEach((button) => {
    const on = Boolean(selected && button.dataset.booth === selected.dataset.booth);
    if (on) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
    if (on) button.scrollIntoView({ block: "nearest" });
  });
}

function applyQuery() {
  const q = normalizedQuery();
  markQueryState();
  if (selected && q && !matchesQuery(partners[selected.dataset.booth], q)) {
    clearSelection({ animate: false });
  }
  paintBooths(selected);
  renderList();
}

async function onResultClick(event) {
  const button = event.target.closest(".nrf-result");
  if (!button || animating) return;
  setListOpen(false);
  const floorId = Number(button.dataset.floor);
  const boothId = button.dataset.booth;
  await showFloor(floorId);
  const booth = floors[floorId].booths.find((item) => item.dataset.booth === boothId);
  if (!booth) return;
  selectBooth(booth);
  revealBooth(booth);
}

function onWheel(event) {
  event.preventDefault();
  // Line/page deltas (some mice, Firefox) come in much smaller units than pixels.
  const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
  const delta = Math.max(-120, Math.min(120, event.deltaY * unit));
  const factor = Math.exp(-delta * WHEEL_SENSITIVITY);
  zoomAt(event.clientX, event.clientY, view.scale * factor, true, { duration: WHEEL_DURATION });
}

const pointers = new Map();
let pan = null;
let pinch = null;

function pointerMidpoint() {
  const [a, b] = [...pointers.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function pointerSpan() {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function capturePointer(event) {
  try {
    viewport.setPointerCapture(event.pointerId);
  } catch (error) {
    /* Capture needs a live pointer. The drag still follows events that reach the map. */
  }
}

function onPointerDown(event) {
  if (event.button !== 0) return;
  if (event.target.closest(".nrf-popup, .nrf-zoom")) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 2) {
    pan = null;
    capturePointer(event);
    const mid = pointerMidpoint();
    pinch = { dist: pointerSpan(), scale: view.scale, x: mid.x, y: mid.y };
    return;
  }
  if (!canPan()) return;
  pan = { id: event.pointerId, x: event.clientX, y: event.clientY, ox: view.x, oy: view.y, moved: false };
}

function onPointerMove(event) {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 2 && pinch) {
    const mid = pointerMidpoint();
    const next = pinch.scale * (pointerSpan() / pinch.dist);
    zoomAt(mid.x, mid.y, next);
    suppressClick = true;
    return;
  }
  if (!pan || pan.id !== event.pointerId) return;
  const dx = event.clientX - pan.x;
  const dy = event.clientY - pan.y;
  if (!pan.moved && Math.hypot(dx, dy) < 6) return;
  if (!pan.moved) capturePointer(event);
  pan.moved = true;
  stage.classList.add("is-panning");
  view.x = pan.ox + dx;
  view.y = pan.oy + dy;
  applyView();
}

function onPointerUp(event) {
  if (pan && pan.id === event.pointerId) suppressClick = pan.moved;
  if (pointers.size === 2) suppressClick = true;
  pointers.delete(event.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!pointers.has(pan?.id)) pan = null;
  if (!pan) stage.classList.remove("is-panning");
}

let searchTimer = 0;

function onSearchEdit() {
  query = search.value;
  applyQuery();
  if (document.activeElement === search) setListOpen(true);
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    track("search", { query: query.trim() });
  }, 400);
}

function bind() {
  root.addEventListener("click", onMapClick);
  root.addEventListener("keydown", onKeydown);
  document.querySelector(".nrf-floors").addEventListener("keydown", onTabKeydown);
  tabs[1].addEventListener("click", () => showFloor(1));
  tabs[3].addEventListener("click", () => showFloor(3));
  document.querySelector("#nrf-popup-close").addEventListener("click", () => {
    clearSelection({ restoreFocus: true });
  });
  document.querySelector("#nrf-popup-logo").addEventListener("error", () => {
    const logo = document.querySelector("#nrf-popup-logo");
    logo.hidden = true;
    logo.parentElement.classList.remove("has-logo");
    document.querySelector("#nrf-popup-mark").hidden = false;
  });
  search.addEventListener("focus", () => setListOpen(true));
  search.addEventListener("click", () => setListOpen(true));
  search.addEventListener("input", onSearchEdit);
  search.addEventListener("search", onSearchEdit);
  document.addEventListener("pointerdown", (event) => {
    if (!listOpen || event.target.closest("#nrf-search, .nrf-result")) return;
    const point = { x: event.clientX, y: event.clientY };
    setListOpen(false);
    const under = document.elementFromPoint(point.x, point.y);
    const booth = under && under.closest(".booth");
    if (booth && !animating) selectBooth(booth);
  });
  results.addEventListener("mousedown", (event) => {
    if (event.target.closest(".nrf-result")) event.preventDefault();
  });
  results.addEventListener("click", onResultClick);
  zoomIn.addEventListener("click", () => zoomBy(ZOOM_STEP));
  zoomOut.addEventListener("click", () => zoomBy(1 / ZOOM_STEP));
  zoomFit.addEventListener("click", () => resetView(true));
  viewport.addEventListener("wheel", onWheel, { passive: false });
  viewport.addEventListener("pointerdown", onPointerDown);
  viewport.addEventListener("pointermove", onPointerMove);
  viewport.addEventListener("pointerup", onPointerUp);
  viewport.addEventListener("pointercancel", onPointerUp);
  let wasMobile = isMobile();
  window.addEventListener("resize", () => {
    if (isMobile() !== wasMobile) {
      wasMobile = isMobile();
      if (selected) clearSelection({ animate: false });
      resetView();
      return;
    }
    clampView();
    applyView();
  });
}

// Screensaver: while nobody touches the map, it opens one partner after another,
// moving between floors. Any input hands control back; after SCREENSAVER_IDLE of quiet it resumes.
const SCREENSAVER_IDLE = 60000;
const SCREENSAVER_DWELL = 5000;
const SCREENSAVER_FIRST = 2000;
// Seconds for the blue/grey crossfade while the screensaver runs: no wave, booths change together.
const SCREENSAVER_FADE = 0.9;
const screensaver = { on: false, timer: 0, idleTimer: 0, queue: [], nextFloor: null, onScreen: true, mouse: null };

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// A shuffled pass over one floor, then over the other: the floor changes once per pass.
function nextAutoBooth() {
  if (!screensaver.queue.length) {
    const floorId = screensaver.nextFloor || current;
    screensaver.nextFloor = floorId === 1 ? 3 : 1;
    screensaver.queue = shuffle(floors[floorId]?.booths || []);
  }
  return screensaver.queue.shift();
}

function scheduleAutoStep(delay) {
  window.clearTimeout(screensaver.timer);
  screensaver.timer = window.setTimeout(autoStep, delay);
}

async function autoStep() {
  if (!screensaver.on) return;
  if (document.hidden || !screensaver.onScreen || animating) {
    scheduleAutoStep(SCREENSAVER_DWELL);
    return;
  }
  const booth = nextAutoBooth();
  if (booth) {
    const floorId = Number(booth.closest(".nrf-floor").dataset.floor);
    if (floorId !== current) {
      auto = true;
      const change = showFloor(floorId);
      auto = false;
      await change;
      if (!screensaver.on) {
        // The visitor took over mid-change: the new floor arrived grey, so bring its booths back.
        paintBooths();
        return;
      }
    }
    auto = true;
    selectBooth(booth);
    revealBooth(booth);
    auto = false;
  }
  scheduleAutoStep(SCREENSAVER_DWELL);
}

function startScreensaver() {
  if (screensaver.on || !floors[1] || !floors[3]) return;
  screensaver.on = true;
  screensaver.queue = [];
  screensaver.nextFloor = null;
  root.classList.add("is-screensaver");
  auto = true;
  setListOpen(false);
  if (document.activeElement === search) search.blur();
  if (query) {
    query = "";
    search.value = "";
    applyQuery();
  }
  clearSelection();
  resetView(true);
  auto = false;
  scheduleAutoStep(SCREENSAVER_FIRST);
}

function stopScreensaver() {
  screensaver.on = false;
  auto = false;
  window.clearTimeout(screensaver.timer);
  root.classList.remove("is-screensaver");
}

function onActivity(event) {
  if (event.type === "pointermove") {
    // Content moving under a still cursor can fire moves; only count a real change of position.
    if (event.pointerType !== "mouse") return;
    const last = screensaver.mouse;
    screensaver.mouse = { x: event.clientX, y: event.clientY };
    if (!last || (last.x === event.clientX && last.y === event.clientY)) return;
  }
  if (screensaver.on) stopScreensaver();
  window.clearTimeout(screensaver.idleTimer);
  screensaver.idleTimer = window.setTimeout(startScreensaver, SCREENSAVER_IDLE);
}

function bindScreensaver() {
  for (const type of ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"]) {
    window.addEventListener(type, onActivity, { capture: true, passive: true });
  }
  // In an iframe this watches the host page's viewport, so a map scrolled out of sight pauses.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      screensaver.onScreen = entries.some((entry) => entry.isIntersecting);
    }).observe(stage);
  }
}

async function init() {
  bind();
  bindScreensaver();
  try {
    await Promise.all([
      loadFloor(1, "floor-1.svg"),
      loadFloor(3, "floor-3.svg"),
    ]);
    renderList();
    resetView();
    playIntro();
    track("map_view");
    startScreensaver();
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
    idle(preloadLogos);
  } catch (error) {
    if (loading) {
      loading.hidden = false;
      loading.textContent = "The floor plan didn’t load.";
    }
    stage.setAttribute("aria-busy", "false");
    console.error(error);
  }
}

init();
