# Important Classical ML Algorithms: script and plan

Private preview on branch `preview/ml-linear`. The film is `film.html`; its check is `scripts/check_ml_film.py`.
This file is the plan the film is built to. The words in the **Happening now** column are the exact on-screen words;
the check fails if the film and this script disagree on words, order or durations.

## Who it is for

Someone meeting machine learning for the first time. Every picture is explained in plain words right beside it
(directly below it on a phone). No term is used before it is shown.

## What was watched, and what is reused

All eight earlier chapter pages and the earlier one-shot film were opened and stepped through before writing this.

| Earlier page | Verdict | What the film takes from it |
|---|---|---|
| `decision-tree.html` | Best of the set. Dots drop into boxes and the tree is a real tree. | Rebuilt almost move for move: two rows of days, sliding cut with the mixedness bar, dots falling into boxes, second question, new day walking the branches. Same colours and layout, except that the weekend branch now goes right, so that right means yes in every tree. |
| `random-forest.html` | Strong. The "drop two days" opening and seven small trees work. | The shaky-tree opening, the draw with repeats, seven small trees and the vote tally. The phone version scrolled sideways; the film fits all seven. |
| `gradient-boosting.html` | Strong. Leftover bars under the chart are clear. | The two linked charts. New: each small tree is drawn as a tree. |
| `linear-logistic.html` | Good and clear. | Miss sticks, the failing straight line, the S-curve. New: the 3D bowl. |
| `nearest-neighbours.html` | Good. | Lines to every day, growing circle, vote, flip at 15. |
| `k-means.html` | Good. | Shaded territories, gliding centres. |
| `neural-network.html` | Good network drawing; the flat map hides the idea of adding ramps. | The network drawing and training run. New: the answer drawn as a 3D surface. |
| `next-word.html` | Good but very dense. | The diary, the word bars and writing a sentence. Most columns are dropped. |
| `journey.html` | Everything 3D in one style; tree not a tree; text far from the picture. | Only the shared, already checked arithmetic. |

The arithmetic (40 days, model fits, forest draw, training runs) is the same as in the chapters, so every number agrees with them.
All data are made up, and the film says so.

## Rules

1. The explanation panel touches the picture: right of it on wide screens, directly under it on phones. It always holds four things:
   what the method does, what each visible thing is, what is happening now, and the live numbers.
2. No text overlaps text or any drawn object, and none is clipped, at any time or size. Labels leave before things move through their place.
   A label may sit on a line only on its own solid plate.
3. 3D appears twice, only where height carries meaning that a flat picture cannot: the bowl of total miss in linear regression, and
   the surface of chances in the neural network. Everything else is flat.
4. Trees are drawn as trees: a root question, branches with their answers written beside them, and leaves with their values. One reading
   rule holds for every tree at every size: the left branch means no (cooler, weekday) and the right branch means yes (warmer, weekend).
   Small trees write "no" and "yes" on every branch, and the key "Branch: left = no, right = yes" stays as long as their questions show.
5. Smooth morphs only inside the tree family (decision tree, random forest, gradient boosting). Every other change is listed below, and no
   two neighbouring joins look the same.
6. Text size is at least 12 px. Reading speed for the "now" line stays at or below 2.7 words per second.
7. With reduced motion, the film shows the settled picture of each step.
8. Every figure on the picture and in the live numbers is worked out from the data by the page, never typed in.

## Joins between scenes

| Join | Kind | Why |
|---|---|---|
| Opening to Linear | `cut` | From glasses to a chart: different pictures, so an honest cut. |
| Linear to Logistic | `wipe` | The new chart is uncovered from cold to hot, along the temperature axis the two share. |
| Logistic to Decision tree | `cut` | A different way of thinking starts. |
| Decision tree to Random forest | `morph` | The same tree shrinks and becomes one of many. |
| Random forest to Gradient boosting | `morph` | The seven voting trees slide into a waiting line and shrink to one question each. |
| Gradient boosting to Nearest neighbours | `iris` | A circle opens; the growing circle is this method's idea. |
| Nearest neighbours to K-means | `cut` | The same map, but the answers are gone at a stroke. |
| K-means to Neural network | `fade` | From a flat map to a landscape: a short breath. |
| Neural network to Next word | `cut` | From shapes to words. |
| Next word to Which one | `build` | The summary builds row by row. |

## Sound

