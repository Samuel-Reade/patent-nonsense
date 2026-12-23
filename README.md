# Chain Reaction Machine

Pick a simple job, such as ringing a bell, and this website invents an absurdly complicated machine that does it: a
marble offends a boot, which kicks a bucket. Every machine is new, and every one has been proved to work in real 2D
physics before you see it. It is in the spirit of Rube Goldberg and Heath Robinson, drawn as an old patent that comes alive.

![The opening machine rings its bell, one ridiculous step at a time](docs/running.gif)

**Live site:** not published yet.

Everything runs in your browser. There is no server, account, tracking or AI service, and nothing is scripted: if the
marble misses the boot, the machine fails, and the page says so.

```sh
npm install
npm run dev     # then open the address it prints and press "Invent"
npm test        # type check and all tests
```

- **Jobs:** ring the bell, pop the balloon, pour the tea, turn on the lamp, feed the cat, launch the paper plane.
- **Parts:** domino run, marble and ramp, seesaw, swinging boot, bucket and pulley, spring launcher, balloon and pin, fan
  and sail cart, toaster, anvil, rolling tire, mousetrap.
- **Levels:** Sensible (4 to 6 steps), Silly (7 to 10), Unreasonable (11 to 15).

## How a machine is invented

![Real attempts from the search: parts sketched in, tried, crossed out and replaced](docs/inventing.gif)

What flickers past is the search itself, not a loading animation.

```mermaid
flowchart TD
  start["Start with a part a finger can set off"] --> watch["Simulate it, and watch what it throws, drops or swings"]
  watch --> place["Place a part where that will strike"]
  place --> struck{"Set off by the part before, even with things nudged?"}
  struck -- no --> cross["Cross it out, and try another part, place or design"]
  cross --> place
  struck -- yes --> enough{"Enough steps?"}
  enough -- no --> watch
  enough -- yes --> goal["Put the job at the end"]
  goal --> checks{"Run it all from the start. Does it pass every check?"}
  checks -- no --> cross
  checks -- yes --> best["Keep it, look a little longer, and show the best"]
```

1. Start with a part that a finger can set off, and simulate it until it has done its job.
2. Follow whatever it throws, drops or swings, in one exact copy and four copies with everything slightly displaced. Pick
   a part that such a thing could set off, and place it where the copies agree the thing will go. Stay clear of anywhere
   that older pieces roll, bounce or fall.
3. Resume the simulation from where it was saved. If the new part is not set off by the last one, cross it out and try
   another. If it is, try it in the displaced copies too, to weed out lucky shots.
4. Many half-built designs are kept at once. The most promising goes next. One that keeps failing loses its turn, and one
   with no room left for another part is dropped.
5. Put the job at the end, then run the whole machine from the start and check it (below). If it fails, the step that
   broke is ruled out, along with every design built on it.
6. Up to four such searches race each other, one per processor core. Once one of them has a machine, all of them get a
   fifth longer to come up with a better one. The best for variety, use of space, pacing and surprise wins.

The race is timed in physics steps, not seconds, so the same seed and number of searches give the same machine on a fast
computer, a slow one or a busy one. If a minute goes by without a machine, the page shows one made earlier, and says so.

A machine is only accepted if:

- it does the job from a standing start, each step set off by the one before, according to the contact log;
- nothing moves for 10 seconds if nobody pushes it;
- taking away any one step stops it working;
- it takes 8 to 45 seconds, with no pause over 3 seconds;
- it works in at least 19 of 20 runs with small disturbances, twice over. Each part moves by up to 1.5 cm, and friction
  and bounce change by up to 10%. The sizes are set in `src/sim/variation.ts`.

## Tinkering, fixing and sharing

- **Tinker** stops the works. Drag a part, turn it by its handle, or delete it, then start the machine and see. Parts
  cannot be left on top of each other. From the keyboard, N and P pick a part, the arrow keys move it, square brackets
  turn it, Delete takes it out and Control Z undoes. The list of parts under the drawing does the same.
- **Fix it** mends a machine without being told how it used to be. It takes out one part at a time, starting where the
  chain stopped, watches where the part before it really strikes, and looks for a place from which the missing part
  would be struck and go on to strike the next. It tries moving one thing first, then adding or swapping one, then
  sliding the rest of the chain along. A machine is only called mended once it has passed the same checks as an invented
  one, except that it may be shorter than 8 seconds. If it runs out of ideas, or a minute goes by, it says so.
- **Look inside** draws what set off what, from the contact log of a run made on the spot. It then runs the machine 40
  times with everything slightly displaced and shows every pass and failure. For a new machine it also counts the
  rejected designs, by reason. The outlines the physics uses appear in red over the drawing.
