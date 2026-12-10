export const FIRST_MONTH = '2025-10';
export const DEMO_DAY = '2026-11-28';
export const DEMO_TIME = '12:30';
export const LAST_DAY = '2028-11-28';
export const GROUP_SIZES = [9, 10, 10, 10];
export const MEDALS = ['Oro', 'Plata', 'Bronce'];
const ATTEMPT_VALUES = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, X: 7, 7: 7 };
export const DEFAULT_PLAYER = 'lucia';
const names = [
  'Lucía Vega', 'Hugo Ríos', 'Marta Vidal', 'Diego León', 'Nora Rey', 'Álvaro Paz',
  'Elena Otero', 'Mateo Gil', 'Sara Prieto', 'Irene Soler', 'Marcos Varela', 'Celia Ruiz',
  'Pablo Mena', 'Alicia Cano', 'Bruno Vidal', 'Vera Santos', 'Sergio Roig', 'Julia Ramos',
  'Andrea Vela', 'Luis Costa', 'Lara Conde', 'Javier Roca', 'Raquel Silva', 'Iván Soto',
  'Teresa Mora', 'Daniel Rivas', 'Natalia Lago', 'Óscar Rubio', 'Inés Pardo', 'Clara Alba',
  'Rubén Rojo', 'Eva Molina', 'Miguel Cruz', 'Sofía Font', 'Tomás Roldán', 'Adela Serra',
  'Violeta Gil', 'Jorge Navas', 'Paula Sierra', 'Noa Campos'
];
const SAMPLE_PLAYERS = Object.fromEntries(names.map((name, index) => {
  const id = index === 0 ? DEFAULT_PLAYER : 'p' + index;
  return [id, { id, name, index, joinedOn: id === 'p39' ? '2026-11-15' : FIRST_MONTH + '-01', leftOn: id === 'p1' ? '2026-10-31' : null }];
}));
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
  return state.players ? state.players[id] : state.registrations?.[id] ?? SAMPLE_PLAYERS[id];
}

export function rosterPlayers(state) {
  return Object.values(state.players ?? { ...SAMPLE_PLAYERS, ...state.registrations });
}

export function addPlayer(state, value) {
  const name = value.trim().replace(/\s+/gu, ' ');
  if (!name || name.length > 60) throw new Error('Escribe un nombre de hasta 60 caracteres.');
  if (rosterPlayers(state).some((player) => collator.compare(player.name, name) === 0)) {
    throw new Error('Ya hay un jugador con ese nombre.');
  }
  const player = { id: 'new-' + crypto.randomUUID(), name, index: rosterPlayers(state).length, joinedOn: state.clock.day, leftOn: null };
  (state.registrations ??= {})[player.id] = player;
  invalidateHistory(state);
  return player;
}

export function changeDeparture(state, id, cancel = false) {
  const player = playerById(state, id);
  const day = state.clock.day;
  if (!player || day < player.joinedOn || (player.leftOn && player.leftOn < day)) {
    throw new Error('El jugador no está activo en la fecha de prueba.');
  }
  if ((!cancel && player.leftOn) || (cancel && !player.leftOn)) {
    throw new Error('La baja ya está actualizada.');
  }
  const leftOn = cancel ? null : monthEnd(day.slice(0, 7));
  (state.registrations ??= {})[id] = { ...player, leftOn };
  invalidateHistory(state);
  return leftOn;
}

export function dateShift(day, offset) {
  return new Date(Date.parse(day) + offset * DAY_MS).toISOString().slice(0, 10);
}

export function monthShift(month, offset) {
  const date = new Date(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export const nextMonthStart = (month) => monthShift(month, 1) + '-01';
export const monthEnd = (month) => dateShift(nextMonthStart(month), -1);
export const gameNumber = (day) => 1779 + (Date.parse(day) - gameAnchor) / DAY_MS;
export const monthLabel = (month) => monthNames.format(new Date(month + '-01'));
export const dayLabel = (day) => dayNames.format(new Date(day));

export function validDay(day, official = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day))) return false;
  return dateShift(day, 0) === day && (official || (day >= FIRST_MONTH + '-01' && day <= LAST_DAY));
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

export function sampleResult(day) {
  return 'La palabra del día #' + gameNumber(day) + ' 4/6\n\n⬜🟨⬜⬜⬜\n⬜🟩⬜🟨⬜\n🟩🟩⬜🟨⬜\n🟩🟩🟩🟩🟩';
}

export function freshState() {
  return { clock: { day: DEMO_DAY, time: DEMO_TIME }, player: DEFAULT_PLAYER, results: {}, words: {}, registrations: {} };
}

