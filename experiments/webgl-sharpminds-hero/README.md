# Sharp Minds hero

A row of sand-coloured blobs joined by liquid necks. The row glides one slot to the right, rests, and glides again, forever. The blob that reaches the centre takes that person's ring colour and their portrait fades in. It replaces the 20 s looping MP4 on the Sharp Minds homepage with a real-time WebGL drawing, so it stays sharp at any size and loops without a seam.

It is one script with no dependencies. Call a function on an element of an existing page and the animation fills that element. No iframe, no build step.

## Run the demo

From the repo root:

```bash
npx serve .
```

Open `/experiments/webgl-sharpminds-hero/`. The animation fills the window, centred, starts on load and loops. The page background is `#f9f4ee`, set in `style.css`. The animation itself is transparent, so it sits on whatever the page paints behind it.

`index.html` and `style.css` are the demo only. A site needs `sm-metaballs.js` and the portraits.

The lab page loads `index.html` into its own layout. It keeps linked stylesheets and rewrites `src` attributes in the markup, but drops `<style>` blocks in the head and does not touch paths inside scripts. That is why the demo links `style.css` and puts the portraits in the markup.

## Embed it in a page

### 1. Load the script

```html
<script src="/path/to/sm-metaballs.js" defer></script>
```

The script defines `window.SharpMindsMetaballs` and injects its own small stylesheet once. There is no CSS file to link.

### 2. Give it a box

Any element works. The animation fills the element and draws the row as large as fits, centred both ways. The row is drawn in a 1200 × 380 design space: in a wide, short hero the height sets the size; in a tall or narrow one the width does, and the row sits in the vertical middle.

```html
<section class="hero">
  <div id="hero-blobs"></div>
  <div class="hero__copy">
    <h1>Sharp minds, on demand</h1>
  </div>
</section>
```

```css
.hero { position: relative; height: 100vh; background: #f9f4ee; }
#hero-blobs { position: absolute; inset: 0; }
.hero__copy { position: relative; z-index: 1; }
```

Give the element a height, or let it fill a parent that has one. If it has no height at all, the 1200 × 380 ratio gives it one, so it never collapses to zero. When the element is `position: static`, the script sets `position: relative` so the canvas stays inside it.

The element's background stays transparent. Paint the colour on the section around it.

### 3. Mount it

```html
<script>
  window.addEventListener('DOMContentLoaded', function () {
    SharpMindsMetaballs.mount('#hero-blobs', {
      hold: 2.4,   // seconds at rest
      move: 2.2,   // seconds gliding
      speed: 1,    // multiplier for both
      people: [
        { src: '/img/ana.jpg',   ring: '#bfe3c7', alt: 'Ana, former McKinsey' },
        { src: '/img/rahul.jpg', ring: '#c3c7ee', alt: 'Rahul, former BCG' },
        { src: '/img/marc.jpg',  ring: '#f2cdb6', alt: 'Marc, former Bain' }
      ]
    });
  });
</script>
```

`mount` takes a selector or an element and returns a controller. The people cycle in array order, any number of them. Each entry is `{ src, ring, alt }`, or just the image URL as a string. `ring` is that person's ring colour. Without it the `ring` option is used.

Photos from another domain (a CMS or CDN) need CORS to become textures: the server must send `Access-Control-Allow-Origin`, and the image needs `crossorigin="anonymous"` (`{ src, crossOrigin: 'anonymous' }` in `people`). Webflow's asset CDN sends the header. Without CORS the animation still works, and that portrait falls back to a plain `<img>`.

Portraits should be square and face-centred, at least 500 × 500. The centre portrait renders about 230 px wide on a 1440 px screen, so 2× covers retina. They are cropped to a circle with `object-fit: cover`.

`people` URLs resolve against the page, like any `<img src>`. Portraits already inside the element as `<img data-sm-person data-ring="…" hidden>` are used too, so `mount('#hero-blobs', { hold: 3 })` works on markup the CMS wrote. The demo does it that way.

### Loading: no flash, then a fade-in

Put `hidden` on every portrait `<img>` in the markup. The script and its stylesheet arrive after the HTML, so without it the browser paints the photos at full size for a moment before the animation takes over. A `hidden` image still downloads; it just never paints. Do not combine it with `loading="lazy"`: a hidden lazy image never loads. The script switches such images to eager loading, but only once it runs.

The animation itself stays invisible until the portrait in the centre has loaded and is ready to draw. Then the whole row fades in over `fadeIn` seconds (default `0.6`) and the timeline starts from the first rest pose. If that photo has not arrived after `readyTimeout` seconds (default `4`), it starts anyway and the portrait appears when it lands.

Mounting again into the same element destroys the previous one first.

### Without JavaScript options

If the CMS writes the images into the page, put them inside the element and mark it with `data-sm-metaballs`. The script mounts every such element on load.

