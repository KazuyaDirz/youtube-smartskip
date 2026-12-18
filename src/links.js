(() => {
  'use strict';

  const namespace = globalThis.YouTubeSmartSkip ??= {};
  const idPattern = /^[A-Za-z0-9_-]{11}$/;
  const watchHosts = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com']);
  const timestamp = '\\d{1,8}(?::[0-5]\\d){0,2}(?:\\.\\d{1,3})?';
  const rangePattern = new RegExp(`^(${timestamp})\\s*[-\\u2013\\u2014]\\s*(${timestamp})$`);

  function normalize(ranges, duration = Infinity) {
    const sorted = ranges
      .filter(([start]) => start < duration)
      .map(([start, end]) => [start, Math.min(end, duration)])
      .sort(([a], [b]) => a - b);
    const merged = [];
    for (const [start, end] of sorted) {
      const last = merged.at(-1);
      if (last && start <= last[1]) last[1] = Math.max(last[1], end);
      else merged.push([start, end]);
    }
    return merged;
  }

  function toSeconds(value) {
    return value.split(':').reduce((total, part) => total * 60 + Number(part), 0);
  }

  function parseRanges(input) {
    if (typeof input !== 'string' || input.length > 4096) return null;
    const pieces = input.split(',');
    if (pieces.length > 100) return null;
    const ranges = [];
    for (const piece of pieces) {
      const match = rangePattern.exec(piece.trim());
      if (!match) return null;
      const start = toSeconds(match[1]);
      const end = toSeconds(match[2]);
      // The serialized seconds must still fit the eight-digit input limit.
      if (end <= start || end >= 100_000_000) return null;
      ranges.push([start, end]);
    }
    return normalize(ranges);
  }

  function parseLink(input) {
    let url;
    try { url = new URL(input); } catch { return {}; }
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return {};
    const videoId = url.hostname === 'youtu.be'
      ? url.pathname.slice(1).replace(/\/$/, '')
      : (watchHosts.has(url.hostname) && url.pathname === '/watch'
        ? url.searchParams.get('v') : null);
    if (!videoId || !idPattern.test(videoId)) return {};

    const fragment = new URLSearchParams(url.hash.slice(1));
    const params = fragment.has('keep') || fragment.has('skip') ? fragment : url.searchParams;
    const keep = params.getAll('keep');
    const skip = params.getAll('skip');
    if (!keep.length && !skip.length) return { videoId };
    if (keep.length + skip.length !== 1) return { videoId, error: 'Le lien doit contenir un seul paramètre keep ou skip.' };
    const mode = keep.length ? 'keep' : 'skip';
    const ranges = parseRanges(params.get(mode));
    if (!ranges) return { videoId, error: 'Intervalles invalides. Exemple : 404-634,1241-1451.' };
    return { videoId, mode, ranges, key: `${videoId}:${mode}:${serialize(ranges)}` };
  }

  function selectedRanges(spec, duration) {
    if (!Number.isFinite(duration) || duration <= 0) return [];
    const ranges = normalize(spec.ranges, duration);
    if (spec.mode === 'keep') return ranges;
    const kept = [];
    let start = 0;
    for (const [skipStart, skipEnd] of ranges) {
      if (skipStart > start) kept.push([start, skipStart]);
      start = skipEnd;
    }
    if (start < duration) kept.push([start, duration]);
    return kept;
  }

  function serialize(ranges) {
    return ranges.map(([start, end]) => `${start}-${end}`).join(',');
  }

  function makeLink(spec) {
    return `https://www.youtube.com/watch?v=${spec.videoId}#${spec.mode}=${serialize(spec.ranges)}`;
  }

  function resolveImport(input, videoId) {
    if (typeof input !== 'string') return '';
    const trimmed = input.trim();
    if (!trimmed) return '';
    const markdown = /\]\((https:\/\/[^)\s]+)\)/i.exec(trimmed);
    if (markdown) return markdown[1];
    const directUrl = /(https:\/\/[^\s<>")]+)/i.exec(trimmed);
    if (directUrl) return directUrl[1];
    if (!videoId || !idPattern.test(videoId)) return '';
    const base = `https://www.youtube.com/watch?v=${videoId}`;
    if (/^[#?&]?(?:keep|skip)=/i.test(trimmed)) {
      const normalized = trimmed.replace(/^[#?&]+/, '').replace(/^(keep|skip)=/i, (_, m) => `${m.toLowerCase()}=`);
      return `${base}#${normalized}`;
    }
    return `${base}#keep=${encodeURIComponent(trimmed)}`;
  }

  function clock(seconds) {
    const rounded = Math.round(Math.max(0, seconds) * 1000);
    const totalSeconds = Math.floor(rounded / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const whole = String(totalSeconds % 60).padStart(2, '0');
    const fraction = String(rounded % 1000).padStart(3, '0').replace(/0+$/, '');
    const main = hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${whole}`
      : `${minutes}:${whole}`;
    return `${main}${fraction ? `,${fraction}` : ''}`;
  }

  namespace.links = { parseRanges, parseLink, selectedRanges, makeLink, resolveImport, clock };
})();
