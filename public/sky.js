'use strict';
// ---------- night sky: stars always, fireworks for a win ----------
const Sky = (() => {
  const c = document.getElementById('sky');
  const g = c.getContext('2d');
  let W = 0;
  let H = 0;
  let on = false;
  let sparks = [];
  let nextBurst = 0;
  const stars = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + 0.3, p: Math.random() * 6 }));
  const COLOURS = ['#f6c453', '#ff5c8a', '#2fd6c3', '#ffffff', '#b58cff', '#ffe9a8'];
  function size() { W = c.width = innerWidth; H = c.height = innerHeight; }
  size();
  window.addEventListener('resize', size);
  function burst() {
    const x = W * (0.15 + Math.random() * 0.7);
    const y = H * (0.12 + Math.random() * 0.4);
    const col = COLOURS[Math.floor(Math.random() * COLOURS.length)];
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (Math.random() ** 0.5) * H * 0.0075;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, col });
    }
  }
  function frame(t) {
    g.clearRect(0, 0, W, H);
    for (const s of stars) {
      g.globalAlpha = 0.35 + 0.35 * Math.sin(t / 900 + s.p);
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(s.x * W, s.y * H, s.r * (W / 1600), 0, 7); g.fill();
    }
    if (on && t > nextBurst) { burst(); nextBurst = t + 350 + Math.random() * 650; }
    sparks = sparks.filter((s) => s.life > 0);
    for (const s of sparks) {
      s.x += s.vx; s.y += s.vy; s.vy += H * 0.00007; s.vx *= 0.985; s.vy *= 0.985; s.life -= 0.012;
      g.globalAlpha = Math.max(0, s.life);
      g.fillStyle = s.col;
      g.beginPath(); g.arc(s.x, s.y, Math.max(1.2, W / 600), 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return { party(v) { on = !!v; } };
})();
