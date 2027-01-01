export const GROUP_SIZES = [9, 10, 10, 10];
const THREE_GROUP_SIZES = [10, 10, Infinity];
const REORGANIZATION_MONTH = '2026-12';
export const MEDALS = ['Oro', 'Plata', 'Bronce'];
const ATTEMPT_VALUES = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, X: 7, 7: 7 };
const collator = new Intl.Collator('es');
const monthNames = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayNames = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const gameAnchor = Date.parse('2026-11-20');
const DAY_MS = 86400000;
const madridDate = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Madrid' });
const madridHour = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Madrid' });

export function galiciaDay(instant = new Date()) {
  const localDay = madridDate.format(instant);
  return Number(madridHour.format(instant)) < 6 ? dateShift(localDay, -1) : localDay;
}

export function playerById(state, id) {
  return state.players[id];
}

export function rosterPlayers(state) {
  return Object.values(state.players);
}

export function dateShift(day, offset) {
  return new Date(Date.parse(day) + offset * DAY_MS).toISOString().slice(0, 10);
}

export function monthShift(month, offset) {
  const date = new Date(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function groupSizesForMonth(month = '') {
  return month >= '2027-01' ? THREE_GROUP_SIZES : GROUP_SIZES;
}

export function groupMovementLimits(month) {
  if (month === REORGANIZATION_MONTH) {
    return [{ up: 0, down: 2 }, { up: 4, down: 3 }, { up: 5, down: 0 }, { up: 0, down: 0 }];
  }
  const sizes = groupSizesForMonth(month);
  return sizes.map((_, index) => ({ up: index ? 3 : 0, down: index < sizes.length - 1 ? 3 : 0 }));
}

export const nextMonthStart = (month) => monthShift(month, 1) + '-01';
export const monthEnd = (month) => dateShift(nextMonthStart(month), -1);
export const gameNumber = (day) => 1779 + (Date.parse(day) - gameAnchor) / DAY_MS;
export const monthLabel = (month) => monthNames.format(new Date(month + '-01'));
export const dayLabel = (day) => dayNames.format(new Date(day));

export function validDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day))) return false;
  return dateShift(day, 0) === day;
}

export function openRound(day, clock) {
  return day === clock.day;
}

