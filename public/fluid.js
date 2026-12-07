// Kiju PhotoBooth — Reactive Fluid Background & Liquid Cursor Reveal (100% Offline)
(function () {
  const canvas = document.getElementById('fluidCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let W = (canvas.width = window.innerWidth);
  let H = (canvas.height = window.innerHeight);

  window.addEventListener('resize', () => {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
  });

  // Palette from reference: Void Plum, Electric Violet, Neon Lavender, Deep Indigo
  const ORBS = [
    { x: 0.22, y: 0.30, vx: 0.00025, vy: 0.00018, r: 0.42, color: [108, 60, 233], alpha: 0.42 },
    { x: 0.78, y: 0.25, vx: -0.00020, vy: 0.00022, r: 0.38, color: [155, 107, 255], alpha: 0.30 },
    { x: 0.52, y: 0.78, vx: 0.00016, vy: -0.00024, r: 0.48, color: [76, 29, 149], alpha: 0.45 },
    { x: 0.18, y: 0.82, vx: 0.00022, vy: -0.00015, r: 0.35, color: [124, 58, 237], alpha: 0.32 },
    { x: 0.84, y: 0.72, vx: -0.00018, vy: -0.00019, r: 0.40, color: [196, 181, 253], alpha: 0.16 }
  ];

  // Interactive fluid ripples (from scroll, clicks, keyboard, shutter)
  const ripples = [];
  let pointer = { x: W * 0.5, y: H * 0.5, tx: W * 0.5, ty: H * 0.5, energy: 0 };
  let flowDrift = { x: 0, y: 0 };

  function injectFluidImpulse(x, y, strength = 1, hueShift = false) {
    ripples.push({
      x: x ?? W * 0.5,
      y: y ?? H * 0.5,
      r: 18,
      maxR: Math.max(W, H) * (0.45 + strength * 0.2),
      alpha: Math.min(0.55, 0.28 * strength),
      speed: 7 + strength * 5,
      color: hueShift ? '196, 181, 253' : '124, 58, 237'
    });
    pointer.energy = Math.min(1.6, pointer.energy + 0.45 * strength);
  }

  // Expose globally so booth.js can trigger fluid surges on shutter & 3D flythroughs
  window.KijuFluid = {
    pulse: (strength = 1.2, bright = false) => {
      injectFluidImpulse(W * 0.5, H * 0.5, strength, bright);
      flowDrift.x += (Math.random() - 0.5) * 28 * strength;
      flowDrift.y += (Math.random() - 0.5) * 20 * strength;
    },
    flow: (dx, dy) => {
      flowDrift.x += dx;
      flowDrift.y += dy;
    }
  };

  // Pointer & Liquid Cursor Reveal tracking
  window.addEventListener('pointermove', (e) => {
    pointer.tx = e.clientX;
    pointer.ty = e.clientY;
    pointer.energy = Math.min(1.2, pointer.energy + 0.04);

    // Update liquid cursor reveal coordinates on all glass interactive elements
    const targets = document.querySelectorAll('.liquid-target');
    for (let i = 0; i < targets.length; i++) {
      const el = targets[i];
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      el.style.setProperty('--my', `${e.clientY - rect.top}px`);
    }
  });

  window.addEventListener('pointerdown', (e) => {
    injectFluidImpulse(e.clientX, e.clientY, 1.0, true);
  });

  // Scroll / Wheel reactive fluid current (even in fixed 100vh kiosk)
  window.addEventListener('wheel', (e) => {
    const dx = Math.max(-45, Math.min(45, e.deltaX || 0));
    const dy = Math.max(-45, Math.min(45, e.deltaY || 0));
    flowDrift.x += dx * 0.55;
    flowDrift.y += dy * 0.55;
    injectFluidImpulse(pointer.x, pointer.y, 0.75, false);
  }, { passive: true });

  // Keyboard navigation also ripples the fluid
  window.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowRight') { flowDrift.x += 28; injectFluidImpulse(W * 0.6, H * 0.5, 0.7, false); }
    else if (e.code === 'ArrowLeft') { flowDrift.x -= 28; injectFluidImpulse(W * 0.4, H * 0.5, 0.7, false); }
    else if (e.code === 'ArrowDown') { flowDrift.y += 28; injectFluidImpulse(W * 0.5, H * 0.65, 0.7, false); }
    else if (e.code === 'ArrowUp') { flowDrift.y -= 28; injectFluidImpulse(W * 0.5, H * 0.35, 0.7, false); }
    else if (e.code === 'Space') { injectFluidImpulse(W * 0.5, H * 0.5, 1.5, true); }
  });

  let t = 0;
  function tick() {
    t += 0.008;
    pointer.x += (pointer.tx - pointer.x) * 0.08;
    pointer.y += (pointer.ty - pointer.y) * 0.08;
    pointer.energy *= 0.96;
    flowDrift.x *= 0.92;
    flowDrift.y *= 0.92;

    // Deep midnight plum base
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#0B0816';
    ctx.fillRect(0, 0, W, H);

    // Fluid additive blobs
    ctx.globalCompositeOperation = 'screen';
    const minDim = Math.min(W, H);

    for (let i = 0; i < ORBS.length; i++) {
      const o = ORBS[i];
      o.x += o.vx + (flowDrift.x * 0.00018);
      o.y += o.vy + (flowDrift.y * 0.00018);

      // Gentle organic sine drift + wrap/bounce
      const wobbleX = Math.sin(t * 1.1 + i * 1.7) * 0.04;
      const wobbleY = Math.cos(t * 0.9 + i * 2.1) * 0.04;
      if (o.x < 0.05 || o.x > 0.95) o.vx *= -1;
      if (o.y < 0.05 || o.y > 0.95) o.vy *= -1;
      o.x = Math.max(0.04, Math.min(0.96, o.x));
      o.y = Math.max(0.04, Math.min(0.96, o.y));

      const cx = (o.x + wobbleX) * W;
      const cy = (o.y + wobbleY) * H;
      const rad = o.r * minDim * (1 + pointer.energy * 0.08);

      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grad.addColorStop(0, `rgba(${o.color[0]}, ${o.color[1]}, ${o.color[2]}, ${o.alpha})`);
      grad.addColorStop(0.55, `rgba(${o.color[0]}, ${o.color[1]}, ${o.color[2]}, ${o.alpha * 0.32})`);
      grad.addColorStop(1, 'rgba(11, 8, 22, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pointer liquid aura
    const pRad = minDim * (0.24 + pointer.energy * 0.12);
    const pGrad = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, pRad);
    pGrad.addColorStop(0, `rgba(155, 107, 255, ${0.22 + pointer.energy * 0.14})`);
    pGrad.addColorStop(0.5, `rgba(108, 60, 233, ${0.08 + pointer.energy * 0.05})`);
    pGrad.addColorStop(1, 'rgba(11, 8, 22, 0)');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(pointer.x, pointer.y, pRad, 0, Math.PI * 2);
    ctx.fill();

    // Expanding fluid ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += rp.speed;
      rp.alpha *= 0.94;
      if (rp.alpha < 0.008 || rp.r > rp.maxR) {
        ripples.splice(i, 1);
        continue;
      }
      const rGrad = ctx.createRadialGradient(rp.x, rp.y, Math.max(1, rp.r * 0.68), rp.x, rp.y, rp.r);
      rGrad.addColorStop(0, 'rgba(11, 8, 22, 0)');
      rGrad.addColorStop(0.75, `rgba(${rp.color}, ${rp.alpha})`);
      rGrad.addColorStop(1, 'rgba(11, 8, 22, 0)');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