function sampleAttempt(player, day) {
  if (day > DEMO_DAY || (player.id === 'p39' && day < '2026-11-15')) return undefined;
  if (day === DEMO_DAY) {
    if (player.id === DEFAULT_PLAYER || player.id === 'p39' || player.index % 4 === 3) return undefined;
    return ['2', '3', '3', '4', '5', 'X'][player.index % 6];
  }
  if (player.id === 'p39') return undefined;
  const ordinal = Math.floor(Date.parse(day) / DAY_MS);
  let hash = Math.imul(ordinal, 2654435761) ^ Math.imul(player.index + 1, 1597334677);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  const roll = (hash >>> 0) % 100;
  const adjusted = roll + (player.index % 10) * 2 - 8;
  if (adjusted >= 97) return undefined;
  if (adjusted >= 91) return 'X';
  if (adjusted >= 81) return '6';
  if (adjusted >= 65) return '5';
  if (adjusted >= 42) return '4';
  if (adjusted >= 21) return '3';
  if (adjusted >= 4) return '2';
  return '1';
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
  const stored = state.results[day]?.[id];
  return stored ?? (!state.players && SAMPLE_PLAYERS[id] ? sampleAttempt(player, day) : undefined);
}

export function canSeeRound(state, day, viewer = state.player) {
  return day < state.clock.day || (day === state.clock.day && Boolean(readResult(state, viewer, day)));
}

export function saveResult(state, groups, day, raw) {
  if (!groups.some((group) => group.includes(state.player))) {
    throw new Error('Selecciona un jugador inscrito en la jornada.');
  }
  if (!openRound(day, state.clock)) throw new Error('Solo se admite la partida del día, de 06:00 a 05:59 del día siguiente, hora de Galicia.');
  if (readResult(state, state.player, day)) throw new Error('Ya hay un resultado registrado para esta partida.');
  const attempt = parseResult(raw, day);
  (state.results[day] ??= {})[state.player] = attempt;
  return attempt;
}

const sampleWords = {
  '2026-11-23': 'PLAZA',
  '2026-11-24': 'CEDRO',
  '2026-11-25': 'FAROL',
  '2026-11-26': 'RAZON',
  '2026-11-27': 'PATIO'
};

export function readWord(state, day, today = galiciaDay()) {
  if (day >= state.clock.day || day >= today) return null;
  return state.words[day] ?? (state.players ? null : sampleWords[day] ?? null);
}

