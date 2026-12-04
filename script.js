(() => {
  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d");
  const hint = document.getElementById("hint");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const BG = [7, 11, 31];
  // Palette: electric violet -> cyan -> mint -> rose
  const PALETTE = [268, 245, 215, 190, 165, 320, 345];

  let W, H, DPR;
  let particles = [];
  let t = 0;
  let energy = 1;                      // boosted by clicks, decays back to 1
  const pointer = { x: -9999, y: -9999, px: -9999, py: -9999, active: false };

  /* ---------- tiny Perlin noise (3D) ---------- */
  const perm = new Uint8Array(512);
  (function seed() {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  })();
  const fade = (x) => x * x * x * (x * (x * 6 - 15) + 10);
  const lerp = (a, b, x) => a + (b - a) * x;
  const grad = (h, x, y, z) => {
    const u = (h & 15) < 8 ? x : y;
    const v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z;
    return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
  };
  function noise(x, y, z) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = fade(x), v = fade(y), w = fade(z);
    const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
    return lerp(
      lerp(lerp(grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z), u),
           lerp(grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z), u), v),
      lerp(lerp(grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1), u),
           lerp(grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1), u), v),
      w
    );
  }

  /* ---------- setup ---------- */
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = `rgb(${BG})`;
    ctx.fillRect(0, 0, W, H);

    const count = Math.min(2200, Math.floor((W * H) / 700));
    particles = Array.from({ length: count }, makeParticle);
  }

  function makeParticle() {
    return {
      x: Math.random() * W,
      y: Math.random() * H,
      px: 0, py: 0,
      speed: 0.6 + Math.random() * 1.4,
      life: Math.random() * 200,
      band: (Math.random() * PALETTE.length) | 0,
    };
  }

  function respawn(p) {
    p.x = Math.random() * W;
    p.y = Math.random() * H;
    p.life = 0;
    p.px = p.x; p.py = p.y;
  }

  /* ---------- interaction ---------- */
  function setPointer(x, y) {
    pointer.px = pointer.x; pointer.py = pointer.y;
    pointer.x = x; pointer.y = y;
    pointer.active = true;
    hint.classList.add("hide");
  }
  window.addEventListener("pointermove", (e) => setPointer(e.clientX, e.clientY));
  window.addEventListener("pointerdown", (e) => {
    setPointer(e.clientX, e.clientY);
    energy = 4;
  });
  window.addEventListener("pointerleave", () => { pointer.active = false; });
  window.addEventListener("resize", resize);

  /* ---------- render loop ---------- */
  const SCALE = 0.0016;   // noise zoom: smaller = broader ribbons
  const BUCKETS = PALETTE.length;

  function frame() {
    t += reduceMotion ? 0 : 0.0016;
    energy += (1 - energy) * 0.04;

    // Soft fade leaves long, silky trails
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = `rgba(${BG[0]},${BG[1]},${BG[2]},0.07)`;
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";

    const paths = Array.from({ length: BUCKETS }, () => new Path2D());
    const reach = 190;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.px = p.x; p.py = p.y;

      const n = noise(p.x * SCALE, p.y * SCALE, t);
      const angle = n * Math.PI * 4;
      let vx = Math.cos(angle) * p.speed * energy;
      let vy = Math.sin(angle) * p.speed * energy;

      // Pointer swirl + gentle pull
      if (pointer.active) {
        const dx = pointer.x - p.x;
        const dy = pointer.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < reach * reach) {
          const d = Math.sqrt(d2) || 1;
          const f = (1 - d / reach) ** 2;
          vx += (-dy / d) * f * 4.2 + (dx / d) * f * 1.1;
          vy += (dx / d) * f * 4.2 + (dy / d) * f * 1.1;
        }
      }

      p.x += vx;
      p.y += vy;
      p.life++;

      if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20 || p.life > 420) {
        respawn(p);
        continue;
      }

      // Fade each streak in and out over its lifetime
      const path = paths[p.band];
      path.moveTo(p.px, p.py);
      path.lineTo(p.x, p.y);
    }

    for (let b = 0; b < BUCKETS; b++) {
      ctx.strokeStyle = `hsla(${PALETTE[b]}, 95%, 62%, 0.55)`;
      ctx.lineWidth = 1.1;
      ctx.stroke(paths[b]);
    }

    // Soft glow where the pointer is
    if (pointer.active) {
      const g = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 140);
      g.addColorStop(0, "rgba(140,170,255,0.14)");
      g.addColorStop(1, "rgba(140,170,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(pointer.x - 140, pointer.y - 140, 280, 280);
    }

    if (!reduceMotion) requestAnimationFrame(frame);
  }

  resize();

  if (reduceMotion) {
    // Paint a still composition instead of animating
    for (let i = 0; i < 260; i++) frame();
  } else {
    requestAnimationFrame(frame);
  }
})();
