# Green Belt Daily

A small web app that gives you five CSSC Six Sigma Green Belt practice questions every day, drawn from a 150-question bank.

Live: https://xenhtm.github.io/green-belt-daily/

## What it does

- **Today** shows the day's set of five questions. Tap an option and it marks your pick and the right answer, then explains why. Your answers are saved in the browser on that device.
- **Practice** lets you work through the whole bank, filtered by DMAIC phase, or just the questions you got wrong.
- **Progress** shows how much of the bank you have answered, your correct rate, your streak, and accuracy per phase.

## How the daily update works

`daily.json` holds the rotation: a shuffled order of the question ids, a start date, and one entry per day with the ids served that day.

`.github/workflows/daily.yml` runs `build-daily.mjs` every day at 00:10 Doha time (21:10 UTC) and commits the new days. The script always fills through *tomorrow*, so a missed run never leaves a gap, and when the bank has been used up (30 days at 5 a day) it reshuffles and starts a new round.

Run it by hand any time:

```
node build-daily.mjs
```

Change the number of questions per day by editing `perDay` in `daily.json` (then the next run recalculates the sets).

## Files

```
index.html                  page shell
styles.css                  styling
app.js                      the whole app (no build step, no dependencies)
questions.json              the 150 questions, grouped by phase and topic
daily.json                  the daily rotation and the log of days served
build-daily.mjs             extends the log; run by the daily workflow
.github/workflows/daily.yml the daily job
```

## The bank

150 original practice questions in the CSSC Green Belt style: Define 26, Measure 36, Analyze 42, Improve 26, Control 20. Each has four options, one correct answer and a short explanation.

Exam facts the page quotes: 100 questions, multiple choice and true/false, open book, 2 hours, pass at 280 of 400 points, $195 standard fee. Not affiliated with CSSC.