export function parseResult(text, day) {
  if (!text.trim()) throw new Error('El portapapeles está vacío. Copia el resultado con Compartir en el juego.');
  if (text.length > 2000) throw new Error('Copia solo el resultado que genera el juego.');
  const lines = text.trim().split(/\r?\n/);
  const header = /^la\s+palabra\s+del\s+d[ií]a\s+(?:#|n[º°]\s*)(\d+)\s+([1-6x])\s*\/\s*6\*?\s*$/iu;
  const match = header.exec(lines[0].trim());
  if (!match) throw new Error('Pega el resultado oficial de «La palabra del día» con el número de partida y los intentos.');
  if (Number(match[1]) !== gameNumber(day)) {
    throw new Error('La jornada seleccionada corresponde a la partida #' + gameNumber(day) + '. Revisa el resultado que has pegado.');
  }
  const attempt = match[2].toUpperCase();
  const grid = lines.slice(1)
    .map((line) => line.trim().replace(/[\s\uFE0F\uFE0E]/gu, ''))
    .filter((line) => /^[🟩🟨⬜⬛🔲🔳🟦🟧]{5}$/u.test(line));
  const expectedRows = attempt === 'X' ? 6 : Number(attempt);
  if (grid.length !== expectedRows) throw new Error('Copia con Compartir el resultado completo, incluidas las ' + expectedRows + ' filas de casillas.');
  const solved = (line) => /^(🟩{5}|🟧{5})$/u.test(line);
  const guesses = attempt === 'X' ? grid : grid.slice(0, -1);
  if (guesses.some(solved) || (attempt !== 'X' && !solved(grid.at(-1)))) {
    throw new Error('El tablero no coincide con los intentos indicados.');
  }
  return attempt;
}

function memberships(player) {
  return [...(player.previousMemberships ?? []), player];
}

function hasMembership(player, day) {
  return memberships(player).some(({ joinedOn, leftOn }) => day >= joinedOn && (!leftOn || day <= leftOn));
}

export function readResult(state, id, day) {
  const player = playerById(state, id);
  if (!player || !hasMembership(player, day)) return undefined;
  return state.results[day]?.[id];
}

export function canSeeRound(state, day, viewer = state.player) {
  return day < state.clock.day || (day === state.clock.day && Boolean(readResult(state, viewer, day)));
}

export function readWord(state, day, today = galiciaDay()) {
  if (day >= state.clock.day || day >= today) return null;
  return state.words[day] ?? null;
}

export function publishedWords(state, today = galiciaDay()) {
  return Object.keys(state.words).flatMap((day) => {
    const word = readWord(state, day, today);
    return word && /^[A-ZÑ]{5}$/u.test(word) ? [{ day, word }] : [];
  });
}

export function wordStatistics(entries) {
  const vowels = 'AEIOU';
  const alphabet = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
  const counts = new Map(Array.from(alphabet, (letter) => [letter, [0, 0, 0, 0, 0]]));
  for (const { word } of entries) {
    Array.from(word).forEach((letter, position) => { counts.get(letter)[position]++; });
  }
  return [vowels, Array.from(alphabet).filter((letter) => !vowels.includes(letter))].map((letters) => {
    const rows = Array.from(letters, (letter) => {
      const positions = counts.get(letter);
      const total = positions.reduce((sum, count) => sum + count, 0);
      return { letter, positions, total, bestPosition: Math.max(...positions) };
    }).sort((a, b) => b.total - a.total || collator.compare(a.letter, b.letter));
    return {
      rows,
      total: rows.reduce((sum, row) => sum + row.total, 0),
      bestLetters: [0, 1, 2, 3, 4].map((position) => Math.max(...rows.map((row) => row.positions[position])))
    };
  });
}

export function isSummarizedDay(state, id, day) {
  const summary = state.monthlySummaries?.[day.slice(0, 7)]?.[id];
  return Boolean(summary && day <= summary.through);
}

export function scorePlayer(state, id, month, closedThrough, openDay, through = openDay ?? closedThrough) {
  const categories = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, X: 0, 7: 0 };
  const player = playerById(state, id);
  const firstDeparture = player?.previousMemberships?.[0]?.leftOn;
  const summary = state.monthlySummaries?.[month]?.[id];
  const summaryAvailable = summary && summary.through <= through;
  let incompleteSummary = false;
  let attemptSum = 0;
  let played = 0;
  function add(category, count = 1) {
    categories[category] += count;
    attemptSum += ATTEMPT_VALUES[category] * count;
    if (category !== '7') played += count;
  }
  if (summaryAvailable) {
    const attempts = ['1', '2', '3', '4', '5', '6', 'X'];
    summary.categories.forEach((count, index) => add(attempts[index], count));
    add('7', summary.absences);
  }
  for (let day = month + '-01'; day <= closedThrough; day = dateShift(day, 1)) {
    if (summary && day <= summary.through) {
      if (!summaryAvailable) {
        const attempt = readResult(state, id, day);
        if (attempt) add(attempt);
        else incompleteSummary = true;
      }
    } else if (!firstDeparture || day <= firstDeparture || hasMembership(player, day)) {
      add(readResult(state, id, day) ?? '7');
    }
  }
  if (openDay && (!summary || openDay > summary.through)) {
    const attempt = readResult(state, id, openDay);
    if (attempt) add(attempt);
  }
  const counted = played + categories[7];
  return { id, attemptSum, played, absences: categories[7], categories, counted, incompleteSummary, average: counted && !incompleteSummary ? attemptSum / counted : null };
}

function compareByAverage(a, b) {
  if (!a.counted || !b.counted) return Number(!a.counted) - Number(!b.counted);
  // Compare exact ratios before rounding for display.
  return a.attemptSum * b.counted - b.attemptSum * a.counted;
}

function compareStandings(a, b) {
  return compareByAverage(a, b) ||
    a.absences - b.absences ||
    b.categories[1] - a.categories[1] ||
    b.categories[2] - a.categories[2] ||
    b.categories[3] - a.categories[3] ||
    b.categories[4] - a.categories[4] ||
    b.categories[5] - a.categories[5] ||
    b.categories[6] - a.categories[6];
}

