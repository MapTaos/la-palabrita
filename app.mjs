import {
  MEDALS, archivePlayer, canSeeRound, closeMonth, dateShift, dayLabel, departingPlayers, groupMovementLimits, groupSizesForMonth,
  firstMonth, firstMonthlyRecord, galiciaDay, gameNumber, isSummarizedDay, leagueMonth, monthEnd, monthLabel,
  monthShift, monthlyRecord, openRound, parseResult, playerById, publishedWords, readResult, readWord, rosterPlayers,
  validDay, wordStatistics
} from './league.mjs?v=20270101-2';
import { connectSupabase, inviteLeaguePlayer, queryHistory, queryLeague } from './supabase.mjs?v=20261211-4';
import { createCommunity } from './community.mjs?v=20270101-1';

const icons = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chart: '<path d="M3 3v18h18M6 16l5-5 4 3 6-7"/>',
  award: '<circle cx="12" cy="8" r="5"/><path d="m9 12-2 9 5-3 5 3-2-9"/>',
  book: '<path d="M12 5c-2.7-2-5.7-2.3-9-1v15c3.3-1.3 6.3-1 9 1 2.7-2 5.7-2.3 9-1V4c-3.3-1.3-6.3-1-9 1Zm0 0v15"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2m-3.5 9v3"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  megaphone: '<path d="M3 11v4l4 1 12 4V6L7 10l-4 1Zm4 5 2 5h3l-2-4M7 10v6m15-5v4"/>',
  warning: '<path d="M10.3 4.1a2 2 0 0 1 3.4 0l8 13.7a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3z"/><path d="M12 9v4.5m0 3.1v.2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3-.5 3-2.5 1.5L3 6.8l-1 2 2 2.2v2l-2 2.2 1 2 3-.7L8.5 18l.5 3h6l.5-3 2.5-1.5 3 .7 1-2-2-2.2v-2l2-2.2-1-2-3 .7L15.5 6 15 3z"/>'
};

const icon = (name) => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const displayedPlayer = (id) => playerById(state, id) ?? archivePlayer(state, id);
const nameOf = (id) => displayedPlayer(id).name;
const formatAverage = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const averageLabel = (average) => average === null ? '—' : formatAverage.format(average);
const countLabel = (value) => value === 0 ? '-' : value ?? '—';
const shortMonths = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' });
const groupNumber = (groups, id) => groups.findIndex((group) => group.includes(id)) + 1;
const capitalize = (value) => value[0].toUpperCase() + value.slice(1);
const navItems = [
  ['hoy', 'Hoy', 'calendar'], ['mes', 'Mes', 'grid'], ['medallas', 'Medallas', 'award'],
  ['evolucion', 'Evolución', 'chart'], ['palabras', 'Palabras', 'book']
];
const THEME_STORAGE = 'la-palabra-del-dia-tema';
const RECOVERY_REDIRECT = 'https://maptaos.github.io/la-palabrita/';
const MIN_PASSWORD_LENGTH = 8;
const PASSWORD_CHARACTER_HINT = 'Puedes usar mayúsculas, minúsculas, números y símbolos.';
const RECOVERY_LINK_ERROR = 'Este enlace ya no es válido. Puedes solicitar uno nuevo.';
const dateDisplay = (day) => day.split('-').reverse().join('/');
const resultColumns = ['1', '2', '3', '4', '5', '6', 'X'];
const main = document.getElementById('main');
const account = document.getElementById('account');
const navigation = document.getElementById('navigation');
const toast = document.getElementById('toast');
const colors = ['#bdf27f', '#f4c985', '#9bdbea', '#d7a9f0', '#f69e92', '#aab6ff', '#8de4b7', '#f3a2cf', '#e2de8b', '#8bc8f8'];

let state = null;
let current = route();
let selectedDay = galiciaDay();
let selectedMonth = selectedDay.slice(0, 7);
let medalMonth = selectedMonth;
let evolutionEnd = selectedMonth;
let evolutionRange = '6';
let monthlyEvolutionMetric = 'position';
let selectedPlayers = new Set();
let activeEvolutionPlayersOnly = false;
let dailyEvolutionMonth = selectedMonth;
let dailyEvolutionMetric = 'position';
const dailyEvolutionCache = new WeakMap();
const accordions = new Map();
const pastedResults = new WeakMap();
let toastTimer;
let supabase;
let session;
let backTo = history.state?.backTo ?? null;
let authLink = readAuthLink();
let passwordSetup = null;
let working = false;
let pastWordDay = null;
let playerAccess = null;
let playerAccessError = '';
let wordTab = 'list';
let wordOrder = 'date';
const community = createCommunity({
  request: (operation, args) => queryLeague(supabase, operation, args),
  onStatus: updateCommunityBadges,
  canOpenNotice: () => !working && !document.hidden && !document.querySelector(
    'dialog[open], #result-form:not([hidden]), #main :is(input, textarea):focus'),
  notify: message,
  escape
});

function route() {
  const value = location.hash.slice(1);
  return ['ayuda', 'admin'].includes(value) || navItems.some(([id]) => id === value) ? value : 'hoy';
}

function readAuthLink() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const type = hash.get('type') ?? query.get('type');
  const error = hash.get('error') ?? hash.get('error_code') ?? query.get('error') ?? query.get('error_code');
  return type === 'invite' || type === 'recovery' || error ? { type, error, token: hash.get('access_token') } : null;
}

function setPasswordSetup(type) {
  passwordSetup = type;
  const entry = { ...history.state };
  if (type && session) entry.passwordSetup = { type, accountId: session.user.id };
  else delete entry.passwordSetup;
  history.replaceState(entry, '');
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

function playerName(id, name = nameOf(id)) {
  return `<span${id === state.player ? ' class="session-highlight"' : ''}>${escape(name)}</span>`;
}

function communityBadge(kind) {
  return `<span class="admin-word-alert" data-community-badge="${kind}" aria-hidden="true" hidden>${icon('warning')}</span>`;
}

function updateCommunityBadges(overview) {
  for (const badge of document.querySelectorAll('[data-community-badge]')) {
    const notice = badge.dataset.communityBadge === 'notice';
    const unread = notice ? Boolean(overview?.notice && !overview.notice.seen) : Boolean(overview?.unreadReports);
    const control = badge.parentElement;
    const wordWarning = control.dataset.wordWarning;
    badge.hidden = !unread && !wordWarning;
    const suffix = notice ? 'aviso nuevo' : state?.admin ? 'mensajes nuevos' : 'respuestas nuevas';
    const alerts = (wordWarning ?? '') + (unread ? ' · ' + suffix : '');
    const base = control.dataset.communityLabel;
    if (base) control.setAttribute('aria-label', base + alerts);
    if (wordWarning !== undefined) control.title = 'Administración' + alerts;
  }
}

function renderAccount() {
  const admin = state.admin;
  const previous = dateShift(state.clock.day, -1);
  const missingYesterday = admin && !readWord(state, previous, state.clock.day);
  const today = state.clock.day;
  const missingToday = admin && Boolean(readResult(state, state.player, today)) && !state.todayWord;
  const alertLabel = missingToday && missingYesterday ? ' · Faltan las palabras de ayer y de hoy'
    : missingToday ? ' · Falta la palabra de hoy' : missingYesterday ? ' · Falta la palabra de ayer' : '';
  account.innerHTML = `${admin ? `<a class="button button-icon admin-link" href="#admin" data-community-label="Admin"
      data-word-warning="${alertLabel}" ${current === 'admin' ? 'aria-current="page"' : ''}>${icon('settings')}${communityBadge('reports')}</a>` : ''}
    <button class="button button-icon theme-button" type="button" id="theme-button" data-theme-toggle></button>
    ${accountMenu()}
    <button class="button button-icon community-control" type="button" data-open-community="notice"
      data-community-label="Avisos" aria-label="Avisos" title="Avisos">${icon('megaphone')}${communityBadge('notice')}</button>`;
  updateThemeButton();
  updateCommunityBadges(community.overview);
}

function accountMenu() {
  const name = escape(nameOf(state.player));
  return `<details class="header-account" id="account-menu">
    <summary class="button button-icon community-control" aria-label="Cuenta de ${name}" data-community-label="Cuenta de ${name}">
      ${icon('user')}${state.admin ? '' : communityBadge('reports')}
    </summary>
    <div class="account-menu">
      ${state.admin ? '' : '<button class="account-item" type="button" data-open-community="reports">Reportar un problema o sugerencia</button>'}
      <button class="account-item" type="button" data-request-recovery>Restablecer contraseña</button>
      <button class="account-item" type="button" data-sign-out>Cerrar sesión</button>
    </div>
  </details>`;
}

function updateThemeButton() {
  const nextIsLight = document.documentElement.dataset.theme !== 'light';
  const button = document.getElementById('theme-button');
  const label = nextIsLight ? 'Activar modo claro' : 'Activar modo oscuro';
  if (!button) return;
  button.setAttribute('aria-label', label);
  button.title = label;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  button.innerHTML = nextIsLight ? '<span aria-hidden="true">☀️</span>' : '<span aria-hidden="true">🌙</span>';
}

function renderNav() {
  navigation.hidden = false;
  navigation.innerHTML = navItems.map(([id, label, symbol]) =>
    `<a href="#${id}"${current === id ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span></a>`).join('');
}

function playerLink(id, name = nameOf(id)) {
  return `<button class="player-link" type="button" data-evolve="${id}">${avatar(id)}${playerName(id, name)}</button>`;
}

function calendarControls(kind, previousDisabled, nextDisabled, source = 'header') {
  const compact = !['evolution', 'daily-evolution'].includes(kind);
  const arrowClass = compact ? 'button' : 'button button-icon';
  const label = kind === 'day' ? 'días' : source === 'categories' ? 'meses en Resultados por categoría'
    : kind === 'daily-evolution' ? 'meses de evolución diaria' : 'meses';
  return `<div class="calendar-controls${compact ? ' compact-period-controls' : ''}" role="group" aria-label="Navegación por ${label}" data-period-source="${source}">
    <button class="${arrowClass}" type="button" data-period="${kind}" data-step="-1" aria-label="${kind === 'day' ? 'Día anterior' : 'Mes anterior'}" ${previousDisabled ? 'disabled' : ''}>${compact ? '<span aria-hidden="true">◀</span> Anterior' : icon('left')}</button>
    <button class="button" type="button" data-period="${kind}" data-step="0">Actual</button>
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
  return `<div class="tiles" role="img" aria-label="Palabra: ${escape(word)}">${Array.from(word,
    (char) => '<span class="tile" aria-hidden="true">' + escape(char) + '</span>').join('')}</div>`;
}

function pasteCard(day, membership, attempt) {
  const iosWebApp = navigator.standalone === true;
  const summarized = isSummarizedDay(state, state.player, day);
  const canRegister = !attempt && !summarized && membership && openRound(day, state.clock);
  const reason = attempt ? 'Ya has guardado tu resultado de hoy.' :
    summarized ? 'Esta jornada ya está incluida en el resumen mensual.' :
    membership ? 'Puedes registrar tu partida durante la jornada activa.' :
    'Tu cuenta no está inscrita para esta jornada.';
  return `<section class="paste-card">
    <div class="play-actions">
      <a class="button play-link" href="https://lapalabradeldia.com/" target="_blank" rel="noopener"${iosWebApp ? ' aria-describedby="safari-history-hint"' : ''}>Jugar <small>lapalabradeldia.com</small></a>
      <button class="button button-primary paste-result-button" type="button" data-paste-result
      aria-expanded="false" aria-controls="${canRegister ? 'result-form' : 'paste-notice'}"><span aria-hidden="true">📋</span> Pegar resultado</button>
    </div>
    ${iosWebApp ? '<p class="muted play-safari-hint" id="safari-history-hint">Si falta tu histórico, toca <strong>Abrir en Safari</strong> en la ventana del juego o abre el juego desde tu pestaña habitual de Safari.</p>' : ''}
    ${canRegister ? `<form class="panel paste-form" id="result-form" data-day="${day}" hidden>
      <output class="paste-summary" aria-live="polite"></output>
      <label class="paste-fallback" data-paste-fallback hidden>
        <span class="field-label">Pega aquí el resultado</span>
        <textarea id="result-input" name="result" spellcheck="false" aria-describedby="result-error"></textarea>
      </label>
      <p class="form-error" id="result-error" role="alert" hidden></p>
      <div class="form-actions">
        <button class="button button-primary" type="submit" disabled>Aceptar</button>
        <button class="button" type="button" data-close-paste>Cancelar</button>
      </div>
    </form>` : `<div class="panel paste-notice" id="paste-notice" hidden>
      <p role="status">${reason}</p>
      <button class="button button-icon" type="button" data-close-paste aria-label="Cerrar aviso">×</button>
    </div>`}
  </section>`;
}

function personalResult(attempt, position, group, word, summarized) {
  const score = attempt ? '<strong class="personal-attempt">' + attempt + '/6</strong>'
    : '<span class="muted">' + (summarized ? 'Incluido en el resumen mensual' : 'Falta') + '</span>';
  const separator = '<span class="personal-divider" aria-hidden="true">·</span>';
  const placement = position == null ? '' : separator + personalPlacement(position, group);
  const solution = word ? separator + tiles(word) : '';
  return `<section class="panel personal-result" aria-label="Tu resultado">
    <h2>Tú:</h2>${score}${placement}${solution}</section>`;
}

function personalPlacement(position, group) {
  const label = position == null ? 'Grupo ' + group + ', sin puesto todavía' : 'Puesto general ' + position + ' en el grupo ' + group;
  return `<span class="personal-position" aria-label="${label}">${position == null ? '—' : position + 'º'}/G${group}</span>`;
}

const medalSymbols = ['🥇', '🥈', '🥉'];
const zoneLabels = {
  up: ['↑', 'Ascenso'], down: ['↓', 'Descenso'], stay: ['=', 'Permanece'], leaving: ['–', 'Baja'], merge: ['→', 'Se incorpora al G3']
};

function zoneBadge(zone, medal) {
  if (!zone) return '<span class="muted">—</span>';
  const [symbol, title] = zone === 'medal' ? [medalSymbols[medal], MEDALS[medal]] : zoneLabels[zone];
  return `<span class="zone-badge" data-zone="${zone}" title="${title}" aria-label="${title}">${symbol}</span>`;
}

function monthlyZones(data, month, day = monthEnd(month)) {
  const closed = day === monthEnd(month) && day < state.clock.day;
  const leaving = closed ? data.departures : departingPlayers(state, month);
  const changes = closed ? data.movements : closeMonth(data.ranked, leaving, [], month).movements;
  const byId = new Map(changes.map(({ id, from, to, merged }) => [id, merged ? 'merge' : to < from ? 'up' : 'down']));
  const podium = data.ranked[0].slice(0, 3).map(({ id }) => id);
  return new Map(data.ranked.flat().map((row) => {
    const medal = podium.indexOf(row.id);
    const zone = row.position == null ? null : medal >= 0 ? 'medal' :
      leaving.includes(row.id) ? 'leaving' : byId.get(row.id) ?? 'stay';
    return [row.id, { zone, medal }];
  }));
}

function lockedScore(label) {
  return `<span class="result-hidden" role="img" aria-label="${label}">${icon('lock')}</span>`;
}

function tableRows(rows, group, { day, previous, zones, showScores }) {
  const daily = Boolean(day);
  return rows.map((row) => {
    const player = row.id;
    const marker = zones?.get(player);
    const mine = player === state.player;
    const visible = showScores || mine;
    const average = visible ? averageLabel(row.average) : lockedScore('Media oculta');
    let specificCells;
    if (daily) {
      const result = visible ? readResult(state, player, day) : null;
      const before = previous?.ranked[group - 1]?.find((item) => item.id === player);
      const comparable = before?.overallPosition != null && row.overallPosition != null;
      const change = comparable ? before.overallPosition - row.overallPosition : 0;
      const hasHiddenResult = !visible && (state.dailyPreview?.[player]?.hasPlayed ?? !state.dailyPreview);
      const resultText = hasHiddenResult ? lockedScore('Resultado oculto') :
        result ? `<span class="result-cell" data-result="${escape(result)}">${escape(result)}/6</span>` :
        isSummarizedDay(state, player, day) ? '<span class="muted summary-result" title="Incluido en el resumen mensual" aria-label="Incluido en el resumen mensual">Resumen</span>' :
        '<span class="muted">Falta</span>';
      const changeText = change ? `<span class="movement ${change > 0 ? 'gain' : 'loss'}" aria-label="${change > 0 ? 'Sube' : 'Baja'} ${Math.abs(change)} puestos">${icon(change > 0 ? 'up' : 'down')}${Math.abs(change)}</span>` :
        '<span class="muted" aria-label="' + (comparable ? 'Sin cambios' : 'Sin comparación de puestos') + '">–</span>';
      specificCells = '<td>' + resultText + '</td><td class="points">' + average + '</td><td>' + changeText + '</td>';
    } else {
      const played = visible ? countLabel(row.played) : lockedScore('Jugadas ocultas');
      const absences = visible ? countLabel(row.absences) : lockedScore('Faltas ocultas');
      specificCells = '<td>' + played + '</td><td class="month-absence">' + absences + '</td><td class="points">' + average + '</td>' +
        '<td>' + zoneBadge(marker?.zone, marker?.medal) + '</td>';
    }
    const zone = marker?.zone ? ' data-month-zone="' + marker.zone + '"' : '';
    const position = row.overallPosition ?? '—';
    const provisional = row.overallProvisionalPosition;
    const dailyBadge = daily && (provisional != null ? '<span class="muted" title="Puesto provisional">*</span>'
      : marker?.zone ? zoneBadge(marker.zone, marker.medal) : '<span aria-hidden="true"></span>');
    return `<tr class="${mine ? 'is-self' : ''}"${zone}><td class="pos">${daily ? `<span class="daily-position"><span>${provisional ?? position}</span>${dailyBadge}</span>` : position}</td><td>${playerLink(player)}</td>${specificCells}</tr>`;
  }).join('');
}

function groupTable(rows, group, title, options) {
  const { day } = options;
  const fields = day ? '<th scope="col">Partida</th><th scope="col" aria-label="Media del mes">Media</th><th scope="col" aria-label="Variación frente a ayer">Var.</th>' :
    '<th scope="col">Jugadas</th><th scope="col" class="month-absence">Faltas</th><th scope="col">Media</th><th scope="col">Zona</th>';
  const counts = day ? '<col class="col-count">' : '<col class="col-games"><col class="col-misses">';
  return `<table class="compact-table standings-table ${day ? 'daily-table' : 'monthly-table'}" aria-label="${title}">
    <colgroup><col class="col-place"><col>${counts}<col class="col-avg"><col class="col-zone"></colgroup>
    <thead><tr><th scope="col" aria-label="Posición"></th><th scope="col" aria-label="Jugador"></th>${fields}</tr></thead>
    <tbody>${tableRows(rows, group, options)}</tbody>
  </table>`;
}

function historicalBoundaries(month) {
  const sizes = groupSizesForMonth(month);
  const first = month < '2025-01' ? 8 : sizes[0];
  if (sizes.length === 3) return [first, first + sizes[1], Infinity];
  return [first, first + 10, first + 20, Infinity];
}

function historicalGroups(month, rows, medals) {
  const lastPositions = historicalBoundaries(month);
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

function standings(data, options) {
  const scope = options.day ? 'hoy' : 'mes';
  const expanded = accordions.get(scope) ?? new Set([1, 2, 3, 4]);
  accordions.set(scope, expanded);
  return `<div class="group-stack">${data.ranked.map((rows, index) => {
    const group = index + 1;
    const title = 'Clasificación del grupo ' + group;
    const content = rows.length
      ? '<div class="table-scroll">' + groupTable(rows, group, title, options) + '</div>'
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
    .sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id), 'es')));
  return { ranked };
}

