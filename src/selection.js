(() => {
  'use strict';

  const namespace = globalThis.YouTubeSmartSkip ??= {};

  class Selection {
    constructor(ranges) {
      this.ranges = ranges;
      this.started = false;
      this.free = false;
      this.completed = false;
    }

    indexAt(time) {
      return this.ranges.findIndex(([start, end]) => start <= time && time < end);
    }

    nextAfter(time) {
      return this.ranges.findIndex(([start]) => start > time);
    }

    goTo(index) {
      const range = this.ranges[index];
      if (!range) return null;
      this.started = true;
      this.free = false;
      this.completed = false;
      return { type: 'seek', time: range[0] };
    }

    resume(time) {
      this.free = false;
      this.completed = false;
      if (!this.started || time >= this.ranges.at(-1)[1]) return this.goTo(0);
      return this.sample(time);
    }

    sample(time, { manual = false, finishEarly = false } = {}) {
      if (this.free) return null;
      if (manual) {
        this.started = true;
        this.completed = false;
        if (this.indexAt(time) >= 0) return null;
        this.free = true;
        return { type: 'free' };
      }
      if (this.completed) return null;
      if (!this.started) return this.goTo(0);

      const end = this.ranges.at(-1)[1];
      if (time >= end || finishEarly) {
        this.completed = true;
        return { type: 'pause', end };
      }
      if (this.indexAt(time) >= 0) return null;
      return { type: 'seek', time: this.ranges[this.nextAfter(time)][0] };
    }

    summary(time) {
      let total = 0;
      let remaining = 0;
      for (const [start, end] of this.ranges) {
        total += end - start;
        remaining += Math.max(0, end - Math.max(start, time));
      }
      return { total, remaining: this.completed ? 0 : remaining, index: this.indexAt(time) };
    }
  }

  class SeekGuard {
    #targets = new Map();

    allow(target, now) {
      for (const [time, stamps] of this.#targets) {
        const recent = stamps.filter(stamp => now - stamp < 3000);
        if (recent.length) this.#targets.set(time, recent);
        else this.#targets.delete(time);
      }
      const attempts = this.#targets.get(target) ?? [];
      if (attempts.length >= 2) return false;
      attempts.push(now);
      this.#targets.set(target, attempts);
      return true;
    }
  }

  namespace.playback = { Selection, SeekGuard };
})();
