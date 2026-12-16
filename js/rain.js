/* Heavy rain on glass: dense clustered drops, many fast runners with wet
   trails, and a fine curtain of quick rivulets. Sprite-based drawing keeps
   it smooth; DPR capped, paused when hidden, static under reduced motion. */
(function () {
  "use strict";
  var canvas = document.getElementById("rain");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var W = 0, H = 0, drops = [], runners = [], streaks = [], outside = [], raf = null, last = 0;
  var MAX_RUNNERS = 24;

  function rand(a, b) { return a + Math.random() * (b - a); }

  /* Pre-render one drop sprite; drawImage is far cheaper than a fresh
     radial gradient per drop per frame at storm density. */
  var sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  (function paintSprite() {
    var c = sprite.getContext("2d");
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

  function drawDrop(x, y, r, alpha) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  function makeDrops() {
    drops = [];
    var area = W * H;
    /* ~2.8x the previous density */
    var count = Math.min(1600, Math.max(650, Math.round(area / 1300)));
    var clusters = [];
    for (var c = 0; c < 14; c++) {
      clusters.push({ x: rand(0, W), y: rand(0, H), r: rand(80, 240) });
    }
    for (var i = 0; i < count; i++) {
      var x, y;
      if (Math.random() < 0.7) {
        var cl = clusters[Math.floor(Math.random() * clusters.length)];
        var ang = rand(0, Math.PI * 2);
        var dist = Math.abs(rand(0, 1) + rand(0, 1) - 1) * cl.r;
        x = cl.x + Math.cos(ang) * dist;
        y = cl.y + Math.sin(ang) * dist * 1.25;
      } else {
        x = rand(0, W); y = rand(0, H);
      }
      if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;
      var r = Math.random() < 0.75 ? rand(1.5, 3.2) : rand(3.2, 5.0);
      drops.push({ x: x, y: y, r: r, a: rand(0.65, 1) });
    }
  }

  function spawnRunner(anywhere) {
    if (runners.length >= MAX_RUNNERS) return;
    var big = Math.random() < 0.22; /* occasional heavy drop that races down */
    runners.push({
      x: rand(10, W - 10),
      y: anywhere ? rand(0, H * 0.7) : rand(-40, H * 0.35),
      r: big ? rand(5.5, 7.5) : rand(3.6, 5.6),
      v: big ? rand(300, 480) : rand(120, 260), /* px/s, storm speed */
      wobble: rand(0, Math.PI * 2),
      trail: [],
      life: 0,
      maxLife: rand(6, 14)
    });
  }

  /* Fine rain curtain: thin rivulets sheeting down the pane */
  function makeStreaks() {
    streaks = [];
    var n = Math.min(180, Math.max(90, Math.round(W / 6)));
    for (var i = 0; i < n; i++) {
      streaks.push({
        x: rand(0, W), y: rand(-H, H),
        len: rand(36, 90), v: rand(600, 1000),
        a: rand(0.16, 0.34), w: rand(1.6, 3.2)
      });
    }
  }

  function drawStreaks(dt) {
    ctx.lineCap = "round";
    for (var i = 0; i < streaks.length; i++) {
      var s = streaks[i];
      s.y += s.v * dt;
      s.x += s.v * 0.09 * dt; /* slight wind slant */
      if (s.y - s.len > H) { s.y = rand(-80, -10); s.x = rand(0, W); }
      ctx.strokeStyle = "rgba(235,242,248," + s.a + ")";
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - s.len);
      ctx.lineTo(s.x + s.len * 0.09, s.y);
      ctx.stroke();
    }
  }

  /* Rain lines falling outside the glass: blurred, low contrast, slanted */
  function makeOutside() {
    outside = [];
    var n = Math.min(140, Math.max(70, Math.round(W / 7)));
    for (var i = 0; i < n; i++) {
      outside.push({ x: rand(0, W), y: rand(-H, H), len: rand(50, 110), v: rand(700, 1150), a: rand(0.05, 0.13), w: rand(1, 2) });
    }
  }
  function drawOutside(dt) {
    ctx.lineCap = "round";
    for (var i = 0; i < outside.length; i++) {
      var s = outside[i];
      s.y += s.v * dt; s.x += s.v * 0.14 * dt;
      if (s.y - s.len > H) { s.y = rand(-100, -10); s.x = rand(-60, W); }
      ctx.strokeStyle = "rgba(220,232,242," + s.a + ")";
      ctx.lineWidth = s.w;
      ctx.beginPath(); ctx.moveTo(s.x, s.y - s.len); ctx.lineTo(s.x + s.len * 0.14, s.y); ctx.stroke();
    }
  }

  function drawStatic() {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i];
      drawDrop(d.x, d.y, d.r, d.a);
    }
  }

  function frame(t) {
    var dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    ctx.clearRect(0, 0, W, H);
    drawOutside(dt);
    drawStreaks(dt);
    var i, d;
    for (i = 0; i < drops.length; i++) {
      d = drops[i];
      drawDrop(d.x, d.y, d.r, d.a);
    }
    if (Math.random() < dt * 5) spawnRunner(false);
    for (i = runners.length - 1; i >= 0; i--) {
      var r = runners[i];
      r.life += dt;
      var pulse = 0.7 + 0.3 * Math.sin(r.life * 3.4 + r.wobble);
      r.y += r.v * pulse * dt;
      r.x += Math.sin(r.life * 3.1 + r.wobble) * 5 * dt;
      /* merge: swallow still drops in the path, grow and speed up */
      for (var k = drops.length - 1; k >= 0; k--) {
        d = drops[k];
        if (Math.abs(d.x - r.x) < r.r + d.r && Math.abs(d.y - r.y) < r.r + d.r) {
          drops.splice(k, 1);
          if (r.r < 8) r.r += 0.08;
          r.v = Math.min(520, r.v * 1.015);
        }
      }
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 150) r.trail.shift();
      for (var j = 0; j < r.trail.length; j++) {
        var p = r.trail[j];
        var f = j / r.trail.length;
        drawDrop(p.x, p.y, r.r * (0.55 + 0.6 * f), 0.75 * f);
      }
      drawDrop(r.x, r.y, r.r, 1);
      if (Math.random() < dt * 1.6 && drops.length < 1400) {
        drops.push({ x: r.x + rand(-3, 3), y: r.y - rand(8, 40), r: rand(1.4, 2.8), a: rand(0.7, 1) });
      }
      if (r.y > H + 30 || r.life > r.maxLife) runners.splice(i, 1);
    }
    raf = requestAnimationFrame(frame);
  }

  function resize() {
    var dpr = Math.min(1.75, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeDrops();
    makeStreaks();
    makeOutside();
    runners = [];
    if (reduced) drawStatic();
  }

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 160);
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

  resize();
  if (!reduced) {
    for (var k = 0; k < 18; k++) spawnRunner(true);
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
})();
