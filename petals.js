// Small, individually focused canvases let the browser move each petal
// without repainting a screen-sized layer on every frame.
document.querySelectorAll('.petals').forEach(function startPetals(layer) {
  const night = !!layer.closest('.story');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const { sin, cos, PI } = Math;
  const random = (lo, hi) => lo + Math.random() * (hi - lo);
  let width, height, petals, frame, lastTime;
  const catalog=document.getElementById('catalog');
  const owner=layer.parentElement;
  let time = 0, visible = false;

  function makePetal(i, count) {
    const canvas = document.createElement('canvas');
    const depth = (i + Math.random()) / count;
    const size = (9 + 15 * depth + 20 * depth ** 5) * Math.min(1.45, Math.max(.69, width / 1440));
    const blur = Math.max(0, .45 - depth) + 3.5 * depth ** 9;
    const box = Math.ceil(size * 1.65);
    canvas.width = canvas.height = Math.ceil(box * Math.min(devicePixelRatio, 2));
    canvas.style.width = canvas.style.height = box + 'px';
    if (blur>.3) canvas.style.filter = 'blur(' + blur + 'px)';
    layer.append(canvas);
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(canvas.width / 165, canvas.height / 165);
    return {
      canvas, ctx, box, depth,
      x: (i * .618034 + random(.05, .16)) % 1 * width,
      y: random(0, height),
      speed: random(.78, 1.15) * (48 + depth * 55) * Math.max(.75, height / 850) * (night ? .56 : 1),
      phase: random(0, 2 * PI), flutter: random(1.4, 2.8),
      spin: random(.55, 1.45) * (i % 2 ? 1 : -1),
      bend: random(.65, 1.35), angle: random(0, 2 * PI),
      broad: random(.8, 1.1), drift: random(-12, 12)
    };
  }

  // Two curved lobes meet at a central vein. Project their control points
  // through the roll angle so a petal still has a curled rim when edge-on.
  function paint(p, roll, angle) {
    const { ctx } = p;
    const c = cos(roll) * p.broad;
    const s = sin(roll) * p.bend;
    ctx.clearRect(-83, -83, 166, 166);
    ctx.save();
    const near = s > 0 ? 1 : -1;
    for (const side of [-near, near]) {
      const spread = side * c;
      const outer = 42 * spread + 17 * s;
      const shadow = .5 + .5 * sin(roll + .55 * side + .3 * cos(angle));
      const color = ctx.createLinearGradient(-48, 0, 37, outer * .7);
      color.addColorStop(0, '#b44461');
      color.addColorStop(.21, '#e78a9c');
      color.addColorStop(.6, shadow < .5 ? '#ffbdc7' : '#ffc7ce');
      color.addColorStop(1, '#ffe4df');
      ctx.beginPath();
      ctx.moveTo(-49, 5 * s);
      ctx.bezierCurveTo(-31, 4 * spread - 9 * s, -8, outer, 23, 33 * spread + 12 * s);
      ctx.bezierCurveTo(45, 28 * spread + 17 * s, 56, 10 * spread + 7 * s, 49, 4 * spread + 5 * s);
      ctx.quadraticCurveTo(47, 2 * spread + 5 * s, 39, 3 * s);
      ctx.bezierCurveTo(16, -12 * s, -19, -13 * s, -49, 5 * s);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = 'rgba(144,44,74,' + (.23 * shadow) + ')';
      ctx.fill();
      ctx.lineWidth = .85;
      ctx.strokeStyle = '#ffefea77';
      ctx.stroke();
      for (let j = 1; j <= 3; j++) {
        ctx.beginPath();
        ctx.moveTo(-40, s);
        ctx.quadraticCurveTo(-5, spread * j * 3 - 10 * s, 37 - j * 3, 8 * j * spread + 4 * s);
        ctx.strokeStyle = '#fff5e938';
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function animate(now) {
    const dt = Math.min((now - lastTime) / 1000, .05);
    lastTime = now;
    time += dt;
    const wind = 14 + 30 * sin(.63 * time) + 14 * sin(1.13 * time);
    for (const p of petals) {
      const beat = time * p.flutter + p.phase;
      const roll = p.spin * time + p.phase + .92 * sin(beat);
      const angle = p.angle + .4 * p.spin * time + .65 * sin(beat - .6);
      // Edge-on petals lose drag and dip, then catch the air as they open.
      const vx = (wind + p.drift) * (.5 + p.depth) + p.speed * .72 * sin(beat);
      const vy = p.speed * (.86 + .38 * sin(roll) ** 2 + .26 * cos(beat * 2));
      p.x += vx * dt;
      p.y += vy * dt;
      if (p.y > height + p.box || p.x > width + p.box || p.x < -p.box) {
        p.y = -p.box;
        p.x = random(0, width);
        p.phase = random(0, 2 * PI);
      }
      // The compositor moves every frame. Repaint only when the curved
      // profile changes enough to be visible at this petal's size.
      if (p.roll===undefined || Math.abs(roll-p.roll)*p.box>1.3) {
        paint(p, roll, angle);
        p.roll=roll;
      }
      p.canvas.style.transform = 'translate3d(' + (p.x - p.box / 2) + 'px,' + (p.y - p.box / 2) + 'px,0) rotate('+angle+'rad)';
    }
    frame = requestAnimationFrame(animate);
  }

  function resume() {
    cancelAnimationFrame(frame);
    if (reduced.matches || document.hidden || !visible || !petals || catalog.open) return;
    if (night ? owner.inert : owner.dataset.view!=='0') return;
    lastTime = performance.now();
    frame = requestAnimationFrame(animate);
  }

  function layout() {
    width = layer.clientWidth;
    height = layer.clientHeight;
    const count = reduced.matches ? 0 : night ? (width > 800 ? 7 : 4) : Math.min(26, Math.max(8, Math.round(width / 90)));
    layer.replaceChildren();
    petals = Array.from({ length: count }, (_, i) => makePetal(i, count));
    resume();
  }
  new ResizeObserver(layout).observe(layer);
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio>0;
    resume();
  },{threshold:[0,.001]}).observe(layer);
  new MutationObserver(resume).observe(owner,{attributes:true,attributeFilter:[night?'inert':'data-view']});
  new MutationObserver(resume).observe(catalog,{attributes:true,attributeFilter:['open']});
  reduced.addEventListener('change', layout);
  document.addEventListener('visibilitychange', resume);
});
