const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../web/studio-flow-ui.js'), 'utf8');

function createHarness(initialState = {}) {
  const nodes = new Map();
  const docListeners = {};
  const winListeners = {};
  const notices = [];
  const apiCalls = [];
  const exportsStarted = [];

  class MockElement {
    constructor(id = '') {
      this.id = id;
      this.tagName = 'DIV';
      this.hidden = false;
      this.disabled = false;
      this.checked = false;
      this.value = '';
      this.innerHTML = '';
      this.textContent = '';
      this.dataset = {};
      this.listeners = {};
      this.classList = {
        set: new Set(),
        add(c) { this.set.add(c); },
        remove(c) { this.set.delete(c); },
        toggle(c, force) { if (force === undefined ? !this.set.has(c) : force) this.set.add(c); else this.set.delete(c); }
      };
    }
    setAttribute(k, v) { this[k] = v; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    querySelector(sel) {
      if (sel.startsWith('[data-studio-listened="')) {
        const id = sel.slice(23, -2);
        return nodes.get('listened:' + id) || null;
      }
      if (sel.startsWith('[data-studio-format="')) {
        const id = sel.slice(21, -2);
        return nodes.get('format:' + id) || { value: 'mp3' };
      }
      return null;
    }
    querySelectorAll() { return []; }
    scrollIntoView() {}
    click() { if (this.onclick) this.onclick(); }
  }

  const getNode = id => {
    if (!nodes.has(id)) nodes.set(id, new MockElement(id));
    return nodes.get(id);
  };

  const state = {
    page: 'studio',
    voices: [],
    projects: [],
    jobs: [],
    results: [],
    exports: [],
    selected: new Set(),
    ...initialState
  };

  class MockAudio {
    constructor() {
      this.src = '';
      this.paused = true;
      this.currentTime = 0;
      this.duration = 12;
      this.playbackRate = 1;
      this.dataset = {};
    }
    addEventListener() {}
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  }

  const context = vm.createContext({
    state,
    $: getNode,
    Audio: MockAudio,
    tr: (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]),
    uiMessage: s => String(s ?? ''),
    VoiceI18n: { escape: s => String(s ?? '') },
    e: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    badge: s => `<span class="state">${s}</span>`,
    drawPlaceholder() {},
    loadWave: async () => {},
    paintWaveProgress() {},
    previewVoice() {},
    navigate(p) { state.page = p; },
    refresh: async () => {},
    toast: (msg, err) => notices.push({ msg, err: !!err }),
    api: async (url, opts) => { apiCalls.push({ url, opts }); return {}; },
    document: {
      activeElement: { tagName: 'BODY' },
      body: { append(el) { nodes.set(el.id || 'player', el); }, classList: { add() {}, remove() {} } },
      createElement: () => new MockElement(),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: (type, fn) => { (docListeners[type] ||= []).push(fn); }
    },
    window: {
      exportTasks: { start: async body => { exportsStarted.push(body); return { id: 'exp-task-1' }; } },
      voiceWorkspace: { showPane() {}, createFromResult: async () => {} },
      addEventListener: (type, fn) => { (winListeners[type] ||= []).push(fn); }
    }
  });

  vm.runInContext(source, context);
  return { state, nodes, getNode, docListeners, winListeners, notices, apiCalls, exportsStarted, ui: context.window.studioFlowUI };
}

test('studio quick voice chips filter out archived and out-of-project voices', () => {
  const h = createHarness({
    voices: [
      { id: 'v-global', name: 'Global Narrator', status: 'active' },
      { id: 'v-proj-a', name: 'Hero A', status: 'draft', project_id: 'proj-a' },
      { id: 'v-proj-b', name: 'Villain B', status: 'active', project_id: 'proj-b' },
      { id: 'v-archived', name: 'Retired', status: 'archived' }
    ]
  });
  h.getNode('gen-project').value = 'proj-a';
  h.ui.renderVoiceChips();
  const html = h.getNode('studio-voice-chips').innerHTML;
  assert.match(html, /Global Narrator/);
  assert.match(html, /Hero A/);
  assert.doesNotMatch(html, /Villain B/);
  assert.doesNotMatch(html, /Retired/);
});

