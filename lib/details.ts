/**
 * Details the person already gave: "2 weeks late", "10 days na akong may regla",
 * "sex kagabi, walang condom", "last regla ko Nov 10". An answer that ignores them
 * reads as if nobody listened, so these questions are answered from the detail itself.
 *
 * It runs after the safety rules in lib/safety.ts and never replaces them. What it
 * says stays inside the health library: when a test works, what counts as long or
 * far apart, and when to be seen. It never says what the cause is.
 */
import type { CycleView } from './cycleView';
import { diffDays, parseDate } from './cycle';

export type Said =
  | { what: 'late'; days: number; unit: Unit; count: number; gap: boolean; test: 'negative' | null; noSex: boolean; hormonal: boolean; age: number | null; sexDays: number | null }
  | { what: 'last_start'; date: string; days: number; asksNext: boolean }
  | { what: 'bleeding'; days: number; soFar: boolean }
  | { what: 'cycle'; days: number; age: number | null }
  | { what: 'early'; unit: Unit; count: number }
  | { what: 'hourly_pads' }
  | { what: 'unprotected'; days: number; late: boolean }
  | { what: 'positive_test' }
  | { what: 'tampon'; hours: number }
  | { what: 'cramps'; days: number }
  | { what: 'no_first_period'; age: number }
  | { what: 'uneven'; age: number };
export type Unit = 'day' | 'week' | 'month';

// ---------- Reading the detail ----------
const WORD_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, isang: 1, isa: 1, two: 2, dalawang: 2, dalawa: 2, couple: 2, three: 3, tatlong: 3, tatlo: 3, four: 4, apat: 4, five: 5, limang: 5, lima: 5,
  six: 6, anim: 6, seven: 7, pitong: 7, pito: 7, eight: 8, walong: 8, walo: 8, nine: 9, siyam: 9, ten: 10, sampung: 10, sampu: 10, eleven: 11, labing: 11, twelve: 12,
};
const NUM = `(\\d{1,3}|${Object.keys(WORD_NUMBERS).join('|')})`;
const UNIT = '(days?|araw|wks?|weeks?|linggo|mos?|months?|buwan)';
/** "2 weeks", "2wks", "tatlong buwan", "a couple of weeks", "apat na araw" */
const SPAN = `${NUM}(?: (?:of|na|full|straight|whole))? ?${UNIT}`;
const PERIOD = '(?:period|periods|regla|mens|menstruation|dalaw)';
const unitOf = (u: string): Unit => (/^(d|araw)/.test(u) ? 'day' : /^(w|linggo)/.test(u) ? 'week' : 'month');
const DAYS: Record<Unit, number> = { day: 1, week: 7, month: 30 };
const count = (n: string) => WORD_NUMBERS[n] ?? Number(n);

const clean = (q: string) => ` ${q.toLowerCase().replace(/[’‘]/g, "'").replace(/n't\b/g, 'nt').replace(/'/g, '').replace(/[^a-z0-9/\s]/g, ' ').replace(/\s+/g, ' ').trim()} `;

interface Span { count: number; unit: Unit; days: number }
function span(said: string, pattern: string): Span | null {
  const m = new RegExp(pattern.replaceAll('SPAN', SPAN)).exec(said);
  if (!m) return null;
  const found = m.slice(1).filter((x) => x !== undefined);
  const n = count(found[0]), unit = unitOf(found[1]);
  return n > 0 ? { count: n, unit, days: n * DAYS[unit] } : null;
}

const LATE = '(?:late|delayed|delay|overdue|nadelay|na delay|atrasado)';
/** Late for something that is not a period. */
const OTHER_LATE = /\b(assignment|homework|project|class|klase|rent|bayad|bill|sweldo|salary|payment|submission|flight|delivery|order|parcel|package|thesis|meeting|train|bus|visa|passport)\b/;
/** These have answers of their own, where a gap means something else. */
const OTHER_GAP = /\b(breast ?feed\w*|nagpapasuso|nagpapadede|gave birth|giving birth|kakapanganak|nanganak|kakaanak|postpartum|menopaus\w*|miscarr\w*|nakunan|first period|unang regla)\b/;
const HORMONAL = /\b(\w*pills?|depo|injectables?|injection|implant|iud|birth control|contracepti\w*|kontraseptibo|patch)\b/;
const NO_SEX = /\b(virgin|never had sex|havent had sex|no sex|not sexually active|hindi (pa )?(ako )?(nakikipag ?sex|nakikipagtalik|nakipag ?sex|nakipagtalik)|wala(ng)? (akong )?(sex|sexual contact|jowa|boyfriend))\b/;
const NEGATIVE = /\bnegative\b/;
const SEX = '(?:sex|make love|nagtalik|nakipagtalik|nakipag ?sex|nag ?sex|nag ?do|did it|intercourse)';
const UNPROTECTED = /\b(unprotected|(no|without( a| any)?|walang|wala|didnt use( a)?|did not use( a)?|not using( a)?|di gumamit ng|hindi gumamit ng|di nag|hindi nag) ?(condom|protection|proteksyon|proteksiyon|contracepti\w*))\b|\bcondoms?\b.*\b(broke|ripped|tore|slipped|burst|nabutas|napunit|natanggal|naiwan)\b|\b(broke|ripped|slipped|nabutas|napunit|natanggal|naiwan)\b.*\bcondoms?\b|\bpinutok sa loob\b|\bcame inside\b/;

function ageIn(said: string): number | null {
  const m = /\b(?:im|i am) (\d\d)\b(?! ?(?:days?|weeks?|months?|wks?|mos?))|\b(\d\d) ?(?:years old|yrs? old|yo|y o|y\/o|taong gulang|na ako)\b/.exec(said);
  const age = m ? Number(m[1] ?? m[2]) : NaN;
  return age >= 9 && age <= 60 ? age : null;
}

