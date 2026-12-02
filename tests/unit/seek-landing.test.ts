import { describe, expect, it } from 'vitest';
import { watchSeekLanding } from '../../src/seek-landing.js';

/** A media element stand-in: seeks finish wherever `land` says. */
function fakeVideo(buffered: [number, number][]) {
  const target = new EventTarget();
  const fire = (name: string) => target.dispatchEvent(new Event(name));
  let t = 0;
  const seeks: number[] = [];
  let land: (asked: number) => number = (asked) => asked;
  const v = {
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    buffered: {
      length: buffered.length,
      start: (i: number) => buffered[i][0],
      end: (i: number) => buffered[i][1],
    },
    get currentTime() {
      return t;
    },
    set currentTime(asked: number) {
      seeks.push(asked);
      t = asked;
      fire('seeking');
      t = land(asked);
      fire('seeked');
    },
  };
  return {
    v: v as unknown as HTMLMediaElement,
    seeks,
    setLand: (f: typeof land) => (land = f),
    fire,
  };
}

describe('watchSeekLanding', () => {
  it('seeks again once when Safari lands at the buffer end (iPhone log)', () => {
    const { v, seeks, setLand } = fakeVideo([[530.9, 535.58]]);
    let n = 0;
    setLand((asked) => (n++ === 0 ? 535.58 : asked));
    watchSeekLanding(v);
    v.currentTime = 532.725;
    expect(seeks).toEqual([532.725, 532.725]);
    expect(v.currentTime).toBe(532.725);
  });

  it('does not loop when the retry lands wrong too', () => {
    const { v, seeks, setLand } = fakeVideo([[530.9, 535.58]]);
    setLand(() => 535.58);
    watchSeekLanding(v);
    v.currentTime = 532.725;
    expect(seeks).toEqual([532.725, 532.725]);
  });

  it('leaves seeks alone that land close, or whose target is not buffered', () => {
    const { v, seeks, setLand } = fakeVideo([[530.9, 535.58]]);
    watchSeekLanding(v);
    setLand((asked) => asked - 0.4); // keyframe snap within 1 s
    v.currentTime = 532;
    setLand(() => 700);
    v.currentTime = 600; // not buffered: the browser may clamp
    expect(seeks).toEqual([532, 600]);
  });

  it('stops listening when detached', () => {
    const { v, seeks, setLand } = fakeVideo([[530.9, 535.58]]);
    setLand(() => 535.58);
    watchSeekLanding(v)();
    v.currentTime = 532.725;
    expect(seeks).toEqual([532.725]);
  });

  it('treats a new seek after a retry as a new target', () => {
    const { v, seeks, setLand } = fakeVideo([[530.9, 545.75]]);
    watchSeekLanding(v);
    setLand(() => 545.75);
    v.currentTime = 532.725; // lands late, retried once, lands late again
    v.currentTime = 534; // user seeks again: gets its own retry
    expect(seeks).toEqual([532.725, 532.725, 534, 534]);
  });

  it('checks a user seek that replaces the retry before its seeking event', () => {
    // One 'seeking' for two assignments: the retry, then a user seek to 600.
    const { v, fire } = fakeVideo([[530.9, 700]]);
    const seeks: number[] = [];
    let t = 0;
    Object.defineProperty(v, 'currentTime', {
      get: () => t,
      set: (x: number) => {
        seeks.push(x);
        t = x;
      },
    });
    watchSeekLanding(v);
    t = 532.725;
    fire('seeking');
    t = 540.25; // landed late
    fire('seeked'); // retry: currentTime = 532.725
    t = 600; // user seek replaces it; one 'seeking' fires, for 600
    fire('seeking');
    t = 640; // lands late too
    fire('seeked');
    expect(seeks).toEqual([532.725, 600]);
  });
});
