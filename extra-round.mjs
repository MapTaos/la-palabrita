export const EXTRA_ROUND_DAY = '2026-12-28';

const startsAt = Date.parse(EXTRA_ROUND_DAY + 'T06:00:00+01:00');
const endsAt = Date.parse('2026-12-29T06:00:00+01:00');
const solution = 'INOCENTE';
const length = solution.length;
const storagePrefix = 'la-palabrita-extra-round:' + EXTRA_ROUND_DAY + ':';
const descriptions = { correct: 'posición correcta', present: 'otra posición', absent: 'sin coincidencia' };

function isOpen() {
  const now = Date.now();
  return now >= startsAt && now < endsAt;
}

function cleanGuess(value) {
  return value.normalize('NFC').toUpperCase()
    .replace(/[ÁÉÍÓÚÜ]/gu, (letter) => letter.normalize('NFD')[0])
    .replace(/[^A-ZÑ]/gu, '').slice(0, length);
}

function scoreGuess(guess) {
  const remaining = Array.from(solution);
  const scores = Array.from(guess, (letter, index) => {
    if (letter !== remaining[index]) return 'absent';
    remaining[index] = null;
    return 'correct';
  });
  return scores.map((score, index) => {
    if (score === 'correct') return score;
    const match = remaining.indexOf(guess[index]);
    if (match === -1) return score;
    remaining[match] = null;
    return 'present';
  });
}

function tiles(guess, scores = []) {
  return Array.from({ length }, (_, index) => {
    const score = scores[index];
    return `<span class="extra-tile"${score ? ' data-tile-score="' + score + '"' : ''}>${guess[index] ?? ''}</span>`;
  }).join('');
}

function readProgress(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    const guesses = Array.isArray(stored?.guesses)
      ? stored.guesses.filter((guess) => typeof guess === 'string' && guess.length === length && guess === cleanGuess(guess))
      : [];
    return { guesses, draft: typeof stored?.draft === 'string' ? cleanGuess(stored.draft) : '' };
  } catch {
    return { guesses: [], draft: '' };
  }
}

export function createExtraRound() {
  let owner = null;
  let openedAutomatically = false;
  let expiryTimer;
  let progress;
  let dialog;
  let form;
  let input;
  let board;
  let draft;
  let title;
  let finish;
  let feedback;
  let trigger;

  function solved() {
    return progress.guesses.includes(solution);
  }

  function save() {
    try {
      localStorage.setItem(storagePrefix + owner, JSON.stringify(progress));
    } catch {
      // Keep playing with the current page's progress if storage is unavailable.
    }
  }

  function updateDraft() {
    draft.innerHTML = tiles(progress.draft);
    input.value = progress.draft;
    form.querySelector('[type=submit]').disabled = progress.draft.length !== length;
  }

  function addGuess(guess) {
    const scores = scoreGuess(guess);
    const row = document.createElement('li');
    row.className = 'extra-tiles';
    row.innerHTML = tiles(guess, scores);
    for (const [index, tile] of Array.from(row.children).entries()) {
      tile.setAttribute('aria-label', guess[index] + ', ' + descriptions[scores[index]]);
      tile.setAttribute('role', 'img');
    }
    board.append(row);
    board.scrollTop = board.scrollHeight;
    return scores;
  }

  function showFinish() {
    title.textContent = '¡¡INOCENTE!!';
    title.classList.add('extra-round-reveal');
    form.hidden = true;
    finish.hidden = false;
    feedback.textContent = '';
    if (trigger) trigger.hidden = true;
    title.focus();
  }

  function createDialog() {
    dialog = document.createElement('dialog');
    dialog.className = 'panel extra-round';
    dialog.setAttribute('aria-labelledby', 'extra-round-title');
    dialog.innerHTML = `
      <button class="button button-icon extra-round-close" type="button" aria-label="Cerrar ronda" autofocus>×</button>
      <h2 id="extra-round-title" tabindex="-1">Te falta completar esta ronda</h2>
      <ol class="extra-board" aria-label="Intentos anteriores"></ol>
      <form class="extra-guess-form">
        <div class="extra-tiles" aria-hidden="true"></div>
        <label class="sr-only" for="extra-guess">Palabra de ocho letras</label>
        <input class="field-input" type="text" id="extra-guess" maxlength="${length}" placeholder="Escribe ocho letras"
          autocapitalize="characters" autocomplete="off" spellcheck="false" enterkeyhint="go">
        <button class="button button-primary" type="submit" disabled>Comprobar</button>
      </form>
      <p class="sr-only" role="status"></p>
      <div class="extra-round-finish" hidden>
        <p>Tu resultado de hoy ya está guardado.</p>
        <button class="button button-primary" type="button">Volver a la liga</button>
      </div>`;
    document.body.append(dialog);
    title = dialog.querySelector('h2');
    board = dialog.querySelector('ol');
    form = dialog.querySelector('form');
    input = form.querySelector('input');
    draft = form.querySelector('.extra-tiles');
    finish = dialog.querySelector('.extra-round-finish');
    feedback = dialog.querySelector('[role=status]');
    dialog.querySelector('.extra-round-close').onclick = () => dialog.close();
    finish.querySelector('button').onclick = () => dialog.close();
    input.addEventListener('input', (event) => {
      if (event.isComposing) return;
      progress.draft = cleanGuess(input.value);
      updateDraft();
      save();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!isOpen()) {
        sync();
        return;
      }
      const guess = cleanGuess(input.value);
      if (guess.length !== length || solved()) return;
      progress.guesses.push(guess);
      progress.draft = '';
      save();
      const scores = addGuess(guess);
      if (solved()) {
        showFinish();
      } else {
        const summary = scores.map((score, index) => guess[index] + ', ' + descriptions[score]);
        feedback.textContent = 'Intento ' + progress.guesses.length + '. ' + summary.join('. ');
        updateDraft();
        input.focus();
      }
    });
  }

  function show() {
    if (!isOpen() || !owner || solved() || document.querySelector('dialog[open]')) return;
    if (!dialog) createDialog();
    title.textContent = 'Te falta completar esta ronda';
    title.classList.remove('extra-round-reveal');
    finish.hidden = true;
    form.hidden = false;
    board.replaceChildren();
    feedback.textContent = '';
    progress.guesses.forEach(addGuess);
    updateDraft();
    dialog.showModal();
    board.scrollTop = board.scrollHeight;
    openedAutomatically = true;
  }

  function sync({ player = null, autoOpen = false } = {}) {
    const nextOwner = isOpen() ? player : null;
    if (owner !== nextOwner) {
      dialog?.close();
      clearTimeout(expiryTimer);
      owner = nextOwner;
      openedAutomatically = false;
      if (owner) {
        progress = readProgress(storagePrefix + owner);
        expiryTimer = setTimeout(() => sync(), Math.max(0, endsAt - Date.now()));
      }
    }
    trigger = document.querySelector('[data-extra-round]');
    if (trigger) {
      trigger.hidden = !owner || solved();
      trigger.onclick = show;
    }
    if (owner && autoOpen && !openedAutomatically) show();
  }

  return { sync };
}
