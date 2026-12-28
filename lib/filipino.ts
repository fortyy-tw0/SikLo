/**
 * SikLo's answers in Filipino, for a question asked in Filipino or Taglish.
 *
 * lib/assistant.ts works out every answer in English first: the safety check, the
 * topic, the look-up in her records. This file says the same answer in Filipino. It
 * decides nothing: the same reply, the same numbers and the same urgency, in the words
 * the question was asked in. The library's own Filipino text is in backend/filipino.md.
 *
 * Symptom names and month names stay as the app shows them ("cramps", "November 20"),
 * so they match what was tapped. Checked in filipino.test.ts.
 */
import type { About, Answer, AnswerContext, Basis } from './assistant';
import { sayDetail } from './details';
import { diffDays, parseDate } from './cycle';
import { averageCycle, averagePeriod, dateOfDay, TYPICAL_CYCLE, variation, type CycleView, type Phase } from './cycleView';
import {
  completeCycles, cycleRecords, cycleSummary, rangeIn, regularity, summariseRange, symptomHistory,
  type RangeSummary, type Tally, type Window,
} from './history';
import type { AppHelp, OffTopic, Personal, Social, Subject } from './intents';
import { FILIPINO } from './library/filipino';
import { relevantPatterns, type Pattern } from './memory';
import { hotlineLines, type SafetyKind } from './safety';

// ---------- Which language was used ----------
/** Little words that only Filipino uses. "May" and "at" are left out because English has them too. */
const FIL = new Set(('ang ng mga ba ko ako akong kong ka mo ikaw siya niya kami namin natin tayo sila nila yung ung iyong yun yan ito iyan iyon '
  + 'na nang nga naman po opo rin din lang pa pag kapag tuwing kung kasi dahil para sa ay hindi di wala walang meron mayroon '
  + 'ano anong bakit kailan paano pano saan sino ilan ilang alin gaano kaya yata daw raw talaga sana dapat pwede puwede pwedeng '
  + 'puwedeng gusto ayaw ayoko kailangan pagkatapos bago habang sobra sobrang napaka masyado palagi lagi madalas minsan ngayon '
  + 'bukas kahapon noong nung kumusta kamusta salamat magandang paalam ingat').split(' '));
/** Filipino words an English sentence may borrow: "is my regla late" is still English. */
const BORROWED = /^(regla\w*|mens|puson|dalaw|dinadalaw|dinadatnan|dinatnan|nireregla|niregla|dinudugo|dinugo|(na|ma|su|suma|nana)?sakit|masakit|sumasakit|nahihilo|nahilo|nasusuka|pagod|buntis|mabuntis|mabubuntis|kabag|tagihawat|lagnat|makati|nangangati|mabaho|dugo|pagdurugo|likod|ulo|tiyan|hilo|sipon|ubo|gamot|tulog|malungkot|naiiyak|pamahiin|sige|oo)$/;
const ENGLISH = new Set(('the a an is are am was were do does did i my me you your it to of in on for and or be can what why how when '
  + 'where who which should would could will if this that these have has had get got with from about not no so but after before during while').split(' '));

/** 'fil' or 'en', or null when a message is too short to tell ("cramps", "PCOS?"). */
export function languageOf(text: string): 'fil' | 'en' | null {
  const words = text.toLowerCase().replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/).filter(Boolean);
  const fil = words.filter((w) => FIL.has(w) || BORROWED.test(w)).length;
  const english = words.filter((w) => ENGLISH.has(w)).length;
  if (!fil && !english) return null;
  return fil >= english && fil > 0 ? 'fil' : 'en';
}

// ---------- Suggested questions ----------
/** Each suggestion the app makes, in Filipino. Tapping one asks the English question on the left. */
export const QUESTIONS: Readonly<Record<string, string>> = {
  'Can you compare my last two cycles?': 'Puwede mo bang ikumpara ang huling dalawang cycle ko?',
  'How accurate is this estimate?': 'Gaano katumpak ang tantiyang ito?',
  'How can I sleep better?': 'Paano ako makakatulog nang maayos?',
  'How do I delete my data?': 'Paano ko buburahin ang data ko?',
  'How do I log a symptom?': 'Paano mag-log ng sintomas?',
  'How do I prepare for a check-up?': 'Paano maghanda para sa check-up?',
  'How does SikLo estimate dates?': 'Paano tinatantiya ng SikLo ang mga petsa?',
  'How long do my periods last?': 'Gaano katagal ang regla ko?',
  'How long do periods usually last?': 'Gaano katagal karaniwang tumatagal ang regla?',
  'How often do I get cramps?': 'Gaano kadalas sumakit ang puson ko?',
  'Is my cycle regular?': 'Regular ba ang cycle ko?',
  'Is my data encrypted?': 'Encrypted ba ang data ko?',
  'What are early signs of pregnancy?': 'Ano ang mga unang senyales ng pagbubuntis?',
  'What are signs of ovulation?': 'Ano ang mga senyales ng ovulation?',
  'What are the phases of a cycle?': 'Ano ang mga phase ng cycle?',
  'What can this app do?': 'Ano ang kaya ng app na ito?',
  'What counts as a regular cycle?': 'Ano ang masasabing regular na cycle?',
  'What helps with cramps?': 'Ano ang nakakatulong sa sakit ng puson?',
  'What is PCOS?': 'Ano ang PCOS?',
  'What is PMS?': 'Ano ang PMS?',
  'What is a normal cycle length?': 'Ano ang normal na haba ng cycle?',
  'What is ovulation?': 'Ano ang ovulation?',
  'What makes cycles irregular?': 'Bakit nagiging irregular ang cycle?',
  'What patterns have you noticed?': 'Ano ang mga pattern na napansin mo?',
  'What phase am I in?': 'Nasa anong phase na ako?',
  'What should I log?': 'Ano ang dapat kong i-log?',
  'What signs need urgent care?': 'Anong mga senyales ang kailangang ipagamot agad?',
  'What symptoms did I have last month?': 'Ano ang mga sintomas ko noong nakaraang buwan?',
  'When am I most fertile?': 'Kailan ako pinaka-fertile?',
  'When is my next period?': 'Kailan ang susunod kong regla?',
  'When should I see a doctor?': 'Kailan ako dapat magpatingin sa doktor?',
  'When should I take a pregnancy test?': 'Kailan ako dapat mag-pregnancy test?',
  'Who can see my data?': 'Sino ang makakakita ng data ko?',
  'Why am I feeling emotional?': 'Bakit ako emosyonal?',
  'Why do I get cramps?': 'Bakit sumasakit ang puson ko?',
  'Why do periods come late?': 'Bakit nade-delay ang regla?',
  'Why is my period late?': 'Bakit late ang regla ko?',
};
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ASKED = new Map(Object.entries(QUESTIONS).map(([en, fil]) => [plain(fil), en]));
/** The English question behind a Filipino suggestion, or null for anything typed freely. */
export const suggestionBehind = (question: string): string | null => ASKED.get(plain(question)) ?? null;

