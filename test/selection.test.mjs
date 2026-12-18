import assert from 'node:assert/strict';
import test from 'node:test';
import '../src/selection.js';

const { Selection, SeekGuard } = globalThis.YouTubeSmartSkip.playback;
const seek = time => ({ type: 'seek', time });
const pause = end => ({ type: 'pause', end });

test('Numerama: jump to the first passage despite old resume position, skip the gap, then pause', () => {
  const run = new Selection([[404, 634], [1241, 1451]]);
  assert.deepEqual(run.sample(1530), seek(404));
  assert.equal(run.sample(404), null);
  assert.deepEqual(run.summary(500), { total: 440, remaining: 344, index: 0 });
  assert.equal(run.sample(633.999), null);
  assert.deepEqual(run.sample(634), seek(1241));
  assert.equal(run.sample(1241), null);
  assert.deepEqual(run.sample(1451), pause(1451));
  assert.equal(run.sample(1452), null);
  assert.deepEqual(run.goTo(0), seek(404));
});

test('a forward jump inside an interval continues; a jump into a gap goes forward only', () => {
  const run = new Selection([[0, 10], [20, 30], [40, 50]]);
  assert.deepEqual(run.sample(0), seek(0));
  assert.equal(run.sample(5), null);
  assert.deepEqual(run.sample(35), seek(40));
  assert.deepEqual(run.sample(60), pause(50));
});

test('manual seeks in kept passages preserve filtering; excluded passages turn on free playback', () => {
  const run = new Selection([[3, 5], [7, 9]]);
  run.sample(0);
  assert.equal(run.sample(8, { manual: true }), null);
  assert.deepEqual(run.sample(6, { manual: true }), { type: 'free' });
  assert.equal(run.sample(9.5), null);
  assert.deepEqual(run.resume(9.5), seek(3));
  run.sample(6, { manual: true });
  assert.deepEqual(run.resume(6), seek(7));
});

test('pause slightly before native ending when requested; sessions and guards are isolated', () => {
  const first = new Selection([[0, 10]]);
  const second = new Selection([[0, 10]]);
  first.sample(0);
  assert.deepEqual(first.sample(9.95, { finishEarly: true }), pause(10));
  assert.equal(second.completed, false);
  const guard = new SeekGuard();
  assert.equal(guard.allow(40, 0), true);
  assert.equal(guard.allow(40, 50), true);
  assert.equal(guard.allow(40, 100), false);
  assert.equal(guard.allow(45, 100), true);
  assert.equal(guard.allow(40, 3000), true);
});
