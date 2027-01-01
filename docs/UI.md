# User interface

What the lifter wants from each screen, and why v1 answers it as it does. How a
rule is computed, and what a screen shows exactly, is in the code the sections
point at.

- **v0** replaced a notes app: type in the session being trained, saved at once,
  synced when it ends.
- **v0.5** built every screen the lifter asked for, in the look they chose.
- **v1** keeps what v0.5 does and rebuilds how it looks and feels. In the
  lifter's words, v0.5 did what they wanted but was "not the smoothest nor
  cleanest experience", left them "a bit afraid of clicking the wrong thing",
  and did not behave as "a native iOS app" would.

## The lifter

- A powerlifter rebuilding after time off, with a competition far away. They
  train from a loose plan now; RPE targets and percentages of a reference max
  come back nearer a competition.
- They log each set right after racking it, with an RPE on every working set.
- Between sets the phone lies on the bench or the floor, read from one or two
  metres away.
- Outside the gym they plan the next session ahead (at lunch, filling in
  tonight's weights), check last time's numbers on the way to the gym, review
  progress about weekly, and show the app to friends and coaches.
- They build the next session by copying the last one and adjusting it, from a
  template, or from the weights the app suggests.
- Someone shown the app should notice three things equally: it looks like no
  other gym app, logging is fast, and the progress views are striking.

## Principles

**No tap to be afraid of.** Looking never changes anything: opening a set, a
session or a past week is always free. What removes or replaces something is in
a menu or behind a swipe, never beside a common target, and either gives an Undo
after or, where it cannot be rebuilt, asks before. An undo takes back only its
own change and keeps what was done since (`src/ui/session/undo.ts`). A form
closed by mistake keeps or asks about what was typed. A second tap of a double
tap, landing on what just came up, does nothing.

**The phone's own manners.** The lifter should never have to learn how this app
does something iOS already does: titles that shrink as the page scrolls, sheets
that drag down, "…" menus, swipes on rows, Back that returns to the same place on
the page, tabs that remember where they were. Where iOS and the myth compete, the
page is iOS and the myth is in the pictures.

**One thing to do.** A screen has one filled button, for what it is there for.
Everything else is quieter, or in the "…".

**Built for the gym.** One hand, a phone in portrait, a glance from the bench.
Tap targets are at least 44 points, 56 mid-session; the numbers being entered,
and the rest timer, are the largest things on screen.

**Nothing waits for the network, and nothing pretends.** A change shows at once
and is written to the device behind it. The app says "saved" only once the write
resolved; one that fails stays on screen, says so over everything else, and is
tried again until it lands (`src/ui/unsaved.svelte.ts`). Only setup waits on
GitHub.

**Derived numbers are computed where they are shown,** never saved
(`DECISIONS.md`): e1RM, records, volume, tonnage, suggestions.

## Identity

**A museum, and the pots in it.** The page is the museum: pale marble by day,
black glaze by night, the phone's own type, and one terracotta for whatever can
be tapped. The pots are red-figure Attic vases: a black panel with figures
reserved in clay, black in both modes, one to a screen, holding what is worth
looking at (the hill, the athlete, the chart, the rest).

**Or a palace wall.** The lifter liked two looks and asked for the choice, so
Settings offers both. The second is the Aegean fresco: cream plaster by day, deep
blue by night, its panels painted on the wall rather than set apart from it, blue
for what can be tapped and terracotta for the one thing to do next. A look changes
pigments and pictures, never where a thing is or what it says: the same tokens
hold both (`src/app.css`), and a picture is asked for by what it shows
(`src/ui/looks.svelte.ts`).

The phone's setting decides day or night unless the lifter has chosen in
Settings. Look and mode are device preferences that apply before first paint.

**Glass over it.** Whatever floats over the page (the tabs, the session's bar,
round buttons, menus, toasts, dialogs) is one pane of glass, as on the phone:
the colour and movement of what passes under come through, its words do not. Text
on it is deeper than on the page, to read over black glaze by day and clay by
night. It turns solid for whoever asks the phone for less transparency or more
contrast. A sheet, which holds what is being read, is solid under a header of
glass.

**Three voices.** San Francisco for the interface, since that is what the phone
speaks. New York, its serif, for the names of lifts and for every figure that is
data, so the log reads as a record rather than a form. Cinzel, inscription
capitals, for the four tab titles and the share card and nowhere else: large, it
is a carved inscription; small, on every label and button as v0.5 had it, it was
slow to read. Only Cinzel ships with the app; the other two are on the phone.

**The myth, dry and rare.** A session's progress is a boulder climbing a hill,
one notch per set, and a rest is its way back down. At the finish it reaches the
top: "The boulder is at the top." and, small, "One must imagine Sisyphos happy."
(Camus). With no session, Train says "The boulder is at the bottom again."
Nothing else jokes.

**One painter to a look.** Every figure on the pots is by the same hand: Sisyphos
pushing, walking back down, standing at the top and resting against his stone, and
a man in each of the three lifts. They are outlines in `src/ui/art/`, traced from
drawings made for the app, so they take the vase's own clay and glaze, stay sharp
at any size and move with the session. The fresco has the same scenes as paintings,
a day and a night of each, since a wall is grain and brush as much as outline;
what moves is drawn in either look, in its pigments. Pictures stand for the myth
and the lifts, never for a control.

**Tabs:** plain English in the bar (Train, History, Progress, More), the Greek
word as the screen's title: Askēsis, Historia, Athloi, Agora. Everything else is
plain English.

The design system is code: the tokens in `src/app.css` and the shared components
in `src/ui/kit/`.

## In the gym

**Entering a set.** One composer, docked under the thumb, holds the set in turn:
load and reps to step or to type on its own keypad, then the RPE, whose tap saves
the set. Two taps log a set that went as planned; the phone's keyboard, which
covers the session and moves the page, never comes up. It starts from the set
itself, else its target (a percentage resolved against the reference max in force
on the session's date, rounded to the plates), else the suggested weight, else the
previous set. RPE is never pre-filled. A warm-up takes Done instead of an RPE.
A set still to do can be kept with a figure
missing, or emptied, since at lunch the lifter may know the weight and not the
reps; it stays to do. Tapping another set puts that one in the composer; what was begun on the first
waits there (`src/ui/session/desk.ts`), and nothing reaches the log before the
save. v0.5 had two ways, typing in the row or a panel; each could change a set
the other was showing, which is where "afraid of clicking the wrong thing" came
from.

**The rest takes over.** Saving a working set turns the screen into the rest: a
clock readable from the bench, what was just saved with its Undo, the next set's
numbers, −15 s and +15 s (which change that exercise's target rest in the
session, and so sync), and one button to go on. At zero it turns to fired
terracotta and counts up. Closed, the rest goes on in the session's bar, and over
the tabs on any other screen. The rest is timed from the wall clock, so a locked
phone shows the right time on return.

**Target rest** is set per exercise in a template and carried into each
session; unset, it follows the exercise's tier (`REST_BY_TIER` in
`src/ui/rest.ts`).

**A set's other actions** are in its menu, by holding the row or by the
composer's "…": copy, paste (the load and reps, never the RPE, which is what that
set felt like), duplicate, move, warm-up, skip, remove. A swipe skips or removes. An
exercise has the same in its own "…".

