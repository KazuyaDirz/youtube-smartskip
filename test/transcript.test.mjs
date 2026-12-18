import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const script = new vm.Script(
  await readFile(new URL('../src/transcript.js', import.meta.url), 'utf8'),
  { filename: 'transcript.js' }
);

class FakeNode {
  tagName;
  id = '';
  className = '';
  textContent = '';
  value = '';
  title = '';
  checked = false;
  open = false;
  disabled = false;
  hidden = false;
  style = {
    props: new Map(),
    setProperty(k, v) { this.props.set(k, v); },
    getPropertyValue(k) { return this.props.get(k) ?? ''; },
  };
  dataset = {};
  attributes = new Map();
  children = [];
  parentElement = null;
  listeners = new Map();

  constructor(tagName, props = {}) {
    this.tagName = tagName.toUpperCase();
    Object.assign(this, props);
  }

  get isConnected() {
    let cur = this;
    while (cur.parentElement) cur = cur.parentElement;
    return cur.tagName === 'DOCUMENT';
  }

  get lastElementChild() {
    return this.children.at(-1) ?? null;
  }

  get nextSibling() {
    if (!this.parentElement) return null;
    const idx = this.parentElement.children.indexOf(this);
    return idx >= 0 ? (this.parentElement.children[idx + 1] ?? null) : null;
  }

  get nextElementSibling() {
    return this.nextSibling;
  }

  setAttribute(name, val) {
    this.attributes.set(name, String(val));
    if (name === 'id') this.id = String(val);
    if (name === 'class') this.className = String(val);
  }

  getAttribute(name) {
    if (name === 'id' && this.id) return this.id;
    if (name === 'class' && this.className) return this.className;
    return this.attributes.get(name) ?? null;
  }

  append(...nodes) {
    for (const node of nodes) {
      node.remove?.();
      node.parentElement = this;
      this.children.push(node);
    }
  }

  before(node) {
    if (!this.parentElement) return;
    this.parentElement.insertBefore(node, this);
  }

  after(node) {
    if (!this.parentElement) return;
    this.parentElement.insertBefore(node, this.nextSibling);
  }

