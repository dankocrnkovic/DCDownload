// "Settings" button: qBittorrent serves only one WebUI, so settings are edited in its built-in WebUI.
// Switching only turns the alternative WebUI off; its path stays saved, so coming back is one checkbox.
// The dialog explains the switch, asks for consent and shows how to come back.
import { api, AuthError } from './api.js?v=dev';
import { h, icon, openSheet, toast } from './ui.js?v=dev';

const DEFAULT_OUR_PATH = '/config/downloads';

export async function openSettingsSwitch(state) {
  let ourPath = state.prefs?.alternative_webui_path;
  if (!ourPath || ourPath === '/vuetorrent') ourPath = DEFAULT_OUR_PATH;

  const copyBtn = h('button', { class: 'icon-btn sm', 'aria-label': 'Copy path', title: 'Copy', onclick: () => copy(true) }, icon('copy'));
  const goBtn = h('button', { class: 'btn primary block', onclick: go }, icon('settings'), 'Open qBittorrent settings');

  const content = h('div', { class: 'switch' },
    h('p', { class: 'switch-lead' },
      'qBittorrent settings are edited in its ', h('strong', { text: 'built-in WebUI' }), '. ',
      'qBittorrent can only serve one interface, so the built-in one will replace DC Download.'),
    h('ul', { class: 'switch-list' },
      h('li', null, 'The change applies to ', h('strong', { text: 'all devices' }), ', including the app installed on your phone.'),
      h('li', null, 'Downloads keep running; only the interface changes.'),
      h('li', null, 'DC Download stays hidden until you switch back.')),
    h('div', { class: 'switch-box' },
      h('div', { class: 'switch-box-title' }, icon('back', 'sm'), 'How to switch back to DC Download'),
      h('ol', null,
        h('li', null, 'Open ', h('strong', { text: 'Options' }), ' (gear icon in the toolbar) → ', h('strong', { text: 'Web UI' }), '.'),
        h('li', null, 'Tick ', h('strong', { text: 'Use alternative WebUI' }), '. The files location should already be:',
          h('div', { class: 'path' }, h('code', { text: ourPath }), copyBtn)),
        h('li', null, 'Click ', h('strong', { text: 'Save' }), ' and reload the page.')),
      h('p', { class: 'switch-note' }, 'The path is copied to your clipboard when you confirm, in case the field is empty.')),
    h('div', { class: 'confirm-actions' },
      goBtn,
      h('button', { class: 'btn ghost', text: 'Cancel', onclick: () => sheet.close() })));

  const sheet = openSheet({ title: 'Settings', content, className: 'sheet-small' });

  async function copy(showToast) {
    try {
      await navigator.clipboard.writeText(ourPath);
      if (showToast) toast('Path copied');
      return true;
    } catch {
      if (showToast) toast('Could not copy; please write the path down', { kind: 'bad' });
      return false;
    }
  }

  async function go() {
    goBtn.disabled = true;
    await copy(false);
    try {
      // keep alternative_webui_path as it is, so switching back only needs the checkbox
      await api.setPreferences({ alternative_webui_enabled: false });
    } catch (e) {
      goBtn.disabled = false;
      if (e instanceof AuthError) { sheet.close(); return state.authLost(); }
      toast(`Failed: ${e.message}`, { kind: 'bad' });
      return;
    }
    // our service worker would otherwise keep intercepting the built-in WebUI's pages
    try {
      const regs = await navigator.serviceWorker?.getRegistrations?.() || [];
      await Promise.all(regs.map((r) => r.unregister()));
    } catch { /* not supported */ }
    toast('Opening qBittorrent settings…');
    setTimeout(() => location.replace(location.pathname), 700);
  }
}