/** How many days ago something happened, from "kagabi" to "3 days ago". */
function ago(said: string): number | null {
  if (/\b(nung|noong) isang araw\b|\bthe other day\b/.test(said)) return 2;
  if (/\b(kanina|kakagaling|ngayon lang|just now|today|tonight|this morning|earlier today|ngayong araw)\b/.test(said)) return 0;
  if (/\b(yesterday|last night|kagabi|kahapon)\b/.test(said)) return 1;
  if (/\b(last week|nakaraang linggo|noong isang linggo)\b/.test(said)) return 7;
  return span(said, `\\bSPAN (?:ago|na ang nakalipas|na ang nakaraan|na nakalipas)\\b|\\b(?:noong|nung) nakaraang SPAN\\b`)?.days ?? null;
}

const MONTHS: readonly RegExp[] = [/^(jan|enero)/, /^(feb|pebrero)/, /^(mar)/, /^(apr|abril)/, /^(may)/, /^(jun|hunyo)/, /^(jul|hulyo)/, /^(aug|agosto)/, /^(sep|setyembre)/, /^(oct|oktubre)/, /^(nov|nobyembre)/, /^(dec|disyembre)/];
const MONTH = '(jan(?:uary)?|enero|feb(?:ruary)?|pebrero|mar(?:ch|so)?|apr(?:il)?|abril|may(?:o)?|june?|hunyo|july?|hulyo|aug(?:ust)?|agosto|sept?(?:ember)?|setyembre|oct(?:ober)?|oktubre|nov(?:ember)?|nobyembre|dec(?:ember)?|disyembre)';