Original music and cues made in the page with Web Audio; no files. Slow four-chord loop at 72 beats a minute in D major: soft pad, sparse plucked
notes, gentle bass. The plucked pattern changes per scene: rising for Linear, call and answer for the trees, one more voice for each tree
in the forest once it has grown (seven voices by the end of step 4.3, one for each half beat they take in turn), steady steps for boosting, circling for neighbours, three voices for K-means, layered for the network, typewriter-like for words.
Cues are short and quiet: a tick when a step begins, a drop when days land, a click for a branch, a two-note chime for an answer.
Nothing sounds until Play is pressed. Sound stops on pause, restarts from the right place after a seek, and has its own button and volume.
`?mute=1` and the test hook keep it silent. Target: average level between -30 and -16 dBFS, peak below -1 dBFS.

## Scenes

### 0. Opening `opening`

- Learns: what the data is.
- Form: 2D. Forty glasses, one a day, filled by cups sold. Counting glasses needs no depth.
- Does: Every method in this film learns from the same 40 made-up days at a lemonade stall.
- See: a glass is one day; fill is cups sold; teal is 70 cups or more, sold out.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 0.1 | 6 | One small set of data, and several ways to learn from it. Press Play. | Title card with one glass filling. | music starts |
| 0.2 | 7 | Each glass is one day. The fuller the glass, the more cups we sold. | Forty glasses fill in day order. | drops |
| 0.3 | 10 | On 17 of the 40 days we sold 70 cups or more, so we sold out. Can past days tell us about a new one? | The 17 glasses turn teal; count written below. | chime |

### 1. Linear regression `linear`

- Learns: a line is a guess for every temperature, and training means finding the line with the smallest total miss.
- Form: 2D chart for the line, 3D bowl for the total miss. The bowl needs depth: two things can change (how high the line sits, how much it tilts) and the third direction is the miss.
- Does: Draws the straight line that fits past days best, then reads a number off it.
- See: dot is one day; purple line is the guess; orange stick is a miss; bowl is the total miss of any line; yellow ball is our line right now.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 1.1 | 9 | Each dot is one day. Hotter days sit further right. Days that sold more cups sit higher. | Dots land on the chart. | drops |
| 1.2 | 8 | Start with a poor guess: 40 cups every day. The orange sticks show how far off each day is. | Flat line, sticks grow. | tick |
| 1.3 | 11 | Square each miss and add them all up. Every spot in the bowl is one possible line. Higher up means a bigger total. | Bowl is drawn; ball sits high on its wall. | tick |
| 1.4 | 10 | Training rolls the ball downhill. As it sinks, the line lifts and tilts, and the sticks shrink. | Ball rolls to the bottom, line follows exactly. | falling notes |
| 1.5 | 9 | At the bottom is the best line: 4.6 more cups for each extra degree. At 29°C it says 79 cups. | Reading drawn from 29°C to 79 cups. | chime |
| 1.6 | 7 | Use it when a number rises or falls steadily. It cannot follow a bend. | Settled. | |

### 2. Logistic regression `logistic`

- Learns: a yes-or-no question needs a chance between 0% and 100%, which is what the S-shape gives.
- Form: 2D. One input and one chance.
- Does: Turns a number into a chance between 0% and 100%, for yes-or-no questions.
- See: teal dot is sold out; grey dot is not sold out; purple curve is the chance of selling out.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 2.1 | 9 | A new question: will we sell out? Days with 70 cups or more go up to Yes. The rest drop to No. | Dots split to two rows. | drops |
| 2.2 | 8 | A straight line fails here. It gives chances below 0% and above 100%, which make no sense. | Line leaves the allowed band; the impossible zones are shaded. | low tick |
| 2.3 | 7 | Bend the line into an S. Now every answer stays between 0% and 100%. | Line bends into the curve. | glide |
| 2.4 | 9 | Read it like a gauge. A 20°C day has almost no chance. A 29.5°C day has a 94% chance. | Reader slides along the curve; the gauge fills. | chime |
| 2.5 | 9 | The curve crosses 50% at 26.8°C. Warmer means Yes, cooler means No. That gets 4 of the 40 days wrong. | Reader and gauge slide to the crossing, 50% at 26.8°C, and stay there; cut line; four rings. | tick |
| 2.6 | 7 | Use it when you need a yes or no, and also how sure to be. | Settled. | |

### 3. Decision tree `tree`