// ---------- Labels around an answer ----------
export const BASIS_FIL: Record<Basis, string> = {
  records: 'Mula sa mga tala mo', estimate: 'Tantiya', library: 'Pangkalahatang impormasyon', app: 'Tungkol sa SikLo',
};
export const SOURCE_LABEL_FIL = 'Isinulat ng SikLo team, hindi pa nasusuri ng propesyonal sa kalusugan.';
export const OWN_LOGS_FIL = 'Mula sa sarili mong tala';

// ---------- Wording helpers ----------
const fmt = (iso: string) => parseDate(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });
const listOf = (xs: readonly string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} at ${xs.at(-1)}`);
const days = (n: number) => `${n} araw`;
/** "5 cycle", "5 kumpletong cycle" */
const cycles = (n: number, what = '') => `${n} ${what}cycle`;
function dates(on: readonly string[]): string {
  const shown = on.slice(0, 5);
  const parts = shown.map((d, i) => (i > 0 && d.slice(0, 7) === shown[i - 1].slice(0, 7) ? String(Number(d.slice(8))) : fmt(d)));
  return on.length > shown.length ? `${parts.join(', ')} at ${on.length - shown.length} pa` : listOf(parts);
}
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const GAP = 'Ibig sabihin lang nito ay walang na-log, hindi na walang nangyari.';
const NO_DATES = 'Wala pang nakatalang petsa ng regla mo sa device na ito, kaya hindi ko pa masasagot iyan tungkol sa iyo. Puwede kang magdagdag sa Profile, sa “Add or edit dates”.';
const WINDOW: Record<Window, string> = {
  period: 'habang may regla ka', 'after-period': 'sa mga araw pagkatapos ng regla mo',
  'mid-cycle': 'sa bandang gitna ng cycle mo', 'before-period': 'sa mga araw bago ang regla mo',
};
const LATE_REASONS =
  'Kabilang sa mga karaniwang dahilan ng late na regla ang stress, sakit, biyahe, puyat, pagbabago ng timbang o ehersisyo, at pagsisimula o pagtigil ng ' +
  'hormonal contraception. Posible rin ang pagbubuntis kung nakipagtalik ka nang puwedeng humantong doon, at test lang ang makakapagsabi. ' +
  'Kung tatlong buwan o higit nang walang regla, magandang magpa-check-up.';
const TEST_ONLY = 'Kung may posibilidad na buntis ka, test lang ang makakapagsabi.';

// ---------- Safety ----------
export const FIXED_FIL: Record<SafetyKind, string> = {
  self_harm:
    'Salamat at sinabi mo sa akin, at nalulungkot akong pinagdadaanan mo ito ngayon. Karapat-dapat kang samahan at tulungan ng totoong tao. ' +
    'Lumapit ka sana sa taong pinagkakatiwalaan mo, o tumawag sa isa sa mga libre at kompidensiyal na linyang ito:\n' +
    `${hotlineLines('o')}\n` +
    'Kung nasa panganib ka ngayon, tumawag sa 911. Nandito lang ako kung gusto mo pang magkuwento.',
  emergency:
    'Mukhang seryoso iyan. Magpagamot ka na ngayon: pumunta sa pinakamalapit na clinic o emergency room, o tumawag sa 911. ' +
    'Kung kaya mo, magpasama ka sa taong malapit sa iyo.',
  assault:
    'Ikinalulungkot kong nangyari ito sa iyo. Hindi mo ito kasalanan, at hindi mo kailangang harapin ito nang mag-isa. Kung nasa panganib ka, ' +
    'tumawag sa 911 ngayon. Maaalagaan ka ng ospital, at may mga gamutang pinakamabisa sa loob ng unang 72 oras, kaya makakatulong ang pagpunta agad ' +
    'kahit hindi ka pa sigurado kung magre-report ka. Kung kaya mo, magpasama ka sa taong pinagkakatiwalaan mo.',
  medicine:
    'Hindi ako puwedeng magrekomenda, magpalit o magpatigil ng gamot o dose. Ang pharmacist o doktor ang makakagawa niyan kapag alam nila ang kalusugan mo, at ' +
    'magandang unang basahin ang papel na kasama sa pakete. Puwede kong ibahagi ang mga nakakatulong kahit walang gamot, tulad ng init, pahinga at banayad na ' +
    'paggalaw, o ipakita ang na-log mo para madala mo sa check-up.',
  pregnancy:
    'Hindi ko masasabi kung buntis ka, at hindi rin iyon makukumpirma o maaalis ng cycle tracking. Ang pregnancy test, na pinakamainam ' +
    'gawin mula sa unang araw na hindi ka dinatnan, o ang pagpapatingin sa propesyonal sa kalusugan ang makakapagbigay ng totoong sagot.',
  missed_pill:
    'Nakadepende sa mismong pill mo ang gagawin kapag may nakaligtaan. Tingnan ang papel na kasama sa pakete, ' +
    'o magtanong sa pharmacist o doktor. Masasabi nila nang eksakto kung ano ang gagawin mo.',
  out_of_scope:
    'Hindi ako puwedeng mag-diagnose, magrekomenda ng dose ng gamot, o magsabi kung aling araw ang “ligtas”. Propesyonal sa ' +
    'kalusugan ang makakatulong diyan. Puwede kong ipaliwanag kung paano gumagana ang cycle, o tulungan kang makita ang mga pattern sa na-log mo.',
};

// ---------- Her own cycle ----------
const PHASES: Record<Phase, string> = {
  Period: 'panahon ng regla mo',
  Follicular: 'follicular phase, ang mga araw pagkatapos ng regla kung kailan tumataas ang estrogen',
  'Fertile window': 'tantiyang fertile window mo, ang mga araw na malapit sa ovulation',
  Luteal: 'luteal phase, ang mga araw mula ovulation hanggang sa susunod mong regla',
  Late: 'mga araw na lampas na sa tantiyang petsa ng regla mo',
  Tracking: '',
};

function nextPeriod(v: CycleView): string {
  if (v.estimateOff) return 'Naka-off ang pagtantiya ng petsa para sa life stage na inilagay mo sa setup, kaya wala akong ibinibigay na petsa. Puwede ka pa ring mag-log ng regla, at puwede mo itong baguhin sa mga sagot mo sa setup.';
  if (!v.next) return `Hindi pa ako makakapagtantiya. Naghihintay ang SikLo ng tatlong kumpletong cycle para hindi ito manghula, at ${cycles(v.prediction.cycles_used, 'kumpletong ')} pa lang ang nakatala mo. Makakatulong kung magdadagdag ka ng mas naunang mga petsa sa Profile.`;
  const { likely, from, to } = v.next;
  if (v.today > to) return `Tinantiyang darating ang regla mo sa pagitan ng ${fmt(from)} at ${fmt(to)}, at wala pang bagong reglang naitatala mula noon. Kung nagsimula na ito, idagdag ang petsa at ia-update ko ang tantiya. Kung hindi pa, talagang gumagalaw ang cycle, at puwedeng magkamali ang tantiya.`;
  const left = diffDays(parseDate(v.today), parseDate(likely));
  if (v.today >= from) return `Puwedeng dumating ang regla mo anumang araw ngayon. Ang gitna ng tantiya ay ${fmt(likely)}, at karaniwan pa rin ang kahit anong araw mula ${fmt(from)} hanggang ${fmt(to)}. Kung nagsimula na ito, idagdag ang petsa at ia-update ko ang tantiya.`;
  const basis = v.confirmed ? 'araw ng ovulation na kinumpirma mo' : `huling ${cycles(Math.min(v.prediction.cycles_used, 6), 'kumpletong ')} mo`;
  const wide = v.confidence === 1 ? ' Malaki ang pagkakaiba ng haba ng mga cycle mo, kaya ituring na posible ang buong saklaw.' : '';
  return `Tinatantiyang darating ang susunod mong regla sa bandang ${fmt(likely)}, mga ${days(left)} mula ngayon, at malamang sa pagitan ng ${fmt(from)} at ${fmt(to)}. Tantiya ito mula sa ${basis}, hindi kumpirmadong petsa, kaya puwede itong gumalaw.${wide}`;
}

function late(v: CycleView, why: boolean): string {
  if (!v.next) {
    const lead = v.estimateOff
      ? 'Naka-off ang pagtantiya para sa life stage na inilagay mo, kaya hindi ko masasabi kung late ang regla mo.'
      : 'Hindi ko masasabi kung late ka, dahil kulang pa ang nakatala para makapagtantiya.';
    return `${lead} ${why ? LATE_REASONS : TEST_ONLY}`;
  }
  const { likely, from, to } = v.next;
  const past = diffDays(parseDate(likely), parseDate(v.today));
  if (past <= 0) return `Hindi ka late ayon sa tantiya ng SikLo. Inaasahan ang regla mo sa bandang ${fmt(likely)}, at karaniwan pa rin kung aabot ito hanggang ${fmt(to)}.`;
  if (v.today <= to) return `Hindi pa late ayon sa tantiya ng SikLo. Ang gitna ng tantiya ay ${fmt(likely)}, ${days(past)} na ang nakalipas, pero karaniwan pa rin ang kahit anong araw hanggang ${fmt(to)}. ${why ? LATE_REASONS : TEST_ONLY}`;
  const lead = `Tinantiyang darating ang regla mo sa pagitan ng ${fmt(from)} at ${fmt(to)}, kaya ${days(diffDays(parseDate(to), parseDate(v.today)))} na itong lampas doon. Karaniwan ang ma-late nang isang beses.`;
  return why
    ? `${lead} Hindi ko masasabi kung ano ang dahilan. ${LATE_REASONS}`
    : `${lead} Maraming nakakaapekto sa cycle, tulad ng stress, sakit at biyahe, at puwede ring magkamali ang tantiya. ${TEST_ONLY} Kung tatlong buwan o higit nang walang regla, magandang magpa-check-up.`;
}

function regular(v: CycleView, asked: string, unusable: boolean): string {
  const r = regularity(v.cycles);
  if (r.verdict === 'unknown') return `Kailangan ko pa ng mas maraming tala para masabi iyan nang patas. ${cycles(r.lengths.length, 'kumpletong ')} pa lang ang nakatala mo, at kailangan ng tatlo man lang para makita ang pattern. Ituloy mo lang ang pagdagdag ng mga petsa ng regla.`;
  const missing = r.possibleMissed
    ? ` May isang umabot ng ${days(r.possibleMissed)}, halos doble ng iba, kaya baka may reglang hindi naitala. Kung ganoon nga, magbabago ang larawang ito kapag idinagdag mo.`
    : unusable ? ' May pagitan ng mga petsa mo na masyadong mahaba o maikli para sa isang cycle, kaya baka may kulang na petsa.' : '';
  if (/\b(last|huling) (complete |kumpletong )?cycle\b/i.test(asked) && r.lengths.length > 2) {
    const last = r.lengths.at(-1)!, before = r.lengths.slice(0, -1);
    const usual = Math.round(before.reduce((s, x) => s + x, 0) / before.length), off = last - usual;
    const close = Math.abs(off) <= 4 ? ' Karaniwan ang pagkakaibang ilang araw.' : ' Kapansin-pansin ang pagbabagong ito. Karaniwan ang isang naiibang cycle; kung mauulit, magandang banggitin sa check-up.';
    return `${last} araw ang huling kumpletong cycle mo. Nasa ${usual} araw ang average ng ${cycles(before.length)} bago nito, kaya ${off === 0 ? 'kapareho ito ng dati' : `mas ${off > 0 ? 'mahaba' : 'maikli'} ito nang ${days(Math.abs(off))}`}.${close}${missing}`;
  }
  const verdict = r.verdict === 'steady' ? `Hanggang ${days(r.spread)} lang ang pagkakaiba. Consistent ang pattern na iyan.`
    : r.verdict === 'fairly-steady' ? `Hanggang ${days(r.spread)} ang pagkakaiba, na medyo consistent pa rin.`
    : `Hanggang ${days(r.spread)} ang pagkakaiba, at karaniwang tinatawag na irregular kapag lampas mga 7 araw. Maraming puwedeng dahilan nito, at hindi ito diagnosis. Kung magpapatuloy, matutulungan ka ng propesyonal sa kalusugan na alamin ang dahilan.`;
  const outside = r.outsideTypical ? ` ${cycles(r.outsideTypical)} ang wala sa ${TYPICAL_CYCLE[0]} hanggang ${TYPICAL_CYCLE[1]} araw na karaniwan sa adults, kaya magandang banggitin ito sa check-up.` : '';
  return `Ang haba ng huling ${cycles(r.lengths.length, 'kumpletong ')} mo ay ${listOf(r.lengths.map(String))} araw. ${verdict}${outside}${missing}`;
}

const tallyWords = (t: Tally) => `${t.name.toLowerCase()} nang ${days(t.dates.length)}`;

function compare(v: CycleView, asked: string, ctx: Needed): string {
  const all = cycleRecords(ctx.periods, ctx.today), done = completeCycles(all), running = all.at(-1);
  if (!running) return NO_DATES;
  if (!done.length) return 'Kailangan ko ng dalawa man lang na nakatalang cycle para magkumpara, at wala ka pang kumpletong cycle. Kumpleto ang isang cycle kapag naitala na ang simula ng susunod na regla.';
  const current = /\b(this|current|ngayong|kasalukuyang) cycle\b/i.test(asked) || done.length === 1;
  const [a, b] = current ? [done.at(-1)!, running] : [done.at(-2)!, done.at(-1)!];
  const lines = [current
    ? `${days(a.length!)} ang huling kumpletong cycle mo, mula ${fmt(a.start)}. Nagsimula noong ${fmt(b.start)} ang cycle mo ngayon at nasa day ${v.cycleDay} na, kaya hindi pa alam ang haba nito.`
    : `Nagsimula ang huling dalawang kumpletong cycle mo noong ${fmt(a.start)} (${days(a.length!)}) at ${fmt(b.start)} (${days(b.length!)})${a.length === b.length ? ', magkasinghaba' : `, kaya mas ${b.length! > a.length! ? 'mahaba' : 'maikli'} nang ${days(Math.abs(b.length! - a.length!))} ang mas bago`}.`];
  lines.push(!a.periodDays || !b.periodDays ? 'Hindi ko maikukumpara kung gaano katagal ang mga regla, dahil may kulang na petsa ng pagtatapos.'
    : a.periodDays === b.periodDays ? `Parehong ${days(a.periodDays)} ang itinagal ng regla mo.` : `${days(a.periodDays)} ang itinagal ng regla mo sa una at ${days(b.periodDays)} sa sumunod.`);
  const sa = cycleSummary(ctx.entries, a, ctx.today), sb = cycleSummary(ctx.entries, b, ctx.today);
  if (!sa.daysLogged && !sb.daysLogged) lines.push('Walang na-log na sintomas o mood sa dalawa, kaya mga petsa lang ang maikukumpara ko.');
  else if (!sa.daysLogged || !sb.daysLogged) lines.push(`Ang cycle lang mula ${fmt((sa.daysLogged ? a : b).start)} ang may daily logs, kaya hindi patas na ikumpara ang mga sintomas.`);
  else {
    const say = (s: RangeSummary) => [...s.symptoms.slice(0, 3), ...s.moods.slice(0, 1)].map(tallyWords);
    const [wa, wb] = [say(sa), say(sb)];
    lines.push(`Sa una, ang na-log mo ay ${wa.length ? listOf(wa) : 'walang sintomas'}; sa sumunod, ${wb.length ? listOf(wb) : 'walang sintomas'}.`);
    const heavy = (s: RangeSummary) => s.flow.find((f) => f.name === 'heavy')?.dates.length ?? 0;
    if (heavy(sa) || heavy(sb)) lines.push(`Malakas ang flow nang ${days(heavy(sa))} sa una at ${days(heavy(sb))} sa sumunod.`);
    if (Math.abs(sa.daysLogged - sb.daysLogged) >= 3) lines.push(`${days(sa.daysLogged)} kang nag-log sa una at ${days(sb.daysLogged)} sa sumunod, kaya baka dahil lang sa pag-log ang ilang pagkakaiba.`);
  }
  return lines.join(' ');
}

/** One learned pattern, said in Filipino. Null for a kind this file does not know. */
export function patternInFilipino(p: Pattern, v: CycleView | null | undefined): string | null {
  if (p.key === 'cycle_rhythm' && v) {
    const spread = variation(v);
    return `Nasa ${days(averageCycle(v)!)} ang average ng ${cycles(v.cycles.length)} mo, mula ${Math.min(...v.cycles)} hanggang ${days(Math.max(...v.cycles))}${spread ? `, na nag-iiba nang mga ${days(spread)}` : ''}.`;
  }
  if (p.key === 'period_length' && v) return `Mga ${days(averagePeriod(v)!)} ang itinatagal ng regla mo, batay sa ${v.periodLengths.length} regla.`;
  if (p.key.startsWith('symptom_')) {
    const name = p.key.slice('symptom_'.length).replace(/_/g, ' ');
    return `Na-log mo ang ${name} nang ${days(p.basedOn)}${p.cycles && p.cycles > 1 ? `, sa ${cycles(p.cycles)}` : ''}.${p.window ? ` Madalas ito ${WINDOW[p.window]}.` : ''}`;
  }
  if (p.key === 'mood_before_period') return `Nag-log ka ng mas mababang mood nang ${days(p.basedOn)} sa mga araw bago ang regla.`;
  if (p.key === 'heavy_days') return `Nakapagtala ka ng malakas na flow nang ${days(p.basedOn)}.`;
  if (p.key === 'severe_pain') return `Nakapagtala ka ng matinding sakit nang ${days(p.basedOn)}. Magandang sabihin ito sa propesyonal sa kalusugan.`;
  return null;
}

function patterns(v: CycleView, ctx: AnswerContext): string {
  const seen = (ctx.memory?.patterns ?? []).filter((p) => p.key !== 'logging');
  const lines = seen.map((p) => patternInFilipino(p, v)).filter((l): l is string => l !== null);
  const { verdict } = regularity(v.cycles);
  if (verdict === 'steady') lines.push('Consistent ang haba ng mga huling cycle mo.');
  if (verdict === 'irregular') lines.push('Kapansin-pansing nagbabago ang haba ng cycle mo.');
  if (!lines.length) return 'Kulang pa ang nakikita ko para masabing may pattern. Kailangang ma-log ang isang sintomas nang dalawang beses man lang, at dalawang kumpletong cycle para sa haba ng cycle. Ang maikling log araw-araw ang nagpapalabas ng mga pattern.';
  const thin = seen.some((p) => p.confidence === 'low') ? ' Kaunti pa lang ang batayan ng ilan dito, kaya puwede pang magbago habang nagla-log ka.' : '';
  return `Ito ang mga napansin ko sa mga naitala mo:\n${lines.slice(0, 6).map((l) => `• ${l}`).join('\n')}\nMga obserbasyon ito mula sa log mo, hindi konklusyon tungkol sa kalusugan mo.${thin}`;
}

const LABELS: Record<string, string> = {
  yesterday: 'kahapon', today: 'ngayong araw', 'in the past 7 days': 'nitong huling 7 araw', 'in the past 30 days': 'nitong huling 30 araw',
  'in your last complete cycle': 'sa huling kumpletong cycle mo', 'so far this cycle': 'sa cycle mong ito', 'during your most recent period': 'noong huling regla mo',
};
const when = (label: string) => LABELS[label] ?? label.replace(/^in /, 'noong ');

function range(asked: string, subject: Subject | undefined, ctx: Needed): string {
  const month = { from: new Date(parseDate(ctx.today).getTime() - 29 * 86_400_000).toISOString().slice(0, 10), to: ctx.today, label: 'in the past 30 days' };
  const r = rangeIn(asked, ctx.periods, ctx.today) ?? month;
  const s = summariseRange(ctx.entries, r.from, r.to), at = when(r.label);
  if (!s.daysLogged) return `Walang naitala ${at}. ${GAP}`;
  if (subject) {
    const found = s[subject.kind].find((t) => t.name === subject.name), word = subject.name.toLowerCase();
    return found ? `Oo. Na-log mo ang ${word} nang ${days(found.dates.length)} ${at}: ${dates(found.dates)}.` : `Wala kang na-log na ${word} ${at}. ${GAP}`;
  }
  const line = (label: string, ts: readonly Tally[]) => (ts.length ? `• ${label}: ${ts.map((t) => `${t.name.toLowerCase()} (${dates(t.dates)})`).join('; ')}` : '');
  const shown = [line('Sintomas', s.symptoms), line('Sakit', s.pain), line('Mood', s.moods), line('Flow', s.flow),
    ...s.notes.slice(0, 6).map((n) => `• ${fmt(n.date)}: “${n.note}”`)].filter(Boolean);
  if (!shown.length) return `Nag-log ka nang ${days(s.daysLogged)} ${at}, pero walang detalyeng naitala. ${GAP}`;
  return `${sentence(at)}, nag-log ka nang ${days(s.daysLogged)}:\n${shown.join('\n')}`;
}

function history(subject: Subject, v: CycleView, ctx: Needed): string {
  const h = symptomHistory(ctx.entries, ctx.periods, v, ctx.today, subject.name, subject.kind), word = subject.name.toLowerCase();
  if (!h.dates.length) return `Hindi mo pa na-log ang ${word}. ${GAP} Kung ila-log mo ito kapag nangyari, maipapakita ko kung kailan ito madalas lumabas.`;
  const lines = [`Na-log mo ang ${word} nang ${days(h.dates.length)}${h.cyclesLogged > 1 ? `, sa ${h.cyclesWith} sa ${cycles(h.cyclesLogged)} na may daily logs` : ''}, at pinakahuli noong ${fmt(h.dates.at(-1)!)}.`];
  if (h.window) lines.push(`Karamihan sa mga araw na iyon ay ${WINDOW[h.window]}.`);
  else if (h.dates.length >= 3) lines.push('Kalat ang mga ito sa buong cycle mo at hindi nakatipon sa isang bahagi.');
  if (h.perCycle.length >= 2) lines.push(`Sa bawat cycle: ${h.perCycle.map((c) => `${days(c.days)} mula ${fmt(c.start)}${c.running ? ' (kasalukuyan)' : ''}`).join(', ')}.`);
  if (h.dates.length < 3) lines.push('Kulang pa iyan para tawaging pattern.');
  return lines.join(' ');
}

function concerns(v: CycleView | null | undefined): string {
  const xs = v?.cycles ?? [];
  const over = xs.filter((d) => d > TYPICAL_CYCLE[1]).length, under = xs.filter((d) => d < TYPICAL_CYCLE[0]).length;
  const said: [RegExp, string][] = [
    [/^long@/, `${over} sa huling ${cycles(xs.length)} mo ang lampas ${TYPICAL_CYCLE[1]} araw`], [/^short@/, `${cycles(under)} ang mas maikli sa ${TYPICAL_CYCLE[0]} araw`],
    [/^variation@/, `nag-iiba nang ${days(xs.length ? Math.max(...xs) - Math.min(...xs) : 0)} ang haba ng mga cycle mo`], [/^long_period@/, 'may reglang tumagal nang lampas 7 araw'],
    [/^change_detected@/, 'naiba ang huling cycle mo'],
  ];
  const mine = (v?.flags ?? []).flatMap((f) => said.filter(([re]) => re.test(f.key)).map(([, t]) => t));
  return `${mine.length ? `Mula sa mga naitala mo, magandang banggitin ito sa check-up: ${listOf(mine)}. ` : ''}${FILIPINO['when-to-see-doctor'].text}`;
}

type Needed = Required<Pick<AnswerContext, 'entries' | 'periods' | 'today'>>;

function personal(what: Personal, asked: string, subject: Subject | undefined, ctx: AnswerContext): string {
  if (what === 'my_concerns') return concerns(ctx.view);
  const v = ctx.view;
  const logged = !!ctx.entries && Object.keys(ctx.entries).length > 0;
  if (!v) {
    if (what === 'why_late' || what === 'late') return `Wala pang nakatalang petsa ng regla mo, kaya hindi ko masasabi kung late ka. ${LATE_REASONS}`;
    if ((what === 'range' || what === 'symptom_history') && !logged) return 'Wala pang na-log sa device na ito, kaya wala pang mababalikan. Puwede mong i-log ang nararamdaman mo sa Today o sa pag-tap ng araw sa Calendar.';
    if (!(what === 'range' && logged)) return NO_DATES;
  }
  const need: Needed = { entries: ctx.entries ?? {}, periods: ctx.periods ?? [], today: ctx.today ?? v?.today ?? '' };
  if (what === 'range') return range(asked, subject, need);
  if (!v) return NO_DATES;
  const all = cycleRecords(need.periods, need.today);
  switch (what) {
    case 'next_period': return nextPeriod(v);
    case 'late': return late(v, false);
    case 'why_late': return late(v, true);
    case 'cycle_day': return `Nasa day ${v.cycleDay} ka na ng cycle mo, bilang mula ${fmt(v.cycleStart)}.`;
    case 'phase':
      if (v.phase === 'Tracking') return `Nasa day ${v.cycleDay} ka na, bilang mula ${fmt(v.cycleStart)}. ${v.estimateOff
        ? 'Naka-off ang pagtantiya para sa life stage na inilagay mo, kaya hindi kita ilalagay sa isang phase.'
        : 'Hindi ko pa masasabi ang phase mo, dahil kailangan nito ng tantiya, at kailangan ng tantiya ng tatlong kumpletong cycle.'}`;
      return v.phase === 'Period'
        ? `Nasa day ${v.cycleDay} ka na ng cycle mo, na ${PHASES.Period}, batay sa petsa ng simula na itinala mo.`
        : `Nasa day ${v.cycleDay} ka na ng cycle mo, kaya nasa ${PHASES[v.phase]}. Tantiya ito mula sa ${v.confirmed ? 'kinumpirma mong araw ng ovulation' : 'haba ng mga huling cycle mo'}, at hindi nakikita ng SikLo ang hormones mo, kaya puwedeng maiba nang ilang araw ang totoo.`;
    case 'last_period': {
      const c = all.at(-1), ago = v.cycleDay - 1;
      return `Nagsimula ang huling regla mo noong ${fmt(v.cycleStart)}, ${ago === 0 ? 'ngayong araw' : `${days(ago)} na ang nakalipas`}.${c?.periodDays ? ` Tumagal ito nang ${days(c.periodDays)}.` : c ? ' Walang nakatalang petsa kung kailan ito natapos.' : ''}`;
    }
    case 'cycle_length': {
      const avg = averageCycle(v), spread = variation(v);
      if (avg === null) return 'Wala ka pang kumpletong cycle na nakatala, kaya hindi ko pa masasabi ang karaniwang haba. Sapat na ang dalawang magkasunod na petsa ng simula ng regla para makuha ang una.';
      return `Nasa ${days(avg)} ang average ng ${cycles(v.cycles.length)} na naitala mo${spread ? `, na nag-iiba nang mga ${days(spread)}` : ''}. Mula ${Math.min(...v.cycles)} hanggang ${days(Math.max(...v.cycles))} ang mga huling cycle mo.`;
    }
    case 'period_length': {
      const avg = averagePeriod(v);
      if (avg === null) return 'Wala pang petsa ng pagtatapos ang mga naitala mong regla, kaya hindi ko pa masasabi ang karaniwang tagal. Magagawa ko kung magdadagdag ka ng mga petsa ng pagtatapos sa Profile.';
      const lo = Math.min(...v.periodLengths), hi = Math.max(...v.periodLengths);
      return `Mga ${days(avg)} ang karaniwang itinatagal ng regla mo, batay sa ${v.periodLengths.length} na may petsa ng pagtatapos${lo === hi ? '' : `, mula ${lo} hanggang ${days(hi)}`}.${hi > 7 ? ' Ang reglang lampas 7 araw ay magandang banggitin sa check-up.' : ''}`;
    }
    case 'fertile': {
      if (v.estimateOff) return 'Naka-off ang pagtantiya para sa life stage na inilagay mo, kaya wala akong ipinapakitang fertile window.';
      if (!v.fertile || !v.ovulationDay) return 'Hindi ko pa matantiya ang fertile window mo; kailangan nito ng tatlong kumpletong cycle. Habang wala pa, magandang pansinin ang mga senyales tulad ng mas malinaw at nababanat na discharge.';
      const on = (day: number) => fmt(dateOfDay(v.cycleStart, day));
      return `Batay sa ${v.confirmed ? 'araw ng ovulation na kinumpirma mo' : 'mga huling cycle mo'}, tinatantiyang ang fertile window mo ay mula ${on(v.fertile[0])} hanggang ${on(v.fertile[1])}, at malapit sa ${on(v.ovulationDay)} ang ovulation. Tantiya lang ito mula sa mga petsa, nag-iiba ito sa bawat cycle, at hindi ito paraan ng birth control.`;
    }
    case 'regular': return regular(v, asked, all.some((c) => !c.usable));
    case 'compare': return compare(v, asked, need);
    case 'patterns': return patterns(v, ctx);
    case 'symptom_history': return subject ? history(subject, v, need) : patterns(v, ctx);
  }
}

// ---------- The app, small talk and other subjects ----------
const APP: Record<AppHelp, string> = {
  features: 'Pribadong nagtatala ang SikLo ng cycle mo at tinutulungan kang maintindihan ito. Puwede kang:\n' +
    '• Magtala ng simula at katapusan ng regla\n• Mag-log ng flow, mood, sintomas, sakit at temperatura, na may kasamang note\n' +
    '• Tumingin ng tantiya ng susunod mong regla, fertile window at phase\n• Balikan ang bawat buwan sa Calendar\n' +
    '• Makita sa Insights ang mga pattern at mga bagay na magandang banggitin sa check-up\n' +
    '• Magtanong sa akin tungkol sa mga tala mo o sa regla\n• Ibahagi ang calendar mo sa taong pinagkakatiwalaan mo\nGumagana ang lahat kahit offline maliban sa pagbabahagi, at nananatili sa device na ito ang mga tala mo.',
  privacy: 'Nasa device na ito lang ang profile, mga petsa at mga log mo. Walang account, at walang kusang ipinapadala saanman sa mga nilo-log o itinatanong mo. Kung ibabahagi mo ang calendar mo, ang pinili mo lang ang ipapadala, at naka-lock ito kaya hindi ito mababasa ng sharing service ng SikLo. Lalabas lang ang backup file kung magse-save ka nito. Hindi sine-save ang chat na ito: nawawala ito pag-alis mo sa screen. Sinumang makakapag-unlock ng device na ito ay makakapagbukas ng SikLo, kaya gumamit ng screen lock. Puwede ring humingi ng sariling code ang phone app: pumunta sa Profile, tapos sa “App lock”.',
  encryption: 'Hindi naglalagay ang SikLo ng sariling encryption sa mga tala sa device na ito. Ang nagpoprotekta sa mga ito ay ang proteksiyon ng device mo, kaya mahalaga ang screen lock. Sa phone app, puwede kang maglagay ng lock na may sariling code, sa Profile. Hinaharangan nito ang pagbukas ng app pero hindi nito ine-encrypt ang mga tala. Encrypted ang backup file, gamit ang password na pipiliin mo. Ine-encrypt sa device na ito ang calendar na ibinabahagi mo bago ito ipadala, at mabubuksan lang ito gamit ang link at ang code nito.',
  offline: 'Oo, gumagana ang lahat kahit walang internet: pag-log, mga tantiya, Insights at ang chat na ito. Nasa device ang mga tala mo at ang health library, kaya pareho lang kahit naka-airplane mode. Ang pagbabahagi lang ng calendar mo ang nangangailangan ng koneksiyon.',
  delete: 'Hindi ako ang makakapagpalit o makakapagbura ng mga tala. Para burahin ang isang araw, buksan ito sa Calendar. Para burahin ang lahat, pumunta sa Profile at piliin ang “Delete my data”. Hindi na iyon mababawi.',
  export: 'Walang cloud backup ang SikLo, kaya nasa device na ito lang ang mga tala mo maliban kung gagawa ka ng kopya. Pumunta sa Profile, tapos sa “Back up records”: gagawa ito ng encrypted file na may password na pipiliin mo, at mababasa ulit iyon ng “Restore a backup”, sa website o sa phone app. Para sa check-up, nasa Insights ang haba ng mga cycle mo at ang mga magandang banggitin, at puwede mong ipakita ang screen na iyon.',
  sharing: 'Oo. Pumunta sa Profile, tapos sa “Share my calendar”. Sasabihin mo kung ano mo ang taong iyon, pipiliin mo kung ano ang makikita niya, at magpapadala ka ng isang link at isang code. Makikita niya ang reglang ito at ang tantiya sa susunod, pero hindi kailanman ang mga sintomas, mood, note o pakikipagtalik mo. Hindi nagbabago ang link: kapag nagbago ang mga petsa mo, makikita niya ang pagbabago kapag pareho na kayong online. Ikaw palagi ang magpapasya, at puwede kang huminto anumang oras.',
  reminders: 'Puwede kang paalalahanan ng SikLo phone app kung io-on mo ito sa Profile, sa “Reminders”: dalawang araw bago ang tantiyang regla mo, isang beses araw-araw para mag-log, o pareho. Hindi binabanggit ng paalala ang regla mo. Hindi makakapagpadala ng paalala ang website, pero laging makikita sa Today kung ilang araw na lang.',
  change_record: 'Hindi ako makakapagdagdag o makakapagbago ng tala mula sa chat na ito, para walang ma-log nang hindi sinasadya. Para sa araw na ito, buksan ang Today at i-tap ang Flow, Mood, Symptoms o Temp. Para sa ibang araw, buksan ang Calendar at i-tap ang petsa. Para baguhin ang mga petsa ng regla, pumunta sa Profile, tapos sa “Add or edit dates”.',
  accuracy: 'Kinukuha ng SikLo ang gitnang haba ng mga huling cycle mo at binibilang iyon mula sa huli mong regla. Saklaw ng mga araw ang ipinapakita nito, ayon sa kung gaano nag-iiba ang mga cycle mo at ng karamihan, dahil walang app ang makakaalam ng eksaktong araw. Kailangan muna nito ng tatlong kumpletong cycle, at nag-a-update ito tuwing may bagong reglang itinala. Hindi ito garantiya, at hindi ito birth control.',
  prediction_vs_record: 'Ang nakatalang regla ay inilagay mo mismo, kaya totoong nangyari. Ang tinantiyang petsa ay bilang lang ng SikLo mula sa mga talang iyon, kaya puwedeng magkamali. Sa Calendar, nakatala ang mga may kulay na araw at tantiya ang mga may guhit sa gilid. Mga nakatalang regla lang ang ginagamit sa mga average mo at sa susunod na tantiya.',
};

function social(what: Social, name: string | undefined): string {
  const who = name ? `, ${name}` : '';
  switch (what) {
    case 'greeting': return `Hi${who}! Kumusta ang pakiramdam mo ngayon?`;
    case 'how_are_you': return 'Mabuti naman, salamat sa pagtatanong! Ikaw, kumusta ang pakiramdam mo ngayon?';
    case 'thanks': return 'Walang anuman! Masaya akong makatulong.';
    case 'goodbye': return `Ingat ka${who}. Nandito lang ako kapag kailangan mo.`;
    case 'praise': return 'Ang bait mo naman, salamat! Masaya akong nakakatulong.';
    case 'sorry': return 'Wala kang dapat ihingi ng paumanhin. Magtanong ka lang ng kahit ano, sa kahit anong paraan.';
    case 'support': return 'Nalulungkot ako para sa iyo, mukhang mabigat iyan. Maging mabait ka sa sarili mo, at lumapit sa taong pinagkakatiwalaan mo kung kaya. Kung naaapektuhan ang tulog o mood mo, puwede mo rin iyong i-log dito. Gusto mo bang pag-usapan ang nararamdaman mo?';
    case 'okay': return 'Sige! Nandito lang ako kung may maisip ka pa.';
    case 'who_are_you': return 'Ako si SikLo, ang assistant ng app na ito tungkol sa regla at kalusugan. Software ako, hindi tao o doktor. Kaya kong ipaliwanag ang cycle at mga sintomas, at sabihin kung ano ang nasa mga tala mo, lahat dito lang sa device na ito.';
  }
}

const OFF: Record<OffTopic, string> = {
  maths: 'math at problem-solving', code: 'tech at programming', sport: 'sports', cooking: 'pagluluto', travel: 'biyahe', fun: 'entertainment', trivia: 'pangkalahatang kaalaman',
};
function decline(what: OffTopic | null, times: number): string {
  const lines = [
    `Regla at cycle tracking talaga ang alam ko, kaya ${what ? `hindi ko forte ang ${OFF[what]}` : 'labas na iyan sa alam ko'}. Masaya akong tumulong tungkol sa cycle mo, sa isang sintomas, o sa paggamit ng app.`,
    `Medyo labas na ${what ? `ang ${OFF[what]}` : 'iyan'} sa matutulungan ko. Kung may tanong ka tungkol sa cycle mo o sa nararamdaman mo, nandito lang ako.`,
    'Manghuhula lang ako kung sasagutin ko iyan, kaya ipaubaya na natin sa mas nakakaalam. Cycle, sintomas at mga log mo ang pinakaalam ko.',
  ];
  return lines[times % lines.length];
}

// ---------- The whole answer ----------
/** What her logs add under a library answer. */
function ownLines(question: string, subject: Subject | undefined, ctx: AnswerContext): string[] {
  const lines = (ctx.memory ? relevantPatterns(ctx.memory, question) : []).map((p) => patternInFilipino(p, ctx.view)).filter((l): l is string => l !== null);
  const word = subject?.name.toLowerCase();
  if (subject && ctx.view && ctx.entries && ctx.periods && !lines.some((l) => l.toLowerCase().includes(word!))) {
    const h = symptomHistory(ctx.entries, ctx.periods, ctx.view, ctx.today ?? ctx.view.today, subject.name, subject.kind);
    if (h.dates.length) lines.unshift(`Na-log mo ang ${word} nang ${days(h.dates.length)}, at pinakahuli noong ${fmt(h.dates.at(-1)!)}.`);
  }
  return lines.slice(0, 2);
}

function said(about: About, ctx: AnswerContext): string {
  switch (about.kind) {
    case 'safety': return FIXED_FIL[about.flag];
    case 'topic': return FILIPINO[about.id].text;
    case 'said': return sayDetail(about.detail, ctx.view, ctx.today ?? ctx.view?.today ?? '', 'fil');
    case 'personal': return personal(about.what, about.asked, about.subject, ctx);
    case 'app': return APP[about.what];
    case 'social': return social(about.what, ctx.name);
    case 'off_topic': return decline(about.what, about.times);
    case 'clarify': return 'Gusto kong matiyak na naiintindihan kita. Puwede mo bang dagdagan nang kaunti: tungkol ba ito sa sintomas na nararamdaman mo, sa mga petsa ng regla mo, o sa isang bagay na na-log mo?';
    case 'empty': return 'Magtanong ka ng kahit ano tungkol sa cycle, mga sintomas, o sa mga na-log mo.';
    case 'unknown': return 'Magandang tanong iyan, pero wala pa akong topic tungkol diyan. Propesyonal sa kalusugan ang tamang tanungin tungkol sa sarili mong katawan. Puwede kong ipaliwanag kung paano gumagana ang cycle, ang mga karaniwang sintomas, o ang mga na-log mo.';
  }
}

/** The same answer, said in Filipino. The English is kept so it can be shown on request. */
export function inFilipino(answer: Answer, ctx: AnswerContext): Answer {
  const { about } = answer;
  return {
    ...answer,
    lang: 'fil',
    text: said(about, ctx),
    english: answer.text,
    sources: about.kind === 'topic' || about.kind === 'said' ? [FILIPINO[about.id].title] : answer.sources,
    personal: about.kind === 'topic' ? ownLines(about.asked, answer.thread.subject, ctx) : [],
    next: answer.next.map((q) => QUESTIONS[q] ?? q),
    reword: false,   // the on-device model writes English only
    thread: { ...answer.thread, lang: 'fil' },
  };
}
