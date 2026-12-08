/*
 * Victa Mobile Ruggedized — all editable content and timings.
 *
 * Video paths are relative to this experiment folder (the folder that holds
 * index.html). To use the final footage, drop the files in videos/ with the
 * same names, or point `default` / `extreme` at the new files.
 */
window.VerifoneRuggedizedConfig = {
  timing: {
    holdMs: 10000,          // how long the user has to hold
    crossfadeMs: 1500,      // default <-> extreme video crossfade
    envFadeMs: 700,         // crossfade when switching environment
    releaseFadeMs: 450,     // button fill fading back after an early release
    releaseHintMs: 3000,    // how long the "hold longer" hint stays
    syncThreshold: 0.25     // seconds of drift before the extreme video is re-synced
  },

  copy: {
    title: 'Built for every season.',
    intro: 'Rain, heat, ice, even a spilled beer. Press and hold to put it to the test.',
    hint: 'Press and hold an element to test it',
    releasedHint: 'Hold longer to see it survive',
    holding: 'Keep holding',
    done: 'Done',
    approvedTitle: 'Payment approved',
    statusLabel: 'Status',
    statusValue: 'Ready to pay',
    specEyebrow: 'Tested to'
  },

  // Icons are relative to this folder. Button icons are single-colour SVGs
  // used as a mask, so they take the button's text colour.
  icons: {
    approved: 'assets/icons/check.svg'
  },

  // First entry is the one shown on load.
  environments: [
    {
      id: 'rain',
      icon: 'assets/icons/rain.svg',
      name: 'Rain (drive-through)',
      button: 'Make it rain',
      videos: { default: 'videos/rain-default.mp4', extreme: 'videos/rain-extreme.mp4' },
      stat: { label: 'Rainfall', from: 0, to: 48, unit: 'mm/h' },
      approvedText: 'Still working in a downpour',
      spec: {
        title: 'IP67',
        text: 'IP67 dust and water protection: keeps taking payments in heavy rain.'
      }
    },
    {
      id: 'heat',
      icon: 'assets/icons/heat.svg',
      name: 'Heat (beach surf shop)',
      button: 'Turn up the heat',
      videos: { default: 'videos/heat-default.mp4', extreme: 'videos/heat-extreme.mp4' },
      stat: { label: 'Temperature', from: 24, to: 50, unit: '°C' },
      approvedText: 'Still working at 50 °C',
      spec: {
        title: '−10 °C to +50 °C',
        text: 'Operating temperature range of -10°C to +50°C: keeps working in extreme heat.'
      }
    },
    {
      id: 'ice',
      icon: 'assets/icons/freeze.svg',
      name: 'Ice (ski slope)',
      button: 'Freeze it',
      videos: { default: 'videos/ice-default.mp4', extreme: 'videos/ice-extreme.mp4' },
      stat: { label: 'Temperature', from: 2, to: -10, unit: '°C' },
      approvedText: 'Still working at −10 °C',
      spec: {
        title: '−10 °C to +50 °C',
        text: 'Operating temperature range of -10°C to +50°C: keeps working in freezing conditions.'
      }
    },
    {
      id: 'beer',
      icon: 'assets/icons/beer.svg',
      name: 'Beer (bar)',
      button: 'Spill a beer',
      videos: { default: 'videos/beer-default.mp4', extreme: 'videos/beer-extreme.mp4' },
      stat: { label: 'Spilled', from: 0, to: 568, unit: 'ml' },
      approvedText: 'Still working post beer spill',
      spec: {
        title: 'IP67',
        text: 'IP67 water protection: shrugs off spilled drinks.'
      }
    }
  ]
};
