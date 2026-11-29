/** Sound, red badges and a message when a new order or customer message arrives while the dashboard is open. */
import { html, icon, mount, toast, $ } from '/js/ui.js';
import { api, session } from './common.js';

const KEY = 'uzdix.sound';
const CHIMES = { order: [784, 988, 1319], message: [988, 784], test: [988] };

const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const store = (value) => { try { localStorage.setItem(KEY, value); } catch { /* private mode */ } };

export function startAlerts() {
  const button = $('#sound-button');
  const title = document.title;
  let enabled = stored() !== 'off';
  let audio = null;
  let seen = null;
  let running = null;

  // ───── Sound ─────
  // Browsers only allow sound after the person has clicked or typed on the page.
  const ready = () => audio?.state === 'running';
  const draw = () => {
    const label = !enabled ? 'الصوت مقفول' : ready() ? 'الصوت شغال' : 'فعّل الصوت';
    mount(button, html`${icon('bell')}<span>${label}</span>`);
    button.classList.toggle('sound-off', !enabled || !ready());
    button.setAttribute('aria-label', label);
    button.title = label;
  };
  const unlock = async () => {
    audio ??= new AudioContext();
    if (!ready()) await audio.resume().catch(() => {});
    draw();
  };
  const chime = (name) => {
    if (!enabled || !ready()) return;
    CHIMES[name].forEach((frequency, i) => {
      const start = audio.currentTime + i * 0.17;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.42);
    });
    button.dataset.played = name;
  };
  const onFirstUse = (event) => {
    if (enabled && !ready() && !button.contains(event.target)) unlock();
  };
  document.addEventListener('click', onFirstUse, true);
  document.addEventListener('keydown', onFirstUse, true);
  button.addEventListener('click', async () => {
    // The first press on a silent page turns the sound on; after that the button switches it off and on.
    if (!enabled || ready()) {
      enabled = !enabled;
      store(enabled ? 'on' : 'off');
    }
    if (enabled) { await unlock(); chime('test'); }
    draw();
  });
  draw();

  // ───── Checking ─────
  const badge = (id, count) => {
    const element = $(id);
    if (!element) return;
    element.textContent = count;
    element.hidden = !count;
  };

  async function load() {
    const data = await api('/api/admin/alerts', { background: true });
    const waiting = data.orders?.pending ?? 0;
    const unread = data.support?.unread ?? 0;
    badge('#new-orders', waiting);
    badge('#unread', unread);
    $('#nav-toggle').classList.toggle('has-alert', waiting + unread > 0);
    document.title = waiting + unread ? `(${waiting + unread}) ${title}` : title;

    const latest = { order: data.orders?.latestId ?? 0, message: data.support?.latestId ?? 0 };
    if (seen) {
      const fresh = [
        latest.order > seen.order && { chime: 'order', text: 'طلب جديد وصل', href: '#/orders' },
        latest.message > seen.message && { chime: 'message', text: 'رسالة جديدة من عميل', href: '#/support' },
      ].filter(Boolean);
      for (const item of fresh) toast(item.text, { action: { href: item.href, label: 'عرض' } });
      if (fresh.length) chime(fresh[0].chime);
    }
    seen = { order: Math.max(latest.order, seen?.order ?? 0), message: Math.max(latest.message, seen?.message ?? 0) };
  }

  // One check at a time, so the same arrival is never announced twice.
  const check = () => {
    if (session.user.mustChangePassword) return;
    running ??= load().catch(() => { /* the page in view reports connection problems */ }).finally(() => { running = null; });
  };

  // A worker keeps the pace when the tab is in the background, where page timers are slowed to once a minute.
  new Worker('/admin/assets/ticker.js').onmessage = check;
  window.addEventListener('hashchange', check);
  document.addEventListener('visibilitychange', check);
  check();
  return check;
}
