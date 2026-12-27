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
  let _minute = null, _now = null; // si chiede per migliaia di locali di fila: basta calcolarla una volta al minuto
  function romeNow(date) {
    const time = date || new Date(), minute = Math.floor(time.getTime() / 60000);
    if (minute !== _minute) {
      const p = {};
      romeFmt.formatToParts(time).forEach(x => { p[x.type] = Number(x.value); });
      _minute = minute;
      _now = { y: p.year, m: p.month, d: p.day, min: p.hour * 60 + p.minute };
    }
    return _now;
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

  // Festività nazionali (4 ottobre dal 2026)
  const FIXED = new Set(['1-1', '1-6', '4-25', '5-1', '6-2', '8-15', '11-1', '12-8', '12-25', '12-26']);
  // Patroni delle città principali: molti locali cambiano orario, meglio dire "verifica"
  const PATRON = { Milano: '12-7', Roma: '6-29', Torino: '6-24', Firenze: '6-24', Genova: '6-24', Napoli: '9-19', Bologna: '10-4', Palermo: '7-15',
    Bari: '12-6', Catania: '2-5', Verona: '5-21', Padova: '6-13', Trieste: '11-3', Venezia: '11-21', Cagliari: '10-30', Lecce: '8-26' };
  function isHoliday(c, city) {
    const k = `${c.m}-${c.d}`;
    return FIXED.has(k) || (k === '10-4' && c.y >= 2026) || k === easterMonday(c.y) || (!!city && PATRON[city] === k);
  }

  function parseRanges(str) {
    if (!str || str === 'off') return [];
    return str.split(',').map(r => {
      const [a, b] = r.split('-').map(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; });
      return [a, b <= a ? b + DAY : b === DAY - 1 ? DAY : b]; // "23:59" vuol dire mezzanotte
    }).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  }

  /* Fasce di un giorno; null = festivo senza orari dichiarati */
  function rangesFor(place, c) {
    if (isHoliday(c, place.city)) return place.holidayHours ? parseRanges(place.holidayHours) : null;
    return parseRanges(place.hours[weekday(c)]);
  }

  const hhmm = min => {
    const m = ((min % DAY) + DAY) % DAY;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };

  /* state: 'open' | 'closed' | 'holiday' | 'unknown'
     usually: festivo senza orari dichiarati, ma in un giorno normale adesso sarebbe aperto
     closesAt/closesIn se aperto; opensAt/opensIn/opensInDays se chiuso; allDay se 24 ore
     date: un istante (Date) oppure un momento già in ora italiana {y, m, d, min} */
  function getStatus(place, date) {
    if (!Array.isArray(place.hours)) return { state: 'unknown' };
    const now = date && date.y ? date : romeNow(date);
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
    if (days[1].r === null) return { state: 'holiday', usually: parseRanges(place.hours[weekday(now)]).some(([a, b]) => a <= now.min && now.min < b) };
    const next = spans.find(([a]) => a > now.min);
    if (!next) return { state: 'closed' };
    const opensInDays = Math.floor(next[0] / DAY);
    // un festivo incerto prima della prossima apertura: non promettere un orario
    if (days.some(x => x.n > 0 && x.n < opensInDays && x.r === null)) return { state: 'closed' };
    return { state: 'closed', opensAt: hhmm(next[0]), opensIn: next[0] - now.min, opensInDays, opensDay: weekday(shift(now, opensInDays)) };
  }

  const DAYS = {
    it: ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'],
    en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  };
  const TEXT = {
    it: { allDay: 'Aperto 24 ore', soon: n => `Chiude tra ${n} min`, open: h => `Aperto · chiude alle ${h}`, closed: 'Chiuso',
      today: h => `apre alle ${h}`, tomorrow: h => `apre domani alle ${h}`, day: (d, h) => `apre ${d.slice(0, 3).toLowerCase()} alle ${h}`,
      holiday: 'Festivo · verifica orari', usually: 'Festivo · di solito aperto a quest’ora', unknown: 'Orari non disponibili', left: x => `Aperto ancora ${x}`,
      until: h => `Aperto fino alle ${h}`, usuallyThen: 'Festivo · di solito aperto a quell’ora' },
    en: { allDay: 'Open 24 hours', soon: n => `Closes in ${n} min`, open: h => `Open · closes at ${h}`, closed: 'Closed',
      today: h => `opens at ${h}`, tomorrow: h => `opens tomorrow at ${h}`, day: (d, h) => `opens ${d.slice(0, 3)} at ${h}`,
      holiday: 'Holiday · check hours', usually: 'Holiday · usually open at this time', unknown: 'Hours not available', left: x => `Open for another ${x}`,
      until: h => `Open until ${h}`, usuallyThen: 'Holiday · usually open at that time' },
  };

  /* later: lo stato vale per un momento scelto, non per adesso: niente "tra 20 min" o "domani" */
  function statusLabel(s, lang, later) {
    const T = TEXT[lang] || TEXT.it;
    if (later && s.state === 'open' && !s.allDay) return T.until(s.closesAt);
    if (later && s.usually) return T.usuallyThen;
    if (s.state === 'open') return s.allDay ? T.allDay : s.closesIn <= 45 ? T.soon(s.closesIn) : T.open(s.closesAt);
    if (s.state === 'closed') {
      if (!s.opensAt) return T.closed;
      const when = s.opensInDays === 0 ? T.today(s.opensAt) : s.opensInDays === 1 && !later ? T.tomorrow(s.opensAt) : T.day((DAYS[lang] || DAYS.it)[s.opensDay], s.opensAt);
      return `${T.closed} · ${when}`;
    }
    return s.state === 'holiday' ? (s.usually ? T.usually : T.holiday) : T.unknown;
  }

  /* Per chi è aperto: quanto resta, a parole */
  function timeLeft(s, lang, later) {
    if (later) return statusLabel(s, lang, later);
    if (s.allDay || s.closesIn <= 45) return statusLabel(s, lang);
    const h = Math.floor(s.closesIn / 60), m = s.closesIn % 60;
    return (TEXT[lang] || TEXT.it).left([h && `${h} h`, m && `${m} min`].filter(Boolean).join(' '));
  }

  const api = { getStatus, statusLabel, timeLeft, isHoliday, romeNow, shift, weekday, DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Hours = api;
})(typeof self !== 'undefined' ? self : this);