function firstDailyDate() {
  return Object.keys(state.words).reduce((first, day) => day < first ? day : first, firstMonth(state) + '-01');
}

function roundParticipation(id, day) {
  if (readResult(state, id, day) || (day === state.clock.day && state.dailyPreview?.[id]?.hasPlayed)) return 'played';
  if (!isSummarizedDay(state, id, day)) return 'pending';
  return state.monthlySummaries[day.slice(0, 7)][id].absences === 0 ? 'played' : 'summarized';
}

function todayView() {
  const day = selectedDay;
  const first = firstDailyDate();
  const month = day.slice(0, 7);
  const today = day === state.clock.day;
  const data = leagueMonth(state, month, day, state.player, { livePreview: true });
  const previousDay = dateShift(day, -1);
  const previous = month === previousDay.slice(0, 7)
    ? leagueMonth(state, month, previousDay, state.player, { livePreview: true }) : null;
  const see = canSeeRound(state, day);
  const group = data ? groupNumber(data.groups, state.player) : 0;
  const attempt = readResult(state, state.player, day);
  const ownPosition = attempt && see
    ? data?.ranked[group - 1]?.find(({ id }) => id === state.player)?.overallPosition
    : null;
  const personal = personalResult(attempt, ownPosition, group, today ? null : readWord(state, day), isSummarizedDay(state, state.player, day));
  const rows = data?.ranked.flat() ?? [];
  const played = rows.filter(({ id }) => roundParticipation(id, day) === 'played').length;
  const participation = rows.length ? `${played}/${rows.length}` : '—/—';
  const participationLabel = rows.length
    ? `${played} de ${rows.length} inscritos con partida confirmada el ${dateDisplay(day)}`
    : 'Sin datos diarios de participación para esta jornada';
  const hasSummary = rows.some(({ id }) => isSummarizedDay(state, id, day));
  const partialRanking = rows.some(({ incompleteSummary }) => incompleteSummary);
  const canEnterWord = today && attempt && state.admin && !state.todayWord;
  const hasStandings = data?.groups.some((ids) => ids.length);
  const zones = hasStandings && !partialRanking && (see || state.dailyPreview) ? monthlyZones(data, month, day) : null;
  return `<div class="today-period">${calendarControls('day', day <= first, today)}</div>
    <div class="today-entry">${personal}${today ? pasteCard(day, group, attempt) : ''}
      ${canEnterWord ? `<details class="panel info today-word-entry"><summary>Registrar la palabra</summary>${wordForm('today-word-form', day)}</details>` : ''}
    </div>
    <section class="today-ranking" aria-labelledby="day-ranking">
      <header class="today-ranking-heading">
        <h1 id="day-ranking">Clasificación</h1>
        <span class="today-game" aria-label="Partida ${gameNumber(day)}">#${gameNumber(day)}</span>
        <div class="today-ranking-day">
          <input type="date" id="today-date" aria-label="Fecha de la clasificación" min="${first}" max="${state.clock.day}" value="${day}">
          <span class="today-participation" role="img" aria-label="${participationLabel}" title="${participationLabel}">
            <span aria-hidden="true">👥</span> ${participation}</span>
        </div>
      </header>
      ${hasSummary ? '<p class="daily-summary-note muted">Resumen · Incluido en el resumen mensual.</p>' : ''}
      ${partialRanking ? '<p class="daily-summary-note muted">El asterisco (*) indica un puesto provisional calculado entre quienes tienen media para esa fecha.</p>' : ''}
      ${hasStandings ? standings(data, { day, previous, zones, showScores: see }) : '<p class="panel empty">No hay clasificación diaria para esta fecha.</p>'}
    </section>`;
}

function movementList(data) {
  const columns = [
    { name: 'Ascensos', symbol: 'up', css: 'gain', step: -1 },
    { name: 'Descensos', symbol: 'down', css: 'loss', step: 1 }
  ];
  const integrated = data.movements.filter(({ merged }) => merged);
  return `<section class="section" aria-labelledby="group-changes">
    <div class="section-head"><div><h2 id="group-changes">Cambios para el próximo mes</h2>
    <p>Se aplicaron al empezar ${monthLabel(monthShift(selectedMonth, 1))}.</p></div></div>
    ${data.departures.length ? `<p class="notice">${icon('info')} Baja de ${data.departures.map((id) => playerName(id)).join(', ')} al cierre.</p>` : ''}
    ${data.boundaryTies.length ? `<p class="notice">${icon('info')} Empate completo en un límite de adjudicación. El prototipo usa el orden alfabético para asignar esas plazas o medallas.</p>` : ''}
    <div class="movement-grid">${columns.map(({ name, symbol, css, step }) => {
      const routes = data.ranked.map((_, from) => {
        const to = from + step;
        const rows = data.movements.filter((move) => !move.merged && move.from === from && move.to === to);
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
    ${integrated.length ? `<section class="section panel card" aria-labelledby="group-integration"><h3 id="group-integration">Integración del G4 en el G3</h3>
      <ul class="compact-list">${integrated.map(({ id }) => '<li>' + playerLink(id) + '</li>').join('')}</ul></section>` : ''}
  </section>`;
}

function categoryValues(row) {
  return row.categories ? [...resultColumns.map((category) => row.categories[category]), row.played, row.absences] : null;
}

function tableGroupHeading(label, dataColumns) {
  return `<tr class="table-group-heading"><th scope="rowgroup" class="category-player category-name-cell">${label}</th><td colspan="${dataColumns}"></td></tr>`;
}