function rankGroup(state, ids, month, closedThrough, openDay, preview, through) {
  const compare = preview
    ? (a, b) => (a.previewOrder ?? Infinity) - (b.previewOrder ?? Infinity)
    : compareStandings;
  const rows = ids.map((id) => {
    const row = scorePlayer(state, id, month, closedThrough, openDay, through);
    if (!preview) return row;
    const projected = preview[id];
    const counted = row.counted + Number(Boolean(projected?.hasPlayed) && !isSummarizedDay(state, id, through));
    return { ...row, average: projected?.average ?? null, previewOrder: projected?.order, counted };
  });
  const byName = (a, b) => collator.compare(playerById(state, a.id).name, playerById(state, b.id).name);
  const incompleteGroup = rows.some(({ incompleteSummary }) => incompleteSummary);
  rows.sort((a, b) => Number(a.incompleteSummary) - Number(b.incompleteSummary)
    || (a.incompleteSummary ? 0 : compare(a, b)) || byName(a, b));
  let position = 0;
  return rows.map((row, index) => {
    if (row.incompleteSummary || !row.counted) return { ...row, position: null };
    if (index === 0 || compare(rows[index - 1], row) !== 0) position = index + 1;
    return incompleteGroup ? { ...row, position: null, provisionalPosition: position } : { ...row, position };
  });
}

function rankLeague(state, groups, month, closedThrough, openDay, preview = null, through = openDay ?? closedThrough) {
  let earlierGroupSize = 0;
  return groups.map((ids) => {
    const offset = earlierGroupSize;
    earlierGroupSize += ids.length;
    return rankGroup(state, ids, month, closedThrough, openDay, preview, through).map((row) => ({
      ...row,
      overallPosition: row.position === null ? null : offset + row.position,
      overallProvisionalPosition: row.provisionalPosition == null ? null : offset + row.provisionalPosition
    }));
  });
}

export function departingPlayers(state, month) {
  const end = monthEnd(month);
  return rosterPlayers(state).filter((player) => {
    const membership = memberships(player).findLast(({ joinedOn }) => joinedOn <= end);
    return membership?.leftOn?.startsWith(month);
  }).map(({ id }) => id);
}

export function closeMonth(ranked, leaving = [], joining = [], month) {
  const sizes = groupSizesForMonth(month && monthShift(month, 1));
  const lowestGroup = sizes.length - 1;
  const groups = sizes.map(() => []);
  const destination = new Map();
  const from = new Map();
  const gaps = new Set();
  const leavingSet = new Set(leaving);
  const boundaryTies = [];
  const limits = groupMovementLimits(month);
  const move = (id, group) => {
    const current = destination.get(id);
    if (current !== undefined) groups[current].splice(groups[current].indexOf(id), 1);
    groups[group].push(id);
    destination.set(id, group);
  };
  const eligible = month === REORGANIZATION_MONTH
    ? ranked.map((rows) => rows.filter(({ id }) => !leavingSet.has(id)))
    : ranked;
  for (const [group, rows] of eligible.entries()) {
    const { up, down } = limits[group];
    for (const [index, row] of rows.entries()) {
      from.set(row.id, group);
      if (leavingSet.has(row.id)) continue;
      if (group > lowestGroup) move(row.id, lowestGroup);
      else if (index < up) move(row.id, group - 1);
      else if (down && index >= rows.length - down) move(row.id, group + 1);
      else move(row.id, group);
    }
    const boundaries = new Set([group === 0 ? 3 : up]);
    if (down) boundaries.add(rows.length - down);
    for (const index of boundaries) {
      if (rows[index - 1] && rows[index] && compareStandings(rows[index - 1], rows[index]) === 0) boundaryTies.push(group + 1);
    }
  }
  for (const id of joining) move(id, lowestGroup);
  for (let group = 0; group < lowestGroup; group++) {
    const candidates = eligible[group + 1].filter((row) => destination.get(row.id) === group + 1);
    while (groups[group].length < sizes[group] && candidates.length) {
      const promoted = candidates.shift();
      gaps.add(promoted.id);
      move(promoted.id, group);
      if (candidates[0] && compareStandings(promoted, candidates[0]) === 0) boundaryTies.push(group + 2);
    }
  }
  const movements = [...destination].map(([id, to]) => ({ id, from: from.get(id), to, vacancy: gaps.has(id) }))
    .filter((row) => row.from !== undefined && row.from !== row.to)
    .map((row) => row.from > lowestGroup ? { ...row, merged: true } : row);
  return { groups, movements, boundaryTies: [...new Set(boundaryTies)] };
}

