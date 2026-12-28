export const EXTRA_ROUND_DAY = '2026-12-28';

const startsAt = Date.parse(EXTRA_ROUND_DAY + 'T06:00:00+01:00');
const endsAt = Date.parse('2026-12-29T06:00:00+01:00');
const solution = 'INOCENTE';
const letters = Array.from(solution);
const isVowel = (letter) => 'AEIOU'.includes(letter);
const consonants = letters.filter((letter) => !isVowel(letter));
const storagePrefix = 'la-palabrita-extra-round:' + EXTRA_ROUND_DAY + ':';

function isOpen() {
  const now = Date.now();
  return now >= startsAt && now < endsAt;
}

function readConsonant(value) {
  return value.normalize('NFC').toUpperCase().match(/[B-DF-HJ-NP-TV-ZÑ]/u)?.[0] ?? '';
}

function readProgress(key) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {
    // The round is also playable without browser storage.
  }
  return {
    entries: consonants.map((_, index) => {
      const entry = saved?.entries?.[index];
      return typeof entry === 'string' ? readConsonant(entry) : '';
    }),
    solved: saved?.solved === true || (Array.isArray(saved?.guesses) && saved.guesses.includes(solution))
  };
}

function boardMarkup() {
  return letters.map((letter, index) => isVowel(letter)
    ? '<span class="extra-tile extra-vowel">' + letter + '</span>'
    : '<input class="extra-tile extra-consonant" type="text" aria-label="Consonante, casilla ' + (index + 1) +
      '" maxlength="1" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false">'
  ).join('');
}

export function createExtraRound() {
  let owner = null;
  let openedAutomatically = false;
  let expiryTimer;
  let progress;
  let dialog;
  let form;
  let fields;
  let title;
  let finish;
  let feedback;
  let trigger;

  function save() {
    try {
      localStorage.setItem(storagePrefix + owner, JSON.stringify(progress));
    } catch {
      // Keep playing with the current page's progress if storage is unavailable.
    }
  }

  function readEntries() {
    progress.entries = fields.map((field) => {
      const letter = readConsonant(field.value);
      if (field.value !== letter) field.value = letter;
      return letter;
    });
  }

  function showFinish() {
    title.textContent = '¡¡INOCENTE!!';
    title.classList.add('extra-round-reveal');
    form.hidden = true;
    finish.hidden = false;
    if (trigger) trigger.hidden = true;
    title.focus();
  }

  function checkRound(event) {
    event.preventDefault();
    if (!isOpen()) {
      sync();
      return;
    }
    readEntries();
    const empty = progress.entries.indexOf('');
    if (empty !== -1) {
      feedback.textContent = 'Completa las cuatro casillas con consonantes.';
      fields[empty].focus();
    } else {
      progress.solved = progress.entries.every((letter, index) => letter === consonants[index]);
      if (progress.solved) {
        showFinish();
      } else {
        fields.forEach((field, index) => {
          const correct = progress.entries[index] === consonants[index];
          field.dataset.checked = correct ? 'correct' : 'incorrect';
          field.setAttribute('aria-invalid', String(!correct));
        });
        feedback.textContent = 'Revisa las consonantes marcadas y vuelve a comprobar.';
      }
    }
    save();
  }

  function createDialog() {
    dialog = document.createElement('dialog');
    dialog.className = 'panel extra-round';
    dialog.setAttribute('aria-labelledby', 'extra-round-title');
    dialog.innerHTML = `
      <button class="button button-icon extra-round-close" type="button" aria-label="Cerrar ronda" autofocus>×</button>
      <h2 id="extra-round-title" tabindex="-1">Te falta completar esta ronda</h2>
      <form class="extra-guess-form">
        <p>Escribe una consonante en cada casilla vacía.</p>
        <div class="extra-tiles">${boardMarkup()}</div>
        <p class="form-error extra-feedback" role="status"></p>
        <button class="button button-primary" type="submit">Comprobar</button>
      </form>
      <div class="extra-round-finish" hidden>
        <p>Tu resultado de hoy ya está guardado.</p>
        <button class="button button-primary" type="button">Volver a la liga</button>
      </div>`;
    document.body.append(dialog);
    title = dialog.querySelector('h2');
    form = dialog.querySelector('form');
    fields = Array.from(form.querySelectorAll('input'));
    finish = dialog.querySelector('.extra-round-finish');
    feedback = form.querySelector('[role=status]');
    dialog.querySelector('.extra-round-close').onclick = () => dialog.close();
    finish.querySelector('button').onclick = () => dialog.close();
    fields.forEach((field, index) => {
      const update = () => {
        readEntries();
        delete field.dataset.checked;
        field.removeAttribute('aria-invalid');
        feedback.textContent = '';
        save();
        if (field.value && document.activeElement === field) fields[index + 1]?.focus();
      };
      field.addEventListener('focus', () => field.select());
      field.addEventListener('compositionend', update);
      field.addEventListener('input', (event) => {
        if (!event.isComposing) update();
      });
    });
    form.addEventListener('submit', checkRound);
  }

  function show() {
    if (document.hidden || !isOpen() || !owner || progress.solved || document.querySelector('dialog[open]')) return;
    if (!dialog) createDialog();
    title.textContent = 'Te falta completar esta ronda';
    title.classList.remove('extra-round-reveal');
    finish.hidden = true;
    form.hidden = false;
    feedback.textContent = '';
    fields.forEach((field, index) => {
      field.value = progress.entries[index];
      delete field.dataset.checked;
      field.removeAttribute('aria-invalid');
    });
    dialog.showModal();
    openedAutomatically = true;
  }

  function sync({ player = null, autoOpen = false, resume = false } = {}) {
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
      trigger.hidden = !owner || progress.solved;
      trigger.onclick = show;
    }
    if (owner && autoOpen && (resume || !openedAutomatically)) show();
  }

  return { sync };
}
