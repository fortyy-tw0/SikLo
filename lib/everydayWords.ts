/**
 * The words people really use, matched to the ones the library is written in.
 *
 * "Nahihilo ako pag may regla" holds no word that a topic on dizziness lists, and
 * Filipino verbs change shape, so listing every form as a keyword does not work.
 * Each rule here covers a root in its usual forms, and adds the library's own word
 * to the question before a topic is looked up. The question itself is not changed:
 * the safety rules always read exactly what was typed.
 *
 * Checked in everyday.test.ts.
 */
const PERIOD = '(period|regla|reglahin|rereglahin|nireregla|niregla|nagreregla|magkaregla|magka ?mens|mens|menstruation|dalaw|dinadalaw|bleeding)';
const SEX = '(sex|sexual intercourse|intercourse|makipagtalik|makipag ?sex|nagtalik|pagtatalik|pakikipagtalik|nakipagtalik|nakipag ?sex|mag ?sex|nag ?sex|mag ?do|nag ?do)';
const BLOOD = '(bleed|bleeds|bleeding|bled|blood|spotting|dugo|dinudugo|dinugo|duguan|nagdugo|nagdurugo|nagdudugo)';

const WORDS: readonly (readonly [RegExp, string])[] = [
  // Periods and bleeding
  [/\b(reglahin|rereglahin|nireregla|niregla|nagreregla|magkaregla|magkakaregla|nagkaregla|dinadalaw|dadalawin|dalawin|menstrasyon|magka ?mens)\b/, 'regla'],
  [/\b(may|pag|kapag|tuwing) meron\b|\bmeron ako( ngayon)?$|\bmay (dalaw|buwanang dalaw)\b/, 'regla'],
  [/\b(dinudugo|dinugo|nagdugo|nagdurugo|nagdudugo|bled|bleeds)\b/, 'bleeding'],
  [/\bbuo ?buo(ng)?\b|\bnamumuo\b|\bnamuo\w*\b|\b(jelly|blobs?|chunks?|lumps?)\b.*\b(blood|period|regla|dugo)\b|\b(blood|period|regla|dugo)\b.*\b(jelly|blobs?|chunks?|lumps?)\b/, 'clots'],
  [/\b(skipped|skip) (a|my|one|this) (month|period)\b|\b(no|without|wala(ng)?|walang) (pa )?(akong )?(period|regla|mens|dalaw)\b|\bdinadatnan\b|\b(hasn ?t|has not|didn ?t|not) (come|came|arrived?|started?)\b/, 'missed period'],
  [new RegExp(`\\b(lakas|malakas|ang dami|heavy|heavier)\\b( \\w+){0,3} ${PERIOD}\\b|\\b${PERIOD}\\b( \\w+){0,3} (malakas|heavy|heavier)\\b`), 'heavy bleeding soaking'],
  [/\b(lumalabas|may|discharge)( \w+){0,3} (puti|dilaw|berde)\b|\b(puti|dilaw|berde)( \w+){0,3} (pwerta|puwerta|ari|panty)\b/, 'discharge'],
  [/\b(kakapanganak|kakaanak|bagong panganak|nanganak|just gave birth|after giving birth)\b/, 'postpartum birth'],
  // Aches
  [/\b(balakang|likod|likuran|back)\b.*\b(hurts?|hurting|pain\w*|aches?|aching|sore|killing|masakit|sumasakit|sakit|nananakit|ngalay)\b|\b(hurts?|pain\w*|aches?|aching|sore|killing|masakit|sumasakit|sakit|nananakit|ngalay)\b.*\b(balakang|likod|likuran|back)\b/, 'back pain likod'],
  [/\b(tiyan|tyan|stomach|tummy|belly)\b.*\b(hurts?|pain\w*|aches?|masakit|sumasakit|sakit)\b.*\b(period|regla|mens|dalaw)\b/, 'cramps'],
  [/\b(puson)\b/, 'cramps'],
  [/\b(sakit|masakit|sumasakit)( \w+){0,3} ulo\b/, 'headache'],
  [/\b(nahihilo|nahilo|hilo|nahihilong|hihilo|lightheaded|light headed|woozy)\b/, 'dizzy'],
  [/\b(nasusuka|nasuka|naduduwal|sinusuka|queasy|nauseous|nauseated)\b/, 'nausea nauseous'],
  [/\b(poop\w*|pooping|tumatae|natatae|dumi|nagtatae|constipated|tibi)\b/, 'poop bowel bloating'],
  [/\b(dede|suso|dibdib|boobs?|tits|nipples?)\b.*\b(namamaga|maga|sore|tender|mabigat|sensitive)\b|\b(namamaga|maga|sore|tender|sensitive|sumasakit|masakit)\b.*\b(dede|suso|dibdib|boobs?|tits|nipples?)\b/, 'sore tender breasts'],
  [/\b(umihi|naiihi|umiihi|pag ihi|pee|peeing|urinate|urinating)\b.*\b(burns?|burning|hurts?|stings?|masakit|mahapdi|sakit)\b|\b(burns?|burning|hurts?|stings?|masakit|mahapdi)\b.*\b(umihi|naiihi|umiihi|pag ihi|pee|peeing|urinate|urinating)\b/, 'uti pee burning urine'],
  [/\b(makati|nangangati|kati|kinakati|itch\w*)\b.*\b(pwerta|puwerta|ari|pepe|pempem|vagina|private part|down there|discharge)\b|\b(pwerta|puwerta|ari|pepe|pempem|vagina|private part|down there|discharge)\b.*\b(makati|nangangati|kati|kinakati|itch\w*)\b/, 'itchy vagina thrush'],
  [/\b(mabaho|baho|bumabaho|amoy|malansa|stinks?|smelly)\b/, 'smell discharge'],
  [/\b(tagihawat|taghiyawat|pimple\w*|zits?)\b/, 'acne'],
  // Feelings, sleep and appetite
  [/\b(naiiyak|umiiyak|maiyak|iyak|iyakin|nalulungkot|malungkot|lungkot|cry|crying|teary|weepy)\b/, 'crying sad mood'],
  [/\b(ang )?init( \w+){0,2} ulo\b|\b(mainitin( ang)? ulo|galit|naiinis|inis|bugnutin|irritated|snappy|grumpy)\b/, 'irritable mood'],
  [/\b(makatulog|natutulog|tulog|puyat|napupuyat|can ?t sleep|cannot sleep|awake)\b/, 'trouble sleeping'],
  [/\b(pagod|napapagod|nanghihina|hinang ?hina|antok|inaantok|tinatamad|tamad|no energy|drained)\b/, 'tired fatigue'],
  [/\b(pawis\w*|pinagpapawisan|sweat\w*)\b/, 'night sweats sleep'],
  [/\b(hate myself|feel(ing)? (so )?(ugly|worthless|useless))\b/, 'sad mood hopeless'],
  [/\b(gana(?! (sa|mag) ?(trabaho|work|school|aral))|libido|libog|sex drive|horny|desire)\b/, 'libido desire'],
  [/\b(uminom|umiinom|inom|drink\w*|bawal|pwede|puwede)\b.*\b(kape|coffee)\b|\b(kape|coffee)\b.*\b(regla|mens|period|cramps?|puson)\b/, 'caffeine'],
  [/\b(uminom|umiinom|inom|bawal|pwede|puwede)\b.*\b(alak|beer)\b/, 'alcohol'],
  [/\b(matagal|tagal|mahaba|haba)\b( \w+){0,2} (regla|mens|period|dalaw)\b/, 'heavy bleeding prolonged'],
  [/\b(gutom|nagugutom|matakaw|craving|crave)\b/, 'hungry cravings'],
  // Doing things on a period
  [/\b(gym|work ?out|magbuhat|nagbubuhat|buhat|lift\w*|jog\w*|tumakbo|takbo|sayaw|sumayaw|dance|mag ?exercise|ehersisyo|basketball|volleyball)\b/, 'exercise'],
  [/\b(lumangoy|langoy|mag ?swimming|beach|pool|magdagat|mag dagat|mag outing)\b/, 'swimming'],
  [new RegExp(`\\b(malamig|cold (water|drinks?)|iced?|ice water|softdrinks?|soda|halo ?halo)\\b.*\\b${PERIOD}\\b`), 'pamahiin cold drinks'],
  [new RegExp(`\\b(magpakulay|kulay ng buhok|hair dye|dye my hair|rebond|magpa ?rebond|magbuhos|hugasan ang buhok)\\b.*\\b${PERIOD}\\b`), 'pamahiin hair'],
  [/\b(magpalit|palitan|change|leave|keep)\b.*\b(napkins?|pads?|tampons?)\b|\b(napkins?|pads?|tampons?)\b.*\b(all day|buong araw|hours?|oras|how (long|often)|gaano)\b/, 'pads tampons product'],
  [/\b(natagusan|tinagusan|tinatagusan|i (keep )?leak(ed|ing)?|(leak(ed|ing|s)?|stain(ed|s)?|tagos)\b.*\b(pads?|napkins?|tampons?|period|regla|mens|pants|skirt|palda|uniform|sheets?))\b/, 'period leaked stain supplies'],
  // Pregnancy and prevention
  [/\b(mabubuntis|mabuntis|nabuntis|nakakabuntis|makabuntis|get pregnant)\b/, 'pregnant'],
  [/\bwithdrawal\b(?!.*\b(bank|atm|gcash|maya|money|cash|limit|fee)\b)|\bpull ?out method\b|\b(kontraseptibo|contraceptives?)\b/, 'contraception withdrawal'],
  [/\b(take|use|gumamit|mag)( \w+){0,2} (pt|pregnancy test)\b/, 'pregnancy test missed'],
  [/\b(rash|rashes|nagka ?rashes|pantal)\b.*\b(napkins?|pads?)\b/, 'pads product'],
  [/\b(magpa ?check ?up|magpatingin|check ?up|ob ?gyne?)\b/, 'magpatingin doctor clinic'],
  [/\b(preggy|preggo|jontis)\b/, 'pregnant buntis'],
  // Health in general
  [/\b(migraines?)\b/, 'headache'],
  [/\b(covid|corona ?virus|vaccin\w*|booster|bakuna\w*|nabakunahan|nagka ?covid|nagkasakit|dengue)\b/, 'covid vaccine illness'],
  [/\b(underweight|overweight|payat|pumayat|namayat|tumaba|mataba|obese)\b/, 'weight bmi'],
  [/\b(antibiotics?|antidepressants?|steroids?)\b/, 'medicines medication'],
  [/\b(fertile|obulasyon|nag ?o?ovulate|ovulating)\b/, 'ovulation fertile'],
];

