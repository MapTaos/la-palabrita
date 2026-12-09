import {
  DEFAULT_PLAYER, DEMO_DAY, DEMO_TIME, FIRST_MONTH, GROUP_SIZES, LAST_DAY, MEDALS,
  addPlayer, archivePlayer, canSeeRound, changeDeparture, closeMonth, dateShift, dayLabel, departingPlayers,
  firstMonth, firstMonthlyRecord, freshState, galiciaDay, gameNumber, invalidateHistory, leagueMonth, monthEnd, monthLabel,
  monthShift, monthlyRecord, openRound, parseResult, playerById, readResult, readWord, rosterPlayers, sampleResult,
  saveResult, saveWord, validDay
} from './league.mjs?v=20261209';
import { connectedMode, connectSupabase, queryHistory, queryLeague } from './supabase.mjs?v=20261209';

const icons = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chart: '<path d="M3 3v18h18M6 16l5-5 4 3 6-7"/>',
  award: '<circle cx="12" cy="8" r="5"/><path d="m9 12-2 9 5-3 5 3-2-9"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2m-3.5 9v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3-.5 3-2.5 1.5L3 6.8l-1 2 2 2.2v2l-2 2.2 1 2 3-.7L8.5 18l.5 3h6l.5-3 2.5-1.5 3 .7 1-2-2-2.2v-2l2-2.2-1-2-3 .7L15.5 6 15 3z"/>'
};

const icon = (name) => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const displayedPlayer = (id) => playerById(state, id) ?? archivePlayer(state, id);
const nameOf = (id) => displayedPlayer(id).name;
const formatAverage = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthlyNameOf = (id) => state.monthlyAliases?.get(id) ?? nameOf(id);
const averageLabel = (average) => average === null ? '—' : formatAverage.format(average);
const shortMonths = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' });
const groupNumber = (groups, id) => groups.findIndex((group) => group.includes(id)) + 1;
const capitalize = (value) => value[0].toUpperCase() + value.slice(1);
const navItems = [
  ['hoy', 'Hoy', 'calendar'], ['mes', 'Mes', 'grid'], ['evolucion', 'Evolución', 'chart'],
  ['medallas', 'Medallas', 'award'], ['admin', 'Admin', 'settings']
];
const STORAGE = 'la-palabra-del-dia-liga-prototipo-v1';
const THEME_STORAGE = 'la-palabra-del-dia-tema';
const dateDisplay = (day) => day.split('-').reverse().join('/');
const resultColumns = ['1', '2', '3', '4', '5', '6', 'X'];
const main = document.getElementById('main');
const account = document.getElementById('account');
const navigation = document.getElementById('navigation');
const toast = document.getElementById('toast');
const colors = ['#bdf27f', '#f4c985', '#9bdbea', '#d7a9f0', '#f69e92', '#aab6ff', '#8de4b7', '#f3a2cf', '#e2de8b', '#8bc8f8'];

function loadState() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE));
    if (data && validDay(data.clock.day) && data.results && data.words) {
      data.clock.time = DEMO_TIME;
      if (!playerById(data, data.player)) data.player = DEFAULT_PLAYER;
      return data;
    }
  } catch {
    // Start from the sample data if saved browser state cannot be read.
  }
  return freshState();
}

