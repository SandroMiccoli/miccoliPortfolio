/*!
 * Sharp Minds — metaball portrait carousel  v1.4.0
 * Real-time WebGL recreation of the homepage hero. No dependencies, one file.
 *
 *   const hero = SharpMindsMetaballs.mount('#hero-blobs', {
 *     people: [{ src: 'a.jpg', ring: '#bfe3c7', alt: '…' }, …],
 *     hold: 2.4, move: 2.2, speed: 1
 *   });
 *
 * See README.md for the full API.
 */
(function (global) {
  'use strict';

  var DEFAULTS = {
    // ── Timing ────────────────────────────────────────────────────────────
    hold: 2.4,            // s — rest in the connected state
    move: 2.2,            // s — glide to the next slot
    speed: 1,             // global multiplier: 2 = twice as fast, 0.5 = half speed
    fadeIn: 0.6,          // s — fade-in once the first portrait is ready (0 = none)
    readyTimeout: 4,      // s — start anyway if the first portrait hasn't loaded by then

    // ── Look ──────────────────────────────────────────────────────────────
    join: 46,             // neck reach in view units; lower = thinner necks, separate sooner
    color: '#e6d2bf',     // sand blob colour
    ring: '#c3c7ee',      // fallback ring colour if a person has no ring
    portrait: 0.86,       // portrait diameter as a fraction of the centre blob (rest = ring)
    edgeFade: true,       // soft fade at the left/right edges (CSS mask)

    // ── Motion shape ──────────────────────────────────────────────────────
    spread: 0.0715,       // extra horizontal spacing mid-glide (fraction)
    shrink: 0.0385,       // radius reduction mid-glide (fraction)
    breathe: 0.025,       // resting "breathing" of the side blobs (fraction of radius)
    slotsX: [0, 236, 392, 540, 670, 790],   // x offset of each slot from centre (view units)
    slotsR: [135, 85, 66, 34, 12, 0],       // radius at each slot (view units)
    view: [1200, 380],    // design space; drawn as large as fits, centred in the element

    // ── Rendering ─────────────────────────────────────────────────────────
    aa: 1.25,             // anti-aliasing band width in device pixels
    maxDpr: 3,
    respectReducedMotion: false   // true = hold a still frame for prefers-reduced-motion
  };

  var CSS =
    '.sm-metaballs{position:relative;width:100%;height:100%;overflow:hidden;background:transparent}' +
    '.sm-metaballs--fade{-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 9%,#000 91%,transparent 100%);' +
    'mask-image:linear-gradient(90deg,transparent 0,#000 9%,#000 91%,transparent 100%)}' +
    '.sm-metaballs__canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.sm-metaballs [data-sm-person]{position:absolute;left:0;top:0;opacity:0;margin:0;max-width:none;' +
    'border-radius:50%;object-fit:cover;pointer-events:none;user-select:none}';

  function injectCSS() {
    if (document.getElementById('sm-metaballs-css')) return;
    var s = document.createElement('style');
    s.id = 'sm-metaballs-css';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  var TAU = Math.PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mod(n, m) { return ((n % m) + m) % m; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function rgb(h) { h = String(h).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16) / 255; }); }
  function slot(arr, u) {
    var a = Math.abs(u), i = Math.min(Math.floor(a), arr.length - 2), f = Math.min(1, a - i), s = f * f * (3 - 2 * f);
    return lerp(arr[i], arr[i + 1], s);
  }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? undefined : n; }

  // Signed-distance circles merged with a polynomial smooth-min.
  // The gradient of the merged field is tracked analytically
  // (for this smin it is exactly mix(gradA, gradB, h)), so the edge is
  // anti-aliased by true screen distance — even inside the necks, where
  // the field is no longer a unit-gradient distance.
  // Portraits are drawn in the same pass (textures, circle-masked with the
  // same anti-aliasing), so they move in lockstep with their ring and never
  // snap to the pixel grid the way a composited <img> does when it stops.
  var FRAG = function (n) {
    return 'precision highp float;' +
      'uniform vec3 uC[' + n + '];uniform vec3 uCol[' + n + '];uniform float uPx,uK,uH,uAA,uFade;uniform vec2 uOff;' +
      'uniform sampler2D uT0,uT1;uniform vec4 uP0,uP1;' +
      'vec4 portrait(vec4 o,sampler2D t,vec4 P,vec2 p){' +
      ' if(P.w<=0.)return o;' +
      ' vec2 q=p-P.xy;' +
      ' vec3 c=texture2D(t,q/(2.*P.z)+.5).rgb;' +
      ' float a=P.w*(1.-smoothstep(-.5*uAA,.5*uAA,(length(q)-P.z)/uPx));' +
      ' return vec4(c*a+o.rgb*(1.-a),a+o.a*(1.-a));' +
      '}' +
      'void main(){' +
      ' vec2 p=(vec2(gl_FragCoord.x,uH-gl_FragCoord.y)-uOff)*uPx;' +
      ' float d=1e5;vec2 g=vec2(1.,0.);vec3 acc=vec3(0.);float ws=0.;' +
      ' for(int i=0;i<' + n + ';i++){' +
      '  vec3 c=uC[i];if(c.z<=0.)continue;' +
      '  vec2 q=p-c.xy;float l=max(length(q),1e-4);' +
      '  float di=l-c.z;vec2 gi=q/l;' +
      '  float h=clamp(.5+.5*(di-d)/uK,0.,1.);' +
      '  d=mix(di,d,h)-uK*h*(1.-h);g=mix(gi,g,h);' +
      '  float w=exp(-max(di,0.)/20.);acc+=uCol[i]*w;ws+=w;' +
      ' }' +
      ' float px=d/(max(length(g),.2)*uPx);' +            // signed distance in device pixels
      ' float a=1.-smoothstep(-.5*uAA,.5*uAA,px);' +
      ' vec4 o=vec4((ws>0.?acc/ws:vec3(0.))*a,a);' +        // premultiplied, transparent background
      ' o=portrait(o,uT0,uP0,p);o=portrait(o,uT1,uP1,p);' +
      ' gl_FragColor=o*uFade;' +
      '}';
  };

  function Carousel(root, opts) {
    var ds = root.dataset, o = {}, k;
    for (k in DEFAULTS) o[k] = DEFAULTS[k];
    ['hold', 'move', 'speed', 'join'].forEach(function (key) { if (num(ds[key]) !== undefined) o[key] = num(ds[key]); });
    if (ds.color) o.color = ds.color;
    for (k in (opts || {})) if (opts[k] !== undefined) o[k] = opts[k];
    this.o = o; this.root = root;

    // People passed in JS become <img> elements inside the root.
    this.created = [];
    if (o.people && o.people.length) {
      o.people.forEach(function (p) {
        if (typeof p === 'string') p = { src: p };
        var img = document.createElement('img');
        img.setAttribute('data-sm-person', '');
        if (p.ring) img.setAttribute('data-ring', p.ring);
        img.alt = p.alt || '';
        img.hidden = true;
        img.decoding = 'async';
        if (p.crossOrigin) img.crossOrigin = p.crossOrigin;
        img.src = p.src;
        root.appendChild(img);
        this.created.push(img);
      }, this);
    }

    this.sides = o.slotsX.length;
    this.n = this.sides * 2 + 1;
    this.people = Array.prototype.slice.call(root.querySelectorAll('[data-sm-person]'));
    if (!this.people.length) console.warn('[sm-metaballs] no people: pass `people` or add [data-sm-person] images');
    this.rings = this.people.map(function (el) { return rgb(el.getAttribute('data-ring') || o.ring); });
    this.sand = rgb(o.color);
    this.C = new Float32Array(this.n * 3);
    this.COL = new Float32Array(this.n * 3);
    this.clock = 0; this.last = 0; this.raf = 0;
    // Nothing shows until the first portrait is ready, then everything fades in together.
    this.started = false; this.fade = 0; this.born = 0;
    var reduce = o.respectReducedMotion && global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.playing = !reduce; this.visible = true;
    if (!this.playing || !(o.fadeIn > 0)) { this.started = true; this.fade = 1; }
    this._build();
  }

  Carousel.prototype._build = function () {
    var self = this, root = this.root;
    injectCSS();
    root.classList.add('sm-metaballs');
    if (this.o.edgeFade) root.classList.add('sm-metaballs--fade');
    // Fills the element. If the element has no height of its own, the design ratio gives it one.
    root.style.aspectRatio = this.o.view[0] + ' / ' + this.o.view[1];
    if (global.getComputedStyle(root).position === 'static') root.style.position = 'relative';
    this.cv = document.createElement('canvas');
    this.cv.className = 'sm-metaballs__canvas';
    this.cv.setAttribute('aria-hidden', 'true');
    root.insertBefore(this.cv, root.firstChild);
    this.tex = [];
    this._onload = this.people.map(function (el, i) {
      // Portraits are never shown as plain images (they are drawn in the shader).
      // Mark them `hidden` in the markup too, so they can't flash before this script runs.
      el.hidden = true;
      if (el.loading === 'lazy') el.loading = 'eager';   // hidden + lazy would never load
      el.style.opacity = 0;
      var f = function () { if (self.gl) { self._upload(i); self._render(); } };
      el.addEventListener('load', f);
      return f;
    });

    this._initGL();
    this.cv.addEventListener('webglcontextlost', this._lost = function (e) { e.preventDefault(); self.gl = null; });
    this.cv.addEventListener('webglcontextrestored', this._restored = function () { self._initGL(); });

    this.ro = new ResizeObserver(function () { self._fit(); self._render(); });
    this.ro.observe(root);
    this.io = new IntersectionObserver(function (es) { self.visible = es[es.length - 1].isIntersecting; self._loop(); });
    this.io.observe(root);
    this._fit();
    this._render();
    this._loop();
  };

  Carousel.prototype._initGL = function () {
    var gl = this.cv.getContext('webgl', { premultipliedAlpha: true, antialias: false, alpha: true });
    this.gl = null; this.ctx2d = null;
    if (gl) {
      var sh = function (t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
      var pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG(this.n)));
      gl.linkProgram(pr);
      if (gl.getProgramParameter(pr, gl.LINK_STATUS)) {
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var loc = gl.getAttribLocation(pr, 'p');
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        this.u = {};
        ['uC', 'uCol', 'uPx', 'uK', 'uH', 'uAA', 'uOff', 'uT0', 'uT1', 'uP0', 'uP1', 'uFade'].forEach(function (n) { this.u[n] = gl.getUniformLocation(pr, n); }, this);
        gl.uniform1i(this.u.uT0, 0); gl.uniform1i(this.u.uT1, 1);
        this.blank = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.blank);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        this.gl = gl;
        gl.viewport(0, 0, this.cv.width, this.cv.height);
        this.tex = [];
        for (var i = 0; i < this.people.length; i++) this._upload(i);
        return;
      }
      console.warn('[sm-metaballs] shader failed, using 2D fallback');
    }
    this.ctx2d = this.cv.getContext('2d');
  };

  // Portrait -> square power-of-two texture (centre crop, like object-fit: cover)
  // with mipmaps, so it stays smooth at any size. Falls back to the <img> if the
  // image can't be uploaded (e.g. cross-origin without CORS).
  Carousel.prototype._upload = function (i) {
    var gl = this.gl, img = this.people[i];
    if (!gl || this.tex[i] || !img.complete || !img.naturalWidth) return;
    var sw = img.naturalWidth, sh = img.naturalHeight, m = Math.min(sw, sh), S = 64;
    while (S < m && S < 1024) S *= 2;
    var c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(img, (sw - m) / 2, (sh - m) / 2, m, m, 0, 0, S, S);
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); }
    catch (e) { gl.deleteTexture(t); this.tex[i] = false; return; }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex[i] = t;
  };

  Carousel.prototype._fit = function () {
    var dpr = Math.min(global.devicePixelRatio || 1, this.o.maxDpr);
    var W = Math.max(1, this.root.clientWidth), H = Math.max(1, this.root.clientHeight);
    var w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (this.cv.width !== w || this.cv.height !== h) {
      this.cv.width = w; this.cv.height = h;
      if (this.gl) this.gl.viewport(0, 0, w, h);
    }
    // Fit the design space inside the element (contain) and centre it.
    this.scale = Math.min(W / this.o.view[0], H / this.o.view[1]);   // CSS px per view unit
    this.ox = (W - this.o.view[0] * this.scale) / 2;                 // CSS px
    this.oy = (H - this.o.view[1] * this.scale) / 2;
    this.dpr = w / W;
  };

  Carousel.prototype._step = function (now) {
    var dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    if (!this.started) {
      if (!this.born) this.born = now;
      if (this._ready() || now - this.born > this.o.readyTimeout * 1000) this.started = true;
      else return;                                   // hold the clock until there is something to show
    }
    if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / this.o.fadeIn);
    if (this.playing) this.clock += dt * Math.max(0, this.o.speed);
  };

  // The portraits visible in the current frame have loaded (or failed) and been uploaded.
  Carousel.prototype._ready = function () {
    var self = this;
    return (this.visibleNow || []).every(function (i) {
      var img = self.people[i];
      return !!img.getAttribute('src') && img.complete && (!self.gl || self.tex[i] !== undefined || !img.naturalWidth);
    });
  };


  Carousel.prototype._render = function () {
    var o = this.o, cx = o.view[0] / 2, cy = o.view[1] / 2, P = this.people.length || 1;
    var cycleLen = Math.max(0.01, o.hold + o.move), cycle = Math.floor(this.clock / cycleLen), local = this.clock - cycle * cycleLen;
    var p = o.move > 0 ? clamp((local - o.hold) / o.move, 0, 1) : (local >= o.hold ? 1 : 0);
    var e = 0.5 - 0.5 * Math.cos(Math.PI * p);           // sine ease in/out
    var apart = (1 - Math.cos(TAU * p)) / 2;             // 0 at rest, 1 mid-glide
    var breathe = Math.sin(this.clock * 0.8);
    var shown = {};

    for (var j = 0; j < this.n; j++) {
      // u is the blob's continuous slot position. When a glide ends, blob kk at
      // u = kk+1 becomes blob kk+1 at u = kk+1, so everything derived from u
      // (not from kk) carries over without a jump.
      var kk = j - this.sides, u = kk + e, a = Math.abs(u);
      var x = cx + (u < 0 ? -1 : 1) * slot(o.slotsX, u) * (1 + o.spread * apart);
      var r = slot(o.slotsR, u) * (1 - o.shrink * apart);
      r *= 1 + o.breathe * breathe * Math.cos(u * 1.3) * smooth(0.25, 0.9, a);
      r = Math.max(0, r);
      var person = mod(kk - cycle, P), w = clamp(1 - a * 1.1, 0, 1), ring = this.rings[person] || this.sand;
      this.C[j * 3] = x; this.C[j * 3 + 1] = cy; this.C[j * 3 + 2] = r;
      for (var c = 0; c < 3; c++) this.COL[j * 3 + c] = lerp(this.sand[c], ring[c], w);
      var op = clamp(1 - a * 1.7, 0, 1);
      if (op > 0 && this.people.length) shown[person] = { x: x, r: r * o.portrait, op: op * op };
    }

    // portraits: in the shader when their texture is ready, else the <img> as a fallback
    var s = this.scale, ox = this.ox, oy = this.oy, tex = this.gl ? this.tex : [], gp = [];
    var F = this.fade * this.fade * (3 - 2 * this.fade);     // eased fade-in
    this.visibleNow = Object.keys(shown).map(Number);
    this.people.forEach(function (el, i) {
      var v = shown[i];
      if (v && tex[i]) gp.push({ t: tex[i], v: v });          // drawn in the shader
      if (!v || tex[i] || !el.complete || !el.naturalWidth) { if (!el.hidden) el.hidden = true; return; }
      if (el.hidden) el.hidden = false;                        // fallback: show the <img> itself
      var d = v.r * 2 * s;
      el.style.width = el.style.height = d.toFixed(2) + 'px';
      el.style.transform = 'translate3d(' + (ox + (v.x - v.r) * s).toFixed(2) + 'px,' + (oy + (cy - v.r) * s).toFixed(2) + 'px,0)';
      el.style.opacity = (v.op * F).toFixed(3);
    });

    if (this.gl) {
      var gl = this.gl, u = this.u;
      gl.uniform3fv(u.uC, this.C); gl.uniform3fv(u.uCol, this.COL);
      gl.uniform1f(u.uPx, 1 / (this.scale * this.dpr)); gl.uniform1f(u.uK, o.join);
      gl.uniform2f(u.uOff, this.ox * this.dpr, this.oy * this.dpr);
      gl.uniform1f(u.uH, this.cv.height); gl.uniform1f(u.uAA, o.aa); gl.uniform1f(u.uFade, F);
      for (var t = 0; t < 2; t++) {
        var q = gp[t];
        gl.activeTexture(gl.TEXTURE0 + t);
        gl.bindTexture(gl.TEXTURE_2D, q ? q.t : this.blank);
        if (q) gl.uniform4f(t ? u.uP1 : u.uP0, q.v.x, cy, q.v.r, q.v.op);
        else gl.uniform4f(t ? u.uP1 : u.uP0, 0, 0, 0, 0);
      }
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (this.ctx2d) {
      var g = this.ctx2d, k2 = this.scale * this.dpr;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height); g.globalAlpha = F;
      g.setTransform(k2, 0, 0, k2, this.ox * this.dpr, this.oy * this.dpr);
      for (var m = 0; m < this.n; m++) {
        var col = this.COL;
        g.fillStyle = 'rgb(' + [0, 1, 2].map(function (q) { return Math.round(col[m * 3 + q] * 255); }).join(',') + ')';
        g.beginPath(); g.arc(this.C[m * 3], this.C[m * 3 + 1], this.C[m * 3 + 2], 0, TAU); g.fill();
      }
    }
  };

  Carousel.prototype._loop = function () {
    var self = this;
    var run = this.playing && this.visible;
    if (run && !this.raf) {
      this.last = 0;
      var tick = function (now) { self._step(now); self._render(); self.raf = requestAnimationFrame(tick); };
      this.raf = requestAnimationFrame(tick);
    } else if (!run && this.raf) {
      cancelAnimationFrame(this.raf); this.raf = 0;
    }
  };

  Carousel.prototype.play = function () { this.playing = true; this._loop(); return this; };
  Carousel.prototype.pause = function () { this.playing = false; this._loop(); return this; };
  Carousel.prototype.toggle = function () { return this.playing ? this.pause() : this.play(); };
  Carousel.prototype.setSpeed = function (v) { this.o.speed = v; return this; };
  Carousel.prototype.setTiming = function (t) {
    var self = this;
    ['hold', 'move', 'speed'].forEach(function (k) { if (t && t[k] !== undefined) self.o[k] = t[k]; });
    return this;
  };
  Carousel.prototype.destroy = function () {
    var self = this;
    this.pause(); this.ro.disconnect(); this.io.disconnect();
    this.people.forEach(function (el, i) { el.removeEventListener('load', self._onload[i]); });
    this.cv.removeEventListener('webglcontextlost', this._lost);
    this.cv.removeEventListener('webglcontextrestored', this._restored);
    if (this.gl) { var ext = this.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }
    this.cv.remove();
    this.created.forEach(function (el) { el.remove(); });
    this.people.forEach(function (el) { el.removeAttribute('style'); });
    this.root.classList.remove('sm-metaballs--fade');
    this.root.style.aspectRatio = '';
    delete this.root.__smMetaballs;
  };

  var api = {
    defaults: DEFAULTS,
    mount: function (target, opts) {
      var el = typeof target === 'string' ? document.querySelector(target) : target;
      if (!el) { console.warn('[sm-metaballs] mount target not found:', target); return null; }
      if (el.__smMetaballs) el.__smMetaballs.destroy();
      return (el.__smMetaballs = new Carousel(el, opts));
    }
  };
  api.init = api.mount;
  global.SharpMindsMetaballs = api;

  // Markup-only usage: every [data-sm-metaballs] element is mounted on load.
  function auto() {
    document.querySelectorAll('[data-sm-metaballs]').forEach(function (el) { if (!el.__smMetaballs) api.mount(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
})(window);
