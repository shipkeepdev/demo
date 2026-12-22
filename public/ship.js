// The cargo: on the deck of a ship, which is the server, one container for each of the app's that
// answered lately. The ship is our own 3D model, rendered to pictures once (ship/): the sea and the ship,
// then every live container, unpainted, lit and hanging from the crane. This file puts the cargo on the
// deck, paints the names and moves it; sea.js moves the rest. window.ship takes what demo.js learnt;
// nothing here asks the app anything.
(() => {
  const map = window.shipMap; // where everything is in the pictures, in their pixels
  const canvas = document.getElementById('ship');
  const stage = document.getElementById('view'); // the sea and the cargo together
  const words = document.getElementById('say');
  const sea = window.seaScene(document.getElementById('sea'), map);
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const PLACES = [1, 0, 3, 2]; // the order in which the four places are taken
  const DOWN = 2300; // milliseconds a container takes to come aboard, and to leave
  const AWAY = 1300; // the same for the crane without a container
  const boxes = new Map(); // container name -> its box
  const lights = []; // requests on their way
  const pictures = {}; // theme -> its pictures, once loaded
  let theme = '';
  let ratio = 1;
  let W = 0;
  let H = 0;
  let view = { scale: 1, x: 0, y: 0, small: false };
  let last = 0;
  let sailed = -1e9; // when the sea was last drawn
  let dirty = true; // the cargo must be drawn again
  let moving = false; // something on the deck moves
  const look = { x: 0, y: 0 }; // where the pointer looks, and where the scene is on its way there
  const aim = { x: 0, y: 0 };
  let visible = true;
  let frame = 0;

  const surface = (width, height) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width));
    c.height = Math.max(1, Math.round(height));
    return c;
  };
  const wanted = () => (document.documentElement.getAttribute('data-theme') === 'light' ? 'day' : 'dusk');
  const load = async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  };

  /** From the pictures' pixels to the canvas's. */
  const px = (x) => (x * view.scale + view.x) * ratio;
  const py = (y) => (y * view.scale + view.y) * ratio;
  const size = (n) => n * view.scale * ratio;

  const layout = () => {
    ratio = Math.min(devicePixelRatio || 1, 2);
    W = stage.clientWidth;
    H = stage.clientHeight;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    const small = W < 760;
    const lefts = map.slots.map((slot) => slot[0][0]);
    const rights = map.slots.map((slot) => slot[1][0]);
    // On a phone, a little aft: the name on the hull shows whole.
    const middle = (Math.min(...lefts) + Math.max(...rights)) / 2 + (small ? 26 : 0);
    // A phone looks closer, at the live cargo; elsewhere the whole ship fills the width.
    const scale = small
      ? Math.max(W / (map.w * 0.385), (H * 0.86) / map.h)
      : Math.max(W / map.w, H / map.h);
    const x = Math.min(0, Math.max(W - map.w * scale, W / 2 - middle * scale));
    // The strip under the scene is taller on a phone: the ship stands above it.
    view = { scale, x, y: H - map.h * scale - (small ? 34 : 0), small };
    prepare();
  };

  const prepare = () => {
    const art = pictures[theme];
    if (!art || !W) return;
    sea.prepare(art, view, W, H);
    for (const box of boxes.values()) box.look = null;
    dirty = true;
    sailed = -1e9;
  };

  const show = async () => {
    const name = wanted();
    theme = name;
    if (!pictures[name]) {
      const [scene, cargo, sky, outline] = await Promise.all(
        [`ship/${name}.webp`, `ship/${name}-cargo.webp`, `ship/${name}-sky.webp`, 'ship/outline.webp'].map(load),
      );
      pictures[name] = { scene, cargo, sky, outline };
    }
    if (theme !== name) return;
    prepare();
    stage.dataset.ready = '';
    wake();
  };

  const cut = (name) => map.themes[theme][name]; // x, y, width, height in the sheet, then where it goes
  const sprite = (to, name, dx = 0, dy = 0) => {
    const at = cut(name);
    if (!at) return;
    const [x, y, w, h, left, top] = at;
    to.drawImage(pictures[theme].cargo, x, y, w, h, px(left) + dx, py(top) + dy, size(w), size(h));
  };

  /**
   * A live container with its name on it. The letters are set flat, bent column by column to the side of
   * the container, then filled with the picture of the same container painted white: they follow its
   * corrugations, its dirt and its light.
   */
  const paint = (box) => {
    const [, , w, h, left, top] = cut(`coral${box.place}`);
    const x0 = Math.floor(px(left));
    const y0 = Math.floor(py(top));
    const width = size(w) + 2;
    const height = size(h) + 2;
    const [tl, tr, br, bl] = map.slots[box.place].map(([x, y]) => [px(x) - x0, py(y) - y0]);
    const tallest = bl[1] - tl[1];
    const flat = surface((br[0] - bl[0]) * 2, tallest * 2);
    const f = flat.getContext('2d');
    f.fillStyle = '#fff';
    f.textBaseline = 'alphabetic';
    const margin = box.place > 1 ? 0.13 : 0.055; // the row behind starts under a guard rail
    const set = (text, share, limit, y) => {
      f.font = '600 100px "Geist Mono", ui-monospace, monospace';
      const px100 = f.measureText(text).width;
      const s = Math.min((flat.width * share * 100) / px100, flat.height * limit);
      f.font = `600 ${s}px "Geist Mono", ui-monospace, monospace`;
      f.fillText(text, flat.width * margin, flat.height * y);
    };
    set(box.name, 0.9 - margin, 0.46, 0.53);
    set(`release ${box.release}`, 0.5, 0.235, 0.82);
    const letters = surface(width, height);
    const l = letters.getContext('2d');
    l.imageSmoothingQuality = 'high';
    const from = Math.round(tl[0]);
    const span = Math.round(tr[0]) - from;
    const near = bl[1] - tl[1];
    const far = br[1] - tr[1];
    const along = (t) => (t * far) / ((1 - t) * near + t * far); // where a column is on the real side
    for (let i = 0; i < span; i++) {
      const a = along(i / span) * flat.width;
      const b = along((i + 1) / span) * flat.width;
      const t = (i + 0.5) / span;
      const y = tl[1] + (tr[1] - tl[1]) * t;
      l.drawImage(flat, a, 0, Math.max(0.5, b - a), flat.height, from + i, y, 1, near + (far - near) * t);
    }
    const side = (lit) => {
      const c = surface(width, height);
      const s = c.getContext('2d');
      s.drawImage(letters, 0, 0);
      s.globalCompositeOperation = 'source-in';
      sprite(s, `white${box.place}${lit}`, -x0, -y0);
      s.globalCompositeOperation = 'destination-over';
      sprite(s, `coral${box.place}${lit}`, -x0, -y0);
      return c;
    };
    return { x: x0, y: y0, plain: side(''), lit: side('lit') };
  };

  /** Each new container takes a free place; a fifth one waits on the quay. */
  const place = () => {
    const taken = new Set([...boxes.values()].map((box) => box.place));
    for (const box of boxes.values()) {
      if (box.place !== null || box.leaving) continue;
      const free = PLACES.find((p) => !taken.has(p));
      if (free === undefined) return;
      box.place = free;
      box.look = null;
      box.step = still.matches ? 'aboard' : 'coming';
      box.since = 0;
      taken.add(free);
    }
  };

  const ease = (t) => 1 - (1 - t) ** 3;
  /** How high a box and the crane's hook are, in canvas pixels, as this step goes on. */
  const move = (box, past) => {
    box.since += past;
    const height = py(map.slots[box.place][3][1]) + 60 * ratio;
    const part = (time) => Math.min(1, box.since / time);
    const next = (step) => {
      box.step = step;
      box.since = 0;
    };
    let up = 0;
    let hook = null;
    if (box.step === 'coming') {
      up = hook = height * (1 - ease(part(DOWN)));
      if (part(DOWN) === 1) next('released');
    } else if (box.step === 'released') {
      hook = height * part(AWAY) ** 2;
      if (part(AWAY) === 1) next('aboard');
    } else if (box.step === 'hooked') {
      hook = height * (1 - ease(part(AWAY)));
      if (part(AWAY) === 1) next('going');
    } else if (box.step === 'going') {
      up = hook = height * part(DOWN) ** 2;
      if (part(DOWN) === 1) next('gone');
    }
    const sway = up ? Math.sin(box.since / 420) * Math.min(5, up / (60 * ratio)) * ratio : 0;
    return { up, hook, sway };
  };

  /** How the ship lies on the water now, in the window's pixels: a little up and down, a little lean. */
  const bobbing = (time) => {
    if (still.matches || !sea.moves) return { x: 0, y: 0, turn: 0 };
    const t = time / 1000;
    return {
      x: Math.sin(t * 0.31) * 2.2 * view.scale,
      y: (Math.sin(t * 0.72) * 2.6 + Math.sin(t * 1.13 + 1) * 1.1) * view.scale,
      turn: Math.sin(t * 0.53) * 0.0016,
    };
  };
  const pivot = () => ({ x: 1250 * view.scale + view.x, y: 1440 * view.scale + view.y });

  const beam = () => (theme === 'day' ? '255,196,92' : '255,226,178');
  const star = (x, y, radius, alpha, colour = beam()) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.18, `rgba(${colour},${alpha * 0.85})`);
    g.addColorStop(0.45, `rgba(${colour},${alpha * 0.22})`);
    g.addColorStop(1, `rgba(${colour},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };

  /** A request comes down to the mast, where Caddy is, and from there to a container. */
  const path = (light, box, t) => {
    const mast = [px(map.beacon[0]), py(map.beacon[1])];
    if (t < 0.3) return [mast[0], mast[1] * (t / 0.3) ** 1.5];
    const s = (t - 0.3) / 0.7;
    let to;
    if (box) {
      const [tl, tr, br, bl] = map.slots[box.place];
      to = [px((tl[0] + tr[0]) / 2), py((tl[1] + tr[1] + br[1] + bl[1]) / 4) - box.up];
    } else to = [mast[0] + 70 * ratio, py(map.h * 0.86)];
    const bend = [(mast[0] + to[0]) / 2, Math.min(mast[1], to[1]) - 70 * ratio];
    const k = s * s * (3 - 2 * s);
    return [0, 1].map((i) => (1 - k) ** 2 * mast[i] + 2 * k * (1 - k) * bend[i] + k * k * to[i]);
  };

  const requests = (past) => {
    let mast = 0;
    for (let i = lights.length - 1; i >= 0; i--) {
      const light = lights[i];
      light.part += past / 1050;
      const box = light.name ? boxes.get(light.name) : null;
      const lost = light.name && (!box || box.place === null);
      if (light.part >= 1 || lost) {
        if (box) box.glow = 1;
        lights.splice(i, 1);
        continue;
      }
      if (light.part > 0.26 && light.part < 0.5) mast = Math.max(mast, 1 - Math.abs(light.part - 0.32) / 0.18);
      const colour = light.name ? beam() : '255,99,105';
      for (let tail = 9; tail >= 0; tail--) {
        const t = light.part - tail * 0.011;
        if (t <= 0) continue;
        const [x, y] = path(light, box, t);
        star(x, y, (tail ? 7 - tail * 0.45 : 13) * ratio, tail ? 0.5 - tail * 0.045 : 1, colour);
      }
    }
    if (mast > 0) star(px(map.beacon[0]), py(map.beacon[1]), 46 * ratio, mast);
  };

  const cargo = (past) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    moving = false;
    // The row behind first, then the one in front of it.
    const aboard = [...boxes.values()].filter((box) => box.place !== null).sort((a, b) => b.place - a.place);
    for (const box of aboard) {
      const { up, hook, sway } = move(box, past);
      box.up = up;
      if (box.step === 'gone') {
        boxes.delete(box.name);
        place();
        moving = true;
        continue;
      }
      box.look ??= paint(box);
      const { x, y, plain, lit } = box.look;
      ctx.drawImage(plain, x + sway, y - up);
      if (box.glow > 0.01) {
        ctx.globalAlpha = box.glow * (theme === 'day' ? 0.75 : 1); // by day the lamp shows less
        ctx.drawImage(lit, x + sway, y - up);
        ctx.globalAlpha = 1;
      }
      if (box.step !== 'aboard' || box.glow > 0.01) moving = true;
      if (!still.matches) box.glow = box.glow > 0.01 ? box.glow * Math.exp(-past / 520) : 0;
      sprite(ctx, `front${box.place}`);
      if (hook !== null) sprite(ctx, `rig${box.place}`, sway, -hook);
    }
    if (!view.small) {
      ctx.font = `500 ${12.5 * ratio}px "Geist Mono", ui-monospace, monospace`;
      ctx.fillStyle = theme === 'day' ? 'rgba(12,20,34,.85)' : 'rgba(242,242,243,.85)';
      ctx.fillText('Caddy', px(map.beacon[0]) + 14 * ratio, py(map.beacon[1]) + 4 * ratio);
    }
    if (lights.length) moving = true;
    requests(past);
  };

  /** Scrolling goes closer to the cargo, which is what comes next. */
  const approach = () => {
    const gone = still.matches ? 0 : Math.min(1, Math.max(0, scrollY / H));
    const { x, y } = pivot();
    stage.style.transformOrigin = `${Math.round(x)}px ${Math.round(y - 330 * view.scale)}px`;
    stage.style.transform = gone ? `scale(${(1 + gone * 0.16).toFixed(4)})` : '';
    words.style.transform = gone ? `translateY(${(-gone * 90).toFixed(1)}px)` : '';
    words.style.opacity = gone ? String(Math.max(0, 1 - gone * 1.7).toFixed(3)) : '';
  };

  const draw = (time) => {
    const past = still.matches ? 1e6 : Math.min(time - last, 60) || 16;
    last = time;
    if (!pictures[theme] || !W) return;
    if (dirty || moving) {
      dirty = false;
      cargo(past);
    }
    // The sea is slow: thirty times a second is enough while nothing crosses it.
    if (!moving && time - sailed < 30) return;
    sailed = time;
    for (const axis of ['x', 'y']) look[axis] += (aim[axis] - look[axis]) * 0.05;
    const bob = bobbing(time);
    const turning = pivot();
    const lit = [0, 0, 0, 0];
    for (const box of boxes.values()) if (box.place !== null && !box.up) lit[box.place] = box.glow;
    const spot = map.slots.map(([tl, tr]) => (tl[0] + tr[0]) / 2);
    sea.draw({ time: still.matches ? 20 : (time / 1000) % 5200, bob, look, lit, spot, pivot: turning });
    canvas.style.transformOrigin = `${turning.x}px ${turning.y}px`;
    canvas.style.transform = `translate(${bob.x.toFixed(2)}px,${bob.y.toFixed(2)}px) rotate(${bob.turn.toFixed(5)}rad)`;
    approach();
  };

  // The next section slides over the scene: once it covers it, nothing here needs drawing.
  const covered = () => scrollY > H;
  const loop = (time) => {
    frame = 0;
    draw(time);
    if (visible && !covered() && !still.matches && !document.hidden) frame = requestAnimationFrame(loop);
  };
  const wake = () => {
    dirty = true;
    if (!frame && W) frame = requestAnimationFrame(loop);
  };

  window.ship = {
    /** A container answered: a light goes to it, and it comes aboard if it was not there. */
    answered(name, release) {
      let box = boxes.get(name);
      if (!box) {
        box = { name, release, place: null, step: 'coming', since: 0, up: 0, glow: 0, leaving: false, look: null };
        boxes.set(name, box);
        place();
      }
      if (box.leaving) {
        box.leaving = false;
        box.step = 'released';
        box.since = 0;
      }
      if (still.matches) for (const [other, one] of boxes) one.glow = other === name ? 1 : 0;
      else if (lights.length < 60) lights.push({ name, part: 0 });
      wake();
    },
    failed() {
      if (!still.matches) lights.push({ name: null, part: 0 });
      wake();
    },
    /** Those not heard of any more are lifted off. */
    keep(names) {
      for (const [name, box] of boxes)
        if (!names.has(name) && !box.leaving) {
          if (still.matches || box.place === null) boxes.delete(name);
          else {
            box.leaving = true;
            box.step = 'hooked';
            box.since = 0;
          }
        }
      place();
      wake();
    },
  };

  new ResizeObserver(() => {
    layout();
    wake();
  }).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  }).observe(stage);
  addEventListener(
    'scroll',
    () => {
      if (!covered()) wake();
    },
    { passive: true },
  );
  if (matchMedia('(hover: hover)').matches)
    addEventListener(
      'pointermove',
      (event) => {
        aim.x = (event.clientX / innerWidth) * 2 - 1;
        aim.y = (event.clientY / innerHeight) * 2 - 1;
      },
      { passive: true },
    );
  new MutationObserver(show).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', wake);
  // The names are painted once: again when their typeface is there.
  document.fonts.load('600 40px "Geist Mono"').then(() => {
    for (const box of boxes.values()) box.look = null;
    wake();
  });
  layout();
  show();
})();