/** The most recent day that a month and day can mean, so "Nov 10" is never in the future. */
function dateIn(said: string, today: string): string | null {
  const named = new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(said);
  const turned = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of| ng)? ${MONTH}\\b`).exec(said);
  const slashed = /\b(\d{1,2})\/(\d{1,2})\b/.exec(said);
  const month = named ? MONTHS.findIndex((m) => m.test(named[1])) + 1 : turned ? MONTHS.findIndex((m) => m.test(turned[2])) + 1 : slashed ? Number(slashed[1]) : 0;
  const day = Number(named?.[2] ?? turned?.[1] ?? slashed?.[2] ?? 0);
  if (!month || month > 12 || !day) return null;
  const at = (year: number) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const year = Number(today.slice(0, 4));
  const date = at(year) <= today ? at(year) : at(year - 1);
  return parseDate(date).toISOString().slice(0, 10) === date ? date : null;   // no February 30
}

/** The detail worth answering from, or null when the usual answer fits better. */
export function detailIn(question: string, today: string): Said | null {
  const said = clean(question);
  const has = (p: string) => new RegExp(p).test(said);

  if (/\b(positive|2 lines|two lines|dalawang (linya|guhit)|faint line|malabong (linya|guhit))\b/.test(said) && /\b(pt|test|tests|lines?|linya|guhit)\b/.test(said)
    && !/\b(covid|antigen|swab|dengue|hiv|hpv|false positive|if|kung|kapag|ovulation|opk|lh)\b/.test(said)) return { what: 'positive_test' };

  const lateHere = has(`\\b${LATE}\\b`) || has(`\\b(?:no|walang|wala|hindi|di|havent|hasnt|didnt|missed)\\b.*\\b(?:${PERIOD}|dinadatnan|dinatnan|nireregla)\\b`);
  const sexDays = has(`\\b${SEX}\\b`) || /\bcondoms?\b/.test(said) || /\bpinutok\b/.test(said) ? ago(said) : null;
  // Already covered by something, or already took emergency pills: "act soon" would be the wrong thing to say
  const covered = /\b(plan b|morning after|emergency (pill|contracepti\w*)|ecp?|yuzpe)\b/.test(said) || (HORMONAL.test(said) && !/\b(no|not|without|walang|wala|hindi|di) (\w+ ){0,3}(pills?|birth control|contracepti\w*)\b/.test(said));
  if (sexDays !== null && !covered && UNPROTECTED.test(said) && !/\bsafe\b/.test(said)) return { what: 'unprotected', days: sexDays, late: lateHere };

  if (/\b(pads?|napkins?|tampons?)\b/.test(said) && /\b(every|each|per|an|kada|bawat|isang|1) (hour|oras)\b|\b(oras oras|hourly)\b/.test(said) && !/\b(should|dapat|ilang|how|ok|okay|pwede)\b/.test(said)) return { what: 'hourly_pads' };

  const hours = /\btampons?\b/.test(said) && !/\b(should|dapat|ilang|how|pwede|can|max\w*|limit)\b/.test(said) ? /\b(\d{1,2}) ?(?:hours?|hrs?|oras)\b/.exec(said) : null;
  if (hours && Number(hours[1]) >= 8) return { what: 'tampon', hours: Number(hours[1]) };

  const pain = /\b(cramps?|cramping|dysmenorrhea|(masakit|sumasakit|sakit)( \w+){0,3} puson|puson( \w+){0,3} (masakit|sumasakit))\b/.test(said) && !/\b(before|bago|after|ago|late|delayed?|every|kada|in|left)\b/.test(said) && !new RegExp(`\\b${LATE}\\b`).test(said)
    ? span(said, '\\bSPAN\\b') : null;
  if (pain && pain.unit !== 'month' && pain.days >= 4 && pain.days <= 60) return { what: 'cramps', days: pain.days };

  const age = ageIn(said);
  const none = has(`\\b(?:no|never|wala|walang|hindi|di|havent|didnt|not)\\b.*\\b(?:${PERIOD}|nagkakaregla|nagkaregla|nireregla|niregla|dinadatnan|dinatnan)\\b`);
  if (age !== null && age < 20 && none && !new RegExp(`${SPAN.replace('mos?|', '')}(?! old)`).test(said) && /\b(pa|yet|never|still|gotten|started|havent)\b/.test(said) && !OTHER_GAP.test(said.replace(/first period|unang regla/, ''))) return { what: 'no_first_period', age };
  if (age !== null && (age < 18 || age >= 40) && /\b(irregular|di regular|hindi regular|pabago ?bago|uneven|skip\w*|unpredictable|iba iba)\b/.test(said)) return { what: 'uneven', age };

  // "Di tumitigil regla ko" has a "no" and a "period" in it but is the opposite of a missed one
  const nonstop = /\b(tumitigil|tumigil|humihinto|huminto|natatapos|matapos|tapos na|stop|stopped|stopping|ended|ending)\b/.test(said) && /\b(di|hindi|ayaw|wont|doesnt|hasnt|isnt|not|never|without)\b/.test(said);
  // "Can stress delay my period by 2 weeks" is about anyone
  if (/\b(can|could|does|do|will|pwedeng?|puwedeng?|nakaka\w*)\b.*\bdelay\b/.test(said)) return null;

  if (!OTHER_GAP.test(said) && !nonstop) {
    const extra = { test: NEGATIVE.test(said) ? 'negative' as const : null, noSex: NO_SEX.test(said), hormonal: HORMONAL.test(said), age, sexDays };
    // "My report is 2 weeks late"
    const otherThing = !has(`\\b${PERIOD}\\b`) && /\b(my|ang|yung) (?!pt\b|cycle\b)\w+ (is|was|are|ko|namin)\b/.test(said);
    const late = OTHER_LATE.test(said) || otherThing ? null : span(said, `\\bSPAN(?: (?!(?:tapos|then|and|but|pero|kaya|at)\\b)\\w+){0,3} ${LATE}\\b|\\b${LATE}(?: \\w+){0,4} SPAN\\b(?! (?:ago|before|bago))`);
    if (late) return { what: 'late', ...late, gap: false, ...extra };
    const NONE = `(?:no|walang|wala|hindi|di|havent|have not|hasnt|has not|didnt|did not|without|missed|skipped)`;
    const CAME = `(?:${PERIOD}|dinadatnan|dinatnan|dinadalaw|nireregla|niregla|nagkaregla|nagkakaroon|nagkakaron|reglahin)`;
    const gap = span(said, `\\bSPAN(?: \\w+){0,4} ${NONE}(?: \\w+){0,4} ${CAME}\\b|\\b${NONE}(?: \\w+){0,4} ${CAME}(?: \\w+){0,5} SPAN\\b(?! (?:before|bago|after|early|ago))`)
      ?? span(said, `\\bSPAN (?:since|mula|simula)(?: \\w+){0,5} ${PERIOD}\\b`);
    if (!gap && !late && lateHere && /\b(\w*pills?|birth control)\b/.test(said) && !/\b(can|does|do|pwede|nakaka\w*|should|ba)\b/.test(said)) return { what: 'late', count: 0, unit: 'day', days: 0, gap: false, ...extra };
    if (gap && !/\b(only|lang|lasts|lasted|normal ba kung|bleeding|spotting)\b/.test(said)) return { what: 'late', ...gap, gap: true, ...extra };
  }

  const aboutStart = /\blmp\b/.test(said) || has(`\\b(?:started|began|nagsimula|dumating)(?: \\w+){0,3} ${PERIOD}\\b`) || has(`\\b(?:last|latest|huling|huli|nakaraang)\\b(?: \\w+){0,3} ${PERIOD}\\b`) || has(`\\b${PERIOD}\\b.*\\b(?:started|began|nagsimula|dumating|nung|noong)\\b`);
  if (aboutStart && today) {
    const weeks = span(said, `\\bSPAN (?:ago|na ang nakalipas|na ang nakaraan)\\b`);
    const date = dateIn(said, today) ?? (weeks ? new Date(parseDate(today).getTime() - weeks.days * 86_400_000).toISOString().slice(0, 10) : null);
    if (date) return { what: 'last_start', date, days: diffDays(parseDate(date), parseDate(today)), asksNext: /\b(next|susunod|kailan|kelan|when|expect\w*)\b/.test(said) };
  }

  const early = has(`\\b${PERIOD}\\b|\\b(?:dinatnan|niregla)\\b`) && span(said, `\\bSPAN(?: \\w+){0,2} (?:early|earlier|napaaga|maaga|advance)\\b|\\b(?:early|napaaga|maaga|nauna|advance|umaga)(?: \\w+){0,4} SPAN\\b`);
  if (early) return { what: 'early', count: early.count, unit: early.unit };

  if (/\bcycles?\b/.test(said) && !/\b(to|or|hanggang|until|before|average|between) \d/.test(said) && !/\bday \d|\d (to|or|hanggang) \d|\bcycle day\b/.test(said)) {
    const cycle = span(said, `\\bSPAN(?: \\w+){0,4} cycles?\\b|\\bcycles?(?: \\w+){0,4} SPAN\\b(?! (?:ago|late|before|left))`);
    if (cycle?.unit === 'day' && cycle.days >= 10 && cycle.days <= 120) return { what: 'cycle', days: cycle.days, age: ageIn(said) };
  }

  const apart = has(`\\b(?:${PERIOD}|nireregla|dinadatnan)\\b`) && !/\b(pads?|napkins?|tampons?|pills?|medicine|gamot|change|palit)\b/.test(said) ? span(said, `\\b(?:every|kada|tuwing) SPAN\\b|\\bSPAN (?:apart|ang pagitan)\\b`) : null;
  if (apart && apart.unit !== 'month' && apart.days >= 10 && apart.days <= 120) return { what: 'cycle', days: apart.days, age };

  if (OTHER_GAP.test(said)) return null;
  const BLEEDS = `(?:${PERIOD}|bleeding|bled|dinudugo|dinugo|nireregla|niregla|nagdurugo|may dugo)`;
  // "Exam ko in 2 weeks at may regla ako": that span is not how long the bleeding lasted
  if (has(`\\b${BLEEDS}\\b`) && !has(`\\b(?:in|next|loob ng) ${SPAN}\\b`) && !/\b(ago|before|bago|after|pagkatapos|early|cycle|cramps?|spotting|left|away|headache|every|should|dapat|ilang|implant|depo|iud|injection|birth|panganak)\b/.test(said)) {
    const b = span(said, `\\b(?:for|lasts?|lasted|lasting|umabot|umaabot|tumagal|tumatagal)(?: \\w+){0,3} SPAN\\b|\\bSPAN(?: \\w+){0,4} ${BLEEDS}\\b|\\b${BLEEDS}(?: \\w+){0,4} SPAN\\b`);
    if (b && b.unit !== 'month' && b.days >= 3 && b.days <= 60) return { what: 'bleeding', days: b.days, soFar: /\b(na|already|still|been|pa rin)\b/.test(said) };
  }
  return null;
}

/** The library topic each answer draws on, which is also named under it. */
export function topicOf(s: Said): string {
  switch (s.what) {
    case 'late': return s.test === 'negative' ? 'missed-period-test' : 'missed-period';
    case 'last_start': return s.asksNext && s.days <= 35 ? 'cycle-length' : s.days > 35 ? 'missed-period' : 'cycle-length';
    case 'bleeding': return s.days > 7 ? 'heavy-bleeding' : 'normal-cycle';
    case 'hourly_pads': return 'heavy-bleeding';
    case 'cycle': return 'cycle-length';
    case 'early': return 'irregular-periods';
    case 'unprotected': return 'emergency-contraception';
    case 'positive_test': return 'missed-period-test';
    case 'tampon': return 'tss';
    case 'cramps': return 'cramps';
    case 'no_first_period': return 'first-period';
    case 'uneven': return s.age < 18 ? 'teen-cycles' : 'perimenopause';
  }
}

/** Whether the reply used the person's own estimate as well. */
export const usesEstimate = (s: Said, v: CycleView | null | undefined): boolean => s.what === 'late' && !s.gap && !!v?.next;

// ---------- Saying it ----------
const SEEN = { en: 'a doctor, midwife or health centre', fil: 'doktor, midwife o health center' };
const shift = (iso: string, days: number) => new Date(parseDate(iso).getTime() + days * 86_400_000).toISOString().slice(0, 10);
const FIL_MONTHS = ['Enero', 'Pebrero', 'Marso', 'Abril', 'Mayo', 'Hunyo', 'Hulyo', 'Agosto', 'Setyembre', 'Oktubre', 'Nobyembre', 'Disyembre'];
const dayName = (iso: string, fil: boolean) => (fil ? `${FIL_MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8))}`
  : parseDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' }));
const FIL_UNIT: Record<Unit, string> = { day: 'araw', week: 'linggo', month: 'buwan' };
const howLong = (n: number, unit: Unit, fil: boolean) => (fil ? `${n} ${FIL_UNIT[unit]}` : `${n} ${unit}${n === 1 ? '' : 's'}`);

const SAME_DAY = {
  en: 'Get help the same day if you have strong pain low in your belly, especially on one side, or if you feel faint.',
  fil: 'Magpatingin sa araw ding iyon kung matindi ang sakit sa ibabang tiyan, lalo na sa isang gilid, o kung parang hihimatayin ka.',
};
const REASONS = {
  en: 'Stress, illness, travel, poor sleep, and changes in weight or exercise can all delay a period.',
  fil: 'Puwedeng maka-delay ng regla ang stress, sakit, biyahe, puyat, at pagbabago ng timbang o ehersisyo.',
};

/** What the person's own records say about being late, when there is an estimate to compare with. */
function besideRecords(v: CycleView | null | undefined, fil: boolean): string {
  if (!v?.next) return '';
  const { from, to } = v.next, [a, b] = [dayName(from, fil), dayName(to, fil)];
  if (v.today > to) return fil ? `Tugma iyan sa tala mo: tinantiya ng SikLo ang regla mo sa pagitan ng ${a} at ${b}.` : `Your records agree: SikLo estimated your period between ${a} and ${b}.`;
  return fil
    ? `Sa mga petsang naka-save dito, nasa pagitan ng ${a} at ${b} ang tantiya ng SikLo, kaya baka may petsang kulang o mali sa Profile.`
    : `From the dates saved here, SikLo's estimate is between ${a} and ${b}, so a date may be missing or wrong in Profile.`;
}

