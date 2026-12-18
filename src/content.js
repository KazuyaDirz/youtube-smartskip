(() => {
  'use strict';
  if (window.self && window.top && window.self !== window.top) return;

  const { links, playback, createView, createTranscript } = globalThis.YouTubeSmartSkip;
  const defaults = {
    enabled: true,
    copyButtons: true,
    timeline: true,
    includePrompt: true,
    promptText: 'Analyse avec smartskip',
    debug: false,
  };
  const mediaEvents = ['loadedmetadata', 'durationchange', 'canplay', 'play', 'playing', 'pause',
    'waiting', 'stalled', 'ratechange', 'timeupdate', 'seeking', 'seeked', 'ended', 'emptied', 'loadstart'];
  let settings = { ...defaults, enabled: false };
  let route = {};
  let href;
  let entryKey;
  let addressRestore;
  const entrySelections = new Map();
  let navigationInProgress = false;
  let staleMedia;
  let player;
  let video;
  let watchPage;
  let view;
  let selection;
  let duration;
  let issue;
  let guard = new playback.SeekGuard();
  let pending;
  let adWasPlaying = false;
  let buffering = false;
  let boundaryTimer;
  let refreshQueued = false;
  let manualUntil = 0;
  let manualSeek = false;
  let pointerId;
  let lastRender = -Infinity;
  let transcriptQueued = false;
  const transcript = createTranscript?.({
    getMeta: () => ({
      videoId: route.videoId,
      ad: Boolean(isAd()),
      duration: video?.duration,
    }),
    getSettings: () => settings,
    updateSetting: (key, value) => {
      if (!(key in defaults)) return;
      settings[key] = value;
      chrome.storage?.local?.set?.({ [key]: value })?.catch?.(error => debug(error));
      refresh();
    },
  });

  function queueTranscriptMount() {
    if (!transcript || transcriptQueued) return;
    transcriptQueued = true;
    const schedule = globalThis.requestAnimationFrame ?? queueMicrotask;
    schedule(() => {
      transcriptQueued = false;
      if (route.videoId) transcript.mount(route.videoId);
      else transcript.mountMenu();
    });
  }

  const domObserver = new MutationObserver(records => {
    if (Array.isArray(records) && records.length && records.every(
      r => r.target?.closest?.('.smartskip-copy-transcript, .smartskip-menu-entry, #smartskip-dialog, #smartskip-panel')
    )) return;
    if (route.key && settings.enabled && (!video?.isConnected || !view?.mounted())) queueRefresh();
    if (transcript) queueTranscriptMount();
  });
  const playerObserver = new MutationObserver(queueRefresh);

  function debug(...message) {
    if (settings.debug) console.debug('[SmartSkip]', ...message);
  }

  function queueRefresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    queueMicrotask(() => {
      refreshQueued = false;
      refresh();
    });
  }

  function clearBoundary() {
    clearTimeout(boundaryTimer);
    boundaryTimer = undefined;
  }

  function resetPlayback() {
    clearBoundary();
    selection = undefined;
    duration = undefined;
    issue = undefined;
    pending = undefined;
    guard = new playback.SeekGuard();
    manualSeek = false;
    manualUntil = 0;
    pointerId = undefined;
    buffering = false;
    adWasPlaying = false;
  }

  function bind(nextPlayer, nextVideo, nextPage) {
    if (player === nextPlayer && video === nextVideo && watchPage === nextPage) return;
    if (video) for (const name of mediaEvents) video.removeEventListener(name, onMedia);
    playerObserver.disconnect();
    if (video !== nextVideo) resetPlayback();
    player = nextPlayer;
    video = nextVideo;
    watchPage = nextPage;
    if (watchPage) playerObserver.observe(watchPage, { attributes: true, attributeFilter: ['video-id'] });
    if (player) playerObserver.observe(player, { attributes: true, attributeFilter: ['class'] });
    if (video) for (const name of mediaEvents) video.addEventListener(name, onMedia);
  }

  function syncRoute() {
    const key = window.navigation?.currentEntry?.key;
    if (href === location.href && entryKey === key) return;
    const newEntry = key !== entryKey;
    clearTimeout(addressRestore);
    addressRestore = undefined;
    href = location.href;
    entryKey = key;
    const parsed = links.parseLink(href);
    let remembered = key ? entrySelections.get(key) : undefined;
    if (key && parsed.key && parsed.key !== remembered?.spec.key) {
      remembered = { spec: parsed, restores: 0 };
      entrySelections.set(key, remembered);
      if (entrySelections.size > 64) entrySelections.delete(entrySelections.keys().next().value);
    } else if (key && remembered && (parsed.error || remembered.spec.videoId !== parsed.videoId)) {
      entrySelections.delete(key);
      remembered = undefined;
    }
    const next = remembered?.spec ?? parsed;
    if (route.videoId !== next.videoId && route.videoId) {
      const current = video ?? document.querySelector('#movie_player video.html5-main-video');
      staleMedia = current?.currentSrc
        ? { element: current, source: current.currentSrc, videoId: route.videoId }
        : staleMedia;
    }
    if (route.key !== next.key || route.videoId !== next.videoId || (next.key && newEntry)) {
      resetPlayback();
      debug('Navigation', next.videoId, next.mode);
    }
    route = next;
    if (transcript || (route.key && settings.enabled)) {
      domObserver.observe(document, { childList: true, subtree: true });
    }
  }

  function restoreAddress() {
    const entry = entrySelections.get(entryKey);
    if (addressRestore !== undefined || !entry || entry.restores >= 2 || links.parseLink(href).key) return;
    const originalHref = href;
    const originalKey = entryKey;
    addressRestore = setTimeout(() => {
      addressRestore = undefined;
      if (!settings.enabled || location.href !== originalHref || window.navigation?.currentEntry?.key !== originalKey) return;
      const url = new URL(originalHref);
      const value = new URL(links.makeLink(entry.spec)).hash.slice(1);
      const separator = url.hash.length > 1 ? '&' : '';
      url.hash = `${url.hash.slice(1)}${separator}${value}`;
      entry.restores++;
      try { history.replaceState(history.state, '', url.href); }
      catch (error) { debug(error); }
    }, 350);
  }

  function refresh() {
    syncRoute();
    if (transcript) {
      domObserver.observe(document, { childList: true, subtree: true });
      if (route.videoId) transcript.mount(route.videoId);
      else transcript.mount(undefined);
    }
    if (!route.key || !settings.enabled) {
      bind();
      view?.destroy();
      view = undefined;
      if (!transcript) domObserver.disconnect();
      resetPlayback();
      return;
    }
    restoreAddress();
    const page = document.querySelector('ytd-watch-flexy[video-id]');
    const currentPlayer = (page ?? document).querySelector('#movie_player');
    const currentVideo = currentPlayer?.querySelector('video.html5-main-video') ?? currentPlayer?.querySelector('video');
    bind(currentPlayer, currentVideo, page);
    if (!view) view = createView(command);
    view.mount(page, player, settings.timeline);
    step('refresh');
    render();
  }

  function isAd() {
    return player?.classList.contains('ad-showing') || player?.classList.contains('ad-interrupting');
  }

  function mediaMatches() {
    const pageId = watchPage?.getAttribute('video-id');
    if (navigationInProgress || (pageId && pageId !== route.videoId)) return false;
    if (!staleMedia || staleMedia.videoId === route.videoId) return true;
    if (!video.readyState || (staleMedia.element === video && staleMedia.source === video.currentSrc)) return false;
    staleMedia = undefined;
    return true;
  }

  function onMedia(event) {
    if (href !== location.href) {
      refresh();
      return;
    }
    const type = event.type;
    if (!isAd() && type === 'loadedmetadata' && !navigationInProgress &&
        watchPage?.getAttribute('video-id') === route.videoId) staleMedia = undefined;

    if (type === 'waiting' || type === 'stalled') buffering = video.readyState < 3;
    if (['playing', 'canplay', 'seeked', 'timeupdate'].includes(type) && video.readyState >= 3) buffering = false;
    if (type === 'seeking') {
      if (pointerId !== undefined || performance.now() <= manualUntil) {
        pending = undefined;
        manualSeek = true;
      }
    }
    if (type === 'seeked') pending = undefined;
    step(type);
    if (type !== 'timeupdate' || performance.now() - lastRender > 500) render();
  }

  function step(reason) {
    clearBoundary();
    if (!video?.isConnected || !route.key || !settings.enabled || !mediaMatches()) return;
    if (isAd()) {
      adWasPlaying = true;
      pending = undefined;
      manualSeek = false;
      return;
    }
    const afterAd = adWasPlaying;
    adWasPlaying = false;
    if (afterAd) buffering = false;
    if (!video.readyState) return;
    if (!Number.isFinite(video.duration) || player.classList.contains('ytp-live')) {
      issue = 'La sélection attend une vidéo à durée fixe.';
      return;
    }
    if (video.duration !== duration) {
      const previous = selection;
      duration = video.duration;
      const ranges = links.selectedRanges(route, duration);
      selection = ranges.length ? new playback.Selection(ranges) : undefined;
      if (previous && selection) {
        selection.started = previous.started;
        selection.free = previous.free;
        selection.completed = previous.completed;
      }
      issue = selection ? undefined : 'Aucun passage sélectionné dans la durée de cette vidéo.';
    } else if (issue === 'La sélection attend une vidéo à durée fixe.') {
      issue = selection ? undefined : 'Aucun passage sélectionné dans la durée de cette vidéo.';
    }
    if (!selection || pointerId !== undefined || video.seeking) return;
    if (pending && performance.now() - pending < 2000) return;
    pending = undefined;
    const time = video.currentTime;
    const wasManual = manualSeek;
    manualSeek = false;
    if (selection.completed && reason === 'play' && !wasManual) video.pause();
    const end = selection.ranges.at(-1)[1];
    const lead = end === duration && video.playbackRate > 0 ? video.playbackRate * 0.085 : 0;
    const action = selection.sample(time, {
      manual: wasManual,
      finishEarly: !video.paused && lead > 0 && end - lead <= time,
    });
    apply(action);
    if (action || selection.free || selection.completed || video.paused || buffering || video.playbackRate <= 0) return;
    const index = selection.indexAt(time);
    if (index < 0) return;
    const [, boundary] = selection.ranges[index];
    const ahead = boundary === end ? lead : 0;
    const delay = Math.min(2147483647, Math.max(20, (boundary - ahead - time) / video.playbackRate * 1000));
    boundaryTimer = setTimeout(() => {
      if (href !== location.href) refresh();
      else step('boundary');
      render();
    }, delay);
  }

  function apply(action) {
    if (!action) return false;
    debug(action.type, action.time ?? action.end);
    if (action.type === 'pause') {
      video.pause();
      return false;
    }
    if (action.type !== 'seek' || Math.abs(video.currentTime - action.time) < 0.015) return false;
    if (!guard.allow(action.time, performance.now())) {
      selection.free = true;
      issue = 'Lecture intégrale rétablie après des sauts répétés.';
      return false;
    }
    try {
      pending = performance.now();
      manualUntil = 0;
      video.currentTime = action.time;
      const idx = selection?.indexAt(action.time) ?? -1;
      const totalPassages = selection?.ranges.length ?? 0;
      const suffix = idx >= 0 && totalPassages > 1 ? ` · Passage ${idx + 1}/${totalPassages}` : '';
      view?.notify?.(`SmartSkip → ${links.clock(action.time)}${suffix}`);
      return true;
    } catch (error) {
      pending = undefined;
      selection.free = true;
      issue = 'Ce passage est temporairement inaccessible.';
      debug(error);
      return false;
    }
  }

  function status() {
    const time = video?.currentTime ?? 0;
    const summary = selection?.summary(time);
    const previous = summary?.index >= 0
      ? summary.index - 1
      : selection?.ranges.findLastIndex(([, end]) => end <= time) ?? -1;
    return {
      videoId: route.videoId,
      link: route.key ? links.makeLink(route) : null,
      error: route.error ?? issue,
      enabled: settings.enabled,
      ad: Boolean(isAd()),
      duration,
      ranges: selection?.ranges,
      completed: selection?.completed ?? false,
      free: selection?.free ?? false,
      next: selection?.nextAfter(time) ?? -1,
      previous,
      ...summary,
    };
  }

  function render() {
    if (!view) return;
    lastRender = performance.now();
    view.render(status());
  }

  function command(name, index) {
    if (href !== location.href) refresh();
    if (!selection || !mediaMatches()) return;
    if (name === 'full') {
      selection.free = true;
      issue = undefined;
      clearBoundary();
      view?.notify?.('SmartSkip · Vidéo intégrale');
    } else if (!isAd() && video.readyState && !video.seeking && !pending) {
      issue = undefined;
      guard = new playback.SeekGuard();
      const action = name === 'resume' ? selection.resume(video.currentTime) : selection.goTo(index);
      const jumped = apply(action);
      if (name === 'resume' && !jumped && !selection.free) {
        view?.notify?.('SmartSkip · Sélection active');
      }
      if (name === 'replay') void video.play().catch(error => debug(error));
      step('command');
    }
    render();
  }

  window.addEventListener('pointerdown', event => {
    if (event.isTrusted && selection && !isAd() && player?.contains(event.target) &&
        event.target.closest('.ytp-progress-bar-container, .ytp-progress-bar')) {
      pointerId = event.pointerId;
      manualUntil = performance.now() + 800;
      clearBoundary();
    }
  }, true);
  for (const name of ['pointerup', 'pointercancel']) {
    window.addEventListener(name, event => {
      if (event.pointerId !== pointerId) return;
      pointerId = undefined;
      manualUntil = performance.now() + 800;
      // The player handles the same pointer event before we inspect its seek.
      setTimeout(() => { step('pointer'); render(); }, 0);
    }, true);
  }
  window.addEventListener('keydown', event => {
    if (!event.isTrusted || !selection || isAd()) return;
    const target = event.target && typeof event.target.closest === 'function' ? event.target : null;
    if (target?.closest('input, textarea, select, [contenteditable], #smartskip-dialog')) return;
    if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
      const code = event.code ?? '';
      const key = event.key ?? '';
      if (code === 'ArrowRight' || key === 'ArrowRight') {
        const next = status().next;
        if (next >= 0) {
          event.preventDefault?.();
          event.stopPropagation?.();
          command('passage', next);
        }
        return;
      }
      if (code === 'ArrowLeft' || key === 'ArrowLeft') {
        const prev = status().previous;
        if (prev >= 0) {
          event.preventDefault?.();
          event.stopPropagation?.();
          command('passage', prev);
        }
        return;
      }
      if (code === 'KeyS' || key.toLowerCase?.() === 's') {
        event.preventDefault?.();
        event.stopPropagation?.();
        command(selection.free ? 'resume' : 'full');
        return;
      }
    }
    if (event.altKey || event.ctrlKey || event.metaKey || !target || target.closest('#smartskip-panel')) return;
    if (/^(ArrowLeft|ArrowRight|Home|End|[0-9jJlL])$/.test(event.key)) manualUntil = performance.now() + 500;
  }, true);

  document.addEventListener('yt-navigate-start', () => {
    navigationInProgress = true;
    clearBoundary();
    transcript?.onNavigateStart();
  });
  document.addEventListener('yt-navigate-finish', () => {
    navigationInProgress = false;
    queueRefresh();
  });
  for (const name of ['hashchange', 'popstate', 'pageshow']) window.addEventListener(name, queueRefresh);
  document.addEventListener('DOMContentLoaded', queueRefresh, { once: true });
  window.navigation?.addEventListener('currententrychange', () => {
    syncRoute();
    queueRefresh();
  });

  chrome.storage.local.get(defaults).then(value => {
    settings = value;
    if (transcript || (route.key && settings.enabled)) domObserver.observe(document, { childList: true, subtree: true });
    transcript?.refreshSettings?.();
    refresh();
  }).catch(error => debug(error));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of Object.keys(defaults)) if (key in changes) settings[key] = changes[key].newValue ?? defaults[key];
    if (transcript || (route.key && settings.enabled)) {
      domObserver.observe(document, { childList: true, subtree: true });
    }
    transcript?.refreshSettings?.();
    refresh();
  });

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (href !== location.href) refresh();
    if (message?.type === 'smartskip:status') reply(status());
    if (message?.type === 'smartskip:transcript') {
      if (!transcript || !route.videoId) {
        reply({ error: 'Ouvre une vidéo YouTube dans cet onglet.' });
        return;
      }
      transcript.extract().then(reply).catch(() => reply({ error: 'Impossible de lire la transcription.' }));
      return true;
    }
    if (message?.type === 'smartskip:import') {
      const spec = links.parseLink(message.url);
      if (!spec.key || spec.videoId !== route.videoId) {
        reply({ error: spec.error ?? 'La sélection doit correspondre à la vidéo de cet onglet.' });
        return;
      }
      const url = new URL(location.href);
      url.searchParams.delete('keep');
      url.searchParams.delete('skip');
      url.hash = new URL(links.makeLink(spec)).hash;
      history.replaceState(history.state, '', url.href);
      refresh();
      reply(status());
    }
  });

  refresh();
})();
