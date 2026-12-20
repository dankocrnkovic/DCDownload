// Turns release names like "Pioneer.One.S01E04.720p.WEB.x264" into a readable title,
// the rest of the release name, and a few quality tags.

const MARKER = /(^|[\s\[(])(S\d{1,2}(?:E\d{1,3})?|Season\s?\d{1,2}|Complete|\d{3,4}p|4K|UHD|WEB-?DL|WEB-?Rip|WEB|Blu-?Ray|BRRip|BDRip|HDRip|HDTV|DVDRip|DVD|XviD|x26[45]|H\s?26[45]|HEVC|AVC|HDCAM|CAM|CAMRip|HDTS|TS|TC|REMUX|PROPER|REPACK|MULTi|iNTERNAL|EXTENDED|UNRATED|1080|720)(?=$|[\s\])\-])/i;
const YEAR = /(^|[\s(\[])((?:19|20)\d{2})(?=$|[\s)\]])/g;

export function parseName(raw) {
  let s = String(raw || '').replace(/\.(mkv|mp4|avi|torrent)$/i, '');
  // leading site tags like "[ www.site.org ] - " or "www.site.org - "
  s = s.replace(/^\s*(?:\[[^\]]*\]|\{[^}]*\}|www\.\S+)\s*[-–]?\s*/i, '');
  // dots/underscores as separators, but keep "5.1", "7.1" and similar
  const dots = (s.match(/[._]/g) || []).length;
  const spaces = (s.match(/ /g) || []).length;
  if (dots > spaces) {
    s = s.replace(/[._]/g, (m, i) => (m === '.' && /\d/.test(s[i - 1]) && /^\d\b/.test(s.slice(i + 1)) ? '.' : ' '));
  }
  s = s.replace(/\s+/g, ' ').trim();

  const markerAt = s.search(MARKER);
  let head = s;
  let rest = '';
  if (markerAt > 0) {
    head = s.slice(0, markerAt);
    rest = s.slice(markerAt);
  }

  let title = head;
  let year = '';
  let lastYear = null;
  for (const m of head.matchAll(YEAR)) {
    const pos = m.index + m[1].length;
    if (pos > 0) lastYear = { pos, year: m[2] };
  }
  if (lastYear) {
    title = head.slice(0, lastYear.pos);
    year = lastYear.year;
    rest = (head.slice(lastYear.pos + 4) + ' ' + rest);
  }
  title = title.replace(/[\s\-–(\[]+$/, '').trim() || s;
  rest = rest.replace(/^[\s)\]\-–]+/, '').replace(/\s+/g, ' ').trim();

  return {
    title: year ? `${title} (${year})` : title,
    baseTitle: title,
    year,
    extra: rest,
    tags: tagsOf(s),
    season: seasonOf(s),
  };
}

function seasonOf(s) {
  const m = s.match(/\bS(\d{1,2})(?:E\d{1,3})?\b/i) || s.match(/\bSeason\s?(\d{1,2})\b/i);
  return m ? Number(m[1]) : null;
}

export function tagsOf(s) {
  const tags = [];
  const ep = s.match(/\bS(\d{1,2})E(\d{1,3})\b/i);
  const se = s.match(/\bS(\d{1,2})\b/i) || s.match(/\bSeason\s?(\d{1,2})\b/i);
  const pad = (n) => String(Number(n)).padStart(2, '0');
  if (ep) tags.push({ text: `S${pad(ep[1])}E${pad(ep[2])}`, kind: 'ep' });
  else if (se) tags.push({ text: `Season ${Number(se[1])}`, kind: 'ep' });
  else if (/\bcomplete\b/i.test(s)) tags.push({ text: 'Complete', kind: 'ep' });

  if (/\b(2160p|4K|UHD)\b/i.test(s)) tags.push({ text: '4K', kind: 'q4k' });
  else if (/\b1080p?\b/i.test(s)) tags.push({ text: '1080p', kind: 'qhd' });
  else if (/\b720p?\b/i.test(s)) tags.push({ text: '720p', kind: 'q' });
  else if (/\b(480p|576p|DVDRip|XviD|SD)\b/i.test(s)) tags.push({ text: 'SD', kind: 'q' });

  if (/\b(HDR10\+?|HDR|DV|DoVi|Dolby\s?Vision)\b/i.test(s)) tags.push({ text: 'HDR', kind: 'q' });
  if (/\b(x265|H\s?265|HEVC)\b/i.test(s)) tags.push({ text: 'HEVC', kind: 'q' });
  const audio = audioOf(s);
  if (audio) tags.push({ text: audio, kind: 'au' });
  if (/\b(CAM|CAMRip|HDCAM|TS|HDTS|TELESYNC|TC|TELECINE)\b/i.test(s)) tags.push({ text: 'CAM', kind: 'bad' });
  return tags;
}

// Best audio track named in the release: "Atmos", "TrueHD 7.1", "DTS-HD 5.1", "DD+ 5.1", "AAC 2.0"…
const AUDIO = [
  [/\bAtmos\b|\bDDPA\d/i, 'Atmos'],
  [/\bTrueHD/i, 'TrueHD'],
  [/\bDTS[\s:-]?X\b/i, 'DTS:X'],
  [/\bDTS[\s-]?HD|\bDTS[\s-]?MA\b/i, 'DTS-HD'],
  [/\bDTS/i, 'DTS'],
  [/\b(DDP|DD\+|E-?AC-?3)/i, 'DD+'],
  [/\b(DD|AC-?3)(?=[\s.]|\d|$)|\bDolby\s?Digital\b/i, 'DD'],
  [/\bFLAC/i, 'FLAC'],
  [/\bOPUS/i, 'Opus'],
  [/\bAAC/i, 'AAC'],
  [/\bMP3\b/i, 'MP3'],
];

export function audioOf(s) {
  const hit = AUDIO.find(([re]) => re.test(s));
  if (!hit) return '';
  if (hit[1] === 'Atmos') return 'Atmos';
  // channel layout like 5.1 / 7.1 / 2.0, not part of a longer number (24.04.1)
  // (no lookbehind: Safari before iOS 16.4 can't parse it and the whole app would fail to load)
  const ch = s.match(/(?:^|[^\d.])([1-9]\.[01])(?![\d.])/)
    // names with spaces instead of dots: "AAC5 1", "DDP 5 1"
    || s.match(/(?:AAC|DDP|DD\+?|AC-?3|DTS(?:-HD)?(?:\s?MA)?|TrueHD|FLAC|Opus)[\s.]?([1-9])[ .]([01])(?!\d)/i);
  if (!ch) {
    const n = s.match(/\b([268])\s?CH\b/i); // 2CH / 6CH / 8CH
    return n ? `${hit[1]} ${{ 2: '2.0', 6: '5.1', 8: '7.1' }[n[1]]}` : hit[1];
  }
  return `${hit[1]} ${ch[2] != null ? `${ch[1]}.${ch[2]}` : ch[1]}`;
}

export function normalize(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\((19|20)\d{2}\)/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Folder name from a release title, safe for any file system.
export function folderName(s) {
  return String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}