function late(s: Extract<Said, { what: 'late' }>, v: CycleView | null | undefined, fil: boolean): string {
  const t = howLong(s.count, s.unit, fil);
  const long = s.days >= 84;
  const out: string[] = [];
  if (!s.count) out.push(fil ? 'Puwedeng maka-late o magpatigil ng regla ang pills, kahit iniinom mo ito nang tama.' : 'Pills can make a period late or stop it, even when they are taken the right way.');
  else if (s.gap) out.push(fil ? `Ayon sa sinabi mo, mga ${t} ka nang walang regla.` : `From what you said, it has been about ${t} without a period.`);
  else out.push(fil ? `Ayon sa sinabi mo, mga ${t} nang late ang regla mo.` : `From what you said, your period is about ${t} late.`);
  if (!s.gap) out.push(besideRecords(v, fil));
  if (s.gap && s.days <= 35) out.push(fil ? 'Sa adults, karaniwang 21 hanggang 35 araw ang pagitan ng simula ng bawat regla, kaya puwedeng pasok pa iyan sa karaniwan.' : 'In adults, 21 to 35 days from the start of one period to the next is typical, so that can still be ordinary.');
  else if (s.count && s.days <= 7) out.push(fil ? 'Karaniwan ang ma-late nang ilang araw.' : 'A few days either way is common.');

  if (s.noSex) out.push(fil ? 'Kung walang nangyaring puwedeng humantong sa pagbubuntis, ibang dahilan ang mas malamang.' : 'If nothing has happened that could lead to pregnancy, another reason is more likely.');
  else if (s.test === 'negative') {
    out.push(fil
      ? 'Puwedeng maging negative ang test kung masyadong maaga. Kung posibleng buntis ka, ulitin ito pagkalipas ng ilang araw. Mas maaasahan ito kapag hindi bababa sa 3 linggo na mula noong huli kang nakipagtalik nang walang proteksiyon.'
      : 'A test can be negative if it was done too early. If pregnancy is possible, test again after a few days. It is most reliable at least 3 weeks after the last time you had sex without protection.');
  } else if (!s.gap || s.days > 35) {
    out.push(fil
      ? 'Kung may posibilidad na buntis ka, magandang mag-pregnancy test na ngayon. Maaasahan ito mula sa unang araw na hindi dumating ang regla. Kung negative at wala pa ring regla pagkalipas ng ilang araw, ulitin ang test.'
      : 'If there is any chance of pregnancy, now is a good time to take a test. It works from the first day of a missed period. If it is negative and your period still has not come after a few days, test again.');
  }
  out.push(REASONS[fil ? 'fil' : 'en']);
  if (s.hormonal && s.count) out.push(fil ? 'Ang pills, injectable, implant at hormonal IUD ay puwede ring magpagaan, magpa-delay o magpatigil ng regla, pati ang pagtigil sa mga ito.' : 'Pills, injections, implants and hormonal IUDs can also make periods lighter, later or stop, and so can coming off them.');
  if (s.age !== null && s.age < 18) out.push(fil ? 'Sa unang ilang taon ng pagreregla, karaniwan ang hindi regular na pagitan.' : 'In the first few years of having periods, uneven gaps are common.');
  if (s.age !== null && s.age >= 45 && s.days >= 360) out.push(fil ? 'Sa edad mo, ang isang taon na walang regla ay madalas menopause. Kung duguin ka pagkatapos niyon, kahit kaunti, magpatingin agad.' : 'At your age, a year without a period is often menopause. If you bleed after that, even a little, have it checked soon.');
  else if (s.age !== null && s.age >= 45) out.push(fil ? 'Sa edad mo, puwede ring magsimulang magkalayo ang regla habang papalapit ang menopause.' : 'At your age, periods can also start to space out as menopause gets closer.');

  if (long) out.push(fil ? `Kapag tatlong buwan o higit nang walang regla, magandang magpatingin na sa ${SEEN.fil}, kahit maayos ang pakiramdam mo at kahit negative ang test.` : `Three months or more without a period is worth seeing ${SEEN.en} about now, even if you feel well and a test is negative.`);
  else if (s.test === 'negative') out.push(fil ? `Kung negative pa rin ang ikalawang test at wala pa ring regla, magpatingin sa ${SEEN.fil}.` : `If a second test is negative and your period still has not come, see ${SEEN.en}.`);
  else out.push(fil ? `Magpatingin sa ${SEEN.fil} kung umabot ito ng tatlong buwan, kung madalas mangyari, o kung nag-aalala ka.` : `See ${SEEN.en} if it reaches three months, if it keeps happening, or if you are worried.`);
  if (!s.noSex) out.push(SAME_DAY[fil ? 'fil' : 'en']);
  return out.filter(Boolean).join(' ');
}

