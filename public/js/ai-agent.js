/* ══════════════════════════════════════════════════════════
   MAILPILOT — AI HTML Email Agent (Composer Controller)
   ══════════════════════════════════════════════════════════ */
(() => {
  const QUICK_PROMPTS = [
    ['Event Invite', 'Write a sleek, modern event invitation email for our upcoming workshop with hero headline, date/time/venue card, 3-item agenda table, and prominent RSVP button. Greet {{Name}}.'],
    ['Newsletter', 'Create a clean monthly community newsletter with a featured highlight block, 2 short update cards in a table layout, and a read-more CTA button.'],
    ['Welcome Email', 'Write a warm welcome email for a new member {{Name}} joining our organization. Include 3 quick next-step bullets and a Get Started button.'],
    ['Announcement', 'Draft a bold, high-contrast announcement email with a short summary box, key dates list, and one primary call-to-action button.'],
    ['Follow-up', 'Write a concise, personal follow-up email thanking {{Name}} for attending our session, with a feedback link button.']
  ];

  function createModal() {
    if (document.getElementById('ai-agent-modal')) return;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="ai-agent-modal" id="ai-agent-modal" role="dialog" aria-modal="true" aria-labelledby="ai-agent-title">
        <div class="ai-agent-dialog">
          <div class="ai-agent-head">
            <h2 id="ai-agent-title"><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--accent)"></i> AI HTML Agent</h2>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="ai-agent-status" id="ai-agent-status">Checking…</span>
              <button type="button" class="icon-btn" id="ai-agent-close" aria-label="Close AI Agent">
                <svg class="mp-icon" aria-hidden="true"><use href="assets/icons.svg#x"/></svg>
              </button>
            </div>
          </div>
          <div class="ai-agent-body">
            <div>
              <div style="font-size:12px;font-weight:600;color:var(--text2);margin-bottom:6px">Starter prompts</div>
              <div class="ai-chips" id="ai-quick-chips">
                ${QUICK_PROMPTS.map(([label], i) => `<button type="button" class="ai-chip" data-idx="${i}">${label}</button>`).join('')}
              </div>
            </div>
            <div>
              <label for="ai-prompt-input" style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">Describe the HTML email (or edits to your current HTML)</label>
              <textarea id="ai-prompt-input" placeholder="e.g. Write a dark-themed Hackathon 2026 invite with yellow CTA button, 3-row agenda table, and greeting for {{Name}}."></textarea>
            </div>
            <div class="ai-options-row">
              <label>Tone
                <select id="ai-tone-select">
                  <option value="modern clean">Modern Clean</option>
                  <option value="bold dark">Bold Dark</option>
                  <option value="corporate professional">Corporate</option>
                  <option value="minimal friendly">Minimal Friendly</option>
                </select>
              </label>
              <label><input type="checkbox" id="ai-opt-refine"> Refine current HTML</label>
              <label><input type="checkbox" id="ai-opt-signature" checked> Include Org Signature</label>
              <label><input type="checkbox" id="ai-opt-unsub" checked> Keep unsubscribe link</label>
            </div>
            <div class="ai-alert" id="ai-agent-alert" role="status"></div>
          </div>
          <div class="ai-agent-foot">
            <span id="ai-agent-foot-note" style="font-size:12.5px;color:var(--text2)">Built-in Template Agent · No API key required</span>
            <div class="ai-agent-actions">
              <button type="button" class="btn btn-outline btn-sm" id="ai-agent-cancel">Cancel</button>
              <button type="button" class="btn btn-primary btn-sm" id="ai-agent-generate">
                <i class="fa-solid fa-wand-magic-sparkles"></i> Generate HTML
              </button>
            </div>
          </div>
        </div>
      </div>
    `);

    const modal = document.getElementById('ai-agent-modal');
    const close = () => modal.classList.remove('open');
    document.getElementById('ai-agent-close').addEventListener('click', close);
    document.getElementById('ai-agent-cancel').addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });

    document.getElementById('ai-quick-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('.ai-chip');
      if (!btn) return;
      const entry = QUICK_PROMPTS[Number(btn.dataset.idx)];
      if (entry) document.getElementById('ai-prompt-input').value = entry[1];
    });

    document.getElementById('ai-agent-generate').addEventListener('click', runGeneration);
  }

  function setAlert(msg, isError = false) {
    const el = document.getElementById('ai-agent-alert');
    if (!el) return;
    if (!msg) {
      el.className = 'ai-alert';
      el.textContent = '';
      return;
    }
    el.className = `ai-alert show${isError ? ' err' : ''}`;
    el.textContent = msg;
  }

  async function refreshStatus() {
    const badge = document.getElementById('ai-agent-status');
    if (!badge) return;
    badge.textContent = 'Checking…';
    badge.className = 'ai-agent-status';
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${window.API_BASE_URL}/api/ai/status`, { headers });
      const data = await res.json();
      if (res.ok && data.configured) {
        badge.textContent = `Ready · ${data.model}`;
        badge.className = 'ai-agent-status ready';
        const note = document.getElementById('ai-agent-foot-note');
        if (note) {
          note.textContent = data.mode === 'local'
            ? 'Built-in Template Agent · Free, no API key needed'
            : `Powered by ${data.model} (workspace server key)`;
        }
      } else {
        badge.textContent = 'Unavailable';
        badge.className = 'ai-agent-status missing';
      }
    } catch {
      badge.textContent = 'Offline';
      badge.className = 'ai-agent-status missing';
    }
  }

  async function runGeneration() {
    const prompt = document.getElementById('ai-prompt-input').value.trim();
    if (!prompt) {
      setAlert('Enter a prompt describing the email HTML you want.', true);
      return;
    }

    const genBtn = document.getElementById('ai-agent-generate');
    const prevLabel = genBtn.innerHTML;
    genBtn.disabled = true;
    genBtn.textContent = 'Generating…';
    setAlert('AI agent is writing responsive HTML email code…');

    try {
      const refine = document.getElementById('ai-opt-refine').checked;
      const includeSignature = document.getElementById('ai-opt-signature').checked;
      const includeUnsubscribe = document.getElementById('ai-opt-unsub').checked;
      const tone = document.getElementById('ai-tone-select').value;
      const codeArea = document.getElementById('code-textarea');
      const stored = typeof window.loadStoredOrgSettings === 'function' ? window.loadStoredOrgSettings() : {};
      const isDarkOutput = /\b(?:dark|black|night|midnight|obsidian|charcoal|amoled|noir|slate)\b/i.test(`${tone} ${prompt}`);
      const sigHtml = includeSignature && typeof window.buildOrgSignatureHTML === 'function'
        ? window.buildOrgSignatureHTML({
            ...stored,
            signature: document.getElementById('input-signature')?.value || stored.signature,
            orgName: document.getElementById('input-org-name')?.value || stored.orgName,
            orgUrl: document.getElementById('input-org-url')?.value || stored.orgUrl,
            sigEnabled: true
          }, { isDark: isDarkOutput, font: STATE.fontFamily })
        : '';

      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`${window.API_BASE_URL}/api/ai/generate-html`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt,
          tone,
          currentHtml: refine ? (codeArea?.value || '') : '',
          subject: document.getElementById('input-subject')?.value || '',
          includeSignature,
          signatureHtml: sigHtml,
          includeUnsubscribe,
          orgName: document.getElementById('input-org-name')?.value || stored.orgName || '',
          orgUrl: document.getElementById('input-org-url')?.value || stored.orgUrl || '',
          accentColor: STATE.accentColor || '#ffd641'
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAlert(data.error || 'AI generation failed.', true);
        return;
      }

      if (codeArea) codeArea.value = data.html;
      STATE.codeEdited = true;
      // Populate empty subject line from generated <title>
      const subjInput = document.getElementById('input-subject');
      if (subjInput && !subjInput.value.trim()) {
        const titleMatch = data.html.match(/<title>([^<]+)<\/title>/i);
        if (titleMatch) {
          const decoded = new DOMParser().parseFromString(titleMatch[1], 'text/html').body.textContent.trim();
          if (decoded) subjInput.value = decoded;
        }
      }
      const iframe = document.getElementById('email-preview-iframe');
      const member = STATE.members.find(m => m.id === STATE.previewMemberId) || STATE.members.find(m => !m.is_deleted) || null;
      if (iframe && typeof mergeTags === 'function') {
        iframe.srcdoc = mergeTags(data.html, member);
      } else if (iframe) {
        iframe.srcdoc = data.html;
      }
      if (subjInput && document.getElementById('preview-subject')) {
        document.getElementById('preview-subject').textContent = typeof mergeTags === 'function' ? mergeTags(subjInput.value, member) : subjInput.value;
      }
      if (typeof saveComposerState === 'function') saveComposerState();
      setAlert(`Generated with ${data.model}. Applied to HTML editor and live preview.`);
      if (typeof showToast === 'function') showToast('HTML generated and applied!');
      document.getElementById('ai-opt-refine').checked = true;
      document.getElementById('ai-agent-modal')?.classList.remove('open');
    } catch (err) {
      setAlert(`Network error: ${err.message}`, true);
    } finally {
      genBtn.disabled = false;
      genBtn.innerHTML = prevLabel;
    }
  }

  function openAiAgent() {
    createModal();
    setAlert('');
    document.getElementById('ai-agent-modal').classList.add('open');
    refreshStatus();
    document.getElementById('ai-prompt-input')?.focus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['btn-ai-agent', 'btn-ai-agent-code']) {
      document.getElementById(id)?.addEventListener('click', openAiAgent);
    }
  });

  window.openAiAgent = openAiAgent;
})();
