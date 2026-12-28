/**
 * Working out what a message is asking for, before anything tries to answer it.
 *
 * Plain rules rather than a language model: they are instant, they behave the
 * same on every phone, and each one can be checked in intents.test.ts.
 *
 *   social     hello, thanks, how are you
 *   personal   answered from what this person recorded
 *   app        what SikLo can do, where data goes, how to change a record
 *   off_topic  maths, sport, trivia and the rest
 *   follow_up  "why?", "tell me more": needs the previous answer
 *   health     everything else that is about a body: the library's job
 */
import { directTopic, inLibraryWords } from './everydayWords';
import { TOPIC_TERMS } from './library/articles';
import { MOOD_OPTIONS, SYMPTOM_OPTIONS } from './tracking';

export type Social = 'greeting' | 'thanks' | 'how_are_you' | 'goodbye' | 'who_are_you' | 'praise' | 'okay' | 'sorry' | 'support';
export type Personal =
  | 'next_period' | 'late' | 'why_late' | 'last_period' | 'cycle_day' | 'phase' | 'cycle_length' | 'period_length'
  | 'fertile' | 'regular' | 'compare' | 'patterns' | 'range' | 'symptom_history' | 'my_concerns';
export type AppHelp =
  | 'features' | 'privacy' | 'encryption' | 'offline' | 'change_record' | 'delete' | 'prediction_vs_record' | 'accuracy' | 'reminders' | 'export' | 'sharing';
export type OffTopic = 'maths' | 'code' | 'sport' | 'cooking' | 'travel' | 'fun' | 'trivia';

export type Intent =
  | { kind: 'social'; what: Social }
  | { kind: 'personal'; what: Personal; subject?: Subject }
  | { kind: 'app'; what: AppHelp }
  | { kind: 'off_topic'; what: OffTopic }
  | { kind: 'follow_up'; what: 'more' | 'why' | 'normal' | 'what_to_do' | 'unclear' }
  | { kind: 'health' };

/** A symptom or mood by the name it is logged under. */
export interface Subject { name: string; kind: 'symptoms' | 'moods' }

export const tidy = (s: string) =>
  s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'+\-*/=×÷^%.\s]/g, ' ').replace(/\s+/g, ' ').trim();
export const wordsOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
/** Drops a plural "s" so "cramps" matches "cramp". */
export const stem = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

// ---------- Symptoms and moods, in the words people use ----------
const SUBJECTS: [RegExp, string, Subject['kind']][] = [
  [/\b(cramp\w*|dysmenorrhea|puson)\b/, 'Cramps', 'symptoms'],
  [/\b(headache\w*|migraine\w*|(sakit|masakit|sumakit|sumasakit)( ang| ng| yung| lagi)? ulo)\b/, 'Headache', 'symptoms'],
  [/\b(back ?(ache|pain)s?|(sakit|masakit|sumakit|sumasakit)( ang| ng| yung| lagi)? likod)\b/, 'Backache', 'symptoms'],
  [/\b(bloat\w*|kabag)\b/, 'Bloating', 'symptoms'],
  [/\b((tender|sore|painful) (breasts?|boobs)|breast (tenderness|pain))\b/, 'Tender breasts', 'symptoms'],
  [/\b(nause\w*|nasusuka|nasuka)\b/, 'Nausea', 'symptoms'],
  [/\b(fatigue\w*|tired\w*|exhaust\w*|pagod|napapagod)\b/, 'Fatigue', 'symptoms'],
  [/\b(acne|pimples?|breakouts?|tagihawat)\b/, 'Acne', 'symptoms'],
  [/\b(diarrh?o?ea)\b/, 'Diarrhoea', 'symptoms'],
  [/\b(constipat\w*)\b/, 'Constipation', 'symptoms'],
  [/\b(dizz\w*|hilo|nahihilo|nahilo)\b/, 'Dizziness', 'symptoms'],
  [/\b((food )?crav\w*|appetite)\b/, 'Food cravings', 'symptoms'],
  [/\b(irritab\w*)\b/, 'Irritable', 'moods'],
  [/\b(anxi\w*)\b/, 'Anxious', 'moods'],
  [/\b(tearful|crying)\b/, 'Tearful', 'moods'],
  [/\b(low mood|feeling (low|down|sad))\b/, 'Low', 'moods'],
];