function lastStart(s: Extract<Said, { what: 'last_start' }>, today: string, fil: boolean): string {
  const on = dayName(s.date, fil);
  const lead = s.days === 0
    ? (fil ? `Ngayong araw, ${on}, nagsimula ang huling regla mo.` : `Your last period started today, ${on}.`)
    : (fil ? `Kung nagsimula ang huling regla mo noong ${on}, ${s.days} araw na iyon ngayon.` : `If your last period started on ${on}, that was ${howLong(s.days, 'day', false)} ago.`);
  const save = fil ? 'Idagdag mo ang petsang iyan sa Profile, sa “Add or edit dates”, para magamit ng SikLo sa pagtantiya.' : 'Add that date in Profile, under “Add or edit dates”, so SikLo can use it for your estimates.';
  const from = shift(s.date, 21), to = shift(s.date, 35);
  if (today <= to) {
    return fil
      ? `${lead} Sa adults, karaniwang 21 hanggang 35 araw ang pagitan, kaya puwedeng dumating ang susunod sa pagitan ng ${dayName(from, true)} at ${dayName(to, true)}. Malawak iyan dahil karaniwang bilang lang ang batayan, hindi ang sarili mong cycle. ${save}`
      : `${lead} In adults, 21 to 35 days between starts is typical, so the next one could come between ${dayName(from, false)} and ${dayName(to, false)}. That is wide because it uses typical numbers, not your own cycles. ${save}`;
  }
  const seen = s.days >= 84
    ? (fil ? `Tatlong buwan na o halos ganoon, kaya magandang magpatingin sa ${SEEN.fil}.` : `That is about three months or more, so it is worth seeing ${SEEN.en}.`)
    : (fil ? `Magpatingin sa ${SEEN.fil} kung umabot ito ng tatlong buwan o kung nag-aalala ka.` : `See ${SEEN.en} if it reaches three months, or if you are worried.`);
  return fil
    ? `${lead} Lampas na iyan sa karaniwang 21 hanggang 35 araw. Kung posibleng buntis ka, magandang mag-pregnancy test na ngayon. ${REASONS.fil} ${seen} Kung may dumating na regla pagkatapos niyon, ${save.charAt(0).toLowerCase()}${save.slice(1)}`
    : `${lead} That is past the typical 21 to 35 days. If there is any chance of pregnancy, now is a good time to take a test. ${REASONS.en} ${seen} If you have had a period since then, add its date in Profile, under “Add or edit dates”.`;
}