- Learns: a tree is a list of questions; each question is chosen because it makes the groups cleaner.
- Form: 2D. A tree drawn as a tree, taken from the decision tree chapter.
- Does: Asks a few yes-or-no questions, one after another, until it reaches an answer.
- See: teal dot is sold out; grey dot is not sold out; amber ring is a weekend day; purple is the question or path in use.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 3.1 | 8 | Line up the days by temperature. The top row sold out. The bottom row did not. | Two rows of dots. | drops |
| 3.2 | 10 | Try a cut in every gap. The bar shows how mixed the two sides are. A shorter bar means cleaner sides. | Cut slides; mixedness bar follows it. | ticks |
| 3.3 | 7 | The cleanest cut is at 26.4°C. It becomes the first question of the tree. | Cut stops. | chime |
| 3.4 | 10 | The days fall down the branches. On the left, 21 of 22 did not sell out. On the right, 16 of 18 did. | Dots drop into two boxes under the root. | drops |
| 3.5 | 9 | The warm group is still a little mixed, so ask again: was it a weekend? All 15 warm weekend days sold out. | Warm box becomes a question with two leaves. | clicks |
| 3.6 | 9 | A new day walks down the tree: 27.5°C, on a weekend. It lands in a leaf that says Yes. | Marker follows the branches. | clicks, chime |
| 3.7 | 9 | Use it when people need to see the reasons. Beware: a small change in the data can change the tree. | Settled. | |

### 4. Random forest `forest`

- Learns: one tree is shaky; many different trees that vote are steadier.
- Form: 2D. The same tree, then seven small trees.
- Does: Grows many different trees and lets them vote.
- See: teal leaf says Yes; grey leaf says No; purple is the path of the new day; amber ring is a weekend day; "no" and "yes" beside a branch answer the question above it.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 4.1 | 10 | Leave out just two days and the first question moves from 26.4°C to 25.15°C. One tree on its own is shaky. | The same tree; its root question changes and two dots leave. | low tick |
| 4.2 | 11 | So give each tree its own draw: 40 picks from the 40 days, with repeats. Some days come up twice or more, some never. | The tree shrinks away; forty days show how often tree 1 drew them. | drops |
| 4.3 | 11 | Seven draws grow seven different trees. Large forests also let each question use only some of the facts. | Seven small trees grow, root first, each branch marked no or yes; branch key on top. | clicks and one new voice per tree |
| 4.4 | 9 | A new day, 25.8°C on a weekend, walks down all seven trees. Each tree gives one vote. | Seven paths light up; the new day is named beside the branch key. | clicks |
| 4.5 | 7 | Six trees say No and one says Yes. The majority wins, so the answer is No. | Votes are counted one by one into a tally. | chime |
| 4.6 | 8 | Use it for a steady answer with little tuning. It is harder to explain than one tree. | Settled. | |

### 5. Gradient boosting `boosting`

- Learns: trees can also work in a line, each correcting what is still wrong.
- Form: 2D. Small trees in a row above two linked charts.
- Does: Adds small trees one after another. Each one corrects part of what is still wrong.
- See: dot is one day; purple line is the current guess; orange bar is guess too low; teal bar is guess too high.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 5.1 | 9 | The forest voted all at once. Here small trees work in a line, and each learns from the misses so far. | The lit paths fade, then the seven trees slide into a line and shrink to one question. | clicks |
| 5.2 | 10 | We are guessing cups again. Start with the average, 61.5 cups every day. The bars show what is still missing. | Flat guess, leftover bars. | drops |
| 5.3 | 11 | Tree 1 asks one question: warmer than 24.65°C? Cooler days need about 27 cups less, warmer days about 22 more. | Tree 1 drawn with its two leaf values, no and yes on its branches, branch key below; same cut on the bars. | tick |
| 5.4 | 9 | Add only half of that correction, so no single tree decides too much. The guess becomes a step and the bars shrink. | Guess steps; bars shrink. | falling notes |
| 5.5 | 9 | Trees 2 and 3 look only at the bars that are left, and correct them in the same way. | Two more trees and steps. | clicks |
| 5.6 | 10 | After 30 small trees the steps follow the dots closely. The total squared miss fell from 32,412 to 791. | Rounds 4 to 30 run; meter falls. | rising notes |
| 5.7 | 8 | Use it for tables of data when accuracy matters most. With too many trees it starts to copy noise. | Settled. | |

### 6. Nearest neighbours `knn`

- Learns: no formula at all; similar past days decide.
- Form: 2D map. Distance on the page is the idea, so the map stays square and flat.
- Does: Finds the most similar past days and goes with their majority.
- See: teal dot is sold out; grey dot is not sold out; star is the new day; ring holds the nearest days.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 6.1 | 9 | This is a map of the days: warmer to the right, cloudier towards the top. Days close together had similar weather. | Square map. | drops |
| 6.2 | 9 | A new day arrives: 26.5°C with 45% cloud. Measure how far it is from every past day. | Star; lines to all days. | tick |
| 6.3 | 10 | Grow a ring until it holds 5 days. Four sold out and one did not, so the answer is Yes. | Ring grows; five vote tokens. | clicks, chime |
| 6.4 | 10 | How many days you ask matters. Ask 15 and the vote is 7 Yes to 8 No, so the answer turns to No. | Ring grows to 15. | low chime |
| 6.5 | 9 | Use it when similar cases are a good guide. Put every fact on the same scale first, or one will dominate. | Settled. | |