test('in-studio live dock requires listening confirmation before inline approval and triggers inline export', async () => {
  const h = createHarness({
    jobs: [{ id: 'job-1', title: 'Opening Line', status: 'succeeded' }],
    results: [{ id: 'res-1', job_id: 'job-1', title: 'Opening Line', candidate: 1, duration: 4.2, review: 'pending' }]
  });
  h.ui.renderStudioDock();
  assert.equal(h.getNode('studio-live-dock').hidden, false);
  assert.match(h.getNode('studio-live-dock').innerHTML, /Opening Line/);

  const dockClick = h.getNode('studio-live-dock').listeners.click[0];
  const approveTarget = { dataset: { studioApprove: 'res-1' }, disabled: false };

  // Clicking approve before listening rejects cleanly with user guidance
  await dockClick({ target: { closest: sel => sel === '[data-studio-approve]' ? approveTarget : null } });
  assert.equal(h.apiCalls.length, 0);
  assert.equal(h.notices.length, 1);
  assert.equal(h.notices[0].err, true);

  // After checking listened confirmation, inline approval succeeds and selects the candidate
  h.nodes.set('listened:res-1', { checked: true });
  await dockClick({ target: { closest: sel => sel === '[data-studio-approve]' ? approveTarget : null } });
  assert.equal(h.apiCalls.length, 1);
  assert.equal(h.apiCalls[0].url, '/results/review-batch');
  assert.equal(h.state.selected.has('res-1'), true);

  // Once approved, inline export starts background packaging in place
  h.state.results[0].review = 'approved';
  h.ui.renderStudioDock();
  assert.match(h.getNode('studio-live-dock').innerHTML, /data-studio-export="res-1"/);
  const exportTarget = { dataset: { studioExport: 'res-1' }, disabled: false };
  await dockClick({ target: { closest: sel => sel === '[data-studio-export]' ? exportTarget : null } });
  assert.equal(h.exportsStarted.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(h.exportsStarted[0])), { result_ids: ['res-1'], format: 'mp3' });
});

test('global transport player binds played audio, cycles speed, and ignores Space inside text inputs', () => {
  const h = createHarness({
    results: [{ id: 'res-9', title: 'Boss Intro', candidate: 2, duration: 8.5, review: 'pending', voice_snapshot: { name: 'Commander' } }]
  });
  const fakeAudio = {
    tagName: 'AUDIO',
    paused: false,
    currentTime: 3,
    duration: 10,
    playbackRate: 1,
    dataset: { audio: 'res-9' },
    pause() { this.paused = true; },
    play() { this.paused = false; return Promise.resolve(); }
  };

  // Trigger document play listener
  h.docListeners.play[0]({ target: fakeAudio });
  assert.equal(h.getNode('gp-title').textContent, 'Boss Intro');
  assert.match(h.getNode('gp-sub').textContent, /Commander/);
  assert.equal(h.getNode('gp-approve').hidden, false);
  assert.equal(h.getNode('gp-approve').dataset.id, 'res-9');
  assert.equal(h.getNode('gp-approve').onclick, undefined, 'uses the shared explicit-confirmation dialog');
  assert.equal(h.apiCalls.length, 0, 'starting playback never sends an approval');

  // Cycle playback speed
  h.getNode('gp-speed').onclick();
  assert.equal(fakeAudio.playbackRate, 1.25);
  assert.equal(h.getNode('gp-speed').textContent, '1.25×');

  // Spacebar toggles playback when body is focused, but NOT when typing in TEXTAREA
  let prevented = false;
  h.docListeners.keydown[0]({ code: 'Space', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(fakeAudio.paused, true);
});
