// ---- pure logic: no DOM, no state. Unit-tested in tests/logic.test.mjs ----
const DAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
const IL_F = (() => { try { return new Intl.DateTimeFormat('en-US', { timeZone:'Asia/Jerusalem', year:'numeric', month:'numeric', day:'numeric', hour:'numeric', minute:'numeric', second:'numeric', hourCycle:'h23' }); } catch { return null; } })();
// Israel wall-clock time as a Date, so 'open now' is right even when the phone's clock zone is not Israel
// IL_SHIFT: ms added to 'now' only in the owner's test mode (?t=…), never set for regular users
let IL_SHIFT = 0;
const IL = (d = new Date(Date.now() + IL_SHIFT)) => { if (!IL_F) return new Date(d); const p = {}; for (const x of IL_F.formatToParts(d)) p[x.type] = x.value; return new Date(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second); };
const rad = x => x * Math.PI / 180;
const hhmm = m => String(Math.floor(m/60)%24).padStart(2,'0') + ':' + String(m%60).padStart(2,'0');
// the sun at a given zenith angle in the evening, at sea level, by the NOAA solar calculator (Meeus; the algorithm Hebcal and
// KosherJava use), computed on the device with no external service; evaluated again at that instant for accuracy.
// sunset = zenith 90.833° (refraction and the sun's radius).
// candles(): minutes before sunset per town as published by chabad.org (local custom; checked 5.12.2026,
// DECISIONS 5.12). Towns not on chabad.org use the nearest town there (קריית שמואל→חיפה, ספסופה→מירון,
// ניר עציון→עתלית, יצהר→איתמר, שער בנימין→כוכב יעקב, all 30). A town not in the table: 30, chabad.org's usual
// figure in Israel. Seconds are dropped (never later than the minute).
const CANDLE_MIN = { 'דלתון': 30, 'חיפה': 30, 'חריש': 30, 'טבריה': 30, 'כרמיאל': 30, 'מגדל העמק': 30, 'מירון': 30, 'נוף הגליל': 30, 'עפולה': 30, 'נהריה': 30, 'צפת': 30, 'קריית אתא': 30, 'קריית ביאליק': 30, 'קריית ים': 30, 'קריית מוצקין': 30, 'אור יהודה': 30, 'אלעד': 30, 'באר יעקב': 30, 'בני ברק': 22, 'בת ים': 30, 'גבעת שמואל': 30, 'הרצליה': 30, 'חולון': 30, 'כפר חב"ד': 30, 'לוד': 30, 'מודיעין עלית קריית ספר': 30, 'נתניה': 30, 'עמנואל': 30, 'פתח תקווה': 40, 'ראש העין': 30, 'ראשון לציון': 30, 'רחובות': 18, 'רעננה': 20, 'אופקים': 30, 'אשדוד': 22, 'אשקלון': 30, 'באר שבע': 20, 'בית חלקיה': 30, 'נתיבות': 30, 'ערד': 30, 'קריית גת': 20, 'קריית מלאכי': 30, 'שדרות': 30, 'ביתר עלית': 40, 'בית שמש': 40, 'ירושלים': 40, 'מעלה אדומים': 30, 'אור הגנוז': 30, 'קריית עקרון': 30, 'מודיעין': 30, 'נס ציונה': 30, 'חפץ חיים': 30, 'תל אביב': 22, 'ניר עציון': 30, 'יצהר': 30, 'ספסופה': 30, 'שער בנימין': 30, 'קריית שמואל': 30 };
const candleMinutes = city => CANDLE_MIN[city] ?? CANDLE_MIN[String(city).replace(/״/g, '"')] ?? 30;
function sunAt(ll, day, zen) {
  const y = day.getFullYear(), mo = day.getMonth(), d = day.getDate(), s = x => Math.sin(rad(x)), co = x => Math.cos(rad(x));
  let t = 1080;                                   // minutes after 00:00 UTC, first guess
  for (let i = 0; i < 3; i++) {
    const T = (Date.UTC(y, mo, d) / 864e5 + 2440587.5 + t / 1440 - 2451545) / 36525;
    const L = ((280.46646 + T*(36000.76983 + T*0.0003032)) % 360 + 360) % 360;
    const M = 357.52911 + T*(35999.05029 - 0.0001537*T), e = 0.016708634 - T*(0.000042037 + 0.0000001267*T);
    const C = s(M)*(1.914602 - T*(0.004817 + 0.000014*T)) + s(2*M)*(0.019993 - 0.000101*T) + s(3*M)*0.000289;
    const om = 125.04 - 1934.136*T, lam = L + C - 0.00569 - 0.00478*s(om);
    const eps = 23 + (26 + (21.448 - T*(46.815 + T*(0.00059 - T*0.001813))) / 60) / 60 + 0.00256*co(om);
    const dec = Math.asin(s(eps) * s(lam)), v = Math.tan(rad(eps) / 2) ** 2;
    const eq = 4 * 180 / Math.PI * (v*s(2*L) - 2*e*s(M) + 4*e*v*s(M)*co(2*L) - 0.5*v*v*s(4*L) - 1.25*e*e*s(2*M));
    const la = rad(ll.lat), ha = Math.acos(co(zen) / (Math.cos(la)*Math.cos(dec)) - Math.tan(la)*Math.tan(dec)) * 180 / Math.PI;
    t = 720 - 4*ll.lng - eq + 4*ha;
  }
  return new Date(Date.UTC(y, mo, d) + t * 60000);
}
const sunset = (ll, day) => sunAt(ll, day, 90.833);
function candles(city, ll, day) { const ss = sunset(ll, day); const min = candleMinutes(city); const c = IL(new Date(ss.getTime() - min*60000)); return hhmm(c.getHours()*60 + c.getMinutes()); }
// Shabbat end (צאת השבת) as chabad.org publishes it ('Shabbat Ends'): the sun 8.5° below the horizon, sea level, rounded UP to
// the next minute, so it is never earlier than chabad.org. Fitted on chabad.org's figures for all 58 towns on 5.12 and
// 12.12.2026 and for Safed, Jerusalem, Tel Aviv and Beer Sheva on 20.3, 19.6 and 18.9.2027 (docs/data/chabad_shabbat_end.json):
// all 128 points equal or one minute later (tests/logic.test.mjs). day = the Saturday (its calendar date is used).
const SHABBAT_END_DEG = 8.5;
function shabbatEnd(ll, day) { const e = sunAt(ll, day, 90 + SHABBAT_END_DEG).getTime(); const c = IL(new Date(Math.ceil(e / 60000) * 60000)); return hhmm(c.getHours()*60 + c.getMinutes()); }
// The Shabbat of the week that holds `now` (Israel wall clock, week from Sunday) for one town, in week-minutes like
// openIntervals: cs = candle lighting on Friday (town's custom, CANDLE_MIN), ce = Shabbat end on Saturday. null without a
// location. Used by statusAt (owner decision 5.12: no open/closed status from candle lighting to Shabbat end).
function shabbatCtx(city, ll, now) {
  if (!ll) return null;
  const f = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 5 - now.getDay()), sa = new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1);
  const m = s => +s.slice(0, 2) * 60 + +s.slice(3);
  return { cs: 5*1440 + m(candles(city, ll, f)), ce: 6*1440 + m(shabbatEnd(ll, sa)) };
}
const NOINFO = 'אין מידע על שעות הפעילות';
const WEEK = 7 * 1440;
// published periods -> merged opening intervals in week-minutes (0 = Sunday 00:00), sorted.
// Back-to-back, overlapping and midnight-crossing periods become one interval, so a 24-hour place or
// one open 08:00-00:00 then 00:00-02:00 has no false boundary. Copies a week before and after cover the
// Saturday -> Sunday wrap. An interval of a full week or more means open around the clock.
// A period whose close equals its open is a whole week (Google's convention for 'always open').
function openIntervals(periods) {
  const raw = [];
  for (const [od, oh, om, cd, ch, cm] of periods || []) {
    const o = od*1440 + oh*60 + om; let c = cd*1440 + ch*60 + cm; if (c <= o) c += WEEK;
    for (const k of [-WEEK, 0, WEEK]) raw.push([o + k, c + k]);
  }
  raw.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [o, c] of raw) { const last = out[out.length - 1]; if (last && o <= last[1]) last[1] = Math.max(last[1], c); else out.push([o, c]); }
  return out;
}
// A boundary at exactly 00:00 belongs to the night that it ends, never to the day it starts (one rule for
// open and close, docs/terms.md, DECISIONS 26.11): nd = days from today to that night, dow = the weekday whose
// night it is. Tonight is told by the callers ('עד 00:00', 'הלילה'), except before 06:00, when the weekday is
// named (nd = 0). The night after Shabbat is 'מוצאי שבת'.
function nightName(nd, dow, planned) {
  if (dow === 6) return 'מוצאי שבת';
  return nd === 1 ? (planned ? 'למחרת בלילה' : 'מחר בלילה') : 'יום ' + DAYS[dow] + ' בלילה';
}
// the same night after 'נפתח': 'במוצאי שבת', 'ביום X בלילה', 'מחר בלילה'
const nightIn = (nd, dow, planned) => (nd === 1 && dow !== 6 ? '' : 'ב') + nightName(nd, dow, planned);
// Published periods of a place: Google's (g.periods) when there are any, else those read from the business's own site
// (src.periods, S4-6). A src.periods item is a period like g.periods, or {after:'shabbat-end', plus, close:'HH:MM'} = an
// opening on Motzei Shabbat `plus` minutes after Shabbat end (sh.ce, shabbatCtx) until `close` (the next day when it is not
// later than the opening; '24:00' = Sunday 00:00). Without sh such an opening is left out, never guessed.
function periodsOf(p, sh) {
  const g = p && p.g; if (g && g.periods && g.periods.length) return g.periods;
  const sp = p && p.src && p.src.periods; if (!Array.isArray(sp)) return [];
  const out = [];
  for (const x of sp) {
    if (Array.isArray(x)) { out.push(x); continue; }
    if (!sh || !x || x.after !== 'shabbat-end' || !/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(x.close)) continue;
    const o = sh.ce + (x.plus | 0); let c = 6*1440 + +x.close.slice(0, 2)*60 + +x.close.slice(3); if (c <= o) c += 1440;
    out.push([Math.floor(o / 1440) % 7, Math.floor(o % 1440 / 60), o % 60, Math.floor(c / 1440) % 7, Math.floor(c % 1440 / 60), c % 60]);
  }
  return out;
}
const hasPeriods = p => !!((p.g && p.g.periods && p.g.periods.length) || (p.src && Array.isArray(p.src.periods) && p.src.periods.length));
// opening ranges of one weekday in minutes from that day's 00:00 [open, close] (friRanges for any day): an interval that
// opens on the day is kept whole (its close may pass midnight); one that opened earlier and is still open after 06:00 starts
// at 0 (a spill from the night before that ends before dawn is not an opening of the day). Around the clock -> [0, 1440].
function dayRanges(periods, dow) {
  const D = dow * 1440, out = [];
  for (const [o, c] of openIntervals(periods)) {
    if (c - o >= WEEK) { if (o <= D) return [[0, 1440]]; continue; }
    if (o >= D && o < D + 1440) out.push([o - D, c - D]);
    else if (o < D && c > D + 360) out.push([0, c - D]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
// Owner decision 5.12: from candle lighting on Friday until Shabbat end (the place's town, sh = shabbatCtx) no place gets an
// open/closed status. A place with published hours shows only the hours published for that day ('שעות שפורסמו לשישי:
// 08:00–17:30', 'סגור' when the published week has no opening that day), s 'h' – never counted as open, never faded as
// closed. doubt = an opening shown for that day falls inside the Shabbat window (the app adds 'נראה שהמידע אינו מדוייק').
function shabbatHours(per, now, sh) {
  const dow = now.getDay(), r = dayRanges(per, dow);
  const t = r.length ? r.map(([o, c]) => c - o >= 1440 ? '24 שעות' : hhmm(o) + '–' + hhmm(c % 1440)).join(', ') : 'סגור';
  const D = dow * 1440, doubt = r.some(([o, c]) => D + o < sh.ce && D + c > sh.cs);
  return { s:'h', t:'שעות שפורסמו ל' + DAYS[dow] + ': ' + t, r:2, doubt };
}
// status of a place at a given Israel wall-clock time. planned = the user picked a future time. sh = shabbatCtx of the
// place's town (optional): inside its Shabbat window only the published hours are told (shabbatHours); it also resolves
// Motzei Shabbat openings of src.periods and names an opening after Shabbat end 'במוצאי שבת'.
function statusAt(p, now, planned, sh) {
  // Google 'closed permanently' is not verified by us (owner decision 6.12, S4-11): say so in the card
  if (p.g && p.g.closed) return { s:'x', t: p.g.closed === 'סגור לצמיתות' ? 'לפי גוגל המקום נסגר – לא אומת' : 'סגור זמנית (לפי גוגל)', r:4 };
  const wm = now.getDay()*1440 + now.getHours()*60 + now.getMinutes(), early = now.getHours() < 6, per = periodsOf(p, sh);
  if (sh && per.length && wm >= sh.cs && wm < sh.ce) return shabbatHours(per, now, sh);
  if (per.length) {
    const iv = openIntervals(per);
    for (const [o, c] of iv) if (wm >= o && wm < c) {
      if (c - o >= WEEK) return { s:'y', t:'פתוח 24 שעות', r:0 };
      const left = c - wm;
      if (left <= 60) return { s:'s', t: planned ? 'נסגר ב־' + hhmm(c % 1440) : 'נסגר בעוד ' + left + ' דק׳', r:0 };
      // the day of the close; a close at exactly 00:00 is the end of the day before ("<day> בלילה ב־00:00", nightName)
      const cm = c % 1440, k = c - (cm === 0 ? 1 : 0), kd = Math.floor((wm % 1440 + k - wm) / 1440);
      // tonight, or a late-night close (until 06:00 next morning): the hour alone; further away the day is named
      // (before 06:00 'עד 00:00' would read as the night now ending, so tonight's 00:00 is named by its weekday)
      if ((kd === 0 && !(cm === 0 && early)) || (kd === 1 && cm > 0 && cm <= 360)) return { s:'y', t:'פתוח עד ' + hhmm(cm), r:0 };
      const day = cm === 0 ? nightName(kd, Math.floor(k / 1440) % 7, planned)
        : kd === 1 ? (planned ? 'למחרת' : 'מחר') : 'יום ' + DAYS[Math.floor(k / 1440) % 7];
      return { s:'y', t:'פתוח עד ' + day + ' ב־' + hhmm(cm), r:0 };
    }
    const shut = planned ? 'סגור בשעה הזו' : 'סגור עכשיו';
    const nx = iv.find(([o]) => o > wm);
    if (!nx) return { s:'n', t:shut, r:3 };
    const u = nx[0] - wm, od = Math.floor(nx[0] / 1440) % 7;
    const dd = Math.floor((wm % 1440 + u) / 1440);
    // an opening at 00:00 is told by the night it ends, like a close: Motzei Shabbat 21:00 -> 'נפתח הלילה ב־00:00'
    const when = nx[0] % 1440 === 0 ? (dd === 1 && !early ? (planned ? '' : 'הלילה ') : nightIn(dd - 1, (od + 6) % 7, planned) + ' ')
      : dd === 0 ? (planned ? '' : 'היום ') : sh && od === 6 && nx[0] % WEEK >= sh.ce ? 'במוצאי שבת ' : dd === 1 ? (planned ? 'למחרת ' : 'מחר ') : 'ביום ' + DAYS[od] + ' ';
    const opens = 'נפתח ' + when + 'ב־' + hhmm(nx[0] % 1440);
    return u < 20*60 ? { s:'n', t:opens, r:1 } : { s:'n', t:shut + ' · ' + opens, r:3 };
  }
  // the source list only says 'open Thursday night'; no hours were published, so never compute open/closed from it
  if (p.fri) return { s:'u', t:'פתוח בליל שישי (לפי המאגר), השעות לא ידועות', r:2 };
  return { s:'u', t:NOINFO, r:2 };
}
// search text: forgiving of Hebrew spelling (full/defective, final letters, alef) and common English words
const EN = { pizza:'פיצה', sushi:'סושי', burger:'המבורגר', burgers:'המבורגר', hamburger:'המבורגר', falafel:'פלאפל', shawarma:'שווארמה', shwarma:'שווארמה', shawarma2:'שווארמה', cafe:'קפה', coffee:'קפה', bakery:'מאפייה', icecream:'גלידה', gelato:'גלידה', bagel:'בייגל', bagels:'בייגל', grill:'גריל', catering:'קייטרינג', hotel:'מלון', restaurant:'מסעדה', meat:'בשרי', dairy:'חלבי', parve:'פרווה', pareve:'פרווה', chabad:'חבד', deli:'מעדנייה' };
const FIN = { 'ך':'כ', 'ם':'מ', 'ן':'נ', 'ף':'פ', 'ץ':'צ' };
function normText(s) {
  s = String(s || '').toLowerCase().replace(/ice\s*cream/g, 'icecream');
  s = s.replace(/[a-z]+/g, w => EN[w] || w);
  s = s.replace(/[״"׳'’`\-–־.,]/g, '').replace(/[ךםןףץ]/g, c => FIN[c]);
  s = s.replace(/ו+/g, 'ו').replace(/י+/g, 'י');
  s = s.replace(/([א-ת])א(?=[א-ת])/g, '$1');   // medial alef: שווארמה = שוורמה
  s = s.replace(/א(?=\s|$)/g, 'ה');            // final alef as he: פיצא = פיצה
  return s.replace(/\s+/g, ' ').trim();
}
// Friday opening ranges in minutes from Friday 00:00 [open, close], from published hours only (dayRanges of Friday).
function friRanges(p) { return dayRanges(periodsOf(p), 5); }
