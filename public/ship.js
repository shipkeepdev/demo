// The drawing: a ship, which is the server, and on its deck one container for each of the app's that
// answered lately. window.ship takes what demo.js learnt; nothing here asks the app anything.
(() => {
  const canvas = document.getElementById('ship');
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const mono = (size, weight = 400) => `${weight} ${size}px "Geist Mono", ui-monospace, monospace`;
  const white = (alpha) => `rgba(242,242,243,${alpha})`;
  const boxes = new Map(); // container name -> its box
  const lights = []; // requests on their way
  let W = 0;
  let H = 0;
  let g = {}; // the geometry of the ship at this size
  let last = 0;
  let visible = true;
  let frame = 0;

  const layout = () => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const small = W < 760;
    const length = Math.min(W - (small ? 24 : 40), 1240);
    const left = (W - length) / 2;
    const hull = small ? 46 : 74;
    const water = H - (small ? 46 : 84);
    const deck = water - hull;
    const bridge = small ? 52 : 136;
    const columns = small ? 1 : 2;
    const gap = small ? 0 : 10;
    const bow = small ? 34 : 84;
    const room = length - bridge - bow - (small ? 16 : 30);
    const wide = small ? Math.min(room, 220) : (room - 2 * gap) / 3;
    const tall = Math.min(wide * 0.42, (deck - 34) / (small ? 4 : 2.35));
    const first = left + bridge + (small ? 8 : 16);
    g = { small, length, left, hull, water, deck, bridge, columns, gap, bow, wide, tall, first };
    g.mast = { x: left + bridge * 0.5, y: deck - (small ? 118 : Math.min(tall * 1.9, 210)) };
    place(true);
  };

  /** Gives each container its place: the ones that stay below, those arriving above, then down. */
  const place = (now = false) => {
    const aboard = [...boxes.values()].filter((box) => !box.leaving);
    aboard.forEach((box, i) => {
      const column = i % g.columns;
      const tier = Math.floor(i / g.columns);
      box.tx = g.first + column * (g.wide + g.gap);
      box.ty = g.deck - (tier + 1) * g.tall - tier * 3;
      if (now) {
        box.x = box.tx;
        if (!box.arriving) box.y = box.ty;
      }
    });
  };

  const rect = (x, y, w, h, line, fill) => {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
    }
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
  };
  const line = (points, style, width = 1, dash = []) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.setLineDash(dash);
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const text = (value, x, y, font, style) => {
    ctx.font = font;
    ctx.fillStyle = style;
    ctx.fillText(value, x, y);
  };

  /** A container's side: its posts, its ribs, and what is painted on it. */
  const side = (x, y, name, detail, glow, dim = 1) => {
    const { wide: w, tall: h, small } = g;
    rect(x, y, w, h, white((0.42 + glow * 0.58) * dim), '#000');
    if (glow > 0.01) {
      ctx.fillStyle = white(glow * 0.2);
      ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    }
    const step = small ? 7 : 10;
    for (let rib = x + step * 1.5; rib < x + w - step; rib += step)
      line([[rib, y + 6], [rib, y + h - 6]], white((0.09 + glow * 0.16) * dim));
    const size = Math.min(w / 8.6, h * 0.34, 34);
    const band = size * 1.5;
    const pad = small ? 10 : 16;
    ctx.font = mono(size, 500);
    // The name is read on a plain panel, as on a real container.
    const panel = Math.min(ctx.measureText(name).width + pad, w - pad - 4);
    ctx.fillStyle = '#000';
    ctx.fillRect(x + pad / 2, y + h * 0.5 - band * 0.62, panel, band + (detail ? size * 0.75 : 0));
    if (glow > 0.01) {
      ctx.fillStyle = white(glow * 0.2);
      ctx.fillRect(x + pad / 2, y + h * 0.5 - band * 0.62, panel, band + (detail ? size * 0.75 : 0));
    }
    text(name, x + pad, y + h * 0.5 + size * 0.18, mono(size, 500), white((0.82 + glow * 0.18) * dim));
    if (detail) text(detail, x + pad, y + h * 0.5 + size * 1.02, mono(Math.max(11, size * 0.42)), white(0.62 * dim));
  };

  const sea = (time) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, g.water, W, H - g.water);
    const lit = [...boxes.values()].filter((box) => box.glow > 0.02 && !box.leaving);
    for (let i = 0; i < 7; i++) {
      const y = g.water + 3 + i * i * (g.small ? 1 : 1.7) + i * 2;
      if (y > H) break;
      const long = 26 + i * 16;
      const offset = time * (0.006 + i * 0.004) * (i % 2 ? 1 : -1);
      const draw = (from, to, alpha) => {
        ctx.beginPath();
        ctx.moveTo(from, y);
        ctx.lineTo(to, y);
        ctx.setLineDash([long, long * 0.7 + (i % 3) * 14]);
        ctx.lineDashOffset = offset - from;
        ctx.strokeStyle = white(alpha);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      };
      draw(0, W, 0.34 - i * 0.035);
      // A container that answers shows on the water.
      for (const box of lit) draw(box.x + i * 6, box.x + g.wide - i * 6, box.glow * (0.75 - i * 0.09));
    }
  };

  const hull = () => {
    const { left, length, deck, water, hull: h, small, bow, bridge } = g;
    const right = left + length;
    ctx.beginPath();
    ctx.moveTo(left, deck);
    ctx.lineTo(right - bow, deck);
    ctx.lineTo(right - bow * 0.55, deck - (small ? 8 : 16));
    ctx.lineTo(right, deck - (small ? 8 : 16));
    ctx.quadraticCurveTo(right - bow * 0.5, deck + h * 0.5, right - bow * 0.72, water + 2);
    ctx.lineTo(left + (small ? 12 : 26), water + 2);
    ctx.quadraticCurveTo(left + 4, water - h * 0.25, left, deck);
    ctx.closePath();
    ctx.fillStyle = '#0B0B0C';
    ctx.fill();
    ctx.strokeStyle = white(0.7);
    ctx.lineWidth = 1.25;
    ctx.stroke();
    line([[left + 6, deck + h * 0.68], [right - bow * 0.62, deck + h * 0.68]], white(0.16));
    text('SHIPKEEP-DEMO', left + bridge + (small ? 8 : 16), deck + h * 0.44, mono(small ? 11 : 15, 500), white(0.8));
    // The chevrons, at the bow.
    const c = small ? 6 : 10;
    const x = right - bow * (small ? 1.35 : 1.15);
    const y = deck + h * 0.42;
    line([[x - c, y], [x, y - c], [x + c, y]], white(0.9), small ? 2 : 3);
    line([[x - c, y + c * 0.75], [x, y - c * 0.25], [x + c, y + c * 0.75]], white(0.42), small ? 2 : 3);

    // The bridge, where every request arrives.
    const tower = deck - g.mast.y - (small ? 26 : 44);
    const floors = small ? 3 : 4;
    const each = tower / floors;
    for (let i = 0; i < floors; i++) {
      const inset = i * (small ? 3 : 8);
      const fx = left + (small ? 5 : 14) + inset;
      const fw = bridge - (small ? 10 : 28) - inset * 2;
      const fy = deck - (i + 1) * each;
      rect(fx, fy, fw, each + 1, white(0.5), '#000');
      const windows = small ? 3 : 5;
      for (let n = 0; n < windows; n++)
        rect(fx + ((n + 0.5) * fw) / windows - (small ? 2 : 5), fy + each * 0.34, small ? 4 : 10, each * 0.3, white(0.28));
    }
    line([[g.mast.x, deck - tower], [g.mast.x, g.mast.y]], white(0.6));
    ctx.beginPath();
    ctx.arc(g.mast.x, g.mast.y, small ? 3 : 4, 0, Math.PI * 2);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.strokeStyle = white(0.95);
    ctx.stroke();
    if (!small) text('Caddy', g.mast.x + 14, g.mast.y - 12, mono(12), white(0.6));
  };

  /** The neighbour's cargo: drawn where there is room, and never lit, since this page knows nothing of it. */
  const neighbour = () => {
    if (g.small) return;
    const x = g.first + 2 * (g.wide + g.gap);
    side(x, g.deck - g.tall, 'minervadesk', 'another app, on its own', 0, 0.5);
  };

  const route = (box) => {
    const top = Math.min(g.mast.y, box ? box.y - 12 : g.mast.y);
    const points = [
      [g.mast.x, -10],
      [g.mast.x, g.mast.y],
    ];
    if (box) points.push([g.mast.x, top], [box.x + g.wide / 2, top], [box.x + g.wide / 2, box.y + 4]);
    else points.push([g.left - 14, g.mast.y], [g.left - 14, g.water + 20]);
    return points;
  };
  const at = (points, part) => {
    const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
    let rest = lengths.reduce((a, b) => a + b, 0) * part;
    for (let i = 0; i < lengths.length; i++) {
      if (rest <= lengths[i]) {
        const f = lengths[i] ? rest / lengths[i] : 0;
        return [points[i][0] + (points[i + 1][0] - points[i][0]) * f, points[i][1] + (points[i + 1][1] - points[i][1]) * f];
      }
      rest -= lengths[i];
    }
    return points.at(-1);
  };

  const draw = (time) => {
    const past = Math.min(time - last, 60) || 16;
    last = time;
    ctx.clearRect(0, 0, W, H);
    const bob = still.matches ? 0 : Math.sin(time / 1500) * (g.small ? 1.2 : 2.4);
    ctx.save();
    ctx.translate(0, bob);
    line([[g.mast.x, 0], [g.mast.x, g.mast.y - 6]], white(0.26), 1, [2, 6]);
    neighbour();
    const ease = still.matches ? 1 : 1 - Math.exp(-past / 420);
    for (const [name, box] of boxes) {
      box.x += (box.tx - box.x) * ease;
      box.y += (box.ty - box.y) * ease;
      if (Math.abs(box.ty - box.y) < 1) box.arriving = false;
      box.glow = still.matches ? box.glow : box.glow * Math.exp(-past / 380);
      if (box.leaving && box.y < -g.tall + 4) {
        boxes.delete(name);
      }
    }
    // The crane's cables, behind every container.
    for (const box of boxes.values())
      if (box.arriving || box.leaving) {
        const middle = box.x + g.wide / 2;
        line([[middle, -10], [middle, box.y - 22]], white(0.5));
        line([[box.x + 4, box.y], [middle, box.y - 22], [box.x + g.wide - 4, box.y]], white(0.5));
      }
    // So are the lights: one that goes to a lower container never crosses the name of the one above.
    for (let i = lights.length - 1; i >= 0; i--) {
      const light = lights[i];
      light.part += past / (light.name ? 760 : 1100);
      const box = light.name ? boxes.get(light.name) : null;
      if (light.part >= 1 || (light.name && !box)) {
        if (box) box.glow = 1;
        lights.splice(i, 1);
        continue;
      }
      const points = route(box);
      const eased = light.part < 0.5 ? 2 * light.part ** 2 : 1 - (2 - 2 * light.part) ** 2 / 2;
      for (let tail = 0; tail < 7; tail++) {
        const [x, y] = at(points, Math.max(0, eased - tail * 0.014));
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.6, 3.4 - tail * 0.42), 0, Math.PI * 2);
        ctx.fillStyle = light.name ? white(1 - tail * 0.14) : `rgba(255,99,105,${1 - tail * 0.14})`;
        ctx.fill();
      }
    }
    for (const [name, box] of boxes) {
      side(box.x, box.y, name, `release ${box.release}`, box.glow, box.leaving ? 0.6 : 1);
    }
    hull();
    ctx.restore();
    sea(still.matches ? 0 : time);
  };

  const loop = (time) => {
    frame = 0;
    draw(time);
    if (visible && !still.matches && !document.hidden) frame = requestAnimationFrame(loop);
  };
  const wake = () => {
    if (!frame && W) frame = requestAnimationFrame(loop);
  };

  window.ship = {
    /** A container answered: a light goes to it, and it comes aboard if it was not there. */
    answered(name, release) {
      let box = boxes.get(name);
      if (!box) {
        box = { release, x: 0, y: -g.tall * 1.4, tx: 0, ty: 0, glow: 0, arriving: true, leaving: false };
        boxes.set(name, box);
        place();
        box.x = box.tx;
        if (still.matches) box.y = box.ty;
      }
      if (box.leaving) {
        box.leaving = false;
        place();
      }
      if (still.matches) for (const [other, one] of boxes) one.glow = other === name ? 1 : 0;
      else if (lights.length < 60) lights.push({ name, part: 0 });
      wake();
    },
    failed() {
      if (!still.matches) lights.push({ name: null, part: 0 });
      wake();
    },
    /** Those not heard of any more are lifted off, and the others take their places. */
    keep(names) {
      let changed = false;
      for (const [name, box] of boxes)
        if (!names.has(name) && !box.leaving) {
          if (still.matches) boxes.delete(name);
          else {
            box.leaving = true;
            box.ty = -g.tall * 1.6;
          }
          changed = true;
        }
      if (changed) place();
      wake();
    },
  };

  new ResizeObserver(() => {
    layout();
    wake();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  }).observe(canvas);
  document.addEventListener('visibilitychange', wake);
  document.fonts.load(mono(20, 500)).then(wake, wake);
  layout();
  wake();
})();
