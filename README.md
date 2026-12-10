# clean-lists

**Listas limpias en un solo archivo** (sample 5 of 8): drop several messy customer lists, get one master list. Repeats that are
obvious are merged without asking; the doubtful ones appear one at a time, side by side, with a one-click answer; every merge can be
undone; the master list and the change log can be downloaded. It is a **sample** of what can be built, shown on the site with invented data;
each real project is built for its own case. The promise is "clean, with a quick review", never "no mistakes".

## How two rows are compared (`src/normalize.js`, `src/match.js`)

| Step | Rule |
|---|---|
| Phone | digits only; `+52`, `52`, `521`, `044`, `045` dropped; valid if exactly 10 digits and not all the same digit. Otherwise it is flagged "dudoso", never guessed. |
| E-mail | trimmed, lower case; valid if it looks like `name@domain.tld`. Otherwise flagged. |
| Name | trailing "S.A. de C.V." style suffixes dropped; for comparing: no accents, no capitals, no punctuation, abbreviations spelled out (`Com.` → comercial). |
| Name similarity | word by word, so order does not matter; one clearly different word caps the result (`Abarrotes Ruiz` vs `Abarrotes Ortiz` is 0.80, two businesses). Swapped neighbouring letters count as one slip. |

| Situation | Result |
|---|---|
| Same phone or e-mail **and** names at least 0.75 alike | merged alone |
| Names at least 0.92 alike and nothing contradicting (no different phone or e-mail) | merged alone |
| Same phone or e-mail but a different name; almost the same name but a different phone/e-mail; names 0.82 to 0.92 alike | goes to review |
| Anything else | different customers |

The thresholds are `THRESHOLDS` in `src/match.js`. A review item is one pair of customers however many rows suggest it; "no" silences that
whole pair. Merging chains (A=B, B=C makes A=C) is by design; undoing a sure merge dissolves its whole group.

The master record shows the best-spelled name (the one made of the words most rows use, with accents, not in capitals), the most common
phone and e-mail, the other values it had, flagged wrong values, and where every row came from.

## Known limits

Two rows of the same customer with two slips each in the name and no phone or e-mail in common are not linked (the sample has exactly one,
and the test says so). Matching never reads meaning: "Súper Sánchez Hermanos" and "Súper Sánchez" are different unless they share a contact.

## Commands

```bash
npm test                # 18 tests: normalization tables, similarity, the five rules, no false sure merges against the generator's truth, a reviewer answering right ends with the true list, undo, change log, 20 000 rows, no network
npm run browser-test    # 11 real-browser checks (Edge from WSL): the review clicked through with the truth, undo, downloads, lists with other columns, phone width, privacy
npm run serve           # http://127.0.0.1:4200/index.html  (add ?sample to skip the first screen; &tab=maestra or &tab=cambios)
npm run shots           # phone and desktop screenshots into demo/screenshots/
npm run make-sample     # rebuild the five messy lists in data/ and tests/fixtures/truth.json (fixed seed, invented data)
```

Stack: plain ES modules, shared `web-kit` copied into `kit/`, no build step, CSP that only allows the page's own files.
