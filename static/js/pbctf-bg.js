/* PBCTF 5.0 — animated dithered background. Companion to pbctf-bg.css.
   No dependencies. Renders a slow-drifting dithered field to a canvas. */
(function () {
  var host = document.getElementById('pb-bg');
  var view = document.getElementById('pb-canvas');
  if (!view || !view.getContext) return;

  var vctx = view.getContext('2d', { alpha: false });
  var off  = document.createElement('canvas');
  var octx = off.getContext('2d', { alpha: false });

  var CELL   = parseInt(getComputedStyle(document.documentElement)
                 .getPropertyValue('--pb-cell'), 10) || 10;
  var LEVELS = 6;

  /* matte ramp: cold teal in the shadows, phosphor green only at the top end */
  var RAMP = [
    [  6, 10,  9],
    [  8, 18, 15],
    [ 11, 27, 20],
    [ 15, 38, 25],
    [ 21, 52, 31],
    [ 30, 74, 40]
  ];

  /* 4x4 ordered dither — this is what gives the matte, screen-printed grain */
  var BAYER = [0,8,2,10, 12,4,14,6, 3,11,1,9, 15,7,13,5];

  var cols = 0, rows = 0, img = null, buf = null;
  var mx = -9999, my = -9999, tx = -9999, ty = -9999;
  var ripples = [];
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function resize() {
    var w = host.clientWidth, h = host.clientHeight;
    cols = Math.ceil(w / CELL) + 1;
    rows = Math.ceil(h / CELL) + 1;
    off.width = cols; off.height = rows;
    view.width = cols * CELL; view.height = rows * CELL;
    img = octx.createImageData(cols, rows);
    buf = img.data;
    for (var i = 3; i < buf.length; i += 4) buf[i] = 255;
    vctx.imageSmoothingEnabled = false;
  }

  function frame(now) {
    var t = now * 0.001;
    mx += (tx - mx) * 0.08;
    my += (ty - my) * 0.08;

    var i, j, k = 0, cx, cy, v, lvl, c;
    var rad2 = 46000;                       /* cursor falloff, in px^2 */
    var live = [];
    for (i = 0; i < ripples.length; i++) {
      var age = t - ripples[i].t;
      if (age < 2.4) { ripples[i].age = age; live.push(ripples[i]); }
    }
    ripples = live;

    for (j = 0; j < rows; j++) {
      var yn = j / rows;
      cy = j * CELL;

      for (i = 0; i < cols; i++) {
        var xn = i / cols;
        cx = i * CELL;

        /* a wavy horizon splits drifting sky from a swaying field */
        var hz = 0.44 + 0.045 * Math.sin(xn * 3.1 + t * 0.11);

        if (yn < hz) {
          var s = (hz - yn) / hz;                       /* 1 at the top */
          v = 0.24
            + 0.20 * Math.sin(xn * 4.2 - t * 0.22 + Math.sin(yn * 6.5 + t * 0.15) * 1.2)
            + 0.10 * Math.sin(xn * 9.3 + t * 0.09);
          v *= 0.50 + 0.80 * (1 - s);
        } else {
          var f = (yn - hz) / (1 - hz);                 /* 0 horizon .. 1 foreground */
          v = 0.24
            + 0.19 * Math.sin(xn * 7.5 + f * 8.5 - t * 0.75) * (0.35 + 0.65 * f)
            + 0.09 * Math.sin(xn * 17.0 - t * 1.35) * f
            + 0.24 * f;
        }

        /* horizon bloom */
        var dh = (yn - hz) * 13;
        v += 0.24 * Math.exp(-dh * dh);

        /* cursor light */
        var dx = cx - mx, dy = cy - my;
        v += 0.55 * Math.exp(-(dx * dx + dy * dy) / rad2);

        /* click ripples */
        for (var r = 0; r < ripples.length; r++) {
          var rp = ripples[r];
          var rr = Math.sqrt((cx - rp.x) * (cx - rp.x) + (cy - rp.y) * (cy - rp.y));
          var edge = (rr - rp.age * 460) / 70;
          v += 0.85 * Math.exp(-edge * edge) * (1 - rp.age / 2.4);
        }

        /* dither, then posterize to the 6-step ramp */
        v += (BAYER[(j & 3) * 4 + (i & 3)] / 16 - 0.5) / LEVELS;
        lvl = v <= 0 ? 0 : v >= 1 ? LEVELS - 1 : (v * LEVELS) | 0;
        c = RAMP[lvl];
        buf[k] = c[0]; buf[k + 1] = c[1]; buf[k + 2] = c[2];
        k += 4;
      }
    }

    octx.putImageData(img, 0, 0);
    vctx.drawImage(off, 0, 0, cols, rows, 0, 0, view.width, view.height);
    if (!still) requestAnimationFrame(frame);
  }

  window.addEventListener('resize', function () {
    resize(); if (still) frame(performance.now());
  }, { passive: true });

  window.addEventListener('pointermove', function (e) {
    tx = e.clientX; ty = e.clientY;
  }, { passive: true });

  window.addEventListener('pointerdown', function (e) {
    if (still) return;
    ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() * 0.001, age: 0 });
    if (ripples.length > 5) ripples.shift();
  }, { passive: true });

  window.addEventListener('pointerleave', function () { tx = -9999; ty = -9999; });

  resize();
  frame(performance.now());
})();
