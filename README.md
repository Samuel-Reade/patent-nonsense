# Patent Nonsense

Ring a bell. Pour some tea. Feed the cat. Simple jobs, and this website will find the most ridiculous way to do them.

You pick the job and how silly you want it. It invents a machine out of marbles, boots, toasters and falling anvils, then
runs it in real 2D physics to make sure it works.

![A marble starts a fan, which sets off a tire, a seesaw, a launcher, some dominoes and a boot, which kicks a bell](docs/running.gif)

Nothing is faked. If the marble misses the boot, the machine fails, and the page tells you where it went wrong.

**[Try it here](https://patentnonsense.com)**, or run it yourself.

## Run it yourself

You'll need [Node](https://nodejs.org) 22 or newer.

```sh
npm install
npm run dev
```

Open the address it prints, press **Start it**, then press **Invent** to get a machine of your own.

You can also:

- **Tinker:** drag parts around, turn them or delete them, and see what breaks.
- **Fix it:** let the page repair whatever you broke.
- **Look inside:** see what set off what, and how reliable the machine is.
- **Share:** copy a link to that exact machine.

It all happens in your browser. No accounts, no server, no AI. The site counts visits, without cookies.

## How it invents a machine

Mostly by getting it wrong. It adds one part at a time, tries it, and crosses it out if it doesn't work. A machine often
takes hundreds of attempts, and you can watch them go by:

![Parts being sketched in, tried and crossed out](docs/inventing.gif)

```mermaid
flowchart LR
  add["Add a part"] --> try{"Does the last part set it off?"}
  try -- no --> cross["Cross it out"] --> add
  try -- yes --> long{"Long enough?"}
  long -- no --> add
  long -- yes --> check{"Does the whole machine pass?"}
  check -- no --> cross
  check -- yes --> done["Show it off"]
```

To pass, a finished machine has to do its job from a standing start, stay still until someone pushes it, need every one of
its steps, and work in at least 19 of 20 runs with everything nudged slightly out of place.

## Does it work?

Here's how it did on an M4 laptop, with machines it had never been tuned on:

| | |
| --- | --- |
| Machines invented | 360 out of 360 |
| Typical wait | 3 seconds for Sensible, 5 for Silly, 13 for Unreasonable |
| Broken machines repaired | 50 out of 50, and 46 out of 50 in an earlier test |
| Shared links that worked | 50 out of 50 in Chromium, Firefox and WebKit |

It isn't perfect:

- Machines are reliable, not foolproof. With parts nudged, about 1 run in 75 goes wrong.
- If it can't come up with anything within a minute, you get a machine made earlier. It will say so.
- Some broken machines can't be fixed. It will say that too.
- It hasn't been tested on a real phone or with a real screen reader yet.

The full results, the forces involved and a tour of the code are in [the details](docs/details.md).

## Tests

```sh
npm test
```

They also run on GitHub after every push, along with checks of the page itself in three browsers.

## License

[MIT](LICENSE), so do what you like with it.

The physics engine is [Rapier](https://rapier.rs) (Apache 2.0) and the lettering is
[Old Standard](https://fontsource.org/fonts/old-standard-tt) (SIL Open Font License). Their licenses are in
[public/licenses](public/licenses). The drawings and sounds are all made by the code.
