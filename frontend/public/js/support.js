import { html, icon, mount, $, storage, busy, showFormError, toast } from './ui.js';
import { t, timeOnly, dayOnly } from './i18n.js';
import { request } from './api.js';
import { loadCatalog } from './store.js';

const TOKEN = 'uzdix.chat';
const SEEN = 'uzdix.chatSeen';
const headers = () => ({ 'X-Chat-Token': storage.get(TOKEN) });

/** Number of team replies the customer has not opened yet (shown on the menu). */
export async function unreadReplies() {
  if (!storage.get(TOKEN)) return 0;
  const { messages } = await request(`/api/chat/messages?after=${storage.get(SEEN, 0)}`, { headers: headers() });
  return messages.filter((m) => m.sender !== 'customer').length;
}

const senderName = (sender) => ({ customer: t('you'), support: t('publicSupport'), founder: t('founder') }[sender]);

function bubble(message) {
  return html`<li class="msg msg-${message.sender}" data-id="${message.id}">
    <div class="bubble"><span class="who">${senderName(message.sender)}</span><p>${message.body}</p>
    <time datetime="${message.createdAt}">${timeOnly(message.createdAt)}</time></div></li>`;
}

export async function supportPage(view, _params, { onRead }) {
  let alive = true;
  let timer;
  let lastId = 0;
  let lastDay = '';
  let polling = null;

  mount(view, html`<section class="chat-page">
    <div class="chat">
      <header class="chat-head">
        <img src="/assets/images/logo.svg" alt="" width="44" height="44">
        <div><h1>${t('chatTitle')}</h1><p class="presence" data-presence><i></i><span>${t('connecting')}</span></p></div>
        <a class="btn btn-quiet btn-small chat-alt" data-whatsapp target="_blank" rel="noopener noreferrer" hidden>${t('whatsapp')}</a>
      </header>
      <div class="chat-area" data-area></div>
    </div></section>`);
  const area = $('[data-area]', view);
  loadCatalog().then(({ settings }) => {
    const link = $('[data-whatsapp]', view);
    if (!settings.whatsapp || !link) return;
    link.href = `https://wa.me/${settings.whatsapp}`;
    link.hidden = false;
  }).catch(() => {});

  const presence = (kind) => {
    const el = $('[data-presence]', view);
    if (!el) return;
    el.dataset.state = kind;
    $('span', el).textContent = t(kind === 'online' ? 'online' : kind === 'offline' ? 'offline' : 'noNetwork');
  };

  const append = (messages, { force = false } = {}) => {
    const list = $('.messages', area);
    if (!list) return;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
    let added = false;
    for (const message of messages) {
      if (message.id <= lastId) continue;
      lastId = message.id;
      const day = dayOnly(message.createdAt);
      const holder = document.createElement('template');
      holder.innerHTML = `${day !== lastDay ? html`<li class="day"><span>${day}</span></li>` : ''}${bubble(message)}`;
      lastDay = day;
      list.append(holder.content);
      added = true;
    }
    if (added && (force || nearBottom)) list.scrollTop = list.scrollHeight;
    if (added && document.visibilityState === 'visible') { storage.set(SEEN, lastId); onRead(); }
  };

  // Only one request at a time, so replies are never appended twice or out of order.
  const sync = (force = false) => {
    polling ??= (async () => {
      const data = await request(`/api/chat/messages?after=${lastId}`, { headers: headers() });
      if (!alive) return;
      presence(data.online ? 'online' : 'offline');
      append(data.messages, { force });
      const note = $('[data-closed]', area);
      if (note) note.hidden = data.status !== 'closed';
    })().finally(() => { polling = null; });
    return polling;
  };

  const poll = async (force = false) => {
    clearTimeout(timer);
    try { await sync(force); } catch (error) {
      if (!alive) return;
      if (error.code === 'no_conversation') { storage.remove(TOKEN); storage.remove(SEEN); showStart(); return; }
      presence('error');
    }
    if (alive && storage.get(TOKEN)) timer = setTimeout(poll, 3000);
  };

  const showStart = async () => {
    clearTimeout(timer);
    lastId = 0;
    lastDay = '';
    mount(area, html`<form class="chat-start" novalidate>
      <h2>${t('chatWelcome')}</h2><p>${t('chatWelcomeText')}</p>
      <label class="field"><span>${t('yourName')}</span><input name="name" maxlength="60" autocomplete="name"></label>
      <label class="field"><span>${t('yourMessage')}</span><textarea name="body" rows="4" maxlength="1500"></textarea></label>
      <p class="form-error" role="alert"></p>
      <button class="btn btn-large btn-block" type="submit">${t('startChat')}</button>
    </form>`);
    const form = $('form', area);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      showFormError(form, null);
      const name = form.elements.name.value.trim();
      const body = form.elements.body.value.trim();
      if (name.length < 2) { showFormError(form, { message: t('errChatName'), fields: { name: 1 } }); return; }
      if (!body) { showFormError(form, { message: t('errMessage'), fields: { body: 1 } }); return; }
      busy($('button', form), async () => {
        try {
          const data = await request('/api/chat/conversations', { method: 'POST', body: { name, body } });
          storage.set(TOKEN, data.token);
          storage.set(SEEN, 0);
          showChat();
        } catch (error) { showFormError(form, error); }
      });
    });
    try {
      const { online } = await request('/api/chat/status');
      if (alive) presence(online ? 'online' : 'offline');
    } catch { presence('error'); }
  };

  const showChat = () => {
    mount(area, html`<ol class="messages" aria-live="polite" tabindex="0"></ol>
      <p class="closed-note" data-closed hidden>${t('closedNote')}</p>
      <form class="composer">
        <textarea name="body" rows="1" maxlength="1500" placeholder="${t('typeMessage')}" aria-label="${t('typeMessage')}"></textarea>
        <button class="btn send" type="submit" aria-label="${t('send')}">${icon('send')}</button>
      </form>`);
    const form = $('form', area);
    const input = $('textarea', form);
    const grow = () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight + 2, 140)}px`;
    };
    input.addEventListener('input', grow);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const body = input.value.trim();
      if (!body) { input.focus(); return; }
      busy($('button', form), async () => {
        try {
          await request('/api/chat/messages', { method: 'POST', body: { body }, headers: headers() });
          input.value = '';
          grow();
          await polling?.catch(() => {});
          await poll(true);
        } catch (error) { toast(error.message, { type: 'error' }); }
      }).then(() => input.focus());
    });
    poll(true);
  };

  if (storage.get(TOKEN)) showChat();
  else await showStart();
  return () => { alive = false; clearTimeout(timer); };
}