/** Makati is a city as well as the word for itchy. */
const MAKATI_CITY = /\b(sa|papuntang|papunta|taga|pa|in|to|from) makati\b/g;

/** What the question says, followed by the library's words for the same things. */
export function inLibraryWords(question: string): string {
  const said = question.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim().replace(MAKATI_CITY, '$1');
  const extra = WORDS.filter(([re]) => re.test(said)).map(([, words]) => words);
  return extra.length ? `${said} ${extra.join(' ')}` : said;
}

/**
 * Meanings that single words cannot carry, or that must never go to the wrong
 * topic. Checked in order, before the closest topic is looked up.
 */
/** "Down there", in the words people use for it. */
const DOWN = '(pwerta|puwerta|puerta|ari|pepe|pempem|kiki|vagina|private part|down there|baba|ibaba|singit)';
const COMING = '(bago|before|pag malapit|kapag malapit|malapit na|pag parating|kapag parating|parating na)';
const ARRIVE = '(datnan|dinatnan|magkaron|magkaroon|magkameron|reglahin|magregla|magkaregla|regla|mens|period|dalaw|dumating)';
const LESS = '(light|lighter|short|shorter|less|scanty|konti|kaunti|kakaunti|unti|onti|mahina|humina)';
const AFTER = '(after|every time|when|during|pagkatapos|tuwing|kapag|pag|matapos|habang)';
const DIRECT: readonly (readonly [RegExp, string])[] = [
  [/\b(if|kung|kapag|pag)\b.*\b(positive|negative)\b.*\b(pt|test)\b|\b(if|kung|kapag|pag)\b.*\b(pt|test)\b.*\b(positive|negative)\b/, 'missed-period-test'],
  [/\bsex\b.*\b(yesterday|last night|kagabi|kahapon|kanina|today)\b.*\b(pregnant|buntis|mabuntis|mabubuntis)\b/, 'emergency-contraception'],
  [/\b(hindi|di|didnt|did not|wala|walang|no|skipped|missed)\b( \w+){0,4} (niregla|nireregla|dinatnan|regla|mens|period)\b( \w+){0,2} (last month|this month|nakaraang buwan|noong nakaraang buwan|ngayong buwan)\b/, 'missed-period'],
  [/\b(regla|period|mens)\b( \w+){0,3} (1|2|one|two|isang|dalawang|1 to 2) (day|days|araw)( \w+)? (lang|only)\b/, 'light-periods'],
  [/\b(travel|b[iy]+ahe)\b.*\b(delayed|late)\b/, 'travel'],
  [/\b(i ?m|i am) (9|1[0-2]) and\b.*\b(have|got|started)\b.*\b(regla|period|mens)\b/, 'first-period'],
  [/\b(nilalagnat|lagnat|may lagnat)\b/, 'fever'],
  [/\bday [1-9]\b.*\b(heavy|malakas)\b|\b(heavy|malakas)\b.*\bday [1-9]\b/, 'heavy-bleeding'],
  [/\b(weigh|underweight|lost weight|pumayat|payat|\d\d ?(kg|kilos?))\b.*\b(period|regla|mens)\b/, 'weight-cycles'],
  [/\b(nag ?t?try|nagta try|sinusubukan|gusto)\b.*\b(magka ?baby|magka ?anak|mabuntis)\b/, 'trying-to-conceive'],
  [/\b([89]|1[0-2]) (pa lang|palang|years old|yo|taong gulang|na)\b.*\b(may|meron|nagka|have|got|started|nagkaroon)\b.*\b(regla|period|mens)\b/, 'first-period'],
  [/\bbefore (my |the )?(period|mens|regla)\b.*\b(sad|cry\w*|moody|irritable|angry|anxious|emotional|down|depressed)\b/, 'pms'],
  // Bleeding after sex is always worth a check, so nothing reassuring may be shown for it.
  // "Can I have sex while bleeding?" is a different question: there the sex comes after the word.
  [new RegExp(`\\b${BLOOD}\\b( \\w+){0,4} (after|every time|pagkatapos|tuwing|matapos|kapag|pag)( \\w+){0,4} ${SEX}\\b`), 'bleeding-after-sex'],
  [new RegExp(`\\b(after|every time|pagkatapos|tuwing|matapos)( \\w+){0,4} ${SEX}\\b.*\\b${BLOOD}\\b`), 'bleeding-after-sex'],
  [/\bpost ?coital\b/, 'bleeding-after-sex'],
  [new RegExp(`\\b${SEX}\\b( \\w+){0,3} (hurts?|is painful|painful|masakit)\\b|\\b(masakit|painful|hurts?|sakit)( \\w+){0,4} ${SEX}\\b|\\bpain( \\w+){0,2} ${AFTER}( \\w+){0,2} ${SEX}\\b`), 'painful-sex'],
  [new RegExp(`\\b(can|could|may|is it|ok|okay|safe|pwede|pwedeng|bawal)\\b( \\w+){0,5} ${SEX}\\b( \\w+){0,2} (on|during|while|with|pag|kung|kapag|habang|may)( \\w+){0,3} ${PERIOD}\\b`), 'sex-during-period'],
  [new RegExp(`\\b${LESS}\\b( \\w+){0,3} (period|periods|regla|mens|flow|dugo|bleeding)\\b(?! pain)|\\b(period|periods|regla|mens|flow)\\b( \\w+){0,4} (so |very |really |too |super |much |getting |ang |lang )?${LESS}\\b`), 'light-periods'],
  [new RegExp(`\\b(period|periods|regla|mens)\\b.*\\b(only|just|lang)\\b.*\\b(1|2|one|two|isang|dalawang|isa|dalawa) (days?|araw)\\b|\\b(1|2|one|two|isang|dalawang) (day|days|araw) (lang|only)\\b.*\\b(period|regla|mens)\\b`), 'light-periods'],
  [/\b(bled|bleeding|dinugo|niregla)\b( \w+){0,3} (1|2|one|two|isang|dalawang) (day|days|araw)\b/, 'light-periods'],
  [/\b(1[0-7]|twelve|thirteen|fourteen|fifteen) (years old|yrs? old|and|na ako|taong gulang|yo)\b.*\b(period|regla|mens)\b/, 'first-period'],
  [/\b(twice|two times|2 times|2x|dalawang beses)\b.*\b(month|buwan|period|regla|niregla|nireregla|mens)\b/, 'irregular-periods'],
  [new RegExp(`\\b(ilang araw|gaano katagal|how (long|many days))\\b.*\\b(normal\\w*|dapat|usual\\w*|supposed|should)\\b.*\\b${PERIOD}\\b|\\bnormal\\b.*\\b${PERIOD}\\b.*\\b\\d+ (days|araw)\\b`), 'normal-cycle'],
  [/\b(pills?|contracepti\w+|birth control|depo|implant|injection)\b.*\b(weight|fat|taba|tumaba|nakakataba|tataba)\b|\b(weight|nakakataba|tumaba|tataba)\b.*\b(pills?|contracepti\w+|birth control|depo|implant|injection)\b/, 'birth-control-periods'],
  [new RegExp(`\\b(pregnant|mabubuntis|mabuntis|nakakabuntis|buntis)\\b( \\w+){0,6} (during|on|while|right after|pag|kung|kapag|habang)( \\w+){0,3} ${PERIOD}\\b`), 'sex-during-period'],
  [/\b(foods?|pagkain|kainin|eat)\b.*\b(help|helps|good|makakatulong|mabuti|best)\b.*\b(pain|cramps?|period|puson|regla|mens)\b/, 'diet-nutrition'],
  [/\b(negative)\b.*\b(pt|test|tests)\b|\b(pt|test|tests)\b.*\bnegative\b/, 'missed-period-test'],

  // Bleeding once periods have stopped for good always needs a check
  [/\b(menopause|menopausal|menopos)\b.*\b(dugo|dinugo|dinudugo|nagdugo|bleed\w*|bled|spotting)\b.*\b(ulit|muli|again)\b|\b(menopause|menopausal|menopos)\b.*\b(tapos|pero|but|then|after|pagkatapos)\b.*\b(dugo|dinugo|dinudugo|nagdugo|bleed\w*|bled|spotting)\b|\b(tumigil|huminto|stopped|natapos|wala)\b.*\b(years?|taon)\b.*\b(dugo|dinugo|dinudugo|nagdugo|bleed\w*|bled|spotting|niregla)\b/, 'menopause'],
  // Emergency contraception only works for a few days, so it must not be missed
  [/\b(nabutas|napunit|nasira|natanggal|naiwan|broke|broken|ripped|tore|slipped|burst)\b.*\bcondoms?\b|\bcondoms?\b.*\b(nabutas|napunit|nasira|natanggal|naiwan|broke|broken|ripped|tore|slipped|burst)\b/, 'emergency-contraception'],
  [/\bmorning after\b|\b(gamot|inumin|iinumin|pill|pills|take|drink)\b.*\b(after|pagkatapos|matapos)\b.*\b(di|hindi|not|para)\b.*\b(mabuntis|mabubuntis|pregnant)\b/, 'emergency-contraception'],

  // Filipino and Taglish ways of saying it that hold no word a topic lists
  [new RegExp(`\\b(kati|kating kati|makati|nangangati|kinakati)\\b( \\w+){0,4} ${DOWN}\\b`), 'yeast-infection'],
  [/\b(mahapdi|hapdi|humahapdi|masakit|sumasakit)\b.*\b(wiwi|umihi|umiihi|pag ihi|jingle)\b|\b(wiwi|ihi|umihi|umiihi)\b.*\b(mahapdi|hapdi|humahapdi|masakit)\b/, 'uti'],
  [/\b(masakit|sakit|sumasakit|mahapdi)\b.*\b(pinapasok|ipinasok|ipapasok|penetration|nakikipagtalik|nakikipag ?sex)\b/, 'painful-sex'],
  [/\b(balakang|likod|hita|binti|legs?|thighs?)\b.*\b(binibiyak|nangangalay|ngalay|ngawit|nangangawit|masakit|sumasakit|sakit)\b|\b(binibiyak|nangangalay|ngalay|ngawit|nangangawit|masakit|sumasakit|sakit)\b( \w+){0,4} (balakang|likod|hita|binti|legs?|thighs?)\b/, 'back-leg-pain'],
  [new RegExp(`\\b(bigat|mabigat|hinihila|humihila|kumikirot|kirot)\\b.*\\b(puson|ibaba|pelvis)\\b`), 'cramps'],
  [/\b(parang )?(lobo|bloated|kabag|kinakabag|lumolobo|busog na busog)\b.*\b(tiyan|tyan|puson|regla|mens|period|magkaron|magkaroon|datnan)\b|\b(tiyan|tyan)\b.*\b(lobo|lumolobo|malaki|kabag)\b/, 'digestion-bloating'],
  [new RegExp(`\\b(tumataba|tumaba|nadagdagan( ang)? timbang|bumibigat|gain weight)\\b.*\\b${COMING}\\b.*\\b${ARRIVE}\\b`), 'digestion-bloating'],
  [new RegExp(`\\b(ayoko|ayaw ko|naiinis|bad ?trip|sensitive|different person|not myself|parang ibang tao)\\b.*\\b(${COMING}|week before)\\b`), 'mood-changes'],
  [/^(?!.*\b(buntis|pregnant|delayed|late|regla|bukol)\b).*\b(kinakabahan|kabado|nababalisa|balisa|nerbyos|nerbiyos|anxious)\b/, 'anxiety-worry'],
  [/\b(umiikot|room spins?|spinning)\b/, 'dizziness'],
  [/\b(putla|maputla|namumutla|hinihingal|hingal)\b/, 'anaemia'],
  [/\b(ulam|pagkain|kainin|foods?)\b.*\b(pampadagdag|dagdag|pangdagdag|para)\b.*\b(dugo|iron)\b/, 'iron-food'],
  [/\b(chocolate|tsokolate|kape|brown|itim|black|maitim|dark|pink|orange)\b.*\b(lumabas|lumalabas|dugo|regla|mens|period|napkin|discharge)\b(?!.*\b(gusto|crave|kain|inom)\w*)|\b(dugo|regla|mens|period)\b( \w+){0,4} (kulay|itim|maitim|brown|black|pink|orange)\b/, 'period-colour'],
  [/\b(parang atay|parang laman)\b.*\b(lumabas|lumalabas|cr|banyo|napkin|regla|dugo)\b|\b(lumabas|lumalabas)\b.*\b(parang atay|parang laman)\b/, 'clots'],
  [/\b(malagkit|madulas|parang (sipon|puti ng itlog|uhog)|stretchy|egg white)\b.*\b(lumabas|lumalabas|discharge|panty)\b|\b(lumabas|lumalabas|discharge)\b.*\b(malagkit|madulas|parang (sipon|puti ng itlog|uhog)|stretchy|egg white)\b/, 'cervical-mucus'],
  [/\b(gusto|puro|hilig|naglalaway)\b.*\b(chocolate|tsokolate|chips|matamis|maalat|sweets)\b/, 'cravings'],
  [/\b(feminine wash|fem ?wash|douche|douching|ph ?care)\b|\b(sabon|sabunin|hugasan|maghugas|linisin)\b.*\b(pwerta|puwerta|ari|pepe|pempem|vagina)\b/, 'hygiene'],
  [/\b(tinutubuan|tumutubo|marami|ang dami|excess)\b.*\b(buhok|balahibo|bigote|balbas|facial hair)\b.*\b(regla|regular|mens|period|baba|mukha|pcos)\b/, 'pcos'],
  [/\b(goiter|hyperthyroid\w*|hypothyroid\w*|thyroid)\b.*\b(regla|mens|period|cycle)\b/, 'thyroid-periods'],
  [/\b(tumigil|huminto|nawala|nawawala|stopped)\b.*\b(depo|injectables?|implant|injection|turok)\b|\b(depo|injectables?|implant|injection|turok)\b.*\b(tumigil|huminto|nawala|nawawala|stopped)\b/, 'implant-injection'],
  [/\b(nag ?diet|nagda ?diet|pumayat|namayat|lost weight)\b.*\b(nawala|tumigil|niregla|regla|mens|period)\b/, 'weight-cycles'],
  [/\b(nagkasakit|nilagnat|nagka ?covid|na ?ospital)\b.*\b(nadelay|delayed|late|nagulo|regla|mens|period)\b/, 'illness-cycle'],
  [/\b(sasabihin|sabihin|ipapaintindi|ipaliwanag|magsabi|tell|explain)\b.*\b(jowa|boyfriend|girlfriend|bf|gf|asawa|partner|husband|wife)\b/, 'talking-to-partner'],
  [/\b(di|hindi) (pare ?pareho|pareho|pantay)\b.*\b(dating|regla|mens|period|cycle)\b/, 'irregular-periods'],
  [/\b(gusto|want)\b.*\b(magka ?baby|magka ?anak|magbuntis|have a baby)\b/, 'trying-to-conceive'],
  [/\b(nakakahiya|nahihiya|hiya|embarrass\w*)\b.*\b(bumili|pagbili|buy\w*)\b/, 'talking-to-adults'],
  [/\bpap ?smear\b|\bpapsmear\b/, 'cervical-screening'],
  [/\b(heating pad|hot compress|mainit na (tubig|bote|tuwalya)|warm compress)\b.*\b(puson|regla|cramps?|mens|period)\b|\b(kailangan|need|okay|pwede|nakakatulong|makakatulong|does)\b.*\b(heating pad|hot compress|warm compress)\b/, 'pain-relief'],
  [/\b(dadalhin|dapat dalhin|itatanong|dapat itanong|tatanungin|what to (ask|bring))\b.*\b(ob|obgyn|doktor|doctor|check ?up|clinic)\b/, 'doctor-visit-prep'],
  [/\b(sasabihin|sabihin|ipagtapat|magsabi|tell)\b.*\b(mama|nanay|mommy|papa|tatay|daddy|magulang|teacher|mom|dad|parents?)\b.*\b(regla|dinatnan|mens|period|dalaw)\b/, 'talking-to-adults'],
  [/\b(nagpapasuso|nagpapadede|nagpapa ?breast ?feed|breast ?feeding)\b/, 'breastfeeding-periods'],
  [/\b(nagtatry|nagta ?try|sumusubok|trying|sinusubukan)\b.*\b(buwan|months?|taon|years?|baby|anak|mabuntis)\b|\b(buwan|months?|taon|years?)\b.*\b(nagtatry|nagta ?try|sumusubok|trying|sinusubukan)\b.*\b(wala|baby|anak|mabuntis|pregnant)\b/, 'trying-to-conceive'],
  [/\b(pinapawisan|pinagpapawisan|pawis|hot flash\w*|night sweats?)\b.*\b4\d\b|\b4\d\b.*\b(pinapawisan|pinagpapawisan|pawis|hot flash\w*|night sweats?|menopause)\b|\bmenopause\b.*\b4\d\b/, 'perimenopause'],
  [/\b(stress\w*|puyat|thesis|exams?|finals|deadline)\b.*\b(late|delayed|delay|nadelay|hindi dumating|wala pa)\b/, 'stress-cycle'],
  [/\b(undies|underwear|panty|bed ?sheets?|kumot)\b.*\b(stain\w*|mantsa|namantsahan|leak\w*|tagos\w*)\b/, 'pads-tampons'],
];

/** The topic a question must go to whatever its other words suggest, if there is one. */
export function directTopic(question: string): string | null {
  const said = question.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return DIRECT.find(([re]) => re.test(said))?.[1] ?? null;
}
