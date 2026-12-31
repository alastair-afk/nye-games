# NYE games

Five New Year's Eve games for two families: a laptop on the TV, a phone or iPad per family.
All are original games (own names, look, sounds and questions). Open `/` to choose one.
Whichever game's big screen was opened last is "on": the families' devices follow it by themselves.
Nobody has to be the host: Start and Next are on the families' devices.

## Make it your own

1. Install [Node.js](https://nodejs.org) 18 or newer, then in this folder run `npm install` and `npm start`.
2. Open `http://localhost:3000/` on the laptop. Phones on the same wifi use the address printed in the terminal
   (or put it on any Node host, such as Railway, and everyone uses that address).
3. Set your families with two environment variables before starting:
   - `TEAM_NAMES`: the two family names, e.g. `The Smiths|The Joneses`.
   - `FAMILIES`: who is in each family, in the same order, e.g.
     `Mum:mum,Dad:dad,Sam:child|Mum:mum,Dad:dad,Alex:child,Robin:child` (roles are `mum`, `dad`, `child`).
     Only Family Mind Readers uses this, and families can also fix their list on their device before starting.
4. Change the questions by editing the JSON files: `questions.json` (survey game), `know-questions.json`,
   `draw-words.json` and `guess-questions.json`. `npm test` checks the rules still hold.

No accounts, database or keys are needed. Scores are kept in memory and in one small file in the temp folder.

# Midnight Showdown

A family survey game: two teams, one board, the most popular answers win.
Eight questions are scored from real published polls (shown on screen); the rest are estimates.

## Screens

| Address  | What it is                                              |
|----------|---------------------------------------------------------|
| `/tv`    | The big screen. Open on the laptop plugged into the TV. |
| `/play`  | A team's iPad or phone: buzzer, answer box, Start/Next. |
| `/host`  | Optional referee page (needs the PIN). Nobody has to use it. |

## How a game goes

1. Each team scans its square on the big screen. Press **Start** on either device.
2. **Buzz-in**: the question appears; fastest finger on the buzzer answers first. Best answer wins the board and chooses play or pass.
3. **Play the board**: type answers one at a time. Three wrong answers and the other team gets one go to steal the pot.
4. Later rounds are worth double. After the last round the winners can play the **Midnight Dash**: two players, five questions each against the clock, 200 points for the jackpot.

The game checks answers itself (it forgives typos, plurals and different wordings) and moves itself along.
Space bar on the laptop also presses "next"; move the mouse for the control bar (rounds, answer clock, swap question).

## Run it

    npm install
    npm start          # then open http://localhost:3000/tv

Settings (environment variables): `PORT`, `HOST_PIN` (referee PIN; a random one is printed if unset),
`TEAM_NAMES` (e.g. `Reds|Blues`; teams can rename themselves on their device).

## Questions

`questions.json`: each answer is `[text on the board, points, "other words that also count"]`.
`npm test` checks every answer and alias still finds its own answer after an edit.

# Family Mind Readers

How well do you know Mum, Dad and the kids?

| Address      | What it is                                   |
|--------------|----------------------------------------------|
| `/know/tv`   | The big screen.                              |
| `/know/play` | A family's iPad or phone (one each is enough). |

1. **Round 1, Mum. Round 2, Dad. Round 3, the kids.** Five questions a round, both families at once.
2. The person in the hot seat answers about themselves in secret, then hands the device over.
   The kids guess what Mum or Dad said; in round 3 the parents guess what the child said
   (with two children they take turns in the hot seat).
3. The big screen reveals both answers. A match is 10 points.
4. The last question of each round is typed and worth 20. If the two answers aren't word-for-word
   the same, the **other family** decides whether it's a match.

`FAMILIES` says who is in each family, in the same order as `TEAM_NAMES`:
`Mum:mum,Dad:dad,Sam:child|Mum:mum,Dad:dad,Alex:child`. Families can also fix their list on their device before starting.
Questions are in `know-questions.json`; `{name}` becomes whoever is in the hot seat.

# Scribble Rush

`/draw/tv` and `/draw/play`. The families take turns (three each, 60 seconds a turn).
One person draws a secret word on the family's device; the drawing appears live on the big screen and
the rest of their family shout out what it is. The artist taps **Got it!** for a point and a new word
(up to three skips a turn). The other family's device shows the word too, so they can keep watch:
no letters, no numbers, no talking, no pointing. Words are in `draw-words.json`.

# Countdown Clash

`/dash/tv` and `/dash/play`. One big button on each family's device, three events, 10 points a go:

1. **Rocket Race** (3 goes): most taps in 10 seconds.
2. **Stop the Clock** (3 goes): the clock vanishes after 3 seconds; stop it closest to the target (10, 7, then 13 seconds).
3. **Wait For It** (5 goes): first to tap after it turns green. Tap too soon and the other family gets the points.

# Closest Call

`/guess/tv` and `/guess/play`. The higher-or-lower numbers game: eight questions, every answer a number.
Both families secretly type a number on their device and lock it in (60 seconds). The big screen shows the
two guesses, says whether the real answer is higher, lower or in between, then shows it. Closest gets
10 points, a dead heat gives 10 each, and a guess that is exactly right earns 10 more.
Questions are in `guess-questions.json` (`year: true` shows the number without a comma).
