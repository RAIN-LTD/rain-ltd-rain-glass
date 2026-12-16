/* Storm rain sheeting down glass.
   Layers, back to front:
   1. Dense slanted rain lines outside the pane (blurred, low contrast).
   2. A water film: large soft patches of water slowly sheeting down,
      thickness drifting, so the pane looks flooded in places.
   3. Rivulets: wide channels (6-18px) rushing from the top with bright
      edges and moving internal texture; gusts periodically speed the
      whole pane up and swing the wind slant.
   4. Impact splashes: drops constantly hitting the glass, expanding
      rings with tiny satellite beads.
   5. Still beads sitting in the film, plus heavy runners that merge
      and race down leaving a clear track.
   Sprite-based drawing, DPR capped, paused when hidden, one static
   frame under reduced motion.

   Resize: mobile scrolling collapses the address bar and fires resize
   with a height-only change. That must NOT regenerate the rain, or the
   drops visibly jump on every scroll. Only a width change over 40px
   (or an orientation flip) rebuilds the field; height changes just
   resize the canvas and keep every drop where it was. */
(function () {
  "use strict";
  var canvas = document.getElementById("rain");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var W = 0, H = 0;
  var drops = [], runners = [], rivulets = [], splashes = [], outside = [], film = [];
  var raf = null, last = 0, elapsed = 0;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* Gusts: slow swell plus sharper pulses. Returns a speed multiplier
     around 1 that surges to ~2.1, and a wind slant that swings with it. */
  function gustAt(t) {
    var swell = Math.pow(Math.max(0, Math.sin(t * 0.45)), 3);
    var pulse = Math.pow(Math.max(0, Math.sin(t * 1.7 + 1.3)), 6);
    return 1 + swell * 0.75 + pulse * 0.45;
  }
  function slantAt(t) {
    return 0.10 + 0.10 * Math.sin(t * 0.45) + 0.05 * Math.sin(t * 1.7 + 1.3);
  }

  /* ---- sprites ---- */
  var dropSprite = document.createElement("canvas");
  dropSprite.width = dropSprite.height = 64;
  (function paintDrop() {
    var c = dropSprite.getContext("2d");
    var g = c.createRadialGradient(21, 19, 3, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(232,242,250,0.55)");
    g.addColorStop(0.8, "rgba(105,132,158,0.55)");
    g.addColorStop(1, "rgba(45,66,86,0.75)");
    c.fillStyle = g;
    c.beginPath(); c.arc(32, 32, 30, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,0.98)";
    c.beginPath(); c.arc(20.5, 19.5, 8, 0, Math.PI * 2); c.fill();
  })();

  /* Soft water-film patch: bright core fading out, stretched vertically
     when drawn so it reads as a sheet of water, not a blob. */
  var filmSprite = document.createElement("canvas");
  filmSprite.width = 128; filmSprite.height = 256;
  (function paintFilm() {
    var c = filmSprite.getContext("2d");
    var g = c.createRadialGradient(64, 110, 8, 64, 128, 124);
    g.addColorStop(0, "rgba(240,247,252,0.85)");
    g.addColorStop(0.55, "rgba(214,228,238,0.42)");
    g.addColorStop(1, "rgba(200,216,228,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 256);
  })();

  function drawDrop(x, y, r, alpha) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(dropSprite, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  /* ---- field builders (only on first load / real width change) ---- */
  function makeDrops() {
    drops = [];
    var count = Math.min(1700, Math.max(700, Math.round((W * H) / 1150)));
    var clusters = [];
    for (var c = 0; c < 16; c++) clusters.push({ x: rand(0, W), y: rand(0, H), r: rand(70, 230) });
    for (var i = 0; i < count; i++) {
      var x, y;
      if (Math.random() < 0.72) {
        var cl = clusters[Math.floor(Math.random() * clusters.length)];
        var ang = rand(0, Math.PI * 2);
        var dist = Math.abs(rand(0, 1) + rand(0, 1) - 1) * cl.r;
        x = cl.x + Math.cos(ang) * dist;
        y = cl.y + Math.sin(ang) * dist * 1.3;
      } else { x = rand(0, W); y = rand(0, H); }
      if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;
      drops.push({
        x: x, y: y,
        r: Math.random() < 0.72 ? rand(1.4, 3.1) : rand(3.1, 5.2),
        a: rand(0.6, 1)
      });
    }
  }

  function makeFilm() {
    film = [];
    var n = Math.max(7, Math.round(W / 90));
    for (var i = 0; i < n; i++) {
      film.push({
        x: rand(-40, W), y: rand(-H * 0.4, H),
        w: rand(90, 230), h: rand(260, 560),
        v: rand(14, 42),            /* slow sheeting */
        a: rand(0.10, 0.24),
        phase: rand(0, Math.PI * 2) /* thickness breathing */
      });
    }
  }

  function spawnRivulet(anywhere) {
    rivulets.push({
      x: rand(6, W - 6),
      y: anywhere ? rand(-H * 0.3, H * 0.6) : rand(-260, -40),
      len: rand(180, 460),
      w: rand(6, 18),
      v: rand(340, 760),
      wobble: rand(0, Math.PI * 2),
      tex: rand(0, 100) /* internal texture offset */
    });
  }
  function makeRivulets() {
    rivulets = [];
    var n = clamp(Math.round(W / 34), 10, 26);
    for (var i = 0; i < n; i++) spawnRivulet(true);
  }

  function makeOutside() {
    outside = [];
    var n = clamp(Math.round(W / 3.2), 130, 320);
    for (var i = 0; i < n; i++) {
      outside.push({
        x: rand(-80, W), y: rand(-H, H),
        len: rand(60, 150), v: rand(850, 1500),
        a: rand(0.06, 0.17), w: rand(1, 2.4)
      });
    }
  }

  function spawnRunner(anywhere) {
    if (runners.length >= 20) return;
    var big = Math.random() < 0.25;
    runners.push({
      x: rand(10, W - 10),
      y: anywhere ? rand(0, H * 0.7) : rand(-40, H * 0.3),
      r: big ? rand(5.5, 7.5) : rand(3.6, 5.6),
      v: big ? rand(320, 520) : rand(150, 300),
      wobble: rand(0, Math.PI * 2),
      trail: [], life: 0, maxLife: rand(5, 12)
    });
  }

  function buildField() {
    makeDrops(); makeFilm(); makeRivulets(); makeOutside();
    runners = []; splashes = [];
    for (var k = 0; k < 14; k++) spawnRunner(true);
  }

  /* ---- layers ---- */
  function drawOutside(dt, gust, slant) {
    ctx.lineCap = "round";
    for (var i = 0; i < outside.length; i++) {
      var s = outside[i];
      s.y += s.v * gust * dt;
      s.x += s.v * slant * gust * dt;
      if (s.y - s.len > H) { s.y = rand(-120, -10); s.x = rand(-100, W); }
      if (s.x > W + 40) s.x -= W + 120;
      ctx.strokeStyle = "rgba(222,234,244," + s.a + ")";
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - s.len);
      ctx.lineTo(s.x + s.len * slant, s.y);
      ctx.stroke();
    }
  }

  function drawFilm(dt, gust) {
    for (var i = 0; i < film.length; i++) {
      var f = film[i];
      f.y += f.v * gust * dt;
      f.phase += dt * 0.7;
      if (f.y - f.h > H) { f.y = -f.h * rand(0.4, 1); f.x = rand(-40, W); }
      /* thickness breathes: alpha and width swell and thin */
      var breathe = 0.75 + 0.25 * Math.sin(f.phase);
      ctx.globalAlpha = f.a * breathe;
      ctx.drawImage(filmSprite, f.x - f.w / 2, f.y, f.w * (0.9 + 0.2 * breathe), f.h);
    }
    ctx.globalAlpha = 1;
  }

  function drawRivulets(dt, gust, slant) {
    ctx.lineCap = "round";
    for (var i = rivulets.length - 1; i >= 0; i--) {
      var r = rivulets[i];
      r.y += r.v * gust * dt;
      r.x += Math.sin(elapsed * 2.2 + r.wobble) * 9 * dt + slant * 26 * gust * dt;
      r.tex += r.v * 1.6 * gust * dt;
      var headY = r.y, tailY = r.y - r.len;
      var sway = Math.sin(elapsed * 2.2 + r.wobble) * 4;

      /* channel body: translucent water column */
      var grad = ctx.createLinearGradient(0, tailY, 0, headY);
      grad.addColorStop(0, "rgba(226,238,247,0)");
      grad.addColorStop(0.35, "rgba(226,238,247,0.20)");
      grad.addColorStop(1, "rgba(238,246,251,0.34)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = r.w;
      ctx.beginPath();
      ctx.moveTo(r.x + sway, tailY);
      ctx.quadraticCurveTo(r.x - sway, (tailY + headY) / 2, r.x, headY);
      ctx.stroke();

      /* bright edges */
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "rgba(250,253,255,0.5)";
      ctx.beginPath();
      ctx.moveTo(r.x - r.w / 2 + sway, tailY + r.len * 0.25);
      ctx.quadraticCurveTo(r.x - r.w / 2 - sway, (tailY + headY) / 2, r.x - r.w / 2.6, headY);
      ctx.stroke();
      ctx.strokeStyle = "rgba(120,148,170,0.4)";
      ctx.beginPath();
      ctx.moveTo(r.x + r.w / 2 + sway, tailY + r.len * 0.25);
      ctx.quadraticCurveTo(r.x + r.w / 2 - sway, (tailY + headY) / 2, r.x + r.w / 2.6, headY);
      ctx.stroke();

      /* internal flow texture: short bright dashes racing inside */
      ctx.lineWidth = Math.max(1.4, r.w * 0.22);
      ctx.strokeStyle = "rgba(252,254,255,0.55)";
      var spacing = 46;
      var off = r.tex % spacing;
      ctx.beginPath();
      for (var yy = tailY + off; yy < headY - 14; yy += spacing) {
        var xx = r.x + Math.sin((yy / r.len) * 3 + r.wobble) * sway * 0.6;
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx + slant * 18, yy + 18);
      }
      ctx.stroke();

      /* heavy head drop leading the channel */
      drawDrop(r.x, headY, r.w * 0.62, 0.95);

      if (tailY > H + 20) {
        rivulets.splice(i, 1);
        spawnRivulet(false);
      }
    }
  }

  function drawSplashes(dt) {
    /* constant impacts across the pane */
    var rate = clamp(W / 9, 26, 70); /* per second */
    if (Math.random() < dt * rate) {
      var n = 1 + Math.floor(Math.random() * 3);
      for (var s = 0; s < n; s++) {
        splashes.push({
          x: rand(0, W), y: rand(0, H), r: rand(1.5, 3),
          vr: rand(26, 58), life: 0, max: rand(0.28, 0.5)
        });
      }
    }
    for (var i = splashes.length - 1; i >= 0; i--) {
      var p = splashes[i];
      p.life += dt;
      p.r += p.vr * dt;
      var f = 1 - p.life / p.max;
      if (f <= 0) { splashes.splice(i, 1); continue; }
      ctx.strokeStyle = "rgba(248,252,255," + (0.65 * f) + ")";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.r, p.r * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      drawDrop(p.x, p.y, 1.8, 0.8 * f);
    }
  }

  function drawRunners(dt, gust) {
    if (Math.random() < dt * 4) spawnRunner(false);
    for (var i = runners.length - 1; i >= 0; i--) {
      var r = runners[i];
      r.life += dt;
      var pulse = 0.7 + 0.3 * Math.sin(r.life * 3.4 + r.wobble);
      r.y += r.v * pulse * gust * dt;
      r.x += Math.sin(r.life * 3.1 + r.wobble) * 6 * dt;
      for (var k = drops.length - 1; k >= 0; k--) {
        var d = drops[k];
        if (Math.abs(d.x - r.x) < r.r + d.r && Math.abs(d.y - r.y) < r.r + d.r) {
          drops.splice(k, 1);
          if (r.r < 8.5) r.r += 0.08;
          r.v = Math.min(560, r.v * 1.015);
        }
      }
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 110) r.trail.shift();
      for (var j = 0; j < r.trail.length; j++) {
        var p = r.trail[j], f = j / r.trail.length;
        drawDrop(p.x, p.y, r.r * (0.5 + 0.62 * f), 0.8 * f);
      }
      drawDrop(r.x, r.y, r.r, 1);
      if (Math.random() < dt * 2 && drops.length < 1600) {
        drops.push({ x: r.x + rand(-3, 3), y: r.y - rand(8, 44), r: rand(1.3, 2.8), a: rand(0.7, 1) });
      }
      if (r.y > H + 30 || r.life > r.maxLife) runners.splice(i, 1);
    }
  }

  function drawStatic() {
    ctx.clearRect(0, 0, W, H);
    var i;
    for (i = 0; i < film.length; i++) {
      ctx.globalAlpha = film[i].a;
      ctx.drawImage(filmSprite, film[i].x - film[i].w / 2, film[i].y, film[i].w, film[i].h);
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < drops.length; i++) drawDrop(drops[i].x, drops[i].y, drops[i].r, drops[i].a);
  }

  function frame(t) {
    var dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    elapsed += dt;
    var gust = gustAt(elapsed);
    var slant = slantAt(elapsed);
    ctx.clearRect(0, 0, W, H);
    drawOutside(dt, gust, slant);
    drawFilm(dt, gust);
    drawRivulets(dt, gust, slant);
    var i;
    for (i = 0; i < drops.length; i++) drawDrop(drops[i].x, drops[i].y, drops[i].r, drops[i].a);
    drawSplashes(dt);
    drawRunners(dt, gust);
    raf = requestAnimationFrame(frame);
  }

  /* ---- sizing: scrolling must never reset the rain ---- */
  var lastW = 0, lastLandscape = null;
  function applySize(rebuild) {
    var dpr = Math.min(1.75, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastW = W;
    lastLandscape = W > H;
    if (rebuild) buildField();
    if (reduced) drawStatic();
  }

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var newW = window.innerWidth;
      var newLandscape = newW > window.innerHeight;
      /* Address-bar collapse changes height only: keep every drop,
         rivulet and runner exactly where it is. Rebuild only when
         the width genuinely changes or the device rotates. */
      var rebuild = Math.abs(newW - lastW) > 40 || newLandscape !== lastLandscape;
      applySize(rebuild);
    }, 180);
  });

  document.addEventListener("visibilitychange", function () {
    if (reduced) return;
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    } else if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  });

  applySize(true);
  if (!reduced) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
})();