- **Share** copies a link that holds the machine itself, not a seed, so later changes to the search cannot alter old
  machines. It has a format version, a physics version, the parts, the job and a checksum, in at most 127 characters for
  the machines below. Everything on the page already sits on whole centimetres and degrees, so nothing is rounded on the
  way. Links are not trusted: every value is checked, sizes are capped, and a bad link gets an apology and a machine
  that works.

A machine that has been altered may do its job with a part left out. The page does not call that working: the caption
names the part, and Fix it will put it back to use.

## What you see and hear

Everything on the page is worked out from the simulation while it runs. Nothing is filmed or timed in advance.

- **Drawing:** every part draws itself from the same outlines the physics uses, with a seeded pen, so a machine always
  comes out the same. The heavy line stays at the lower right however a thing turns, as patent draughtsmen drew it. Dust,
  splashes and squashed balls are decoration: they listen to the simulation and cannot change it.
- **Captions:** each one is put together from what really set off what, by the same witness the checks use. When a chain
  breaks, the caption says who missed whom. Screen readers get them at least three and a half seconds apart.
- **Camera:** it follows the part that is moving and the one it is about to reach. Drag, scroll, pinch, or use the arrow,
  plus and minus keys to take over, and press Follow or Whole to hand it back.
- **Sound:** made from scratch in the browser, one recipe for each material, as loud as the knock was hard. Off until
  you press Sound.
- **Less movement:** if your device asks for reduced motion, the page shows the whole machine, keeps still, and leaves out
  the dust. Step by step stops at every part, and the view then jumps once for each step.

`npm run dev`, then `/experiments/drawings/index.html`, shows every drawing on one sheet with the physics outlines in red.

## Results so far

Twenty seeds for each of the 6 jobs and 3 levels, none ever used for tuning (1,000,063 to 1,000,082), with four searches
per race:

| | Sensible | Silly | Unreasonable |
| --- | --- | --- | --- |
| Machine found that passes every check | 120 of 120 | 120 of 120 | 120 of 120 |
| Runs that survive 40 new disturbances per machine | 99.3% | 98.9% | 97.8% |
| Machines that survive at least 38 of those 40 | 117 of 120 | 115 of 120 | 104 of 120 |
| Least reliable machine | 36 of 40 | 34 of 40 | 35 of 40 |
| Physics steps to wait for, median and most | 112,000 and 232,000 | 178,000 and 425,000 | 378,000 and 1,015,000 |
| Wait in Chromium on an M4 laptop, median and longest | 2.9 s and 4.3 s (9 searches) | 4.5 s and 8.6 s (18) | 12.7 s and 21.8 s (18) |
| Length of the machines | 4 to 6 steps | 7 to 10, mostly 7 | 11 to 14, mostly 11 |

- For one job and level, no sequence of parts came up more than twice in 20 machines. All 12 parts get used.
- One machine run 100 times ended in exactly the same state every time.
- 50 of the machines ended in the same state in Chromium, Firefox and WebKit as in Node, and did their jobs in all of them.
- 50 machines with one step or the job moved out of reach were all reported as failures, at the right step.
- The opening machine survived 1,000 of 1,000 disturbed runs. The 18 that come with the site survived 98.5% to 100% of
  200 each.
- The page was never busy for more than 43 ms at a time while inventing, and Cancel took 15 ms at most.

Fixing was measured on 50 of the same machines:

| One random part moved or deleted, 50 machines | Moved | Deleted | Both |
| --- | --- | --- | --- |
| Mended, passing every check | 25 of 25 | 25 of 25 | 50 of 50 |
| Runs that survive 40 new disturbances per mended machine | 99.0% | 98.4% | 98.7% |
| Time in Node on the same laptop, six at once: median | 3.7 s | 4.8 s | 4.5 s |
| Longest | 23.5 s | 16.1 s | 23.5 s |

- 48 of the 50 were mended by moving, adding or swapping one thing, and two by changing two.
- It does not always work. Of an earlier 50 machines, 46 were mended, one of them after 50 seconds.
  The limit is one minute, so a slower device will mend fewer. That has not been measured.
- 50 machines sent as links did their jobs in Chromium, Firefox and WebKit, and ended in the same state as the originals.

The page itself, on the same M4 laptop:

| Smoothness during a run | Median | Slowest twentieth of frames |
| --- | --- | --- |
| Laptop, 1440 x 900 at double density | 60 fps | 60 fps |
| Phone-sized page, processor 4 times slower | 60 fps | 60 fps |
| Phone-sized page, processor 12 to 13 times slower | 60 fps | 30 fps |

- The phone is a pretend one. Its processor is held back but its graphics chip is not, and no real phone has been measured
  yet. In earlier runs with the processor 15 to 16 times slower the median was 30 fps, and at 22 to 24 times, 15 to 20 fps.