function bleeding(s: Extract<Said, { what: 'bleeding' }>, fil: boolean): string {
  if (s.days <= 7) {
    return fil
      ? `Pasok sa karaniwan ang ${s.days} araw. Madalas tumagal ang regla nang dalawa hanggang pitong araw, at puwedeng mag-iba nang kaunti bawat buwan. Magpatingin kung lumampas ito sa 7 araw, kung napupuno ang napkin sa loob ng isa hanggang dalawang oras, o kung malaki ang pagbabago sa dati mo.`
      : `${s.days} days is within the usual range. Periods often last two to seven days, and yours can vary a little from month to month. See a healthcare professional if it goes past 7 days, if you fill a pad every one to two hours, or if it is a big change for you.`;
  }
  return fil
    ? `Mas mahaba sa karaniwan ang ${s.days} araw. Madalas tumagal ang regla nang dalawa hanggang pitong araw, kaya magandang magpatingin sa ${SEEN.fil}${s.soFar ? ' ngayong linggo, kahit mahina na ang dugo' : ', lalo na kung nauulit'}. Karaniwan ito at nagagamot. Itala ang petsa ng simula, kung gaano kalakas, at kung may buo-buong dugo. Kung posibleng buntis ka, mag-pregnancy test muna at sabihin ito sa kanila. Magpagamot agad kung napupuno ang napkin kada oras sa loob ng ilang oras, o kung nahihilo, nanghihina o parang hihimatayin ka.`
    : `${s.days} days is longer than usual. Periods often last two to seven days, so it is worth seeing ${SEEN.en}${s.soFar ? ' this week, even if the bleeding is light by now' : ', especially if it keeps happening'}. This is common and treatable. Note the day it started, how heavy it is, and any clots. If you could be pregnant, take a test first and tell them. Get medical help straight away if you fill a pad every hour for several hours, or if you feel dizzy, very weak or faint.`;
}

function cycle(s: Extract<Said, { what: 'cycle' }>, fil: boolean): string {
  const teen = s.age !== null && s.age < 18;
  const top = teen ? 45 : 35;
  const typical = fil ? (teen ? 'Sa unang ilang taon ng pagreregla, puwedeng normal ang 21 hanggang 45 araw.' : 'Sa adults, karaniwan ang 21 hanggang 35 araw.')
    : (teen ? 'In the first few years of having periods, 21 to 45 days can be normal.' : 'For adults, 21 to 35 days is typical.');
  if (s.days >= 21 && s.days <= top) {
    return fil ? `Pasok sa karaniwan ang ${s.days} araw na cycle. ${typical} Mas mahalaga kung ano ang karaniwan sa iyo, at normal ang pagbabagong ilang araw.` : `A ${s.days}-day cycle is within the usual range. ${typical} What is usual for you matters more than the exact number, and a few days of change is normal.`;
  }
  const long = s.days > top;
  const teenNote = !teen && long && s.days <= 45 ? (fil ? ' Kung ilang taon ka pa lang nireregla, puwedeng normal ang hanggang 45 araw.' : ' If you have only had periods for a few years, up to 45 days can be normal.') : '';
  return fil
    ? `Mas ${long ? 'mahaba' : 'maikli'} sa karaniwan ang ${s.days} araw na cycle. ${typical}${teenNote} Karaniwan ang isang naiibang cycle. Kung ganito ang karamihan ng cycle mo, magandang magpatingin sa ${SEEN.fil} at dalhin ang mga petsa.${long ? ' Kung mas matagal ito kaysa dati at posibleng buntis ka, mag-pregnancy test.' : ''}`
    : `A ${s.days}-day cycle is ${long ? 'longer' : 'shorter'} than usual. ${typical}${teenNote} One different cycle is common. If most of yours are like this, it is worth seeing ${SEEN.en} and bringing your dates.${long ? ' If this one is longer than your usual and pregnancy is possible, take a test.' : ''}`;
}

