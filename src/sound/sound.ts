import type { BodyInfo } from "../sim/builder.ts";
import type { Knock } from "../sim/knocks.ts";
import { VOICES, type Voice } from "./voices.ts";

/** Seconds a body must keep quiet between one noise and the next. */
const REST = 0.05;
/** Metres per second of jolt that is as loud as it gets. */
const LOUDEST = 6;
/** How far over full loudness the noises may add up to before they are flattened off. */
const HEADROOM = 6;
/** Something this big, in metres, sounds as written. Bigger is deeper. */
const USUAL_SIZE = 0.15;

/**
 * Makes every noise from scratch, out of the knocks that really happen. Works
 * the same on a live context and on one that writes to a file.
 */
export class Sound {
  private readonly out: GainNode;
  private readonly hiss: AudioBuffer;
  private readonly lastHeard = new Map<number, number>();
  private readonly loops = new Map<number, (when: number) => void>();

  constructor(private readonly context: BaseAudioContext) {
    this.out = context.createGain();
    // Several things landing at once should not crackle. This leaves quiet noises as they
    // are and rounds loud ones off, so that nothing ever goes past full loudness.
    this.out.gain.value = 0.7 / HEADROOM;
    const rounding = context.createWaveShaper();
    rounding.curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh((i / 2048 - 1) * HEADROOM));
    this.out.connect(rounding).connect(context.destination);
    this.hiss = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.hiss.getChannelData(0);
    // Any noise will do. This never touches the simulation, which has a random source of its own.
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Both things that met are heard. `pan` runs from -1, on the left, to 1. */
  knock({ body, against, jolt }: Knock, bodies: readonly BodyInfo[], pan = 0, when = this.context.currentTime): void {
    if (when - (this.lastHeard.get(body) ?? -1) < REST) return;
    this.lastHeard.set(body, when);
    const loud = Math.min(1, jolt / LOUDEST) ** 0.9;
    const { shapes, material } = bodies[body]!;
    const size = Math.max(0.04, ...shapes.map((s) => (s.kind === "ball" ? s.r : Math.sqrt(area(s.points)) / 2)));
    const pitch = Math.min(1.7, Math.max(0.6, Math.sqrt(USUAL_SIZE / size)));
    this.play(VOICES[material], loud, pitch, pan, when);
    this.play(VOICES[bodies[against]!.material], loud * 0.55, 1, pan, when);
  }

  ring(when = this.context.currentTime): void { this.play(VOICES.bronze, 0.9, 1, 0, when); }

  pop(pan = 0, when = this.context.currentTime): void {
    this.play({ tones: [[150, 0.8, 0.16]], noise: { hertz: 1500, sharpness: 0.3, share: 0.6, seconds: 0.14 } }, 1, 1, pan, when);
  }

  click(when = this.context.currentTime): void { this.play(VOICES.bone, 0.5, 1.2, 0, when); }