export function subjectIn(question: string): Subject | null {
  const q = tidy(question);
  const known: readonly string[] = [...SYMPTOM_OPTIONS, ...MOOD_OPTIONS];
  for (const [re, name, kind] of SUBJECTS) if (known.includes(name) && re.test(q)) return { name, kind };
  return null;
}

// ---------- On topic or not ----------
/**
 * Words the library uses that also have everyday meanings. On their own they do
 * not outweigh an off-topic subject: "Who won the World Cup?" is about football.
 */
const AMBIGUOUS = new Set(['cup', 'cups', 'cycle', 'cycles', 'period', 'periods', 'flow', 'pad', 'pads', 'log', 'logged', 'logging',
  'track', 'tracking', 'estimate', 'estimates', 'predict', 'prediction', 'pill', 'pills', 'plan', 'egg', 'eggs', 'phase', 'phases',
  'implant', 'injection', 'discharge', 'calendar', 'stress', 'sleep', 'fatigue', 'chart', 'temperature', 'iron', 'exercise', 'cold', 'fever']);

const matchesTerm = (w: string) => TOPIC_TERMS.has(w) || TOPIC_TERMS.has(stem(w));
const hasStrongTerm = (q: string) => wordsOf(inLibraryWords(q)).some((w) => matchesTerm(w) && !AMBIGUOUS.has(w));
/** "my period", "a cycle", "on her period": the everyday sense is not meant. */
const CLEARLY_MENSTRUAL = /\b(my|your|her|on|menstrual|missed|late|next|last|irregular|regular|heavy|first|a) (menstrual )?(period|periods|cycle|cycles|flow|regla|mens)\b/;

const OFF: [OffTopic, RegExp][] = [
  ['maths', /\b\d+(\.\d+)?\s*([+*/×÷^=]|-|x|plus|minus|times|divided by|multiplied by)\s*\d+/],
  ['maths', /\b(math|maths|algebra|calculus|geometry|equation|trigonometry|derivative|integral|square root|pythagor\w*|fraction|multiply|logarithm|solve (this|for|the))\b/],
  ['code', /\b(python|javascript|typescript|java|html|css|c\+\+|sql|programming|coding|source code|write (me )?(a |some )?(code|script|program|function)|debug|algorithm for|laptop|computer|wifi|iphone or|android phone|printer|excel)\b/],
  ['sport', /\b(world cup|nba|pba|fifa|olympics?|basketball|football|soccer|volleyball|boxing|pacquiao|lakers|championship|score of|who won|tour de france|cycle race|formula 1)\b/],
  ['cooking', /\b(recipe|cook|bake|adobo|sinigang|fry|how (do|to) (i )?make (a |an |some )?(cake|pasta|rice|bread|soup|coffee|pizza))\b/],
  ['travel', /\b(flights? to|hotels?|itinerary|visa|tourist|vacation in|best place to visit|jeepney|directions to|how do i get to)\b/],
  ['fun', /\b(movie|film|netflix|k ?drama|anime|song|lyrics|singer|taylor swift|bts|blackpink|video ?game|minecraft|roblox|mobile legends|genshin|valorant|joke|poem|story|horoscope|lotto|celebrity)\b/],
  ['trivia', /\b(capital (city )?of|president|prime minister|senator|population of|tallest|largest (country|animal|city|ocean)|who (invented|discovered|wrote|painted)|world war|history of|planet|galaxy|dinosaur|weather|stock|bitcoin|exchange rate|translate|water cycle|rock cycle|life ?cycle of|ice age|jurassic|cash flow|pendulum|homework|essay|assignment|motorcycle|bicycle|gravity|what time is it|meaning of life)\b/],
];

/**
 * Whether a question is for SikLo at all. The vocabulary is built in
 * backend/siklo_knowledge/vocabulary.py and shipped in the bundle.
 */
export function isOnTopic(question: string): boolean {
  if (offTopic(question)) return false;
  return directTopic(question) !== null || wordsOf(inLibraryWords(question)).some(matchesTerm) || CARE.test(wordsOf(question).join(' ')) || subjectIn(question) !== null || aboutTheBody(question);
}