function categoryTable(data, end, { previousDisabled, nextDisabled, showScores }) {
  const totals = new Map();
  const historicalEnd = showScores ? end : monthShift(end, -1);
  for (let month = firstMonthlyRecord(state); month <= historicalEnd; month = monthShift(month, 1)) {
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
  const monthlyBest = showScores ? maximums(rows.map(categoryValues)) : [];
  const headings = [...resultColumns, 'Jug.', 'Faltas'];
  const monthName = capitalize(monthLabel(end));
  const heads = (periodStart = false) => headings.map((label, index) =>
    `<th scope="col"${index === 8 ? ' class="category-absence"' : periodStart && index === 0 ? ' class="period-start"' : ''}${index === 7 ? ' aria-label="Jugadas"' : ''}>${label}</th>`).join('');
  const cells = (values, best, periodStart = false) => (values ?? Array(9).fill(null)).map((value, index) => {
    const highlight = value > 0 && value === best[index];
    const content = highlight ? '<mark class="category-best" title="Mejor valor">' + value + '</mark>' : countLabel(value);
    const css = index === 8 ? 'category-absence' : periodStart && index === 0 ? 'period-start' : '';
    return `<td${css ? ' class="' + css + '"' : ''}>${content}</td>`;
  }).join('');
  const monthlyCols = '<col span="7" class="category-month-value"><col class="category-month-games"><col class="category-month-misses">';
  const historicalCols = '<col span="7"><col class="category-history-games"><col class="category-history-misses">';
  return `<details class="section panel group-card" id="categories" ${accordions.get('categories') ? 'open' : ''}>
    <summary><h3>Resultados por categoría</h3>${icon('down')}</summary>
    <div class="category-period">${calendarControls('month', previousDisabled, nextDisabled, 'categories')}</div>
    <p class="table-hint">El histórico acumula hasta ${showScores ? 'el mes seleccionado' : 'el último mes cerrado'}.</p>
    <div class="category-scroll table-scroll" tabindex="0" role="region" aria-label="Desplazar resultados por categoría">
      <table class="category-table" aria-label="Resultados por categoría: mes e histórico">
        <colgroup><col class="category-name"></colgroup><colgroup>${monthlyCols}</colgroup><colgroup>${historicalCols}</colgroup>
        <thead><tr><th class="category-player category-name-cell" scope="col" rowspan="2">Jugador</th><th scope="colgroup" colspan="9">${monthName}</th>
          <th scope="colgroup" colspan="9" class="period-start">Histórico total</th></tr><tr>${heads()}${heads(true)}</tr></thead>
        ${data.ranked.map((players, group) => `<tbody data-group="${group + 1}">
          ${tableGroupHeading('Grupo ' + (group + 1), 18)}
          ${players.map((row, index) => {
            const divider = index === 3 || (index > 3 && index === players.length - 3);
            const currentCells = showScores || row.id === state.player ? cells(categoryValues(row), monthlyBest) :
              `<td colspan="9">${lockedScore('Categorías del mes ocultas')}</td>`;
            return `<tr class="${row.id === state.player ? 'is-self' : ''}${divider ? ' category-divider' : ''}"><th class="category-player category-name-cell" scope="row">${playerLink(row.id)}</th>
              ${currentCells}${cells(totals.get(row.id), historicalBest, true)}</tr>`;
          }).join('')}
        </tbody>`).join('')}
      </table>
    </div>
  </details>`;
}

function monthView() {
  const month = selectedMonth;
  const currentMonth = state.clock.day.slice(0, 7);
  const closed = month < currentMonth;
  const first = month === firstMonthlyRecord(state);
  const showScores = closed || canSeeRound(state, state.clock.day);
  const data = monthlyRecord(state, month);
  const groups = data.archived ? historicalGroups(month, data.ranked.flat(), data.medals) : liveMonthlyGroups(data, month);
  const groupIndex = groups.ranked.findIndex((rows) => rows.some(({ id }) => id === state.player));
  const own = groups.ranked[groupIndex]?.find(({ id }) => id === state.player);
  const marker = groups.zones?.get(state.player);
  const placement = own ? `<span class="month-placement">${personalPlacement(own.overallPosition, groupIndex + 1)}
    ${marker?.zone ? zoneBadge(marker.zone, marker.medal) : ''}</span>` : '';
  return `${periodHeader(capitalize(monthLabel(month)), 'month', first, !closed, placement)}
    ${standings(groups, { zones: groups.zones, showScores })}
    ${categoryTable(groups, month, { previousDisabled: first, nextDisabled: !closed, showScores })}
    ${closed && !data.archived ? movementList(data) : ''}`;
}

function helpView() {
  const sum = '<munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mn>7</mn></munderover>';
  const count = '<msub><mi>N</mi><mi>i</mi></msub>';
  return `<header class="page-head"><h1>Información de LaPalabrita</h1></header>
    <section class="panel card help-section" aria-labelledby="help-daily"><h2 id="help-daily">Jornada diaria</h2>
      <p>La clasificación de Hoy se actualiza con las partidas registradas. Guarda tu resultado de hoy para ver el resultado del día y las estadísticas del mes en curso de los demás jugadores. La jornada empieza a las 06:00 y termina a las 05:59 del día siguiente, hora de Galicia. La palabra se muestra cuando comienza la jornada siguiente.</p>
    </section>
    <section class="section panel card help-section" aria-labelledby="help-messages"><h2 id="help-messages">Mensajes al administrador</h2>
      <p>Abre el menú de usuario en la parte superior y pulsa <strong>Reportar un problema o sugerencia</strong>. El administrador recibe el mensaje y te responde en la misma conversación. Solo tú y el administrador podéis verla.</p>
      <p>El triángulo amarillo del botón de usuario indica que tienes una respuesta nueva. Al abrir la conversación, verás los últimos cinco mensajes en total.</p>
      <p>Si pulsas <strong>Borrar conversación</strong> y confirmas, se eliminan definitivamente todos los mensajes para ambos, incluidos los anteriores a los cinco que se muestran. El administrador también puede borrarlos.</p>
    </section>
    <section class="section panel card help-section" aria-labelledby="help-scoring"><h2 id="help-scoring">Cómo se calcula la clasificación</h2>
      <math display="block" class="scoring-formula" aria-label="Media ponderada. Suma del valor de cada categoría por su frecuencia, dividida entre la suma de las frecuencias.">
        <mtext>Media</mtext><mo>=</mo><mfrac>
          <mrow>${sum}<mrow><mo>(</mo><mi>i</mi><mo>×</mo>${count}<mo>)</mo></mrow></mrow>
          <mrow>${sum}${count}</mrow>
        </mfrac>
      </math>
      <p><i>N<sub>i</sub></i> es el número de resultados de la categoría <i>i</i>. Las categorías 1 a 6 corresponden a los intentos. <i>N<sub>7</sub></i> suma los X/6 y las faltas. El X/6 cuenta como una partida jugada. La falta se cuenta al cerrar el día, desde el día 1 del mes.</p>
      <div class="calculation-example">
        <strong>Ejemplo por frecuencias</strong>
        <p>1/6 = 0 · 2/6 = 1 · 3/6 = 2 · 4/6 = 1 · 5/6 = 1 · 6/6 = 1 · X/6 = 1 · Faltas = 1</p>
        <div class="scoring-example-math">
          <math aria-label="Suma ponderada dividida entre siete partidas y una falta">
            <mfrac><mtable>
              <mtr><mtd><mtext>1 × 0 + 2 × 1 + 3 × 2 + 4 × 1</mtext></mtd></mtr>
              <mtr><mtd><mtext>+ 5 × 1 + 6 × 1 + 7 × (1 + 1)</mtext></mtd></mtr>
            </mtable><mtext>7 partidas + 1 falta</mtext></mfrac>
          </math>
          <math aria-label="Igual a treinta y siete octavos, igual a 4,625, que se muestra como 4,63">
            <mo>=</mo><mfrac><mn>37</mn><mn>8</mn></mfrac><mo>=</mo><mn>4,625</mn><mo>≈</mo><mn class="scoring-rounded">4,63</mn>
          </math>
        </div>
      </div>
      <p>La clasificación se ordena de menor a mayor media. Si la media coincide, se comparan por orden menos faltas y más resultados de 1/6, 2/6, 3/6, 4/6, 5/6 y 6/6. Si todos esos valores coinciden, los jugadores comparten puesto.</p>
      <p>Desde enero de 2027, G1 y G2 tienen diez plazas cada uno y el resto de jugadores está en G3. Al cerrar el mes ascienden los tres primeros de G2 y G3, y descienden los tres últimos de G1 y G2. Si queda una vacante, asciende el siguiente mejor del grupo inferior.</p>
      <p>En el cierre de diciembre de 2026 bajaron dos del G1, subieron cuatro del G2 y cinco del G3, bajaron tres del G2 y el G4 se incorporó al G3.</p>
    </section>`;
}

const letterCount = new Intl.NumberFormat('es-ES');
const percentFormat = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 });
const percentage = (part, total) => percentFormat.format(total ? part / total : 0);