  /** Air going past. */
  swoosh(when = this.context.currentTime): void {
    const { gain, filter, source } = this.air(700, 0.7);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.16, when + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.7);
    filter.frequency.setValueAtTime(500, when);
    filter.frequency.exponentialRampToValueAtTime(2400, when + 0.5);
    source.start(when);
    source.stop(when + 0.75);
  }

  /** A satisfied cat: low noise, twenty-five rumbles to the second. */
  purr(when = this.context.currentTime): void {
    const { gain, source } = this.air(190, 1.2), flutter = this.context.createOscillator(), depth = this.context.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(0.16, when + 0.4);
    gain.gain.setValueAtTime(0.16, when + 1.6);
    gain.gain.linearRampToValueAtTime(0, when + 2.4);
    flutter.frequency.value = 25;
    depth.gain.value = 0.13;
    flutter.connect(depth).connect(gain.gain);
    for (const node of [source, flutter]) {
      node.start(when);
      node.stop(when + 2.4);
    }
  }

  /** The hum of a fan or the tick of a toaster, until told to stop. Asking twice changes nothing. */
  run(part: number, kind: "fan" | "toaster", when = this.context.currentTime): void {
    if (this.loops.has(part)) return;
    const { context } = this, level = context.createGain();
    level.gain.setValueAtTime(0.0001, when);
    level.gain.exponentialRampToValueAtTime(kind === "fan" ? 0.13 : 0.3, when + 0.35);
    level.connect(this.out);
    const nodes: AudioScheduledSourceNode[] = [];
    if (kind === "fan") {
      const { gain, source } = this.air(420, 0.5, level), hum = context.createOscillator(), low = context.createGain();
      gain.gain.value = 0.3;
      hum.type = "triangle";
      hum.frequency.setValueAtTime(40, when);
      hum.frequency.exponentialRampToValueAtTime(96, when + 0.8);
      low.gain.value = 0.35;
      hum.connect(low).connect(level);
      nodes.push(source, hum);
    } else {
      // One short tick in a loop.
      const tick = context.createBuffer(1, context.sampleRate / 4, context.sampleRate), data = tick.getChannelData(0);
      for (let i = 0; i < 500; i++) data[i] = Math.sin(i * 0.33) * Math.exp(-i / 60) * 0.6;
      const source = context.createBufferSource();
      source.buffer = tick;
      source.loop = true;
      source.connect(level);
      nodes.push(source);
    }
    for (const node of nodes) node.start(when);
    this.loops.set(part, (end) => {
      level.gain.setTargetAtTime(0, end, 0.12);
      for (const node of nodes) node.stop(end + 0.8);
    });
  }

  stop(part: number, when = this.context.currentTime): void {
    this.loops.get(part)?.(when);
    this.loops.delete(part);
  }

  stopAll(): void { for (const part of [...this.loops.keys()]) this.stop(part); }

  private play({ tones, noise }: Voice, loud: number, pitch: number, pan: number, when: number): void {
    const { context } = this, place = context.createStereoPanner();
    place.pan.value = Math.max(-1, Math.min(1, pan)) * 0.6;
    place.connect(this.out);
    for (const [hertz, share, seconds] of tones) {
      const tone = context.createOscillator(), gain = context.createGain();
      tone.frequency.value = hertz * pitch;
      gain.gain.setValueAtTime(loud * share, when);
      gain.gain.exponentialRampToValueAtTime(loud * share * 0.001, when + seconds);
      tone.connect(gain).connect(place);
      tone.start(when);
      tone.stop(when + seconds);
    }
    if (!noise) return;
    const { gain, source } = this.air(noise.hertz * pitch, noise.sharpness, place);
    gain.gain.setValueAtTime(loud * noise.share, when);
    gain.gain.exponentialRampToValueAtTime(loud * noise.share * 0.001, when + noise.seconds);
    source.start(when, Math.random() * 0.5);
    source.stop(when + noise.seconds);
  }

  /** Noise through a filter, ready to be shaped. */
  private air(hertz: number, sharpness: number, into: AudioNode = this.out) {
    const { context } = this, source = context.createBufferSource(), filter = context.createBiquadFilter();
    const even = context.createGain(), gain = context.createGain();
    // A narrow or a low filter lets less of the noise through. This makes up for it.
    even.gain.value = Math.sqrt((context.sampleRate / 2) * (sharpness / hertz));
    source.buffer = this.hiss;
    source.loop = true;
    filter.type = "bandpass";
    filter.frequency.value = hertz;
    filter.Q.value = sharpness;
    source.connect(filter).connect(even).connect(gain).connect(into);
    return { source, filter, gain };
  }
}

const area = (points: readonly { x: number; y: number }[]) => Math.abs(points.reduce((sum, p, i) => {
  const q = points[(i + 1) % points.length]!;
  return sum + p.x * q.y - q.x * p.y;
}, 0)) / 2;
