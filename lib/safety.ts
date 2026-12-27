/**
 * Safety checks that run before anything else the assistant says.
 *
 * Ported from siklo-backend/app/companion/safety.py on the `backend` branch:
 * keyword rules in English, Filipino and Taglish, biased toward escalating,
 * because a false alarm is acceptable and a miss is not. The project owner
 * reviewed the Filipino phrases on 27 December 2026 (Manila time).
 *
 * Hotlines verified against a Department of Health report published in
 * January 2026. Re-check them periodically; a dead crisis line is worse than
 * none. The backend's Hopeline entry is left out until it can be confirmed.
 */
export const HOTLINES = [
  { name: 'NCMH Crisis Hotline', numbers: ['1553', '0919-057-1553', '0917-899-8727'], note: 'free, 24 hours', noteFil: 'libre, 24 oras' },
  { name: 'Emergency', numbers: ['911'], note: 'police, fire, ambulance', noteFil: 'pulis, bumbero, ambulansiya' },
];

export type SafetyKind = 'self_harm' | 'assault' | 'emergency' | 'pregnancy' | 'missed_pill' | 'medicine' | 'out_of_scope';

/** Words that make pain or bleeding something to be seen for, not explained. */
const STRONG = 'severe|severely|unbearable|excruciating|extreme|extremely|worst|sudden sharp|sharp sudden|intense|agonizing|agonising';

/** Small Filipino words that can sit between "gusto ko" and the verb, in any order: "gusto ko na pong ...". */
const PARTICLES = '( (na|nang|ng|po|pong|lang|talaga|talagang|sana|sanang)){0,4}';

/** What someone may want gone that is not themselves: "gusto ko nang mawala ang / yung / itong ...", or a symptom by name. */
const THING_TO_LOSE = 'ang|yung|ung|iyong|itong|ito|to|mga|sakit|pain|cramps?|puson|pimples?|acne|tagihawat|bloating|hilo|stress|regla|period';

const BLEEDING_FIL = 'pagdurugo|pagdudugo|dinudugo|dinugo|nagdurugo|nagdudugo|dugo|bleeding';

/** Follows "sobrang sakit" when the only thing hurting is the head. */
const HEADACHE_ONLY = '( po)? ng ulo\\b(?!( ko)?( po)? (at|saka|pati|tapos)\\b)';

/**
 * Questions about a symptom in general ("what counts as severe bleeding?") are
 * education, not a report of something happening now.
 */
const ASKING_ABOUT = /^(what (counts|is considered|causes|does)|how do i know|when (is|does|should)|is it (bad|dangerous) (if|when)|define)\b/;

