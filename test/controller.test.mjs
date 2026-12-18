import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const scripts = await Promise.all(['links.js', 'selection.js', 'content.js'].map(async name =>
  new vm.Script(await readFile(new URL(`../src/${name}`, import.meta.url), 'utf8'), { filename: name })));
const first = 'uw99Hi-zRds';
const second = 'abcdefghijk';
const link = (id, ranges) => `https://www.youtube.com/watch?v=${id}${ranges ? `#keep=${ranges}` : ''}`;
const flush = () => new Promise(resolve => setImmediate(resolve));

class Signals {
  listeners = new Map();
  addEventListener(type, action) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(action);
  }
  removeEventListener(type, action) { this.listeners.get(type)?.delete(action); }
  emit(type, properties = {}) {
    for (const action of this.listeners.get(type) ?? []) action({ type, ...properties });
  }
}

class FakeVideo extends Signals {
  isConnected = true;
  currentSrc = 'blob:first';
  readyState = 4;
  duration = 2065;
  playbackRate = 1;
  paused = true;
  seeking = false;
  seeks = [];
  #time = 780;

  get currentTime() { return this.#time; }
  set currentTime(time) {
    this.seeks.push(time);
    this.externalSeek(time);
  }

  externalSeek(time) {
    this.#time = time;
    this.seeking = true;
    this.emit('seeking');
    queueMicrotask(() => {
      this.seeking = false;
      this.emit('seeked');
    });
  }

  play() {
    this.paused = false;
    this.emit('play');
    return Promise.resolve();
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.emit('pause');
  }

  progress(time) {
    this.#time = time;
    this.emit('timeupdate');
  }
}

async function setup(href, settings = {}) {
  const video = new FakeVideo();
  const player = {
    classList: new Set(),
    querySelector: () => video,
    contains: () => true,
  };
  player.classList.contains = player.classList.has.bind(player.classList);
  const page = { id: first, querySelector: () => player, getAttribute: () => page.id };
  const document = Object.assign(new Signals(), { querySelector: selector => selector.startsWith('ytd-') ? page : video });
  const navigation = Object.assign(new Signals(), { currentEntry: { key: 'first' } });
  const window = Object.assign(new Signals(), { navigation });
  const location = { href };
  const timers = new Map();
  let timerId = 0;
  let receive;
  let command;
  const notifications = [];
  const context = vm.createContext({
    document, window, location, URL, URLSearchParams, queueMicrotask, performance, console,
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout(action, delay) { timers.set(++timerId, { action, delay }); return timerId; },
    clearTimeout(id) { timers.delete(id); },
    history: { replaceState: (_state, _unused, url) => {
      location.href = url;
      navigation.emit('currententrychange');
    } },
    chrome: {
      runtime: { id: 'test', onMessage: { addListener: action => { receive = action; } } },
      storage: { local: { get: async defaults => ({ ...defaults, ...settings }) }, onChanged: { addListener() {} } },
    },
  });
  scripts[0].runInContext(context);
  scripts[1].runInContext(context);
  context.YouTubeSmartSkip.createView = action => {
    command = action;
    return { mount() {}, destroy() {}, render() {}, notify(msg) { notifications.push(msg); } };
  };
  scripts[2].runInContext(context);
  await flush();
  return {
    video, player, page, location, document, window, timers, notifications,
    command: (...args) => command(...args),
    message(type = 'status', url) {
      let response;
      receive({ type: `smartskip:${type}`, url }, { id: 'test' }, value => { response = value; });
      return response;
    },
  };
}

test('controller: direct link, paused seek, playback rate, second passage and final pause', async () => {
  const { video, timers, message } = await setup(link(first, '404-634,1241-1451'));
  assert.deepEqual(video.seeks, [404]);
  assert.equal(video.paused, true);
  assert.equal(timers.size, 0);
  await video.play();
  video.playbackRate = 2;
  video.emit('ratechange');
  assert.equal([...timers.values()][0].delay, 115000);
  video.progress(634);
  await flush();
  assert.deepEqual(video.seeks, [404, 1241]);
  video.progress(1451);
  assert.equal(message().completed, true);
  assert.equal(video.paused, true);
  await video.play();
  assert.equal(video.paused, true);
});

test('controller: simulated preroll defers seeks and a SponsorBlock-style jump beyond the end never rewinds', async () => {
  const state = await setup(link(first, '404-634,1241-1451'), { enabled: false });
  assert.deepEqual(state.video.seeks, []);
  const run = await setup(link(first));
  run.player.classList.add('ad-showing');
  run.video.duration = 20;
  run.message('import', link(first, '404-634,1241-1451'));
  assert.equal(run.message().ad, true);
  assert.deepEqual(run.video.seeks, []);
  run.player.classList.delete('ad-showing');
  run.video.duration = 2065;
  run.video.emit('durationchange');
  await flush();
  await run.video.play();
  run.video.externalSeek(1600);
  await flush();
  assert.deepEqual(run.video.seeks, [404]);
  assert.equal(run.video.paused, true);
});

test('controller: native timeline input switches to free playback, then resume returns to the selection', async () => {
  const { video, window, message, command } = await setup(link(first, '404-634,1241-1451'));
  window.emit('pointerdown', { isTrusted: true, pointerId: 1, target: { closest: () => true } });
  video.externalSeek(780);
  window.emit('pointerup', { pointerId: 1 });
  await flush();
  assert.equal(message().free, true);
  assert.equal(video.currentTime, 780);
  command('resume');
  await flush();
  assert.equal(message().free, false);
  assert.deepEqual(video.seeks, [404, 1241]);
});

test('controller: SPA waits for new media; standard links, invalid links and another tab stay independent', async () => {
  const { video, location, window, document, page, message } = await setup(link(first, '404-634'));
  const other = await setup(`${link(first)}#keep=malformé`);
  assert.deepEqual(other.video.seeks, []);
  assert.ok(other.message().error);
  assert.match(message('import', link(second, '20-45')).error, /cet onglet/);
  document.emit('yt-navigate-start');
  location.href = link(second, '20-45');
  window.navigation.currentEntry = { key: 'second' };
  page.id = second;
  window.navigation.emit('currententrychange');
  document.emit('yt-navigate-finish');
  await flush();
  assert.deepEqual(video.seeks, [404]);
  video.currentSrc = 'blob:second';
  video.emit('loadedmetadata');
  await flush();
  assert.deepEqual(video.seeks, [404, 20]);
  location.href = link(second);
  window.navigation.currentEntry = { key: 'third' };
  window.emit('popstate');
  await flush();
  assert.equal(message().link, null);
  video.progress(46);
  assert.deepEqual(video.seeks, [404, 20]);
  location.href = link(second, '20-45');
  window.navigation.currentEntry = { key: 'second' };
  window.emit('popstate');
  await flush();
  assert.deepEqual(video.seeks, [404, 20, 20]);
});

test('controller: retain a stripped URL only on its history entry and restore it for refresh', async () => {
  const smartLink = link(first, '404-634,1241-1451');
  const { video, location, window, message, timers } = await setup(smartLink);
  location.href = link(first);
  window.navigation.emit('currententrychange');
  await flush();
  assert.equal(message().link, smartLink);
  const [id, restore] = [...timers.entries()].find(([, timer]) => timer.delay === 350);
  timers.delete(id);
  restore.action();
  await flush();
  assert.equal(location.href, smartLink);
  assert.deepEqual(video.seeks, [404]);

  location.href = link(first);
  window.navigation.currentEntry = { key: 'standard-link' };
  window.navigation.emit('currententrychange');
  await flush();
  assert.equal(message().link, null);
  assert.equal(timers.size, 0);

  location.href = smartLink;
  window.navigation.currentEntry = { key: 'first' };
  window.navigation.emit('currententrychange');
  await flush();
  assert.equal(message().link, smartLink);
});

test('controller: jump notifications and Alt+Shift shortcuts work without conflicting with AltGr, inputs or SponsorBlock keys', async () => {
  const { video, window, message, notifications } = await setup(link(first, '404-634,1241-1451'));
  assert.deepEqual(notifications, ['SmartSkip → 6:44 · Passage 1/2']);

  // Alt+Shift+ArrowRight jumps to next passage (1241 = 20:41)
  let prevented = false;
  window.emit('keydown', {
    isTrusted: true,
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    code: 'ArrowRight',
    key: 'ArrowRight',
    target: { closest: () => null },
    preventDefault() { prevented = true; },
    stopPropagation() {},
  });
  await flush();
  assert.equal(prevented, true);
  assert.equal(video.currentTime, 1241);
  assert.equal(notifications.at(-1), 'SmartSkip → 20:41 · Passage 2/2');

  // AltGr (ctrlKey + altKey on Windows AZERTY) must NOT trigger SmartSkip shortcut
  window.emit('keydown', {
    isTrusted: true,
    altKey: true,
    shiftKey: true,
    ctrlKey: true,
    metaKey: false,
    code: 'ArrowLeft',
    key: 'ArrowLeft',
    target: { closest: () => null },
  });
  await flush();
  assert.equal(video.currentTime, 1241);

  // Typing inside an input/dialog must NOT trigger shortcuts
  window.emit('keydown', {
    isTrusted: true,
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    code: 'KeyS',
    key: 'S',
    target: { closest: sel => sel.includes('input') ? {} : null },
  });
  assert.equal(message().free, false);

  // SponsorBlock keys (Enter, ;, ') are completely untouched
  window.emit('keydown', {
    isTrusted: true,
    altKey: false,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    code: 'Semicolon',
    key: ';',
    target: { closest: () => null },
  });
  assert.equal(message().free, false);

  // Alt+Shift+S toggles free playback then resumes selection, Alt+Shift+ArrowLeft goes back to passage 1
  window.emit('keydown', {
    isTrusted: true,
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    code: 'KeyS',
    key: 'S',
    target: { closest: () => null },
  });
  assert.equal(message().free, true);
  assert.equal(notifications.at(-1), 'SmartSkip · Vidéo intégrale');

  window.emit('keydown', {
    isTrusted: true,
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    code: 'KeyS',
    key: 's',
    target: { closest: () => null },
  });
  assert.equal(message().free, false);
  assert.equal(notifications.at(-1), 'SmartSkip · Sélection active');

  window.emit('keydown', {
    isTrusted: true,
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    code: 'ArrowLeft',
    key: 'ArrowLeft',
    target: { closest: () => null },
  });
  await flush();
  assert.equal(video.currentTime, 404);
  assert.equal(notifications.at(-1), 'SmartSkip → 6:44 · Passage 1/2');
});
