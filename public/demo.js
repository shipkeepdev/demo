// The live part of this page, and the landing page's own interactions it keeps (theme, menu, the
// shipkeep.yml lines, the closing section). No dependency, and no request but to this app.
(() => {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  // Theme: the light theme inverts the page, as on the landing page.
  const themeButtons = $$('[data-theme-toggle]');
  const showTheme = () => {
    const light = document.documentElement.getAttribute('data-theme') === 'light';
    for (const button of themeButtons) {
      const label = light ? button.dataset.dark : button.dataset.light;
      $('.ti', button).className = `ti ${light ? 'ti-moon' : 'ti-sun'}`;
      const text = $('span', button);
      if (text) text.textContent = label;
      else {
        button.setAttribute('aria-label', label);
        button.title = label;
      }
    }
  };
  for (const button of themeButtons)
    button.addEventListener('click', () => {
      const light = document.documentElement.getAttribute('data-theme') !== 'light';
      if (light) document.documentElement.setAttribute('data-theme', 'light');
      else document.documentElement.removeAttribute('data-theme');
      try {
        localStorage.setItem('shipkeep-theme-v2', light ? 'light' : 'dark');
      } catch {
        // Storage can be blocked: the choice lasts for this page only.
      }
      showTheme();
    });
  showTheme();

  // Mobile menu: what it covers is inert, so focus stays inside.
  const menu = $('#sk-menu');
  const burger = $('.burger');
  const covered = [$('#sk-status'), ...[...menu.parentElement.children].filter((el) => el !== menu)];
  const setMenu = (open, refocus = true) => {
    for (const el of covered) el.inert = open;
    menu.hidden = !open;
    burger.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) $('[data-close]', menu).focus();
    else if (refocus) burger.focus();
  };
  burger.addEventListener('click', () => setMenu(true));
  $('[data-close]', menu).addEventListener('click', () => setMenu(false));
  for (const link of $$('nav a', menu)) link.addEventListener('click', () => setMenu(false, false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) setMenu(false);
  });

  // The closing section appears as it scrolls into view.
  const closing = $('#installer .card');
  if (!motion.matches && 'IntersectionObserver' in window) {
    closing.classList.add('reveal');
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        closing.classList.add('shown');
        watch.disconnect();
      },
      { threshold: 0.3 },
    );
    watch.observe(closing);
  }

  // shipkeep.yml: each line explains itself, in turn or when chosen.
  const lines = $$('#file .yl');
  let line = 0;
  let held = false;
  const showLine = (index) => {
    line = index;
    lines.forEach((el, i) => el.classList.toggle('on', i === index));
    $('#file .yi .ti').className = `ti ${lines[index].dataset.icon}`;
    $('#file .yt').textContent = lines[index].dataset.title;
    $('#file .yx').textContent = lines[index].dataset.text;
  };
  lines.forEach((el, i) =>
    el.addEventListener('click', () => {
      held = true;
      showLine(i);
    }),
  );
  setInterval(() => {
    if (!held && !motion.matches) showLine((line + 1) % lines.length);
  }, 4500);

  // Live: ask the app for its status, and show who answered.
  const EVERY = 1500;
  const TIMEOUT = 5000;
  const FORGET = 20000;
  const TICKS = 60;
  const containers = new Map(); // instance -> { status, at, started }
  const track = []; // a release number, or null for a failed request
  let sent = 0;
  let failed = 0;
  const ticks = Array.from({ length: TICKS }, () => document.createElement('i'));
  $('#ticks').append(...ticks);

  const count = (n) => n.toLocaleString('en');
  const duration = (s) => {
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${Math.floor(s / 60)} min`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
    return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
  };
  const write = (selector, text) => {
    const el = $(selector);
    if (el.textContent !== text) el.textContent = text;
    if (el.classList.contains('big')) el.classList.toggle('long', text.length > 4);
  };

  const rowsOf = new Map(); // instance -> its row, kept so that only its figures change
  const showRows = (seen, newest) => {
    const list = $('#rows');
    for (const [instance, row] of rowsOf)
      if (!containers.has(instance)) {
        row.remove();
        rowsOf.delete(instance);
      }
    for (const { status } of seen) {
      let row = rowsOf.get(status.instance);
      if (!row) {
        row = document.createElement('li');
        row.className = 'new';
        for (const name of ['mono', '', 'm', 'm', 's']) {
          const cell = document.createElement('span');
          cell.className = name;
          row.append(cell);
        }
        row.children[0].textContent = status.instance;
        rowsOf.set(status.instance, row);
      }
      const current = status.release.number === newest.number;
      row.classList.toggle('current', current);
      row.classList.toggle('older', !current);
      row.children[1].textContent = `release ${status.release.number}`;
      row.children[2].textContent = `up ${duration(status.uptimeSeconds)}`;
      row.children[3].textContent = `${count(status.served)} served`;
      const state = row.children[4];
      const label = current ? 'Live' : 'Leaving';
      if (state.dataset.label !== label) {
        state.dataset.label = label;
        const icon = document.createElement('i');
        icon.className = `ti ${current ? 'ti-circle-check-filled' : 'ti-arrow-narrow-right'}`;
        icon.setAttribute('aria-hidden', 'true');
        state.replaceChildren(label, icon);
      }
    }
    // The newest containers first, in an order that only a deployment changes.
    seen.forEach(({ status }, i) => {
      const row = rowsOf.get(status.instance);
      if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null);
    });
  };

  const draw = () => {
    const now = Date.now();
    for (const [instance, entry] of containers) if (now - entry.at > FORGET) containers.delete(instance);
    const seen = [...containers.values()].sort(
      (a, b) => b.started - a.started || a.status.instance.localeCompare(b.status.instance),
    );
    // The last containers to start carry the release being put live, a rollback's included.
    const newest = seen[0]?.status.release;
    const answered = track.at(-1) !== null;
    const changing = new Set(seen.map(({ status }) => status.release.number)).size > 1;

    const offset = TICKS - track.length;
    ticks.forEach((tick, i) => {
      const value = track[i - offset];
      tick.className =
        value === undefined ? '' : value === null ? 'failure' : value === newest?.number ? 'current' : 'older';
    });
    write('#l-sent', count(sent));
    write('#l-failed', count(failed));
    write('#s-sent .v', count(sent));
    write('#s-failed .v', count(failed));
    write('#l-containers', String(seen.length));
    write('#s-containers .v', seen.length ? `${seen.length} up` : '…');
    const state = !answered ? 'no answer, trying again' : changing ? 'handing over' : 'live';
    write('#t-state', state);
    if (!newest) return;
    const up = duration(seen[0].status.uptimeSeconds);
    write('#l-release', String(newest.number));
    write('#l-title', newest.title);
    write('#s-release .v', `#${newest.number}`);
    write('#s-live .v', changing ? 'handing over' : `up ${up}`);
    write('#hero-note', changing ? `release ${newest.number} is taking over` : `release ${newest.number} | up ${up}`);
    for (const step of $$('.steps .step')) step.classList.add('done');
    $('#s-live').classList.toggle('cur', answered);
    showRows(seen, newest);
  };

  let timer;
  const loop = async () => {
    clearTimeout(timer);
    if (document.hidden) return;
    sent += 1;
    try {
      const response = await fetch('/api/status', { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
      if (!response.ok) throw new Error(String(response.status));
      const status = await response.json();
      const at = Date.now();
      const known = containers.get(status.instance);
      containers.set(status.instance, {
        status,
        at,
        started: known?.started ?? at - status.uptimeSeconds * 1000,
      });
      track.push(status.release.number);
    } catch {
      failed += 1;
      track.push(null);
    }
    if (track.length > TICKS) track.shift();
    draw();
    clearTimeout(timer);
    timer = setTimeout(loop, EVERY);
  };
  document.addEventListener('visibilitychange', loop);
  loop();
})();