```html
<div data-sm-metaballs data-hold="2.4" data-move="2.2" data-speed="1">
  <img data-sm-person data-ring="#bfe3c7" src="/img/ana.jpg" alt="Ana" hidden>
  <img data-sm-person data-ring="#c3c7ee" src="/img/rahul.jpg" alt="Rahul" hidden>
</div>
```

`data-hold`, `data-move`, `data-speed`, `data-join` and `data-color` set the matching options. In Webflow this is a Collection List with the image as `data-sm-person`, a `hidden` attribute (custom attribute `hidden`, empty value) and the ring colour bound to `data-ring`, plus the script in the page footer.

## Timing

Three numbers control time. They sit at the top of `DEFAULTS` in `sm-metaballs.js`, and every one can be passed to `mount`.

| Option | Default | What it does |
|---|---|---|
| `hold` | `2.4` | Seconds the row rests in the connected state |
| `move` | `2.2` | Seconds to glide one slot |
| `speed` | `1` | Multiplies both. `2` runs twice as fast, `0.5` at half speed |

One full step is `(hold + move) / speed` seconds. With the defaults that is 4.6 s.

They also change while it runs:

```js
const hero = SharpMindsMetaballs.mount('#hero-blobs', { people });
hero.setSpeed(1.5);
hero.setTiming({ hold: 3, move: 1.8 });
```

## Other options

| Option | Default | What it does |
|---|---|---|
| `people` | none | Portraits, `{ src, ring, alt }` or URL strings |
| `color` | `'#e6d2bf'` | Blob colour |
| `ring` | `'#c3c7ee'` | Ring colour for a person without one |
| `join` | `46` | How far the necks reach. Lower gives thinner necks that let go sooner |
| `portrait` | `0.86` | Portrait size relative to the centre blob. The rest shows as the ring |
| `edgeFade` | `true` | Fades the row out at the left and right edges |
| `breathe` | `0.025` | Gentle pulse of the side blobs at rest |
| `spread`, `shrink` | see source | How far blobs separate and shrink mid-glide |
| `slotsX`, `slotsR` | see source | Position and radius of each slot from the centre, in the 1200 × 380 design space |
| `view` | `[1200, 380]` | The design space. It is scaled to fit the element and centred |
| `aa` | `1.25` | Width of the anti-aliased edge, in device pixels |
| `maxDpr` | `3` | Cap on device pixel ratio |
| `fadeIn` | `0.6` | Seconds of the opening fade, once the first portrait is ready. `0` shows it at once |
| `readyTimeout` | `4` | Seconds to wait for the first portrait before starting without it |
| `respectReducedMotion` | `false` | `true` holds a still frame when the visitor asks for reduced motion |

## Controller

```js
hero.pause();
hero.play();
hero.toggle();
hero.setSpeed(2);
hero.setTiming({ hold, move, speed });
hero.destroy();
```

`destroy()` stops the loop, releases the WebGL context, removes the canvas and any images `mount` created. Call it when the hero leaves the page, for example on a route change or a framework unmount.

The loop pauses on its own while the element is off screen and while the tab is hidden, and resumes where it left off.

## How it is built

Every blob is a signed-distance circle. A fragment shader merges the 13 circles with a polynomial smooth-min, which grows the necks between neighbours. One full-screen triangle, one draw call per frame.

The edge is anti-aliased by true screen distance. Inside a neck the merged field is no longer a unit distance, so a fixed threshold would leave the joins jagged. For this smooth-min the gradient of the result is exactly the blend of the two input gradients by the same weight, so the shader carries that gradient along and divides by it. The edge stays a soft 1.25 px band everywhere, necks included, at any zoom.

Each blob has a continuous slot position. A glide moves every blob by exactly one slot, then the indices shift by one, so a blob ends a glide exactly where the next blob begins. Radius, colour, the resting pulse and the portrait all derive from that position, never from the index, so nothing jumps when the row comes to rest.

Colour is blended per pixel from nearby blobs, so the ring colour bleeds a little into the necks either side of the centre.

Portraits are drawn by the same shader, in the same pass as the blobs. Each photo is centre-cropped (like `object-fit: cover`) into a square texture with mipmaps, then masked to a circle with the same anti-aliased edge. Photo and ring therefore move as one. An `<img>` moved with CSS transforms gets re-rasterised and snapped to whole pixels when it stops, which showed as a small jump right after the portrait came to rest. That cannot happen here.

The `<img>` elements stay in the element, `hidden`. They load the photos and keep the `alt` text for screen readers. If a photo cannot become a texture, that `<img>` is shown in its place instead.

If WebGL is unavailable it falls back to plain circles on a 2D canvas, without necks.

## Files

| File | Role |
|---|---|
| `sm-metaballs.js` | The component |
| `images/` | Demo portraits |
| `index.html` | The lab demo |
| `style.css` | Demo page background and full-window size |
| `thumb.jpg` | Lab card thumbnail |

## On the lab home

The card comes from `_experiments/webgl-sharpminds-hero.md`. It has `show_on_home: false`, so it is listed in the lab but not on the home page.