const historyCache = new WeakMap();

export function firstMonth(state) {
  return rosterPlayers(state).reduce((first, player) => {
    const month = memberships(player)[0].joinedOn.slice(0, 7);
    return month < first ? month : first;
  }, state.clock.day.slice(0, 7));
}

export function firstMonthlyRecord(state) {
  const historicalMonths = Object.keys(state.archive?.months ?? {}).sort();
  return historicalMonths[0] ?? firstMonth(state);
}

export function archivePlayer(state, id) {
  const player = state.archive?.players[id];
  return player ? { ...player, index: Number(id.slice(5)) } : undefined;
}

export function monthlyRecord(state, month) {
  const archived = state.archive?.months[month];
  if (!archived) {
    const sizes = groupSizesForMonth(month);
    return leagueMonth(state, month) ?? {
      groups: sizes.map(() => []), ranked: sizes.map(() => []), medals: [],
      movements: [], departures: [], boundaryTies: []
    };
  }
  const liveNames = new Map(rosterPlayers(state).map(({ id, name }) => [name.toLocaleLowerCase('es'), id]));
  const rows = archived.map((row) => {
    const player = archivePlayer(state, row.id);
    const liveId = player.liveId ?? liveNames.get(player.name.toLocaleLowerCase('es'));
    const categories = row.categories && Object.fromEntries(
      ['1', '2', '3', '4', '5', '6', 'X'].map((key, index) => [key, row.categories[index]])
    );
    return { ...row, id: liveId ?? row.id, categories, overallPosition: row.position };
  });
  const medals = rows.filter((row) => row.position != null && row.position <= 3).map((row) => ({
    ...row, medal: MEDALS[row.position - 1], medalIndex: row.position - 1
  }));
  return { archived: true, ranked: [rows], medals };
}

function prepareHistory(state) {
  if (historyCache.has(state)) return historyCache.get(state);
  const results = new Map();
  const start = firstMonth(state);
  let groups = groupSizesForMonth(start).map(() => []);
  const roster = rosterPlayers(state).flatMap((player) => memberships(player).map((period) => ({ ...period, id: player.id })));
  const currentMonth = state.clock.day.slice(0, 7);
  for (let month = start; month <= currentMonth; month = monthShift(month, 1)) {
    const added = roster.filter(({ joinedOn }) => joinedOn.startsWith(month) && joinedOn <= state.clock.day);
    for (const { id, startingGroup = 4 } of added) {
      if (!groups.some((group) => group.includes(id))) groups[Math.min(startingGroup, groups.length) - 1].push(id);
    }
    const entry = { groups };
    if (month < currentMonth) {
      entry.ranked = rankLeague(state, groups, month, monthEnd(month), null);
      entry.medals = entry.ranked[0].slice(0, 3).map((row, index) => ({ ...row, medal: MEDALS[index] }));
      entry.departures = departingPlayers(state, month);
      const closing = closeMonth(entry.ranked, entry.departures, [], month);
      entry.movements = closing.movements;
      entry.boundaryTies = closing.boundaryTies;
      groups = closing.groups;
    }
    results.set(month, entry);
  }
  historyCache.set(state, results);
  return results;
}

export function leagueMonth(state, month, day = state.clock.day, viewer = state.player, { livePreview = false } = {}) {
  const entry = prepareHistory(state).get(month);
  if (!entry) return null;
  if (entry.ranked && day >= monthEnd(month)) return entry;
  const closedThrough = day < state.clock.day ? day : dateShift(day, -1);
  const current = day === state.clock.day;
  const openDay = current && canSeeRound(state, day, viewer) ? day : null;
  const preview = current && livePreview && !openDay ? state.dailyPreview : null;
  const groups = entry.groups.map((ids) => ids.filter((id) => hasMembership(playerById(state, id), day)
    || (livePreview && !current && isSummarizedDay(state, id, day))));
  const ranked = rankLeague(state, groups, month, closedThrough, openDay, preview, day);
  return { groups, ranked, medals: [], movements: [], departures: [], boundaryTies: [] };
}
