/*
 * Victa Mobile Ruggedized — press-and-hold experience.
 *
 * Self-contained: builds everything inside one root element, touches no
 * globals except window.VerifoneRuggedized. Mounts automatically on every
 * element with [data-vrg]; or call VerifoneRuggedized.mount(el, config).
 */
(function () {
  'use strict';

  // Folder that holds index.html: this script lives in <folder>/js/.
  var SCRIPT_BASE = (function () {
    var s = document.currentScript;
    try { return s && s.src ? new URL('../', s.src).href : document.baseURI; }
    catch (e) { return document.baseURI; }
  })();

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function easeOut(p) { return 1 - Math.pow(1 - p, 2); }

  function approvedIcon() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 32 24');
    svg.setAttribute('aria-hidden', 'true');
    [[4, 8], [12, 15], [20, 12], [28, 4]].forEach(function (c, i) {
      var circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', c[0]);
      circle.setAttribute('cy', c[1]);
      circle.setAttribute('r', i === 3 ? 2.6 : 3.4);
      svg.appendChild(circle);
    });
    return svg;
  }

  function Ruggedized(root, config) {
    this.root = root;
    this.cfg = config;
    this.t = config.timing;
    this.base = root.getAttribute('data-vrg-base') || SCRIPT_BASE;
    this.envs = [];
    this.active = -1;
    this.phase = 'idle';      // idle | holding | approved
    this.hold = null;         // { index, start, pointerId, raf }
    this.timers = {};
    this.layer = 0;
    this.visible = true;
    this.build();
    this.bind();
    this.setEnv(0, true);
    this.queuePreload();
  }

  Ruggedized.prototype.url = function (path) {
    try { return new URL(path, this.base).href; } catch (e) { return path; }
  };

  /* ---------- DOM ---------- */

  Ruggedized.prototype.build = function () {
    var cfg = this.cfg, copy = cfg.copy, self = this;
    var root = this.root;
    root.classList.add('vrg');
    root.style.setProperty('--vrg-xfade', this.t.crossfadeMs + 'ms');
    root.style.setProperty('--vrg-envfade', this.t.envFadeMs + 'ms');
    root.style.setProperty('--vrg-releasefade', this.t.releaseFadeMs + 'ms');
    root.textContent = '';

    var stage = el('div', 'vrg__stage');
    stage.setAttribute('data-phase', 'idle');
    this.stage = stage;

    var media = el('div', 'vrg__media');
    cfg.environments.forEach(function (env, i) {
      var group = el('div', 'vrg__env');
      group.setAttribute('data-env', env.id);
      var def = self.makeVideo('vrg__video vrg__video--default');
      var ext = self.makeVideo('vrg__video vrg__video--extreme');
      group.appendChild(def);
      group.appendChild(ext);
      media.appendChild(group);
      self.envs.push({ cfg: env, group: group, def: def, ext: ext, loaded: false });
    });
    stage.appendChild(media);
    stage.appendChild(el('div', 'vrg__shade'));

    // Intro
    var intro = el('div', 'vrg__intro');
    intro.appendChild(el('h2', 'vrg__title', copy.title));
    intro.appendChild(el('p', 'vrg__lede', copy.intro));
    stage.appendChild(intro);

    // Countdown
    var count = el('div', 'vrg__count');
    count.setAttribute('aria-hidden', 'true');
    this.countLabel = el('p', 'vrg__count-label', copy.holding);
    this.countNum = el('p', 'vrg__count-num', pad2(Math.round(this.t.holdMs / 1000)));
    count.appendChild(this.countLabel);
    count.appendChild(this.countNum);
    stage.appendChild(count);

    // Live stats while holding
    var stats = el('dl', 'vrg__stats');
    var r1 = el('div', 'vrg__stat');
    this.statLabel = el('dt', '', '');
    this.statValue = el('dd', '', '');
    r1.appendChild(this.statLabel); r1.appendChild(this.statValue);
    var r2 = el('div', 'vrg__stat');
    r2.appendChild(el('dt', '', copy.statusLabel));
    var status = el('dd', 'vrg__status', copy.statusValue);
    r2.appendChild(status);
    stats.appendChild(r1); stats.appendChild(r2);
    stage.appendChild(stats);

    // Cards sit in a flex row so they land on whole pixels (crisp text).
    var cards = el('div', 'vrg__cards');

    // Approved toast
    var toast = el('div', 'vrg__card vrg__card--approved');
    toast.setAttribute('role', 'status');
    var icons = cfg.icons || {};
    if (icons.approved) {
      var check = el('img', 'vrg__card-icon');
      check.src = this.url(icons.approved);
      check.alt = '';
      check.decoding = 'async';
      toast.appendChild(check);
    } else {
      toast.appendChild(approvedIcon());
    }
    var tt = el('div', 'vrg__card-body');
    tt.appendChild(el('p', 'vrg__card-title', copy.approvedTitle));
    this.toastText = el('p', 'vrg__card-text', '');
    tt.appendChild(this.toastText);
    toast.appendChild(tt);
    cards.appendChild(toast);

    // Spec card
    var spec = el('div', 'vrg__card vrg__card--spec');
    spec.appendChild(el('p', 'vrg__eyebrow', copy.specEyebrow));
    this.specTitle = el('p', 'vrg__spec-title', '');
    this.specText = el('p', 'vrg__card-text', '');
    spec.appendChild(this.specTitle);
    spec.appendChild(this.specText);
    cards.appendChild(spec);
    stage.appendChild(cards);

    // Controls
    var controls = el('div', 'vrg__controls');
    this.hint = el('p', 'vrg__hint', copy.hint);
    this.hint.setAttribute('aria-live', 'polite');
    controls.appendChild(this.hint);
    var row = el('div', 'vrg__buttons');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Environments');
    this.buttons = cfg.environments.map(function (env, i) {
      var b = el('button', 'vrg__btn');
      b.type = 'button';
      b.setAttribute('data-index', i);
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', env.button + ', press and hold');
      b.appendChild(el('span', 'vrg__btn-fill'));
      // Two copies of icon + label: white underneath, dark on top. The dark
      // copy is masked with the same gradient as the fill, so the text turns
      // dark exactly where the green has reached.
      b._labels = [];
      ['vrg__btn-content', 'vrg__btn-content vrg__btn-content--ink'].forEach(function (cls, k) {
        var content = el('span', cls);
        content.setAttribute('aria-hidden', k ? 'true' : 'false');
        if (env.icon) {
          var icon = el('span', 'vrg__btn-icon');
          icon.style.setProperty('--vrg-icon', 'url("' + self.url(env.icon) + '")');
          content.appendChild(icon);
        }
        var label = el('span', 'vrg__btn-label', env.button);
        content.appendChild(label);
        b._labels.push(label);
        b.appendChild(content);
      });
      row.appendChild(b);
      return b;
    });
    controls.appendChild(row);
    var track = el('div', 'vrg__track');
    this.trackFill = el('span', 'vrg__track-fill');
    track.appendChild(this.trackFill);
    controls.appendChild(track);
    stage.appendChild(controls);

    root.appendChild(stage);
  };

  Ruggedized.prototype.makeVideo = function (cls) {
    var v = el('video', cls);
    v.muted = true;
    v.defaultMuted = true;
    v.loop = true;
    v.playsInline = true;
    v.autoplay = false;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('disablepictureinpicture', '');
    v.setAttribute('aria-hidden', 'true');
    v.preload = 'auto';
    return v;
  };

  /* ---------- Video loading ---------- */

  Ruggedized.prototype.load = function (env) {
    if (env.loaded) return;
    env.loaded = true;
    env.def.src = this.url(env.cfg.videos.default);
    env.ext.src = this.url(env.cfg.videos.extreme);
    env.def.load();
    env.ext.load();
  };

  // After the first environment can play, load the rest one by one.
  Ruggedized.prototype.queuePreload = function () {
    var self = this;
    var rest = this.envs.filter(function (e) { return !e.loaded; });
    function next() {
      var env = rest.shift();
      if (!env) return;
      self.load(env);
      var done = false;
      function go() { if (done) return; done = true; next(); }
      env.ext.addEventListener('canplaythrough', go, { once: true });
      setTimeout(go, 4000);
    }
    var first = this.envs[this.active];
    if (first.def.readyState >= 4) next();
    else {
      first.def.addEventListener('canplaythrough', next, { once: true });
    }
  };

  Ruggedized.prototype.play = function (v) {
    if (!this.visible) return;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  };

  Ruggedized.prototype.whenReady = function (v, cb) {
    if (v.readyState >= 2) { cb(); return; }
    var fired = false;
    function go() { if (fired) return; fired = true; cb(); }
    v.addEventListener('loadeddata', go, { once: true });
    setTimeout(go, 2500); // never block the switch for long
  };

  Ruggedized.prototype.sync = function (env) {
    var d = env.def, x = env.ext;
    if (!d.duration || !x.duration || x.readyState < 1) return;
    var target = d.currentTime % x.duration;
    if (Math.abs(x.currentTime - target) > this.t.syncThreshold) {
      try { x.currentTime = target; } catch (e) { /* not seekable yet */ }
    }
  };

  /* ---------- Environment switching ---------- */

  Ruggedized.prototype.setEnv = function (index, instant) {
    if (index === this.active) return;
    var self = this;
    var prev = this.envs[this.active];
    var env = this.envs[index];
    this.active = index;
    this.load(env);

    // New group goes on top; the old one stays fully visible underneath
    // until the new one has faded in, so there is never a black frame.
    env.ext.classList.remove('is-on');
    env.group.style.zIndex = ++this.layer;
    this.play(env.def);
    this.play(env.ext);
    env.def.addEventListener('playing', function () { self.sync(env); }, { once: true });

    this.buttons.forEach(function (b, i) {
      b.classList.toggle('is-current', i === index);
    });
    this.stage.setAttribute('data-env', env.cfg.id);
    this.statLabel.textContent = env.cfg.stat.label;
    this.setStat(0);
    this.toastText.textContent = env.cfg.approvedText;
    this.specTitle.textContent = env.cfg.spec.title;
    this.specText.textContent = env.cfg.spec.text;

    if (instant || !prev) {
      env.group.classList.add('is-active', 'is-instant');
      void env.group.offsetWidth;
      env.group.classList.remove('is-instant');
      return;
    }

    clearTimeout(this.timers.env);
    this.whenReady(env.def, function () {
      if (self.envs[self.active] !== env) return;
      env.group.classList.add('is-active');
      self.timers.env = setTimeout(function () {
        self.envs.forEach(function (e) {
          if (e === env) return;
          e.group.classList.remove('is-active');
          e.ext.classList.remove('is-on');
          e.def.pause();
          e.ext.pause();
        });
      }, self.t.envFadeMs + 50);
    });
  };

  /* ---------- Hold ---------- */

  Ruggedized.prototype.bind = function () {
    var self = this;
    this.buttons.forEach(function (b, i) {
      b.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (self.hold) return; // one hold at a time
        e.preventDefault();
        try { b.setPointerCapture(e.pointerId); } catch (err) {}
        self.startHold(i, e.pointerId);
      });
      b.addEventListener('pointerup', function (e) { self.endHold(e.pointerId); });
      b.addEventListener('pointercancel', function (e) { self.endHold(e.pointerId); });
      b.addEventListener('lostpointercapture', function (e) { self.endHold(e.pointerId); });
      b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      b.addEventListener('keydown', function (e) {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          if (!self.hold) self.startHold(i, 'key');
        }
      });
      b.addEventListener('keyup', function (e) {
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); self.endHold('key'); }
      });
      b.addEventListener('blur', function () { self.endHold('key'); });
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && self.hold) self.endHold(self.hold.pointerId);
    });

    // Pause the loops while the module is off screen (embedded mode).
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        var on = entries[0].isIntersecting;
        if (on === self.visible) return;
        self.visible = on;
        var env = self.envs[self.active];
        if (on) { self.play(env.def); self.play(env.ext); self.sync(env); }
        else { env.def.pause(); env.ext.pause(); }
      }, { threshold: 0.05 }).observe(this.root);
    }
  };

  Ruggedized.prototype.resetButtons = function () {
    var cfg = this.cfg;
    this.buttons.forEach(function (b, i) {
      b.classList.remove('is-holding', 'is-done', 'is-releasing');
      b.style.removeProperty('--vrg-p');
      b.setAttribute('aria-pressed', 'false');
      b._labels.forEach(function (l) { l.textContent = cfg.environments[i].button; });
    });
    this.trackFill.style.removeProperty('--vrg-p');
    this.trackFill.classList.remove('is-releasing');
  };

  Ruggedized.prototype.setPhase = function (phase) {
    this.phase = phase;
    this.stage.setAttribute('data-phase', phase);
  };

  Ruggedized.prototype.setStat = function (p) {
    var s = this.envs[this.active].cfg.stat;
    var v = Math.round(s.from + (s.to - s.from) * easeOut(p));
    this.statValue.textContent = String(v).replace('-', '−') + ' ' + s.unit;
  };

  Ruggedized.prototype.setHint = function (text) {
    if (this.hint.textContent !== text) this.hint.textContent = text;
  };

  Ruggedized.prototype.startHold = function (index, pointerId) {
    clearTimeout(this.timers.hint);
    clearTimeout(this.timers.release);
    this.resetButtons();
    this.setEnv(index);
    var env = this.envs[index];
    var btn = this.buttons[index];

    this.sync(env);
    this.play(env.ext);
    env.ext.classList.add('is-on');

    btn.classList.add('is-holding');
    btn.setAttribute('aria-pressed', 'true');
    this.countNum.textContent = pad2(Math.round(this.t.holdMs / 1000));
    this.setStat(0);
    this.setPhase('holding');
    this.setHint(this.cfg.copy.releasedHint);

    this.hold = { index: index, pointerId: pointerId, start: performance.now(), raf: 0 };
    this.tick();
  };

  Ruggedized.prototype.tick = function () {
    var self = this, h = this.hold;
    if (!h) return;
    var p = Math.min(1, (performance.now() - h.start) / this.t.holdMs);
    var btn = this.buttons[h.index];
    btn.style.setProperty('--vrg-p', p.toFixed(4));
    this.trackFill.style.setProperty('--vrg-p', p.toFixed(4));
    var left = Math.ceil((1 - p) * this.t.holdMs / 1000);
    var txt = pad2(left);
    if (this.countNum.textContent !== txt) this.countNum.textContent = txt;
    this.setStat(p);
    if (p >= 1) { this.approve(); return; }
    h.raf = requestAnimationFrame(function () { self.tick(); });
  };

  Ruggedized.prototype.endHold = function (pointerId) {
    var h = this.hold;
    if (!h || h.pointerId !== pointerId) return;
    cancelAnimationFrame(h.raf);
    this.hold = null;
    var self = this;
    var env = this.envs[h.index];
    var btn = this.buttons[h.index];

    env.ext.classList.remove('is-on');
    btn.classList.remove('is-holding');
    btn.setAttribute('aria-pressed', 'false');
    btn.classList.add('is-releasing');
    this.trackFill.classList.add('is-releasing');
    this.setPhase('released');

    this.timers.release = setTimeout(function () {
      btn.classList.remove('is-releasing');
      btn.style.removeProperty('--vrg-p');
      self.trackFill.classList.remove('is-releasing');
      self.trackFill.style.removeProperty('--vrg-p');
    }, this.t.releaseFadeMs + 30);

    this.timers.hint = setTimeout(function () {
      if (self.phase !== 'released') return;
      self.setPhase('idle');
      self.setHint(self.cfg.copy.hint);
    }, this.t.releaseHintMs);
  };

  Ruggedized.prototype.approve = function () {
    var h = this.hold;
    this.hold = null;
    var btn = this.buttons[h.index];
    btn.classList.remove('is-holding');
    btn.classList.add('is-done');
    btn.style.setProperty('--vrg-p', '1');
    var doneText = this.cfg.copy.done + ' ✓';
    btn._labels.forEach(function (l) { l.textContent = doneText; });
    btn.setAttribute('aria-pressed', 'false');
    this.countNum.textContent = '00';
    this.setPhase('approved');
    this.setHint('');
  };

  /* ---------- Public API ---------- */

  var api = {
    mount: function (root, config) {
      config = config || window.VerifoneRuggedizedConfig;
      if (!root || !config) return null;
      if (root._vrg) return root._vrg;
      root._vrg = new Ruggedized(root, config);
      return root._vrg;
    },
    mountAll: function () {
      var nodes = document.querySelectorAll('[data-vrg]');
      for (var i = 0; i < nodes.length; i++) api.mount(nodes[i]);
    }
  };
  window.VerifoneRuggedized = api;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', api.mountAll, { once: true });
  } else {
    api.mountAll();
  }
})();