  insertBefore(node, ref) {
    node.remove?.();
    node.parentElement = this;
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx >= 0) this.children.splice(idx, 0, node);
    else this.children.push(node);
  }

  replaceChildren(...nodes) {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
    this.append(...nodes);
  }

  remove() {
    if (!this.parentElement) return;
    const idx = this.parentElement.children.indexOf(this);
    if (idx >= 0) this.parentElement.children.splice(idx, 1);
    this.parentElement = null;
  }

  showModal() {
    this.open = true;
  }

  close() {
    this.open = false;
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  dispatchEvent(event) {
    for (const fn of this.listeners.get(event.type) ?? []) fn(event);
  }

  click() {
    this.dispatchEvent({
      type: 'click',
      preventDefault() {},
      stopPropagation() {},
    });
  }

  closest(selector) {
    let cur = this;
    while (cur && cur.tagName !== 'DOCUMENT') {
      if (splitTopLevelCommas(selector).some(sel => matchesChain(cur, sel))) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  get classList() {
    const self = this;
    return {
      contains(cls) { return self.className.split(/\s+/).filter(Boolean).includes(cls); },
      add(cls) {
        if (!this.contains(cls)) self.className = `${self.className} ${cls}`.trim();
      },
    };
  }

  querySelectorAll(selector) {
    const groups = splitTopLevelCommas(selector);
    const results = [];
    const visit = node => {
      for (const child of node.children) {
        if (groups.some(sel => matchesChain(child, sel))) results.push(child);
        visit(child);
      }
    };
    visit(this);
    return results;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function splitTopLevelCommas(selector) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of selector) {
    if (ch === '[' || ch === '(') depth++;
    else if (ch === ']' || ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function tokenizeChain(selector) {
  const tokens = [];
  let depth = 0;
  let cur = '';
  for (const ch of selector.trim()) {
    if (ch === '[' || ch === '(') depth++;
    else if (ch === ']' || ch === ')') depth--;
    if ((ch === ' ' || ch === '>') && depth === 0) {
      if (cur) { tokens.push(cur); cur = ''; }
      if (ch === '>') tokens.push('>');
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function matchesChain(node, selector) {
  const tokens = tokenizeChain(selector);
  if (!matchesSimple(node, tokens.at(-1))) return false;
  let cur = node;
  let i = tokens.length - 2;
  while (i >= 0) {
    if (tokens[i] === '>') {
      i--;
      cur = cur.parentElement;
      if (!cur || cur.tagName === 'DOCUMENT' || !matchesSimple(cur, tokens[i])) return false;
      i--;
    } else {
      const target = tokens[i];
      cur = cur.parentElement;
      while (cur && cur.tagName !== 'DOCUMENT' && !matchesSimple(cur, target)) {
        cur = cur.parentElement;
      }
      if (!cur || cur.tagName === 'DOCUMENT') return false;
      i--;
    }
  }
  return true;
}

function matchesSimple(node, token) {
  if (!node || node.tagName === 'DOCUMENT') return false;
  let rest = token;
  const notMatch = /:not\(([^)]+)\)/.exec(rest);
  if (notMatch) {
    if (matchesSimple(node, notMatch[1])) return false;
    rest = rest.replace(notMatch[0], '');
  }
  const attrs = [...rest.matchAll(/\[([^\]]+)\]/g)].map(m => m[1]);
  rest = rest.replace(/\[[^\]]+\]/g, '');
  const idMatch = /#([A-Za-z0-9_-]+)/.exec(rest);
  if (idMatch && node.id !== idMatch[1]) return false;
  rest = rest.replace(/#[A-Za-z0-9_-]+/g, '');
  const classes = [...rest.matchAll(/\.([A-Za-z0-9_-]+)/g)].map(m => m[1]);
  for (const cls of classes) if (!node.classList.contains(cls)) return false;
  rest = rest.replace(/\.[A-Za-z0-9_-]+/g, '').trim();
  if (rest && rest !== '*' && node.tagName !== rest.toUpperCase()) return false;

  for (const attr of attrs) {
    const m = /^([A-Za-z0-9_-]+)(?:(\*=|=)"([^"]*)"(?:\s*i)?)?$/.exec(attr.trim());
    if (!m) return false;
    const [, name, op, expected] = m;
    const actual = node.getAttribute(name);
    if (!op) {
      if (actual === null) return false;
    } else if (op === '=') {
      if (actual !== expected) return false;
    } else if (op === '*=') {
      if (!actual || !actual.toLowerCase().includes(expected.toLowerCase())) return false;
    }
  }
  return true;
}

function makeSegment(ts, text) {
  const seg = new FakeNode('transcript-segment-view-model', { className: 'ytwTranscriptSegmentViewModelHost' });
  const tsDiv = new FakeNode('div', { className: 'ytwTranscriptSegmentViewModelTimestamp', textContent: ts });
  const span = new FakeNode('span', { className: 'ytAttributedStringHost', textContent: text });
  span.setAttribute('role', 'text');
  seg.append(tsDiv, span);
  return seg;
}

function createEnvironment(meta = {}, initialSettings = {}) {
  const doc = new FakeNode('DOCUMENT');
  doc.title = 'Ce qui se Rapproche le Plus d’une Technologie Extraterrestre - YouTube';
  doc.body = new FakeNode('body');
  doc.append(doc.body);
  doc.createElement = tag => new FakeNode(tag);
  doc.createElementNS = (_ns, tag) => new FakeNode(tag);

  const watchMetadata = new FakeNode('ytd-watch-metadata');
  const h1 = new FakeNode('h1');
  const titleNode = new FakeNode('yt-formatted-string', {
    textContent: 'Ce qui se Rapproche le Plus d’une Technologie Extraterrestre',
  });
  h1.append(titleNode);

  // Action bar with Like/Dislike + Share + Save
  const actions = new FakeNode('div', { id: 'actions' });
  const menuRenderer = new FakeNode('ytd-menu-renderer');
  const topLevelButtons = new FakeNode('div', { id: 'top-level-buttons-computed' });
  const likeDislike = new FakeNode('segmented-like-dislike-button-view-model');
  const shareButton = new FakeNode('yt-button-view-model', { textContent: 'Partager' });
  topLevelButtons.append(likeDislike, shareButton);
  menuRenderer.append(topLevelButtons);
  actions.append(menuRenderer);
  watchMetadata.append(h1, actions);

  // YouTube profile menu
  const profileMenu = new FakeNode('ytd-multi-page-menu-renderer');
  profileMenu.append(new FakeNode('ytd-active-account-header-renderer'));
  const sections = new FakeNode('div', { id: 'sections' });
  const nativeCompactLink = new FakeNode('ytd-compact-link-renderer');
  nativeCompactLink.append(new FakeNode('yt-formatted-string', { id: 'label', textContent: 'Paramètres' }));
  sections.append(nativeCompactLink);
  profileMenu.append(sections);

  const flexy = new FakeNode('ytd-watch-flexy');
  const isoMeta = new FakeNode('meta');
  isoMeta.setAttribute('itemprop', 'duration');
  isoMeta.setAttribute('content', 'PT54M55S');
  flexy.append(isoMeta);

  const panel = new FakeNode('ytd-engagement-panel-section-list-renderer');
  panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
  const header = new FakeNode('div', { id: 'header' });
  const titleHeader = new FakeNode('ytd-engagement-panel-title-header-renderer');
  const subheader = new FakeNode('div', { id: 'subheader' });
  const chipBar = new FakeNode('chip-bar-view-model', { className: 'ytChipBarViewModelHost' });
  const tablist = new FakeNode('div', { className: 'ytChipBarViewModelChipBarScrollContainer' });
  tablist.setAttribute('role', 'tablist');

  const chapWrap = new FakeNode('div', { className: 'ytChipBarViewModelChipWrapper' });
  const chapBtn = new FakeNode('button', { textContent: 'Chapitres' });
  chapBtn.setAttribute('role', 'tab');
  chapBtn.setAttribute('aria-label', 'Chapitres');
  chapBtn.setAttribute('aria-selected', 'true');
  chapWrap.append(chapBtn);

  const transWrap = new FakeNode('div', { className: 'ytChipBarViewModelChipWrapper' });
  const transBtn = new FakeNode('button', { textContent: 'Transcription' });
  transBtn.setAttribute('role', 'tab');
  transBtn.setAttribute('aria-label', 'Transcription');
  transBtn.setAttribute('aria-selected', 'false');
  transWrap.append(transBtn);

  tablist.append(chapWrap, transWrap);
  chipBar.append(tablist);
  subheader.append(chipBar);
  titleHeader.append(subheader);
  header.append(titleHeader);

  const content = new FakeNode('div', { id: 'content' });
  panel.append(header, content);
  doc.body.append(flexy, watchMetadata, panel, profileMenu);

  let copiedText = null;
  const settings = {
    enabled: true,
    copyButtons: true,
    timeline: true,
    includePrompt: true,
    promptText: 'Analyse avec smartskip',
    debug: false,
    ...initialSettings,
  };
  const location = { href: 'https://www.youtube.com/watch?v=MiUHjLxm3V0' };
  const context = vm.createContext({
    document: doc,
    location,
    URL,
    Event: class { constructor(type) { this.type = type; } },
    getComputedStyle: () => ({ color: 'rgb(241, 241, 241)', font: '400 14px Roboto', columnGap: '0px', marginLeft: '8px', marginRight: '0px' }),
    navigator: {
      clipboard: {
        async writeText(val) { copiedText = val; },
      },
    },
    setTimeout,
    clearTimeout,
    Date,
  });
  script.runInContext(context);
  const currentMeta = { videoId: 'MiUHjLxm3V0', ad: false, duration: 3295, ...meta };
  const transcript = context.YouTubeSmartSkip.createTranscript({
    getMeta: () => currentMeta,
    getSettings: () => settings,
    updateSetting: (k, v) => { settings[k] = v; },
  });

  return {
    doc,
    panel,
    topLevelButtons,
    likeDislike,
    shareButton,
    sections,
    tablist,
    chapBtn,
    transBtn,
    content,
    transcript,
    currentMeta,
    settings,
    location,
    getCopied: () => copiedText,
  };
}

test('transcript: mounts button directly to the right of Like/Dislike and in chip bar, prepends "Analyse avec smartskip", and toggles via Smartskip profile menu', async () => {
  const {
    doc, topLevelButtons, likeDislike, shareButton, sections,
    tablist, chapBtn, transBtn, content, transcript, settings, getCopied,
  } = createEnvironment({
    ad: true,
    duration: 15, // Ad duration must be ignored in favor of meta itemprop="duration" PT54M55S
  });

  transBtn.addEventListener('click', () => {
    chapBtn.setAttribute('aria-selected', 'false');
    transBtn.setAttribute('aria-selected', 'true');
    content.replaceChildren(
      makeSegment('0:00', '- This is a microchip.'),
      makeSegment('0:01', 'When you zoom in,\n  you find a nanoscopic computing city.'),
      makeSegment('54:47', 'Thank you for watching.')
    );
  });

  transcript.mount('MiUHjLxm3V0');

  // 1. Verify icon-only placement right to the right of Like/Dislike (before Share)
  assert.equal(topLevelButtons.children.length, 3);
  assert.equal(topLevelButtons.children[0], likeDislike);
  const actionBtn = topLevelButtons.children[1];
  assert.equal(topLevelButtons.children[2], shareButton);
  assert.equal(actionBtn.dataset.variant, 'action');
  assert.equal(actionBtn.querySelector('span'), null, 'Action button must be icon-only with no text');
  assert.equal(actionBtn.querySelector('svg')?.getAttribute('width'), '24');
  assert.equal(actionBtn.style.marginLeft, '8px');
  assert.equal(actionBtn.style.marginRight, '0px');

  // 2. Verify secondary chip right of Chapitres and Transcription
  assert.equal(tablist.children.length, 3);

  // 3. Click fast-access button next to Like/Dislike with includePrompt=true (default)
  actionBtn.click();
  await new Promise(resolve => setTimeout(resolve, 320));

  assert.equal(actionBtn.dataset.state, 'copied');
  assert.equal(actionBtn.querySelector('span'), null, 'Copied state stays icon-only');
  assert.match(actionBtn.title, /3 lignes copiées/);
  assert.equal(
    getCopied(),
    [
      'Analyse avec smartskip',
      '',
      'Titre : Ce qui se Rapproche le Plus d’une Technologie Extraterrestre',
      'URL : https://www.youtube.com/watch?v=MiUHjLxm3V0',
      'Durée : 54:55',
      '',
      '0:00 - This is a microchip.',
      '0:01 When you zoom in, you find a nanoscopic computing city.',
      '54:47 Thank you for watching.',
    ].join('\n')
  );

  // 4. Verify "Smartskip" menu entry in YouTube profile menu before native settings
  assert.equal(sections.children.length, 2);
  const menuEntry = sections.children[0];
  assert.equal(menuEntry.className, 'smartskip-menu-entry');
  assert.equal(menuEntry.querySelector('.smartskip-settings-label').textContent, 'Smartskip');

  // 5. Open Smartskip dialog, customize promptText, then toggle off "Copier le prompt avec la transcription"
  menuEntry.click();
  const dialog = doc.querySelector('#smartskip-dialog');
  assert.ok(dialog?.open, 'Smartskip settings dialog opens as modal');
  const toggleLabels = dialog.querySelectorAll('.smartskip-toggle-label').map(n => n.textContent);
  assert.equal(toggleLabels[0], 'Boutons de copie sur YouTube');
  assert.equal(toggleLabels[1], 'Copier le prompt avec la transcription');

  const promptField = dialog.querySelector('input.smartskip-prompt-input');
  assert.equal(promptField.value, 'Analyse avec smartskip');
  promptField.value = 'Summarize with SmartSkip';
  promptField.dispatchEvent({ type: 'change' });
  assert.equal(settings.promptText, 'Summarize with SmartSkip');

  actionBtn.click();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.match(getCopied(), /^Summarize with SmartSkip\n\nTitre :/);

  const toggles = dialog.querySelectorAll('input.smartskip-toggle-input');
  const copyButtonsToggle = toggles[0];
  const promptToggle = toggles[1];
  assert.equal(promptToggle.checked, true);
  promptToggle.checked = false;
  promptToggle.dispatchEvent({ type: 'change' });
  assert.equal(settings.includePrompt, false);
  assert.equal(promptField.disabled, true);

  // 6. Click button again -> instant cached copy WITHOUT prompt
  actionBtn.click();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(
    getCopied(),
    [
      'Titre : Ce qui se Rapproche le Plus d’une Technologie Extraterrestre',
      'URL : https://www.youtube.com/watch?v=MiUHjLxm3V0',
      'Durée : 54:55',
      '',
      '0:00 - This is a microchip.',
      '0:01 When you zoom in, you find a nanoscopic computing city.',
      '54:47 Thank you for watching.',
    ].join('\n')
  );

  // 7. Turning off "Boutons de copie sur YouTube" removes page copy buttons while keeping profile menu
  copyButtonsToggle.checked = false;
  copyButtonsToggle.dispatchEvent({ type: 'change' });
  transcript.mount('MiUHjLxm3V0');
  assert.equal(topLevelButtons.children.length, 2);
  assert.equal(doc.querySelector('.smartskip-menu-entry'), menuEntry);

  transcript.destroy();
});

test('transcript: SPA navigation never copies or caches previous video segments even after >2.2s delay', async () => {
  const { content, transBtn, transcript, currentMeta, location, doc } = createEnvironment({}, { includePrompt: false });
  transBtn.setAttribute('aria-selected', 'true');
  content.replaceChildren(
    makeSegment('0:00', 'Old video intro'),
    makeSegment('0:15', 'Old video second line')
  );

  transcript.mount('MiUHjLxm3V0');
  transcript.onNavigateStart();

  currentMeta.videoId = 'uw99Hi-zRds';
  currentMeta.duration = 2065;
  location.href = 'https://www.youtube.com/watch?v=uw99Hi-zRds';
  doc.querySelector('ytd-watch-metadata h1 yt-formatted-string').textContent = 'Vidéo Numerama';
  transcript.mount('uw99Hi-zRds');

  // Render new video segments AFTER 2.4s (past the former 2.2s allowStale bug threshold)
  setTimeout(() => {
    content.replaceChildren(
      makeSegment('0:00', 'Nouvelle vidéo intro'),
      makeSegment('28:10', 'Début du passage clé')
    );
  }, 2400);

  const result = await transcript.extract();
  assert.equal(result.count, 2);
  assert.match(result.text, /Titre : Vidéo Numerama/);
  assert.match(result.text, /URL : https:\/\/www\.youtube\.com\/watch\?v=uw99Hi-zRds/);
  assert.match(result.text, /Durée : 34:25/);
  assert.match(result.text, /28:10 Début du passage clé/);
  assert.doesNotMatch(result.text, /Old video/);

  // Verify subsequent cached call also returns the new video's transcript
  const cached = await transcript.extract();
  assert.doesNotMatch(cached.text, /Old video/);
  assert.match(cached.text, /28:10 Début du passage clé/);
  transcript.destroy();
});

test('transcript: refreshes cache on language track change, includes current video chapters, supports localized panels and waits on progressive long-video batches', async () => {
  const { doc, panel, transBtn, content, transcript } = createEnvironment(
    { videoId: 'uw99Hi-zRds', duration: 3600 },
    { includePrompt: false }
  );
  // Localized tab label (Spanish) + structural target-id
  transBtn.textContent = 'Transcripción';
  transBtn.setAttribute('aria-label', 'Transcripción');
  transBtn.setAttribute('aria-selected', 'true');
  panel.setAttribute('target-id', 'engagement-panel-searchable-transcript');

  // Add creator chapters (one valid for uw99Hi-zRds, one stale from another video that must be ignored)
  const chapterList = new FakeNode('ytd-macro-markers-list-renderer');
  const makeChapter = (vid, time, title) => {
    const item = new FakeNode('ytd-macro-markers-list-item-renderer');
    const a = new FakeNode('a', { id: 'endpoint' });
    a.setAttribute('href', `/watch?v=${vid}&t=0s`);
    const h4 = new FakeNode('h4', { className: 'macro-markers', textContent: title });
    const t = new FakeNode('div', { id: 'time', textContent: time });
    item.append(a, h4, t);
    return item;
  };
  chapterList.append(
    makeChapter('uw99Hi-zRds', '0:00', 'Intro'),
    makeChapter('uw99Hi-zRds', '4:06', 'Test complet'),
    makeChapter('OLDVIDEO123', '9:99', 'Stale chapter')
  );
  doc.body.append(chapterList);

  // Progressive batch 1 covering only first 60s of a 3600s video, then batch 2 arriving 180ms later
  content.replaceChildren(
    makeSegment('0:00', 'Hola mundo'),
    makeSegment('0:45', 'Primera parte')
  );
  setTimeout(() => {
    content.replaceChildren(
      makeSegment('0:00', 'Hola mundo'),
      makeSegment('0:45', 'Primera parte'),
      makeSegment('55:10', 'Conclusión completa')
    );
  }, 180);

  transcript.mount('uw99Hi-zRds');
  const firstExtract = await transcript.extract();
  assert.equal(firstExtract.count, 3, 'Waited for second progressive batch on long video');
  assert.match(firstExtract.text, /Chapitres :\n0:00 Intro\n4:06 Test complet/);
  assert.doesNotMatch(firstExtract.text, /Stale chapter/);
  assert.match(firstExtract.text, /55:10 Conclusión completa/);

  // User switches YouTube transcript language track in open panel -> cache refreshes automatically
  content.replaceChildren(
    makeSegment('0:00', 'Bonjour tout le monde'),
    makeSegment('0:45', 'Première partie'),
    makeSegment('55:10', 'Conclusion complète')
  );
  const secondExtract = await transcript.extract();
  assert.match(secondExtract.text, /55:10 Conclusion complète/);
  assert.doesNotMatch(secondExtract.text, /Conclusión completa/);

  transcript.destroy();
});
