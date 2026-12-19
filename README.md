# Buzzilion

A Krillion-style daily quizbowl game built from real high school tossups.

## Play locally
Double-click `index.html`. It works straight from the folder (no server needed).

## Files
(8-bit edition)
- `index.html`, `style.css`, `game.js`: the game
- `data/bank.js`: the question bank (7,789 tossups: HS tossups incl. pop culture, plus 702 college-level hidden bonus questions; the Daily draws from 2018+ HS sets) and the pre-scheduled Daily Buzz rounds (420 days from 2026-12-18; day 1 is frozen)
- `data/freq.js`: Frequency mode prompts with QBReader answer counts, and the Daily Frequency schedule; each daily mirrors the Daily Buzz category mix and hides one secret "One in a Buzzilion" answer
- `data/checker.js`: QBReader's open-source answer checker (qb-answer-checker, ISC), bundled for the browser
- `tools/build_bank.py`: pulls power-marked HS tossups (difficulty 2-5, no Pop Culture) from the QBReader API into `raw/recent.json` (2020+) and `raw/classic.json` (2012-2019)
- `tools/make_bank.py`: merges the pools plus `raw/illinois_*.json` (Illinois Masonic state/sectionals, 2020-2026) and schedules the daily rounds into `data/bank.js`

- `tools/build_extra.py`: pulls pop culture HS tossups (`raw/trash.json`), very hard college tossups for the hidden bonus question (`raw/bonus.json`) and QBReader answer frequency lists (`raw/freq/`)
- `raw/more.json` (from `build_extra.py`): extra 2018+ HS tossups so no category runs dry in the Daily schedule
- `tools/fetch_altsub.py`: looks up which "Other Science" tossups are Math or Computer Science (`raw/altsub.json`), so they never take the Science slot
- `tools/fetch_clue_counts.py`: searches QBReader for how many tossups and bonuses mention each Frequency answer (answer or clue) into `raw/clues.json`
- `tools/freq_prompts.txt`: the Frequency prompts and candidate answers (add more here); `tools/make_freq.py` turns them into `data/freq.js`

## Refresh the bank
    python3 tools/build_bank.py raw
    python3 tools/build_extra.py raw
    python3 tools/fetch_altsub.py raw
    python3 tools/make_bank.py raw data/bank.js      # keeps today's Daily (day 1) frozen
    python3 tools/fetch_clue_counts.py tools/freq_prompts.txt raw
    python3 tools/make_freq.py tools/freq_prompts.txt raw data/freq.js

Questions are copyright their writers and editors; this is for personal practice.
