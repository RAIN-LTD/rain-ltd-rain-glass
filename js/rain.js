/* Slanted rain streaks only.
   Every raindrop is one straight diagonal line: no beads, no rings,
   no stacked circles, no trailing dots, no water channels. The blurred
   street scene and frosted content card live in CSS/HTML; this canvas
   only draws the falling streaks, with gusts that periodically speed
   the rain up and swing the wind slant.

   Resize: mobile scrolling collapses the address bar and fires resize
   with a height-only change. That must NOT regenerate the rain, or the
   streaks visibly jump on every scroll. Only a width change over 40px
   (or an orientation flip) rebuilds the field; height changes just
   resize the canvas and keep every streak where it was. */
(function () {
  "use strict";
  var canvas = document.getElementById("rain");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var W = 0, H = 0;
  var streaks = [];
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
    return 0.16 + 0.10 * Math.sin(t * 0.45) + 0.05 * Math.sin(t * 1.7 + 1.3);
  }

  /* ---- field builder (only on first load / real width change) ---- */
  function buildField() {
    streaks = [];
    var n = clamp(Math.round(W / 1.9), 210, 520);
    for (var i = 0; i < n; i++) {
      streaks.push({
        x: rand(-80, W), y: rand(-H, H),
        len: rand(80, 200), v: rand(200, 460),
        a: rand(0.08, 0.23), w: rand(1, 2.8),
        j: rand(-0.035, 0.035) /* small random angle offset per streak */
      });
    }
  }

  function drawStreaks(dt, gust, slant) {
    /* butt caps: a streak ends flat, never as a round dot */
    ctx.lineCap = "butt";
    for (var i = 0; i < streaks.length; i++) {
      var s = streaks[i];
      s.y += s.v * gust * dt;
      var sl = slant + s.j;
      s.x += s.v * sl * gust * dt;
      if (s.y - s.len > H) { s.y = rand(-120, -10); s.x = rand(-100, W); }
      if (s.x > W + 40) s.x -= W + 120;
      var tailX = s.x, tailY = s.y - s.len;
      var headX = s.x + s.len * sl, headY = s.y;
      /* fade the tail out so each streak reads as one falling line */
      var grad = ctx.createLinearGradient(tailX, tailY, headX, headY);
      grad.addColorStop(0, "rgba(222,234,244,0)");
      grad.addColorStop(1, "rgba(222,234,244," + s.a + ")");
      ctx.strokeStyle = grad;
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();
    }
  }

  function drawStatic() {
    ctx.clearRect(0, 0, W, H);
    drawStreaks(0, 1, slantAt(0));
  }

  function frame(t) {
    var dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    elapsed += dt;
    ctx.clearRect(0, 0, W, H);
    drawStreaks(dt, gustAt(elapsed), slantAt(elapsed));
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
      /* Address-bar collapse changes height only: keep every streak
         exactly where it is. Rebuild only when the width genuinely
         changes or the device rotates. */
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
