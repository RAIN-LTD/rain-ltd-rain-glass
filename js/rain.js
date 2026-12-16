/* Rain on glass: clustered still drops, a few slow runners leaving trails.
   Restrained counts, DPR capped, static under prefers-reduced-motion. */
(function () {
  "use strict";
  var canvas = document.getElementById("rain");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var W = 0, H = 0, drops = [], runners = [], raf = null, last = 0;

  function rand(a, b) { return a + Math.random() * (b - a); }

  function makeDrops() {
    drops = [];
    var area = W * H;
    var count = Math.min(420, Math.max(140, Math.round(area / 5200)));
    /* cluster centres so density is uneven, with clear glass between */
    var clusters = [];
    for (var c = 0; c < 9; c++) {
      clusters.push({ x: rand(0, W), y: rand(0, H), r: rand(90, 260) });
    }
    for (var i = 0; i < count; i++) {
      var x, y;
      if (Math.random() < 0.72) {
        var cl = clusters[Math.floor(Math.random() * clusters.length)];
        var ang = rand(0, Math.PI * 2);
        var dist = Math.abs(rand(0, 1) + rand(0, 1) - 1) * cl.r;
        x = cl.x + Math.cos(ang) * dist;
        y = cl.y + Math.sin(ang) * dist * 1.25;
      } else {
        x = rand(0, W); y = rand(0, H);
      }
      if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;
      var r = Math.random() < 0.82 ? rand(0.7, 1.9) : rand(1.9, 3.4);
      drops.push({ x: x, y: y, r: r, a: rand(0.35, 0.95) });
    }
  }

  function spawnRunner() {
    if (runners.length >= 7) return;
    runners.push({
      x: rand(12, W - 12),
      y: rand(-30, H * 0.45),
      r: rand(2.2, 3.8),
      v: rand(14, 34),          /* px per second, slow */
      wobble: rand(0, Math.PI * 2),
      trail: [],
      life: 0,
      maxLife: rand(9, 20)
    });
  }

  function drawDrop(x, y, r, alpha) {
    /* body: darker rim low, bright core high — light refracted through the drop */
    var g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, "rgba(255,255,255," + (0.85 * alpha) + ")");
    g.addColorStop(0.45, "rgba(226,236,244," + (0.28 * alpha) + ")");
    g.addColorStop(0.82, "rgba(120,145,168," + (0.30 * alpha) + ")");
    g.addColorStop(1, "rgba(70,92,112," + (0.42 * alpha) + ")");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (r > 1.6) {
      ctx.fillStyle = "rgba(255,255,255," + (0.75 * alpha) + ")";
      ctx.beginPath();
      ctx.arc(x - r * 0.38, y - r * 0.42, Math.max(0.5, r * 0.22), 0, Math.PI * 2);
      ctx.fill();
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
    var i, d;
    for (i = 0; i < drops.length; i++) {
      d = drops[i];
      drawDrop(d.x, d.y, d.r, d.a);
    }
    if (Math.random() < dt * 0.55) spawnRunner();
    for (i = runners.length - 1; i >= 0; i--) {
      var r = runners[i];
      r.life += dt;
      /* runners hesitate, then slip: speed eases in pulses */
      var pulse = 0.55 + 0.45 * Math.sin(r.life * 1.7 + r.wobble);
      r.y += r.v * pulse * dt;
      r.x += Math.sin(r.life * 2.3 + r.wobble) * 3.2 * dt;
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 90) r.trail.shift();
      /* trail: a thinning wet track behind the drop */
      for (var j = 0; j < r.trail.length; j++) {
        var p = r.trail[j];
        var f = j / r.trail.length;
        drawDrop(p.x, p.y, r.r * (0.35 + 0.5 * f), 0.34 * f);
      }
      drawDrop(r.x, r.y, r.r, 0.95);
      /* occasionally leave a still drop behind */
      if (Math.random() < dt * 0.8 && drops.length < 520) {
        drops.push({ x: r.x + rand(-2, 2), y: r.y - rand(6, 26), r: rand(0.8, 1.7), a: rand(0.4, 0.8) });
      }
      if (r.y > H + 24 || r.life > r.maxLife) runners.splice(i, 1);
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
    for (var k = 0; k < 3; k++) spawnRunner();
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
})();
