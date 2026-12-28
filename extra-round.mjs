export const EXTRA_ROUND_DAY = '2026-12-28';

const endsAt = Date.parse('2026-12-29T06:00:00+01:00');
const solution = 'INOCENTE';
const letters = Array.from(solution);
const isVowel = (letter) => 'AEIOU'.includes(letter);
const consonants = letters.filter((letter) => !isVowel(letter));
const storagePrefix = 'la-palabrita-extra-round:' + EXTRA_ROUND_DAY + ':';
const blankProgress = () => ({ entries: consonants.map(() => ''), solved: false });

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
  let expired = false;
  let expiryTimer;
  let progress;
  let practice;
  let panel;
  let form;
  let fields;
  let title;
  let finish;
  let feedback;
  let trigger;
  let testTrigger;

  function hide() {
    if (panel) panel.hidden = true;
    practice = null;
  }

  function save() {
    if (practice) return;
    try {
      localStorage.setItem(storagePrefix + owner, JSON.stringify(progress));
    } catch {
      // Keep playing with the current page's progress if storage is unavailable.
    }
  }

  function readEntries() {
    const active = practice ?? progress;
    active.entries = fields.map((field) => {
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
    if (!practice && trigger) trigger.hidden = true;
    title.focus();
  }

  function checkRound(event) {
    event.preventDefault();
    if (!owner || expired) return;
    readEntries();
    const active = practice ?? progress;
    const empty = active.entries.indexOf('');
    if (empty !== -1) {
      feedback.textContent = 'Completa las cuatro casillas con consonantes.';
      fields[empty].focus();
    } else {
      active.solved = active.entries.every((letter, index) => letter === consonants[index]);
      if (active.solved) {
        showFinish();
      } else {
        fields.forEach((field, index) => {
          const correct = active.entries[index] === consonants[index];
          field.dataset.checked = correct ? 'correct' : 'incorrect';
          field.setAttribute('aria-invalid', String(!correct));
        });
        feedback.textContent = 'Revisa las consonantes marcadas y vuelve a comprobar.';
      }
    }
    save();
  }

  function createPanel() {
    panel = document.createElement('section');
    panel.className = 'panel extra-round';
    panel.setAttribute('aria-labelledby', 'extra-round-title');
    panel.innerHTML = `
      <button class="button button-icon extra-round-close" type="button" aria-label="Cerrar ronda">×</button>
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
    document.getElementById('main').before(panel);
    title = panel.querySelector('h2');
    form = panel.querySelector('form');
    fields = Array.from(form.querySelectorAll('input'));
    finish = panel.querySelector('.extra-round-finish');
    feedback = form.querySelector('[role=status]');
    panel.querySelector('.extra-round-close').onclick = hide;
    finish.querySelector('button').onclick = hide;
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

  function show(test = false) {
    if (!owner || expired || (!test && progress.solved)) return;
    if (!test && panel && !panel.hidden) return;
    if (!panel) createPanel();
    if (test) practice = blankProgress();
    const active = practice ?? progress;
    title.textContent = 'Te falta completar esta ronda';
    title.classList.remove('extra-round-reveal');
    finish.hidden = true;
    finish.querySelector('p').textContent = test ? 'Prueba completada.' : 'Tu resultado de hoy ya está guardado.';
    form.hidden = false;
    feedback.textContent = '';
    fields.forEach((field, index) => {
      field.value = active.entries[index];
      delete field.dataset.checked;
      field.removeAttribute('aria-invalid');
    });
    panel.hidden = false;
    if (!test) openedAutomatically = true;
    panel.scrollIntoView({ block: 'nearest' });
  }

  function sync({ player = null, tester = null, autoOpen = false, resume = false } = {}) {
    const nextOwner = expired ? null : player ?? tester;
    if (owner !== nextOwner) {
      hide();
      clearTimeout(expiryTimer);
      owner = nextOwner;
      openedAutomatically = false;
      if (owner) {
        progress = readProgress(storagePrefix + owner);
        const remaining = endsAt - Date.now();
        if (remaining > 0 && remaining <= 86_400_000) {
          expiryTimer = setTimeout(() => {
            expired = true;
            sync();
          }, remaining);
        }
      }
    }
    trigger = document.querySelector('[data-extra-round]');
    if (trigger) {
      trigger.hidden = !owner || !player || progress.solved;
      trigger.onclick = () => show();
    }
    testTrigger = document.querySelector('[data-extra-round-test]');
    if (testTrigger) {
      testTrigger.hidden = !owner || !tester;
      testTrigger.onclick = () => show(true);
    }
    const resetTrigger = document.querySelector('[data-extra-round-reset]');
    const status = document.querySelector('[data-extra-round-status]');
    const canReset = Boolean(owner && player && tester);
    if (resetTrigger) resetTrigger.hidden = !canReset;
    if (status) {
      status.hidden = !canReset;
      if (canReset) status.textContent = progress.solved
        ? 'Ronda completada en este navegador.'
        : 'Ronda pendiente en este navegador.';
    }
    if (owner && player && autoOpen && (resume || !openedAutomatically)) show();
  }

  function reset() {
    if (!owner || expired) return false;
    hide();
    progress = blankProgress();
    openedAutomatically = false;
    save();
    return true;
  }

  return { sync, reset };
}