export function saveWord(state, day, raw) {
  const today = state.clock.day;
  if (!validDay(day, true) || day > today) throw new Error('Selecciona la fecha de la jornada activa o de una jornada anterior.');
  if (!/^[A-ZÑ]{5}$/u.test(raw)) throw new Error('Escribe cinco letras, sin acentos ni espacios.');
  if (day < today && (state.words[day] || sampleWords[day])) throw new Error('Esa fecha ya tiene una palabra guardada.');
  state.words[day] = raw;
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

export function compareFinal(a, b) {
  return compareByAverage(a, b) ||
    a.absences - b.absences ||
    b.categories[1] - a.categories[1] ||
    b.categories[2] - a.categories[2] ||
    b.categories[3] - a.categories[3] ||
    b.categories[4] - a.categories[4] ||
    b.categories[5] - a.categories[5] ||
    b.categories[6] - a.categories[6];
}

export function rankGroup(state, ids, month, closedThrough, openDay, final = false, preview = null, through = openDay ?? closedThrough) {
  const compare = preview
    ? (a, b) => (a.previewOrder ?? Infinity) - (b.previewOrder ?? Infinity)
    : final ? compareFinal : compareByAverage;
  const rows = ids.map((id) => {
    const row = scorePlayer(state, id, month, closedThrough, openDay, through);
    if (!preview) return row;
    const projected = preview[id];
    const counted = row.counted + Number(Boolean(projected?.hasPlayed) && !isSummarizedDay(state, id, through));
    return { ...row, average: projected?.average ?? null, previewOrder: projected?.order, counted };
  });
  const byName = (a, b) => collator.compare(playerById(state, a.id).name, playerById(state, b.id).name);
  if (rows.some((row) => row.incompleteSummary)) {
    return rows.sort(byName).map((row) => ({ ...row, position: null }));
  }
  rows.sort((a, b) => compare(a, b) || byName(a, b));
  let position = 0;
  return rows.map((row, index) => {
    if (!row.counted) return { ...row, position: null };
    if (index === 0 || compare(rows[index - 1], row) !== 0) position = index + 1;
    return { ...row, position };
  });
}

function rankLeague(state, groups, month, closedThrough, openDay, final = false, preview = null, through = openDay ?? closedThrough) {
  let earlierGroupSize = 0;
  return groups.map((ids) => {
    const offset = earlierGroupSize;
    earlierGroupSize += ids.length;
    return rankGroup(state, ids, month, closedThrough, openDay, final, preview, through).map((row) => ({
      ...row,
      overallPosition: row.position === null ? null : offset + row.position
    }));
  });
}

function initialGroups(state) {
  if (state.players) return GROUP_SIZES.map(() => []);
  let offset = 0;
  return GROUP_SIZES.map((size) => {
    const group = Object.keys(SAMPLE_PLAYERS).slice(offset, offset + size);
    offset += size;
    return group;
  });
}

export function departingPlayers(state, month) {
  const end = monthEnd(month);
  return rosterPlayers(state).filter((player) => {
    const membership = memberships(player).findLast(({ joinedOn }) => joinedOn <= end);
    return membership?.leftOn?.startsWith(month);
  }).map(({ id }) => id);
}

export function closeMonth(ranked, leaving = [], joining = []) {
  const groups = GROUP_SIZES.map(() => []);
  const destination = new Map();
  const from = new Map();
  const gaps = new Set();
  const leavingSet = new Set(leaving);
  const boundaryTies = [];
  const move = (id, group) => {
    const current = destination.get(id);
    if (current !== undefined) groups[current].splice(groups[current].indexOf(id), 1);
    groups[group].push(id);
    destination.set(id, group);
  };
  for (const [group, rows] of ranked.entries()) {
    for (const [index, row] of rows.entries()) {
      from.set(row.id, group);
      if (leavingSet.has(row.id)) continue;
      if (group > 0 && index < 3) move(row.id, group - 1);
      else if (group < 3 && index >= rows.length - 3) move(row.id, group + 1);
      else move(row.id, group);
    }
    const boundaries = new Set([3]);
    if (group < 3) boundaries.add(rows.length - 3);
    for (const index of boundaries) {
      if (rows[index - 1] && rows[index] && compareFinal(rows[index - 1], rows[index]) === 0) boundaryTies.push(group + 1);
    }
  }
  for (const id of joining) move(id, 3);
  for (let group = 0; group < 3; group++) {
    const candidates = ranked[group + 1].filter((row) => destination.get(row.id) === group + 1);
    while (groups[group].length < GROUP_SIZES[group] && candidates.length) {
      const promoted = candidates.shift();
      gaps.add(promoted.id);
      move(promoted.id, group);
      if (candidates[0] && compareFinal(promoted, candidates[0]) === 0) boundaryTies.push(group + 2);
    }
  }
  const movements = [...destination].map(([id, to]) => ({ id, from: from.get(id), to, vacancy: gaps.has(id) }))
    .filter((row) => row.from !== undefined && row.from !== row.to);
  return { groups, movements, boundaryTies: [...new Set(boundaryTies)] };
}

const historyCache = new WeakMap();

export function firstMonth(state) {
  if (!state.players) return FIRST_MONTH;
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
    return leagueMonth(state, month) ?? {
      groups: GROUP_SIZES.map(() => []), ranked: GROUP_SIZES.map(() => []), medals: [],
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
  let groups = initialGroups(state);
  const roster = rosterPlayers(state).flatMap((player) => memberships(player).map((period) => ({ ...period, id: player.id })));
  const currentMonth = state.clock.day.slice(0, 7);
  for (let month = firstMonth(state); month <= currentMonth; month = monthShift(month, 1)) {
    const added = roster.filter(({ id, joinedOn }) =>
      joinedOn.startsWith(month) && joinedOn <= state.clock.day && (state.players || !SAMPLE_PLAYERS[id] || id === 'p39')
    );
    for (const { id, startingGroup = 4 } of added) {
      if (!groups.some((group) => group.includes(id))) groups[startingGroup - 1].push(id);
    }
    const entry = { groups };
    if (month < currentMonth) {
      entry.ranked = rankLeague(state, groups, month, monthEnd(month), null, true);
      entry.medals = entry.ranked[0].slice(0, 3).map((row, index) => ({ ...row, medal: MEDALS[index] }));
      entry.departures = departingPlayers(state, month);
      const closing = closeMonth(entry.ranked, entry.departures);
      entry.movements = closing.movements;
      entry.boundaryTies = closing.boundaryTies;
      groups = closing.groups;
    }
    results.set(month, entry);
  }
  historyCache.set(state, results);
  return results;
}

export function invalidateHistory(state) {
  historyCache.delete(state);
}

export function leagueMonth(state, month, day = state.clock.day, viewer = state.player, { livePreview = false } = {}) {
  const entry = prepareHistory(state).get(month);
  if (!entry) return null;
  if (entry.ranked && day >= monthEnd(month)) return entry;
  const closedThrough = day < state.clock.day ? day : dateShift(day, -1);
  const current = day === state.clock.day;
  const openDay = current && (canSeeRound(state, day, viewer) || (livePreview && !state.players)) ? day : null;
  const preview = current && livePreview && !openDay ? state.dailyPreview : null;
  const groups = entry.groups.map((ids) => ids.filter((id) => hasMembership(playerById(state, id), day)
    || (livePreview && !current && isSummarizedDay(state, id, day))));
  const ranked = rankLeague(state, groups, month, closedThrough, openDay, false, preview, day);
  return { groups, ranked, medals: [], movements: [], departures: [], boundaryTies: [] };
}
