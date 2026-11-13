/**
 * Self-contained HTML document rendered inside the SparkBadge iframe via `srcDoc`.
 *
 * It must be fully standalone: the iframe runs with `sandbox="allow-scripts"`
 * (no `allow-same-origin`), so it has an opaque origin and cannot reach the
 * parent page, cookies, network storage, or any external asset. Keep every
 * style and script inline here.
 */
export const SPARK_BADGE_MARKUP = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Animated credential badge in rain</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; }
  body {
    display: grid;
    place-items: center;
    overflow: hidden;
    background:
      radial-gradient(120% 120% at 50% 0%, #1b2440 0%, #0b0f1c 55%, #05070d 100%);
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  #rain { position: fixed; inset: 0; display: block; }
  .stage {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    padding: 6%;
  }
  .badge {
    position: relative;
    width: min(62%, 260px);
    aspect-ratio: 3 / 4;
    border-radius: 18px;
    padding: 10% 8%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6%;
    text-align: center;
    color: #eaf0ff;
    background:
      linear-gradient(155deg, rgba(255,255,255,0.14), rgba(255,255,255,0.03) 45%, rgba(255,255,255,0.08));
    border: 1px solid rgba(255,255,255,0.18);
    box-shadow:
      0 30px 60px -20px rgba(0,0,0,0.7),
      inset 0 1px 0 rgba(255,255,255,0.25);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    animation: float 6s ease-in-out infinite;
  }
  .badge::after {
    content: "";
    position: absolute;
    inset: -1px;
    border-radius: inherit;
    padding: 1px;
    background: linear-gradient(160deg, rgba(120,170,255,0.9), rgba(120,170,255,0) 40%, rgba(180,140,255,0.7));
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask-composite: exclude;
    opacity: 0.7;
  }
  .seal {
    width: 44%;
    aspect-ratio: 1;
    border-radius: 999px;
    display: grid;
    place-items: center;
    background: radial-gradient(circle at 32% 28%, #8fb4ff, #3a63d6 60%, #24408f);
    box-shadow:
      0 0 0 6px rgba(120,170,255,0.12),
      0 0 34px rgba(120,170,255,0.55);
    animation: pulse 2.8s ease-in-out infinite;
  }
  .seal svg { width: 52%; height: 52%; }
  .title {
    font-size: clamp(11px, 3.6vw, 16px);
    font-weight: 650;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .subtitle {
    font-size: clamp(9px, 2.8vw, 12px);
    letter-spacing: 0.06em;
    color: rgba(234,240,255,0.62);
  }
  .ribbon {
    position: absolute;
    bottom: -7%;
    display: flex;
    gap: 8px;
  }
  .ribbon span {
    width: 14px;
    height: 34px;
    background: linear-gradient(#3a63d6, #24408f);
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%);
    box-shadow: 0 10px 18px -8px rgba(0,0,0,0.6);
  }
  @keyframes float {
    0%, 100% { transform: translateY(-2%) rotate(-1.5deg); }
    50%      { transform: translateY(2%) rotate(1.5deg); }
  }
  @keyframes pulse {
    0%, 100% { box-shadow: 0 0 0 6px rgba(120,170,255,0.12), 0 0 26px rgba(120,170,255,0.45); }
    50%      { box-shadow: 0 0 0 10px rgba(120,170,255,0.05), 0 0 44px rgba(120,170,255,0.8); }
  }
  @media (prefers-reduced-motion: reduce) {
    .badge, .seal { animation: none; }
  }
</style>
</head>
<body>
<canvas id="rain"></canvas>
<div class="stage">
  <div class="badge">
    <div class="seal">
      <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M5 12.5l4.2 4.2L19 7" stroke="#eaf0ff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </div>
    <div class="title">Verified</div>
    <div class="subtitle">Credential&nbsp;&bull;&nbsp;Active</div>
    <div class="ribbon"><span></span><span></span></div>
  </div>
</div>
<script>
  (function () {
    var canvas = document.getElementById("rain");
    var ctx = canvas.getContext("2d");
    var drops = [];
    var raf = 0;
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(innerWidth * dpr);
      canvas.height = Math.floor(innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var count = Math.round((innerWidth * innerHeight) / 9000);
      drops = [];
      for (var i = 0; i < count; i++) {
        drops.push({
          x: Math.random() * innerWidth,
          y: Math.random() * innerHeight,
          len: 8 + Math.random() * 16,
          vy: 260 + Math.random() * 420,
          a: 0.08 + Math.random() * 0.22
        });
      }
    }

    var last = 0;
    function frame(t) {
      var dt = Math.min((t - last) / 1000 || 0, 0.05);
      last = t;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      ctx.lineCap = "round";
      for (var i = 0; i < drops.length; i++) {
        var d = drops[i];
        d.y += d.vy * dt;
        d.x += d.vy * dt * 0.12;
        if (d.y - d.len > innerHeight) {
          d.y = -20;
          d.x = Math.random() * innerWidth;
        }
        ctx.strokeStyle = "rgba(174,201,255," + d.a + ")";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.12, d.y - d.len);
        ctx.stroke();
      }
      raf = requestAnimationFrame(frame);
    }

    function start() {
      cancelAnimationFrame(raf);
      if (reduce) {
        resize();
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        return;
      }
      resize();
      raf = requestAnimationFrame(frame);
    }

    addEventListener("resize", resize);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") cancelAnimationFrame(raf);
      else if (!reduce) raf = requestAnimationFrame(frame);
    });
    start();
  })();
</script>
</body>
</html>`;