let state = connectedMode ? null : loadState();
let current = route();
let selectedDay = state?.clock.day ?? galiciaDay();
let selectedMonth = selectedDay.slice(0, 7);
let medalMonth = monthShift(selectedMonth, -1);
let evolutionEnd = selectedMonth;
let evolutionRange = '6';
let selectedPlayers = new Set(state ? [state.player] : []);
let filterGroup = null;
const accordions = new Map();
let toastTimer;
let supabase;
let session;
let passwordSetup = /(?:^|[#&])type=(?:invite|recovery)(?:&|$)/.test(location.hash);
let working = false;

function route() {
  const value = location.hash.slice(1);
  return navItems.some(([id]) => id === value) ? value : 'hoy';
}

function persist() {
  if (!connectedMode) localStorage.setItem(STORAGE, JSON.stringify(state));
}

function message(text) {
  clearTimeout(toastTimer);
  toast.textContent = text;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

function issue(form, error) {
  const target = form.querySelector('.form-error');
  target.textContent = error.message;
  target.hidden = false;
}

function avatar(id) {
  const initials = nameOf(id).split(' ').map((part) => part[0]).join('').slice(0, 2);
  const tone = displayedPlayer(id).index % 4;
  return '<span class="avatar" data-tone="' + tone + '" aria-hidden="true">' + escape(initials) + '</span>';
}

function tag(group) {
  return '<span class="group-tag" data-group="' + group + '">G' + group + '</span>';
}

function renderAccount() {
  if (connectedMode) {
    account.innerHTML = `
      <details id="account-menu">
        <summary aria-label="Cuenta de ${escape(nameOf(state.player))}">
          ${avatar(state.player)} <span class="profile-name">${escape(nameOf(state.player))}</span> ${icon('down')}
        </summary>
        <div class="account-menu">
          <button class="account-item" type="button" data-sign-out>Cerrar sesión</button>
        </div>
      </details><button class="button button-icon theme-button" type="button" id="theme-button" data-theme-toggle></button>`;
    updateThemeButton();
    return;
  }
  const roster = leagueMonth(state, state.clock.day.slice(0, 7)).groups.flat();
  const options = roster.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
  account.innerHTML = `
    <span class="prototype-label">Modo de prueba</span>
    <details id="account-menu">
      <summary aria-label="Cambiar perfil de prueba, actual: ${escape(nameOf(state.player))}">
        ${avatar(state.player)} <span class="profile-name">${escape(nameOf(state.player))}</span> ${icon('down')}
      </summary>
      <div class="account-menu">
        <p>Elige un perfil de prueba para ver la liga y registrar resultados como ese jugador.</p>
        <div class="account-list">
          ${options.map((id) => `<button class="account-item" type="button" data-profile="${id}"
          aria-current="${id === state.player}">${escape(nameOf(id))}${id === state.player ? icon('check') : ''}</button>`).join('')}
        </div>
      </div>
    </details>
    <button class="button button-icon theme-button" type="button" id="theme-button" data-theme-toggle></button>`;
  updateThemeButton();
}

function updateThemeButton() {
  const nextIsLight = document.documentElement.dataset.theme !== 'light';
  const button = document.getElementById('theme-button');
  const label = nextIsLight ? 'Activar modo claro' : 'Activar modo oscuro';
  if (!button) return;
  button.setAttribute('aria-label', label);
  button.title = label;
  document.querySelector('meta[name="theme-color"]').content = nextIsLight ? '#101310' : '#f2f6ef';
  button.innerHTML = nextIsLight ? '<span aria-hidden="true">☀️</span>' : '<span aria-hidden="true">🌙</span>';
}

function renderNav() {
  navigation.hidden = false;
  const items = connectedMode && !state.admin ? navItems.filter(([id]) => id !== 'admin') : navItems;
  navigation.innerHTML = items.map(([id, label, symbol]) =>
    `<a href="#${id}"${current === id ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span></a>`).join('');
}

function playerLink(id, name = nameOf(id)) {
  const mine = id === state.player;
  const standingsView = current === 'mes' || current === 'hoy';
  const nameClass = mine ? (standingsView ? ' class="session-highlight"' : ' class="session-name"') : '';
  return `<button class="player-link" type="button" data-evolve="${id}">${avatar(id)}<span${nameClass}>${escape(name)}</span>${mine && !standingsView ? '<span class="you">Tú</span>' : ''}</button>`;
}

function calendarControls(kind, previousDisabled, nextDisabled) {
  const compact = kind !== 'evolution';
  const arrowClass = compact ? 'button' : 'button button-icon';
  return `<div class="calendar-controls${compact ? ' compact-period-controls' : ''}" aria-label="Navegación por ${kind === 'day' ? 'días' : 'meses'}">
    <button class="${arrowClass}" type="button" data-period="${kind}" data-step="-1" aria-label="${kind === 'day' ? 'Día anterior' : 'Mes anterior'}" ${previousDisabled ? 'disabled' : ''}>${compact ? '<span aria-hidden="true">◀</span> Anterior' : icon('left')}</button>
    <button class="button" type="button" data-period="${kind}" data-step="0">${kind === 'day' ? 'Hoy' : kind === 'medal' ? 'Último' : 'Actual'}</button>
    <button class="${arrowClass}" type="button" data-period="${kind}" data-step="1" aria-label="${kind === 'day' ? 'Día siguiente' : 'Mes siguiente'}" ${nextDisabled ? 'disabled' : ''}>${compact ? 'Siguiente <span aria-hidden="true">▶</span>' : icon('right')}</button>
  </div>`;
}

function periodHeader(label, kind, previousDisabled, nextDisabled, placement = '') {
  return `<header class="month-header">
    <div class="month-title"><h1>${label}</h1>${placement}</div>
    ${calendarControls(kind, previousDisabled, nextDisabled)}
  </header>`;
}

function tiles(word) {
  return `<div class="tiles" ${word ? 'aria-label="Palabra: ' + word + '"' : 'aria-label="Palabra por publicar"'}>${Array.from(word || '·····', (char) =>
    '<span class="tile' + (word ? '' : ' tile-empty') + '" aria-hidden="true">' + char + '</span>').join('')}</div>`;
}

function pasteCard(day, membership) {
  if (!membership || !openRound(day, state.clock)) {
    const reason = membership ? 'Puedes registrar tu partida desde las 06:00, hora de Galicia.'
      : connectedMode ? 'Tu cuenta no está inscrita para esta jornada.' : 'Elige un perfil de jugador inscrito.';
    return '<p class="panel today-status muted">' + reason + '</p>';
  }
  return `<section class="paste-card">
    <button class="button button-primary paste-result-button" type="button" data-paste-result
      aria-expanded="false" aria-controls="result-form"><span aria-hidden="true">📋</span> Pegar resultado</button>
    <form class="panel paste-form" id="result-form" data-day="${day}" hidden>
      <div data-result-editor>
        <label for="result-input" class="field-label">Pega aquí tu resultado oficial</label>
        <textarea id="result-input" name="result" placeholder="La palabra del día #${gameNumber(day)} 4/6" maxlength="2000" required aria-describedby="result-error"></textarea>
        <div class="form-actions">
          ${connectedMode ? '' : '<button class="button button-text" type="button" data-sample>Usar un ejemplo</button>'}
          <button class="button button-primary" type="submit">Aceptar</button>
        </div>
      </div>
      <div class="paste-review" data-result-confirmation hidden>
        <div><span class="field-label">Resultado detectado</span><strong id="detected-result"></strong></div>
        <button class="button button-primary" type="submit" data-save-result>Guardar resultado</button>
      </div>
      <p class="form-error" id="result-error" role="alert" hidden></p>
      <button class="button button-text" type="button" data-cancel-result>Cerrar</button>
    </form>
  </section>`;
}

function personalResult(attempt, position, group, today) {
  const label = today ? 'Tú:' : 'Tu resultado';
  const score = attempt ? '<strong class="personal-attempt">' + attempt + '/6</strong>' : '<span class="muted">Sin resultado</span>';
  const placement = position == null ? '' : personalPlacement(position, group);
  return `<section class="panel personal-result" aria-label="${attempt ? 'Resultado registrado' : label}">
    <h2>${label}</h2>${score}${placement}</section>`;
}

function personalPlacement(position, group) {
  const label = position == null ? 'Grupo ' + group + ', sin puesto todavía' : 'Puesto general ' + position + ' en el grupo ' + group;
  return `<span class="personal-position" aria-label="${label}">${position == null ? '—' : position + 'º'}/G${group}</span>`;
}

function wordCard(day) {
  const word = readWord(state, day);
  return `<aside class="panel card word-card" aria-labelledby="word-title">
    <div class="card-top"><div class="card-title">${icon('grid')}<h2 id="word-title">Palabra</h2></div></div>
    <div class="word-focus">${tiles(word)}
      ${word ? '' : '<p>Palabra sin publicar para esta jornada.</p>'}
    </div>
  </aside>`;
}

const medalSymbols = ['🥇', '🥈', '🥉'];
const zoneLabels = {
  up: ['↑', 'Ascenso'], down: ['↓', 'Descenso'], stay: ['=', 'Permanece'], leaving: ['–', 'Baja']
};

function zoneBadge(zone, medal) {
  if (!zone) return '<span class="muted">—</span>';
  const [symbol, title] = zone === 'medal' ? [medalSymbols[medal], MEDALS[medal]] : zoneLabels[zone];
  return `<span class="zone-badge" data-zone="${zone}" title="${title}" aria-label="${title}">${symbol}</span>`;
}

function monthlyZones(data, month, day = monthEnd(month)) {
  const closed = day === monthEnd(month) && day < state.clock.day;
  const leaving = closed ? data.departures : departingPlayers(state, month);
  const changes = closed ? data.movements : closeMonth(data.ranked, leaving).movements;
  const byId = new Map(changes.map(({ id, from, to }) => [id, to < from ? 'up' : 'down']));
  const podium = data.ranked[0].slice(0, 3).map(({ id }) => id);
  return new Map(data.ranked.flat().map((row) => {
    const medal = podium.indexOf(row.id);
    const zone = row.position == null ? null : medal >= 0 ? 'medal' :
      leaving.includes(row.id) ? 'leaving' : byId.get(row.id) ?? 'stay';
    return [row.id, { zone, medal }];
  }));
}

function tableRows(rows, group, day, previous, zones) {
  const daily = Boolean(day);
  const visible = daily && canSeeRound(state, day);
  return rows.map((row) => {
    const player = row.id;
    const marker = zones?.get(player);
    const mine = player === state.player;
    let specificCells;
    if (daily) {
      const result = (visible || mine) ? readResult(state, player, day) : null;
      const before = previous?.ranked[group - 1]?.find((item) => item.id === player);
      const comparable = before?.overallPosition != null && row.overallPosition != null;
      const change = comparable ? before.overallPosition - row.overallPosition : 0;
      const resultText = !visible && !mine ? '<span class="result-hidden" aria-label="Oculto">' + icon('lock') + '</span>' :
        result ? '<span class="result-cell ' + (result === 'X' ? 'fail' : '') + '">' + result + '/6</span>' : '<span class="muted" aria-label="Sin partida">--</span>';
      const changeText = change ? `<span class="movement ${change > 0 ? 'gain' : 'loss'}" aria-label="${change > 0 ? 'Sube' : 'Baja'} ${Math.abs(change)} puestos">${icon(change > 0 ? 'up' : 'down')}${Math.abs(change)}</span>` :
        '<span class="muted" aria-label="' + (comparable ? 'Sin cambios' : 'Sin comparación de puestos') + '">–</span>';
      specificCells = '<td>' + resultText + '</td><td class="points">' + averageLabel(row.average) + '</td><td>' + changeText + '</td>';
    } else {
      specificCells = '<td>' + (row.played ?? '—') + '</td><td>' + (row.absences ?? '—') + '</td><td class="points">' + averageLabel(row.average) + '</td>' +
        '<td>' + zoneBadge(marker?.zone, marker?.medal) + '</td>';
    }
    const zone = marker?.zone ? ' data-month-zone="' + marker.zone + '"' : '';
    const dailyBadge = daily && ['up', 'down', 'medal'].includes(marker?.zone) ? zoneBadge(marker.zone, marker.medal) : '';
    return `<tr class="${mine ? 'is-self' : ''}"${zone}><td class="pos">${row.overallPosition ?? '—'}${dailyBadge}</td><td>${playerLink(player, daily ? nameOf(player) : monthlyNameOf(player))}</td>${specificCells}</tr>`;
  }).join('');
}

function groupTable(rows, group, day, previous, zones, title) {
  const fields = day ? '<th scope="col">Partida</th><th scope="col" aria-label="Media del mes">Media</th><th scope="col" aria-label="Variación frente a ayer">Var.</th>' :
    '<th scope="col">Jugadas</th><th scope="col">Faltas</th><th scope="col">Media</th><th scope="col">Zona</th>';
  const counts = day ? '<col class="col-count">' : '<col class="col-count" span="2">';
  return `<table class="compact-table standings-table ${day ? 'daily-table' : 'monthly-table'}" aria-label="${title}">
    <colgroup><col class="col-place"><col>${counts}<col class="col-avg"><col class="col-zone"></colgroup>
    <thead><tr><th scope="col" aria-label="Posición">#</th><th scope="col">Jugador</th>${fields}</tr></thead>
    <tbody>${tableRows(rows, group, day, previous, zones)}</tbody>
  </table>`;
}

function historicalGroups(month, rows, medals) {
  const firstGroupSize = month < '2025-01' ? 8 : 9;
  const lastPositions = [firstGroupSize, firstGroupSize + 10, firstGroupSize + 20, Infinity];
  const ranked = lastPositions.map(() => []);
  const zones = new Map(medals.map(({ id, medalIndex }) => [id, { zone: 'medal', medal: medalIndex }]));
  for (const row of rows) {
    const position = row.overallPosition;
    if (position == null) continue;
    const groupIndex = lastPositions.findIndex((last) => position <= last);
    ranked[groupIndex].push(row);
    if (zones.has(row.id)) continue;
    const previousEnd = lastPositions[groupIndex - 1] ?? 0;
    const zone = groupIndex > 0 && position <= previousEnd + 3 ? 'up'
      : position > lastPositions[groupIndex] - 3 ? 'down' : 'stay';
    zones.set(row.id, { zone });
  }
  return { ranked, zones };
}

function standings(data, day = null, previous = null, zones = null) {
  const scope = day ? 'hoy' : 'mes';
  const expanded = accordions.get(scope) ?? new Set([1, 2, 3, 4]);
  accordions.set(scope, expanded);
  return `<div class="group-stack">${data.ranked.map((rows, index) => {
    const group = index + 1;
    const title = 'Clasificación del grupo ' + group;
    const content = rows.length
      ? '<div class="table-scroll">' + groupTable(rows, group, day, previous, zones, title) + '</div>'
      : '<p class="empty">Sin jugadores en este grupo.</p>';
    return `<details class="panel group-card" data-group-details="${group}" ${expanded.has(group) ? 'open' : ''}>
      <summary class="standings-group-heading" data-group="${group}"><span class="group-name">Grupo ${group}</span>${icon('down')}</summary>
      ${content}
    </details>`;
  }).join('')}</div>`;
}

function liveMonthlyGroups(data, month) {
  const currentMonth = state.clock.day.slice(0, 7);
  const started = month < currentMonth || data.ranked.some((group) => group.some((row) => row.played > 0));
  if (started) return { ranked: data.ranked, zones: monthlyZones(data, month) };

  const ranked = data.ranked.map((group) => group
    .map((row) => ({ ...row, overallPosition: null, average: null }))
    .sort((a, b) => monthlyNameOf(a.id).localeCompare(monthlyNameOf(b.id), 'es')));
  return { ranked };
}

function todayView() {
  const day = selectedDay;
  const month = day.slice(0, 7);
  const today = day === state.clock.day;
  const data = leagueMonth(state, month, day);
  const previousDay = dateShift(day, -1);
  const previous = month === previousDay.slice(0, 7) ? leagueMonth(state, month, previousDay) : null;
  const see = canSeeRound(state, day);
  const group = groupNumber(data.groups, state.player);
  const attempt = readResult(state, state.player, day);
  const ownPosition = today && attempt && see
    ? data.ranked[group - 1]?.find(({ id }) => id === state.player)?.overallPosition
    : null;
  const personal = today && !attempt ? pasteCard(day, group) : personalResult(attempt, ownPosition, group, today);
  const zones = see ? monthlyZones(data, month, day) : null;
  return `<div class="today-entry">${personal}${today ? '' : wordCard(day)}</div>
    <div class="today-period">${calendarControls('day', day === firstMonth(state) + '-01', today)}</div>
    <section class="today-ranking" aria-labelledby="day-ranking">
      <header class="today-ranking-heading">
        <h1 id="day-ranking">Clasificación</h1>
        <span aria-label="Partida ${gameNumber(day)}">#${gameNumber(day)}</span>
        <time datetime="${day}">${dateDisplay(day)}</time>
      </header>
      ${!see ? '<p class="notice">' + icon('lock') + 'Registra tu resultado para ver los de los demás.</p>' : ''}
      ${standings(data, day, previous, zones)}
    </section>`;
}

function movementList(data) {
  const columns = [
    { name: 'Ascensos', symbol: 'up', css: 'gain', step: -1, origins: [1, 2, 3] },
    { name: 'Descensos', symbol: 'down', css: 'loss', step: 1, origins: [0, 1, 2] }
  ];
  return `<section class="section" aria-labelledby="group-changes">
    <div class="section-head"><div><h2 id="group-changes">Cambios para el próximo mes</h2>
    <p>Se aplicaron al empezar ${monthLabel(monthShift(selectedMonth, 1))}.</p></div></div>
    ${data.departures.length ? `<p class="notice">${icon('info')} Baja de ${data.departures.map((id) => escape(nameOf(id))).join(', ')} al cierre. Las vacantes generan ascensos adicionales.</p>` : ''}
    ${data.boundaryTies.length ? `<p class="notice">${icon('info')} Empate completo en un límite de adjudicación. El prototipo usa el orden alfabético para asignar esas plazas o medallas.</p>` : ''}
    <div class="movement-grid">${columns.map(({ name, symbol, css, step, origins }) => {
      const routes = origins.map((from) => {
        const to = from + step;
        const rows = data.movements.filter((move) => move.from === from && move.to === to);
        if (!rows.length) return '';
        return `<section class="movement-route">
          <h4>${tag(from + 1)} <span>a</span> ${tag(to + 1)}</h4>
          <ul class="compact-list">${rows.map(({ id, vacancy }) =>
            `<li>${playerLink(id)}${vacancy ? '<span class="pill">Vacante</span>' : ''}</li>`).join('')}</ul>
        </section>`;
      }).join('');
      return `<article class="panel card"><h3><span class="${css}">${icon(symbol)}</span> ${name}</h3>
        ${routes || '<p class="muted">Sin movimientos.</p>'}
      </article>`;
    }).join('')}</div>
  </section>`;
}

function categoryValues(row) {
  return row.categories ? [...resultColumns.map((category) => row.categories[category]), row.played, row.absences] : null;
}

function categoryTable(data, end) {
  const totals = new Map();
  for (let month = firstMonthlyRecord(state); month <= end; month = monthShift(month, 1)) {
    for (const row of monthlyRecord(state, month).ranked.flat()) {
      const values = categoryValues(row);
      if (!values) continue;
      const history = totals.get(row.id);
      totals.set(row.id, history ? history.map((value, index) => value + values[index]) : values);
    }
  }
  const rows = data.ranked.flat();
  const maximums = (values) => [0, 1, 2].map((index) => Math.max(0, ...values.filter(Boolean).map((counts) => counts[index])));
  const historicalBest = maximums(rows.map((row) => totals.get(row.id)));
  const monthlyBest = maximums(rows.map(categoryValues));
  const headings = [...resultColumns, 'Jug.', 'Faltas'];
  const monthName = capitalize(monthLabel(end));
  const heads = (periodStart = false) => headings.map((label, index) =>
    `<th scope="col"${index === 8 ? ' class="category-absence"' : periodStart && index === 0 ? ' class="period-start"' : ''}${index === 7 ? ' aria-label="Jugadas"' : ''}>${label}</th>`).join('');
  const cells = (values, best, periodStart = false) => (values ?? Array(9).fill(null)).map((value, index) => {
    const highlight = value > 0 && value === best[index];
    const content = highlight ? '<mark class="category-best" title="Mejor valor">' + value + '</mark>' : value || '—';
    const css = index === 8 ? 'category-absence' : periodStart && index === 0 ? 'period-start' : '';
    return `<td${css ? ' class="' + css + '"' : ''}>${content}</td>`;
  }).join('');
  const monthlyCols = '<col span="7" class="category-month-value"><col class="category-month-games"><col class="category-month-misses">';
  const historicalCols = '<col span="7"><col class="category-history-games"><col class="category-history-misses">';
  return `<details class="section panel group-card" id="categories" ${accordions.get('categories') ? 'open' : ''}>
    <summary><h3>Resultados por categoría</h3>${icon('down')}</summary>
    <p class="table-hint">El histórico acumula hasta el mes seleccionado.</p>
    <div class="category-scroll table-scroll" tabindex="0" role="region" aria-label="Desplazar resultados por categoría">
      <table class="category-table" aria-label="Resultados por categoría: mes e histórico">
        <colgroup><col class="category-name"></colgroup><colgroup>${monthlyCols}</colgroup><colgroup>${historicalCols}</colgroup>
        <thead><tr><th class="category-player category-name-cell" scope="col" rowspan="2">Jugador</th><th scope="colgroup" colspan="9">${monthName}</th>
          <th scope="colgroup" colspan="9" class="period-start">Histórico total</th></tr><tr>${heads()}${heads(true)}</tr></thead>
        ${data.ranked.map((players, group) => `<tbody data-group="${group + 1}">
          ${data.archived ? '' : `<tr class="category-group"><th scope="rowgroup" class="category-player category-name-cell">Grupo ${group + 1}</th><td colspan="18"></td></tr>`}
          ${players.map((row) => `<tr${row.id === state.player ? ' class="is-self"' : ''}><th class="category-player category-name-cell" scope="row">${playerLink(row.id, monthlyNameOf(row.id))}</th>
            ${cells(categoryValues(row), monthlyBest)}${cells(totals.get(row.id), historicalBest, true)}</tr>`).join('')}
        </tbody>`).join('')}
      </table>
    </div>
  </details>`;
}

function monthView() {
  const month = selectedMonth;
  const currentMonth = state.clock.day.slice(0, 7);
  const closed = month < currentMonth;
  const data = monthlyRecord(state, month);
  const groups = data.archived ? historicalGroups(month, data.ranked.flat(), data.medals) : liveMonthlyGroups(data, month);
  const groupIndex = groups.ranked.findIndex((rows) => rows.some(({ id }) => id === state.player));
  const own = groups.ranked[groupIndex]?.find(({ id }) => id === state.player);
  const placement = own ? personalPlacement(own.overallPosition, groupIndex + 1) : '';
  return `${periodHeader(capitalize(monthLabel(month)), 'month', month === firstMonthlyRecord(state), !closed, placement)}
    ${standings(groups, null, null, groups.zones)}
    ${categoryTable(data, month)}
    ${closed && !data.archived ? movementList(data) : ''}
    <details class="section panel info"><summary>Cómo se calcula la clasificación</summary>
      <p>La media es la suma de los intentos dividida entre las partidas jugadas más las faltas. Cada acierto cuenta por sus intentos, de 1 a 6. Un X/6 y una falta valen 7. El X/6 cuenta como partida jugada y la falta se cuenta al cerrar el día, desde el día 1 del mes.</p>
      <div class="calculation-example">
        <strong>Ejemplo por frecuencias</strong>
        <p>1/6 = 0 · 2/6 = 1 · 3/6 = 2 · 4/6 = 1 · 5/6 = 1 · 6/6 = 1 · X/6 = 1 · Faltas = 1</p>
        <p>(1 × 0 + 2 × 1 + 3 × 2 + 4 × 1 + 5 × 1 + 6 × 1 + 7 × (1 + 1)) ÷ (7 partidas + 1 falta) = 37/8 = 4,625 ≈ <strong>4,63</strong>.</p>
      </div>
      <p>La clasificación se ordena de menor a mayor media. Los empates comparten puesto durante el mes. Al cierre se aplican, por orden, menos faltas y más resultados de 1/6, 2/6, 3/6, 4/6, 5/6 y 6/6.</p>
      <p>Ascienden los tres primeros de los grupos 2, 3 y 4. Descienden los tres últimos de los grupos 1, 2 y 3. Si queda una vacante, asciende el siguiente mejor del grupo inferior.</p>
    </details>`;
}

function medalPodium(medals) {
  const byPlace = new Map(medals.map((row, index) => [row.medalIndex ?? index, row]));
  return `<div class="medal-podium">${[1, 0, 2].map((index) => {
    const row = byPlace.get(index);
    return `<div class="podium-place" data-place="${index + 1}">
      <div class="podium-winner">
        <span class="podium-medal" role="img" aria-label="${MEDALS[index]}">${medalSymbols[index]}</span>
        ${row ? playerLink(row.id) + '<span class="podium-average">' + averageLabel(row.average) + '</span>' : '<span aria-label="Sin medalla registrada">—</span>'}
      </div>
      <div class="podium-step" aria-label="Puesto ${index + 1}">${index + 1}º</div>
    </div>`;
  }).join('')}</div>`;
}

function medalView() {
  const lastClosed = monthShift(state.clock.day.slice(0, 7), -1);
  const available = lastClosed >= firstMonthlyRecord(state);
  const data = available ? monthlyRecord(state, medalMonth) : null;
  const totals = new Map();
  if (available) {
    for (let month = firstMonthlyRecord(state); month <= lastClosed; month = monthShift(month, 1)) {
      monthlyRecord(state, month).medals.forEach(({ id, medalIndex }, index) => {
        if (!totals.has(id)) totals.set(id, [0, 0, 0]);
        totals.get(id)[medalIndex ?? index]++;
      });
    }
  }
  const ranking = [...totals].sort(([aId, a], [bId, b]) =>
    b[0] - a[0] || b[1] - a[1] || b[2] - a[2] || nameOf(aId).localeCompare(nameOf(bId), 'es'));
  const heading = available ? 'h2' : 'h1';
  return `${available ? periodHeader(capitalize(monthLabel(medalMonth)), 'medal', medalMonth === firstMonthlyRecord(state), medalMonth === lastClosed) : ''}
    <section class="medal-overview" aria-labelledby="medal-title">
      <div class="section-head"><${heading} id="medal-title">Medallas</${heading}></div>
      ${data?.archived && data.medals.length < 3 ? '<p class="notice">El archivo no recoge todos los puestos del podio de este mes.</p>' : ''}
      ${data ? medalPodium(data.medals) : '<p class="panel empty">Todavía no hay meses cerrados.</p>'}
    </section>
    ${ranking.length ? `<section class="section" aria-labelledby="medal-ranking">
      <div class="section-head"><h2 id="medal-ranking">Medallero histórico</h2></div>
      <div class="panel table-scroll"><table class="compact-table medal-table"><thead><tr><th scope="col" aria-label="Posición">#</th><th scope="col">Jugador</th><th scope="col">Oro</th><th scope="col">Plata</th><th scope="col">Bronce</th><th scope="col">Total</th></tr></thead>
      <tbody>${ranking.map(([id, counts], index) => `<tr><td>${index + 1}</td><td>${playerLink(id)}</td>${counts.map((count) => '<td>' + count + '</td>').join('')}<td class="medal-total">${counts.reduce((sum, count) => sum + count, 0)}</td></tr>`).join('')}</tbody></table></div>
    </section>` : ''}`;
}

function playerColor(id) {
  const index = [...selectedPlayers].indexOf(id);
  return index >= 0 ? 'var(--series-' + (index % colors.length) + ', ' + colors[index % colors.length] + ')' : 'var(--muted)';
}

function shortMonthLabel(month) {
  const short = shortMonths.format(new Date(month + '-01')).replace('.', '');
  return short + ' ' + month.slice(2, 4);
}

function chartView(months, series, now, groupSizes, overallMax) {
  if (!series.length) return '<p class="empty">Selecciona al menos un jugador para ver su evolución.</p>';
  const width = Math.max(650, months.length * 54 + 78);
  const height = 455;
  const left = 54;
  const right = 30;
  const top = 14;
  const bottom = 37;
  const laneHeight = (height - top - bottom) / groupSizes.length;
  const x = (index) => months.length === 1 ? (left + width - right) / 2 : left + 10 + index * (width - left - right - 20) / (months.length - 1);
  const y = ({ group, position, overallPosition }) => overallMax
    ? top + 8 + (overallPosition - 1) * (height - top - bottom - 16) / (overallMax - 1)
    : top + (group - 1) * laneHeight + 17 + (position - 1) * (laneHeight - 34) / (groupSizes[group - 1] - 1);
  const ticks = overallMax ? [1, ...Array.from({ length: Math.floor(overallMax / 10) }, (_, index) => 10 * (index + 1))] : [];
  const currentIndex = months.indexOf(now);
  const traces = series.map(({ id, points }) => {
    const color = playerColor(id);
    const segments = points.map((point, index) =>
      point && points[index - 1] ? `<line x1="${x(index - 1)}" y1="${y(points[index - 1])}" x2="${x(index)}" y2="${y(point)}" style="stroke:${color}" stroke-width="2.3" ${index === currentIndex ? 'stroke-dasharray="5 4"' : ''}/>` : '').join('');
    const markers = points.map((point, index) => point ?
      `<circle class="chart-point" data-group="${point.group}" cx="${x(index)}" cy="${y(point)}" r="4.3" style="stroke:${color}" stroke-width="1.4"><title>${escape(nameOf(id))} · ${monthLabel(months[index])}${point.group ? ' · G' + point.group : ''} · ${point.overallPosition}º general</title></circle>` : '').join('');
    return segments + markers;
  }).join('');
  return `<div class="chart-shell" tabindex="0" aria-label="Desplazar gráfica de grupos">
    <svg class="chart" style="min-width:${width}px" viewBox="0 0 ${width} ${height}" role="img" aria-label="${overallMax ? 'Evolución del puesto general por mes.' : 'Evolución de G1 a G4. El eje indica el puesto dentro de cada grupo.'}">
      ${overallMax ? ticks.map((rank) => {
        const line = y({ overallPosition: rank });
        return `<line class="archive-gridline" x1="${left}" y1="${line}" x2="${width - right}" y2="${line}"/>
          <text x="${left - 8}" y="${line + 4}" text-anchor="end">${rank}º</text>`;
      }).join('') : groupSizes.map((size, index) => {
        const group = index + 1;
        const laneTop = top + index * laneHeight;
        return `<g data-group="${group}">
          <rect class="chart-band" x="${left}" y="${laneTop + 1}" width="${width - left - right}" height="${laneHeight - 2}" rx="5"/>
          <text class="chart-group" x="${left - 20}" y="${laneTop + laneHeight / 2 + 4}" text-anchor="end">G${group}</text>
          <text x="${left - 5}" y="${y({ group, position: 1 }) + 4}" text-anchor="end">1º</text>
          <text x="${left - 5}" y="${y({ group, position: size }) + 4}" text-anchor="end">${size}º</text>
        </g>`;
      }).join('')}
      ${currentIndex < 0 ? '' : `<line class="provisional" x1="${x(currentIndex)}" y1="${top}" x2="${x(currentIndex)}" y2="${height - bottom}"/>`}
      ${traces}
      ${months.map((month, index) => `<text x="${x(index)}" y="${height - 13}" text-anchor="middle">${shortMonthLabel(month)}</text>`).join('')}
    </svg></div>
    <div class="legend">${series.map(({ id }) => `<span${id === state.player ? ' class="session-name"' : ''}><i style="--color:${playerColor(id)}"></i>${escape(nameOf(id))}</span>`).join('')}</div>`;
}

function evolutionTable(months, snapshots, now, currentOrder) {
  const historicalOrder = [...snapshots].reverse().flatMap((snapshot) => [...snapshot.keys()]);
  const present = new Set(historicalOrder);
  const ids = [...new Set([...currentOrder, ...historicalOrder])].filter((id) => present.has(id));
  return `<section class="section panel" aria-labelledby="history-heading">
    <div class="table-panel-heading"><h2 id="history-heading">Histórico de puestos</h2>
      <div class="group-legend" aria-label="Colores de los grupos">${GROUP_SIZES.map((_, index) => tag(index + 1)).join('')}</div></div>
    <div class="wide-scroll table-scroll" tabindex="0" aria-label="Desplazar histórico de puestos">
      <table class="wide-table history-table" aria-label="Puestos y grupos de cada jugador por mes">
        <thead><tr><th class="sticky-player" scope="col">Jugador</th>${months.map((month) =>
          `<th scope="col" title="${capitalize(monthLabel(month))}${month === now ? ' · Provisional' : ''}">${shortMonthLabel(month)}${month === now ? ' *' : ''}</th>`).join('')}</tr></thead>
        <tbody>${ids.map((id) => `<tr${state.player === id ? ' class="is-self"' : ''}><th class="sticky-player" scope="row">${playerLink(id)}</th>
          ${snapshots.map((snapshot) => {
            const point = snapshot.get(id);
            return point?.position == null ? '<td class="muted">—</td>' :
              `<td><span class="rank-chip" data-group="${point.group}" title="${point.group ? 'Grupo ' + point.group + ' · ' : ''}Puesto general ${point.overallPosition}"><strong>${point.overallPosition}º</strong></span></td>`;
          }).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>
    ${months.includes(now) ? '<p class="table-hint">* Posición provisional del mes en curso.</p>' : ''}
  </section>`;
}

function archiveSelection(monthly) {
  return [...new Set(monthly.filter(({ archived }) => archived).flatMap(({ ranked }) =>
    ranked[0].filter((row) => row.position != null).map((row) => row.id)))];
}

function evolutionMonths(end) {
  const first = firstMonthlyRecord(state);
  const start = evolutionRange === 'all' ? first : monthShift(end, 1 - Number(evolutionRange));
  const months = [];
  for (let month = start < first ? first : start; month <= end; month = monthShift(month, 1)) months.push(month);
  return months;
}

function evolutionView() {
  const now = state.clock.day.slice(0, 7);
  const currentMonth = leagueMonth(state, now);
  const groups = currentMonth.groups;
  const selectedGroup = filterGroup ?? (groupNumber(groups, state.player) || 1);
  const first = firstMonthlyRecord(state);
  const months = evolutionMonths(evolutionEnd);
  const monthly = months.map((month) => monthlyRecord(state, month));
  const snapshots = monthly.map(({ ranked, archived }) => new Map(ranked.flatMap((rows, index) =>
    rows.map((row) => [row.id, { group: archived ? null : index + 1, position: row.position, overallPosition: row.overallPosition }]))));
  const series = [...selectedPlayers].map((id) => ({
    id, points: snapshots.map((snapshot) => snapshot.get(id)?.position == null ? null : snapshot.get(id))
  }));
  const groupSizes = GROUP_SIZES.map((size, index) => Math.max(size, ...monthly.map(({ ranked }) => ranked[index]?.length ?? 0)));
  const overallMax = monthly.some(({ archived }) => archived)
    ? Math.max(10, ...snapshots.flatMap((snapshot) => [...snapshot.values()].map(({ overallPosition }) => overallPosition ?? 0)))
    : null;
  const group = selectedGroup === 'history' ? archiveSelection(monthly) : groups[selectedGroup - 1];
  const allSelected = group.length > 0 && group.every((id) => selectedPlayers.has(id));
  const filterIds = [...new Set([...group, ...selectedPlayers])];
  return `<header class="page-head head-split">
    <div><div class="context-line">${icon('chart')} Hasta ${monthLabel(evolutionEnd)}</div>
    <h1>Evolución</h1><p>El grupo y el puesto que ocupó cada jugador mes a mes. El mes en curso es provisional.</p></div>
    <div class="head-aside">${calendarControls('evolution', evolutionEnd === first, evolutionEnd === now)}</div></header>
    <section class="panel card" aria-labelledby="evolution-players">
      <div class="chart-options"><h2 id="evolution-players">Puestos por mes</h2>
      <div class="range" aria-label="Periodo de la gráfica y la tabla">${[['6', '6 meses'], ['12', '1 año'], ['all', 'Todo']].map(([value, label]) =>
        `<button class="button" type="button" aria-pressed="${evolutionRange === value}" data-range="${value}">${label}</button>`).join('')}</div></div>
      ${chartView(months, series, now, groupSizes, overallMax)}
      <div class="chart-player-options">
        <div class="chart-options"><h3>Jugadores de la gráfica</h3>
        <div class="actions">
          <label><span class="field-label">Mostrar jugadores</span><select class="field-input" id="filter-group">
          ${groups.map((_, index) => `<option value="${index + 1}" ${selectedGroup === index + 1 ? 'selected' : ''}>Grupo ${index + 1}</option>`).join('')}
          ${state.archive ? `<option value="history" ${selectedGroup === 'history' ? 'selected' : ''}>Histórico</option>` : ''}</select></label>
          <button class="button" type="button" data-select-group="${selectedGroup}" ${group.length ? '' : 'disabled'}>${allSelected ? 'Quitar este grupo' : 'Seleccionar grupo'}</button>
          <button class="button button-text" type="button" data-clear-players>Limpiar selección</button>
        </div></div>
        <div class="player-filters">${filterIds.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es')).map((id) =>
          `<button class="button button-small${id === state.player ? ' session-name' : ''}" type="button" data-player-filter="${id}" aria-pressed="${selectedPlayers.has(id)}"><span class="filter-dot" style="--color:${playerColor(id)}"></span>${escape(nameOf(id))}</button>`).join('')}</div>
      </div>
    </section>
    ${evolutionTable(months, snapshots, now, currentMonth.ranked.flat().map((row) => row.id))}`;
}

function adminRoster() {
  const day = state.clock.day;
  const { groups } = leagueMonth(state, day.slice(0, 7));
  const players = rosterPlayers(state).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return `<section class="section panel" aria-labelledby="roster-title">
    <div class="table-panel-heading"><div><h2 id="roster-title">Jugadores</h2>
      <p class="muted">Las altas empiezan en G4. Las bajas se hacen efectivas al cerrar el mes y conservan el histórico.</p></div></div>
    <form id="new-player-form" class="roster-form">
      <label><span class="field-label">Nombre del nuevo jugador</span>
        <input class="field-input" name="playerName" type="text" maxlength="60" required></label>
      <button class="button button-primary" type="submit">Crear jugador</button>
      <p class="form-error" role="alert" hidden></p>
    </form>
    <p class="form-error roster-error" id="roster-error" role="alert" hidden></p>
    <div class="table-scroll wide-scroll" tabindex="0" aria-label="Desplazar listado de jugadores">
      <table class="wide-table roster-table" aria-label="Jugadores activos e inactivos">
        <thead><tr><th class="sticky-player" scope="col">Jugador</th><th scope="col">Estado</th><th scope="col">Grupo</th>
          <th scope="col">Alta</th><th scope="col">Baja</th><th scope="col">Acción</th></tr></thead>
        <tbody>${players.map(({ id, joinedOn, leftOn }) => {
          const started = joinedOn <= day;
          const active = started && (!leftOn || leftOn >= day);
          const group = groupNumber(groups, id);
          const status = active ? leftOn ? 'Baja programada' : 'Activo' : started ? 'Inactivo' : 'Alta futura';
          const action = active ? `<button class="button button-small" type="button" data-departure="${id}" data-cancel="${Boolean(leftOn)}"
            aria-label="${leftOn ? 'Anular baja de' : 'Dar de baja a'} ${escape(nameOf(id))}">${leftOn ? 'Anular baja' : 'Dar de baja'}</button>` : '—';
          return `<tr${id === state.player ? ' class="is-self"' : ''}><th class="sticky-player" scope="row">${playerLink(id)}</th>
            <td><span class="pill ${active && !leftOn ? 'pill-live' : status === 'Inactivo' ? 'pill-inactive' : ''}">${status}</span></td><td>${group ? tag(group) : '—'}</td>
            <td>${dateDisplay(joinedOn)}</td><td>${leftOn ? dateDisplay(leftOn) : '—'}</td><td>${action}</td></tr>`;
        }).join('')}</tbody>
      </table>
    </div>
  </section>`;
}

function adminView() {
  const day = connectedMode ? state.clock.day : galiciaDay();
  const word = state.words[day];
  return `<header class="page-head">
    <div class="context-line">${icon('settings')} Acceso del propietario</div>
    <h1>Administración</h1><p>Gestiona los jugadores, registra la palabra de hoy${connectedMode ? '' : ' y cambia la fecha de prueba'}.</p></header>
    <div class="admin-grid">
      <section class="panel card" aria-labelledby="word-form-title">
        <div class="card-top"><div class="card-title">${icon('grid')}<h2 id="word-form-title">Palabra del día</h2></div><span class="pill">#${gameNumber(day)}</span></div>
        <p class="card-desc">${capitalize(dayLabel(day))}. La fecha es la real de Galicia. La palabra se publica al día siguiente.</p>
        <form id="word-form" data-day="${day}">
          <p class="field-label" id="word-instructions">Cinco letras, sin acentos ni espacios.</p>
          <div class="tiles">${Array.from({ length: 5 }, (_, index) => `<input type="text" class="tile letter-field" name="letter" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false"
            value="${escape(word?.[index] ?? '')}" placeholder="·" aria-label="Letra ${index + 1}" aria-describedby="word-instructions word-error">`).join('')}</div>
          <p class="form-error" id="word-error" role="alert" hidden></p>
          <div class="actions"><button class="button button-primary" type="submit">${icon('check')} Guardar palabra</button>
            ${word ? '<span class="pill">' + icon('lock') + 'Guardada · En espera</span>' : ''}</div>
        </form>
      </section>
      ${connectedMode ? '' : `<section class="panel card" aria-labelledby="clock-title">
        <div class="card-title"><span class="gain">${icon('clock')}</span><h2 id="clock-title">Fecha de prueba</h2></div>
        <p class="muted">Cambia el día de prueba para consultar la liga o simular altas, bajas y cierres de mes.</p>
        <form id="clock-form">
          <div class="fields"><label><span class="field-label">Fecha simulada</span>
            <input class="field-input" name="day" type="date" min="${FIRST_MONTH}-01" max="${LAST_DAY}" value="${state.clock.day}" required></label></div>
          <p class="form-error" role="alert" hidden></p>
          <button class="button" type="submit">Aplicar fecha</button>
        </form>
        <div class="actions admin-controls">
          <button class="button button-small" type="button" data-clock="next">Día siguiente</button>
          <button class="button button-small" type="button" data-clock="month">Mes siguiente</button>
          <button class="button button-small button-text" type="button" data-clock="default">Volver al día de ejemplo</button>
        </div>
      </section>`}
    </div>
    ${adminRoster()}`;
}

const views = { hoy: todayView, mes: monthView, evolucion: evolutionView, medallas: medalView, admin: adminView };

function ensureActiveProfile() {
  const roster = leagueMonth(state, state.clock.day.slice(0, 7)).groups.flat();
  if (!roster.includes(state.player) && roster.length) {
    state.player = roster.includes(DEFAULT_PLAYER) ? DEFAULT_PLAYER : roster[0];
    selectedPlayers = new Set([state.player]);
    filterGroup = null;
    accordions.delete('hoy');
  }
}

function navigationSnapshot() {
  return { view: current, selectedDay, selectedMonth, medalMonth, evolutionEnd,
    evolutionRange, selectedPlayers: [...selectedPlayers], filterGroup };
}

function rememberNavigation(method = 'replaceState', url = location.href) {
  history[method]({ wordleTaos: navigationSnapshot() }, '', url);
}

function restoreNavigation(entry, top = true) {
  if (!state || (location.hash === '#main' && top)) return;
  current = route();
  const saved = entry?.wordleTaos;
  if (saved?.view === current) {
    const today = state.clock.day;
    const month = today.slice(0, 7);
    const lastClosed = monthShift(month, -1);
    const first = firstMonthlyRecord(state);
    const boundedMonth = (value, latest) =>
      validDay(value + '-01', connectedMode) && value >= first && value <= latest ? value : latest;
    selectedDay = validDay(saved.selectedDay, connectedMode) && saved.selectedDay >= firstMonth(state) + '-01' && saved.selectedDay <= today ? saved.selectedDay : today;
    selectedMonth = boundedMonth(saved.selectedMonth, month);
    medalMonth = boundedMonth(saved.medalMonth, lastClosed);
    evolutionEnd = boundedMonth(saved.evolutionEnd, month);
    evolutionRange = ['6', '12', 'all'].includes(saved.evolutionRange) ? saved.evolutionRange : '6';
    selectedPlayers = new Set((saved.selectedPlayers ?? [state.player]).filter((id) => displayedPlayer(id)));
    filterGroup = [1, 2, 3, 4, 'history'].includes(saved.filterGroup) ? saved.filterGroup : null;
  }
  render({ top });
  if (top && current === 'hoy') void refreshSnapshot();
}

function render({ top = false, focus } = {}) {
  if (connectedMode && current === 'admin' && !state.admin) {
    current = 'hoy';
    rememberNavigation('replaceState', '#hoy');
  } else {
    rememberNavigation();
  }
  renderAccount();
  renderNav();
  main.innerHTML = views[current]();
  if (top) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    main.focus({ preventScroll: true });
  } else if (focus) {
    main.querySelector(focus)?.focus({ preventScroll: true });
  }
}

function jump(view, recordSameView = false) {
  if (current !== view || recordSameView) {
    current = view;
    rememberNavigation('pushState', '#' + view);
  }
  render({ top: true });
  if (current === 'hoy') void refreshSnapshot();
}

function changeClock(day) {
  if (!validDay(day)) throw new Error('Comprueba la fecha de prueba.');
  state.clock = { day, time: DEMO_TIME };
  invalidateHistory(state);
  ensureActiveProfile();
  selectedDay = day;
  selectedMonth = day.slice(0, 7);
  evolutionEnd = selectedMonth;
  medalMonth = monthShift(selectedMonth, -1);
  persist();
  render();
  message('Fecha de prueba actualizada.');
}

function adjustPeriod(kind, step) {
  const month = state.clock.day.slice(0, 7);
  const before = kind === 'day' ? selectedDay : kind === 'month' ? selectedMonth :
    kind === 'medal' ? medalMonth : evolutionEnd;
  if (kind === 'day') selectedDay = step ? dateShift(selectedDay, step) : state.clock.day;
  if (kind === 'month') selectedMonth = step ? monthShift(selectedMonth, step) : month;
  if (kind === 'medal') medalMonth = step ? monthShift(medalMonth, step) : monthShift(month, -1);
  if (kind === 'evolution') evolutionEnd = step ? monthShift(evolutionEnd, step) : month;
  const after = kind === 'day' ? selectedDay : kind === 'month' ? selectedMonth :
    kind === 'medal' ? medalMonth : evolutionEnd;
  if (after !== before) rememberNavigation('pushState', '#' + current);
  render({ focus: '[data-period="' + kind + '"][data-step="' + step + '"]:not(:disabled)' });
  if (kind === 'day' && selectedDay === state.clock.day) void refreshSnapshot();
}

document.addEventListener('click', async (event) => {
  const target = event.target.closest('button');
  const menu = document.getElementById('account-menu');
  if (menu?.open && !menu.contains(event.target)) menu.open = false;
  const link = event.target.closest('.brand, #navigation a');
  if (link && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (state) jump(link.hash.slice(1));
    return;
  }
  if (!target) return;
  if (target.hasAttribute('data-sign-out')) {
    if (working) return;
    working = true;
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) message('No se pudo cerrar la sesión. Inténtalo de nuevo.');
    } finally { working = false; }
    return;
  }
  if (target.hasAttribute('data-connect')) {
    if (!working) await startConnection();
    return;
  }
  const { profile, period, step, evolve, range, playerFilter, selectGroup, clock, departure } = target.dataset;
  if (profile) {
    state.player = profile;
    persist();
    accordions.delete('hoy');
    selectedPlayers = new Set([profile]);
    filterGroup = null;
    render();
    document.querySelector('#account-menu summary').focus({ preventScroll: true });
  } else if (period) {
    adjustPeriod(period, Number(step));
  } else if (target.hasAttribute('data-theme-toggle')) {
    const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_STORAGE, theme);
    updateThemeButton();
  } else if (target.hasAttribute('data-paste-result')) {
    if (!working) await openPasteForm(target);
  } else if (target.hasAttribute('data-cancel-result')) {
    if (!working) closePasteForm(target.form);
  } else if (target.hasAttribute('data-sample')) {
    const field = document.getElementById('result-input');
    field.value = sampleResult(selectedDay);
    field.focus();
    field.setSelectionRange(0, 0);
  } else if (evolve) {
    selectedPlayers = new Set([evolve]);
    const groups = leagueMonth(state, state.clock.day.slice(0, 7)).groups;
    const currentGroup = groupNumber(groups, evolve);
    filterGroup = currentGroup || (state.archive ? 'history' : 1);
    evolutionEnd = current === 'mes' ? selectedMonth : current === 'medallas' ? medalMonth : state.clock.day.slice(0, 7);
    jump('evolucion', true);
  } else if (range) {
    evolutionRange = range;
    render({ focus: '[data-range="' + range + '"]' });
  } else if (playerFilter) {
    if (selectedPlayers.has(playerFilter)) selectedPlayers.delete(playerFilter);
    else selectedPlayers.add(playerFilter);
    render({ focus: '[data-player-filter="' + playerFilter + '"]' });
  } else if (selectGroup) {
    const groups = leagueMonth(state, state.clock.day.slice(0, 7)).groups;
    const ids = selectGroup === 'history'
      ? archiveSelection(evolutionMonths(evolutionEnd).map((month) => monthlyRecord(state, month)))
      : groups[Number(selectGroup) - 1];
    if (ids.every((id) => selectedPlayers.has(id))) ids.forEach((id) => selectedPlayers.delete(id));
    else ids.forEach((id) => selectedPlayers.add(id));
    render({ focus: '[data-select-group="' + selectGroup + '"]' });
  } else if (target.hasAttribute('data-clear-players')) {
    selectedPlayers.clear();
    render({ focus: '[data-clear-players]' });
  } else if (departure && current === 'admin') {
    if (working) return;
    target.disabled = true;
    working = true;
    try {
      const cancel = target.dataset.cancel === 'true';
      let date;
      if (connectedMode) {
        const updated = await queryLeague(supabase, 'change_departure', { p_player_id: departure, p_cancel: cancel });
        replaceSnapshot(updated);
        date = playerById(state, departure).leftOn;
      } else {
        date = changeDeparture(state, departure, cancel);
        persist();
      }
      render({ focus: '[data-departure="' + departure + '"]' });
      message(date ? 'Baja programada para el ' + dateDisplay(date) + '.' : 'Baja anulada.');
    } catch (error) {
      const field = document.getElementById('roster-error');
      if (field) {
        field.textContent = error.message;
        field.hidden = false;
      }
    } finally {
      target.disabled = false;
      working = false;
    }
  } else if (clock && current === 'admin' && !connectedMode) {
    const day = clock === 'next' ? dateShift(state.clock.day, 1) :
      clock === 'month' ? monthShift(state.clock.day.slice(0, 7), 1) + '-01' : DEMO_DAY;
    try { changeClock(day); }
    catch (error) { issue(document.getElementById('clock-form'), error); }
  }
});

main.addEventListener('change', (event) => {
  if (event.target.id === 'filter-group') {
    filterGroup = event.target.value === 'history' ? 'history' : Number(event.target.value);
    render({ focus: '#filter-group' });
  }
});

main.addEventListener('toggle', (event) => {
  if (!event.target.isConnected) return;
  if (event.target.id === 'categories') accordions.set('categories', event.target.open);
  const group = Number(event.target.dataset.groupDetails);
  if (!group) return;
  const expanded = accordions.get(current);
  if (event.target.open) expanded?.add(group);
  else expanded?.delete(group);
}, true);

function fillLetters(input, value) {
  const fields = [...input.form.querySelectorAll('input[name="letter"]')];
  const upper = value.toLocaleUpperCase('es');
  const start = upper.length === 5 ? 0 : fields.indexOf(input);
  if (!/^[A-ZÑ]{1,5}$/u.test(upper) || value.length !== upper.length || upper.length + start > fields.length) {
    input.value = '';
    issue(input.form, new Error('Usa solo letras de la A a la Z o Ñ, sin acentos ni espacios.'));
    return;
  }
  [...upper].forEach((letter, index) => { fields[start + index].value = letter; });
  input.form.querySelector('.form-error').hidden = true;
  const next = fields[Math.min(start + upper.length, fields.length - 1)];
  if (next !== input) {
    next.focus();
    next.select();
  }
}

main.addEventListener('input', (event) => {
  if (event.target.name === 'letter' && event.target.value && !event.isComposing) {
    fillLetters(event.target, event.target.value);
  }
});

function confirmPastedResult(form) {
  const field = form.elements.result;
  try {
    const attempt = parseResult(field.value, form.dataset.day);
    form.querySelector('#detected-result').textContent = attempt + '/6';
    form.querySelector('[data-result-editor]').hidden = true;
    form.querySelector('[data-result-confirmation]').hidden = false;
    form.querySelector('.form-error').hidden = true;
    form.dataset.stage = 'confirm';
    form.querySelector('[data-save-result]').focus();
  } catch (error) {
    issue(form, error);
    field.focus();
  }
}

function closePasteForm(form) {
  const trigger = main.querySelector('[data-paste-result]');
  form.reset();
  delete form.dataset.stage;
  form.querySelector('[data-result-editor]').hidden = false;
  form.querySelector('[data-result-confirmation]').hidden = true;
  form.querySelector('.form-error').hidden = true;
  form.hidden = true;
  trigger.setAttribute('aria-expanded', 'false');
  trigger.focus();
}

async function openPasteForm(trigger) {
  const form = document.getElementById('result-form');
  if (!form.hidden) {
    closePasteForm(form);
    return;
  }
  const field = form.elements.result;
  form.hidden = false;
  trigger.setAttribute('aria-expanded', 'true');
  field.focus();
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!connectedMode || ios || !navigator.clipboard?.readText) return;
  try {
    const text = await navigator.clipboard.readText();
    if (!form.isConnected || form.hidden || field.value || !/^\s*la\s+palabra\s+del\s+d[ií]a\b/iu.test(text)) return;
    field.value = text.slice(0, field.maxLength);
    confirmPastedResult(form);
  } catch {
    // The open text field still accepts a manual paste when access is denied.
  }
}

main.addEventListener('paste', (event) => {
  if (event.target.id === 'result-input' && event.clipboardData) {
    event.preventDefault();
    event.target.value = event.clipboardData.getData('text').slice(0, event.target.maxLength);
    confirmPastedResult(event.target.form);
  }
  if (event.target.name === 'letter') {
    event.preventDefault();
    fillLetters(event.target, event.clipboardData.getData('text'));
  }
});

main.addEventListener('keydown', (event) => {
  if (event.target.name === 'letter' && event.key === 'Backspace' && !event.target.value) {
    const previous = event.target.previousElementSibling;
    previous?.focus();
    previous?.select();
  }
});

main.addEventListener('focusin', (event) => {
  if (event.target.name === 'letter') event.target.select();
});

main.addEventListener('submit', async (event) => {
  const form = event.target;
  event.preventDefault();
  if (working) return;
  if (form.id === 'result-form' && form.dataset.stage !== 'confirm') {
    confirmPastedResult(form);
    return;
  }
  working = true;
  const submit = form.querySelector(form.id === 'result-form' ? '[data-save-result]' : 'button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    if (form.id === 'login-form' || form.id === 'password-form') {
      await submitAccount(form);
    } else if (form.id === 'result-form') {
      const raw = form.elements.result.value;
      let attempt;
      if (connectedMode) {
        const day = form.dataset.day;
        parseResult(raw, day);
        const updated = await queryLeague(supabase, 'record_result', { p_day: day, p_shared_result: raw });
        if (!session) return;
        attempt = updated.results[day]?.[updated.player];
        if (!attempt) throw new Error('No se ha podido confirmar el registro. Vuelve a intentarlo.');
        replaceSnapshot(updated);
      } else {
        attempt = saveResult(state, leagueMonth(state, selectedDay.slice(0, 7), selectedDay).groups, selectedDay, raw);
        invalidateHistory(state);
        persist();
      }
      render();
      message('Resultado ' + attempt + '/6 guardado.');
    } else if (current === 'admin' && form.id === 'word-form') {
      const raw = [...form.querySelectorAll('input[name="letter"]')].map((field) => field.value).join('');
      if (connectedMode) {
        replaceSnapshot(await queryLeague(supabase, 'save_word', { p_day: form.dataset.day, p_word: raw }));
      } else {
        saveWord(state, form.dataset.day, raw);
        persist();
      }
      render();
      message('Palabra guardada. Se publicará mañana.');
    } else if (current === 'admin' && form.id === 'clock-form' && !connectedMode) {
      changeClock(form.elements.day.value);
    } else if (current === 'admin' && form.id === 'new-player-form') {
      const name = form.elements.playerName.value.trim().replace(/\s+/gu, ' ');
      if (connectedMode) {
        replaceSnapshot(await queryLeague(supabase, 'add_player', { p_name: name }));
      } else {
        addPlayer(state, name);
        persist();
      }
      render({ focus: '#new-player-form input' });
      message(name + ' se ha incorporado al grupo 4.');
    }
  } catch (error) {
    issue(form, error);
  } finally {
    working = false;
    if (submit) submit.disabled = false;
  }
});

window.addEventListener('popstate', (event) => restoreNavigation(event.state));
window.addEventListener('hashchange', () => {
  if (route() !== current) restoreNavigation(history.state);
});

window.addEventListener('storage', (event) => {
  if (event.key === THEME_STORAGE) {
    document.documentElement.dataset.theme = event.newValue === 'light' ? 'light' : 'dark';
    updateThemeButton();
  }
  if (connectedMode || event.key !== STORAGE) return;
  const oldDay = state.clock.day;
  state = loadState();
  ensureActiveProfile();
  if (state.clock.day !== oldDay) {
    selectedDay = state.clock.day;
    selectedMonth = state.clock.day.slice(0, 7);
    medalMonth = monthShift(selectedMonth, -1);
    evolutionEnd = selectedMonth;
  }
  render();
});

function renderAccess(error = '', loading = false) {
  navigation.hidden = true;
  navigation.innerHTML = '';
  account.innerHTML = `<button class="button button-icon theme-button" type="button" id="theme-button" data-theme-toggle></button>`;
  updateThemeButton();
  const failure = error ? '<p class="form-error" role="alert">' + escape(error) + '</p>' : '';
  let content = '<p class="muted" role="status">Conectando con la liga…</p>';
  if (!loading && session && passwordSetup) {
    content = `<form id="password-form" class="auth-form">
      <label class="field-label">Crea tu contraseña
        <input class="field-input" type="password" name="password" autocomplete="new-password" minlength="8" required>
      </label>
      <p class="form-error" role="alert" hidden></p>
      <button class="button button-primary" type="submit">Guardar contraseña</button>
      <button class="button button-text" type="button" data-sign-out>Salir</button>
    </form>`;
  } else if (!loading && session) {
    content = failure + '<div class="actions"><button type="button" class="button" data-connect>Volver a intentar</button><button type="button" class="button button-text" data-sign-out>Cerrar sesión</button></div>';
  } else if (!loading && !supabase) {
    content = failure + '<button type="button" class="button" data-connect>Volver a intentar</button>';
  } else if (!loading) {
    content = `<p class="muted">Entra con la cuenta de tu invitación.</p>${failure}
      <form id="login-form" class="auth-form">
        <label class="field-label">Correo electrónico
          <input class="field-input" type="email" name="email" autocomplete="username" required>
        </label>
        <label class="field-label">Contraseña
          <input class="field-input" type="password" name="password" autocomplete="current-password" required>
        </label>
        <p class="form-error" role="alert" hidden></p>
        <button class="button button-primary" type="submit">Entrar en la liga</button>
      </form>`;
  }
  main.innerHTML = `<section class="panel card auth-card" aria-labelledby="auth-title"><h1 id="auth-title">La Palabrita</h1>${content}</section>`;
}

function replaceSnapshot(snapshot, archive = state?.archive ?? null) {
  const changedDay = !state || state.clock.day !== snapshot.clock.day;
  const changedPlayer = !state || state.player !== snapshot.player;
  const monthlyAliases = new Map(Object.values(archive?.players ?? {})
    .filter(({ liveId }) => liveId).map(({ liveId, name }) => [liveId, name]));
  state = { ...snapshot, archive, monthlyAliases };
  if (changedPlayer || changedDay) {
    selectedDay = state.clock.day;
    selectedMonth = selectedDay.slice(0, 7);
    medalMonth = monthShift(selectedMonth, -1);
    evolutionEnd = selectedMonth;
  }
  if (changedPlayer) {
    selectedPlayers = new Set([state.player]);
    filterGroup = null;
    accordions.clear();
  }
}

async function startConnection() {
  working = true;
  renderAccess('', true);
  try {
    if (!supabase) {
      supabase = await connectSupabase();
      supabase.auth.onAuthStateChange((event, nextSession) => {
        const previousAccount = session?.user.id;
        session = nextSession;
        if (event === 'SIGNED_IN' && state && previousAccount !== session?.user.id) {
          window.location.reload();
        }
        if (event === 'PASSWORD_RECOVERY') passwordSetup = true;
        if (event === 'SIGNED_OUT') {
          state = null;
          passwordSetup = false;
          renderAccess();
        }
      });
    }
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error('No se pudo recuperar tu sesión. Vuelve a intentarlo.');
    session = data.session;
    if (!session || passwordSetup) renderAccess();
    else {
      const accountId = session.user.id;
      const [snapshot, archive] = await Promise.all([queryLeague(supabase), queryHistory(supabase)]);
      if (session?.user.id !== accountId) return;
      replaceSnapshot(snapshot, archive);
      restoreNavigation(history.state, false);
    }
  } catch (error) {
    renderAccess(error.message);
  } finally { working = false; }
}

async function submitAccount(form) {
  if (form.id === 'password-form') {
    const { error } = await supabase.auth.updateUser({ password: form.elements.password.value });
    if (error) throw new Error('No se pudo guardar la contraseña. Comprueba los requisitos o pide una nueva invitación.');
    passwordSetup = false;
  } else {
    const { error } = await supabase.auth.signInWithPassword({
      email: form.elements.email.value.trim(),
      password: form.elements.password.value
    });
    if (error) throw new Error('No se pudo iniciar sesión. Comprueba tu correo y contraseña.');
  }
  await startConnection();
}

async function refreshSnapshot() {
  const pasteOpen = () => main.querySelector('#result-form:not([hidden])');
  if (!connectedMode || document.hidden || !state || !session || working || pasteOpen()) return;
  const previous = state;
  try {
    const updated = await queryLeague(supabase);
    if (!working && state === previous && !pasteOpen()) {
      replaceSnapshot(updated);
      render();
    }
  } catch {
    // Keep the last confirmed standings visible while offline.
  }
}

if (connectedMode) {
  startConnection();
  document.addEventListener('visibilitychange', refreshSnapshot);
} else {
  ensureActiveProfile();
  restoreNavigation(history.state, false);
}
