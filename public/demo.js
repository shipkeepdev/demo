// The live part of this page: it asks the app who answers, and shows it. No dependency, and no
// request but to this app.
(() => {
  const $ = (selector) => document.querySelector(selector);

  // Theme: the light theme inverts the page, as on Shipkeep's landing page.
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

  const rows = new Map(); // name -> its row, kept so that only its figures change
  const showRows = (seen, newest) => {
    const list = $('#rows');
    for (const [name, row] of rows)
      if (!containers.has(name)) {
        row.remove();
        rows.delete(name);
      }
    seen.forEach(({ status }, i) => {
      let row = rows.get(status.instance);
      if (!row) {
        row = document.createElement('li');
        for (const name of ['mono', '', 'm', 'm', '']) {
          const cell = document.createElement('span');
          cell.className = name;
          row.append(cell);
        }
        rows.set(status.instance, row);
      }
      const current = status.release.number === newest.number;
      row.className = current ? 'current' : 'older';
      [
        status.instance,
        `release ${status.release.number}`,
        `up ${duration(status.uptimeSeconds)}`,
        `${count(status.served)} served`,
        current ? 'Live' : 'Leaving',
      ].forEach((value, cell) => {
        if (row.children[cell].textContent !== value) row.children[cell].textContent = value;
      });
      if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null);
    });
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
    write('#m-memory', `${used} of ${MEMORY} MiB used by ${status.instance}`);
    $('#m-gauge').style.width = `${Math.min(100, (used / MEMORY) * 100)}%`;
    showRows(seen, newest);
  };

  const get = (path) => fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
  const ask = async () => {
    sent += 1;
    try {
      const response = await get('/api/status');
      if (!response.ok) throw new Error(String(response.status));
      const status = await response.json();
      const at = Date.now();
      const known = containers.get(status.instance);
      containers.set(status.instance, { status, at, started: known?.started ?? at - status.uptimeSeconds * 1000 });
      track.push(status.release.number);
      write('#who', status.instance);
      window.ship.answered(status.instance, status.release.number);
    } catch {
      failed += 1;
      track.push(null);
      window.ship.failed();
    }
    if (track.length > TICKS) track.shift();
    draw();
  };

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
  burst.addEventListener('click', async () => {
    if (burst.getAttribute('aria-disabled') === 'true') return;
    burst.setAttribute('aria-disabled', 'true');
    let left = BURST;
    const worker = async () => {
      while (left-- > 0) {
        await ask();
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    burst.removeAttribute('aria-disabled');
  });

  const health = async () => {
    if (!document.hidden)
      try {
        const start = performance.now();
        const { status } = await get('/health');
        write('#m-health', `Answered ${status} in ${Math.round(performance.now() - start)} ms`);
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
        mark.textContent = `#${number}`;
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
})();
