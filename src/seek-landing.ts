/**
 * Safari's (Managed)MediaSource sometimes ends a seek at the end of the
 * buffered range instead of at the requested time, although the requested
 * time is buffered: on an iPhone, ~5% of seeks after a long backward drag
 * landed 3-20 s late. Seek again, once, when that happens.
 */
const MAX_MISS_SEC = 1;

export function watchSeekLanding(
  video: HTMLMediaElement,
  log: (msg: string) => void = () => {},
): () => void {
  let target: number | null = null;
  let retried = false; // a retry was made for this target
  let retryTo: number | null = null; // time of our retry seek, until its 'seeking'

  const onSeeking = () => {
    const ours = retryTo !== null && Math.abs(video.currentTime - retryTo) < 0.5;
    retryTo = null;
    if (ours) return;
    target = video.currentTime;
    retried = false;
  };

  const onSeeked = () => {
    if (target === null) return;
    const landed = video.currentTime;
    if (Math.abs(landed - target) > MAX_MISS_SEC && !retried && isBuffered(video, target)) {
      log(`seek landed at ${landed.toFixed(2)}s, asked ${target.toFixed(2)}s: seeking again`);
      retried = true;
      retryTo = target;
      video.currentTime = target;
      return;
    }
    target = null;
  };

  video.addEventListener('seeking', onSeeking);
  video.addEventListener('seeked', onSeeked);
  return () => {
    video.removeEventListener('seeking', onSeeking);
    video.removeEventListener('seeked', onSeeked);
  };
}

function isBuffered(video: HTMLMediaElement, t: number): boolean {
  const b = video.buffered;
  for (let i = 0; i < b.length; i++) {
    if (b.start(i) <= t && t < b.end(i) - 0.1) return true;
  }
  return false;
}