function offTopic(question: string): OffTopic | null {
  const q = tidy(question);
  if (hasStrongTerm(q) || CLEARLY_MENSTRUAL.test(q)) return null;
  return OFF.find(([, re]) => re.test(q))?.[0] ?? null;
}

/** Everyday words that are only about health together. Mirrors CARE in vocabulary.py. */
const CARE = /\b(see|visit|need|go to|talk to|find) (a |an |my |the )?(doctor|ob|obgyn|midwife|clinic|hospital|nurse)\b|\b(urgent|emergency|medical) care\b|\bcheck ?up\b/;

/** "Why do I feel weak?" names no topic, but it is plainly about someone's body. */
const FEELS = /\b(pain\w*|hurts?|aching|aches?|sore|sad|angry|tired|weak|hungry|sick|unwell|dizzy|sweaty|hot|cold|sleep\w*|emotional|moody|swollen|itchy|burning|energy|worried|stressed|lonely|overwhelmed|masakit|sakit)\b/;
export const aboutTheBody = (question: string) => {
  const q = tidy(question);
  return /\b(i|i'm|i've|my|me|ako|ko)\b/.test(q) && FEELS.test(q);
};

// ---------- Rules, most specific first ----------
const SOCIAL: [Social, RegExp][] = [
  ['how_are_you', /^((hi|hey|hello)[ ,]+(siklo )?)?(how are you|how's it going|how are things|kumusta ka( na)?|kamusta ka( na)?|musta ka|how have you been)\b/],
  ['support', /\b(broke up|break ?up|heartbroken|(bad|rough|hard|terrible|long) day|passed away|(friend|mom|dad|lola|lolo|dog|cat) died)\b/],
  ['who_are_you', /\b(who|what) are you\b(?! (seeing|noticing))|\bare you (a )?(real|human|person|robot|bot|ai|doctor|nurse)\b|\bwhat('s| is) your name\b|\bsino ka\b/],
  ['thanks', /^(ok(ay)? |oh |great |aw+ |many )?(thanks?|thank you|thank u|ty|tysm|salamat|maraming salamat)\b.{0,40}$/],
  ['greeting', /^(hi+|hey+|hello+|yo|good (morning|afternoon|evening|day)|kumusta|kamusta|magandang (umaga|hapon|gabi|araw)|mabuhay)( there| siklo| po| everyone)?$/],
  ['goodbye', /^(bye+|goodbye|good night|see you|see ya|talk (to you )?later|paalam|ingat)\b.{0,25}$/],
  ['praise', /^(you('re| are) (so |very |really )?(nice|helpful|great|sweet|kind|awesome|amazing|the best|cute)|i (love|like) (you|this app|siklo)|good (job|bot|work)|well done|ang galing( mo)?|ang bait mo)\b.{0,25}$/],
  ['sorry', /^(i('m| am) )?sorry\b.{0,25}$/],
  ['okay', /^((ok(ay)?|sige|ge|oo|hindi|opo)( (po|lang|na|naman))+|alright|cool|nice|great|good|got it|i see|noted|sige|yes|yeah|yep|no|nope|lol|haha+|hehe+)$/],
];

const APP: [AppHelp, RegExp][] = [
  // In Filipino
  ['privacy', /\bsino( \w+){0,3} (makakakita|nakakakita|nakakabasa|makakabasa)\b|\b(nakikita|makikita|nababasa|mababasa) (po )?ba ng (iba|nanay|magulang|mama|partner|asawa|boyfriend|jowa)\b|\b(saan|san)( \w+){0,3} (nakatago|naka ?save|napupunta)\b|\b(ligtas|safe|private|pribado)( \w+){0,3} (data|impormasyon|tala|log|records?|sinasabi)\b/],
  ['delete', /\b(burahin|buburahin|bura|mabubura|i ?delete|tanggalin)\b.*\b(data|lahat|log|tala|records?|account|profile|entry|regla)\b/],
  ['reminders', /\b(paalala|magpaalala|ipaalala|ipaalam)\b/],
  ['change_record', /\b(paano|pano|saan|san)\b.*\b(mag ?log|i ?log|ilagay|ilalagay|maglagay|itala|itatala|magtala|i ?edit|mag ?edit|palitan|baguhin|magdagdag|idagdag)\b(?!.*\b(napkin|pad|tampon|pills?)\b)|^(i ?log|itala|ilagay) mo\b/],
  ['accuracy', /\b(gaano|gano) ?(ka)?( |-)?(tumpak|accurate|katumpak|sigurado|totoo)\b|\b(tumpak|accurate|sigurado|tama) ba\b.*\b(tantiya|hula|estimate|prediction|petsa|siklo|app)\b|\b(paano|pano)\b.*\b(hinuhulaan|nahuhulaan|tinatantiya|nalalaman|kinakalkula)\b/],
  ['features', /\b(ano|anong|anu)\b.*\b(kaya|magagawa|nagagawa|ginagawa|puwedeng gawin|pwedeng gawin|silbi)\b.*\b(mo|mong|app|siklo)\b|\b(paano|pano) (ito )?(gamitin|gumagana)( \w+){0,2} (app|siklo|ito)\b/],
  ['prediction_vs_record', /\b(difference|different) between\b.*\b(predict\w*|estimat\w*|expected)\b|\b(predict\w*|estimat\w*)\b.*\b(vs|versus|or) (a )?(record\w*|confirm\w*|log\w*|actual|real)\b/],
  ['encryption', /\bencrypt\w*\b|\bpassword\b|\b(face id|fingerprint|app lock|passcode)\b/],
  ['sharing', /\bstop sharing\b|\b(share|show|send|give)\b( \w+){0,3} (my )?(calendar|cycle|period dates?|dates)\b.*\b(with|to|partner|girlfriend|boyfriend|wife|husband|friend|mom|mother|someone)\b|\b(share|sharing) (my |the |a )?(calendar|cycle)\b|\b(partner|girlfriend|boyfriend|wife|husband) (see|view|get|have) my (calendar|cycle|dates)\b|\b(i[ -]?share|ibahagi|mag[ -]?share)\b.*\b(calendar|kalendaryo|cycle|petsa)\b/],
  ['privacy', /\b(privacy|private|who can see|where is my (data|information)|(is|are) my (data|information|logs?|records?) (safe|secure|private|stored|shared|uploaded|sent)|(do|does) (you|siklo|this app|the app|it) (share|sell|send|upload|store|keep)|server|account)\b/],
  ['offline', /\b(offline|internet|airplane mode|wi-?fi|no signal|without (load|data))\b/],
  ['delete', /\b(delete|erase|wipe|remove)\b.*\b(data|everything|logs?|records?|profile|history|account|entry|entries|period)\b/],
  ['export', /\b(export|back ?up|download my|print|share (my )?(data|report|logs?)|doctor report)\b/],
  ['reminders', /\b(remind\w*|notif\w*|alarm)\b/],
  ['change_record', /^(hi |hey )?(i |my )?(just )?(got my period|period (just )?(started|came)|started my period)\b.{0,20}$|\bhow (do|can|to|would) (i )?(i )?(log|add|record|edit|change|enter|update|correct|track|save)\b|^(log|add|record|save|mark|edit|change|update)\b.*\b(period|cramps?|symptoms?|mood|flow|today|date|pain)\b/],
  ['accuracy', /\bhow (accurate|reliable|sure|certain)\b|\bhow (do|does) (you|siklo|the app|this app|it) (predict|estimate|calculate|work out|know)\b|\b(guarantee\w*|certain|100 ?%)\b.*\b(date|period|predict\w*|estimat\w*)\b/],
  ['features', /\bwhat (can|does|do) (this |the )?(app|siklo|you) (do|offer|help)\b|\bwhat can (you|siklo|i) (do|ask|help)\b|\bhow (does|do) (this|the) app work\b|\b(features?|functions?) (of|in|does)\b|\bhelp me (use|with) (this|the) app\b|^help$|\bhow (do i|to) use (this|the app|siklo)\b/],
];

/** Said about oneself, so the answer should come from the person's own records. */
const MINE = /\b(my|i|i'm|i've|me|mine|have i|did i|ko|ako)\b/;

const PERSONAL: [Personal, RegExp][] = [
  // In Filipino
  ['compare', /\b(ikumpara|ipagkumpara|ihambing|pagkakaiba)\b.*\bcycles?\b/],
  ['patterns', /\b(napansin|napapansin|nakikita|natutunan)( \w+){0,2} mo\b|\b(pattern|patterns)\b.*\b(ko|akin)\b|\b(kumusta|kamusta|musta|lagay)( na)?( ang| yung| ng| po)? (mga )?(cycle|regla|period|mens) ko\b/],
  ['why_late', /\b(bakit)\b.*\b(late|delay\w*|nahuhuli|hindi pa|di pa|wala pa)\b.*\b(ko|ako|akong)\b|\bbakit\b.*\b(hindi|di|wala)( (pa|pa rin|parin|po))* (ako|akong|ko)\b.*\b(dinadatnan|dinatnan|nireregla|regla|mens)\b/],
  ['last_period', /\bkailan\b.*\b(huli|huling|nakaraang|last)\b.*\b(regla|reglahin|niregla|mens|period|dalaw|dinatnan)\b/],
  ['phase', /\b(anong|ano ang|ano) phase\b.*\b(ako|ko|ngayon)\b/],
  // "Magkaroon", with nothing after it, is how many people say to get a period
  ['next_period', /\b(kailan|kelan)( \w+){0,3} (magkakaroon|magkaroon|magkakameron|rereglahin|reglahin|dadatnan|dadalawin)\b(?! ng)|\b(magkakaroon|magkakameron|rereglahin|dadatnan)( na)?( po)? ba ako\b(?! ng)/],
  ['cycle_length', /^(?!.*\bpang (?:gaano|gano|ilang araw)).*\b(gaano|gano|ilang araw|average)\b(?! na).*\bcycle\b.*\b(ko|akin)\b/],
  ['period_length', /\b(gaano|gano) (katagal|kahaba|katagal ba)\b.*\b(regla|mens|period|dalaw)( \w+)? ko\b|\bilang araw( \w+){0,3} (tumatagal|itinatagal|tinatagal)\b.*\bko\b/],
  ['compare', /\bcompare\b|\b(difference|different|change[ds]?)\b.*\b(last|previous|between|from)\b.*\bcycles?\b|\b(this|last) cycle (vs|versus|and|against|to|with)\b/],
  ['patterns', /\b(patterns?|trends?|insights?)\b.*\b(notice\w*|see|seen|found|find|have|my|log\w*|spot\w*|learn\w*)\b|\b(what|anything)\b.*\b(notice\w*|learn\w*|spot\w*)\b.*\b(about me|my|log\w*)\b|\bmy (patterns?|trends?|insights?)\b|\btell me about my (cycles?|periods?|logs?)\b|\b(summari[sz]e|overview of|summary of) my\b|\b(any|show me|what) (patterns?|trends?|insights?)\b/],
  ['regular', /\b(ir)?regular ba\b.*\b(ko|ako)\b|\b(is|are|was|were|has|have)\b.*\b(my|last|recent)\b.*\b(cycles?|periods?|mens|regla)\b.*\b(ir)?regular\b|\bam i (ir)?regular\b|\bhow regular\b|\bregular ba\b.*\b(ko|ako)\b|\bis my (cycle|period) (normal|consistent|okay|ok|healthy)\b/],
  ['phase', /\b(what|which) (cycle )?(phase|stage)\b.*\b(am i|i'm|my|now|currently|today)\b|\b(my|current) (cycle )?phase\b|\bwhere am i in my cycle\b|\bwhat phase of my cycle\b/],
  ['why_late', /\b(why|bakit|what (could|would|might) (make|cause)|reasons?)\b.*\b(late|delay\w*|has ?n'?t (my |the )?(period |regla |mens )?(come|started|arrived)|did ?n'?t (my |the )?(period |regla |mens )?(come|start|arrive)|not (come|started|arrived)|missed)\b/],
  ['late', /\b(am i|is my (period|regla|mens)|my period is|i'm|i am) (\w+ )?(late|delayed|overdue)\b|\bhow late\b|\boverdue\b|\bna? ?delay(ed)?\b/],
  // The same, in Filipino and Taglish: "delayed ako", "late na po ako", "hindi pa ako dinadatnan"
  ['late', /\b(late|delayed)( (na|po|pa|ba|yata|ata|talaga)){0,3} (ang )?(ako|ko|regla|mens|period)\b|\b(hindi|di|wala)( (pa|po|rin|pa rin)){0,3} (ako|akong)( (pa|po|rin)){0,2} (dinadatnan|dinadalaw|nireregla|regla|mens|dalaw)\b|\b(buwan|weeks?|linggo)( (na|nang|po)){0,3} (ako|akong)( (pa|po|rin)){0,2} (hindi|di|walang) (dinadatnan|nireregla|regla|mens|dalaw)\b|\b(period|mens|regla) (has ?n'?t|has not) (come|started|arrived)\b/],
  ['last_period', /\b(last|latest|most recent|previous) (period|regla|mens)\b|\bwhen did my .*(start|begin|end)\b/],
  ['cycle_day', /\b(what|which) (cycle )?day\b.*\b(cycle|am i|i'm)\b|\bcycle day\b|\bday am i on\b|\bilang araw na (ako|ko|ng cycle|ang cycle)\b|\b(anong|pang ?ilang|ilang) (araw|day)( na| po){0,2}( ba)? (ako|ko)\b.*\bcycle\b/],
  ['fertile', /\b(when|am i|my)\b.*\b(fertile|fertility|ovulat\w*)\b|\bmost fertile\b|\bkailan\b.*\b(fertile|mabuntis|ovulat\w*|nag ?o?ovulate)\b/],
  ['next_period', /\bilang araw (na lang )?(pa |na )?(bago|hanggang)\b.*\b(susunod|regla|mens|dalaw|period|reglahin)\b/],
  ['next_period', /\bhow (many days|long|much longer|soon)\b.*\b(until|till|before|to)\b.*\b(period|regla|mens)\b/],
  ['cycle_length', /\b(how long|length|average)\b.*\b(my|are|is)\b.*\bcycles?\b|\bmy (average )?cycle length\b|\baverage cycle\b|\bmy cycles? (usually )?(last|run)\b/],
  ['period_length', /\bhow (long|many days)\b.*\b(my|do i)\b.*\b(periods?|bleed\w*|regla|mens)\b|\bmy periods? (usually )?last\b|\bhow (long|many days) (do|does|will|is) my period\b/],
  ['next_period', /\b(next|upcoming) (period|regla|mens|dalaw)\b|\bwhen (is|will|does|do|should) (my|i|it)\b.*\b(period|regla|mens|dalaw)\b|\b(my|is my) period (due|coming|start\w*)\b|\bkailan\b.*\b(period|regla|mens|dalaw|ako)\b/],
];

const FOLLOW: [Extract<Intent, { kind: 'follow_up' }>['what'], RegExp][] = [
  ['more', /^((ano|ano ano) pa( ba)?|(dagdagan|ituloy|sige|kwento|kuwento|sabihin|ipaliwanag)( mo)? pa|(can you |please )?(tell me|say|explain)( a bit| a little)? more|more( please| info)?|go on|continue|what else|anything else|elaborate|explain( that| it| this)?( more| further)?)\b.{0,20}$/],
  ['why', /^(but )?(why( is (that|this|it))?|how come|bakit( naman)?)$/],
  ['normal', /^(but )?(is (that|this|it) (normal|bad|okay|ok|serious|dangerous|common|good)|should i (be )?(worr(y|ied)|concerned)( about (that|it|this))?|normal (lang )?(po )?ba( yan| iyan| ito| to| yun)?|(dapat|kailangan) ba( akong| ko)? (mag ?alala|mabahala|kabahan))$/],
  ['what_to_do', /^(so )?(what (should|can|do) i do( about (it|that|this))?|how (do|can) i (manage|fix|treat|help|stop|ease) (it|that|this)|what helps|(ano|anong) (ang )?(dapat )?(kong )?(gagawin|gawin)( ko)?( (dito|diyan))?|(paano|pano)( ko)? (ito |to |yan )?(mawawala|gagamutin|maiibsan)( ito| to| yan)?)$/],
  ['unclear', /^(what (do|does) (you|that|it|this) mean|what|huh|i do ?n'?t (understand|get it)|it hurts|something is wrong|i feel (weird|off|strange|bad))$/],
];

const HOW_OFTEN = /\b(how often|how many (times|days)|when do i (usually |often |normally )?(get|have|feel)|do i (always|often|usually|normally)|have i (had|logged|recorded|been having)|did i (have|log|record|get)|frequen\w*|gaano ka ?dalas|getting (worse|better|stronger)|more (often|than)|keep getting|kadalas)\b/;
const WHAT_HAPPENED = /\b(symptoms?|moods?|flow|heavy|pain|notes?|felt|feel|logs?|logged|record(ed)?|write|wrote|sintomas|naramdaman|nararamdaman|nilog|na ?log|naitala|itinala|naranasan)\b/;
const A_TIME = /\b(kahapon|ngayong araw)\b|\b(nakaraang|nakalipas na|huling|ngayong|noong) (buwan|linggo|regla|cycle|enero|pebrero|marso|abril|mayo|hunyo|hulyo|agosto|setyembre|oktubre|nobyembre|disyembre)\b|\b(yesterday|today|last|this|past|previous|current|in|during|noong|nakaraang)\b.*\b(month|week|cycle|period|days|january|february|march|april|may|june|july|august|september|october|november|december)\b|\b(yesterday|today)\b/;

export function classify(question: string): Intent {
  // Trailing punctuation is noise for the short, anchored rules
  const q = tidy(question).replace(/[.\s]+$/, '');

  const social = SOCIAL.find(([, re]) => re.test(q));
  if (social) return { kind: 'social', what: social[0] };

  const off = offTopic(question);
  if (off) return { kind: 'off_topic', what: off };

  const follow = FOLLOW.find(([, re]) => re.test(q));
  if (follow) return { kind: 'follow_up', what: follow[0] };

  // Some meanings belong to one topic whatever else is said, such as bleeding after sex
  if (directTopic(question)) return { kind: 'health' };

  const app = APP.find(([, re]) => re.test(q));
  // "What did I log" is a question about records, not about the app
  if (app && !/\bdid i\b/.test(q) && !(app[0] === 'features' && aboutTheBody(q))) return { kind: 'app', what: app[0] };

  const subject = subjectIn(q) ?? undefined;
  const mine = MINE.test(q);

  if (/\b(should|when (should|do)|do i need)\b.*\b(worr\w*|concern\w*|see (a |my )?(doctor|ob|professional))\b/.test(q) && mine) {
    return { kind: 'personal', what: 'my_concerns', subject };
  }

  const personal = PERSONAL.find(([, re]) => re.test(q));
  // A question naming a stretch of time and something logged is a look-up
  if (WHAT_HAPPENED.test(q) || subject) {
    if (mine && A_TIME.test(q) && /\b(what|which|did i|have i|show|list|how (was|were|heavy)|ano|anong|any|ba|kumusta|kamusta|ilang)\b/.test(q)
      && !(personal && ['compare', 'patterns', 'next_period'].includes(personal[0]))) {
      return { kind: 'personal', what: 'range', subject };
    }
    if (mine && subject && HOW_OFTEN.test(q)) return { kind: 'personal', what: 'symptom_history', subject };
  }
  if (/\b(what|which|show|list)\b.*\b(symptoms?|moods?|notes?)\b.*\b(have i|did i|do i|my|i('ve)?)\b/.test(q)) {
    return { kind: 'personal', what: subject ? 'symptom_history' : 'range', subject };
  }
  // "I'm 13 and haven't got my period yet" is about a first period, not a late one
  if (/\b(kakapanganak|kakaanak|bagong panganak|gave birth|giving birth)\b/.test(q)) return { kind: 'health' };
  if (personal?.[0].includes('late') && /\b(1[0-7]|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen) (years old|yrs? old|and|na ako|taong gulang|yo)\b|\bfirst (ever )?period\b/.test(q)) return { kind: 'health' };
  if (personal) {
    const what = personal[0];
    // "What is ovulation?" and "How long do periods last?" are the library's
    const general = !mine && !/\b(last|latest|recent|next|this) (two |2 |cycle|period)|\bcompare\b|\bpatterns?\b|\bcycle day\b|\bmost fertile\b|\boverdue\b|\b(kailan|kelan)\b|\bilang\b|\bdelay|\bregla\b/.test(q);
    if (!general) return { kind: 'personal', what, subject };
  }
  return { kind: 'health' };
}
