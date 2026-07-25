/* PBCTF 5.0 — dithered dusk background. Companion to pbctf-bg.css.
   Dual-canvas (sharp + bloom), LUT-optimised. No dependencies. */
(function () {
  var host = document.getElementById('pb-bg');
  var va = document.getElementById('pb-a');
  var vb = document.getElementById('pb-b');
  if (!va || !va.getContext) return;

  var ca = va.getContext('2d', { alpha: false });
  var cb = vb.getContext('2d', { alpha: false });
  var off = document.createElement('canvas');
  var co  = off.getContext('2d', { alpha: false });

  var CELL = parseInt(getComputedStyle(document.documentElement)
               .getPropertyValue('--pb-cell'), 10) || 10;
  var LEV = 8;

  /* Four 8-step ramps. Step 0 is void in all of them: most of the frame stays
     unlit, which is what lets the lit cells stay fully saturated. Flattened to
     typed arrays so the inner loop never touches a nested array. */
  function flat(rows) {
    var a = new Float32Array(rows.length * 3);
    for (var n = 0; n < rows.length; n++) {
      a[n * 3] = rows[n][0]; a[n * 3 + 1] = rows[n][1]; a[n * 3 + 2] = rows[n][2];
    }
    return a;
  }
  var SKY = flat([[3,4,10],[6,10,26],[10,20,52],[14,38,88],[20,72,132],[34,124,178],[74,190,214],[174,224,236]]);
  var TEA = flat([[3,6,12],[5,14,26],[8,30,44],[10,52,68],[14,86,102],[24,134,146],[56,196,196],[176,234,230]]);
  var HOR = flat([[3,4,10],[12,10,20],[34,20,26],[72,38,28],[124,66,32],[186,112,40],[236,176,72],[240,216,158]]);
  var LND = flat([[3,6,8],[5,16,14],[8,32,22],[12,58,30],[24,98,38],[52,150,46],[110,214,62],[200,240,168]]);

  var BAYER = new Float32Array([0,8,2,10, 12,4,14,6, 3,11,1,9, 15,7,13,5]);
  for (var q = 0; q < 16; q++) BAYER[q] = (BAYER[q] / 16 - 0.5) / LEV;

  /* Lookup tables. This runs on every page for every visitor, so the hot loop
     uses tables instead of Math.sin / exp / pow. Visually indistinguishable. */
  var SINN = 2048, SINS = SINN / (Math.PI * 2), SIN = new Float32Array(SINN);
  for (var q2 = 0; q2 < SINN; q2++) SIN[q2] = Math.sin(q2 / SINS);
  function sn(x) { return SIN[(x * SINS | 0) & (SINN - 1)]; }

  var EXPN = 512, EXPMAX = 9, EXPS = EXPN / EXPMAX, EXP = new Float32Array(EXPN + 1);
  for (var q3 = 0; q3 <= EXPN; q3++) EXP[q3] = Math.exp(-q3 / EXPS);
  function ex(x) { return x >= EXPMAX ? 0 : EXP[x * EXPS | 0]; }   /* exp(-x), x >= 0 */

  var G142 = new Float32Array(257), P125 = new Float32Array(257), P260 = new Float32Array(257);
  for (var q4 = 0; q4 <= 256; q4++) {
    var u = q4 / 256;
    G142[q4] = Math.pow(u, 1.47);
    P125[q4] = Math.pow(u, 1.25);
    P260[q4] = Math.pow(u, 2.60);
  }

  var cols = 0, rows = 0, img = null, buf = null;
  var XN, YN, X24, X34, X90, X22, Y30, HZ, IHZ, INVLAND, CLR, HASH, PHASE;
  var mx = -9999, my = -9999, tx = -9999, ty = -9999;
  var ripples = [];
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function resize() {
    cols = Math.ceil(host.clientWidth / CELL) + 1;
    rows = Math.ceil(host.clientHeight / CELL) + 1;

    off.width = cols; off.height = rows;
    img = co.createImageData(cols, rows);
    buf = img.data;
    for (var k = 3; k < buf.length; k += 4) buf[k] = 255;

    va.width = cols * CELL; va.height = rows * CELL;
    vb.width = cols;        vb.height = rows;        /* CSS upscales this one */
    ca.imageSmoothingEnabled = false;

    XN = new Float32Array(cols); X24 = new Float32Array(cols);
    X34 = new Float32Array(cols); X90 = new Float32Array(cols);
    X22 = new Float32Array(cols); HZ = new Float32Array(cols);
    IHZ = new Float32Array(cols); INVLAND = new Float32Array(cols);
    for (var i = 0; i < cols; i++) {
      var xn = i / cols;
      XN[i] = xn; X24[i] = xn * 2.4; X34[i] = xn * 3.4; X90[i] = xn * 9.0; X22[i] = xn * 2.2;
    }
    YN = new Float32Array(rows); Y30 = new Float32Array(rows); CLR = new Float32Array(rows);
    for (var j = 0; j < rows; j++) { YN[j] = j / rows; Y30[j] = (j / rows) * 3.0; }

    /* per-cell noise is static, so pay for it once */
    var n = cols * rows;
    HASH = new Uint8Array(n); PHASE = new Float32Array(n);
    for (var idx = 0; idx < n; idx++) {
      var s = Math.sin((idx % cols) * 12.9898 + ((idx / cols) | 0) * 78.233) * 43758.5453;
      var h = s - Math.floor(s);
      HASH[idx] = h > 0.9955 ? 1 : 0;
      PHASE[idx] = h * 6.283;
    }
  }

  function frame(now) {
    var t = now * 0.001, i, j, r;
    mx += (tx - mx) * 0.08;
    my += (ty - my) * 0.08;

    var live = [];
    for (i = 0; i < ripples.length; i++) {
      var age = t - ripples[i].t;
      if (age < 2.6) { ripples[i].age = age; live.push(ripples[i]); }
    }
    ripples = live;
    var nrip = ripples.length;

    /* per-column and per-row work, hoisted out of the cell loop */
    var thz = t * 0.09;
    for (i = 0; i < cols; i++) {
      var hz = 0.78 + 0.028 * sn(X24[i] + thz);
      HZ[i] = hz; IHZ[i] = 1 / hz; INVLAND[i] = 1 / (1 - hz);
    }
    var t013 = t * 0.13;
    for (j = 0; j < rows; j++) CLR[j] = sn(YN[j] * 5.0 + t013) * 1.5;

    var t018 = t * 0.18, t085 = t * 0.85, t007 = t * 0.07, t021 = t * 2.1;
    var k = 0, idx = 0, rad2 = 52000;

    for (j = 0; j < rows; j++) {
      var yn = YN[j], cy = j * CELL, clr = CLR[j], y30 = Y30[j], bay = (j & 3) * 4;

      for (i = 0; i < cols; i++, idx++) {
        var cx = i * CELL, hzi = HZ[i];
        var v, f = 0, land = yn >= hzi;

        if (!land) {
          var clouds = 0.5 + 0.5 * sn(X34[i] - t018 + clr);
          var d = yn * IHZ[i];
          v = (0.17 + 0.46 * clouds) * (0.16 + 1.02 * P260[d * 256 | 0]);
        } else {
          f = (yn - hzi) * INVLAND[i];
          var waves = 0.5 + 0.5 * sn(X90[i] + f * 7.0 - t085);
          v = (0.26 + 0.52 * waves) * (0.20 + 1.25 * P125[f * 256 | 0]);
        }

        var dg = (yn - hzi) * 20;
        var glow = ex(dg * dg);
        v += 0.55 * glow;

        /* sparse twinkles — flowers in the field, faint stars in the sky */
        if (HASH[idx]) v += 1.05 * (0.5 + 0.5 * sn(t021 + PHASE[idx])) * (0.35 + 0.9 * f);

        /* the cursor is a small warm sun */
        var dx = cx - mx, dy = cy - my;
        var m = ex((dx * dx + dy * dy) / rad2);
        v += 0.55 * m;
        var warm = glow * 1.15 + 0.85 * m;

        for (r = 0; r < nrip; r++) {
          var rp = ripples[r];
          var rx = cx - rp.x, ry = cy - rp.y;
          var edge = (Math.sqrt(rx * rx + ry * ry) - rp.age * 470) / 64;
          var ring = ex(edge * edge) * (1 - rp.age / 2.6);
          v += 0.95 * ring; warm += 0.8 * ring;
        }

        /* gamma push keeps the top of the ramp rare, so it stays vivid */
        v = v < 0 ? 0 : v > 1 ? 1 : v;
        v = G142[v * 256 | 0] + BAYER[bay + (i & 3)];
        var lvl = v <= 0 ? 0 : v >= 1 ? LEV - 1 : (v * LEV) | 0;
        var p = lvl * 3;

        /* hue: drifting indigo/teal bands in the sky, warm wash at the horizon */
        var b0, b1, b2;
        if (!land) {
          var cool = 0.5 + 0.5 * sn(X22[i] - t007 + y30);
          b0 = SKY[p]     + (TEA[p]     - SKY[p])     * cool;
          b1 = SKY[p + 1] + (TEA[p + 1] - SKY[p + 1]) * cool;
          b2 = SKY[p + 2] + (TEA[p + 2] - SKY[p + 2]) * cool;
        } else {
          b0 = LND[p]; b1 = LND[p + 1]; b2 = LND[p + 2];
        }

        var w = warm > 1 ? 1 : warm;
        buf[k]     = b0 + (HOR[p]     - b0) * w;
        buf[k + 1] = b1 + (HOR[p + 1] - b1) * w;
        buf[k + 2] = b2 + (HOR[p + 2] - b2) * w;
        k += 4;
      }
    }

    co.putImageData(img, 0, 0);
    ca.drawImage(off, 0, 0, cols, rows, 0, 0, va.width, va.height);
    cb.drawImage(off, 0, 0);
    if (!still) requestAnimationFrame(frame);
  }

  window.addEventListener('resize', function () {
    resize(); if (still) frame(performance.now());
  }, { passive: true });

  window.addEventListener('pointermove', function (e) {
    tx = e.clientX; ty = e.clientY;
  }, { passive: true });

  /* The ripple is an ambient backdrop flourish. Firing it on links and controls
     means a half-drawn ring flashes as the page navigates away, which reads as a
     glitch — so only ripple on clicks that actually land on the backdrop. */
  var INTERACTIVE = 'a, button, input, select, textarea, label, summary, details,' +
    ' dialog, [role="button"], [role="tab"], [data-bs-toggle], .nav-link,' +
    ' .challenge-button, .modal, .modal-content, .toast';

  window.addEventListener('pointerdown', function (e) {
    if (still) return;
    var target = e.target;
    if (target && target.closest && target.closest(INTERACTIVE)) return;
    ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() * 0.001, age: 0 });
    if (ripples.length > 5) ripples.shift();
  }, { passive: true });

  window.addEventListener('pointerleave', function () { tx = -9999; ty = -9999; });

  resize();
  frame(performance.now());
})();