### 7. K-means `kmeans`

- Learns: groups can be found without any answers.
- Form: 2D map with shaded territories.
- Does: Sorts days into groups when nobody has given it the answers.
- See: dot is a day with no answer; small black point is the centre of a group, with its number pinned beside it where it hides no day; shaded area is the ground nearest that centre.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 7.1 | 9 | The same map, but forget which days sold out. Ask for 3 groups and drop 3 centres on it. | Grey dots; centres drop. | three notes |
| 7.2 | 8 | Each day joins the centre nearest to it. The borders lie halfway between centres. | Territories and colours. | drops |
| 7.3 | 7 | Now each centre moves to the average position of its own days. | Centres glide with a trail. | glide |
| 7.4 | 9 | Repeat: join, then move. One day changes group, then nothing changes, so it stops. | Second and third round. | clicks, chime |
| 7.5 | 10 | We name the groups ourselves: cool and cloudy, mild and cloudy, hot and clear. Other starting spots can give other groups. | Names appear outside the map. | |
| 7.6 | 6 | Use it to explore data that comes with no answers. | Settled. | |

### 8. Neural network `neural`

- Learns: one neuron can only make a ramp; adding ramps makes a shape.
- Form: network drawing beside a 3D surface. Height is the chance, so ramps and ridges can be seen as ramps and ridges.
- Does: Adds up several simple neurons to make shapes that one line cannot.
- See: surface height is the chance of selling out; teal link pushes up; orange dashed link pushes down; dots are days; red ring is a day the new rule changed to No.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 8.1 | 10 | A new rule for this scene: on very hot, clear days people stay home. So only a band of days in the middle sells out. | Days on the floor of the box; seven change to No. | low tick |
| 8.2 | 10 | One neuron makes one ramp, low on one side and high on the other. It can never come back down for the hot days. | One neuron and its ramp. | glide |
| 8.3 | 11 | So connect three neurons to one output and train: 2,800 small corrections, each nudging the links to shrink the miss. | Surface bends as training runs. | rising notes |
| 8.4 | 11 | Look inside. Each hidden neuron learned its own ramp. The output weighs them, adds them up, and a ridge appears. | Each ramp in turn, then the ridge. | three notes, chord |
| 8.5 | 9 | A mild day, 26.5°C with 45% cloud, gets 69%. A hot, clear day, 31°C with 20% cloud, gets 12%. | Two flags on the surface. | chime |
| 8.6 | 8 | Use it for tangled patterns with plenty of data. It is hard to see why it gives an answer. | Settled. | |

### 9. Next-word prediction `nextword`

- Learns: the same training idea, applied to words, is the first step towards chatbots. Labelled as a step beyond the classical methods.
- Form: type and bars. The data are words, so the words are the picture.
- Does: Scores every word it knows and picks a likely next one. This is a first step beyond the classical methods.
- See: outlined words are the last two words; bar is the chance of coming next.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 9.1 | 9 | New data: 8 short diary lines that use 15 different words. The task: given two words, guess the next one. | The diary is typed out. | key taps |
| 9.2 | 9 | Before training, every word looks about equally likely, between 6% and 7% each. | Fifteen near-equal bars. | tick |
| 9.3 | 9 | Training runs 800 corrections. Now “hot day” points to “sell”, with a 95% chance. | Bars move with training. | rising notes |
| 9.4 | 11 | Add the word, move along by one, and guess again: first “sell”, then “cold”, then “cups”. | Sentence grows; bars change. | key taps |
| 9.5 | 10 | Chatbots repeat this same loop with much larger networks, far more text, and many more words to look back on. | Finished sentence. | chime |

### 10. Which one? `choose`

- Learns: pick the method from the question.
- Form: a plain table.
- Does: Start from the question you need answered.
- See: left is the method; right is the job it suits.

| Step | Seconds | Happening now | On the stage | Sound |
|---|---|---|---|---|
| 10.1 | 10 | No method is best at everything. Match it to your question, and try the simplest one first. | Rows build one by one. | clicks |
| 10.2 | 8 | Want to go slower? Each scene links to a chapter where you can try the method yourself. | Settled. | closing chord |
