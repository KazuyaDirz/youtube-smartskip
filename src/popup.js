(() => {
  'use strict';

  const { clock, resolveImport } = globalThis.YouTubeSmartSkip.links;
  const defaultPrompt = 'Analyse avec smartskip';
  const toggleKeys = ['enabled', 'copyButtons', 'timeline', 'includePrompt', 'debug'];
  const defaults = {
    enabled: true,
    copyButtons: true,
    timeline: true,
    includePrompt: true,
    promptText: defaultPrompt,
    debug: false,
  };
  const get = id => document.getElementById(id);
  const status = get('status');
  const ranges = get('ranges');
  const copy = get('copy');
  const copyTranscript = get('copy-transcript');
  const promptInput = get('promptText');
  const feedback = get('feedback');
  let tabId;
  let current;
  let promptSaveTimer;

  function showFeedback(message = '') {
    feedback.textContent = message;
    feedback.hidden = !message;
  }

  function show(state) {
    current = state;
    ranges.replaceChildren();
    ranges.hidden = !state?.ranges;
    copy.hidden = !state?.link;
    copyTranscript.hidden = !state?.videoId;
    get('submit').disabled = !state?.videoId;
    get('input').disabled = !state?.videoId;
    if (!state?.videoId) {
      status.textContent = 'Ouvre une vidéo YouTube dans cet onglet. Si elle est déjà ouverte, actualise la page.';
      return;
    }
    const mode = state.ad ? 'Publicité en cours' : state.free ? 'Lecture intégrale' : state.completed ? 'Sélection terminée' : 'Sélection active';
    status.textContent = state.error ?? (!state.enabled ? 'Lecture SmartSkip désactivée.' : state.ranges ? `${mode} · ${clock(state.total)} / ${clock(state.duration)}` : state.link ? 'Chargement de la sélection…' : 'Aucune sélection dans cet onglet.');
    for (const [start, end] of state.ranges ?? []) {
      const item = document.createElement('li');
      item.textContent = `${clock(start)} à ${clock(end)} (${clock(end - start)})`;
      ranges.append(item);
    }
  }

  async function update() {
    if (tabId === undefined) { show(); return; }
    try { show(await chrome.tabs.sendMessage(tabId, { type: 'smartskip:status' })); }
    catch { show(); }
  }

  function syncPromptInputState() {
    promptInput.disabled = !get('includePrompt').checked;
  }

  async function savePromptText(immediate = false) {
    clearTimeout(promptSaveTimer);
    const persist = async () => {
      const cleaned = promptInput.value.trim() || defaultPrompt;
      if (immediate) promptInput.value = cleaned;
      try {
        await chrome.storage.local.set({ promptText: cleaned });
      } catch {
        showFeedback('Impossible d’enregistrer ce réglage.');
      }
    };
    if (immediate) await persist();
    else promptSaveTimer = setTimeout(() => { void persist(); }, 150);
  }

  for (const key of toggleKeys) {
    const input = get(key);
    input.addEventListener('change', async () => {
      try {
        await chrome.storage.local.set({ [key]: input.checked });
        if (key === 'includePrompt') syncPromptInputState();
        await update();
      } catch {
        input.checked = !input.checked;
        if (key === 'includePrompt') syncPromptInputState();
        showFeedback('Impossible d’enregistrer ce réglage.');
      }
    });
  }

  promptInput.addEventListener('input', () => { void savePromptText(false); });
  promptInput.addEventListener('change', () => { void savePromptText(true); });

  get('import').addEventListener('submit', async event => {
    event.preventDefault();
    if (!current?.videoId) return;
    const url = resolveImport(get('input').value, current.videoId);
    if (!url) return;
    try {
      const result = await chrome.tabs.sendMessage(tabId, { type: 'smartskip:import', url });
      if (result.error) { showFeedback(result.error); return; }
      show(result);
      showFeedback('Sélection appliquée.');
    } catch { showFeedback('Impossible de joindre le lecteur de cet onglet.'); }
  });

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(current.link);
      showFeedback('Lien copié.');
    } catch { showFeedback('Le navigateur n’a pas autorisé la copie.'); }
  });

  copyTranscript.addEventListener('click', async () => {
    if (tabId === undefined || !current?.videoId) return;
    copyTranscript.disabled = true;
    showFeedback('Récupération de la transcription…');
    try {
      const result = await chrome.tabs.sendMessage(tabId, { type: 'smartskip:transcript' });
      if (result?.error) {
        showFeedback(result.error);
        return;
      }
      await navigator.clipboard.writeText(result.text);
      showFeedback(`Transcription copiée (${result.count} lignes).`);
    } catch {
      showFeedback('Impossible de récupérer ou copier la transcription.');
    } finally {
      copyTranscript.disabled = false;
    }
  });

  Promise.all([chrome.storage.local.get(defaults), chrome.tabs.query({ active: true, currentWindow: true })])
    .then(([settings, [tab]]) => {
      tabId = tab?.id;
      for (const key of toggleKeys) {
        get(key).checked = Boolean(settings[key]);
        get(key).disabled = false;
      }
      promptInput.value = typeof settings.promptText === 'string' && settings.promptText.trim()
        ? settings.promptText.trim()
        : defaultPrompt;
      syncPromptInputState();
      return update();
    }).catch(() => { show(); showFeedback('Impossible d’ouvrir les paramètres.'); });
})();