**Moving things by hand** works as in the phone's own lists: a hold lifts the row
or the card's head and opens its menu, and a finger that then moves carries it
instead (`src/ui/kit/reorder.ts`). Sets, a session's exercises, a template's and
their rows of targets all move so, with an Undo. A card is taller than the
screen, so while one is carried every exercise is a line over the blurred page
(`src/ui/kit/ReorderLayer.svelte`). The menus keep Move up and Move down, for a
keyboard and for VoiceOver.

A long press never selects text anywhere in
the app; fields still do, since holding one is how the phone pastes into it.

**Warm-ups** are optional and quiet: smaller and muted, never counted for RPE,
volume or records. The app suggests a ladder toward the first working weight,
which the lifter adds by the rung or whole, or hides (`src/ui/warmup.ts`).

**Suggested weights** come from last time's RPE on that exercise against the
target RPE: a bigger jump when it was well under, a small one when on target,
the same weight when over. The suggestion says why ("+2.5: last @7.5 for a
target of 8"), whenever it is offered. One tap takes it for the set, another for
every set left that the plan asks the same of, since most days repeat one weight;
a back-off keeps its own. Never for pins or timed sets (`src/ui/suggest.ts`).

**Records in the moment.** A set of a competition lift that beats the best
weight at its rep count gets the laurel. Only the lifts taken to the platform
keep records, each stance its own (`records` in `src/metrics/definitions.json`:
low-bar squat, bench, sumo and conventional deadlift), so a laurel always means
the squat, bench or deadlift moved.

**How much of the work is done.** Beside the session's time, "5.2 of 8.4 stress": what is
lifted of what was asked, for whoever wonders whether to cut the last sets. It is in the
header, not on the hill, since between sets the lifter reads the next set and not this.

**Leaving and coming back.** A session is put away like a sheet and stays in
reach from a bar over the tabs. Ended by the phone, the app reopens on the
session, with its rest still counting.

**The finish.** Sets not done are asked about first: skipped on purpose, or left
open. A skipped set keeps what was asked of it, crossed out. Then the boulder arrives, with duration, sets, tonnage and records set
today, and each exercise's top set. Finished too soon, it can be gone back to.
Share draws the session as an image in the lifter's look, the same by day and by night,
since it is for whoever receives it.

## Outside the gym

**Askēsis (Train).** One card for what is next: the session under way, else
today's plan with Start, else Sisyphos resting against the boulder. Then a line
on the last session; the other plans, each with its program label to tell it from
the rest; this week, a strip of days that opens the calendar; and the
templates.

**Planning ahead.** A planned session is filled in without starting the clock;
Start sets the time. "Do this again", at the foot of a past session, copies a past session as a plan for today; a template
starts or plans one. The calendar marks days trained and days planned, and a day
offers what can be done on it: planning from today on, logging up to today.

**Templates** carry a program label (name, block, week, day, weekday), which a
session started from them copies, since "block 2, week 3" belongs to the plan,
not to each session. Each exercise reads as a table of its targets, and a row
opens its editor; sets that ask the same are one row, from which one can be split
off. A percentage says what it comes to today. Targets take rep ranges (3–5, 5+), loads absolute, as a
percentage of a reference max, RPE-driven or bodyweight plus, a target RPE or
range, and a target rest per exercise. Lists of templates are folders by the
label's program name; the folders are a view, and nothing is stored for them. One
can be pinned open at the top of Train, a device preference (`pinnedFolder` in
`src/ui/prefs.ts`).

**A program is its weeks.** Opened from its folder, it shows what each week of a
block costs and the days of the one the lifter is in, to be planned in one go:
every day comes with a date, and one that has passed, or is planned already, is
left out rather than moved. More weeks are written from one of them
(`src/ui/progression.ts`): the lifter says what each exercise adds and which
weeks build, repeat or deload, and sees the block's shape, a jump included,
before anything is written. That is what the lifter liked in the Reactive
Training Systems logger. Its linked copies are not kept: a week written is plain
templates with their own numbers, so changing one never changes another unseen.
Where an exercise is in other weeks its card says what each asks, and one act
carries this week's sets through the later ones, showing now and then for each.
The app never proposes this by itself: a week may be changed for its own sake.

**Ponos.** The lifter asked to see "the volume each workout inflicts", and knows the
Stress Index of Reactive Training Systems, so the app counts with it and calls it
stress (`src/metrics/workload.ts`). Ponos, toil, is the section's name. It stands
wherever a workout is decided on: a card on a template and on a plan, a line that
answers while targets are typed, and the finish. The card opens what the figure is
made of, by lift, exercise and muscle, and the week with that session in it, since a
session is only big or small beside the others of its week.

- It compares with the lifter's own recent sessions and weeks, and never says that a
  total is good or bad: how much one recovers from is theirs to know. The one thing
  it points out is a week that jumps past the weeks before it.
- The small athlete is shaded on the scale of the Progress one, though a single session
  seldom reaches its deeper shades: a shade that meant one thing here and another
  there would teach neither. The week with it is where they deepen.
- A set with nothing to say how hard it is, such as a plank, is said to be left out
  rather than guessed at.

**Historia (History).** Every session by week, newest first, marking any still
holding sets left open; by month with a calendar; filtered by exercise, each row
showing that exercise's best set and estimated max. The list or the calendar, and the
exercise, are chosen in words at the top, and hold when the app reloads. A row leads
with the best set of each main lift, since that is what is looked for; its place in
the program, the other exercises and how long it took are quieter under that, so a
block or a day of planks can be found by scrolling. The week stays in view while
its sessions pass, as do the letters of the phone's contacts.

**Past sessions are read, not edited.** A finished session opens locked:
looking back through history never nudges a set. Edit unlocks it until the lifter
leaves it.

**Athloi (Progress).**

- **Body:** an athlete, front and back, painted in the look the app wears, his
  muscles deepening from bare clay or plaster toward fired terracotta by working
  sets this week or over the last four. Both choices over him stay in view, since
  they are changed to compare: the period, and how muscles count (Fractional, Direct
  or 1:1: a muscle that only assists counts half, not at all, or in full). They feed
  the athlete and the list alike, both in sets a week. The list gives each muscle's
  sets and nothing more: the shade is the athlete's to show. Each muscle opens the
  sets behind it. He must read as a strong man of Greek art. The first drawing, an
  archaic kouros, read as Egyptian; the slender youth after it read soft; and the
  marble statue v0.6 carved in code was neither of the app's two looks, with a face
  no lighting could save. Being cells between lines, as a vase painter draws a body,
  lets any muscle take any shade and still be a figure. Which cell is which muscle
  is `src/ui/athlete.ts`. After it, Ponos by week: the stress of the last eight
  weeks, by lift. The week under way is called so, and is held against the others only
  once it is over them.
- **Strength:** for each of the four lifts that keep a record book, the best e1RM
  per day as the hill the boulder climbs, with record days gilded. Every working
  set is a faint dot behind the line, every single a solid mark at the weight
  lifted, which may sit off it. Over years the line keeps only to the peaks, but every
  record keeps its mark. The period is four choices in view, since it is changed
  while comparing. Selection is by day, never by set, and the
  readout gives that day's best and the set it came from; the session is one more
  tap, since picking a day should not leave the chart. A table lists the same,
  for reading and for whoever cannot see the chart, and gives a single its
  estimate too, beside the word that says it was one. e1RM comes from the RPE chart
  when a set has an RPE, and from Epley otherwise (`src/metrics/e1rm.ts`).
- **Labours:** for the same lift, the best weight at 1 to 10 reps, from sessions
  and entered by hand together (`src/metrics/records.ts`); a record from the last
  30 days carries the laurel. An exercise's own history leads here whenever it has a
  record, and marks the best set of each visit, holds included.

**Agora (More).** The lifter's data, one page each, linked from an index laid out
as the phone's Settings, with what is behind each line, and under it what the figure alone
leaves out: when the weigh-in was, which max is which lift's, how many meets. A lift has three different
maxes and the app never mixes them: the **reference max** programming reads, set
by hand and dated; the best single in training; and the best single on a platform.
Reference maxes shows the other two, and the recent e1RM, beside the first for
comparison, and never writes it by itself: the estimate is offered where a new max
is entered.

- **Bodyweight**, the weigh-ins, by hand or from Apple Health (`HEALTH.md`).
- **Meets**, past and ahead: the days to go to the next, and for each one lifted a
  3 × 3 grid of attempts, good or missed, from which the best lifts and the total
  follow. The latest meet stands under the all-time bests, since the question after one
  is how it compares. Sumo and conventional are told apart once both were lifted. Beside
  the best total, the three all-time meet bests added together,
  once all three lifts have one.
- **Records**, a table of 1 to 10 reps by the four record lifts, logged and
  entered by hand together. A cell opens to say where its value comes from.
- **Library:** search and filters; create an exercise, or change one, which saves
  it and opens its proposal on github.com.
- **Settings:** preferences stay on the device and never sync.

**Conflicts.** When a sync finds or brings one, a notice says so, again at every
launch, with a banner on every screen until none is left; during a session only
that, as a line under its bar, clear of the sets and the composer. Resolving sets the two versions side by side with the differences
marked. This device is named; the other version is "another device", since device
names never leave their device.

**Updates** take over only outside a session, or at the next launch: a reload
mid-session would lose the open set and the rest.

## On an iPhone

What a web app on the home screen gets from iOS, and so what the design rests on:

- **No haptics.** Safari has no `navigator.vibrate`, so nothing depends on one.
- **Back is iOS's too.** The edge swipe slides the pages by itself and cannot be
  told apart beforehand, so the app animates only its own Back button.
- **The bell** sounds only while the app is open, since a web app cannot ring in
  the background; the app never claims it will.
- **Screen awake** needs iOS 18.4 or later in a home-screen app.
- **The status bar's style is fixed when the app is added to the home screen.**
  One added before v1 keeps white text over the page, which is why the strip
  behind the clock is dark by day (`src/App.svelte`).
- **New York** comes with the phone (`ui-serif`); another device shows its own
  serif.

## Where the screens live

- `src/App.svelte` is the shell: tab bar, banner, notices, the rest, the screen
  for the route.
- `src/ui/route.ts`: every screen's address. Routes live in the URL hash, since
  GitHub Pages cannot serve a deep link with a real path.
- `src/ui/app.svelte.ts`: the app's state and every action a screen can take;
  `src/ui/live.svelte.ts`: the session under way and its rest, on any screen.
- `src/ui/screens/`: one file per tab and page; `src/ui/session/`: the session,
  the composer, the rest and the finish; `src/ui/kit/`: shared components.
- Every rule and number is a tested pure module beside them (`src/ui/*.ts`,
  `src/metrics/`).

## Decided against

**Recording when each set was done.** Nothing needs it: the rest is timed on
screen only, and rest analysis was never asked for.

**Typing into a set's row,** as v0 and v0.5 did. It brought up the phone's
keyboard over the set, saved on leaving the field, and made every row a place
where a stray tap could change a number.

## Open

- To try the app on the lifter's real data without touching their log, use a copy
  of it: `DATA.md`, A copy for someone else.
