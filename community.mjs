const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Madrid' });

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
  const textarea = (label) => `<label class="field-label">${label}<textarea name="body" maxlength="2500" required></textarea></label>`;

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
    } catch (error) {
      if (!auto) throw error;
    }
  }

  const noticeKey = (notice) => notice.id + ':' + notice.revision;

  function showNotice() {
    const notice = overview?.notice;
    active.notice = notice;
    if (notice) openedNotice = noticeKey(notice);
    const message = notice ? `<article class="community-notice"><time datetime="${escape(notice.publishedAt)}">${date(notice.publishedAt)}</time>
      <p class="community-body">${escape(notice.body)}</p></article>` : '<p class="muted">No hay avisos activos.</p>';
    const adminForm = viewer.admin ? `<details class="community-manager"><summary>Administrar avisos</summary>
      <form class="community-form" data-community-form="publish">
        ${textarea('Nuevo aviso')}
        <div class="actions"><button type="submit" class="button button-primary">Publicar aviso</button></div>
      </form>
      ${notice ? `<div class="actions">
        <button type="button" class="button" data-community="reset">Reiniciar aviso</button>
        <button type="button" class="button" data-community="deactivate">Desactivar aviso</button>
      </div>` : ''}</details>` : '';
    display('Avisos', message + adminForm, notice ? 'Cerrar aviso' : 'Cerrar');
  }

  async function showReports(context) {
    const title = viewer.admin ? 'Problemas y sugerencias' : 'Reportar un problema o sugerencia';
    display(title, '<p class="muted" role="status">Cargando conversaciones…</p>');
    const reports = await request('reports');
    if (active !== context) return;
    const newMessage = viewer.admin ? '' : `<details class="community-manager" ${reports.length ? '' : 'open'}>
      <summary>Nuevo mensaje</summary>
      <form class="community-form" data-community-form="report_create">
        ${textarea('Mensaje para el administrador')}
        <div class="actions"><button type="submit" class="button button-primary">Enviar mensaje</button></div>
      </form></details>`;
    const list = reports.length ? `<ul class="community-list">${reports.map((report) =>
      `<li><button class="button" type="button" data-report="${escape(report.id)}">
        ${report.unread ? '<span class="community-unread" aria-label="Mensaje nuevo">⚠</span>' : ''}
        <span class="community-summary">${viewer.admin ? `<strong>${escape(report.player)}</strong>` : ''}
          <span>${escape(report.subject)}</span></span>
        <time datetime="${escape(report.updatedAt)}">${date(report.updatedAt)}</time>
      </button></li>`).join('')}</ul>` : viewer.admin ? '<p class="muted">Todavía no hay mensajes de jugadores.</p>' : '';
    display(title, newMessage + list);
  }

  async function showThread(id, context) {
    const report = await request('report', { p_report: id });
    if (active !== context) return;
    context.report = id;
    const messages = report.messages ?? [];
    display(viewer.admin ? escape(report.player) : 'Conversación con el administrador', `
      <button type="button" class="button button-small" data-community="reports">Volver a mensajes</button>
      <ol class="community-messages">${messages.map((entry) => `<li class="${entry.mine ? 'mine' : ''}">
        <div><strong>${entry.mine ? 'Tú' : viewer.admin ? escape(report.player) : 'Administrador'}</strong>
          <time datetime="${escape(entry.sentAt)}">${date(entry.sentAt)}</time></div>
        <p class="community-body">${escape(entry.body)}</p>
      </li>`).join('')}</ol>
      <form class="community-form" data-community-form="report_reply">
        ${textarea('Respuesta')}
        <div class="actions"><button type="submit" class="button button-primary">Enviar respuesta</button></div>
      </form>`);
    const last = messages.at(-1);
    if (last) {
      try {
        await request('report_seen', { p_report: id, p_message: last.id });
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
    } else if (action === 'reset' || action === 'deactivate') {
      const prompt = action === 'reset' ? '¿Volver a mostrar el aviso como nuevo a todos los jugadores?' :
        '¿Desactivar el aviso actual?';
      if (window.confirm(prompt)) void run(button, (context) => manageNotice(action, context));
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
        notify(action === 'report_create' ? 'Mensaje enviado.' : 'Respuesta enviada.');
        await showThread(id, context);
      }
    });
  });
  return { open, refresh, resetViewer, get overview() { return overview; } };
}
