// The live part of this page: it asks the app who answers, and shows it. No dependency, and no
// request but to this app.
(() => {
  const $ = (selector) => document.querySelector(selector);

  // Theme: dusk or day.
  const theme = $('[data-theme-toggle]');
  const isLight = () => document.documentElement.getAttribute('data-theme') === 'light';
  const showTheme = () => {
    const label = isLight() ? 'Dark mode' : 'Light mode';
    theme.firstElementChild.className = `ti ${isLight() ? 'ti-moon' : 'ti-sun'}`;
    theme.setAttribute('aria-label', label);
    theme.title = label;
  };
  theme.addEventListener('click', () => {
    if (isLight()) document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', 'light');
    try {
      localStorage.setItem('shipkeep-theme-v2', isLight() ? 'light' : 'dark');
    } catch {
      // Storage can be blocked: the choice lasts for this page only.
    }
    showTheme();
  });
  showTheme();

  const EVERY = 1500;
  const TIMEOUT = 5000;
  const FORGET = 20000;
  const TICKS = 60;
  const BURST = 24;
  const MEMORY = 128; // MiB, as shipkeep.yml says
  const containers = new Map(); // name -> { status, at, started }
  const track = []; // a release number, or null for a failed request
  let sent = 0;
  let failed = 0;
  const ticks = Array.from({ length: TICKS }, () => document.createElement('i'));
  $('#ticks').append(...ticks);

  const count = (n) => n.toLocaleString('en');
  const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;
  const duration = (s) => {
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${Math.floor(s / 60)} min`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
    return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
  };
  const write = (selector, text) => {
    const el = $(selector);
    if (el.textContent !== text) el.textContent = text;
  };

  const make = (tag, className, ...children) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.append(...children);
    return el;
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // A heart monitor for each container. It is not decoration: each beat is an answer of that container,
  // and the line goes flat when it stops answering.
  const BEAT = [0.06, 0.13, 0.16, 0.12, 0.04, 0, -0.14, 0.55, 1, 0.3, -0.42, -0.12, 0, 0.02, 0.08, 0.17, 0.24, 0.22, 0.12, 0.03];
  const TRACE = { width: 84, height: 26, speed: 27 }; // CSS pixels, and pixels a second
  const monitors = new Set();
  const monitor = () => {
    const canvas = document.createElement('canvas');
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = TRACE.width * ratio;
    canvas.height = TRACE.height * ratio;
    canvas.setAttribute('aria-hidden', 'true');
    const line = new Array(TRACE.width).fill(0);
    const next = []; // what the line still has to draw
    const draw = () => {
      const c = canvas.getContext('2d');
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.clearRect(0, 0, TRACE.width, TRACE.height);
      const colour = getComputedStyle(canvas).color;
      const y = (value) => 17.5 - value * 13;
      const end = TRACE.width - 5;
      c.lineJoin = 'round';
      c.lineWidth = 1.8;
      const fade = c.createLinearGradient(0, 0, end, 0);
      fade.addColorStop(0, 'transparent');
      fade.addColorStop(0.35, colour);
      c.strokeStyle = fade;
      c.beginPath();
      for (let x = 0; x <= end; x++) c.lineTo(x, y(line[line.length - 1 - end + x]));
      c.stroke();
      c.fillStyle = colour;
      c.shadowColor = colour;
      c.shadowBlur = 6 * ratio;
      c.beginPath();
      c.arc(end, y(line.at(-1)), 2.2, 0, 7);
      c.fill();
      c.shadowBlur = 0;
    };
    const one = {
      canvas,
      draw,
      beat() {
        if (calm.matches) line.splice(30, BEAT.length, ...BEAT);
        else if (next.length < BEAT.length * 3) next.push(...BEAT, 0, 0, 0, 0);
        if (calm.matches) draw();
      },
      advance(steps) {
        for (let i = 0; i < steps; i++) {
          line.push(next.shift() ?? 0);
          line.shift();
        }
        draw();
      },
    };
    monitors.add(one);
    return one;
  };
  let watched = false; // the containers are on the screen
  let beating = 0;
  let drawn = 0;
  const pulse = (time) => {
    beating = 0;
    if (!watched || document.hidden || calm.matches) return;
    beating = requestAnimationFrame(pulse);
    const steps = Math.floor(((time - drawn) * TRACE.speed) / 1000);
    if (steps < 1) return;
    // After a pause, the line goes on from where it was.
    drawn = steps > 20 ? time : drawn + (steps * 1000) / TRACE.speed;
    for (const one of monitors) one.advance(Math.min(steps, 20));
  };
  const watch = () => {
    if (!beating) beating = requestAnimationFrame(pulse);
  };
  new IntersectionObserver(([entry]) => {
    watched = entry.isIntersecting;
    watch();
  }).observe($('#rows'));
  document.addEventListener('visibilitychange', watch);

  const rows = new Map(); // container name -> what its block on the page is made of
  /** A container on the page: its name painted large, and its figures as the weights are on a real one. */
  const load = (name) => {
    const figure = (label) => {
      const value = make('dd', 'mono');
      return { value, line: make('div', '', make('dt', '', label), value) };
    };
    const up = figure('Up for');
    const served = figure('Requests');
    const memory = figure('Memory');
    const used = make('span');
    memory.value.append(used, make('span', 'of', ` of ${MEMORY}`), ' MiB');
    const needle = make('i');
    const gauge = make('div', 'gauge', needle);
    gauge.setAttribute('aria-hidden', 'true');
    const title = make('span', 'name mono', name);
    title.dataset.paint = name;
    const release = make('span', 'rel mono');
    const heart = monitor();
    const state = make('span');
    const tag = make('span', 'tag', heart.canvas, state);
    const flash = make('span', 'flash');
    flash.setAttribute('aria-hidden', 'true');
    const el = make(
      'li',
      'gone',
      flash,
      make('div', '', title, release),
      tag,
      make('dl', '', up.line, served.line, memory.line, gauge),
    );
    return { el, release, state, heart, flash, needle, up: up.value, served: served.value, used };
  };
  const say = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };
  const showRows = (seen, newest) => {
    const list = $('#rows');
    const silent = track.length > 1 && track.slice(-2).every((value) => value === null);
    for (const [name, row] of rows)
      if (!containers.has(name)) {
        rows.delete(name);
        monitors.delete(row.heart);
        row.el.classList.add('gone');
        setTimeout(() => row.el.remove(), calm.matches ? 0 : 720);
      }
    for (const { status } of seen) {
      let row = rows.get(status.instance);
      if (!row) {
        row = load(status.instance);
        rows.set(status.instance, row);
        list.append(row.el);
        row.heart.draw();
        row.el.getBoundingClientRect(); // so that it comes in from its first state
      }
      const current = status.release.number === newest.number;
      const used = Math.round(status.memoryBytes / 2 ** 20);
      row.el.className = `box coral${current ? '' : ' older'}${silent ? ' silent' : ''}`;
      say(row.release, `release ${status.release.number}`);
      row.release.dataset.paint = row.release.textContent;
      say(row.state, silent ? 'Lost' : current ? 'Live' : 'Leaving');
      say(row.up, duration(status.uptimeSeconds));
      say(row.served, count(status.served));
      say(row.used, String(used));
      row.needle.style.transform = `scaleX(${Math.min(1, used / MEMORY)})`;
    }
  };

  const draw = () => {
    const now = Date.now();
    for (const [name, entry] of containers) if (now - entry.at > FORGET) containers.delete(name);
    window.ship.keep(new Set(containers.keys()));
    const seen = [...containers.values()].sort(
      (a, b) => b.started - a.started || a.status.instance.localeCompare(b.status.instance),
    );
    // The last containers to start carry the release being put live, a rollback's included.
    const newest = seen[0]?.status.release;
    const releases = new Set(seen.map(({ status }) => status.release.number));
    const offset = TICKS - track.length;
    ticks.forEach((tick, i) => {
      const value = track[i - offset];
      tick.className =
        value === undefined ? '' : value === null ? 'failure' : value === newest?.number ? 'current' : 'older';
    });
    const state =
      track.at(-1) === null ? 'no answer, trying again' : releases.size > 1 ? `release ${newest.number} is taking over` : 'live';
    write('#tally', `${plural(sent, 'request')}, ${count(failed)} failed, ${state}`);
    if (!newest) return;
    write('#m-release', `Release ${newest.number}: ${newest.title}`);
    write('#m-replicas', `${plural(seen.length, 'container')} answering`);
    // Always the same container, so that the figure does not jump between two.
    const { status } = seen[0];
    const used = Math.round(status.memoryBytes / 2 ** 20);
    write('#m-memory', `${used} of ${MEMORY} MiB used`);
    showRows(seen, newest);
  };

  const get = (path) => fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
  const ask = async () => {
    let answered = false;
    sent += 1;
    const start = performance.now();
    try {
      const response = await get('/api/status');
      if (!response.ok) throw new Error(String(response.status));
      const status = await response.json();
      const at = Date.now();
      const known = containers.get(status.instance);
      containers.set(status.instance, { status, at, started: known?.started ?? at - status.uptimeSeconds * 1000 });
      track.push(status.release.number);
      write('#who', `${status.instance} answered in ${Math.round(performance.now() - start)} ms`);
      window.ship.answered(status.instance, status.release.number);
      rows.get(status.instance)?.heart.beat();
      if (!calm.matches) rows.get(status.instance)?.flash.animate([{ opacity: 0.9 }, { opacity: 0 }], 650);
      answered = true;
    } catch {
      failed += 1;
      track.push(null);
      write('#who', 'No answer to the last request');
      window.ship.failed();
    }
    if (track.length > TICKS) track.shift();
    draw();
    return answered;
  };

  // A missing count never disables the link or interrupts a burst. A small one says little: it shows from 100.
  get('/api/stars')
    .then((response) => response.ok ? response.json() : null)
    .then((data) => {
      if (!Number.isSafeInteger(data?.stars) || data.stars < 100) return;
      const badge = $('#star-count');
      badge.textContent = new Intl.NumberFormat('en', { notation: 'compact' }).format(data.stars);
      badge.title = plural(data.stars, 'star');
      badge.hidden = false;
      $('.star-link').setAttribute('aria-label', 'Star Shipkeep on GitHub, ' + badge.title + ' (opens in a new tab)');
    })
    .catch(() => { /* Keep the ordinary GitHub link. */ });

  let timer;
  const loop = async () => {
    clearTimeout(timer);
    if (document.hidden) return;
    await ask();
    clearTimeout(timer);
    timer = setTimeout(loop, EVERY);
  };
  document.addEventListener('visibilitychange', loop);
  loop();

  // A burst, six at a time as a browser would: the visitor sees them spread over the containers.
  const burst = $('#burst');
  const invite = $('#star-invite');
  let dismissed = false;
  try { dismissed = sessionStorage.getItem('shipkeep-star-dismissed') === 'yes'; } catch {}
  $('#star-dismiss').addEventListener('click', () => {
    dismissed = true;
    invite.hidden = true;
    burst.focus({ preventScroll: true });
    try { sessionStorage.setItem('shipkeep-star-dismissed', 'yes'); } catch {}
  });
  burst.addEventListener('click', async () => {
    if (burst.getAttribute('aria-disabled') === 'true') return;
    burst.setAttribute('aria-disabled', 'true');
    let left = BURST;
    let answered = 0;
    const worker = async () => {
      while (left-- > 0) {
        if (await ask()) answered++;
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    burst.removeAttribute('aria-disabled');
    invite.hidden = dismissed || answered !== BURST;
  });

  const health = async () => {
    if (!document.hidden)
      try {
        const start = performance.now();
        const { status } = await get('/health');
        write('#m-health', `Answered ${status} in ${Math.round(performance.now() - start)}\u00a0ms`);
      } catch {
        write('#m-health', 'No answer just now');
      }
    setTimeout(health, 15000);
  };
  health();
  write('#m-domain', `${location.host}, ${location.protocol === 'https:' ? 'over HTTPS' : 'without HTTPS'}`);

  get('/api/log')
    .then((response) => response.json())
    .then((log) => {
      for (const { number, title, date } of log.toReversed()) {
        const item = document.createElement('li');
        const mark = document.createElement('span');
        mark.className = 'mono';
        mark.textContent = number;
        const name = document.createElement('span');
        name.textContent = title;
        const when = document.createElement('time');
        when.dateTime = date;
        when.textContent = new Date(`${date}T12:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
        item.append(mark, name, when);
        $('#log').append(item);
      }
    })
    .catch(() => $('.log').remove());

  // A lamp follows the pointer over the steel.
  if (matchMedia('(hover: hover)').matches)
    for (const steel of document.querySelectorAll('[data-lamp]')) {
      const lamp = make('i', 'lamp');
      lamp.setAttribute('aria-hidden', 'true');
      steel.append(lamp);
      steel.addEventListener(
        'pointermove',
        ({ clientX, clientY }) => {
          const { left, top } = steel.getBoundingClientRect();
          lamp.style.transform = `translate(${clientX - left}px,${clientY - top}px)`;
        },
        { passive: true },
      );
    }
})();