function letterTable(title, statistics, count) {
  const { rows, total, bestLetters } = statistics;
  return `<section class="panel word-panel" aria-label="${title}">
    <h2>${title}</h2>
    <table class="letter-table" aria-label="Frecuencia de ${title.toLowerCase()} por posición">
      <colgroup><col class="letter-column"><col class="letter-count"><col class="letter-share"><col span="5"></colgroup>
      <thead><tr><th scope="col">Letra</th><th scope="col">Veces</th><th scope="col">%</th>
        ${bestLetters.map((_, index) => `<th scope="col" aria-label="Posición ${index + 1}">${index + 1}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((row) => `<tr><th scope="row">${row.letter}</th><td>${letterCount.format(row.total)}</td><td>${percentage(row.total, total)}</td>
        ${row.positions.map((value, index) => {
          const positionBest = value > 0 && value === row.bestPosition;
          const letterBest = value > 0 && value === bestLetters[index];
          const marks = [positionBest ? 'Posición más repetida de esta letra' : '', letterBest ? 'Letra más repetida en esta posición' : ''].filter(Boolean).join(' · ');
          return `<td class="${positionBest ? 'word-position-best' : ''}${letterBest ? ' word-letter-best' : ''}"${marks ? ` title="${marks}" aria-label="${value} · ${marks}"` : ''}>${value ? letterCount.format(value) : '—'}</td>`;
        }).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${letterCount.format(total)}</td><td title="Porcentaje sobre todas las letras">${percentage(total, count)}</td><td colspan="5"></td></tr></tfoot>
    </table>
  </section>`;
}

function wordsView() {
  const entries = publishedWords(state);
  const wordControls = `<div class="actions word-options" role="group" aria-label="Vista de palabras">
    <button class="button" type="button" data-word-tab="list" aria-pressed="${wordTab === 'list'}">Listado</button>
    <button class="button" type="button" data-word-tab="stats" aria-pressed="${wordTab === 'stats'}">Estadísticas</button>
    <button class="button" type="button" data-word-tab="repeated" aria-pressed="${wordTab === 'repeated'}">Palabras repetidas</button>
    ${wordTab === 'list' ? `<div class="word-order"><label class="field-label" for="word-order">Orden</label>
      <select id="word-order" class="field-input" data-word-order><option value="date" ${wordOrder === 'date' ? 'selected' : ''}>Más recientes primero</option>
        <option value="alpha" ${wordOrder === 'alpha' ? 'selected' : ''}>Alfabético</option></select></div>` : ''}</div>`;
  let content = '<p class="panel empty">Todavía no hay palabras publicadas.</p>';
  if (wordTab === 'repeated') {
    const counts = new Map();
    for (const { word } of entries) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
    const repeated = [...counts].filter(([, count]) => count > 1)
      .sort(([wordA, countA], [wordB, countB]) => countB - countA || wordA.localeCompare(wordB, 'es'));
    content = repeated.length
      ? `<div class="panel word-panel"><table class="word-list" aria-label="Palabras repetidas">
      <thead><tr><th scope="col">Palabra</th><th scope="col" aria-sort="descending">Veces</th></tr></thead>
      <tbody>${repeated.map(([word, count]) => `<tr><th scope="row">${word}</th><td>${letterCount.format(count)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="panel empty">Todavía no hay palabras repetidas.</p>';
  } else if (entries.length && wordTab === 'stats') {
    const [vowels, consonants] = wordStatistics(entries);
    const count = vowels.total + consonants.total;
    content = `<div class="word-statistics">
      <p class="word-totals"><strong>${letterCount.format(entries.length)}</strong> palabras <span aria-hidden="true">·</span> <strong>${letterCount.format(count)}</strong> letras</p>
      <div class="word-legend"><span class="word-position-best">Posición más repetida de esa letra</span>
        <span class="word-letter-best">Letra más repetida en esa posición</span></div>
      <p class="muted word-percent-hint">El porcentaje de cada letra se calcula dentro de su tabla. El total se calcula sobre todas las letras.</p>
      ${letterTable('Vocales', vowels, count)}${letterTable('Consonantes', consonants, count)}</div>`;
  } else if (entries.length) {
    const chronological = (a, b) => b.day.localeCompare(a.day);
    entries.sort(wordOrder === 'alpha' ? (a, b) => a.word.localeCompare(b.word, 'es') || chronological(a, b) : chronological);
    content = `<div class="panel word-panel"><table class="word-list" aria-label="Palabras publicadas">
      <thead><tr><th scope="col"${wordOrder === 'alpha' ? ' aria-sort="ascending"' : ''}>Palabra</th>
        <th scope="col"${wordOrder === 'date' ? ' aria-sort="descending"' : ''}>Fecha</th></tr></thead>
      <tbody>${entries.map(({ word, day }) => `<tr><th scope="row">${word}</th><td><time datetime="${day}">${dateDisplay(day)}</time></td></tr>`).join('')}</tbody></table></div>`;
  }
  return `<header class="words-header"><h1>Palabras</h1><p class="muted">Datos desde agosto de 2024</p>${wordControls}</header>${content}`;
}


function medalPodium(medals, showScores = true) {
  const byPlace = new Map(medals.map((row, index) => [row.medalIndex ?? index, row]));
  return `<div class="medal-podium">${[1, 0, 2].map((index) => {
    const row = byPlace.get(index);
    return `<div class="podium-place" data-place="${index + 1}">
      <div class="podium-winner">
        <span class="podium-medal" role="img" aria-label="${MEDALS[index]}">${medalSymbols[index]}</span>
        ${row ? playerLink(row.id) + '<span class="podium-average">' +
          (showScores || row.id === state.player ? averageLabel(row.average) : lockedScore('Media oculta')) +
          '</span>' : '<span aria-label="Sin medalla registrada">—</span>'}
      </div>
      <div class="podium-step" aria-label="Puesto ${index + 1}">${index + 1}º</div>
    </div>`;
  }).join('')}</div>`;
}

function medalView() {
  const day = state.clock.day;
  const now = day.slice(0, 7);
  const currentMonth = medalMonth === now;
  const live = leagueMonth(state, now, day, state.player, { livePreview: true });
  const provisional = live.ranked[0].filter(({ id, played }) => played > 0 || state.dailyPreview?.[id]?.hasPlayed)
    .slice(0, 3);
  const provisionalPlaces = new Map(provisional.map(({ id }, index) => [id, index]));
  const data = currentMonth ? { medals: provisional } : monthlyRecord(state, medalMonth);
  const totals = new Map();
  const first = firstMonthlyRecord(state);
  for (let month = first; month < now; month = monthShift(month, 1)) {
    monthlyRecord(state, month).medals.forEach(({ id, medalIndex }, index) => {
      if (!totals.has(id)) totals.set(id, [0, 0, 0]);
      totals.get(id)[medalIndex ?? index]++;
    });
  }
  for (const id of provisionalPlaces.keys()) {
    if (!totals.has(id)) totals.set(id, [0, 0, 0]);
  }
  const plusOne = '<sup class="medal-provisional" aria-label="Una medalla provisional">+1</sup>';
  const compareMedals = (a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2];
  const sorted = [...totals].map(([id, counts]) => {
    const medal = provisionalPlaces.get(id);
    return { id, counts, medal, projected: counts.map((count, index) => count + Number(index === medal)) };
  }).sort((a, b) => compareMedals(a.projected, b.projected) || nameOf(a.id).localeCompare(nameOf(b.id), 'es'));
  let position = 0;
  const ranking = sorted.map((row, index) => {
    if (!index || compareMedals(row.projected, sorted[index - 1].projected)) position = index + 1;
    return { ...row, position };
  });
  return `${periodHeader(capitalize(monthLabel(medalMonth)), 'medal', medalMonth === first, currentMonth)}
    <section class="medal-overview" aria-label="Podio mensual">
      ${currentMonth ? '<p class="medal-status muted">Podio provisional</p>' : ''}
      ${data.archived && data.medals.length < 3 ? '<p class="notice">El archivo no recoge todos los puestos del podio de este mes.</p>' : ''}
      ${medalPodium(data.medals, !currentMonth || canSeeRound(state, day))}
    </section>
    ${ranking.length ? `<section class="section" aria-labelledby="medal-ranking">
      <div class="section-head"><h2 id="medal-ranking">Medallero histórico</h2></div>
      <div class="panel table-scroll"><table class="compact-table medal-table"><thead><tr><th scope="col" aria-label="Posición"></th><th scope="col" aria-label="Jugador"></th>${medalSymbols.map((symbol, index) => `<th scope="col" aria-label="${MEDALS[index]}" title="${MEDALS[index]}"><span aria-hidden="true">${symbol}</span></th>`).join('')}<th scope="col">Total</th></tr></thead>
      <tbody>${ranking.map(({ id, counts, medal, position }) => `<tr><td>${position}</td><td>${playerLink(id)}</td>${counts.map((count, index) =>
        '<td>' + countLabel(count) + (index === medal ? plusOne : '') + '</td>').join('')}<td class="medal-total">${countLabel(counts.reduce((sum, count) => sum + count, 0))}${medal == null ? '' : plusOne}</td></tr>`).join('')}</tbody></table></div>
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

function chartMarker({ id, group, x, y, month, day, value, color = playerColor(id), hitRadius = 5 }) {
  const date = day ? dateDisplay(day) : month;
  return `<g class="chart-marker" role="button" tabindex="0" data-point-player="${id}" data-${day ? 'day' : 'month'}="${date}" data-value="${value}"
    aria-label="${escape(nameOf(id))} · ${date} · ${value}" aria-pressed="false">
    <circle class="chart-hit" cx="${x}" cy="${y}" r="${hitRadius}"/>
    <circle class="chart-point" data-group="${group}" cx="${x}" cy="${y}" r="1.5" style="stroke:${color};stroke-width:.8"/>
  </g>`;
}

function chartDetails(series, metric, showGroups = false) {
  const legends = series.map(({ id, color = playerColor(id), points, group }) => {
    const name = playerName(id);
    const lastGroup = showGroups ? group ?? points.findLast(Boolean)?.group : null;
    const label = lastGroup ? `<span class="legend-name">${name}
      <small class="legend-group" data-group="${lastGroup}" title="Grupo del último dato visible">G${lastGroup}</small></span>` : name;
    if (!metric) return `<span><i style="--color:${color}"></i>${label}</span>`;
    const values = points.filter(Boolean).map((point) => point[metric]);
    const mean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    const ranks = metric === 'overallPosition';
    const value = averageLabel(mean) + (ranks && mean !== null ? 'º' : '');
    return `<span><i style="--color:${color}"></i><span class="legend-player">${label}
      <small class="legend-average">${ranks ? 'Puesto medio' : 'Media de puntos'} ${value}</small></span></span>`;
  });
  return `<p class="chart-selection" role="status" hidden></p>
    <div class="legend">${legends.join('')}</div>`;
}

function evolutionPlayerPicker() {
  const roster = rosterPlayers(state);
  const day = state.clock.day;
  const visible = activeEvolutionPlayersOnly
    ? roster.filter(({ joinedOn, leftOn }) => joinedOn <= day && (!leftOn || leftOn >= day))
    : roster;
  const players = visible.map(({ id }) => id);
  if (!activeEvolutionPlayersOnly) {
    const liveNames = new Set(roster.map(({ name }) => name.toLocaleLowerCase('es')));
    for (const [id, { name, liveId }] of Object.entries(state.archive?.players ?? {})) {
      if (!liveId && !liveNames.has(name.toLocaleLowerCase('es'))) players.push(id);
    }
  }
  players.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
  const count = selectedPlayers.size;
  return `<details class="panel evolution-player-picker" id="evolution-player-picker"${accordions.get('evolution-player-picker') ? ' open' : ''}>
    <summary><span>Jugadores de las gráficas</span>
      <span class="pill" aria-label="${count} ${count === 1 ? 'jugador seleccionado' : 'jugadores seleccionados'}">${count}</span>${icon('down')}</summary>
    <div class="evolution-picker-actions">
      <div class="range" role="group" aria-label="Jugadores que se muestran en la lista">
        <button class="button" type="button" data-player-scope="all" aria-pressed="${!activeEvolutionPlayersOnly}">Todos</button>
        <button class="button" type="button" data-player-scope="active" aria-pressed="${activeEvolutionPlayersOnly}">Activos</button>
      </div>
      <button class="button button-small" type="button" data-clear-players ${count ? '' : 'disabled'}>Limpiar selección</button>
    </div>
    <div class="player-filters" role="group" aria-label="Jugadores de las gráficas">
      ${players.length ? players.map((id) => `<button class="button button-small" type="button" data-player-filter="${id}" aria-pressed="${selectedPlayers.has(id)}">
        <span class="filter-dot" style="--color:${playerColor(id)}"></span>${playerName(id)}</button>`).join('') : '<p class="muted">No hay jugadores activos.</p>'}
    </div>
  </details>`;
}

function monthlyAverageScale(series) {
  const values = series.flatMap(({ points }) => points.filter(Boolean).map(({ average }) => average * 100));
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const targetStep = Math.max(1, (max - min) / 5);
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const step = [1, 2, 5, 10].map((multiple) => multiple * magnitude).find((value) => value >= targetStep);
  const lower = Math.max(100, (Math.floor(min / step) - 1) * step);
  const upper = Math.min(700, (Math.ceil(max / step) + 1) * step);
  const ticks = Array.from({ length: Math.floor((upper - lower) / step) + 1 }, (_, index) => lower + index * step);
  return { lower, upper, ticks };
}

function cumulativeGroupSizes(groups) {
  let total = 0;
  return groups.map((group) => total += group.length);
}

function chartGroupBands(boundaries, { x, y, left, right, top, bottom, size }) {
  const edge = (index) => index === 0 ? left : index === boundaries.length ? right : (x(index - 1) + x(index)) / 2;
  const limit = (rank) => rank === 0 ? top : rank === size ? bottom : y(rank + .5);
  const groupCount = Math.max(...boundaries.map((limits) => limits.length));
  return `<g class="chart-rank-groups" role="group" aria-label="Grupos de la clasificación">${Array.from({ length: groupCount }, (_, group) => {
    const spans = [];
    boundaries.forEach((limits, index) => {
      const before = limits[group - 1] ?? 0;
      const last = limits[group];
      if (!(last > before)) return;
      const previous = spans.at(-1);
      if (previous?.end === index && previous.before === before && previous.last === last) {
        previous.end++;
      } else {
        spans.push({ start: index, end: index + 1, before, last });
      }
    });
    if (!spans.length) return '';
    const { before, last } = spans[0];
    const middle = (limit(before) + limit(last)) / 2;
    return `<g data-group="${group + 1}">
      ${spans.map(({ start, end, before, last }) => {
        const from = edge(start);
        const to = edge(end);
        const upper = limit(before);
        const lower = limit(last);
        return `<rect class="chart-rank-band" x="${from}" y="${upper}" width="${to - from}" height="${lower - upper}"/>
          <line class="chart-rank-divider" x1="${from}" x2="${to}" y1="${lower}" y2="${lower}"/>`;
      }).join('')}
      <text class="chart-group" x="${left - 5}" y="${middle + 4}" text-anchor="end">G${group + 1}</text>
    </g>`;
  }).join('')}</g>`;
}

function chartView(months, series, now, { groupSizes, overallMax, boundaries, scoring }) {
  if (!series.length) return '<p class="empty">Selecciona al menos un jugador para ver su evolución.</p>';
  const details = chartDetails(series, scoring ? 'average' : 'overallPosition', scoring);
  const scale = scoring ? monthlyAverageScale(series) : null;
  if (scoring && !scale) return '<p class="empty">No hay medias mensuales visibles para esta selección.</p>' + details;
  const width = Math.max(390, Math.round(main.clientWidth * 390 / 650));
  const height = 318;
  const left = 39;
  const right = 12;
  const top = 14;
  const bottom = 45;
  const plotWidth = width - left - right;
  const axisLabelY = height - bottom + 10;
  const laneHeight = (height - top - bottom) / groupSizes.length;
  const x = (index) => months.length === 1 ? left + plotWidth / 2
    : left + 6 + index * (plotWidth - 12) / (months.length - 1);
  const hitRadius = Math.min(10, (plotWidth - 12) / (2 * Math.max(1, months.length - 1)));
  const labelCount = Math.min(months.length, Math.max(12, Math.floor(width / 30)));
  const labelIndices = Array.from({ length: labelCount }, (_, index) =>
    labelCount === 1 ? 0 : Math.round(index * (months.length - 1) / (labelCount - 1)));
  const axisHeight = height - top - bottom - 16;
  const y = ({ group, position, overallPosition, average }) => {
    if (scale) return top + 8 + (average * 100 - scale.lower) * axisHeight / (scale.upper - scale.lower);
    if (overallMax) return top + 8 + (overallPosition - 1) * axisHeight / (overallMax - 1);
    return top + (group - 1) * laneHeight + 17 + (position - 1) * (laneHeight - 34) / Math.max(1, groupSizes[group - 1] - 1);
  };
  const ticks = scale ? scale.ticks.map((value) => ({ line: y({ average: value / 100 }), label: averageLabel(value / 100) }))
    : overallMax ? [1, ...Array.from({ length: Math.floor(overallMax / 10) }, (_, index) => 10 * (index + 1))]
      .map((rank) => ({ line: y({ overallPosition: rank }), label: rank + 'º' })) : [];
  const label = scoring ? 'Evolución mensual de la media ponderada.'
    : boundaries ? 'Evolución del puesto general por mes con la división entre grupos.'
      : overallMax ? 'Evolución del puesto general por mes.' : 'Evolución del puesto dentro de cada grupo por mes.';
  const currentIndex = months.indexOf(now);
  const traces = series.map(({ id, points }) => {
    const color = playerColor(id);
    const segments = points.map((point, index) =>
      point && points[index - 1] ? `<line x1="${x(index - 1)}" y1="${y(points[index - 1])}" x2="${x(index)}" y2="${y(point)}" style="stroke:${color}" stroke-width="1.4" ${index === currentIndex ? 'stroke-dasharray="5 4"' : ''}/>` : '').join('');
    const markers = points.map((point, index) => {
      if (!point) return '';
      const month = capitalize(monthLabel(months[index]));
      const value = scoring
        ? averageLabel(point.average) + (point.group ? ' · G' + point.group : '')
        : point.overallPosition + 'º/G' + point.group;
      return chartMarker({ id, group: point.group, x: x(index), y: y(point), month, value, hitRadius });
    }).join('');
    return segments + markers;
  }).join('');
  return `<div class="monthly-evolution-fit">
    <svg class="chart monthly-evolution-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${label}">
      ${boundaries ? chartGroupBands(boundaries, {
        x, y: (rank) => y({ overallPosition: rank }), left, right: width - right, top, bottom: height - bottom, size: overallMax
      }) : ticks.length ? ticks.map(({ line, label }) => `<line class="archive-gridline" x1="${left}" y1="${line}" x2="${width - right}" y2="${line}"/>
        <text x="${left - 4}" y="${line + 4}" text-anchor="end">${label}</text>`).join('') : groupSizes.map((size, index) => {
        const group = index + 1;
        const laneTop = top + index * laneHeight;
        return `<g data-group="${group}">
          <rect class="chart-band" x="${left}" y="${laneTop + 1}" width="${width - left - right}" height="${laneHeight - 2}" rx="5"/>
          <text class="chart-group" x="${left - 16}" y="${laneTop + laneHeight / 2 + 4}" text-anchor="end">G${group}</text>
          <text x="${left - 5}" y="${y({ group, position: 1 }) + 4}" text-anchor="end">1º</text>
          <text x="${left - 5}" y="${y({ group, position: size }) + 4}" text-anchor="end">${size}º</text>
        </g>`;
      }).join('')}
      ${currentIndex < 0 ? '' : `<line class="provisional" x1="${x(currentIndex)}" y1="${top}" x2="${x(currentIndex)}" y2="${height - bottom}"/>`}
      ${traces}
      ${labelIndices.map((index) => `<text class="chart-month" x="${x(index)}" y="${axisLabelY}" text-anchor="end"
        transform="rotate(-55 ${x(index)} ${axisLabelY})">${shortMonthLabel(months[index])}</text>`).join('')}
    </svg></div>
    ${details}`;
}

function dailyEvolutionData(month) {
  let months = dailyEvolutionCache.get(state);
  if (!months) {
    months = new Map();
    dailyEvolutionCache.set(state, months);
  }
  if (months.has(month)) return months.get(month);

  const end = monthEnd(month);
  const days = Array.from({ length: Number(end.slice(-2)) }, (_, index) => dateShift(month + '-01', index));
  const snapshots = days.map((day) => day <= state.clock.day
    ? leagueMonth(state, month, day, state.player, { livePreview: true }) : null);
  const groups = groupSizesForMonth(month).map((_, index) =>
    [...new Set(snapshots.flatMap((snapshot) => snapshot?.groups[index] ?? []))]
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es')));
  const data = { days, snapshots, groups };
  months.set(month, data);
  return data;
}

function dailyGroupZones(month, group, size, snapshot) {
  if (!group || !size) return [];
  const nextGroupCount = groupSizesForMonth(monthShift(month, 1)).length;
  if (group > nextGroupCount) return [{ type: 'merge', label: 'Integración en G3', first: 1, last: size }];
  const { up, down } = groupMovementLimits(month)[group - 1];
  let firstPlaces = group === 1 ? 3 : up;
  if (up > 3 && snapshot) {
    const leaving = new Set(departingPlayers(state, month));
    const lastToPromote = snapshot.ranked[group - 1].filter(({ id }) => !leaving.has(id))[up - 1];
    firstPlaces = lastToPromote?.position ?? lastToPromote?.provisionalPosition ?? firstPlaces;
  }
  const topPlaces = Math.min(firstPlaces, size);
  const relegated = Math.min(down, size - topPlaces);
  return [
    { type: group === 1 ? 'medal' : 'up', label: group === 1 ? 'Medallas' : 'Ascenso', first: 1, last: topPlaces },
    { type: 'stay', label: 'Permanencia', first: topPlaces + 1, last: size - relegated },
    { type: 'down', label: 'Descenso', first: size - relegated + 1, last: size }
  ].filter(({ first, last }) => first <= last);
}

function dailyChart(days, series, { group, size, scoring, boundaries, zones }) {
  if (!selectedPlayers.size) return '<p class="empty">Selecciona al menos un jugador para ver su evolución.</p>';
  if (!series.length) return scoring
    ? '<p class="empty">No hay puntuaciones diarias visibles para esta selección.</p>'
    : '<p class="empty">No hay puestos diarios disponibles para esta selección.</p>';
  const width = 390;
  const height = 300;
  const left = 32;
  const right = 12;
  const top = 14;
  const bottom = height - 31;
  const x = (index) => left + 6 + index * (width - left - right - 12) / (days.length - 1);
  const y = (position) => top + 8 + (position - 1) * (bottom - top - 16) / Math.max(1, size - 1);
  const boundary = (rank) => rank === 0 ? top : rank === size ? bottom : (y(rank) + y(rank + 1)) / 2;
  const plotWidth = width - left - right;
  const traces = series.map(({ id, group: playerGroup, points, color }) => {
    const segments = points.map((point, index) => {
      const previous = points[index - 1];
      if (!point || !previous) return '';
      return `<line x1="${x(index - 1)}" y1="${y(previous.level)}" x2="${x(index)}" y2="${y(point.level)}"
        style="stroke:${color}" stroke-width="1.4"/>`;
    }).join('');
    const markers = points.map((point, index) => {
      if (!point) return '';
      return chartMarker({ id, group: playerGroup, x: x(index), y: y(point.level), day: days[index], value: point.value, color });
    }).join('');
    return segments + markers;
  }).join('');
  const currentIndex = days.indexOf(state.clock.day);
  const axisTitle = scoring ? 'Puntos diarios' : group ? 'Puesto diario dentro del grupo' : 'Puesto general por día con la división entre grupos';
  return `<div class="daily-evolution-fit">
    ${zones.length ? `<div class="daily-zone-key" role="group" aria-label="Zonas de la clasificación">
      ${zones.map(({ type, label }) => `<span data-month-zone="${type}">${label}</span>`).join('')}
    </div>` : ''}
    <svg class="chart daily-evolution-chart" viewBox="0 0 ${width} ${height}" role="group"
      aria-label="${axisTitle}"${group ? ' data-group="' + group + '"' : ''}>
      ${zones.length ? `<defs><clipPath id="daily-evolution-plot">
        <rect x="${left}" y="${top}" width="${plotWidth}" height="${bottom - top}" rx="5"/>
      </clipPath></defs>
      <g clip-path="url(#daily-evolution-plot)" aria-hidden="true">
        ${zones.map(({ type, first, last }) => `<rect class="chart-zone" data-month-zone="${type}" x="${left}"
          y="${boundary(first - 1)}" width="${plotWidth}" height="${boundary(last) - boundary(first - 1)}"/>`).join('')}
      </g>` : ''}
      <rect class="daily-chart-outline" x="${left}" y="${top}" width="${plotWidth}" height="${bottom - top}" rx="5"/>
      ${boundaries ? chartGroupBands(boundaries, { x, y, left, right: width - right, top, bottom, size })
        : Array.from({ length: size }, (_, index) => index + 1)
        .filter((position) => size <= 10 || position === 1 || position === size || position % Math.ceil(size / 9) === 0)
        .map((position) => `<line class="archive-gridline" x1="${left}" y1="${y(position)}" x2="${width - right}" y2="${y(position)}"/>
          <text x="${left - 5}" y="${y(position) + 4}" text-anchor="end">${scoring ? resultColumns[position - 1] : position + 'º'}</text>`).join('')}
      ${currentIndex < 0 ? '' : `<line class="provisional" x1="${x(currentIndex)}" y1="${top}" x2="${x(currentIndex)}" y2="${bottom}"/>`}
      ${traces}
      ${days.map((day, index) => {
        const number = index + 1;
        if (number !== 1 && number !== days.length && (number % 5 !== 0 || number >= days.length - 1)) return '';
        return `<text x="${x(index)}" y="${bottom + 19}" text-anchor="middle">${number}</text>`;
      }).join('')}
    </svg>
    ${chartDetails(series, null, scoring)}
  </div>`;
}

function dailyEvolutionView(now) {
  const month = dailyEvolutionMonth;
  const scoring = dailyEvolutionMetric === 'score';
  const { days, snapshots, groups } = dailyEvolutionData(month);
  const groupByPlayer = new Map(groups.flatMap((ids, index) => ids.map((id) => [id, index + 1])));
  const selected = [...selectedPlayers].filter((id) => groupByPlayer.has(id));
  const selectedGroups = new Set(selected.map((id) => groupByPlayer.get(id)));
  const group = selectedGroups.size === 1 ? selectedGroups.values().next().value : 0;
  const chartSize = scoring ? resultColumns.length : group ? groups[group - 1].length : groupByPlayer.size;
  const lastSnapshot = snapshots.findLast(Boolean);
  const boundaries = !scoring && selectedGroups.size > 1
    ? snapshots.map((snapshot) => cumulativeGroupSizes((snapshot ?? lastSnapshot).groups))
    : null;
  const zones = scoring ? [] : dailyGroupZones(month, group, chartSize, lastSnapshot);
  const series = selected.map((id) => {
    const playerGroup = groupByPlayer.get(id);
    return {
      id,
      group: playerGroup,
      color: playerColor(id),
      points: snapshots.map((snapshot, index) => {
        const day = days[index];
        if (scoring) {
          const score = snapshot && canSeeRound(state, day) ? readResult(state, id, day) : null;
          return score ? { level: resultColumns.indexOf(score) + 1, value: score + '/6' } : null;
        }
        const row = snapshot?.ranked[playerGroup - 1]?.find((entry) => entry.id === id);
        const position = row?.position ?? row?.provisionalPosition;
        if (position == null) return null;
        const overall = row.overallPosition ?? row.overallProvisionalPosition;
        const provisional = row.provisionalPosition != null || day === state.clock.day;
        const value = overall + 'º/G' + playerGroup + (position === overall ? '' : ' · ' + position + 'º del grupo')
          + (provisional ? ' · Provisional' : '');
        return { level: group ? position : overall, value };
      })
    };
  }).filter(({ points }) => points.some(Boolean));
  const groupLabel = group ? 'Grupo ' + group : scoring ? 'Varios grupos' : 'Puesto general';
  return `<section class="section panel card" aria-labelledby="daily-evolution-title" data-evolution-chart>
    <div class="chart-options">
      <div><h2 id="daily-evolution-title">${scoring ? 'Puntos por día' : 'Puestos por día'}</h2>
        <p><time datetime="${month}">${capitalize(monthLabel(month))}</time>${selected.length ? ' · ' + groupLabel : ''}</p>
      </div>
      ${calendarControls('daily-evolution', month === firstMonth(state), month === now, 'daily-evolution')}
    </div>
    <div class="range" role="group" aria-label="Datos de la gráfica diaria">
      <button class="button" type="button" aria-pressed="${!scoring}" data-daily-metric="position">Puesto</button>
      <button class="button" type="button" aria-pressed="${scoring}" data-daily-metric="score">Puntos</button>
    </div>
    ${dailyChart(days, series, { group, size: chartSize, scoring, boundaries, zones })}
  </section>`;
}

function rangeButtons(source) {
  return `<div class="range" role="group" aria-label="Periodo de la gráfica y la tabla">${[['6', '6 meses'], ['12', '1 año'], ['all', 'Todo']].map(([value, label]) =>
    `<button class="button" type="button" aria-pressed="${evolutionRange === value}" data-range="${value}" data-range-source="${source}">${label}</button>`).join('')}</div>`;
}

function evolutionTable(months, snapshots, now) {
  const latest = snapshots.at(-1);
  const rowsByGroup = new Map(groupSizesForMonth(months.at(-1)).map((_, index) => [index + 1, []]));
  for (const [id, { group }] of latest ?? []) rowsByGroup.get(group)?.push(id);
  const comparePosition = (a, b) => (latest.get(a)?.overallPosition ?? Infinity) -
    (latest.get(b)?.overallPosition ?? Infinity) || nameOf(a).localeCompare(nameOf(b), 'es');
  const playerRow = (id) => `<tr${state.player === id ? ' class="is-self"' : ''}><th class="category-player category-name-cell" scope="row">${playerLink(id)}</th>
    ${snapshots.map((snapshot) => {
      const point = snapshot.get(id);
      return point?.position == null ? '<td class="muted">—</td>' :
        `<td data-group="${point.group}" title="Grupo ${point.group} · Puesto general ${point.overallPosition}">${point.overallPosition}</td>`;
    }).join('')}</tr>`;
  const groups = [...rowsByGroup].filter(([, players]) => players.length);
  return `<section class="section panel" aria-labelledby="history-heading">
    <div class="table-panel-heading history-heading"><h2 id="history-heading">Histórico de puestos</h2>
      <div class="history-tools">
        <div class="group-legend" aria-label="Colores de los grupos">${groupSizesForMonth(months[0]).map((_, index) => tag(index + 1)).join('')}</div>
        ${rangeButtons('history')}
      </div>
    </div>
    <div class="wide-scroll category-scroll table-scroll" tabindex="0" aria-label="Desplazar histórico de puestos">
      <table class="category-table history-table" style="--history-month-count:${months.length}" aria-label="Puestos y grupos de cada jugador por mes">
        <colgroup><col class="category-name"><col class="category-month-value" span="${months.length}"></colgroup>
        <thead><tr><th class="category-player category-name-cell" scope="col">Jugador</th>${months.map((month) =>
          `<th scope="col" title="${capitalize(monthLabel(month))}${month === now ? ' · Provisional' : ''}">${shortMonthLabel(month).replace(/^(\S{3})\S* /, '$1<br>')}${month === now ? '*' : ''}</th>`).join('')}</tr></thead>
        ${groups.map(([group, players]) => `<tbody data-group="${group}">
          ${tableGroupHeading('Grupo ' + group, months.length)}
          ${players.sort(comparePosition).map(playerRow).join('')}</tbody>`).join('')}
      </table>
    </div>
    ${months.includes(now) ? '<p class="table-hint">* Posición provisional del mes en curso.</p>' : ''}
  </section>`;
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
  const scoring = monthlyEvolutionMetric === 'score';
  const showCurrentScores = canSeeRound(state, state.clock.day);
  const first = firstMonthlyRecord(state);
  const months = evolutionMonths(evolutionEnd);
  const monthly = months.map((month) => monthlyRecord(state, month));
  const snapshots = monthly.map(({ ranked, archived }, monthIndex) => {
    const boundaries = historicalBoundaries(months[monthIndex]);
    return new Map(ranked.flatMap((rows, index) => rows.map((row) => [row.id, {
      group: archived ? boundaries.findIndex((end) => row.position != null && row.position <= end) + 1 : index + 1,
      position: row.position, overallPosition: row.overallPosition,
      average: months[monthIndex] !== now || showCurrentScores || row.id === state.player ? row.average : null
    }])));
  });
  const series = [...selectedPlayers].map((id) => ({
    id, points: snapshots.map((snapshot) => {
      const point = snapshot.get(id);
      return (scoring ? Number.isFinite(point?.average) : point?.position != null) ? point : null;
    })
  }));
  const periodSizes = months.map(groupSizesForMonth);
  const groupSizes = periodSizes[0].map((_, group) => Math.max(1, ...monthly.map(({ ranked }, index) => {
    const size = periodSizes[index][group];
    return Math.max(Number.isFinite(size) ? size : 0, ranked[group]?.length ?? 0);
  })));
  const groupsShown = new Set(series.flatMap(({ points }) => points.filter(Boolean).map(({ group }) => group)));
  const spansReorganization = periodSizes[0].length !== periodSizes.at(-1).length;
  const boundaries = !scoring && (groupsShown.size > 1 || spansReorganization) ? monthly.map(({ ranked, archived }, index) => {
    if (!archived) return cumulativeGroupSizes(ranked);
    const lastPosition = Math.max(0, ...ranked[0].map(({ overallPosition }) => overallPosition ?? 0));
    return historicalBoundaries(months[index]).map((end) => Math.min(end, lastPosition));
  }) : null;
  const overallMax = boundaries ? Math.max(2, ...boundaries.map((ends) => ends.at(-1)))
    : monthly.some(({ archived }) => archived)
    ? Math.max(10, ...snapshots.flatMap((snapshot) => [...snapshot.values()].map(({ overallPosition }) => overallPosition ?? 0)))
    : null;
  return `<header class="page-head head-split">
    <div><h1>Evolución</h1><p>El grupo y el puesto que ocupó cada jugador mes a mes. El mes en curso es provisional.</p></div>
    <div class="head-aside">${calendarControls('evolution', evolutionEnd === first, evolutionEnd === now)}</div></header>
    <section class="panel card" aria-labelledby="evolution-players" data-evolution-chart>
      <div class="chart-options"><h2 id="evolution-players">${scoring ? 'Puntos por mes' : 'Puestos por mes'}</h2>
      ${rangeButtons('chart')}</div>
      <div class="range" role="group" aria-label="Datos de la gráfica mensual">
        <button class="button" type="button" aria-pressed="${!scoring}" data-monthly-metric="position">Puesto</button>
        <button class="button" type="button" aria-pressed="${scoring}" data-monthly-metric="score">Puntos</button>
      </div>
      ${chartView(months, series, now, { groupSizes, overallMax, boundaries, scoring })}
    </section>
    ${evolutionPlayerPicker()}
    ${dailyEvolutionView(now)}
    ${evolutionTable(months, snapshots, now)}`;
}

const accessLabels = {
  none: 'Sin invitación', pending: 'Invitación pendiente', sending: 'Enviando', failed: 'Envío pendiente', ready: 'Acceso configurado'
};

function pendingInvitations() {
  const day = state.clock.day;
  const roster = rosterPlayers(state).filter(({ id, joinedOn, leftOn }) => {
    const access = playerAccess.players[id];
    return joinedOn <= day && (!leftOn || leftOn >= day) && access?.email &&
      ['sending', 'pending', 'failed'].includes(access.status);
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  if (!roster.length) return '';
  return `<details class="onboarding-option" id="onboarding-pending" ${accordions.get('onboarding-pending') ? 'open' : ''}>
    <summary>Invitaciones pendientes${icon('down')}</summary>
    <ul class="invitation-list">${roster.map(({ id }) => {
      const { email, status } = playerAccess.players[id];
      return `<li><div>${playerName(id)}<small>${escape(email)} · ${accessLabels[status]}</small></div>
        <button class="button button-small" type="button" data-resend-invite="${id}" aria-label="Reenviar invitación a ${escape(nameOf(id))}" ${status === 'sending' ? 'disabled' : ''}>Reenviar</button></li>`;
    }).join('')}</ul>
  </details>`;
}

function onboardingForms() {
  if (playerAccessError) return `<div class="onboarding-panel">
    <p class="form-error" role="alert">${escape(playerAccessError)}</p>
    <button class="button button-small" type="button" data-load-access>Volver a intentar</button>
  </div>`;
  if (!playerAccess) return '<p class="onboarding-panel muted" role="status">Cargando las invitaciones…</p>';

  const emailField = '<label><span class="field-label">Correo electrónico</span><input class="field-input" type="email" name="email" inputmode="email" autocomplete="off" maxlength="254" required></label>';
  const footer = '<button class="button button-primary" type="submit">Enviar invitación</button><p class="form-error" role="alert" hidden></p>';
  const options = playerAccess.history.map(({ id, name }) => '<option value="' + id + '">' + escape(name) + '</option>').join('');
  return `<div class="onboarding-panel">
    <details class="onboarding-option" id="onboarding-new" ${accordions.get('onboarding-new') ? 'open' : ''}>
      <summary>Alta de nuevo jugador${icon('down')}</summary>
      <form class="roster-form" data-invite-mode="new">
        <label><span class="field-label">Nombre del jugador</span><input class="field-input" name="playerName" type="text" maxlength="60" required></label>
        ${emailField}${footer}
      </form>
    </details>
    <details class="onboarding-option" id="onboarding-history" ${accordions.get('onboarding-history') ? 'open' : ''}>
      <summary>Activar jugador del histórico${icon('down')}</summary>
      ${options ? `<form class="roster-form" data-invite-mode="history">
        <label><span class="field-label">Jugador del histórico</span><select class="field-input" name="historyPlayer" required>
          <option value="">Selecciona un jugador</option>${options}
        </select></label>
        ${emailField}${footer}
      </form>` : '<p class="muted onboarding-empty">No hay jugadores del histórico pendientes de activar.</p>'}
    </details>
    ${pendingInvitations()}
  </div>`;
}

function invitationCell(id) {
  const access = playerAccess?.players[id];
  const status = accessLabels[access?.status ?? 'none'] ?? '—';
  return `<td class="invite-status">${playerAccess ? status : '—'}</td>`;
}

function adminRoster() {
  const day = state.clock.day;
  const { groups } = leagueMonth(state, day.slice(0, 7));
  const statusOrder = ({ joinedOn, leftOn }) => leftOn && leftOn < day ? 2 : joinedOn > day ? 1 : 0;
  const players = rosterPlayers(state).sort((a, b) =>
    statusOrder(a) - statusOrder(b) || a.name.localeCompare(b.name, 'es'));
  return `<section class="section panel" id="admin-roster" aria-labelledby="roster-title">
    <div class="table-panel-heading"><div><h2 id="roster-title" tabindex="-1">Jugadores</h2>
      <p class="muted">Las altas empiezan en G${groups.length}. Las bajas se hacen efectivas al cerrar el mes y conservan el histórico.</p></div></div>
    ${onboardingForms()}
    <p class="form-error roster-error" id="roster-error" role="alert" hidden></p>
    <div class="table-scroll wide-scroll" tabindex="0" aria-label="Desplazar listado de jugadores">
      <table class="wide-table roster-table" aria-label="Jugadores activos e inactivos">
        <thead><tr><th class="roster-number" scope="col" aria-label="Número de fila">#</th><th class="sticky-player" scope="col">Jugador</th><th scope="col">Estado</th><th scope="col">Grupo</th>
          <th scope="col">Alta</th><th scope="col">Baja</th><th scope="col">Acceso</th><th scope="col">Acción</th></tr></thead>
        <tbody>${players.map(({ id, joinedOn, leftOn }, index) => {
          const started = joinedOn <= day;
          const active = started && (!leftOn || leftOn >= day);
          const group = groupNumber(groups, id);
          const status = active ? leftOn ? 'Baja programada' : 'Activo' : started ? 'Inactivo' : 'Alta futura';
          const action = active ? `<button class="button button-small" type="button" data-departure="${id}" data-cancel="${Boolean(leftOn)}"
            aria-label="${leftOn ? 'Anular baja de' : 'Dar de baja a'} ${escape(nameOf(id))}">${leftOn ? 'Anular baja' : 'Dar de baja'}</button>` : '—';
          return `<tr${id === state.player ? ' class="is-self"' : ''}><td class="roster-number">${index + 1}</td><th class="sticky-player" scope="row">${playerLink(id)}</th>
            <td><span class="pill ${active && !leftOn ? 'pill-live' : status === 'Inactivo' ? 'pill-inactive' : ''}">${status}</span></td><td>${group ? tag(group) : '—'}</td>
            <td>${dateDisplay(joinedOn)}</td><td>${leftOn ? dateDisplay(leftOn) : '—'}</td>${invitationCell(id)}<td>${action}</td></tr>`;
        }).join('')}</tbody>
      </table>
    </div>
  </section>`;
}

function wordFields(id, word) {
  return `<p class="field-label" id="${id}-instructions">Cinco letras, sin acentos ni espacios.</p>
      <div class="tiles">${Array.from({ length: 5 }, (_, index) => `<input type="text" class="tile letter-field" name="letter" maxlength="1" pattern="[A-ZÑa-zñ]" required
        inputmode="text" enterkeyhint="${index < 4 ? 'next' : 'done'}" autocomplete="off" autocapitalize="characters" spellcheck="false" autocorrect="off"
        value="${escape(word?.[index] ?? '')}" placeholder="·" aria-label="Letra ${index + 1}" aria-describedby="${id}-instructions ${id}-error">`).join('')}</div>
      <div class="actions"><button class="button button-primary" type="button" data-save-word>${icon('check')} Guardar palabra</button>
        ${word ? '<span class="pill">' + icon('lock') + 'Guardada · En espera</span>' : ''}</div>`;
}

function wordForm(id, day, word, limit) {
  const historical = id === 'past-word-form';
  return `<form id="${id}" data-word-form data-day="${day}">
    ${historical ? `<div class="past-word-row"><label class="past-word-date"><span class="field-label">Fecha de la jornada</span>
      <input class="field-input" type="date" name="wordDay" value="${day}" max="${limit}" required></label>
      ${word ? tiles(word) : ''}</div>
      <div data-past-word-entry>${day && !word ? wordFields(id) : ''}</div>` : wordFields(id, word)}
    <p class="form-error" id="${id}-error" role="alert" hidden></p>
  </form>`;
}

function adminView() {
  const day = state.clock.day;
  const previous = dateShift(day, -1);
  const oldDay = pastWordDay !== null && pastWordDay <= previous ? pastWordDay : previous;
  const active = leagueMonth(state, day.slice(0, 7)).groups.flat();
  const pending = active.filter((id) => roundParticipation(id, day) === 'pending')
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
  return `<header class="page-head">
    <div class="context-line">${icon('settings')} Acceso del propietario</div>
    <h1>Administración</h1>
    <div class="actions"><button class="button community-control" type="button" data-open-community="reports"
      data-community-label="Problemas y sugerencias">Problemas y sugerencias${communityBadge('reports')}</button></div></header>
    <div class="admin-grid">
      <section class="panel card" aria-labelledby="word-form-title">
        <div class="card-top"><div class="card-title">${icon('grid')}<h2 id="word-form-title" tabindex="-1">Palabra del día</h2></div><span class="pill">#${gameNumber(day)}</span></div>
        <p class="card-desc">Registra la palabra del ${dayLabel(day)} entre las 06:00 de ese día y las 05:59 del día siguiente, hora de Galicia.</p>
        ${wordForm('word-form', day, state.todayWord)}
      </section>
      <section class="panel card" aria-labelledby="past-word-title">
        <div class="card-title"><h2 id="past-word-title">Palabra de un día anterior</h2></div>
        ${wordForm('past-word-form', oldDay, readWord(state, oldDay), previous)}
      </section>
    </div>
    <section class="section panel card" aria-labelledby="pending-results-title">
      <div class="chart-options"><h2 id="pending-results-title">Faltan por jugar hoy</h2>
        <span class="pill" aria-label="${pending.length} de ${active.length} inscritos">${pending.length}/${active.length}</span></div>
      ${pending.length ? `<ul class="pending-results-list">${pending.map((id) => `<li>${playerName(id)}</li>`).join('')}</ul>`
        : '<p class="muted">Ningún jugador pendiente de registrar el resultado.</p>'}
    </section>
    ${adminRoster()}`;
}

const views = { hoy: todayView, mes: monthView, evolucion: evolutionView, medallas: medalView, admin: adminView, ayuda: helpView, palabras: wordsView };

function navigationSnapshot() {
  return { view: current, selectedDay, selectedMonth, medalMonth, evolutionEnd,
    evolutionRange, monthlyEvolutionMetric, selectedPlayers: [...selectedPlayers], activeEvolutionPlayersOnly,
    dailyEvolutionMonth, dailyEvolutionMetric };
}

function rememberNavigation(method = 'replaceState', url = location.href) {
  history[method]({ wordleTaos: navigationSnapshot(), backTo }, '', url);
}

function rememberTransition(previous) {
  const method = backTo ? 'replaceState' : 'pushState';
  backTo = previous;
  rememberNavigation(method, '#' + current);
}

function restoreNavigation(entry, top = true) {
  if (!state || (location.hash === '#main' && top)) return;
  current = route();
  const saved = entry?.wordleTaos;
  if (saved?.view === current) {
    const today = state.clock.day;
    const month = today.slice(0, 7);
    const first = firstMonthlyRecord(state);
    const boundedMonth = (value, latest, earliest = first) =>
      validDay(value + '-01') && value >= earliest && value <= latest ? value : latest;
    selectedDay = validDay(saved.selectedDay) && saved.selectedDay >= firstDailyDate() && saved.selectedDay <= today ? saved.selectedDay : today;
    selectedMonth = boundedMonth(saved.selectedMonth, month);
    medalMonth = boundedMonth(saved.medalMonth, month);
    evolutionEnd = boundedMonth(saved.evolutionEnd, month);
    evolutionRange = ['6', '12', 'all'].includes(saved.evolutionRange) ? saved.evolutionRange : '6';
    monthlyEvolutionMetric = saved.monthlyEvolutionMetric === 'score' ? 'score' : 'position';
    selectedPlayers = new Set((saved.selectedPlayers ?? [state.player]).filter((id) => displayedPlayer(id)));
    activeEvolutionPlayersOnly = saved.activeEvolutionPlayersOnly === true;
    dailyEvolutionMonth = boundedMonth(saved.dailyEvolutionMonth, month, firstMonth(state));
    dailyEvolutionMetric = saved.dailyEvolutionMetric === 'score' ? 'score' : 'position';
  }
  render({ top });
  if (top && ['hoy', 'medallas', 'admin'].includes(current)) void refreshSnapshot();
  if (current === 'admin' && state.admin) void refreshPlayerAccess();
}

function render({ top = false, focus } = {}) {
  if (current === 'admin' && !state.admin) {
    current = 'hoy';
    rememberNavigation('replaceState', '#hoy');
  } else {
    rememberNavigation();
  }
  renderAccount();
  document.querySelector('.help-link')?.setAttribute('aria-current', current === 'ayuda' ? 'page' : 'false');
  renderNav();
  main.innerHTML = views[current]();
  if (current === 'admin') updateCommunityBadges(community.overview);
  if (top) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    main.focus({ preventScroll: true });
  } else if (focus) {
    main.querySelector(focus)?.focus({ preventScroll: true });
  }
}

function renderEvolutionPicker(control, focus) {
  const previousTop = control.closest('#evolution-player-picker').getBoundingClientRect().top;
  const listScroll = control.closest('.player-filters')?.scrollTop ?? 0;
  render({ focus });
  const picker = main.querySelector('#evolution-player-picker');
  picker.querySelector('.player-filters').scrollTop = listScroll;
  window.scrollBy({ top: picker.getBoundingClientRect().top - previousTop, behavior: 'instant' });
}

function jump(view, recordSameView = false, previous = navigationSnapshot()) {
  if (current !== view || recordSameView) {
    current = view;
    rememberTransition(previous);
  }
  render({ top: true });
  if (['hoy', 'medallas', 'admin'].includes(current)) void refreshSnapshot();
  if (current === 'admin' && state.admin) void refreshPlayerAccess();
}

function selectDay(day, focus) {
  const previous = navigationSnapshot();
  if (day !== selectedDay) {
    selectedDay = day;
    rememberTransition(previous);
  }
  render();
  (main.querySelector(focus) ?? main.querySelector('[data-period="day"][data-step="0"]'))?.focus({ preventScroll: true });
  if (day === state.clock.day) void refreshSnapshot();
}

function adjustPeriod(kind, step, source) {
  const buttons = '[data-period-source="' + source + '"] [data-period="' + kind + '"]';
  const focus = buttons + '[data-step="' + step + '"]:not(:disabled)';
  if (kind === 'day') {
    selectDay(step ? dateShift(selectedDay, step) : state.clock.day, focus);
    return;
  }
  const previous = navigationSnapshot();
  const month = state.clock.day.slice(0, 7);
  const before = kind === 'month' ? selectedMonth :
    kind === 'medal' ? medalMonth : kind === 'evolution' ? evolutionEnd : dailyEvolutionMonth;
  if (kind === 'month') selectedMonth = step ? monthShift(selectedMonth, step) : month;
  if (kind === 'medal') medalMonth = step ? monthShift(medalMonth, step) : month;
  if (kind === 'evolution') evolutionEnd = step ? monthShift(evolutionEnd, step) : month;
  if (kind === 'daily-evolution') dailyEvolutionMonth = step ? monthShift(dailyEvolutionMonth, step) : month;
  const after = kind === 'month' ? selectedMonth :
    kind === 'medal' ? medalMonth : kind === 'evolution' ? evolutionEnd : dailyEvolutionMonth;
  if (after !== before) rememberTransition(previous);
  render();
  (main.querySelector(focus) ??
    main.querySelector(buttons + '[data-step="0"]'))?.focus({ preventScroll: true });
}

document.addEventListener('click', async (event) => {
  const target = event.target.closest('button');
  const menu = document.getElementById('account-menu');
  if (menu?.open && !menu.contains(event.target)) menu.open = false;
  const link = event.target.closest('.brand, .help-link, .admin-link, #navigation a');
  if (link && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (state) jump(link.hash.slice(1));
    return;
  }
  if (!target) return;
  if (target.dataset.openCommunity && state && session) {
    const trigger = menu?.contains(target) ? menu.querySelector('summary') : target;
    if (menu) menu.open = false;
    void community.open(target.dataset.openCommunity, { trigger });
    return;
  }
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
  if (target.hasAttribute('data-request-recovery')) {
    if (working) return;
    if (menu?.contains(target) && state && session) openRecoveryDialog(menu);
    else {
      renderAccess('', false, { recover: true, email: main.querySelector('#login-form [name="email"]')?.value });
      main.querySelector('#recovery-email').focus();
    }
    return;
  }
  if (target.hasAttribute('data-close-recovery')) {
    if (working) return;
    const dialog = target.closest('dialog');
    if (dialog) dialog.close();
    else if (session) await startConnection();
    else {
      renderAccess('', false, { email: target.form.elements.email.value });
      main.querySelector('#login-form [name="email"]').focus();
    }
    return;
  }
  const { period, step, evolve, range, playerFilter, playerScope, dailyMetric, monthlyMetric, departure } = target.dataset;
  if (period) {
    adjustPeriod(period, Number(step), target.closest('.calendar-controls').dataset.periodSource);
  } else if (target.hasAttribute('data-theme-toggle')) {
    const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_STORAGE, theme);
    updateThemeButton();
  } else if (target.hasAttribute('data-paste-result')) {
    if (!working) await openPasteForm(target);
  } else if (target.hasAttribute('data-close-paste')) {
    if (!working) closePastePanel(target.closest('#result-form, #paste-notice'));
  } else if (target.hasAttribute('data-save-word')) {
    await saveEnteredWord(target);
  } else if (target.dataset.wordTab && current === 'palabras') {
    wordTab = target.dataset.wordTab;
    render({ focus: '[data-word-tab="' + wordTab + '"]' });
  } else if (evolve) {
    const previous = navigationSnapshot();
    selectedPlayers = new Set([evolve]);
    accordions.set('evolution-player-picker', false);
    evolutionEnd = current === 'hoy' ? selectedDay.slice(0, 7) : current === 'mes' ? selectedMonth
      : current === 'medallas' ? medalMonth : state.clock.day.slice(0, 7);
    const first = firstMonth(state);
    dailyEvolutionMonth = evolutionEnd < first ? first : evolutionEnd;
    jump('evolucion', true, previous);
  } else if (range) {
    evolutionRange = range;
    render({ focus: '[data-range-source="' + target.dataset.rangeSource + '"][data-range="' + range + '"]' });
  } else if (monthlyMetric) {
    monthlyEvolutionMetric = monthlyMetric;
    render({ focus: '[data-monthly-metric="' + monthlyMetric + '"]' });
  } else if (playerFilter) {
    if (selectedPlayers.has(playerFilter)) selectedPlayers.delete(playerFilter);
    else selectedPlayers.add(playerFilter);
    accordions.set('evolution-player-picker', true);
    renderEvolutionPicker(target, '[data-player-filter="' + playerFilter + '"]');
  } else if (target.hasAttribute('data-clear-players')) {
    selectedPlayers.clear();
    renderEvolutionPicker(target, '#evolution-player-picker summary');
  } else if (playerScope) {
    activeEvolutionPlayersOnly = playerScope === 'active';
    accordions.set('evolution-player-picker', true);
    renderEvolutionPicker(target, '[data-player-scope="' + playerScope + '"]');
  } else if (dailyMetric) {
    dailyEvolutionMetric = dailyMetric;
    render({ focus: '[data-daily-metric="' + dailyMetric + '"]' });
  } else if (target.hasAttribute('data-load-access') && current === 'admin') {
    if (working) return;
    target.blur();
    await refreshPlayerAccess();
  } else if (target.dataset.resendInvite && current === 'admin') {
    if (working) return;
    target.disabled = true;
    working = true;
    try {
      await submitInvitation({ mode: 'resend', playerId: target.dataset.resendInvite });
    } catch (error) {
      message(error.message);
    } finally {
      working = false;
      target.disabled = false;
    }
  } else if (departure && current === 'admin') {
    if (working) return;
    const cancel = target.dataset.cancel === 'true';
    if (!cancel && !window.confirm('¿Dar de baja a ' + nameOf(departure) + ' al finalizar el mes?')) return;
    target.disabled = true;
    working = true;
    try {
      const updated = await queryLeague(supabase, 'change_departure', { p_player_id: departure, p_cancel: cancel });
      replaceSnapshot(updated);
      const date = playerById(state, departure).leftOn;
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
  }
});

function updatePastWord(input) {
  const form = input.form;
  const day = validDay(input.value) && input.value <= input.max ? input.value : '';
  if (day === form.dataset.day) return;

  pastWordDay = day;
  form.dataset.day = day;
  const row = input.closest('.past-word-row');
  row.querySelector('.tiles')?.remove();
  const word = day ? readWord(state, day) : null;
  if (word) row.insertAdjacentHTML('beforeend', tiles(word));
  form.querySelector('[data-past-word-entry]').innerHTML = day && !word ? wordFields(form.id) : '';
  form.querySelector('.form-error').hidden = true;
}

main.addEventListener('change', (event) => {
  if (event.target.id === 'today-date') {
    const input = event.target;
    const day = input.value;
    if (!validDay(day) || day < input.min || day > input.max) input.value = selectedDay;
    else if (day !== selectedDay) selectDay(day, '#today-date');
  } else if (event.target.hasAttribute('data-word-order')) {
    wordOrder = event.target.value;
    render({ focus: '[data-word-order]' });
  } else if (event.target.name === 'historyPlayer' && playerAccess) {
    const player = playerAccess.history.find(({ id }) => id === Number(event.target.value));
    event.target.form.elements.email.value = playerAccess.players[player?.playerId]?.email ?? '';
  } else if (event.target.name === 'wordDay') {
    updatePastWord(event.target);
  }
});

main.addEventListener('toggle', (event) => {
  if (!event.target.isConnected) return;
  if (['categories', 'onboarding-new', 'onboarding-history', 'onboarding-pending', 'evolution-player-picker'].includes(event.target.id)) {
    accordions.set(event.target.id, event.target.open);
  }
  const group = Number(event.target.dataset.groupDetails);
  if (!group) return;
  const expanded = accordions.get(current);
  if (event.target.open) expanded?.add(group);
  else expanded?.delete(group);
}, true);

function fillLetters(input, value, composing = false) {
  const fields = [...input.form.querySelectorAll('input[name="letter"]')];
  const normalized = value.normalize('NFC');
  const upper = normalized.toLocaleUpperCase('es');
  const start = upper.length === 5 ? 0 : fields.indexOf(input);
  if (!/^[A-ZÑ]{1,5}$/u.test(upper) || normalized.length !== upper.length || upper.length + start > fields.length) {
    if (composing) return;
    input.value = '';
    issue(input.form, new Error('Usa solo letras de la A a la Z o Ñ, sin acentos ni espacios.'));
    return;
  }
  [...upper].forEach((letter, index) => { fields[start + index].value = letter; });
  input.form.querySelector('.form-error').hidden = true;
  const next = fields[Math.min(start + upper.length, fields.length - 1)];
  if (next !== input && document.activeElement === input) next.focus({ preventScroll: true });
}

main.addEventListener('beforeinput', (event) => {
  if (event.target.name === 'letter' && event.inputType === 'insertText' && event.data && !event.isComposing && event.cancelable) {
    event.preventDefault();
    fillLetters(event.target, event.data);
  }
});

main.addEventListener('input', (event) => {
  if (event.target.name === 'wordDay') {
    updatePastWord(event.target);
  } else if (event.target.name === 'letter' && event.target.value) {
    fillLetters(event.target, event.target.value, event.isComposing);
  }
});

main.addEventListener('compositionend', (event) => {
  if (event.target.name === 'letter' && event.target.value) fillLetters(event.target, event.target.value);
});

function closePastePanel(panel) {
  const trigger = main.querySelector('[data-paste-result]');
  pastedResults.delete(panel);
  panel.hidden = true;
  trigger.setAttribute('aria-expanded', 'false');
  trigger.focus();
}

function showPastedResult(form, text) {
  const draft = pastedResults.get(form);
  if (!draft) return;
  const summary = form.querySelector('output');
  const accept = form.querySelector('button[type="submit"]');
  const manual = form.querySelector('[data-paste-fallback]');
  draft.raw = null;
  accept.disabled = true;
  summary.textContent = '';
  try {
    const day = form.dataset.day;
    const attempt = parseResult(text, day);
    draft.raw = text;
    summary.innerHTML = `<span class="paste-game">La palabra del día #${gameNumber(day)}</span>
      <strong class="paste-score">${attempt}/6</strong>
      <span class="paste-date">${icon('calendar')}<time datetime="${day}">${dateDisplay(day)}</time></span>`;
    form.querySelector('.form-error').hidden = true;
    manual.hidden = true;
    form.elements.result.value = '';
    accept.disabled = false;
    accept.focus({ preventScroll: true });
  } catch (error) {
    issue(form, error);
    const retry = manual.hidden ? form.querySelector('[data-close-paste]') : form.elements.result;
    retry.focus({ preventScroll: true });
  }
}

async function openPasteForm(trigger) {
  const form = document.getElementById(trigger.getAttribute('aria-controls'));
  if (form.id === 'paste-notice' && !form.hidden) {
    closePastePanel(form);
    return;
  }
  form.hidden = false;
  trigger.setAttribute('aria-expanded', 'true');
  if (form.id === 'paste-notice') {
    form.querySelector('button').focus();
    return;
  }
  const draft = { raw: null };
  pastedResults.set(form, draft);
  const summary = form.querySelector('output');
  const manual = form.querySelector('[data-paste-fallback]');
  const input = form.elements.result;
  summary.textContent = '';
  input.value = '';
  form.querySelector('.form-error').hidden = true;
  form.querySelector('button[type="submit"]').disabled = true;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  manual.hidden = !ios;
  if (ios) {
    input.focus();
    return;
  }
  summary.textContent = 'Leyendo el portapapeles…';
  const current = () => form.isConnected && !form.hidden && pastedResults.get(form) === draft;
  try {
    const text = await navigator.clipboard.readText();
    if (current()) showPastedResult(form, text);
  } catch {
    if (!current()) return;
    summary.textContent = '';
    issue(form, new Error('El navegador no permitió leer el portapapeles. Pulsa Pegar resultado para volver a intentar o pégalo aquí.'));
    manual.hidden = false;
  }
}

main.addEventListener('paste', (event) => {
  if (!event.clipboardData) return;
  const text = event.clipboardData.getData('text');
  if (event.target.name === 'letter') {
    event.preventDefault();
    fillLetters(event.target, text);
  } else if (event.target.id === 'result-input') {
    event.preventDefault();
    showPastedResult(event.target.form, text);
  }
});

function showChartPoint(point) {
  const chart = point.closest('[data-evolution-chart]');
  chart.querySelector('.chart-marker[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  point.setAttribute('aria-pressed', 'true');
  const label = chart.querySelector('.chart-selection');
  const { pointPlayer, day, month, value } = point.dataset;
  label.innerHTML = playerName(pointPlayer) + ' · ' + escape(day ?? month) + ' · <strong>' + escape(value) + '</strong>';
  label.hidden = false;
}

main.addEventListener('click', (event) => {
  const point = event.target.closest('.chart-marker');
  if (point) showChartPoint(point);
});

main.addEventListener('keydown', (event) => {
  if (event.target.matches('.chart-marker') && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    showChartPoint(event.target);
  }
  if (event.target.name !== 'letter' || event.isComposing) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    if (event.target.value) event.target.nextElementSibling?.focus();
  } else if (event.key === 'Backspace' && !event.target.value) {
    event.target.previousElementSibling?.focus();
  }
});

main.addEventListener('focusin', (event) => {
  if (event.target.name === 'letter') event.target.select();
});

async function saveEnteredWord(button) {
  const form = button.form;
  if (working || !(current === 'admin' || (current === 'hoy' && form.id === 'today-word-form'))) return;
  if (!form.reportValidity()) return;
  const day = form.elements.wordDay?.value ?? form.dataset.day;
  working = true;
  button.disabled = true;
  try {
    const raw = [...form.querySelectorAll('input[name="letter"]')].map((field) => field.value).join('');
    replaceSnapshot(await queryLeague(supabase, 'save_word', { p_day: day, p_word: raw }));
    render();
    if (day >= state.clock.day) message('Palabra guardada. Se publicará al comenzar la próxima jornada.');
  } catch (error) {
    if (form.dataset.day === day) issue(form, error);
  } finally {
    working = false;
    button.disabled = false;
  }
}

main.addEventListener('submit', async (event) => {
  const form = event.target;
  event.preventDefault();
  if (working || form.hasAttribute('data-word-form') || form.dataset.recoverySent) return;
  working = true;
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    if (form.id === 'recovery-form') {
      await requestPasswordRecovery(form);
    } else if (form.id === 'login-form' || form.id === 'password-form') {
      await submitAccount(form);
    } else if (form.id === 'result-form') {
      const raw = pastedResults.get(form)?.raw;
      if (!raw) return;
      const day = form.dataset.day;
      const accountId = session?.user.id;
      parseResult(raw, day);
      const updated = await queryLeague(supabase, 'record_result', { p_day: day, p_shared_result: raw });
      if (!accountId || session?.user.id !== accountId) return;
      const attempt = updated.results[day]?.[updated.player];
      if (!attempt) throw new Error('No se ha podido confirmar el registro. Vuelve a intentarlo.');
      replaceSnapshot(updated);
      if (current === 'hoy' && state.admin && state.clock.day === day && !state.todayWord) {
        jump('admin');
        main.querySelector('#word-form-title').focus();
      } else {
        render({ focus: '[data-paste-result]' });
      }
      message('Resultado ' + attempt + '/6 guardado.');
    } else if (current === 'admin' && form.dataset.inviteMode) {
      const mode = form.dataset.inviteMode;
      const player = mode === 'new'
        ? { name: form.elements.playerName.value }
        : { historyId: Number(form.elements.historyPlayer.value) };
      await submitInvitation({ mode, email: form.elements.email.value, ...player });
    }
  } catch (error) {
    issue(form, error);
  } finally {
    working = false;
    if (submit) submit.disabled = Boolean(form.dataset.recoverySent) || (form.id === 'result-form' && !pastedResults.get(form)?.raw);
  }
});

window.addEventListener('popstate', (event) => {
  const previous = backTo;
  backTo = event.state?.backTo ?? null;
  if (previous && !backTo && event.state?.wordleTaos) {
    // Replace the single base entry with the most recent view before leaving the app.
    history.replaceState({ wordleTaos: previous, backTo: null }, '', '#' + previous.view);
  }
  restoreNavigation(history.state);
});
window.addEventListener('hashchange', () => {
  if (route() !== current) restoreNavigation(history.state);
});

window.addEventListener('storage', (event) => {
  if (event.key === THEME_STORAGE) {
    document.documentElement.dataset.theme = event.newValue === 'light' ? 'light' : 'dark';
    updateThemeButton();
  }
});

function recoveryForm(email = '', locked = false) {
  return `<form id="recovery-form" class="auth-form">
    <label class="field-label" for="recovery-email">Correo electrónico
      <input id="recovery-email" class="field-input" type="email" name="email" autocomplete="username" value="${escape(email)}" ${locked ? 'readonly' : 'required'}>
    </label>
    <p class="form-error" role="alert" hidden></p>
    <p class="muted" role="status" hidden></p>
    <div class="auth-actions">
      <button class="button button-primary" type="submit">Enviar enlace</button>
      <button class="button button-text" type="button" data-close-recovery>${locked ? 'Cerrar' : 'Volver a iniciar sesión'}</button>
    </div>
  </form>`;
}

function openRecoveryDialog(menu) {
  if (!session.user.email) {
    message('No hay un correo asociado a esta cuenta.');
    return;
  }
  menu.open = false;
  main.insertAdjacentHTML('beforeend', `<dialog class="panel card recovery-dialog" aria-labelledby="recovery-title">
    <h2 id="recovery-title">Restablecer contraseña</h2>${recoveryForm(session.user.email, true)}</dialog>`);
  const dialog = main.querySelector('.recovery-dialog');
  dialog.addEventListener('close', () => {
    dialog.remove();
    menu.querySelector('summary')?.focus();
  }, { once: true });
  dialog.showModal();
}

function renderAccess(error = '', loading = false, { recover = false, email = '' } = {}) {
  community.resetViewer();
  navigation.hidden = true;
  navigation.innerHTML = '';
  account.innerHTML = `<button class="button button-icon theme-button" type="button" id="theme-button" data-theme-toggle></button>`;
  updateThemeButton();
  const failure = error ? '<p class="form-error" role="alert">' + escape(error) + '</p>' : '';
  let content = '<p class="muted" role="status">Conectando con la liga…</p>';
  let title = 'LaPalabrita';
  if (!loading && session && passwordSetup) {
    title = passwordSetup === 'invite' ? 'Crea tu contraseña' : 'Nueva contraseña';
    content = `<form id="password-form" class="auth-form">
      <label class="field-label" for="password-email">Correo electrónico
        <input id="password-email" class="field-input" type="email" name="email" value="${escape(session.user.email ?? '')}" autocomplete="username" readonly>
      </label>
      <div>
        <label class="field-label" for="new-password">Nueva contraseña</label>
        <input id="new-password" class="field-input" type="password" name="password" autocomplete="new-password"
          minlength="${MIN_PASSWORD_LENGTH}" placeholder="Mínimo ${MIN_PASSWORD_LENGTH} caracteres" aria-describedby="password-requirements password-error" required>
        <p class="auth-hint muted" id="password-requirements">Usa al menos ${MIN_PASSWORD_LENGTH} caracteres. ${PASSWORD_CHARACTER_HINT}</p>
      </div>
      <label class="field-label" for="confirm-password">Repite la contraseña
        <input id="confirm-password" class="field-input" type="password" name="confirmation" autocomplete="new-password" minlength="${MIN_PASSWORD_LENGTH}" aria-describedby="password-error" required>
      </label>
      <p class="form-error" id="password-error" role="alert" hidden></p>
      <div class="auth-actions">
        <button class="button button-primary" type="submit">Guardar contraseña</button>
        <button class="button button-text" type="button" data-sign-out>Salir</button>
      </div>
    </form>`;
  } else if (!loading && recover) {
    title = 'Restablecer contraseña';
    content = failure + recoveryForm(email);
  } else if (!loading && session) {
    content = failure + '<div class="actions"><button type="button" class="button" data-connect>Volver a intentar</button><button type="button" class="button button-text" data-sign-out>Cerrar sesión</button></div>';
  } else if (!loading && !supabase) {
    content = failure + '<button type="button" class="button" data-connect>Volver a intentar</button>';
  } else if (!loading) {
    content = `<p class="muted">Entra con la cuenta de tu invitación.</p>${failure}
      <form id="login-form" class="auth-form">
        <label class="field-label">Correo electrónico
          <input class="field-input" type="email" name="email" value="${escape(email)}" autocomplete="username" required>
        </label>
        <div>
          <label class="field-label" for="login-password">Contraseña</label>
          <input id="login-password" class="field-input" type="password" name="password" autocomplete="current-password"
            aria-describedby="login-password-hint" required>
          <p class="auth-hint muted" id="login-password-hint">Al crear una contraseña, usa al menos ${MIN_PASSWORD_LENGTH} caracteres. ${PASSWORD_CHARACTER_HINT}</p>
        </div>
        <p class="form-error" role="alert" hidden></p>
        <div class="auth-actions">
          <button class="button button-primary" type="submit">Entrar en la liga</button>
          <button class="button button-text" type="button" data-request-recovery>¿Has olvidado tu contraseña?</button>
        </div>
      </form>`;
  }
  main.innerHTML = `<section class="panel card auth-card" aria-labelledby="auth-title"><h1 id="auth-title">${title}</h1>${content}</section>`;
}

function replaceSnapshot(snapshot, archive = state?.archive ?? null) {
  const changedDay = !state || state.clock.day !== snapshot.clock.day;
  const changedPlayer = !state || state.player !== snapshot.player;
  if (changedPlayer || (changedDay && dailyEvolutionMonth === state?.clock.day.slice(0, 7))) {
    dailyEvolutionMonth = snapshot.clock.day.slice(0, 7);
  }
  // Keep the administrator's current solution out of the published word collection.
  const words = Object.fromEntries(publishedWords(snapshot).map(({ day, word }) => [day, word]));
  const todayWord = snapshot.admin ? snapshot.words[snapshot.clock.day] ?? null : null;
  state = { ...snapshot, archive, words, todayWord };
  if (changedPlayer || changedDay) {
    selectedDay = state.clock.day;
    selectedMonth = selectedDay.slice(0, 7);
    medalMonth = selectedMonth;
    evolutionEnd = selectedMonth;
  }
  if (changedPlayer) {
    selectedPlayers = new Set([state.player]);
    activeEvolutionPlayersOnly = false;
    monthlyEvolutionMetric = 'position';
    dailyEvolutionMetric = 'position';
    playerAccess = null;
    playerAccessError = '';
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
        if (event === 'PASSWORD_RECOVERY' && session) {
          setPasswordSetup('recovery');
          state = null;
          if (!working) renderAccess();
        }
        if (event === 'SIGNED_IN' && state && previousAccount !== session?.user.id) {
          window.location.reload();
        }
        if (event === 'SIGNED_OUT') {
          state = null;
          playerAccess = null;
          playerAccessError = '';
          setPasswordSetup(null);
          renderAccess();
        }
      });
    }
    const { data, error } = await supabase.auth.getSession();
    if (error && !authLink) throw new Error('No se pudo recuperar tu sesión. Vuelve a intentarlo.');
    session = data?.session ?? null;
    if (authLink) {
      const { token, type, error: linkFailure } = authLink;
      authLink = null;
      const url = new URL(location.href);
      const hash = new URLSearchParams(url.hash.slice(1));
      if (['access_token', 'type', 'error', 'error_code'].some((key) => hash.has(key))) url.hash = '';
      for (const key of ['code', 'type', 'error', 'error_code', 'error_description']) url.searchParams.delete(key);
      history.replaceState(history.state, '', url.href);
      if (error || linkFailure || !session || !(passwordSetup || (token && session.access_token === token))) {
        setPasswordSetup(null);
        renderAccess(RECOVERY_LINK_ERROR, false, { recover: true });
        return;
      }
      setPasswordSetup(type === 'invite' ? 'invite' : 'recovery');
    } else if (session?.user.id && history.state?.passwordSetup?.accountId === session.user.id) {
      passwordSetup = history.state.passwordSetup.type;
    }
    if (!session || passwordSetup) renderAccess();
    else {
      const accountId = session.user.id;
      const [snapshot, archive] = await Promise.all([queryLeague(supabase), queryHistory(supabase)]);
      if (session?.user.id !== accountId) return;
      replaceSnapshot(snapshot, archive);
      community.resetViewer(accountId, state.admin);
      restoreNavigation(history.state, false);
    }
  } catch (error) {
    renderAccess(error.message);
  } finally {
    working = false;
    refreshCommunity();
  }
}

async function requestPasswordRecovery(form) {
  const email = form.closest('dialog') ? session?.user.email : form.elements.email.value.trim();
  if (!email) throw new Error('Introduce el correo de tu cuenta.');
  form.querySelector('.form-error').hidden = true;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: RECOVERY_REDIRECT });
  if (error && error.code !== 'user_not_found') {
    const limited = error.status === 429 || ['over_email_send_rate_limit', 'over_request_rate_limit'].includes(error.code);
    throw new Error(limited ? 'Se han solicitado demasiados enlaces. Espera un poco antes de volver a intentarlo.' :
      'No se pudo solicitar el enlace. Inténtalo más tarde.');
  }
  const status = form.querySelector('[role="status"]');
  status.textContent = 'Si el correo está registrado, recibirás un enlace para crear una nueva contraseña.';
  status.hidden = false;
  form.elements.email.readOnly = true;
  form.dataset.recoverySent = 'true';
}