function unprotected(s: Extract<Said, { what: 'unprotected' }>, fil: boolean): string {
  const lateNote = !s.late ? '' : fil ? ' Dahil late na rin ang regla mo, mag-pregnancy test ka na rin ngayon at sabihin ang resulta sa kanila.' : ' As your period is already late, take a pregnancy test now too, and tell them the result.';
  const testLater = s.late ? '' : fil ? ' Mag-pregnancy test kung hindi dumating ang regla mo, o pagkalipas ng 3 linggo mula noong nakipagtalik ka.' : ' Take a pregnancy test if your period does not come, or 3 weeks after you had sex.';
  const sti = fil ? ' Puwede ka ring magtanong tungkol sa testing para sa sexually transmitted infections.' : ' You can also ask about testing for sexually transmitted infections.';
  if (s.days <= 5) {
    return fil
      ? `May oras pa, pero mahalagang kumilos agad. Nababawasan ng emergency contraception ang posibilidad na mabuntis hanggang 5 araw pagkatapos ng pagtatalik, at mas mabisa kapag mas maaga. Pumunta sa doktor, ospital o family planning clinic ${s.days >= 4 ? 'ngayon mismo' : 'ngayong araw kung kaya'}. Sa Pilipinas, hindi rehistrado ang pills na para lang dito, kaya baka hindi makatulong ang botika.${lateNote}${testLater}${sti}`
      : `There is still time, but it matters to act soon. Emergency contraception can lower the chance of pregnancy up to 5 days after sex, and it works better the sooner it is used. See a doctor, hospital or family planning clinic ${s.days >= 4 ? 'right now' : 'today if you can'}. In the Philippines, pills made only for this are not registered, so a pharmacy may not be able to help.${lateNote}${testLater}${sti}`;
  }
  return fil
    ? `Lampas na sa 5 araw kung kailan gumagana ang emergency contraception.${s.late ? lateNote : ' Ang susunod na hakbang ay pregnancy test kung hindi dumating ang regla mo, o pagkalipas ng 3 linggo mula noong nakipagtalik ka.'} Matutulungan ka rin ng ${SEEN.fil} sa contraception mula ngayon.${sti}`
    : `That is past the 5 days when emergency contraception works.${s.late ? lateNote : ' The next step is a pregnancy test if your period does not come, or 3 weeks after you had sex.'} ${SEEN.en.charAt(0).toUpperCase()}${SEEN.en.slice(1)} can also help with contraception from here.${sti}`;
}

/** The reply to a detail, in English or Filipino. */
/** What to do, why it happens, and when to get help each start a paragraph, so a long reply can be skimmed. */
const PARTS = [REASONS.en, REASONS.fil, SAME_DAY.en, SAME_DAY.fil, 'If there is any chance of pregnancy, now', 'Kung may posibilidad na buntis ka, magandang', 'Get medical help straight away', 'Magpagamot agad', 'Go to a hospital straight away', 'Pumunta agad sa ospital', 'Get help the same day if the pain',
  'Magpatingin sa araw ding iyon kung matindi o', 'Most of the time nothing bad', 'Madalas walang nangyayaring masama', 'See a doctor, hospital or family planning', 'Pumunta sa doktor, ospital o family planning', 'You can also ask about testing', 'Puwede ka ring magtanong tungkol sa testing', 'Add that date in Profile', 'Idagdag mo ang petsang iyan'];
const inParts = (text: string) => PARTS.reduce((t, start) => t.replace(` ${start}`, `\n\n${start}`), text);

