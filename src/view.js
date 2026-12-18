(() => {
  'use strict';

  const namespace = globalThis.YouTubeSmartSkip;
  const { clock } = namespace.links;
  const percent = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

  function element(tag, label, className) {
    const node = document.createElement(tag);
    if (label) node.textContent = label;
    if (className) node.className = className;
    return node;
  }

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function createView(command) {
    const panel = element('section');
    panel.id = 'smartskip-panel';
    panel.setAttribute('aria-label', 'YouTube SmartSkip');
    const info = element('div', undefined, 'smartskip-info');
    const brand = element('strong', 'SmartSkip');
    const badge = element('span', 'Chargement', 'smartskip-badge');
    const metrics = element('span', '', 'smartskip-metrics');
    const position = element('span', '', 'smartskip-position');
    info.append(brand, badge, metrics, position);
    const controls = element('div', undefined, 'smartskip-controls');
    const button = (label, action) => {
      const control = element('button', label);
      control.type = 'button';
      control.addEventListener('click', action);
      return control;
    };
    let status;
    const toggle = button('Vidéo intégrale', () => command(status.free ? 'resume' : 'full'));
    const previous = button('Précédent', () => command('passage', status.previous));
    const next = button('Suivant', () => command('passage', status.next));
    const replay = button('Rejouer', () => command('replay', 0));
    const details = element('details');
    details.append(element('summary', 'Passages'));
    const list = element('ol');
    details.append(list);
    controls.append(toggle, previous, next, replay, details);
    const note = element('p', '', 'smartskip-note');
    note.setAttribute('role', 'status');
    panel.append(info, controls, note);

    const layer = element('div', undefined, 'smartskip-timeline');
    layer.setAttribute('aria-hidden', 'true');
    const tooltip = element('span', '', 'smartskip-tooltip');
    tooltip.hidden = true;
    const toast = element('div', '', 'smartskip-toast');
    toast.hidden = true;
    toast.setAttribute('aria-hidden', 'true');
    let hostPlayer;
    let toastTimer;
    let toastHideTimer;
    let progress;
    let ranges;
    let marks = [];

    function hover(event) {
      const { left, width } = progress.getBoundingClientRect();
      if (!width || !status?.duration || layer.hidden) return;
      const fraction = Math.max(0, Math.min(1, (event.clientX - left) / width));
      const time = fraction * status.duration;
      const match = ranges?.find(([start, end]) => start <= time && time < end);
      tooltip.hidden = !match;
      if (!match) return;
      const [start, end] = match;
      text(tooltip, `${clock(start)} à ${clock(end)} (${clock(end - start)})`);
      tooltip.style.left = `${Math.max(14, Math.min(86, fraction * 100))}%`;
    }

    function hideHover() { tooltip.hidden = true; }

    function clearToast() {
      clearTimeout(toastTimer);
      clearTimeout(toastHideTimer);
      toast.dataset.visible = 'false';
      toast.hidden = true;
    }

    function notify(message) {
      if (!message || !hostPlayer || status?.ad) return;
      clearTimeout(toastTimer);
      clearTimeout(toastHideTimer);
      text(toast, message);
      toast.hidden = false;
      toast.dataset.visible = 'true';
      toastTimer = setTimeout(() => {
        toast.dataset.visible = 'false';
        toastHideTimer = setTimeout(() => { toast.hidden = true; }, 180);
      }, 1500);
    }

    function mount(page, player, timeline) {
      const below = (page ?? document).querySelector('#below');
      if (below && panel.parentElement !== below) below.prepend(panel);
      if (player !== hostPlayer) {
        clearToast();
        toast.remove();
        hostPlayer = player;
      }
      if (player && toast.parentElement !== player) player.append(toast);
      const bar = timeline ? player?.querySelector('.ytp-progress-bar') : undefined;
      if (bar === progress && (!bar || layer.parentElement === bar)) return;
      progress?.removeEventListener('pointermove', hover);
      progress?.removeEventListener('pointerleave', hideHover);
      layer.remove();
      hideHover();
      progress = bar;
      if (!bar) return;
      bar.append(layer);
      bar.addEventListener('pointermove', hover);
      bar.addEventListener('pointerleave', hideHover);
    }

    function render(nextStatus) {
      status = nextStatus;
      const { ad, completed, duration, error, free, index, remaining, total } = status;
      if (ad && !toast.hidden) clearToast();
      text(badge, ad ? 'Publicité' : completed && !free ? 'Terminé' : free ? 'Lecture intégrale' : status.ranges ? 'Actif' : error ? 'Indisponible' : 'Chargement');
      panel.dataset.active = String(Boolean(status.ranges && !free && !ad && !completed));
      const savings = total && duration ? 100 * Math.max(0, duration - total) / duration : 0;
      text(metrics, total ? `${clock(total)} / ${clock(duration)} · ${percent.format(savings)} % économisés` : '');
      text(position, status.ranges && !ad && !free && !completed
        ? `${index >= 0 ? `Passage ${index + 1}/${status.ranges.length} · ` : ''}${clock(Math.ceil(remaining))} restantes` : '');
      text(note, error ?? (ad ? 'Les sauts reprendront après la publicité.' : ''));
      note.hidden = !note.textContent;
      text(toggle, free ? 'Réactiver la sélection' : 'Vidéo intégrale');
      controls.hidden = !status.ranges;
      toggle.disabled = ad && free;
      previous.disabled = ad || status.previous < 0;
      next.disabled = ad || status.next < 0;
      replay.disabled = ad;

      layer.hidden = !status.ranges || free || ad;
      if (layer.hidden) hideHover();
      if (ranges !== status.ranges) {
        ranges = status.ranges;
        const items = [];
        marks = (ranges ?? []).map(([start, end], i) => {
          const item = element('li');
          const label = `${clock(start)} à ${clock(end)} (${clock(end - start)})`;
          item.append(button(label, () => command('passage', i)));
          items.push(item);
          const mark = element('span', undefined, 'smartskip-interval');
          mark.style.left = `${100 * start / duration}%`;
          mark.style.width = `${100 * (end - start) / duration}%`;
          return mark;
        });
        layer.replaceChildren(...marks, tooltip);
        list.replaceChildren(...items);
      }
      marks.forEach((mark, i) => mark.classList.toggle('smartskip-current', i === index && !completed));
      for (const [i, item] of [...list.children].entries()) {
        if (i === index && !free && !ad && !completed) item.setAttribute('aria-current', 'true');
        else item.removeAttribute('aria-current');
        item.firstElementChild.disabled = ad;
      }
    }

    return {
      mount,
      render,
      notify,
      mounted: () => panel.isConnected && (!hostPlayer || toast.isConnected) && (!progress || layer.isConnected),
      destroy() {
        progress?.removeEventListener('pointermove', hover);
        progress?.removeEventListener('pointerleave', hideHover);
        clearToast();
        toast.remove();
        layer.remove();
        panel.remove();
      },
    };
  }

  namespace.createView = createView;
})();
