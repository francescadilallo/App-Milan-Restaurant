/* Orari di apertura — logica pura, senza DOM (testata in tests/hours.test.js).
   Formato: hours = 7 elementi Lun–Dom, "12:00-15:00,19:00-01:00" oppure null = chiuso.
   holidayHours = "off", una stringa di orari, oppure assente = festivi non dichiarati. */
(function (root) {
  const DAY = 1440;

  const romeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });

  /* Data e minuti correnti a Milano, qualunque sia il fuso del telefono */
  function romeNow(date) {
    const p = {};
    romeFmt.formatToParts(date || new Date()).forEach(x => { p[x.type] = Number(x.value); });
    return { y: p.year, m: p.month, d: p.day, min: p.hour * 60 + p.minute };
  }

  function shift(now, n) {
    const t = new Date(Date.UTC(now.y, now.m - 1, now.d + n));
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  const weekday = c => (new Date(Date.UTC(c.y, c.m - 1, c.d)).getUTCDay() + 6) % 7; // 0 = lunedì

  function easterMonday(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    const t = new Date(Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 2));
    return `${t.getUTCMonth() + 1}-${t.getUTCDate()}`;
  }

  // Festività nazionali (4 ottobre dal 2026) + Sant'Ambrogio, patrono di Milano
  const FIXED = new Set(['1-1', '1-6', '4-25', '5-1', '6-2', '8-15', '11-1', '12-7', '12-8', '12-25', '12-26']);
  function isHoliday(c) {
    const k = `${c.m}-${c.d}`;
    return FIXED.has(k) || (k === '10-4' && c.y >= 2026) || k === easterMonday(c.y);
  }

  function parseRanges(str) {
    if (!str || str === 'off') return [];
    return str.split(',').map(r => {
      const [a, b] = r.split('-').map(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; });
      return [a, b <= a ? b + DAY : b];
    }).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  }

  /* Fasce di un giorno; null = festivo senza orari dichiarati */
  function rangesFor(place, c) {
    if (isHoliday(c)) return place.holidayHours ? parseRanges(place.holidayHours) : null;
    return parseRanges(place.hours[weekday(c)]);
  }

  const hhmm = min => {
    const m = ((min % DAY) + DAY) % DAY;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };

  /* state: 'open' | 'closed' | 'holiday' | 'unknown'
     closesAt/closesIn se aperto; opensAt/opensInDays se chiuso; allDay se 24 ore */
  function getStatus(place, date) {
    if (!Array.isArray(place.hours)) return { state: 'unknown' };
    const now = romeNow(date);
    const days = [-1, 0, 1, 2, 3, 4, 5, 6, 7].map(n => ({ n, r: rangesFor(place, shift(now, n)) }));
    const spans = [];
    days.forEach(({ n, r }) => (r || []).forEach(([a, b]) => spans.push([a + n * DAY, b + n * DAY])));
    spans.sort((x, y) => x[0] - y[0]);

    let end = null;
    spans.forEach(([a, b]) => {
      if (end === null ? (a <= now.min && now.min < b) : a <= end) end = Math.max(end === null ? b : end, b);
    });
    if (end !== null) {
      const closesIn = end - now.min;
      return closesIn >= DAY ? { state: 'open', allDay: true } : { state: 'open', closesAt: hhmm(end), closesIn };
    }
    if (days[1].r === null) return { state: 'holiday' };
    const next = spans.find(([a]) => a > now.min);
    if (!next) return { state: 'closed' };
    const opensInDays = Math.floor(next[0] / DAY);
    // un festivo incerto prima della prossima apertura: non promettere un orario
    if (days.some(x => x.n > 0 && x.n < opensInDays && x.r === null)) return { state: 'closed' };
    return { state: 'closed', opensAt: hhmm(next[0]), opensInDays, opensDay: weekday(shift(now, opensInDays)) };
  }

  const SHORT = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
  function statusLabel(s) {
    if (s.state === 'open') return s.allDay ? 'Aperto 24 ore' : s.closesIn <= 45 ? `Chiude tra ${s.closesIn} min` : `Aperto · chiude alle ${s.closesAt}`;
    if (s.state === 'closed') {
      if (!s.opensAt) return 'Chiuso';
      const when = s.opensInDays === 0 ? '' : s.opensInDays === 1 ? 'domani ' : `${SHORT[s.opensDay]} `;
      return `Chiuso · apre ${when}alle ${s.opensAt}`;
    }
    return s.state === 'holiday' ? 'Festivo · verifica orari' : 'Orari non disponibili';
  }

  const api = { getStatus, statusLabel, isHoliday, romeNow, weekday };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Hours = api;
})(typeof self !== 'undefined' ? self : this);
