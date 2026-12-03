/* ==========================================================================
   Voice Foundry · In-Studio End-to-End Loop & Persistent Global Player
   Connects Voice Casting -> Live Generation -> In-Place Audition -> 1-Click
   Review & Export without forcing page navigation, plus Global Transport Bar.
   ========================================================================== */
(() => {
  'use strict';

  const dock = $('studio-live-dock');
  const chipsHost = $('studio-voice-chips');
  if (!dock) return;

  let watchedJobId = null;
  let studioStream = null;
  let streamToken = 0;
  let dockSignature = '';
  const listenedTakes = new Set();
  const takeExportTasks = new Map();
  const takeFormats = new Map();
  const approvingTakes = new Set();
  let checkingExports = false;
  const auditionAudio = new Audio();
  auditionAudio.preload = 'metadata';

  // 1. Quick 1-Click Voice Casting Chips in Studio
  function renderVoiceChips() {
    if (!chipsHost) return;
    const project = $('gen-project')?.value || '';
    const currentVoice = $('gen-voice')?.value || '';
    const eligible = state.voices.filter(v => v.status !== 'archived' && (!v.project_id || v.project_id === project)).slice(0, 6);
    const sig = JSON.stringify([project, currentVoice, eligible.map(v => [v.id, v.name])]);
    if (chipsHost.dataset.sig === sig) return;
    chipsHost.dataset.sig = sig;
    if (!eligible.length) {
      chipsHost.hidden = true;
      return;
    }
    chipsHost.hidden = false;
    chipsHost.innerHTML = [
      `<button type="button" class="voice-chip ${!currentVoice ? 'active' : ''}" data-cast-voice=""><span class="voice-chip-dot"></span><span>${e(tr('即兴设计'))}</span></button>`,
      ...eligible.map(v =>
        `<button type="button" class="voice-chip ${currentVoice === v.id ? 'active' : ''}" data-cast-voice="${e(v.id)}"><span class="voice-chip-dot"></span><span>${e(v.name)}</span></button>`
      )
    ].join('');
  }

  document.addEventListener('click', event => {
    const castBtn = event.target.closest('[data-cast-voice]');
    if (castBtn) {
      $('gen-voice').value = castBtn.dataset.castVoice;
      previewVoice();
      renderVoiceChips();
      return;
    }
    const newVoiceBtn = event.target.closest('[data-studio-new-voice]');
    if (newVoiceBtn) {
      navigate('voices');
      window.voiceWorkspace?.showPane('quick');
      return;
    }
    const auditionBtn = event.target.closest('[data-audition-src]');
    if (auditionBtn) {
      const src = auditionBtn.dataset.auditionSrc;
      if (auditionAudio.src.endsWith(src) && !auditionAudio.paused) {
        auditionAudio.pause();
        return;
      }
      document.querySelectorAll('audio').forEach(a => a.pause());
      auditionAudio.src = src;
      auditionAudio.dataset.title = auditionBtn.dataset.auditionTitle || tr('示例试听');
      auditionAudio.play().catch(err => toast(err.message, true));
      bindGlobalAudio(auditionAudio, auditionAudio.dataset.title, tr('音色试听'));
    }
  });

  window.addEventListener('studio-voice-updated', renderVoiceChips);

  // 2. In-Studio Live Generation, Instant Waveform Audition, Approve & Export Dock
  function closeStudioStream() {
    streamToken++;
    if (studioStream) {
      studioStream.close();
      studioStream = null;
    }
  }

  function watchJob(jobId) {
    watchedJobId = jobId;
    dockSignature = '';
    closeStudioStream();
    const myToken = ++streamToken;
    renderStudioDock();
    if (state.page !== 'studio') return;
    dock.scrollIntoView({ block: 'nearest' });

    if (typeof EventSource === 'undefined') return;
    const source = new EventSource(`/api/v1/jobs/${encodeURIComponent(jobId)}/stream`);
    studioStream = source;
    const onEvent = async () => {
      if (myToken !== streamToken || studioStream !== source) return;
      await refresh(true);
      renderStudioDock();
    };
    for (const type of ['queued', 'running', 'result', 'succeeded', 'failed', 'cancelled']) {
      source.addEventListener(type, onEvent);
    }
    source.addEventListener('end', async () => {
      source.close();
      if (myToken !== streamToken || studioStream !== source) return;
      studioStream = null;
      await refresh(true);
      renderStudioDock();
    });
  }

  function studioTargetJobs() {
    const active = state.jobs.filter(j => !j.batch_id && ['queued', 'running', 'cancel_requested'].includes(j.status));
    if (watchedJobId) {
      const watched = state.jobs.find(j => j.id === watchedJobId);
      if (watched && !active.some(j => j.id === watched.id)) active.unshift(watched);
    }
    if (!active.length && state.jobs.length) {
      const latest = state.jobs.find(j => !j.batch_id);
      if (latest) active.push(latest);
    }
    return active.slice(0, 2);
  }

  function renderStudioDock() {
    // Do not rebuild DOM while user is actively playing an audio inside the Studio dock
    const playingInside = [...dock.querySelectorAll('audio')].some(a => !a.paused);
    if (playingInside) return;

    const jobs = studioTargetJobs();
    const jobIds = new Set(jobs.map(j => j.id));
    const takes = state.results.filter(r => !r.deleted_at && jobIds.has(r.job_id)).slice(0, 6);

    if (!jobs.length && !takes.length) {
      dock.hidden = true;
      return;
    }

    const exportSnapshot = takes.map(({id}) => [id, takeExportTasks.get(id)?.task]);
    const nextSig = JSON.stringify([
      jobs.map(j => [j.id, j.status, j.progress, j.error]),
      takes.map(t => [t.id, t.review, t.title, t.candidate]),
      [...listenedTakes],
      exportSnapshot
    ]);
    if (nextSig === dockSignature) return;
    dockSignature = nextSig;

    const existingAudio = new Map([...dock.querySelectorAll('[data-studio-audio]')]
      .map(audio => [audio.dataset.studioAudio, audio]));
    dock.hidden = false;
    const activeJob = jobs.find(j => ['queued', 'running', 'cancel_requested'].includes(j.status));
    const failedJob = jobs.find(j => j.status === 'failed');

    const jobBannerHTML = activeJob ? `
      <div class="studio-live-job">
        <div class="studio-live-job-top">
          <div>
            <b>${e(activeJob.title)}</b>
            <span class="hint"> · ${e(tr('正在生成候选音频…'))} (${activeJob.progress || 0}%)</span>
          </div>
          <div>
            ${badge(activeJob.status)}
            <button type="button" class="text-link danger-link" data-action="cancel" data-id="${e(activeJob.id)}">${tr('取消')}</button>
          </div>
        </div>
        <progress max="100" value="${activeJob.progress || 0}"></progress>
      </div>
    ` : '';

    const takesHTML = takes.map(r => {
      const confirmed = listenedTakes.has(r.id);
      const pendingExport = takeExportTasks.get(r.id)?.task;
      const packaging = ['queued', 'running', 'submitting'].includes(pendingExport?.status);
      const exportFailed = ['failed', 'cancelled', 'interrupted'].includes(pendingExport?.status);
      const format = takeFormats.get(r.id) || 'wav';

      return `
        <article class="studio-take-card ${r.review === 'approved' ? 'approved' : ''}" data-studio-take="${e(r.id)}">
          <div class="studio-take-top">
            <div>
              <b>${e(r.title)} · ${tr('候选 {0}', [r.candidate])}</b>
              <div class="hint">${tr('{0} 秒', [r.duration.toFixed(1)])} · ${e(r.voice_snapshot?.name || tr('即兴设计'))}</div>
            </div>
            ${badge(r.review)}
          </div>
          <canvas class="waveform" width="600" height="90" data-wave="${e(r.id)}" aria-label="${VoiceI18n.escape(tr('音频波形，点击加载并试听'))}" role="button" tabindex="0"></canvas>
          <audio controls preload="none" data-studio-audio="${e(r.id)}" data-title="${e(r.title)}" src="/api/v1/results/${e(r.id)}/audio"></audio>
          ${r.review !== 'approved' ? `
            <label class="checkbox">
              <input type="checkbox" data-studio-listened="${e(r.id)}" ${confirmed ? 'checked' : ''}>
              <span>${tr('我已试听并确认符合要求')}</span>
            </label>
          ` : ''}
          ${r.review === 'approved' ? `
            <div class="studio-take-export-row">
              <select data-studio-format="${e(r.id)}" aria-label="${VoiceI18n.escape(tr('音频格式'))}" ${packaging ? 'disabled' : ''}>
                ${['wav', 'mp3', 'flac', 'ogg'].map(value =>
                  `<option value="${value}" ${value === format ? 'selected' : ''}>${value.toUpperCase()}</option>`
                ).join('')}
              </select>
              <button type="button" class="mini-btn primary-soft" data-studio-export="${e(r.id)}" ${packaging ? 'disabled' : ''}>${tr(exportFailed ? '重试导出' : '立即打包导出')}</button>
              ${pendingExport?.status === 'succeeded' && pendingExport.export_id ? `<a class="mini-btn" href="/api/v1/exports/${encodeURIComponent(pendingExport.export_id)}/download" download>${tr('下载 ZIP ↓')} · ${format.toUpperCase()}</a>` : ''}
              ${packaging ? `<span class="hint" role="status">${tr('后台正在打包…')}</span>` : ''}
              ${exportFailed ? `<span class="hint" role="status">${e(uiMessage(pendingExport.error || labels[pendingExport.status] || tr('请求失败')))}</span>` : ''}
            </div>
          ` : ''}
          <div class="studio-take-actions">
            <div>
              ${r.review !== 'approved' ? `<button type="button" class="mini-btn primary-soft" data-studio-approve="${e(r.id)}" ${!confirmed || approvingTakes.has(r.id) ? 'disabled' : ''}>${tr('批准此候选')}</button>` : ''}
              <button type="button" class="mini-btn" data-regenerate-result="${e(r.id)}">${tr('调整参考并重做')}</button>
            </div>
            <div>
              <button type="button" class="text-link" data-studio-save-voice="${e(r.id)}">${tr('保存为人物参考')}</button>
              ${r.review !== 'rejected' ? `<button type="button" class="text-link danger-link" data-action="reject" data-id="${e(r.id)}">${tr('退回')}</button>` : ''}
            </div>
          </div>
        </article>
      `;
    }).join('');

    dock.innerHTML = `
      <div class="studio-live-header">
        <h2><span>${tr('当前产出与即席审听')}</span> ${takes.length ? `<span class="pill">${takes.length}</span>` : ''}</h2>
        <div>
          <button type="button" class="text-link" data-studio-open-review>${tr('进入批量审片台 →')}</button>
        </div>
      </div>
      ${jobBannerHTML}
      ${failedJob ? `<p class="reference-warnings" role="status">${e(failedJob.title)} · ${e(uiMessage(failedJob.error || tr('请求失败')))} <button type="button" class="text-link" data-action="retry" data-id="${e(failedJob.id)}">${tr('重试')}</button></p>` : ''}
      ${takes.length ? `<div class="studio-takes-grid">${takesHTML}</div>` : ''}
    `;

    dock.querySelectorAll('[data-wave]').forEach(canvas => {
      drawPlaceholder(canvas);
      const playWave = async fraction => {
        const audio = dock.querySelector(`[data-studio-audio="${canvas.dataset.wave}"]`);
        await loadWave(canvas);
        if (!audio?.isConnected) return;
        if (fraction !== null && Number.isFinite(audio.duration)) audio.currentTime = fraction * audio.duration;
        audio?.play().catch(err => toast(err.message, true));
      };
      canvas.addEventListener('click', ev => playWave(ev.detail ? Math.max(0, Math.min(1, ev.offsetX / canvas.clientWidth)) : null));
      canvas.addEventListener('keydown', ev => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        playWave(null);
      });
    });

    dock.querySelectorAll('[data-studio-audio]').forEach(audio => {
      const rid = audio.dataset.studioAudio;
      if (existingAudio.has(rid)) {
        audio.replaceWith(existingAudio.get(rid));
        const reused = existingAudio.get(rid);
        if (reused.duration) loadWave(dock.querySelector(`[data-wave="${rid}"]`));
        return;
      }
      audio.addEventListener('play', () => {
        loadWave(dock.querySelector(`[data-wave="${rid}"]`));
      });
      audio.addEventListener('timeupdate', () => {
        paintWaveProgress(dock.querySelector(`[data-wave="${rid}"]`), audio.duration ? audio.currentTime / audio.duration : 0);
      });
    });
  }

  dock.addEventListener('change', event => {
    const check = event.target.dataset?.studioListened;
    if (check) {
      if (event.target.checked) listenedTakes.add(check);
      else listenedTakes.delete(check);
      const button = dock.querySelector(`[data-studio-approve="${check}"]`);
      if (button) button.disabled = !event.target.checked || approvingTakes.has(check);
    }
    const rid = event.target.dataset?.studioFormat;
    if (rid) {
      takeFormats.set(rid, event.target.value);
      takeExportTasks.delete(rid);
      dockSignature = '';
      renderStudioDock();
      dock.querySelector(`[data-studio-format="${rid}"]`)?.focus();
    }
  });

  dock.addEventListener('click', async event => {
    const openRev = event.target.closest('[data-studio-open-review]');
    if (openRev) {
      navigate('review');
      return;
    }
    const saveVoice = event.target.closest('[data-studio-save-voice]');
    if (saveVoice) {
      saveVoice.disabled = true;
      try { await window.voiceWorkspace?.createFromResult(saveVoice.dataset.studioSaveVoice); }
      catch (err) { toast(err.message, true); }
      finally { saveVoice.disabled = false; }
      return;
    }
    const approveBtn = event.target.closest('[data-studio-approve]');
    if (approveBtn) {
      const rid = approveBtn.dataset.studioApprove;
      if (approvingTakes.has(rid)) return;
      const check = dock.querySelector(`[data-studio-listened="${rid}"]`);
      if (!check?.checked && !listenedTakes.has(rid)) {
        toast(tr('请实际试听后，勾选确认再批准。'), true);
        return;
      }
      approveBtn.disabled = true;
      approvingTakes.add(rid);
      try {
        await api('/results/review-batch', { method: 'POST', body: { result_ids: [rid], status: 'approved', listened: true, note: '' } });
        state.selected.add(rid);
        listenedTakes.delete(rid);
        toast(tr('试听审核已记录，可直接导出'));
        await refresh(true);
        dockSignature = '';
        renderStudioDock();
      } catch (err) {
        toast(err.message, true);
      } finally {
        approvingTakes.delete(rid);
        approveBtn.disabled = !listenedTakes.has(rid);
      }
      return;
    }
    const exportBtn = event.target.closest('[data-studio-export]');
    if (exportBtn) {
      const rid = exportBtn.dataset.studioExport;
      const fmt = dock.querySelector(`[data-studio-format="${rid}"]`)?.value || 'wav';
      const previous = takeExportTasks.get(rid)?.task;
      if (['queued', 'running', 'submitting'].includes(previous?.status)) return;
      takeFormats.set(rid, fmt);
      takeExportTasks.set(rid, {task: {status: 'submitting'}});
      exportBtn.disabled = true;
      renderStudioDock();
      try {
        const task = await window.exportTasks.start({ result_ids: [rid], format: fmt }, ['failed', 'cancelled', 'interrupted'].includes(previous?.status));
        takeExportTasks.set(rid, {task});
      } catch (err) {
        takeExportTasks.set(rid, {task: {status: 'failed', error: err.message}});
        toast(err.message, true);
      } finally {
        renderStudioDock();
      }
    }
  });

  async function syncTakeExports() {
    if (state.page !== 'studio' || checkingExports) return;
    const currentJobs = new Set(studioTargetJobs().map(job => job.id));
    const pending = [...takeExportTasks].filter(([rid, entry]) =>
      ['queued', 'running'].includes(entry.task.status) &&
      state.results.some(result => result.id === rid && currentJobs.has(result.job_id)));
    if (!pending.length) return;
    checkingExports = true;
    try {
      await Promise.allSettled(pending.map(async ([rid, entry]) => {
        const task = await api('/export-tasks/' + encodeURIComponent(entry.task.id));
        if (takeExportTasks.get(rid) === entry) takeExportTasks.set(rid, {task});
      }));
      renderStudioDock();
    } finally {
      checkingExports = false;
    }
  }

  // 3. Persistent Global Studio Transport Bar (#global-player-bar)
  const playerBar = document.createElement('aside');
  playerBar.id = 'global-player-bar';
  playerBar.className = 'global-player-bar';
  playerBar.hidden = true;
  playerBar.setAttribute('aria-label', tr('全局试听播控栏'));
  playerBar.innerHTML = `
    <div class="gp-meta">
      <span class="gp-badge">♫</span>
      <div class="gp-info">
        <b id="gp-title">${e(tr('当前试听'))}</b>
        <span id="gp-sub"></span>
      </div>
    </div>
    <div class="gp-controls">
      <button type="button" id="gp-toggle" class="gp-play-btn" aria-label="${VoiceI18n.escape(tr('播放或暂停'))}">▶</button>
      <span id="gp-current" class="gp-time">0:00</span>
      <input type="range" id="gp-scrub" class="gp-scrub" min="0" max="1000" value="0" aria-label="${VoiceI18n.escape(tr('播放进度'))}">
      <span id="gp-duration" class="gp-time">0:00</span>
    </div>
    <div class="gp-actions">
      <button type="button" id="gp-approve" class="mini-btn primary-soft" data-action="approve" hidden>${e(tr('试听后批准'))}</button>
      <button type="button" id="gp-speed" class="mini-btn">1.0×</button>
      <button type="button" id="gp-close" class="icon-btn" aria-label="${VoiceI18n.escape(tr('关闭'))}">✕</button>
    </div>
  `;
  document.body.append(playerBar);

  let currentAudio = null;
  let currentResultId = null;
  const speeds = [1.0, 1.25, 1.5, 0.8];
  let speedIdx = 0;

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function syncPlayerUI() {
    if (!currentAudio) return;
    $('gp-toggle').textContent = currentAudio.paused ? '▶' : '❚❚';
    const dur = Number.isFinite(currentAudio.duration) ? currentAudio.duration : 0;
    const cur = currentAudio.currentTime || 0;
    $('gp-current').textContent = fmtTime(cur);
    $('gp-duration').textContent = fmtTime(dur);
    $('gp-scrub').value = dur > 0 ? Math.round((cur / dur) * 1000) : 0;
    const res = currentResultId ? state.results.find(r => r.id === currentResultId) : null;
    $('gp-approve').hidden = !res || res.review === 'approved' || !!res.deleted_at;
    $('gp-approve').dataset.id = res?.id || '';
  }

  function bindGlobalAudio(audio, explicitTitle = '', explicitSub = '') {
    if (currentAudio !== audio) currentAudio?.pause();
    currentAudio = audio;
    currentAudio.playbackRate = speeds[speedIdx];
    const rid = audio.dataset?.audio || audio.dataset?.studioAudio || null;
    currentResultId = rid;

    const res = rid ? state.results.find(r => r.id === rid) : null;
    const title = explicitTitle || res?.title || audio.dataset?.title || audio.closest('article')?.querySelector('h3,b,strong')?.textContent || tr('当前试听');
    const sub = explicitSub || (res ? `${res.voice_snapshot?.name || tr('即兴设计')} · ${tr('候选 {0}', [res.candidate])}` : tr('本地音频回放'));

    $('gp-title').textContent = title;
    $('gp-sub').textContent = sub;
    playerBar.hidden = false;
    document.body.classList.add('has-global-player');
    syncPlayerUI();
  }

  document.addEventListener('play', event => {
    if (event.target.tagName !== 'AUDIO') return;
    auditionAudio.pause();
    bindGlobalAudio(event.target);
  }, true);

  for (const evName of ['pause', 'timeupdate', 'loadedmetadata', 'ended']) {
    document.addEventListener(evName, event => {
      if (event.target === currentAudio) syncPlayerUI();
    }, true);
    auditionAudio.addEventListener(evName, () => {
      if (auditionAudio === currentAudio) syncPlayerUI();
    });
  }

  $('gp-toggle').onclick = () => {
    if (!currentAudio) return;
    if (currentAudio.paused) currentAudio.play().catch(err => toast(err.message, true));
    else currentAudio.pause();
  };

  $('gp-scrub').oninput = () => {
    if (!currentAudio || !Number.isFinite(currentAudio.duration)) return;
    currentAudio.currentTime = (Number($('gp-scrub').value) / 1000) * currentAudio.duration;
  };

  $('gp-speed').onclick = () => {
    speedIdx = (speedIdx + 1) % speeds.length;
    const rate = speeds[speedIdx];
    $('gp-speed').textContent = rate.toFixed(rate === 1.25 ? 2 : 1) + '×';
    if (currentAudio) currentAudio.playbackRate = rate;
  };

  $('gp-close').onclick = () => {
    if (currentAudio) currentAudio.pause();
    currentAudio = null;
    currentResultId = null;
    playerBar.hidden = true;
    document.body.classList.remove('has-global-player');
  };

  // Spacebar Play/Pause when not typing in form controls
  document.addEventListener('keydown', event => {
    if (event.code !== 'Space' || !currentAudio || playerBar.hidden) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const active = document.activeElement;
    if (event.defaultPrevented || active?.isContentEditable ||
        (active && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SUMMARY', 'A'].includes(active.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    $('gp-toggle').click();
  });

  window.addEventListener('voice-data-ready', () => {
    renderVoiceChips();
    renderStudioDock();
    syncPlayerUI();
    syncTakeExports();
  });
  window.addEventListener('voice-page-change', () => {
    if (state.page !== 'studio') closeStudioStream();
    auditionAudio.pause();
  });

  window.addEventListener('pause', () => {
    if (state.page === 'studio') renderStudioDock();
  }, true);

  window.addEventListener('pagehide', () => {
    closeStudioStream();
    auditionAudio.pause();
  });

  window.studioFlowUI = { watchJob, renderStudioDock, renderVoiceChips };
  renderVoiceChips();
  renderStudioDock();
})();
