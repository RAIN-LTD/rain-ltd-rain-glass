/* Heavy rain on glass: dense clustered drops, many fast runners with wet
   trails, and a fine curtain of quick rivulets. Sprite-based drawing keeps
   it smooth; DPR capped, paused when hidden, static under reduced motion. */
(function () {
  "use strict";
  var canvas = document.getElementById("rain");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var W = 0, H = 0, drops = [], runners = [], streaks = [], raf = null, last = 0;
  var MAX_RUNNERS = 18;

  function rand(a, b) { return a + Math.random() * (b - a); }

  /* Pre-render one drop sprite; drawImage is far cheaper than a fresh
     radial gradient per drop per frame at storm density. */
  var sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  (function paintSprite() {
    var c = sprite.getContext("2d");
    var g = c.createRadialGradient(21, 19, 3, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.45, "rgba(226,236,244,0.30)");
    g.addColorStop(0.82, "rgba(120,145,168,0.32)");
    g.addColorStop(1, "rgba(70,92,112,0.45)");
    c.fillStyle = g;
    c.beginPath(); c.arc(32, 32, 30, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,0.8)";
    c.beginPath(); c.arc(20.5, 19.5, 6.5, 0, Math.PI * 2); c.fill();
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
    var count = Math.min(1150, Math.max(380, Math.round(area / 1850)));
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
      var r = Math.random() < 0.8 ? rand(0.7, 2.0) : rand(2.0, 3.8);
      drops.push({ x: x, y: y, r: r, a: rand(0.35, 0.95) });
    }
  }

  function spawnRunner(anywhere) {
    if (runners.length >= MAX_RUNNERS) return;
    var big = Math.random() < 0.22; /* occasional heavy drop that races down */
    runners.push({
      x: rand(10, W - 10),
      y: anywhere ? rand(0, H * 0.7) : rand(-40, H * 0.35),
      r: big ? rand(3.8, 5.2) : rand(2.4, 4.0),
      v: big ? rand(150, 225) : rand(58, 135), /* px/s, ~3.5x previous */
      wobble: rand(0, Math.PI * 2),
      trail: [],
      life: 0,
      maxLife: rand(6, 14)
    });
  }

  /* Fine rain curtain: thin rivulets sheeting down the pane */
  function makeStreaks() {
    streaks = [];
    var n = Math.min(110, Math.max(50, Math.round(W / 9)));
    for (var i = 0; i < n; i++) {
      streaks.push({
        x: rand(0, W), y: rand(-H, H),
        len: rand(20, 52), v: rand(320, 560),
        a: rand(0.05, 0.16), w: rand(0.8, 1.6)
      });
    }
  }

  function drawStreaks(dt) {
    ctx.lineCap = "round";
    for (var i = 0; i < streaks.length; i++) {
      var s = streaks[i];
      s.y += s.v * dt;
      s.x += s.v * 0.045 * dt; /* slight wind slant */
      if (s.y - s.len > H) { s.y = rand(-80, -10); s.x = rand(0, W); }
      ctx.strokeStyle = "rgba(235,242,248," + s.a + ")";
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - s.len);
      ctx.lineTo(s.x + s.len * 0.045, s.y);
      ctx.stroke();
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
    drawStreaks(dt);
    var i, d;
    for (i = 0; i < drops.length; i++) {
      d = drops[i];
      drawDrop(d.x, d.y, d.r, d.a);
    }
    if (Math.random() < dt * 2.4) spawnRunner(false);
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
          if (r.r < 5.6) r.r += 0.06;
          r.v = Math.min(260, r.v * 1.012);
        }
      }
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 150) r.trail.shift();
      for (var j = 0; j < r.trail.length; j++) {
        var p = r.trail[j];
        var f = j / r.trail.length;
        drawDrop(p.x, p.y, r.r * (0.4 + 0.55 * f), 0.38 * f);
      }
      drawDrop(r.x, r.y, r.r, 0.97);
      if (Math.random() < dt * 1.6 && drops.length < 1400) {
        drops.push({ x: r.x + rand(-2, 2), y: r.y - rand(8, 34), r: rand(0.8, 1.9), a: rand(0.4, 0.85) });
      }
      if (r.y > H + 30 || r.life > r.maxLife) runners.splice(i, 1);
    }
    raf = requestAnimationFrame(frame);
  }

  function resize() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeDrops();
    makeStreaks();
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
    for (var k = 0; k < 11; k++) spawnRunner(true);
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
})();
