const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Madrid' });
const messagePrivacy = 'Tu mensaje lo recibe el administrador de MapTaos. Solo tú y el administrador podéis ver la conversación. Para eliminarla, pulsa «Borrar conversación» y confirma. Se borrarán todos los mensajes para ambos. La acción es definitiva.';

function noticeTextFromHtml(html) {
  const clipboard = document.createElement('template');
  clipboard.innerHTML = html;
  const runs = [];
  const append = (text, bold = false) => {
    if (!text) return;
    const last = runs.at(-1);
    if (last?.bold === bold) last.text += text;
    else runs.push({ text, bold });
  };
  const newLine = () => {
    const last = runs.at(-1);
    if (last && !last.text.endsWith('\n')) append('\n');
  };
  function read(node, inheritedBold = false) {
    if (node.nodeType === Node.TEXT_NODE) {
      append(node.data.replace(/[ \t\r\n\f]+/g, ' '), inheritedBold);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches('script, style, template, title')) return;
    if (node.matches('br')) {
      append('\n');
      return;
    }
    const block = node.matches('p, div, li, blockquote, h1, h2, h3, h4, h5, h6');
    const weight = node.style?.fontWeight;
    const bold = weight ? weight === 'bold' || weight === 'bolder' || Number(weight) >= 600
      : inheritedBold || node.matches('b, strong, h1, h2, h3, h4, h5, h6');
    if (block) newLine();
    for (const child of node.childNodes) read(child, bold);
    if (block) newLine();
  }
  for (const node of clipboard.content.childNodes) read(node);
  if (!runs.some(({ text, bold }) => bold && text.trim())) return '';
  return runs.map(({ text, bold }) => bold ? text.replace(/\S(?:[^\r\n]*\S)?/g, '**$&**') : text)
    .join('').replace(/ *(\r?\n) */g, '$1').trim();
}