- On a low battery Chromium draws every page at 30 fps, this one included.
- The first load is about 1.4 MB compressed. Pressing Invent for the first time fetches another 1.3 MB.
- 21 things a visitor might do, such as breaking and fixing a machine from the keyboard alone, opening a damaged link, or
  using the page at nine screen sizes, are checked in Chromium, Firefox and WebKit. Dragging parts and pinching with
  fingers are checked in Chromium only, and so are the accessibility rules. No screen reader user has tried it yet.

Known limits: a device with fewer cores races fewer searches, so it waits longer. That has not been measured on a phone
yet. If a search runs into the one-minute limit, the visitor gets a machine made earlier. An earlier 360 searches had
one slow enough for that, at 1,638,000 steps.

## Forces

Everything is moved by gravity, collisions, joints and the forces below. The only thing moved by hand is the finger that
gives the first push. Nothing powered works until something physically touches its switch.

| Force | Where | What it is |
| --- | --- | --- |
| Springs | launcher, mousetrap, latches, pins, toaster shelf and knob, lamp button, plane's sled | the engine's own joint springs, wound up before the start |
| Rope | bucket and pulley | tension worked out from how far the rope is stretched. It can pull, never push |
| Helium | balloons | gravity turned upside down for the balloon alone |
| Wind | fan and sail cart | a push on the sail that fades with distance, on only once the switch has fallen |
| Magnet and heat | toaster | once the knob is down, a magnet holds it there, and the warming catch bends slowly until the toast is let go |
| Lift and drag | paper plane | worked out from how fast and which way it flies |

## Measuring

The browser measurements need `npx playwright install` once.

- `npm run measure:invention -- all all 1000040 20 4 results.json` runs 360 searches, disturbs each machine 40 more
  times, and saves the lot. It takes a while.
- `npm run measure:acceptance -- results.json` works out success rate, variety, repeatability, whether links work in
  every browser, and whether broken machines are reported at the right step.
- `npm run measure:repair -- results.json 50` breaks one part of each of 50 machines and counts how many can be mended.
- `npm run measure:speed -- results.json silly` times the page's own inventor in a real browser.
- `npm run check:page` uses the page as a visitor would, in three browsers, and checks it against the WCAG 2.2 AA rules
  that a script can test. Add a word, such as `sound`, to run only the checks with that word in their names, or the name
  of a browser to use only that one.
- `npm run check:build` tries the built site, security headers and all, after `npm run build`.
- `npm run dev -- --host`, then `/experiments/phone/` at the network address it prints, measures a phone on the same
  network.
- `npm run film` films the clips above, and takes the picture for link previews. It needs ffmpeg.
- `npm run measure:smoothness` counts frames during a run, on a laptop-sized page and on a pretend phone.
- `npm run experiment:determinism` compares exact physics, and a whole search, across repeats, processes, snapshots and
  three browsers.
- `npm run measure:sturdiness -- 1000` disturbs the opening machine a thousand times and counts what still works.

After changing a part, `npm run measure:handoffs` works out afresh how often each part manages to set off each other one,
which the search uses to pick what to try. `npm run bundle -- results.json` picks the machines that come with the site.

## Putting it on the web

`npm run build` makes a folder of plain files, `dist/`, that any static host can serve. `wrangler.jsonc` and
`public/_headers` set it up for Cloudflare, with a strict content policy: the page may load nothing from anywhere else.

```sh
SITE_URL=https://example.com npm run build     # the address is for link previews, and may be left out
npm run check:build                            # tries the built site in three browsers
npx wrangler deploy
```

## Layout

- `src/sim/`: the physics world, parts, goals, and the witness that works out what set off what. Runs in Node.
- `src/inventor/`: the search, the race, the checks, the scoring and the repairs. Runs in Node.
- `src/share/`: machines to links and back. Runs in Node.
- `src/worker/`: runs the searches, repairs and tests in the background, so the page stays responsive.
- `src/machines/`: the machine the page opens with, and one made earlier for each job and level.
- `src/render/`: the pen, the paper, the camera and the effects. `art/` has one drawing for each part and job.
- `src/sound/`: a recipe for each material, and what plays them.
- `src/ui/`: the page, its captions and controls, the workbench for tinkering, and the view inside.

Those last three read the simulation and never change it.

## License and credits

The code, drawings and sounds are under the [MIT License](LICENSE).

- Physics: [Rapier](https://rapier.rs), Apache License 2.0. The license is in `public/licenses/`.
- Lettering: [Old Standard](https://fontsource.org/fonts/old-standard-tt) by the Old Standard Project Authors, SIL Open
  Font License 1.1. The license is in `public/licenses/`.
- The drawings and sounds are made by the code in this repository. There are no other assets.
