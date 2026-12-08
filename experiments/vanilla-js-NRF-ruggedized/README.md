# NRF Ruggedized

Prototype of the Verifone **Victa Mobile Ruggedized** experience for NRF (BX Studio). Each of the four environments has two looping videos: a default state and an extreme state. The visitor presses and holds an environment button. The scene crossfades into the extreme video, a 10-second countdown runs, and the button fills with green. At zero, the payment is approved and the device spec for that environment appears.

Plain HTML, CSS and JS, with no libraries. Two stacked `<video>` elements per environment and a CSS opacity transition handle the crossfade.

## Run it

Videos need to be served over HTTP, not opened from `file://`. From the repo root:

```
python -m http.server 8792 --directory experiments/vanilla-js-NRF-ruggedized
```

- Full screen: http://localhost:8792/
- Inside a host page: http://localhost:8792/embed.html

## Files

```
index.html            full-screen page
embed.html            the same component inside a stand-in product page
css/ruggedized.css    all styles, scoped under .vrg
assets/icons/         button icons and the Check mark in the "Payment approved" card
js/config.js          texts, timings and video paths (edit here)
js/ruggedized.js      the component
videos/               the 8 test loops (rain|heat|ice|beer)-(default|extreme).mp4
tools/make-test-videos.py   regenerates the test loops with ffmpeg
```

## Edit texts and timings

Everything lives in `js/config.js`:

- `timing.holdMs`: hold length (10000 ms).
- `timing.crossfadeMs`: default to extreme crossfade (1500 ms).
- `timing.envFadeMs`: crossfade when switching environment (700 ms).
- `timing.releaseFadeMs` and `timing.releaseHintMs`: how fast the button empties after an early release, and how long the "Hold longer" hint stays.
- `copy`: title, intro, hints, "Done", "Payment approved", the spec eyebrow.
- `icons.approved`: the mark in the "Payment approved" card (shown with its own colours).
- `environments[]`: one entry per environment, in button order. Each has the button label and `icon`, the two video paths, the live stat shown while holding (`stat`), the line under "Payment approved" (`approvedText`) and the spec card (`spec.title`, `spec.text`).

## Swap in the final videos

Overwrite the files in `videos/` with the same names, or change the paths in `environments[].videos`. Paths are relative to this folder.

For a clean crossfade, the final videos should:

- keep the device in exactly the same position in the default and extreme cut of each environment,
- have the same length for default and extreme (the component re-syncs the extreme loop to the default one when they drift by more than `timing.syncThreshold`),
- loop seamlessly (last frame flows into the first),
- be H.264 MP4 with no audio track, `+faststart`, and a keyframe every second or so. For example:

```
ffmpeg -i rain-default.mov -an -c:v libx264 -crf 23 -preset slow -pix_fmt yuv420p -g 30 -movflags +faststart rain-default.mp4
```

The first environment's videos load first. The others load one by one after the first can play, so the first frame shows quickly.

## Embed it in another page

1. Include `css/ruggedized.css`.
2. Add `<div data-vrg></div>` where the module goes.
3. Load `js/config.js`, then `js/ruggedized.js`.

The component finds the videos relative to `ruggedized.js` (one folder up from `js/`). If the scripts live somewhere else, set the folder that holds `videos/` with `data-vrg-base="https://…/nrf-ruggedized/"`.

Without `data-vrg-mode="fullscreen"`, the module takes the width of its container at 16:9, or 3:4 when narrower than 720 px. With it, it fills the viewport. Layout responds to the module's own width (container queries), not the window, so it works in a narrow column too. The loops pause while the module is off screen.

To mount by hand with a different config: `VerifoneRuggedized.mount(element, myConfig)`.

## Icons and font

Button icons are single-colour SVGs used as a CSS mask, so they follow the button's text colour (white, then dark on the green "Done" state). Swap a file in `assets/icons/` or point `icon` at another SVG.

The type is Inter, loaded from Google Fonts by an `@import` at the top of `css/ruggedized.css`. If the host page already has the brand font, remove the import and change `--vrg-font`.

## Interaction notes

- Tapping a button switches to that environment. Holding it starts the test straight away.
- Releasing early cancels the countdown, empties the button and crossfades back to the default video.
- After approval the scene stays in the extreme state until another button is pressed.
- Mouse, touch and pen use pointer events. Keyboard: hold Space or Enter on a focused button.

## Test videos

`tools/make-test-videos.py` builds the eight 6-second loops (1920×1080, 30 fps, H.264, no audio, 0.3–0.7 MB each). Each has its own palette and moving particles, a big "RAIN – DEFAULT" style label, a placeholder device in the same spot in all eight, and a white bar along the top edge that shows the loop position. Needs ffmpeg with drawtext; it uses Windows' Arial Bold.