export function createCommunity({ request, onStatus, canOpenNotice, notify, escape }) {
  let viewer;
  let overview;
  let active;
  let openedNotice;
  let latestRefresh = 0;
  let busy = false;
  let returnFocus;

  const dialog = document.createElement('dialog');
  dialog.className = 'panel card community-dialog';
  dialog.setAttribute('aria-labelledby', 'community-title');
  document.body.append(dialog);

  const errorLine = '<p class="form-error" role="alert" hidden></p>';
  const date = (value) => escape(dateFormat.format(new Date(value)));
  const formatNotice = (body) => escape(body).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const textarea = (label, description) => `<label class="field-label">${label}<textarea name="body" maxlength="2500"
    ${description ? `aria-describedby="${description}"` : ''} required></textarea></label>`;

  function display(title, content, closeLabel = 'Cerrar') {
    dialog.innerHTML = `<header class="community-heading"><h2 id="community-title" tabindex="-1">${title}</h2>
      <button class="button button-small" type="button" data-community="close">${closeLabel}</button></header>
      ${errorLine}${content}`;
    dialog.querySelector('#community-title').focus();
  }

  function showError(text) {
    const field = dialog.querySelector('.form-error');
    field.textContent = text;
    field.hidden = false;
  }

  function resetViewer(key, admin = false) {
    if (viewer?.key === key) return;
    if (dialog.open) dialog.close();
    active = null;
    busy = false;
    viewer = key ? { key, admin } : undefined;
    overview = undefined;
    openedNotice = undefined;
    latestRefresh++;
    onStatus();
  }

  async function refresh({ auto = false } = {}) {
    if (!viewer) return;
    const owner = viewer;
    const sequence = ++latestRefresh;
    try {
      const updated = await request('communications');
      if (viewer !== owner || latestRefresh !== sequence) return;
      overview = updated;
      onStatus(overview);
      const notice = overview?.notice;
      if (auto && notice && !notice.seen && openedNotice !== noticeKey(notice) && !dialog.open && canOpenNotice()) {
        void open('notice', { cached: true, trigger: document.activeElement });
      }
      const context = active;
      if (auto && context?.report && !busy) {
        const id = context.report;
        const report = await request('report', { p_report: id });
        if (active === context && context.report === id && !busy && latestRefresh === sequence &&
            lastMessageId(report) !== context.lastMessage) {
          await showThread(id, context, report);
        }
      }
    } catch (error) {
      if (!auto) throw error;
    }
  }

  const noticeKey = (notice) => notice.id + ':' + notice.revision;
  const lastMessageId = (report) => report.latestId ?? report.messages?.at(-1)?.id ?? null;

  function showNotice() {
    const notice = overview?.notice;
    active.notice = notice;
    if (notice) openedNotice = noticeKey(notice);
    const message = notice ? `<article class="community-notice"><time datetime="${escape(notice.publishedAt)}">${date(notice.publishedAt)}</time>
      <p class="community-body">${formatNotice(notice.body)}</p></article>` : '<p class="muted">No hay avisos activos.</p>';
    const adminForm = viewer.admin ? `<details class="community-manager"><summary>Administrar avisos</summary>
      <form class="community-form" data-community-form="publish">
        ${textarea('Nuevo aviso', 'notice-bold-hint')}
        <p id="notice-bold-hint" class="muted">Usa <code>**texto**</code> para escribir en negrita.</p>
        <div class="actions"><button type="submit" class="button button-primary">Publicar aviso</button></div>
      </form>
      ${notice ? `<div class="actions">
        <button type="button" class="button" data-community="deactivate">Desactivar aviso</button>
      </div>` : ''}</details>` : '';
    display('Avisos', message + adminForm, notice ? 'Cerrar aviso' : 'Cerrar');
  }

  async function showReports(context) {
    context.report = null;
    context.lastMessage = null;
    const title = viewer.admin ? 'Problemas y sugerencias' : 'Conversación con el administrador';
    display(title, '<p class="muted" role="status">Cargando conversaciones…</p>');
    const reports = await request('reports');
    if (active !== context) return;
    if (!viewer.admin) {
      if (reports.length) await showThread(reports[0].id, context);
      else display(title, messageForm('report_create'));
      return;
    }
    const list = reports.length ? `<ul class="community-list">${reports.map((report) =>
      `<li><button class="button" type="button" data-report="${escape(report.id)}">
        ${report.unread ? '<span class="community-unread" aria-label="Mensaje nuevo">⚠</span>' : ''}
        <span class="community-summary"><strong>${escape(report.player)}</strong>
          <span>${escape(report.subject)}</span></span>
        <time datetime="${escape(report.updatedAt)}">${date(report.updatedAt)}</time>
      </button></li>`).join('')}</ul>` : '<p class="muted">Todavía no hay mensajes de jugadores.</p>';
    display(title, list);
  }

  function messageForm(action) {
    const description = viewer.admin ? null : 'message-privacy';
    return `<form class="community-form" data-community-form="${action}">
      ${description ? `<p class="muted message-privacy" id="${description}">${messagePrivacy}</p>` : ''}
      ${textarea(viewer.admin ? 'Respuesta' : 'Mensaje para el administrador', description)}
      <div class="actions"><button type="submit" class="button button-primary">${viewer.admin ? 'Enviar respuesta' : 'Enviar mensaje'}</button></div>
    </form>`;
  }

  async function showThread(id, context, updated) {
    const report = updated ?? await request('report', { p_report: id });
    if (active !== context) return;
    const draft = updated ? dialog.querySelector('textarea[name="body"]') : null;
    const restoreFocus = draft && document.activeElement === draft;
    context.report = id;
    context.lastMessage = lastMessageId(report);
    const messages = (report.messages ?? []).slice(-5);
    display(viewer.admin ? escape(report.player) : 'Conversación con el administrador', `
      ${viewer.admin ? '<button type="button" class="button button-small" data-community="reports">Volver a mensajes</button>' : ''}
      ${messages.length === 5 ? '<p class="muted">Últimos 5 mensajes</p>' : ''}
      ${messages.length ? `<ol class="community-messages">${messages.map((entry) => `<li class="${entry.mine ? 'mine' : ''}">
        <div><strong>${entry.mine ? 'Tú' : viewer.admin ? escape(report.player) : 'Administrador'}</strong>
          <time datetime="${escape(entry.sentAt)}">${date(entry.sentAt)}</time></div>
        <p class="community-body">${escape(entry.body)}</p>
      </li>`).join('')}</ol>` : '<p class="muted">No hay mensajes en esta conversación.</p>'}
      ${messageForm('report_reply')}
      ${messages.length ? '<div class="actions"><button type="button" class="button button-small" data-community="clear-report">Borrar conversación</button></div>' : ''}`);
    if (draft) {
      const field = dialog.querySelector('textarea[name="body"]');
      field.value = draft.value;
      if (restoreFocus) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(draft.selectionStart, draft.selectionEnd);
      }
    }
    if (context.lastMessage) {
      try {
        await request('report_seen', { p_report: id, p_message: context.lastMessage });
        if (active === context) await refresh();
      } catch {
        // The pending indicator remains until the read receipt is confirmed.
      }
    }
  }

  async function open(kind, { cached = false, trigger } = {}) {
    if (!viewer || dialog.open) return;
    const context = { kind };
    active = context;
    busy = false;
    returnFocus = trigger;
    display(kind === 'notice' ? 'Avisos' : 'Problemas y sugerencias', '<p class="muted" role="status">Cargando…</p>');
    dialog.showModal();
    dialog.querySelector('#community-title').focus();
    try {
      if (kind === 'notice') {
        if (!cached) await refresh();
        if (active === context) showNotice();
      } else {
        await showReports(context);
      }
    } catch (error) {
      if (active === context) {
        display(kind === 'notice' ? 'Avisos' : 'Problemas y sugerencias', '');
        showError(error.message);
      }
    }
  }

  async function run(button, task) {
    if (!active || busy) return;
    const context = active;
    busy = true;
    button.disabled = true;
    dialog.querySelector('.form-error').hidden = true;
    try {
      await task(context);
    } catch (error) {
      if (active === context) showError(error.message);
    } finally {
      if (active === context) busy = false;
      button.disabled = false;
    }
  }

  async function manageNotice(action, context, body = null) {
    await request('notice_manage', { p_action: action, p_body: body,
      p_notice: context.notice?.id ?? null, p_revision: context.notice?.revision ?? null });
    if (active !== context) return;
    if (action === 'publish') dialog.querySelector('[data-community-form="publish"]').reset();
    await refresh();
    if (active === context) showNotice();
  }

  dialog.addEventListener('cancel', (event) => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) {
      active = null;
      busy = false;
      dialog.replaceChildren();
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = undefined;
    }
  });
  dialog.addEventListener('paste', (event) => {
    const field = event.target;
    if (!field.matches('[data-community-form="publish"] textarea')) return;
    const html = event.clipboardData?.getData('text/html');
    if (!html) return;
    const text = noticeTextFromHtml(html);
    if (!text) return;
    event.preventDefault();
    const start = field.selectionStart;
    const end = field.selectionEnd;
    if (field.value.length - (end - start) + text.length > field.maxLength) {
      showError('El aviso supera los 2500 caracteres. Acorta el texto y vuelve a pegarlo.');
      return;
    }
    field.setRangeText(text, start, end, 'end');
    dialog.querySelector('.form-error').hidden = true;
  });
  dialog.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || busy || !active) return;
    const action = button.dataset.community;
    if (action === 'close') {
      void run(button, async (context) => {
        if (context.notice && !context.notice.seen) {
          const { id, revision } = context.notice;
          await request('notice_seen', { p_notice: id, p_revision: revision });
          if (active !== context) return;
          const previous = overview?.notice;
          if (previous?.id === id && previous.revision === revision) {
            overview = { ...overview, notice: { ...previous, seen: true } };
            onStatus(overview);
          }
          void refresh({ auto: true });
        }
        if (active === context) dialog.close();
      });
    } else if (button.dataset.report) {
      void run(button, (context) => showThread(button.dataset.report, context));
    } else if (action === 'reports') {
      void run(button, (context) => showReports(context));
    } else if (action === 'clear-report' && window.confirm('¿Borrar todos los mensajes de esta conversación para el jugador y el administrador? Esta acción es permanente.')) {
      void run(button, async (context) => {
        await request('report_clear', { p_report: context.report, p_last_message: context.lastMessage });
        if (active !== context) return;
        notify('Conversación borrada para ambos.');
        void refresh({ auto: true });
        await showReports(context);
      });
    } else if (action === 'deactivate' && window.confirm('¿Desactivar el aviso actual?')) {
      void run(button, (context) => manageNotice(action, context));
    }
  });
  dialog.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    const action = form.dataset.communityForm;
    if (!action || !active || busy) return;
    const body = form.elements.body.value.trim();
    if (!body) {
      showError('Escribe un mensaje.');
      form.elements.body.focus();
      return;
    }
    void run(event.submitter ?? form.querySelector('button[type="submit"]'), async (context) => {
      if (action === 'publish') {
        await manageNotice(action, context, body);
      } else {
        const id = action === 'report_create' ? await request(action, { p_body: body }) : context.report;
        if (action === 'report_reply') await request(action, { p_report: id, p_body: body });
        if (active !== context) return;
        form.reset();
        notify(viewer.admin ? 'Respuesta enviada.' : 'Mensaje enviado.');
        await showThread(id, context);
      }
    });
  });
  return { open, refresh, resetViewer, get overview() { return overview; } };
}