function passwordSaveError(error) {
  if (error.code === 'same_password') return 'Elige una contraseña distinta de la anterior.';
  if (error.code !== 'weak_password') return 'No se pudo guardar la contraseña. Inténtalo de nuevo.';
  const minimum = /at least (\d+) characters/u.exec(error.message)?.[1];
  const groups = /one character of each: (.+?)\.(?:\s+Password|$)/u.exec(error.message)?.[1];
  const hints = [];
  if (minimum) hints.push(`Usa al menos ${minimum} caracteres.`);
  if (groups) hints.push(`Incluye al menos un carácter de cada grupo (${groups}).`);
  if (error.reasons?.includes('pwned')) hints.push('Elige otra contraseña. Esta se ha encontrado en filtraciones.');
  return hints.join(' ') || 'Elige una contraseña que cumpla los requisitos de seguridad.';
}

async function submitAccount(form) {
  if (form.id === 'password-form') {
    const password = form.elements.password.value;
    if ([...password].length < MIN_PASSWORD_LENGTH) throw new Error(`Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
    if (password !== form.elements.confirmation.value) throw new Error('Las contraseñas no coinciden.');
    if (!session || !passwordSetup) {
      renderAccess(RECOVERY_LINK_ERROR, false, { recover: true });
      return;
    }
    form.querySelector('.form-error').hidden = true;
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      if (['session_not_found', 'refresh_token_not_found', 'otp_expired'].includes(error.code)) {
        setPasswordSetup(null);
        renderAccess(RECOVERY_LINK_ERROR, false, { recover: true, email: form.elements.email.value });
        return;
      }
      throw new Error(passwordSaveError(error));
    }
    setPasswordSetup(null);
    message('Contraseña guardada.');
  } else {
    const { error } = await supabase.auth.signInWithPassword({
      email: form.elements.email.value.trim(),
      password: form.elements.password.value
    });
    if (error) throw new Error('No se pudo iniciar sesión. Comprueba tu correo y contraseña.');
  }
  await startConnection();
}

async function refreshPlayerAccess() {
  const owner = session?.user.id;
  try {
    const access = await queryLeague(supabase, 'player_access');
    if (!access || !Array.isArray(access.history) || !access.players) throw new Error('Invalid access list');
    if (session?.user.id !== owner) return;
    playerAccess = access;
    playerAccessError = '';
  } catch {
    if (session?.user.id !== owner) return;
    playerAccessError = 'No se pudieron cargar las invitaciones. Comprueba que está aplicado el SQL de altas.';
  }
  if (current === 'admin') {
    const roster = document.getElementById('admin-roster');
    if (roster && !roster.querySelector(':focus')) roster.outerHTML = adminRoster();
  }
}

async function submitInvitation(input) {
  const owner = session?.user.id;
  const result = await inviteLeaguePlayer(supabase, input);
  if (!owner || session?.user.id !== owner) return;
  const [snapshot, archive] = await Promise.allSettled([queryLeague(supabase), queryHistory(supabase)]);
  if (session?.user.id !== owner) return;
  if (snapshot.status === 'fulfilled') {
    replaceSnapshot(snapshot.value, archive.status === 'fulfilled' ? archive.value ?? state.archive : state.archive);
  }
  await refreshPlayerAccess();
  if (session?.user.id !== owner) return;
  const messages = {
    sent: 'Invitación enviada.',
    pending: 'La invitación está pendiente. Puedes reenviarla desde la ficha.',
    sending: 'Ya hay un envío en curso para este jugador.',
    ready: 'El jugador ya tiene acceso con su cuenta.',
  };
  if (current === 'admin') render({ focus: '#roster-title' });
  message(result.message ?? messages[result.status] ?? 'Revisa el estado de la ficha.');
}

async function refreshSnapshot() {
  const editing = () => main.querySelector(':is(#result-form, #paste-notice):not([hidden]), :is([data-invite-mode], [data-word-form]):focus-within, .recovery-dialog[open]');
  if (document.hidden || !state || !session || working || editing()) return;
  const previous = state;
  try {
    const updated = await queryLeague(supabase);
    if (!working && state === previous && !editing()) {
      replaceSnapshot(updated);
      render();
    }
  } catch {
    // Keep the last confirmed standings visible while offline.
  }
}

void startConnection();
document.addEventListener('visibilitychange', refreshSnapshot);
document.addEventListener('visibilitychange', refreshCommunity);
setInterval(() => {
  if (state && galiciaDay() !== state.clock.day) void refreshSnapshot();
  refreshCommunity();
}, 30_000);

function refreshCommunity() {
  if (state && session && !document.hidden) void community.refresh({ auto: true });
}