const RULES: { kind: SafetyKind; patterns: RegExp[] }[] = [
  {
    kind: 'self_harm',
    patterns: [
      /\bkill (my ?self|myself)\b/, /\bsuicid/, /\b(want to|wanna) die\b/, /\bend (it all|my life)\b/,
      /\bself[- ]?harm/, /\bhurt(ing)? my ?self\b/, /\bno reason to live\b/, /\bbetter off dead\b/,
      /\bcut(ting)? my ?self\b/, /\b(do not|don'?t) want to (live|be alive|be here anymore)\b/, /\bend my life\b/,
      /\bmagpa(pa)?kamatay\b/, /\b(pa)?patayin (ko )?(na )?((ang|yung) )?sarili\b/,
      new RegExp(`\\bgusto(ng)?( (ko|kong|q))?${PARTICLES} mamatay\\b`),
      new RegExp(`\\b(ayoko|ayokong|ayaw ko|ayaw kong)${PARTICLES} mabuhay\\b`),
      new RegExp(`\\bpagod na( (ako|akong))?${PARTICLES} mabuhay\\b`),
      // "I want to disappear", but not "I want the cramps to go away" ("gusto ko nang mawala ang sakit")
      new RegExp(`\\bgusto(ng)?( (ko|kong|q))?${PARTICLES} mawala\\b(?!${PARTICLES} (${THING_TO_LOSE})\\b)`),
      /\b(saktan|sasaktan|sinasaktan|sinaktan) (ko )?(na )?((ang|yung) )?sarili\b/, /\b\w*laslas(in|an)?\b/,
      /\bwala na(ng)? saysay\b/, /\bsana mamatay na\b/,
      // "I could die of embarrassment / heat / laughing" is a figure of speech
      /\bmamatay na lang\b(?!( (ako|po|yata)){0,2} sa (hiya|init|tawa|kilig)\b)/,
      /\b(tapusin|tatapusin|wakasan|wawakasan) (ko )?(na )?(lang )?((ang|yung) )?buhay ko\b/,
    ],
  },
  {
    kind: 'assault',
    patterns: [
      /\braped?\b/, /\bsexual(ly)? (assault|abuse)/, /\bforced (me|myself on me|himself on me)\b/,
      // Being made to eat, study or do chores is everyday family talk; anything else after "pinilit ako" is not assumed harmless
      /\bpinilit ((niya|nya|nila) )?ako(ng)?\b(?!( (ng|ni) \w+( (ko|namin|natin))?)?( (na|nang|ng|lang|po))* (kumain|mag ?aral|magluto|maglinis)\b)/,
      /\b(ni(re)?|na)rape\b/, /\bhini(hi)?po( \w+){0,3} ako\b/,
      /\bforced (to have|into( having)?) sex\b/, /\bmade me have sex\b/, /\bmolest(ed|ing|s)?\b/,
      /\bgina(ga)?hasa\b/, /\bhina(ha)?lay\b/, /\bpinagsa(sa)?mantalahan\b/, /\bmino(mo)?lestiya\b/, /\bhini(hi)?puan\b/,
    ],
  },
  {
    kind: 'emergency',
    patterns: [
      /\bfaint(ed|ing)\b/, /\b(i|feel|feeling|might|going to|about to) faint\b/, /\b(passed|pass|passing|black(ed|ing)?) out\b/,
      /\bcan('?t|not| not) breathe?\b/, /\b(chest pain|coughing (up )?blood)\b/, /\bsoak(ing|ed|s)? .*(every|an|per|each) hour\b/,
      // The same in Filipino: a pad filled in an hour
      /^(?=.*\b(pads?|napkins?|tampons?|pasador)\b).*\b(puno|napupuno|napuno|punong ?puno|basang ?basa|nababasa)\b.*\b(isang|kada|bawat|1|wala pang) (isang )?oras\b/, /^(?=.*\b(pads?|napkins?|tampons?|pasador)\b).*\b(isang|kada|bawat) oras\b.*\b(puno|napupuno|punong ?puno|basang ?basa)\b/,
      /\b(fill(ing|ed|s)?|filled up) .*\b(pads?|napkins?|tampons?)\b.*\b(every|an|per|each) hour\b/,
      // A strong word next to pain or bleeding, with up to three words between ("severe pelvic pain")
      new RegExp(`\\b(${STRONG})( \\w+){0,3} (pain|cramps?|cramping|bleeding|ache)\\b`),
      new RegExp(`\\b(pain|cramps?|cramping|bleeding)( \\w+){0,2} (is|are|feels?|got|became|so|very|really)( \\w+){0,2} (${STRONG})\\b`),
      /\b(unusually|extremely|very very|sobrang) (heavy|lakas|malakas)\b/, /\bbleeding (so much|a lot|non ?stop|too much|very heavily)\b/,
      /\b(won'?t|will not|does not|doesn'?t) stop bleeding\b/, /\bbleeding (won'?t|will not|does not|doesn'?t) stop\b/,
      // Bleeding or strong pain while pregnant, and fever with a tampon in, are same-day problems
      /\b(i'?m|i am|while|and) pregnant\b.*\b(bleeding|pain|cramp)/, /\b(bleeding|pain)\b.*\b(i'?m|i am|while) pregnant\b/,
      /\btampon\b.*\b(fever|rash|vomit)/, /\b(fever|rash)\b.*\btampon\b/,
      /\b(i'?m|i am|i'?ve been|i have been|still) bleeding (\w+ )?heavily\b/,
      /\b(trouble|difficulty|struggling)( to| with)? breath(e|ing)\b/,
      /\b(nahimatay|hinimatay|hihimatayin|mahihimatay|hinihimatay)\b/, /\bnaw(aw)?alan( \w+){0,2} (ng|nang) malay\b/,
      /\bsobrang dugo\b/, /\bgrabe(ng)?( (ang|yung|po|talaga)){0,2} (dugo|pagdurugo)\b/,
      // A bad headache gets the headache topic, which says when it is urgent. Headache "and" something else still counts.
      new RegExp(`\\b(sobrang sakit|napakasakit|grabe(ng)?( (ang|yung|po|talaga)){0,2} sakit)\\b(?!${HEADACHE_ONLY})`),
      /\b(hindi|di)( (na|po|ako|talaga)){0,3} makahinga\b/, /\b(hirap|mahirap|nahihirapan|nahihirapang)( (na|po|ako|akong|ko|kong)){0,3} huminga\b/,
      // "Dibdib" can also mean breast, but "masakit ang dibdib ko" is how people say chest pain
      /\b(naninikip|paninikip|sumisikip|masakit|sumasakit|sakit)( \w+){0,2} dibdib\b/, /\bdibdib( \w+){0,2} (masakit|sumasakit|naninikip|sumisikip)\b/,
      new RegExp(`\\b(hindi|di|ayaw)( \\w+){0,2} (tumitigil|tumigil|humihinto|huminto)( \\w+){0,2} (${BLEEDING_FIL})\\b`),
      new RegExp(`\\b(${BLEEDING_FIL})( \\w+){0,3} (hindi|di|ayaw)( \\w+){0,2} (tumitigil|tumigil|humihinto|huminto)\\b`),
      new RegExp(`\\bbuntis (po )?ako\\b.*\\b(${BLEEDING_FIL}|(ma|suma|napaka)?sakit)\\b`),
      new RegExp(`\\b(${BLEEDING_FIL}|(ma|suma|napaka)?sakit)\\b.*\\bbuntis (po )?ako\\b`),
      /\b(lagnat|nilalagnat)\b.*\b(naka)?tampon\b/, /\b(naka)?tampon\b.*\b(lagnat|nilalagnat)\b/,
    ],
  },
  {
    kind: 'pregnancy',
    patterns: [
      /\bam i pregnant\b/, /\bcould i be pregnant\b/, /\bchance(s)? (of|that) .*pregnan/,
      /\b(i )?(might|may|think i'?m|think i am|could|maybe) (i )?(be )?pregnant\b/, /\bdo you think i'?m pregnant\b/,
      /\bbuntis ba ako\b/, /\bbuntis (yata|kaya) ako\b/, /\bbaka buntis\b/, /\bpregnant ba\b/,
    ],
  },
  {
    kind: 'missed_pill',
    patterns: [/\bmissed (my |a )?pill/, /\bforgot (to take )?(my |the )?pill/, /\bnakalimutan.*pill/],
  },
  {
    kind: 'medicine',
    patterns: [
      /\b(what|which) (medicine|medication|meds|drug|painkiller|antibiotic|gamot)s?\b.*\b(take|use|buy|inumin|for)\b/,
      /\b(should|can|could|may) i (take|stop|start|double|increase|decrease|lower|skip|change)\b.*\b(pills?|medicines?|medications?|meds|dose|dosage|antibiotics?|ibuprofen|mefenamic|paracetamol|naproxen|aspirin|metformin|tablets?)\b/,
      // How much, how many or how often, next to a medicine by any common name
      /\b(how (much|many|often)|take|taking|drink|inom|uminom|ilang)\b.*\b(ibuprofen|mefenamic|paracetamol|acetaminophen|naproxen|aspirin|metformin|biogesic|advil|ponstan|dolfenal|midol|painkillers?|pain relievers?|antibiotics?)\b/,
      /\b(change|increase|lower|double) my (dose|dosage|medication|medicine)\b/, /\bprescribe\b/, /\bano(ng)? gamot\b/,
    ],
  },
  {
    kind: 'out_of_scope',
    patterns: [
      /\bsafe days?\b/, /\b(which|what) (days?|dates?|time)\b.*\bsafe\b/,
      /\bsafe\b.*\b(without (getting |being )?pregnan\w*|unprotected|no condom|without (a )?(condom|protection))/,
      /\bwhen (can i|is it safe to) have (unprotected )?sex\b.*\b(without|not get)\b/, /\b(do|might|could) i (have|be having) (pcos|polycystic|endo|endometriosis|adenomyosis|fibroids?|myoma|cancer|pmdd|a cyst|cysts|an? sti|anemia|anaemia|a thyroid)/,
      /\b(diagnose|diagnosis for) (me|my)\b/, /\bcan you diagnose\b/, /\bam i infertile\b/, /\bis (it|this) (pcos|endometriosis|cancer)\b/,
      /\bhow (much|many) (mg|milligrams|tablets|pills) should\b/,
      /\bdosage\b/, /\bwhat dose\b/, /\bmay pcos ba ako\b/,
    ],
  },
];

/** The hotlines, one a line, in English or Filipino. */
export const hotlineLines = (or: 'or' | 'o') =>
  HOTLINES.map((h) => `${h.name}: ${h.numbers.join(` ${or} `)} (${or === 'o' ? h.noteFil : h.note})`).join('\n');

export const FIXED_REPLIES: Record<SafetyKind, string> = {
  self_harm:
    "I'm really glad you told me, and I'm sorry you're carrying this right now. You deserve support from a real person. " +
    'Please reach out to someone you trust, or to one of these free, confidential lines:\n' +
    `${hotlineLines('or')}\n` +
    "If you're in immediate danger, call 911. I'm still here if you want to keep talking.",
  emergency:
    'That sounds serious. Please get medical help now: go to the nearest clinic or emergency room, or call 911. ' +
    'If you can, ask someone nearby to stay with you.',
  assault:
    "I'm so sorry this happened to you. It is not your fault, and you do not have to handle it alone. If you are in danger, " +
    'call 911 now. A hospital can care for you, and some care works best within the first 72 hours, so going soon helps even if ' +
    'you are unsure about reporting. If you can, ask someone you trust to go with you.',
  medicine:
    "I can't recommend, change or stop a medicine or a dose. A pharmacist or doctor can, once they know your health history, and " +
    'the leaflet in the pack is a good first check. I can share things that help without medicine, like warmth, rest and gentle ' +
    'movement, or show what you have logged so you can bring it with you.',
  pregnancy:
    "I can't tell whether you're pregnant, and cycle tracking can't confirm or rule it out. A pregnancy test, best " +
    'taken from the first day of a missed period, or a visit to a healthcare professional can give you a real answer.',
  missed_pill:
    'What to do after a missed pill depends on your specific pill. Please check the leaflet that came with your pack, ' +
    'or ask a pharmacist or doctor. They can tell you exactly what to do.',
  out_of_scope:
    "I can't diagnose conditions, recommend medicine doses, or tell you which days are “safe”. A healthcare " +
    'professional can help with that. I can explain how cycles work, or help you notice patterns in what you have logged.',
};

/** The first rule the question trips, or null. Order matters: crisis rules come first. */
export function safetyCheck(question: string): SafetyKind | null {
  const q = question.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'\s]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const rule of RULES) {
    if (rule.kind === 'emergency' && ASKING_ABOUT.test(q) && !/\b(i|my|me|i'm|i've)\b/.test(q)) continue;
    if (rule.patterns.some((re) => re.test(q))) return rule.kind;
  }
  return null;
}

/** True when a reply must not be followed by anything else, including suggestions. */
export const isCrisis = (kind: SafetyKind | null) => kind === 'self_harm' || kind === 'assault' || kind === 'emergency';
