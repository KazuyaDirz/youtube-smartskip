(() => {
  'use strict';

  const namespace = globalThis.YouTubeSmartSkip ??= {};
  const tabLabelPattern = /\b(transcription|transcript|transcripci[oó]n|transkript|trascrizione|transcri[cç][aã]o)\b/i;
  const transcriptTargetId = 'engagement-panel-searchable-transcript';
  const spinnerSelector = 'tp-yt-paper-spinner[active], tp-yt-paper-spinner.active, ytd-continuation-item-renderer tp-yt-paper-spinner';
  const modernSegmentSelector = 'transcript-segment-view-model';
  const legacySegmentSelector = 'ytd-transcript-segment-renderer';
  const defaultPrompt = 'Analyse avec smartskip';
  const svgNs = 'http://www.w3.org/2000/svg';

  function cleanText(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '';
    const total = Math.round(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = String(total % 60).padStart(2, '0');
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}`
      : `${minutes}:${secs}`;
  }

  function parseIsoDuration(iso) {
    if (typeof iso !== 'string') return 0;
    const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(iso.trim());
    if (!match) return 0;
    const hours = Number(match[1] ?? 0);
    const minutes = Number(match[2] ?? 0);
    const seconds = Number(match[3] ?? 0);
    return hours * 3600 + minutes * 60 + seconds;
  }

  function makeIcon(kind, size = 14) {
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    if (kind === 'menu') {
      svg.setAttribute('class', 'smartskip-settings-icon');
      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute('d', 'M5 5.5v13l9.5-6.5L5 5.5zm2 3.7 4.8 2.8L7 14.8V9.2zM17 5h2v14h-2V5z');
      svg.append(path);
      return svg;
    }
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    if (kind === 'check') {
      const poly = document.createElementNS(svgNs, 'polyline');
      poly.setAttribute('points', size >= 22 ? '19 7 10 16 5 11' : '20 6 9 17 4 12');
      svg.append(poly);
    } else if (kind === 'loading') {
      svg.setAttribute('class', 'smartskip-spin-icon');
      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute('d', 'M12 4a8 8 0 1 1-5.66 2.34');
      svg.append(path);
    } else if (size >= 22) {
      // Pixel-aligned 24x24 icon matching YouTube's 2px monochrome action-bar stroke weight
      const rect = document.createElementNS(svgNs, 'rect');
      rect.setAttribute('x', '9');
      rect.setAttribute('y', '9');
      rect.setAttribute('width', '11');
      rect.setAttribute('height', '11');
      rect.setAttribute('rx', '2');
      rect.setAttribute('ry', '2');
      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute('d', 'M5 15V6a2 2 0 0 1 2-2h9');
      svg.append(rect, path);
    } else {
      const rect = document.createElementNS(svgNs, 'rect');
      rect.setAttribute('x', '9');
      rect.setAttribute('y', '9');
      rect.setAttribute('width', '13');
      rect.setAttribute('height', '13');
      rect.setAttribute('rx', '2');
      rect.setAttribute('ry', '2');
      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');
      svg.append(rect, path);
    }
    return svg;
  }

  function copyWithFallback(value) {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-9999px';
    area.style.opacity = '0';
    (document.body ?? document.documentElement).append(area);
    area.select();
    let ok = false;
    try { ok = Boolean(document.execCommand?.('copy')); }
    catch { ok = false; }
    area.remove();
    return ok;
  }

  async function writeClipboard(value) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch {
        // Transient user activation may expire if YouTube took >5s to fetch the transcript.
      }
    }
    return copyWithFallback(value);
  }

  function collectSegments(root) {
    if (!root?.querySelectorAll) return [];
    const modern = [...root.querySelectorAll(modernSegmentSelector)];
    const nodes = modern.length ? modern : [...root.querySelectorAll(legacySegmentSelector)];
    const lines = [];
    for (const node of nodes) {
      const tsNode = modern.length
        ? node.querySelector('.ytwTranscriptSegmentViewModelTimestamp, [class*="Timestamp"]')
        : node.querySelector('.segment-timestamp');
      const txtNode = modern.length
        ? node.querySelector('span.ytAttributedStringHost, span[role="text"], [class*="SegmentText"]')
        : node.querySelector('.segment-text');
      const ts = cleanText(tsNode?.textContent);
      const txt = cleanText(txtNode?.textContent);
      if (!ts && !txt) continue;
      lines.push(ts && txt ? `${ts} ${txt}` : (ts || txt));
    }
    return lines;
  }

  function signatureOf(lines) {
    if (!lines.length) return '';
    return `${lines.length}|${lines.slice(0, 3).join('§')}|${lines.at(-1)}`;
  }

  function parseLeadingSeconds(line) {
    const match = /^(\d{1,3}(?::[0-5]\d){1,2})\b/.exec(line ?? '');
    if (!match) return 0;
    return match[1].split(':').reduce((total, part) => total * 60 + Number(part), 0);
  }

  function collectChapters(root, videoId) {
    if (!root?.querySelectorAll) return [];
    const modern = [...root.querySelectorAll('macro-markers-list-item-view-model')];
    const items = modern.length ? modern : [...root.querySelectorAll('ytd-macro-markers-list-item-renderer')];
    const seen = new Set();
    const chapters = [];
    for (const item of items) {
      const link = item.querySelector?.('a[href*="v="], a#endpoint');
      const href = link?.getAttribute?.('href');
      if (videoId && href && href.includes('v=')) {
        try {
          const linkId = new URL(href, 'https://www.youtube.com').searchParams.get('v');
          if (linkId && linkId !== videoId) continue;
        } catch {
          // Ignore malformed relative hrefs and inspect text directly.
        }
      }
      const ts = cleanText(
        (modern.length
          ? item.querySelector('.ytwMacroMarkersListItemViewModelTime, [class*="Time"], #time')
          : item.querySelector('#time, .time'))?.textContent
      );
      const title = cleanText(
        (modern.length
          ? item.querySelector('h4, .ytwMacroMarkersListItemViewModelTitle, [class*="Title"]')
          : item.querySelector('h4.macro-markers, #details h4, h4'))?.textContent
      );
      if (!ts || !title) continue;
      const entry = `${ts} ${title}`;
      if (!seen.has(entry)) {
        seen.add(entry);
        chapters.push(entry);
      }
    }
    return chapters;
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function createTranscript(options = {}) {
    const getMeta = typeof options === 'function' ? options : (options.getMeta ?? (() => ({})));
    const getSettings = options.getSettings ?? (() => ({
      includePrompt: true,
      promptText: defaultPrompt,
      copyButtons: true,
      enabled: true,
      timeline: true,
      debug: false,
    }));
    const updateSetting = options.updateSetting ?? (() => {});

    let activeVideoId;
    let currentVideoSignature = '';
    let staleSignature = '';
    let cachedVideoId = '';
    let cachedLines = null;
    let cachedSignature = '';
    let pendingText = '';
    let busy = false;
    let dialog;
    let dialogPromptInput;
    const dialogInputs = new Map();
    const buttons = new Set();
    const timers = new Map();

    function defaultLabel(button) {
      if (button.dataset.variant === 'action') return '';
      if (button.dataset.variant === 'outline') return 'Copier la transcription';
      return 'Copier';
    }

    function iconSize(button) {
      return button.dataset.variant === 'action' ? 24 : 14;
    }

    function setButtonState(button, state, label, title) {
      clearTimeout(timers.get(button));
      timers.delete(button);
      button.dataset.state = state;
      button.disabled = state === 'loading';
      const iconKind = state === 'copied' ? 'check' : (state === 'loading' && button.dataset.variant === 'action' ? 'loading' : 'copy');
      const icon = makeIcon(iconKind, iconSize(button));
      if (button.dataset.variant === 'action') {
        button.replaceChildren(icon);
      } else {
        const span = document.createElement('span');
        span.textContent = label ?? defaultLabel(button);
        button.replaceChildren(icon, span);
      }
      button.title = title ?? 'Copier la transcription horodatée';
      button.setAttribute('aria-label', button.title);
      if (state === 'copied' || state === 'error') {
        timers.set(button, setTimeout(() => {
          timers.delete(button);
          if (button.isConnected) setButtonState(button, 'idle');
        }, 2600));
      }
    }

    function pruneButtons() {
      for (const button of buttons) {
        if (!button.isConnected) {
          clearTimeout(timers.get(button));
          timers.delete(button);
          buttons.delete(button);
        }
      }
    }

    function expandedPanels() {
      if (!document.querySelectorAll) return [];
      return [...document.querySelectorAll(
        'ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]'
      )];
    }

    function isTranscriptPanel(panel) {
      return panel?.getAttribute?.('target-id') === transcriptTargetId;
    }

    function findTranscriptPanel() {
      for (const panel of expandedPanels()) {
        if (isTranscriptPanel(panel)) return panel;
        if (panel.querySelector(`${modernSegmentSelector}, ${legacySegmentSelector}, ytd-transcript-renderer`)) return panel;
        const tab = findTranscriptTab(panel);
        if (tab?.getAttribute('aria-selected') === 'true') return panel;
        const title = cleanText(panel.querySelector('#header #title-text')?.textContent);
        if (tabLabelPattern.test(title)) return panel;
      }
      return null;
    }

    function findTranscriptTab(root = document) {
      if (!root?.querySelectorAll) return null;
      for (const tab of root.querySelectorAll('#subheader [role="tablist"] button[role="tab"], [role="tablist"] button[role="tab"]')) {
        const label = `${tab.getAttribute('aria-label') ?? ''} ${tab.textContent ?? ''}`;
        if (tabLabelPattern.test(label)) return tab;
      }
      return null;
    }

    async function clearSearchFilter(panel) {
      const input = panel?.querySelector(
        'yt-search-input-view-model textarea, ytd-transcript-search-box-renderer input'
      );
      if (!input || !input.value?.trim()) return;
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(160);
    }

    function readReadyLines() {
      const panel = findTranscriptPanel();
      if (!panel || panel.querySelector(spinnerSelector)) return null;
      const lines = collectSegments(panel);
      if (!lines.length) return null;
      const sig = signatureOf(lines);
      if (staleSignature && sig === staleSignature) return null;
      currentVideoSignature = sig;
      return { panel, lines, sig };
    }

    async function openTranscriptView() {
      for (const panel of expandedPanels()) {
        if (isTranscriptPanel(panel)) return true;
        const tab = findTranscriptTab(panel);
        if (tab) {
          if (tab.getAttribute('aria-selected') !== 'true') tab.click();
          return true;
        }
      }
      const selector = [
        'ytd-video-description-transcript-section-renderer #primary-button button',
        'ytd-video-description-transcript-section-renderer yt-button-shape button',
        'ytd-video-description-transcript-section-renderer button[aria-label*="transcription" i]',
        'ytd-video-description-transcript-section-renderer button[aria-label*="transcript" i]',
        'ytd-video-description-transcript-section-renderer button:not(.smartskip-copy-transcript)',
      ].join(', ');
      let trigger = document.querySelector?.(selector);
      if (!trigger) {
        const expand = document.querySelector?.('#description-inline-expander #expand, ytd-text-inline-expander #expand');
        if (expand && !expand.hidden) {
          expand.click();
          for (let attempt = 0; attempt < 15 && !trigger; attempt++) {
            await wait(100);
            trigger = document.querySelector?.(selector);
          }
        }
      }
      if (!trigger) {
        const tab = findTranscriptTab(document);
        if (tab) {
          tab.click();
          return true;
        }
        return false;
      }
      trigger.click();
      return true;
    }

    function closeTranscriptPanelIfNeeded(shouldClose) {
      if (!shouldClose) return;
      const panel = findTranscriptPanel();
      const closeBtn = panel?.querySelector('#header #visibility-button button, #visibility-button button');
      closeBtn?.click();
    }

    function resolveMetadata() {
      const meta = getMeta() ?? {};
      const urlVideoId = meta.videoId ?? (() => {
        try { return new URL(location.href).searchParams.get('v'); }
        catch { return null; }
      })();
      const title = cleanText(
        document.querySelector?.('ytd-watch-metadata h1 yt-formatted-string, #title h1 yt-formatted-string, h1.ytd-watch-metadata')?.textContent
      ) || cleanText(document.title?.replace(/\s*-\s*YouTube\s*$/i, ''));
      const url = urlVideoId ? `https://www.youtube.com/watch?v=${urlVideoId}` : location.href.split('#')[0];

      let seconds = !meta.ad && Number.isFinite(meta.duration) && meta.duration > 0 ? meta.duration : 0;
      if (!seconds) {
        const player = document.querySelector?.('#movie_player');
        const adPlaying = player?.classList?.contains('ad-showing') || player?.classList?.contains('ad-interrupting');
        const video = player?.querySelector?.('video.html5-main-video, video');
        if (!adPlaying && Number.isFinite(video?.duration) && video.duration > 0) seconds = video.duration;
      }
      if (!seconds) {
        const iso = document.querySelector?.('ytd-watch-flexy meta[itemprop="duration"], meta[itemprop="duration"]')?.getAttribute('content');
        seconds = parseIsoDuration(iso);
      }
      return { videoId: urlVideoId, title, url, seconds, duration: formatDuration(seconds) };
    }

    function formatPayload(lines) {
      const { videoId, title, url, duration } = resolveMetadata();
      const { includePrompt, promptText } = getSettings() ?? {};
      const blocks = [];
      if (includePrompt) {
        const customPrompt = typeof promptText === 'string' && promptText.trim() ? promptText.trim() : defaultPrompt;
        blocks.push(customPrompt);
      }
      const header = [];
      if (title) header.push(`Titre : ${title}`);
      if (url) header.push(`URL : ${url}`);
      if (duration) header.push(`Durée : ${duration}`);
      if (header.length) blocks.push(header.join('\n'));
      const chapters = collectChapters(document, videoId);
      if (chapters.length) blocks.push(['Chapitres :', ...chapters].join('\n'));
      blocks.push(lines.join('\n'));
      return blocks.join('\n\n');
    }

    async function extract(options = {}) {
      const { autoCloseIfOpened = false } = options;
      const currentId = getMeta()?.videoId ?? activeVideoId;
      if (currentId && cachedVideoId === currentId && cachedLines?.length) {
        const openPanel = findTranscriptPanel();
        if (openPanel) {
          await clearSearchFilter(openPanel);
          const live = readReadyLines();
          if (live && live.sig !== cachedSignature) {
            cachedLines = live.lines;
            cachedSignature = live.sig;
          }
        }
        return { text: formatPayload(cachedLines), count: cachedLines.length };
      }

      const hadExpandedPanel = expandedPanels().length > 0;
      let openedPanel = false;
      let current = readReadyLines();
      if (current) {
        await clearSearchFilter(current.panel);
        current = readReadyLines();
      }
      if (!current) {
        const triggered = await openTranscriptView();
        if (!triggered && !findTranscriptPanel()) {
          return { error: 'Aucune transcription trouvée sur cette vidéo.' };
        }
        openedPanel = triggered && !hadExpandedPanel;
      }

      const expectedSeconds = resolveMetadata().seconds;
      let previousCount = -1;
      let stablePasses = 0;
      const startedAt = Date.now();
      const deadline = startedAt + 8000;
      while (Date.now() < deadline) {
        const ready = readReadyLines();
        if (ready) {
          await clearSearchFilter(ready.panel);
          const refreshed = readReadyLines();
          const lines = refreshed?.lines ?? ready.lines;
          const sig = refreshed?.sig ?? ready.sig;
          if (lines.length > 0 && lines.length === previousCount) {
            stablePasses++;
            const lastTs = parseLeadingSeconds(lines.at(-1));
            const looksPartial = expectedSeconds >= 300 && lastTs > 0 && lastTs < expectedSeconds * 0.5 && (Date.now() - startedAt < 2500);
            if (!looksPartial || stablePasses >= 3) {
              staleSignature = '';
              currentVideoSignature = sig;
              if (currentId) {
                cachedVideoId = currentId;
                cachedLines = lines;
                cachedSignature = sig;
              }
              closeTranscriptPanelIfNeeded(autoCloseIfOpened && openedPanel);
              return { text: formatPayload(lines), count: lines.length };
            }
          } else {
            previousCount = lines.length;
            stablePasses = 0;
          }
        } else {
          previousCount = -1;
          stablePasses = 0;
        }
        await wait(110);
      }

      closeTranscriptPanelIfNeeded(autoCloseIfOpened && openedPanel);
      return { error: 'Impossible de charger la transcription de cette vidéo.' };
    }

    async function handleClick(event, sourceButton) {
      event.preventDefault();
      event.stopPropagation();

      if (pendingText) {
        const textToCopy = pendingText;
        pendingText = '';
        const copied = await writeClipboard(textToCopy);
        if (copied) {
          const count = textToCopy.split('\n').filter(line => /^\d+:/.test(line)).length;
          for (const btn of buttons) {
            if (btn.isConnected) setButtonState(btn, 'copied', `Copié (${count})`, `${count} lignes copiées dans le presse-papiers`);
          }
          return;
        }
      }

      if (busy) return;
      busy = true;
      pruneButtons();
      setButtonState(sourceButton, 'loading', 'Chargement…', 'Récupération de la transcription complète…');

      try {
        const autoCloseIfOpened = sourceButton.dataset.variant === 'action';
        const result = await extract({ autoCloseIfOpened });
        if (result.error) {
          setButtonState(sourceButton, 'error', 'Indisponible', result.error);
          return;
        }
        const copied = await writeClipboard(result.text);
        if (copied) {
          pendingText = '';
          for (const btn of buttons) {
            if (btn.isConnected) {
              setButtonState(btn, 'copied', `Copié (${result.count})`, `${result.count} lignes copiées dans le presse-papiers`);
            }
          }
        } else {
          pendingText = result.text;
          setButtonState(sourceButton, 'ready', 'Cliquer pour copier', 'Transcription prête : clique une fois pour copier');
        }
      } finally {
        busy = false;
      }
    }

    function buildButton(variant) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'smartskip-copy-transcript';
      button.dataset.variant = variant;
      setButtonState(button, 'idle');
      button.addEventListener('click', event => { void handleClick(event, button); });
      buttons.add(button);
      return button;
    }

    function findLikeDislikeGroup() {
      if (!document.querySelector) return null;
      const direct = document.querySelector(
        'ytd-watch-metadata #actions segmented-like-dislike-button-view-model, ' +
        'ytd-watch-metadata #actions ytd-segmented-like-dislike-button-renderer, ' +
        '#above-the-fold #actions segmented-like-dislike-button-view-model, ' +
        '#above-the-fold #actions ytd-segmented-like-dislike-button-renderer'
      );
      if (direct) return direct;
      const dislike = document.querySelector(
        'ytd-watch-metadata #actions dislike-button-view-model, ' +
        'ytd-watch-metadata #actions #dislike-button, ' +
        'ytd-watch-metadata #actions button[aria-label*="n\'aime pas" i], ' +
        'ytd-watch-metadata #actions button[aria-label*="dislike" i]'
      );
      return dislike?.closest?.('#top-level-buttons-computed > *, ytd-menu-renderer > *') ?? null;
    }

    function syncActionSpacing(likeGroup, actionBtn) {
      if (typeof getComputedStyle !== 'function' || !likeGroup.parentElement) return;
      const likeStyle = getComputedStyle(likeGroup);
      const measuredHeight = Math.round(likeGroup.offsetHeight || Number.parseFloat(likeStyle.height || '0') || 0);
      if (measuredHeight >= 32 && measuredHeight <= 48) {
        actionBtn.style.width = `${measuredHeight}px`;
        actionBtn.style.height = `${measuredHeight}px`;
      }
      const parentStyle = getComputedStyle(likeGroup.parentElement);
      const gap = Number.parseFloat(parentStyle.columnGap || parentStyle.gap || '0') || 0;
      if (gap > 0) {
        actionBtn.style.marginLeft = '0px';
        actionBtn.style.marginRight = '0px';
        return;
      }
      const likeRight = Number.parseFloat(likeStyle.marginRight || '0') || 0;
      actionBtn.style.marginLeft = likeRight > 0 ? '0px' : '8px';
      const next = actionBtn.nextElementSibling;
      const nextLeft = next ? (Number.parseFloat(getComputedStyle(next).marginLeft || '0') || 0) : 8;
      actionBtn.style.marginRight = next && nextLeft === 0 ? '8px' : '0px';
    }

    function mountActionBarButton() {
      const likeGroup = findLikeDislikeGroup();
      const parent = likeGroup?.parentElement;
      if (!likeGroup || !parent) return;
      let actionBtn = [...(parent.children ?? [])].find(
        el => el.classList?.contains('smartskip-copy-transcript') && el.dataset?.variant === 'action'
      ) ?? parent.querySelector?.('.smartskip-copy-transcript[data-variant="action"]');
      if (!actionBtn) {
        actionBtn = buildButton('action');
        if (typeof likeGroup.after === 'function') likeGroup.after(actionBtn);
        else parent.insertBefore(actionBtn, likeGroup.nextSibling ?? null);
      } else if (likeGroup.nextElementSibling && likeGroup.nextElementSibling !== actionBtn) {
        if (typeof likeGroup.after === 'function') likeGroup.after(actionBtn);
        else parent.insertBefore(actionBtn, likeGroup.nextSibling ?? null);
      }
      syncActionSpacing(likeGroup, actionBtn);
    }

    function refreshSettingsDialog() {
      if (!dialog) return;
      const current = getSettings() ?? {};
      for (const [key, input] of dialogInputs) {
        input.checked = Boolean(current[key]);
      }
      if (dialogPromptInput) {
        const customPrompt = typeof current.promptText === 'string' && current.promptText.trim()
          ? current.promptText.trim()
          : defaultPrompt;
        if (document.activeElement !== dialogPromptInput) dialogPromptInput.value = customPrompt;
        dialogPromptInput.disabled = !current.includePrompt;
      }
    }

    function makeToggleRow(key, labelText, helpText) {
      const block = document.createElement('div');
      block.className = 'smartskip-dialog-option';
      const label = document.createElement('label');
      label.className = 'smartskip-toggle-row';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'smartskip-toggle-input';
      input.addEventListener('change', () => {
        pendingText = '';
        updateSetting(key, input.checked);
        if (key === 'includePrompt' && dialogPromptInput) {
          dialogPromptInput.disabled = !input.checked;
        }
      });
      dialogInputs.set(key, input);
      const textSpan = document.createElement('span');
      textSpan.className = 'smartskip-toggle-label';
      textSpan.textContent = labelText;
      label.append(input, textSpan);
      block.append(label);
      if (helpText) {
        const help = document.createElement('p');
        help.className = 'smartskip-dialog-help';
        help.textContent = helpText;
        block.append(help);
      }
      return block;
    }

    function openSettingsDialog() {
      if (!dialog) {
        dialog = document.createElement('dialog');
        dialog.id = 'smartskip-dialog';
        dialog.setAttribute('aria-labelledby', 'smartskip-dialog-title');

        const title = document.createElement('h2');
        title.id = 'smartskip-dialog-title';
        title.textContent = 'Smartskip';

        const copyButtonsOption = makeToggleRow(
          'copyButtons',
          'Boutons de copie sur YouTube',
          'Affiche les boutons de copie rapide de transcription sous la vidéo et dans le panneau latéral.'
        );
        const promptOption = makeToggleRow(
          'includePrompt',
          'Copier le prompt avec la transcription',
          'Ajoute une instruction en tête avant le titre, l’URL, la durée, les chapitres éventuels et la transcription.'
        );
        const promptFieldWrap = document.createElement('div');
        promptFieldWrap.className = 'smartskip-dialog-prompt';
        dialogPromptInput = document.createElement('input');
        dialogPromptInput.type = 'text';
        dialogPromptInput.className = 'smartskip-prompt-input';
        dialogPromptInput.placeholder = defaultPrompt;
        dialogPromptInput.maxLength = 500;
        dialogPromptInput.setAttribute('aria-label', 'Texte du prompt');
        dialogPromptInput.addEventListener('change', () => {
          pendingText = '';
          const cleaned = dialogPromptInput.value.trim() || defaultPrompt;
          dialogPromptInput.value = cleaned;
          updateSetting('promptText', cleaned);
        });
        promptFieldWrap.append(dialogPromptInput);
        promptOption.append(promptFieldWrap);

        const enabledOption = makeToggleRow(
          'enabled',
          'Lecture SmartSkip',
          'Joue uniquement les passages retenus lorsqu’un lien YouTube contient #keep ou #skip.'
        );
        const timelineOption = makeToggleRow(
          'timeline',
          'Repères sur la timeline YouTube',
          'Affiche les passages sélectionnés sur la barre de progression du lecteur.'
        );
        const debugOption = makeToggleRow(
          'debug',
          'Journaux de débogage',
          'Affiche les traces SmartSkip dans la console du navigateur.'
        );

        const footer = document.createElement('div');
        footer.className = 'smartskip-dialog-actions';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = 'Fermer';
        closeBtn.addEventListener('click', () => dialog.close());
        footer.append(closeBtn);

        dialog.append(title, copyButtonsOption, promptOption, enabledOption, timelineOption, debugOption, footer);
        dialog.addEventListener('click', event => {
          if (event.target === dialog && typeof dialog.getBoundingClientRect === 'function') {
            const rect = dialog.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom) {
              dialog.close();
            }
          }
        });
        (document.body ?? document.documentElement).append(dialog);
      }
      refreshSettingsDialog();
      if (!dialog.open) dialog.showModal?.();
    }

    function mountMenu() {
      if (!document.querySelectorAll) return;
      for (const menu of document.querySelectorAll('ytd-multi-page-menu-renderer')) {
        const isAccountOrSettingsMenu = Boolean(menu.querySelector('ytd-active-account-header-renderer'))
          || (!menu.querySelector('ytd-simple-menu-header-renderer, ytd-notification-renderer')
              && Boolean(menu.querySelector('#sections ytd-compact-link-renderer')));
        if (!isAccountOrSettingsMenu) continue;

        const sections = menu.querySelector('#sections');
        const native = sections?.querySelector('ytd-compact-link-renderer');
        if (!sections || !native) continue;
        const nativeLabel = native.querySelector('#label') || native;
        const nativeStyle = typeof getComputedStyle === 'function' ? getComputedStyle(nativeLabel) : null;

        const existing = sections.querySelector('.smartskip-menu-entry');
        if (existing) {
          if (nativeStyle?.color) existing.style.setProperty('--ss-menu-color', nativeStyle.color);
          if (nativeStyle?.font) existing.style.font = nativeStyle.font;
          continue;
        }

        const entry = document.createElement('button');
        entry.type = 'button';
        entry.className = 'smartskip-menu-entry';
        entry.title = 'Smartskip';
        entry.setAttribute('aria-label', 'Smartskip');
        if (nativeStyle?.color) entry.style.setProperty('--ss-menu-color', nativeStyle.color);
        if (nativeStyle?.font) entry.style.font = nativeStyle.font;
        entry.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          openSettingsDialog();
        });

        const icon = makeIcon('menu', 24);
        const label = document.createElement('span');
        label.className = 'smartskip-settings-label';
        label.textContent = 'Smartskip';
        entry.append(icon, label);

        if (typeof native.before === 'function') native.before(entry);
        else native.parentElement?.insertBefore(entry, native);
      }
      refreshSettingsDialog();
    }

    function onNavigateStart() {
      if (activeVideoId && document.querySelectorAll) {
        const lines = collectSegments(document);
        if (lines.length) currentVideoSignature = signatureOf(lines);
      }
    }

    function mount(videoId) {
      if (!document.querySelectorAll) return;
      mountMenu();
      if (videoId !== activeVideoId) {
        if (!currentVideoSignature && activeVideoId) {
          const leftover = collectSegments(document);
          if (leftover.length) currentVideoSignature = signatureOf(leftover);
        }
        staleSignature = currentVideoSignature;
        currentVideoSignature = '';
        cachedVideoId = '';
        cachedLines = null;
        cachedSignature = '';
        activeVideoId = videoId;
        pendingText = '';
        for (const btn of buttons) {
          if (btn.isConnected) setButtonState(btn, 'idle');
        }
      } else if (videoId && !currentVideoSignature) {
        const existing = collectSegments(document);
        if (existing.length && signatureOf(existing) !== staleSignature) {
          currentVideoSignature = signatureOf(existing);
        }
      }
      const showCopyButtons = (getSettings() ?? {}).copyButtons !== false;
      if (!videoId || !showCopyButtons) {
        destroyButtons();
        return;
      }

      pruneButtons();

      // 1. Primary fast-access placement: directly to the right of Like / Dislike
      mountActionBarButton();

      // 2. Engagement panel placement: to the right of "Chapitres" and "Transcription"
      for (const panel of document.querySelectorAll('ytd-engagement-panel-section-list-renderer')) {
        const tablist = panel.querySelector('#subheader [role="tablist"], chip-bar-view-model [role="tablist"]');
        if (tablist && findTranscriptTab(panel)) {
          let wrap = tablist.querySelector('.smartskip-transcript-chip-wrap');
          if (!wrap) {
            wrap = document.createElement('div');
            wrap.setAttribute('role', 'presentation');
            wrap.className = 'ytChipBarViewModelChipWrapper smartskip-transcript-chip-wrap';
            wrap.append(buildButton('chip'));
            tablist.append(wrap);
          } else if (tablist.lastElementChild !== wrap) {
            tablist.append(wrap);
          }
          const strayHeaderBtn = panel.querySelector('#title-container > .smartskip-copy-transcript');
          strayHeaderBtn?.remove();
          continue;
        }

        // 3. Fallback for videos without chapters (Transcript panel header without chip bar)
        const titleText = cleanText(panel.querySelector('#header #title-text')?.textContent);
        const isTranscriptOnlyPanel = panel.getAttribute('target-id') === 'engagement-panel-searchable-transcript'
          || tabLabelPattern.test(titleText)
          || Boolean(panel.querySelector(`${modernSegmentSelector}, ${legacySegmentSelector}, ytd-transcript-renderer`));
        if (isTranscriptOnlyPanel) {
          const titleContainer = panel.querySelector('#header ytd-engagement-panel-title-header-renderer #title-container');
          if (titleContainer && !titleContainer.querySelector('.smartskip-copy-transcript')) {
            const btn = buildButton('chip');
            const closeBtn = titleContainer.querySelector('#visibility-button');
            if (closeBtn) titleContainer.insertBefore(btn, closeBtn);
            else titleContainer.append(btn);
          }
        }
      }

      // 4. Companion placement in expanded video description next to "Afficher la transcription"
      for (const container of document.querySelectorAll('ytd-video-description-transcript-section-renderer #button-container')) {
        if (!container.querySelector('.smartskip-copy-transcript')) {
          container.classList.add('smartskip-transcript-actions');
          container.append(buildButton('outline'));
        }
      }
    }

    function destroyButtons() {
      pendingText = '';
      for (const button of buttons) {
        clearTimeout(timers.get(button));
        const wrap = button.closest?.('.smartskip-transcript-chip-wrap');
        if (wrap) wrap.remove();
        else button.remove();
      }
      timers.clear();
      buttons.clear();
    }

    function destroy() {
      destroyButtons();
      for (const entry of document.querySelectorAll?.('.smartskip-menu-entry') ?? []) {
        entry.remove();
      }
      dialog?.remove();
      dialog = undefined;
      dialogPromptInput = undefined;
      dialogInputs.clear();
    }

    return { mount, mountMenu, refreshSettings: refreshSettingsDialog, extract, onNavigateStart, destroy };
  }

  namespace.createTranscript = createTranscript;
})();
