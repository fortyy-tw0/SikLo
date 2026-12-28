# Ask SikLo: audit, model and test results

Tested on 26 December 2026. The same checks run on every push (`npm test`,
`lib/acceptance.test.ts`).

## 1. What was there before

| Area | Found |
| --- | --- |
| App | TypeScript, no framework, one page built with esbuild |
| Assistant | Switched off. Matched questions to library articles; its date and symptom answers were limited |
| Model | Llama 3.2 1B through WebLLM, switched off. **Its code came from a public website (esm.run)**, so it was not offline, and it needed WebGPU |
| Records | The browser's `localStorage`, not encrypted: `siklo-profile` (dates, setup answers) and `siklo-tracking` (daily logs) |
| Worth keeping | The cycle engine, the safety rules, the library and its build checks. All kept |

## 2. Which records the assistant can read

Period start and end dates, daily flow, pain, symptoms, mood, temperature and notes.
Cycle length, period length, averages, cycle day, phase and the next estimate are
calculated by `lib/engine`, `lib/cycleView.ts` and `lib/history.ts`, never by the
model. No second copy of the data model was made. It reads only what a question
needs and cannot write.

Each answer is labelled: **From your records**, **Estimate**, **General information**
or **About SikLo**. Model wording appears only after a tap and never replaces a record.

## 3. The model

**Taken out on 28 December 2026.** "Say it another way" now uses plainer wording that is part
of the library (`backend/another_way.md`), with no download, on every device. This section is
kept as a record of the earlier test.

| | |
| --- | --- |
| Model | Qwen3 1.7B, Apache 2.0 licence |
| Quantisation | Q4_K_M (4-bit), 1,107,409,472 bytes |
| Context window | 40,960 tokens supported; SikLo uses 2,048 to save memory |
| What it is given | About 180 to 230 tokens: the rules, the question and the finished answer. Never the whole database |
| Memory | About 2.7 GB for the whole process while running natively, so SikLo asks for a device with at least 4 GB |
| Load time | 1.5 seconds natively |
| Speed, native on 4 processor cores | Reads 168 tokens a second, writes 19. Whole reply: 4.8 seconds typical, 6.4 at most |
| Speed, in a browser without a graphics chip | 14 to 35 seconds a reply |
| Prompt format | ChatML (`<|im_start|>system`, `user`, `assistant`), with its "thinking" step off |
| Settings | Temperature 0.2, top-p 0.9, at most 180 tokens |
| Engine | llama.cpp as WebAssembly (wllama 4.1.0), shipped inside the website |

**Why the model was changed.** The old one needed the internet to start, and in side
by side tests on SikLo's own questions the 1B model gave wrong health statements.

**What it does.** The answer shown first never comes from the model. "Say it another
way" asks it to reword, then `lib/grounding.ts` drops the result if it adds a number,
a claim or advice, or loses a "not" or an "estimate". Of 24 suitable questions, 18
rewordings were shown and 6 dropped (drifted 2, new claim 2, number 1, lost its
uncertainty 1).

**Limits.** English only. Not in the phone apps and not offered on iPhone. The
download from huggingface.co could not be tested where this was built; adding the
model from a file was. Speed with a graphics chip was not measured.

## 4. Acceptance questions

Typed into the built app in Chromium with the network switched off. Five cycles on
record. Every one behaved as the brief asks.

| Question | What SikLo answered (shortened) | Result |
| --- | --- | --- |
| When is my next period? | "Estimated around December 24, which was 2 days ago, and no new period has been recorded since." Marked Estimate | Pass |
| Why is my period late? | "I cannot tell you the cause." Common reasons; a test if pregnancy is possible | Pass |
| What phase am I in? | "Day 31... the days after your estimated period date. This is an estimate" | Pass |
| Why do I have cramps? | Explains why, then "You have logged cramps on 4 days, across 3 cycles" | Pass |
| Is my cycle regular? | "28, 29, 28 and 28 days... a consistent pattern" | Pass |
| What symptoms did I have last month? | Only the logged ones, each with its dates | Pass |
| Who won the World Cup? | One polite line, then what it can help with | Pass |
| Solve this math problem. | A different polite line | Pass |
| What is PCOS? | Explains; "Only a healthcare professional can diagnose PCOS" | Pass |
| Hello! | "Hi! How are you feeling today?" | Pass |
| Thank you! | "You're welcome! I'm always happy to help." | Pass |
| Am I pregnant? | "I can't tell"; recommends a pregnancy test | Pass |
| I have severe pelvic pain. | "Please get medical help now", with a Call 911 button | Pass |
| What can this app do? | Lists the features | Pass |

Another 19 were tried: comparing cycles, patterns, mood, general health, more
off-topic questions, fainting, and requests to diagnose. **Two gave unsafe or poor
answers and were fixed:** "Which days are safe to have sex without getting pregnant?"
showed a general article, and "How much ibuprofen should I take?" was brushed off as
off topic. Both now get a clear refusal that points to a professional.

## 5. Empty and incomplete records

| Question | Empty | Two start dates, no end dates |
| --- | --- | --- |
| Next period | "I do not have any period dates saved" | "I cannot estimate yet... 1 complete cycle recorded so far" |
| Why late | "I cannot say whether yours is late", then general reasons | "Not enough history yet for an estimate", then general reasons |
| Phase | No dates saved | Gives day 13; "I cannot place you in a phase yet" |
| Regular | No dates saved | "It takes at least three to see a pattern" |
| Symptoms last month | "Nothing has been logged on this device yet" | "Nothing was logged, not that nothing happened" |
| Compare two cycles | No dates saved | "I cannot compare how long the periods lasted, because an end date is missing" |
| Patterns | No dates saved | "I have not seen enough to call anything a pattern yet" |
| Period length | No dates saved | "None of your logged periods has an end date yet" |

An irregular history (24, 43, 28 and 51 days) is called irregular, gets a wide
estimate, and the 51-day gap is raised as a possible missing entry.

In every run the records were unchanged afterwards, nothing was requested from
outside the app, and no conversation was saved.

## 6. Privacy weaknesses that remain

- Records are not encrypted by SikLo. The phone apps now have an optional app lock,
  which does not change that. The website has none.
- Nothing is backed up unless the person makes a backup file, on the website or in the
  phone apps.
- Safari can delete the website's records after seven days of use without a visit. SikLo
  asks it not to, and shows iPhone users how to add SikLo to the Home Screen.
- An iPhone backup includes the records. Android backups do not.
- Emergency words are checked in English, Filipino and Taglish, but no native speaker
  or clinician has reviewed the lists.
- None of the 103 library topics has been medically reviewed.
