import assert from 'node:assert/strict';
import test from 'node:test';
import '../src/links.js';

const { parseRanges, parseLink, selectedRanges, makeLink, resolveImport, clock } = globalThis.YouTubeSmartSkip.links;
const watch = 'https://www.youtube.com/watch?v=uw99Hi-zRds';

test('Numerama: round trip, 7:20 selected of 34:25 and 27:05 saved', () => {
  const url = `${watch}#keep=404-634,1241-1451`;
  const spec = parseLink(url);
  assert.equal(makeLink(spec), url);
  const ranges = selectedRanges(spec, 2065);
  assert.deepEqual(ranges, [[404, 634], [1241, 1451]]);
  const total = ranges.reduce((sum, [start, end]) => sum + end - start, 0);
  assert.equal(clock(total), '7:20');
  assert.equal(clock(2065 - total), '27:05');
  assert.equal((100 * (2065 - total) / 2065).toFixed(1), '78.7');
});

test('starts at zero, accepts decimals and merges overlapping, duplicate and touching ranges', () => {
  assert.deepEqual(parseRanges('8-9,0-4.25,4.25-6,8-9,3-5,10-12.345'), [[0, 6], [8, 9], [10, 12.345]]);
  assert.equal(clock(69.25), '1:09,25');
});

test('single range, URL encoding, query alternative and short link', () => {
  assert.deepEqual(parseLink(`${watch}&keep=1-3%2C5-7`).ranges, [[1, 3], [5, 7]]);
  assert.equal(makeLink(parseLink('https://youtu.be/uw99Hi-zRds#keep=3-9')), `${watch}#keep=3-9`);
  assert.deepEqual(parseLink(`${watch}&keep=9-10#keep=1-3`).ranges, [[1, 3]]);
  assert.deepEqual(parseLink(`${watch}&keep=1-3#t=42`).ranges, [[1, 3]]);
});

test('invalid input fails open, including mixtures of valid and invalid ranges', () => {
  for (const fragment of ['keep=', 'keep=5-3', 'keep=-5-3', 'keep=3-3', 'keep=3-4,junk', 'keep=3-4,',
    'keep=1e2-150', 'keep=0.0001-4', 'keep=%E0%A4%A-10', 'keep=1-4&keep=5-9', 'keep=1-4&skip=5-9']) {
    const parsed = parseLink(`${watch}#${fragment}`);
    assert.ok(parsed.error, fragment);
    assert.equal(parsed.key, undefined, fragment);
  }
  assert.equal(parseRanges('1-2,'.repeat(100) + '1-2'), null);
  assert.equal(parseRanges('1'.repeat(4097)), null);
  assert.deepEqual(parseLink(watch), { videoId: 'uw99Hi-zRds' });
  assert.deepEqual(parseLink('https://www.youtube.com.evil.example/watch?v=uw99Hi-zRds#keep=2-5'), {});
  assert.deepEqual(parseLink('https://www.youtube.com/shorts/uw99Hi-zRds#keep=2-5'), {});
});

test('clips end to the duration, drops ranges starting beyond it and rejects live duration', () => {
  const spec = parseLink(`${watch}#keep=50-60,70-100,90-100,110-130`);
  assert.deepEqual(selectedRanges(spec, 80), [[50, 60], [70, 80]]);
  assert.deepEqual(selectedRanges(spec, 30), []);
  assert.deepEqual(selectedRanges(spec, Infinity), []);
});

test('skip computes the complement, including leading and terminal exclusions', () => {
  const spec = parseLink(`${watch}#skip=0-5,10-15,20-80`);
  assert.deepEqual(selectedRanges(spec, 40), [[5, 10], [15, 20]]);
  assert.deepEqual(selectedRanges(spec, 5), []);
});

test('ChatGPT links with minute timestamps and tracking parameters', () => {
  const base = 'https://www.youtube.com/watch?v=s4aADmBBX3w&utm_source=chatgpt.com#keep=';
  for (const [input, expected, duration] of [
    ['04:06-07:56,09:04-11:05,13:44-19:46,20:07-23:47,24:18-29:21,30:58-33:58',
      '246-476,544-665,824-1186,1207-1427,1458-1761,1858-2038', '23:36'],
    ['04:06-11:05,13:44-23:47,24:18-33:58', '246-665,824-1427,1458-2038', '26:42'],
    ['00:00-34:17', '0-2057', '34:17'],
  ]) {
    const spec = parseLink(base + input);
    assert.deepEqual(spec.ranges, parseRanges(expected));
    assert.equal(clock(selectedRanges(spec, 2057).reduce((sum, [a, b]) => sum + b - a, 0)), duration);
  }
});

test('hours, mixed units, encoded timecodes, clock h:mm:ss and skip round trip in seconds', () => {
  assert.deepEqual(parseRanges('0-01:00,60-1:02:15,62:15-01:02:16.5'), [[0, 3736.5]]);
  assert.equal(clock(3600), '1:00:00');
  assert.equal(clock(3735.5), '1:02:15,5');
  const spec = parseLink(watch + '&skip=59%3A59-01%3A00%3A01');
  assert.equal(makeLink(spec), watch + '#skip=3599-3601');
  assert.deepEqual(selectedRanges(spec, 3700), [[0, 3599], [3601, 3700]]);
  assert.equal(parseLink(makeLink(spec)).key, spec.key);
});

test('accepts typographic dashes, spaces around dashes, mobile m.youtube.com links and smart import formats', () => {
  assert.deepEqual(parseRanges('04:06 - 07:56, 09:04 – 11:05, 13:44—19:46'), [[246, 476], [544, 665], [824, 1186]]);
  const mobile = parseLink('https://m.youtube.com/watch?v=uw99Hi-zRds#keep=04:06 - 07:56');
  assert.equal(makeLink(mobile), `${watch}#keep=246-476`);

  const md = resolveImport('- [Essentiel](https://www.youtube.com/watch?v=uw99Hi-zRds#keep=228-516) — 4 min 48 s', 'uw99Hi-zRds');
  assert.equal(md, `${watch}#keep=228-516`);
  assert.equal(resolveImport('#skip=0-30, 60–90', 'uw99Hi-zRds'), `${watch}#skip=0-30, 60–90`);
  assert.deepEqual(parseLink(resolveImport('skip=0-30, 60–90', 'uw99Hi-zRds')).ranges, [[0, 30], [60, 90]]);
  assert.deepEqual(parseLink(resolveImport('12-35, 04:06 - 07:56', 'uw99Hi-zRds')).ranges, [[12, 35], [246, 476]]);
});

test('invalid clock fields reject the entire selection', () => {
  for (const bad of ['04:75', '1:60:00', '1:2', '1::02', '1:02:03:04', '0:00.1234', '99999999:00']) {
    assert.equal(parseRanges('0-1,2-' + bad), null, bad);
  }
  assert.equal(parseRanges('01:00-60'), null);
});