export function sayDetail(s: Said, view: CycleView | null | undefined, today: string, lang: 'en' | 'fil'): string {
  return inParts(wording(s, view, today, lang));
}
function wording(s: Said, view: CycleView | null | undefined, today: string, lang: 'en' | 'fil'): string {
  const fil = lang === 'fil';
  switch (s.what) {
    case 'late': return late(s, view, fil);
    case 'last_start': return lastStart(s, today, fil);
    case 'bleeding': return bleeding(s, fil);
    case 'cycle': return cycle(s, fil);
    case 'unprotected': return unprotected(s, fil);
    case 'early': {
      const t = howLong(s.count, s.unit, fil);
      return fil
        ? `Ayon sa sinabi mo, napaaga ng mga ${t} ang regla mo. Karaniwan ang isang mas maagang regla, at puwedeng dahil sa stress, sakit, biyahe o pagbabago ng contraception. Kung mas mahina ito kaysa dati, baka spotting ito at hindi regla. Kung posibleng buntis ka, mag-pregnancy test. Magpatingin sa ${SEEN.fil} kung madalas na wala pang 21 araw ang pagitan ng regla mo, o kung dinudugo ka sa pagitan ng mga regla.`
        : `From what you said, your period came about ${t} early. One early period is common, and stress, illness, travel or a change in contraception can do it. If it is lighter than usual, it may be spotting rather than a period. If you could be pregnant, take a test. See ${SEEN.en} if your periods are often less than 21 days apart, or if you bleed between them.`;
    }
    case 'no_first_period':
      if (s.age >= 15) return fil
        ? `Karamihan ay nagkakaroon ng unang regla sa pagitan ng 10 at 15 taong gulang. Dahil ${s.age} ka na, magandang magpatingin sa ${SEEN.fil} para malaman kung bakit wala pa. Madalas simple o namamana ang dahilan, at mas madaling matulungan kapag maaga. Kung posibleng buntis ka, sabihin din iyon, dahil puwedeng mabuntis bago pa ang unang regla. Puwede kang magpasama sa taong pinagkakatiwalaan mo.`
        : `Most people get their first period between about ages 10 and 15. At ${s.age}, it is worth seeing ${SEEN.en} to find out why it has not started. The reason is often simple or runs in the family, and it is easier to help early. If pregnancy is possible, tell them that too, because it can happen before a first period. You can bring someone you trust.`;
      return fil
        ? `Normal pa iyan sa edad na ${s.age}. Karamihan ay nagkakaroon ng unang regla sa pagitan ng 10 at 15 taong gulang, madalas mga dalawang taon pagkatapos magsimulang lumaki ang dibdib. Magandang magtabi ng napkin sa bag. Magpatingin kung wala pa ring regla sa edad na 15, o kung wala pang anumang senyales ng pagdadalaga sa edad na 13.`
        : `That is still normal at ${s.age}. Most people get their first period between about ages 10 and 15, often around two years after breasts start to develop. Keeping a pad in your bag helps. See a healthcare professional if it has not started by 15, or if there are no signs of puberty by 13.`;
    case 'uneven':
      if (s.age < 18) return fil
        ? `Sa edad na ${s.age}, karaniwan ang hindi regular na regla, lalo na sa unang ilang taon. Puwedeng normal ang 21 hanggang 45 araw na pagitan. Magpatingin kung mahigit tatlong buwan nang walang regla, kung lampas 7 araw ang pagdurugo, kung napupuno ang napkin sa loob ng isa hanggang dalawang oras, o kung hindi ka makapasok sa school dahil sa sakit.`
        : `At ${s.age}, uneven periods are common, especially in the first few years. Gaps of 21 to 45 days can be normal. See a healthcare professional if you go more than three months without a period, bleed for more than 7 days, fill a pad every one to two hours, or miss school because of pain.`;
      return fil
        ? `Sa edad na ${s.age}, puwedeng magsimulang magbago ang pagitan, tagal at lakas ng regla habang papalapit ang menopause. Hindi ko masasabi kung iyon ang dahilan. Puwede ka pa ring mabuntis sa panahong ito. Magpatingin sa ${SEEN.fil} kung mas malakas o mas matagal ang regla kaysa dati, kung wala pang 21 araw ang pagitan, kung dinudugo ka sa pagitan ng regla o pagkatapos makipagtalik, o kung may pagdurugo pagkalipas ng 12 buwang walang regla.`
        : `At ${s.age}, the gap, length and heaviness of periods can start to change as menopause gets closer. I cannot tell you whether that is the reason. Pregnancy is still possible at this stage. See ${SEEN.en} if your periods get heavier or longer than before, come less than 21 days apart, if you bleed between periods or after sex, or if you bleed after 12 months without a period.`;
    case 'tampon': return fil
      ? `Alisin mo na ang tampon ngayon, dahil hanggang 8 oras lang dapat ito at ${s.hours} oras na ang nabanggit mo. Maghugas muna ng kamay, magrelaks, at hilahin nang marahan ang tali. Kung hindi mo ito maalis o hindi mo makita ang tali, pumunta sa clinic o ospital ngayong araw para matulungan ka. Madalas walang nangyayaring masama, pero pumunta agad sa emergency room kung may mataas na lagnat, rashes, pagsusuka, pagtatae, pagkahilo o biglang masama ang pakiramdam mo. Sabihin mong gumamit ka ng tampon.`
      : `Take the tampon out now, because 8 hours is the longest it should stay in and you said ${s.hours} hours. Wash your hands, try to relax, and pull the string gently. If you cannot get it out or cannot find the string, go to a clinic or hospital today so they can help. Most of the time nothing bad happens, but go to an emergency room straight away if you have a high fever, a rash, vomiting, diarrhoea, dizziness, or suddenly feel very unwell. Tell them you used a tampon.`;
    case 'cramps': return fil
      ? `Mas matagal sa karaniwan ang ${s.days} araw na sakit ng puson. Madalas nawawala ang cramps pagkalipas ng isa hanggang tatlong araw, kaya magandang magpatingin sa ${SEEN.fil}, lalo na kung wala kang regla ngayon o kung nauulit ito. Habang naghihintay, makakatulong sa marami ang mainit na compress, marahang paggalaw at pahinga. Kung posibleng buntis ka, mag-pregnancy test. Magpatingin sa araw ding iyon kung matindi o lumalala ang sakit, kung nasa isang gilid lang, kung may lagnat, o kung parang hihimatayin ka.`
      : `${s.days} days of cramps is longer than usual. They often ease after one to three days, so it is worth seeing ${SEEN.en}, especially if you are not on your period or it keeps happening. In the meantime, heat, gentle movement and rest help many people. If you could be pregnant, take a test. Get help the same day if the pain is strong or getting worse, is only on one side, comes with a fever, or if you feel faint.`;
    case 'hourly_pads': return fil
      ? 'Kung kada oras kang nagpapalit dahil puno na ang napkin o tampon, malakas na pagdurugo iyan. Kung ilang oras na itong ganito, o kung nahihilo, nanghihina o parang hihimatayin ka, pumunta na sa emergency room o tumawag sa 911. Kung tumigil o humina na, magpatingin pa rin sa lalong madaling panahon, dahil puwedeng magpababa ng iron ang malakas na regla at nagagamot ito. Kung nagpapalit ka lang para maging presko kahit hindi puno, ayos lang iyon.'
      : 'If you change every hour because the pad or tampon is full, that is heavy bleeding. If it has been like this for a few hours, or you feel dizzy, very weak or faint, go to an emergency room or call 911 now. If it has slowed down, still see a healthcare professional soon, because heavy periods can lower your iron and can be treated. If you only change to feel fresh and the pad is not full, that is fine.';
    case 'positive_test': return fil
      ? `Halos laging tama ang positive na pregnancy test, kahit malabo ang linya. Ayos lang ang anumang nararamdaman mo ngayon. Magpatingin sa ${SEEN.fil} sa lalong madaling panahon para makumpirma ito at mapag-usapan ang susunod na hakbang. Kung may iniinom kang gamot, itanong muna sa kanila bago magpatuloy o tumigil. Pumunta agad sa ospital kung dinudugo ka, kung matindi ang sakit ng tiyan lalo na sa isang gilid, kung masakit ang dulo ng balikat, o kung parang hihimatayin ka.`
      : `A positive pregnancy test is almost always right, even if the line is faint. Whatever you are feeling about it is okay. See ${SEEN.en} soon to confirm it and talk through what comes next. If you take any medicine, ask them before you carry on or stop. Go to a hospital straight away if you are bleeding, have strong belly pain, especially on one side, have pain at the tip of your shoulder, or feel faint.`;
  }
}
