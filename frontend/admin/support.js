import { html, icon, mount, $, busy, toast } from '/js/ui.js';
import { dateTime } from '/js/i18n.js';
import { api, session, report, pageHead, debounce } from './common.js';

let filter = 'all';

export async function supportPage(view, { id }) {
  const publicName = session.user.role === 'founder' ? 'المؤسس' : 'خدمة العملاء';
  let alive = true;
  let timer;
  let search = '';
  let listShown = '';
  let threadShown = '';
  const selected = Number(id) || null;

  mount(view, html`${pageHead('خدمة العملاء')}
    <div class="inbox${selected ? ' has-thread' : ''}">
      <section class="inbox-list">
        <div class="tabs" role="group" aria-label="تصفية المحادثات">${[['all', 'الكل'], ['unread', 'غير مقروءة'], ['open', 'مفتوحة'], ['closed', 'مغلقة']].map(([k, v]) => html`<button type="button" data-filter="${k}" aria-pressed="${k === filter}">${v}</button>`)}</div>
        <input type="search" data-search placeholder="ابحث باسم العميل" aria-label="بحث في المحادثات">
        <ul data-list></ul>
      </section>
      <section class="thread" data-thread>${selected ? '' : html`<p class="empty">اختر محادثة لعرضها.</p>`}</section>
    </div>`);

  const loadList = async (background) => {
    const { conversations } = await api(`/api/admin/conversations?${new URLSearchParams({ filter, q: search })}`, { background });
    if (!alive) return;
    const signature = JSON.stringify(conversations) + selected;
    if (signature === listShown) return;
    listShown = signature;
    mount($('[data-list]', view), conversations.length ? conversations.map((c) => html`
      <li><a href="#/support/${c.id}" class="${c.unread ? 'unread' : ''}" ${c.id === selected ? html`aria-current="true"` : ''}>
        <span class="row"><strong>${c.customerName}</strong>${c.unread ? html`<span class="count" title="رسائل غير مقروءة">${c.unread}</span>` : ''}${c.status === 'closed' ? html`<span class="pill">مغلقة</span>` : ''}</span>
        <span class="preview-text">${c.preview}</span><time class="muted">${dateTime(c.lastMessageAt)}</time></a></li>`)
      : html`<li class="empty">لا توجد محادثات هنا.</li>`);
  };

  // `markRead` is true when the conversation is opened or a new message arrives while it is on screen.
  let lastMessageId = 0;
  const loadThread = async (background) => {
    if (!selected) return;
    const data = await api(`/api/admin/conversations/${selected}`, { background });
    if (!alive) return;
    const thread = $('[data-thread]', view);
    const newest = data.messages.at(-1)?.id ?? 0;
    const isNew = newest > lastMessageId;
    if (isNew && data.conversation.unread && document.visibilityState === 'visible') {
      await api(`/api/admin/conversations/${selected}`, { method: 'PATCH', body: { read: true } });
      data.conversation.unread = 0;
      listShown = '';
    }
    lastMessageId = Math.max(lastMessageId, newest);
    const signature = JSON.stringify(data);
    if (signature === threadShown) return;
    threadShown = signature;
    const { conversation, messages } = data;
    if (!$('.messages', thread)) {
      mount(thread, html`<header class="thread-head"></header><ol class="messages" tabindex="0"></ol>
        <form class="composer"><textarea name="body" rows="2" maxlength="1500" placeholder="اكتب الرد…" aria-label="الرد"></textarea>
        <button type="submit" class="btn send" aria-label="إرسال">${icon('send')}</button></form>
        <p class="identity-note">سيظهر ردك للعميل باسم <strong>${publicName}</strong></p>`);
    }
    mount($('.thread-head', thread), html`<a class="back" href="#/support">المحادثات</a><div><h2>${conversation.customerName}</h2><span class="muted">بدأت ${dateTime(conversation.createdAt)}</span></div>
      <div class="row-actions"><button type="button" class="btn btn-quiet btn-small" data-unread>تعليم كغير مقروءة</button>
      <button type="button" class="btn btn-quiet btn-small" data-status="${conversation.status === 'open' ? 'closed' : 'open'}">${conversation.status === 'open' ? 'إغلاق المحادثة' : 'إعادة فتح'}</button></div>`);
    const list = $('.messages', thread);
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
    const first = !list.children.length;
    mount(list, messages.map((m) => html`<li class="msg ${m.sender === 'customer' ? 'msg-staff-in' : 'msg-customer'}">
      <div class="bubble"><span class="who">${m.sender === 'customer' ? conversation.customerName : m.sender === 'founder' ? 'المؤسس' : `خدمة العملاء (${m.internalAuthor ?? 'مشرف محذوف'})`}</span>
      <p>${m.body}</p><time>${dateTime(m.createdAt)}</time></div></li>`));
    if (first || (isNew && nearBottom)) list.scrollTop = list.scrollHeight;
  };

  const refresh = async (background = true) => {
    await loadThread(background);
    await loadList(background);
  };
  const loop = async () => {
    clearTimeout(timer);
    try { await refresh(); } catch { /* retried on the next tick */ }
    if (alive) timer = setTimeout(loop, 3000);
  };

  $('[data-search]', view).addEventListener('input', debounce((e) => { search = e.target.value; loadList().catch(report); }));
  view.addEventListener('click', async (event) => {
    const tab = event.target.closest('[data-filter]');
    if (tab) {
      filter = tab.dataset.filter;
      view.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === tab)));
      loadList().catch(report);
      return;
    }
    const unread = event.target.closest('[data-unread]');
    const status = event.target.closest('[data-status]');
    if (!unread && !status) return;
    try {
      await api(`/api/admin/conversations/${selected}`, { method: 'PATCH', body: unread ? { read: false } : { status: status.dataset.status } });
      if (unread) { toast('تم تعليمها كغير مقروءة'); location.hash = '#/support'; return; }
      toast('تم تحديث المحادثة');
      await refresh(false);
    } catch (error) { report(error); }
  });
  view.addEventListener('keydown', (e) => {
    if (e.target.matches('.composer textarea') && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      e.target.form.requestSubmit();
    }
  });
  view.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    const input = form.elements.body;
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    busy($('button', form), async () => {
      try {
        await api(`/api/admin/conversations/${selected}/messages`, { method: 'POST', body: { body: text } });
        input.value = '';
        await refresh(false);
        const list = $('.messages', view);
        list.scrollTop = list.scrollHeight;
      } catch (error) { report(error); }
    }).then(() => input.focus());
  });

  try { await refresh(false); } catch (error) {
    if (error.status !== 404) throw error;
    location.hash = '#/support';
  }
  timer = setTimeout(loop, 3000);
  return () => { alive = false; clearTimeout(timer); };
}
