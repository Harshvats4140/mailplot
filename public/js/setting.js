        /* ══════════════════════════════════════════════════════════
           MAILPILOT SETTINGS — Engine
        ══════════════════════════════════════════════════════════ */

        const SETTINGS_KEY = 'mf_settings';
        const DEFAULTS = {
            darkMode: false, compactTables: false, liveDot: true,
            dateFormat: 'long', timezone: 'auto',
            orgName: 'Ascent Circle', orgUrl: 'https://ascentcircle.in',
            fromName: 'Ascent Circle', fromEmail: 'ascentcircle.official@gmail.com', replyTo: 'ascentcircle.official@gmail.com',
            signature: 'With excitement, The Team', footerNote: "You're receiving this because you're part of our community. {{Email}}",
            sigEnabled: true, sigLayout: 'accent', sigColor: '#1f6feb',
            sigName: '', sigRole: '', sigOrg: '', sigPhone: '', sigEmail: '',
            sigWebsite: '', sigLogo: '', sigAddress: '', sigTagline: '',
            sigLinkedin: '', sigTwitter: '', sigInstagram: '', sigGithub: '', sigYoutube: '',
            logo: '', btnColor: '#1f6feb', accentColor: '#1f6feb',
            bgColor: '#ffffff', fontFamily: 'Arial, sans-serif', emailWidth: '600',
            defaultTemplate: 'event',
            smtpHost: '', smtpPort: '587', smtpUser: '', smtpPass: '', smtpEncryption: 'tls',
            sendDelay: 300, batchSize: 500,
            confirmBeforeSend: true, skipDuplicates: true, validateEmails: true, autoRetry: false,
            detailedLogs: true, logRetention: '30',
            notifyComplete: true, notifyFailure: true, notifyImport: true, notifySound: false,
            requireUnsubscribe: true, requireConsent: false,
            supabaseUrl: '',
            supabaseKey: '',
            supabaseTable: 'users',
            sbAutoPull: false, sbPushAfterBroadcast: false,
        };

        // Only user-editable, non-secret fields belong in browser caches and backups.
        function portableSettings(source) {
            return Object.fromEntries(Object.keys(DEFAULTS)
                .filter(key => key !== 'smtpPass' && key !== 'supabaseKey' && Object.hasOwn(source, key))
                .map(key => [key, source[key]]));
        }

        let settings = { ...DEFAULTS };
        let dirty = false;

        async function loadSettings() {
            try {
                const raw = localStorage.getItem(SETTINGS_KEY);
                if (raw) settings = { ...DEFAULTS, ...portableSettings(JSON.parse(raw)) };

                // Hardened: purge any legacy client-side credentials
                localStorage.removeItem('mf_smtp_pass');
                localStorage.removeItem('mf_smtp_user');

                const headers = await getAuthHeaders();
                const res = await apiFetch(`${window.API_BASE_URL}/api/settings`, { headers });
                if (res.ok) {
                    const data = await res.json();
                    if (data.success && data.settings) {
                        settings = { ...settings, ...data.settings };
                        // Save a sanitized version to local storage (no passwords)
                        const sanitized = portableSettings(settings);
                        localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized));
                    }
                }

                // Sync settings.darkMode from global mf_theme if set
                const globalTheme = localStorage.getItem('mf_theme');
                if (globalTheme) {
                    settings.darkMode = (globalTheme === 'dark');
                }
            } catch (e) {
                console.error("Error loading server settings:", e);
            }
        }
        async function persistSettings() {
            // Save sanitized local fallback (without password)
            const sanitized = portableSettings(settings);
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized));
            localStorage.setItem('mf_theme', settings.darkMode ? 'dark' : 'light');

            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/settings`, {
                    method: 'POST',
                    headers: headers,
                    body: JSON.stringify({ settings })
                });
                if (!res.ok) throw new Error('Save failed');
                if (res.ok) {
                    const data = await res.json();
                    if (!data.success) throw new Error('Save failed');
                    if (data.success && data.settings) {
                        settings = { ...settings, ...data.settings };
                        const passEl = document.getElementById('set-smtp-pass');
                        if (passEl) passEl.value = settings.smtpPass || '';
                    }
                }
            } catch (e) {
                markDirty();
                showToast('Unable to save settings on the server.', 'err');
                return false;
            }

            dirty = false;
            updateSaveStatus();
            return true;
        }
        function markDirty() {
            dirty = true;
            updateSaveStatus();
        }
        function updateSaveStatus() {
            const el = document.getElementById('save-status');
            if (dirty) {
                el.innerHTML = '<i class="fa-solid fa-circle" style="color:var(--gold2)"></i> Unsaved changes';
            } else {
                el.innerHTML = '<i class="fa-solid fa-circle-check"></i> Settings saved';
            }
        }

        function showToast(msg, type = 'ok') {
            const t = document.getElementById('toast');
            t.querySelector('#toast-msg').textContent = msg;
            t.querySelector('i').className = `fa-solid fa-${type === 'ok' ? 'circle-check' : type === 'err' ? 'circle-xmark' : 'triangle-exclamation'}`;
            t.className = `toast show ${type}`;
            clearTimeout(t._t); t._t = setTimeout(() => { t.className = 'toast'; }, 2800);
        }

        // ── BIND FORM <-> SETTINGS ──────────────────────────────────
        const FIELD_MAP = {
            'set-dark-mode': 'darkMode', 'set-compact-tables': 'compactTables', 'set-live-dot': 'liveDot',
            'set-date-format': 'dateFormat', 'set-timezone': 'timezone',
            'set-org-name': 'orgName', 'set-org-url': 'orgUrl',
            'set-from-name': 'fromName', 'set-from-email': 'fromEmail', 'set-reply-to': 'replyTo',
            'set-signature': 'signature', 'set-footer-note': 'footerNote',
            'set-sig-enabled': 'sigEnabled', 'set-sig-layout': 'sigLayout', 'set-sig-color': 'sigColor',
            'set-sig-name': 'sigName', 'set-sig-role': 'sigRole', 'set-sig-org': 'sigOrg',
            'set-sig-phone': 'sigPhone', 'set-sig-email': 'sigEmail', 'set-sig-website': 'sigWebsite',
            'set-sig-logo': 'sigLogo', 'set-sig-address': 'sigAddress', 'set-sig-tagline': 'sigTagline',
            'set-sig-linkedin': 'sigLinkedin', 'set-sig-twitter': 'sigTwitter',
            'set-sig-instagram': 'sigInstagram', 'set-sig-github': 'sigGithub', 'set-sig-youtube': 'sigYoutube',
            'set-bg-color': 'bgColor', 'set-font-family': 'fontFamily', 'set-email-width': 'emailWidth',
            'set-default-template': 'defaultTemplate',
            'set-smtp-host': 'smtpHost', 'set-smtp-port': 'smtpPort', 'set-smtp-user': 'smtpUser',
            'set-smtp-pass': 'smtpPass', 'set-smtp-encryption': 'smtpEncryption',
            'set-send-delay': 'sendDelay', 'set-batch-size': 'batchSize',
            'set-confirm-before-send': 'confirmBeforeSend', 'set-skip-duplicates': 'skipDuplicates',
            'set-validate-emails': 'validateEmails', 'set-auto-retry': 'autoRetry',
            'set-detailed-logs': 'detailedLogs', 'set-log-retention': 'logRetention',
            'set-notify-complete': 'notifyComplete', 'set-notify-failure': 'notifyFailure',
            'set-notify-import': 'notifyImport', 'set-notify-sound': 'notifySound',
            'set-require-unsubscribe': 'requireUnsubscribe', 'set-require-consent': 'requireConsent',
            'set-supabase-url': 'supabaseUrl', 'set-supabase-key': 'supabaseKey',
            'set-supabase-table': 'supabaseTable',
            'set-sb-auto-pull': 'sbAutoPull', 'set-sb-push-after-broadcast': 'sbPushAfterBroadcast',
        };

        function populateForm() {
            Object.entries(FIELD_MAP).forEach(([elId, key]) => {
                const el = document.getElementById(elId);
                if (!el) return;
                if (el.type === 'checkbox') el.checked = !!settings[key];
                else el.value = settings[key] ?? '';
            });
            // Colors
            document.querySelectorAll('.c-dot[data-target="btn"]').forEach(d => d.classList.toggle('active', d.dataset.color === settings.btnColor));
            document.querySelectorAll('.c-dot[data-target="accent"]').forEach(d => d.classList.toggle('active', d.dataset.color === settings.accentColor));
            document.getElementById('set-btn-color-custom').value = settings.btnColor;
            document.getElementById('set-accent-color-custom').value = settings.accentColor;
            // Logo
            renderLogoPreview();
            renderOrgSignaturePreview();
            // Theme
            document.documentElement.dataset.theme = settings.darkMode ? 'dark' : 'light';
            updateThemeIcon();
        }

        function bindFormListeners() {
            Object.entries(FIELD_MAP).forEach(([elId, key]) => {
                const el = document.getElementById(elId);
                if (!el) return;
                const evt = (el.tagName === 'SELECT' || el.type === 'checkbox') ? 'change' : 'input';
                el.addEventListener(evt, () => {
                    settings[key] = el.type === 'checkbox' ? el.checked : el.value;
                    markDirty();
                    if (elId === 'set-dark-mode') {
                        document.documentElement.dataset.theme = el.checked ? 'dark' : 'light';
                        updateThemeIcon();
                    }
                    if (elId.startsWith('set-sig-') || ['set-signature', 'set-org-name', 'set-org-url', 'set-from-email'].includes(elId)) {
                        renderOrgSignaturePreview();
                    }
                });
            });
        }

        // ── COLOR DOTS ──────────────────────────────────────────────
        document.querySelectorAll('.c-dot[data-target="btn"]').forEach(dot => {
            dot.addEventListener('click', () => {
                document.querySelectorAll('.c-dot[data-target="btn"]').forEach(d => d.classList.remove('active'));
                dot.classList.add('active');
                settings.btnColor = dot.dataset.color;
                document.getElementById('set-btn-color-custom').value = dot.dataset.color;
                markDirty();
            });
        });
        document.getElementById('set-btn-color-custom').addEventListener('input', function () {
            settings.btnColor = this.value;
            document.querySelectorAll('.c-dot[data-target="btn"]').forEach(d => d.classList.remove('active'));
            markDirty();
        });
        document.querySelectorAll('.c-dot[data-target="accent"]').forEach(dot => {
            dot.addEventListener('click', () => {
                document.querySelectorAll('.c-dot[data-target="accent"]').forEach(d => d.classList.remove('active'));
                dot.classList.add('active');
                settings.accentColor = dot.dataset.color;
                document.getElementById('set-accent-color-custom').value = dot.dataset.color;
                markDirty();
            });
        });
        document.getElementById('set-accent-color-custom').addEventListener('input', function () {
            settings.accentColor = this.value;
            document.querySelectorAll('.c-dot[data-target="accent"]').forEach(d => d.classList.remove('active'));
            markDirty();
        });

        function renderOrgSignaturePreview() {
            const box = document.getElementById('org-sig-preview');
            const wrap = document.getElementById('org-sig-builder');
            if (wrap) wrap.style.display = settings.sigEnabled === false ? 'none' : '';
            if (!box || typeof window.buildOrgSignatureHTML !== 'function') return;
            box.innerHTML = window.buildOrgSignatureHTML(settings, { isDark: false }) ||
                '<span style="color:#6e736f;font-size:13px">Fill in your details above to preview your organization signature.</span>';
        }
        document.getElementById('btn-copy-sig-html')?.addEventListener('click', async () => {
            if (typeof window.buildOrgSignatureHTML !== 'function') return;
            const html = window.buildOrgSignatureHTML(settings, { isDark: false });
            try {
                await navigator.clipboard.writeText(html);
                showToast('Organization signature HTML copied');
            } catch {
                showToast('Copy failed — please copy manually', 'warn');
            }
        });

        // ── LOGO UPLOAD ─────────────────────────────────────────────
        function renderLogoPreview() {
            const preview = document.getElementById('logo-preview');
            if (settings.logo && /^(?:data:image\/(?:png|jpe?g|gif|webp|svg\+xml);base64,|https?:\/\/)/i.test(String(settings.logo))) {
                const img = document.createElement('img');
                img.src = String(settings.logo);
                img.alt = 'Logo';
                img.loading = 'lazy';
                img.decoding = 'async';
                preview.replaceChildren(img);
            } else {
                preview.innerHTML = `<i class="fa-solid fa-image"></i>`;
            }
        }
        function compressLogoFile(file) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onerror = () => reject(new Error('Could not read image file.'));
                reader.onload = (e) => {
                    const dataUrl = e.target.result;
                    // Keep vector logos as SVG; convert all raster uploads to compact WebP.
                    if (file.type === 'image/svg+xml') {
                        if (file.size > 300000) return reject(new Error('SVG file is too large (max 300KB).'));
                        return resolve({ dataUrl, compressed: false });
                    }
                    const img = new Image();
                    img.onerror = () => reject(new Error('Invalid image file.'));
                    img.onload = () => {
                        const maxSide = 320;
                        let { width, height } = img;
                        const scale = Math.min(1, maxSide / Math.max(width, height));
                        width = Math.max(1, Math.round(width * scale));
                        height = Math.max(1, Math.round(height * scale));
                        const canvas = document.createElement('canvas');
                        canvas.width = width;
                        canvas.height = height;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, width, height);
                        let out = canvas.toDataURL('image/webp', 0.82);
                        if (!out.startsWith('data:image/webp;')) out = canvas.toDataURL('image/png');
                        if (out.length > 260000) return reject(new Error('Logo image is too large after conversion. Try a smaller image.'));
                        resolve({ dataUrl: out, compressed: true });
                    };
                    img.src = dataUrl;
                };
                reader.readAsDataURL(file);
            });
        }
        document.getElementById('btn-upload-logo').addEventListener('click', () => document.getElementById('logo-file-input').click());
        document.getElementById('logo-file-input').addEventListener('change', async function () {
            const f = this.files[0];
            this.value = '';
            if (!f) return;
            if (f.size > 10 * 1024 * 1024) { showToast('Logo file exceeds 10MB limit.', 'warn'); return; }
            try {
                const { dataUrl, compressed } = await compressLogoFile(f);
                settings.logo = dataUrl;
                renderLogoPreview();
                renderOrgSignaturePreview();
                markDirty();
                showToast(compressed ? 'Logo converted to WebP' : 'Logo uploaded');
            } catch (err) {
                showToast(err.message || 'Could not process logo.', 'err');
            }
        });
        document.getElementById('btn-remove-logo').addEventListener('click', () => {
            settings.logo = '';
            renderLogoPreview();
            renderOrgSignaturePreview();
            markDirty();
        });

        // ── SMTP PRESETS ────────────────────────────────────────────


        const PRESETS = {
            gmail: { host: 'smtp.gmail.com', port: '587', enc: 'tls' },
            outlook: { host: 'smtp.office365.com', port: '587', enc: 'tls' },
            zoho: { host: 'smtp.zoho.com', port: '587', enc: 'tls' },
            sendgrid: { host: 'smtp.sendgrid.net', port: '587', enc: 'tls' },
            mailgun: { host: 'smtp.mailgun.org', port: '587', enc: 'tls' },
            ses: { host: 'email-smtp.us-east-1.amazonaws.com', port: '587', enc: 'tls' },
        };
        document.querySelectorAll('.preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const p = PRESETS[btn.dataset.preset];
                if (!p) return;
                document.getElementById('set-smtp-host').value = p.host;
                document.getElementById('set-smtp-port').value = p.port;
                document.getElementById('set-smtp-encryption').value = p.enc;
                settings.smtpHost = p.host; settings.smtpPort = p.port; settings.smtpEncryption = p.enc;
                markDirty();
                showToast(`Loaded ${btn.querySelector('.pname').textContent} preset`);
            });
        });

        // Password visibility toggle
        document.getElementById('toggle-smtp-pass').addEventListener('click', function () {
            const inp = document.getElementById('set-smtp-pass');
            const isPw = inp.type === 'password';
            inp.type = isPw ? 'text' : 'password';
            this.setAttribute('aria-label', isPw ? 'Hide SMTP password' : 'Show SMTP password');
            this.querySelector('i').className = `fa-solid fa-eye${isPw ? '-slash' : ''}`;
        });

        // Test connection
        document.getElementById('btn-test-connection').addEventListener('click', async function () {
            const host = document.getElementById('set-smtp-host').value.trim();
            const port = document.getElementById('set-smtp-port').value.trim();
            const user = document.getElementById('set-smtp-user').value.trim();
            const pass = document.getElementById('set-smtp-pass').value.trim();
            const secure = document.getElementById('set-smtp-encryption').value;
            const result = document.getElementById('test-conn-result');

            if (!host || !user || !pass) {
                result.innerHTML = '<span style="color:var(--red2)"><i class="fa-solid fa-circle-xmark"></i> Provide SMTP host, username, and password to test connection.</span>';
                showToast('Enter all SMTP credentials before testing', 'warn');
                return;
            }

            result.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:var(--text3)"></i> Testing connection…';
            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/settings/test`, {
                    method: 'POST',
                    headers: headers,
                    body: JSON.stringify({ host, port, user, pass, secure })
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    result.innerHTML = '<span style="color:var(--green)"><i class="fa-solid fa-circle-check"></i> Connection successful! SMTP settings are correct.</span>';
                    showToast('SMTP connection test succeeded!', 'ok');
                } else {
                    result.innerHTML = `<span style="color:var(--red2)"><i class="fa-solid fa-circle-xmark"></i> Connection failed: ${esc(data.error || 'Unknown error')}</span>`;
                    showToast('SMTP connection test failed', 'err');
                }
            } catch (e) {
                console.error("SMTP test connection error:", e);
                result.innerHTML = '<span style="color:var(--red2)"><i class="fa-solid fa-circle-xmark"></i> Network error during SMTP test.</span>';
                showToast('SMTP connection test error', 'err');
            }
        });

        // All Settings controls are now active and persisted.

        // ── NAV SWITCHING ───────────────────────────────────────────
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', () => {
                document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
                document.querySelectorAll('.settings-section').forEach(s => s.classList.remove('active'));
                item.classList.add('active');
                document.getElementById('sec-' + item.dataset.target).classList.add('active');
                document.querySelector('.settings-main').scrollTop = 0;
                history.replaceState(null, '', '#' + item.dataset.target);
            });
        });

        // ── THEME TOGGLE (topbar) ──────────────────────────────────
        document.getElementById('theme-toggle').addEventListener('click', () => {
            // common.js toggles the theme first, so we just read the updated theme and update settings
            setTimeout(() => {
                const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
                settings.darkMode = isDark;
                const setDarkModeCheckbox = document.getElementById('set-dark-mode');
                if (setDarkModeCheckbox) {
                    setDarkModeCheckbox.checked = isDark;
                }
                markDirty();
            }, 50);
        });

        // ── SAVE / DISCARD ──────────────────────────────────────────
        document.getElementById('btn-save-settings').addEventListener('click', async () => {
            clearTimeout(autosaveTimer);
            if (await persistSettings()) {
                showToast('Settings saved successfully');
                if (settings.smtpHost && settings.fromEmail && typeof window.completeSetupStep === 'function') {
                    window.completeSetupStep('smtp');
                }
            }
        });
        document.getElementById('btn-discard').addEventListener('click', async () => {
            clearTimeout(autosaveTimer);
            await loadSettings();
            populateForm();
            dirty = false;
            updateSaveStatus();
            showToast('Changes discarded', 'warn');
        });

        // Autosave every change after short debounce too (so reloading mid-edit doesn't lose everything)
        let autosaveTimer;
        function scheduleAutosave() {
            clearTimeout(autosaveTimer);
            autosaveTimer = setTimeout(() => { if (dirty) persistSettings(); }, 2000);
        }
        document.querySelector('.settings-main').addEventListener('input', scheduleAutosave);
        document.querySelector('.settings-main').addEventListener('change', scheduleAutosave);

        // ── DATA MANAGEMENT ─────────────────────────────────────────
        function getMembers() { try { return JSON.parse(localStorage.getItem('mf_members') || '[]'); } catch (e) { return []; } }
        function getGroups() { try { return JSON.parse(localStorage.getItem('mf_groups') || '[]'); } catch (e) { return []; } }

        function refreshDataStats() {
            const members = getMembers();
            const groups = getGroups();
            document.getElementById('data-stat-members').textContent = members.length;
            document.getElementById('data-stat-groups').textContent = groups.length;
            const totalBytes = (localStorage.getItem('mf_members') || '').length + (localStorage.getItem('mf_groups') || '').length + (localStorage.getItem(SETTINGS_KEY) || '').length;
            document.getElementById('data-stat-size').textContent = (totalBytes / 1024).toFixed(1) + ' KB';
            const lastMod = localStorage.getItem('mf_last_modified');
            document.getElementById('data-stat-updated').textContent = lastMod ? new Date(parseInt(lastMod)).toLocaleDateString() : 'Today';
        }
        function updateSmtpDot() {
            const dot = document.getElementById('smtp-status-dot');
            if (dot) dot.style.background = (settings.gmailConnected || settings.outlookConnected || settings.smtpHost) ? 'var(--green)' : 'var(--text2)';
        }

        document.getElementById('btn-export-backup').addEventListener('click', () => {
            const backup = {
                version: '2.0', exportedAt: new Date().toISOString(),
                members: getMembers(), groups: getGroups(), settings: portableSettings(settings),
            };
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
            a.download = `mailpilot-backup-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            showToast('Backup exported');
        });

        document.getElementById('btn-import-backup').addEventListener('click', () => document.getElementById('backup-file-input').click());
        document.getElementById('backup-file-input').addEventListener('change', function () {
            const f = this.files[0];
            if (!f) return;
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = JSON.parse(e.target.result);
                    if (data.members) localStorage.setItem('mf_members', JSON.stringify(data.members));
                    if (data.groups) localStorage.setItem('mf_groups', JSON.stringify(data.groups));
                    if (data.settings) { settings = { ...settings, ...portableSettings(data.settings) }; persistSettings(); populateForm(); }
                    refreshDataStats();
                    showToast('Backup imported successfully');
                } catch (err) {
                    showToast('Invalid backup file', 'err');
                }
            };
            reader.readAsText(f);
            this.value = '';
        });

        document.getElementById('btn-export-members-csv').addEventListener('click', () => {
            const members = getMembers();
            if (!members.length) { showToast('No members to export', 'warn'); return; }
            const rows = [['name', 'email', 'college', 'phone', 'group'],
            ...members.map(m => [m.name, m.email, m.college || '', m.phone || '', m.group || ''])];
            const csv = encodeCsv(rows);
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
            a.download = 'members.csv'; a.click();
            showToast('Members exported as CSV');
        });

        // ── DANGER ZONE ─────────────────────────────────────────────
        function openConfirm(title, desc, requireTyping, onConfirm) {
            const modal = document.getElementById('confirm-modal');
            document.getElementById('confirm-title').textContent = title;
            document.getElementById('confirm-desc').textContent = desc;
            const input = document.getElementById('confirm-input');
            const okBtn = document.getElementById('confirm-ok');
            if (requireTyping) {
                input.style.display = 'block';
                input.value = '';
                input.placeholder = `Type ${requireTyping} to confirm`;
                okBtn.disabled = true;
                input.oninput = () => { okBtn.disabled = input.value !== requireTyping; };
            } else {
                input.style.display = 'none';
                okBtn.disabled = false;
            }
            modal.classList.add('open');
            okBtn.onclick = () => {
                if (requireTyping && input.value !== requireTyping) return;
                onConfirm();
                modal.classList.remove('open');
            };
        }
        document.getElementById('confirm-cancel').addEventListener('click', () => document.getElementById('confirm-modal').classList.remove('open'));

        document.getElementById('btn-danger-clear-members').addEventListener('click', () => {
            openConfirm('Clear all members?', 'This will permanently delete every member from your directory (both locally and on the server). This cannot be undone.', 'DELETE', async () => {
                try {
                    const headers = await getAuthHeaders();
                    const res = await fetchAllPages(`${window.API_BASE_URL}/api/members`, { headers });
                    if (res.ok) {
                        const payload = await res.json();
                        const ids = (payload.data || []).map(m => m.id).filter(Boolean);
                        if (ids.length) {
                            await apiFetch(`${window.API_BASE_URL}/api/members/bulk-delete`, {
                                method: 'POST',
                                headers: { ...headers, 'Content-Type': 'application/json' },
                                body: JSON.stringify({ ids, scope: 'user' })
                            });
                        }
                    }
                } catch (err) {
                    showToast('Could not clear server members right now.', 'err');
                    return;
                }
                localStorage.setItem('mf_members', '[]');
                if (typeof STATE !== 'undefined') STATE.members = [];
                refreshDataStats();
                showToast('All members cleared');
            });
        });
        document.getElementById('btn-danger-reset-settings').addEventListener('click', () => {
            openConfirm('Reset all settings?', 'Every setting on this page will be restored to its default value. Members and groups are not affected.', null, () => {
                settings = { ...DEFAULTS };
                persistSettings();
                populateForm();
                showToast('Settings reset to defaults');
            });
        });
        document.getElementById('btn-danger-erase-all').addEventListener('click', () => {
            openConfirm('Erase everything?', 'This deletes ALL your members, groups, campaigns, templates, and settings. Your previous sent email history and monthly email quota limit will be preserved.', 'ERASE', async () => {
                try {
                    const headers = await getAuthHeaders();
                    const res = await apiFetch(`${window.API_BASE_URL}/api/workspace/erase-all`, {
                        method: 'POST',
                        headers: { ...headers, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ confirm: 'ERASE' })
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || !data.success) {
                        showToast(data.error || 'Could not erase all data. Please try again.', 'err');
                        return;
                    }
                } catch {
                    showToast('Could not reach the server to erase all data.', 'err');
                    return;
                }
                ['mf_members', 'mf_groups', 'mf_campaigns', 'mf_active_campaign', 'mf_templates', 'mf_drafts', 'mf_composer_state', SETTINGS_KEY].forEach(k => localStorage.removeItem(k));
                settings = { ...DEFAULTS };
                if (typeof STATE !== 'undefined') {
                    STATE.members = [];
                    STATE.campaigns = [];
                    STATE.activeCampaign = null;
                }
                populateForm();
                refreshDataStats();
                showToast('Everything erased. Your monthly quota limit is preserved.');
            });
        });

        // ── SUPABASE SYNCHRONIZATION ENGINE ─────────────────────────
        function getSbCredentials() {
            const url = document.getElementById('set-supabase-url').value.trim();
            const key = document.getElementById('set-supabase-key').value.trim();
            const table = document.getElementById('set-supabase-table').value.trim() || 'users';
            return { url, key, table };
        }

        function logSbSync(msg, type = 'info') {
            const logEl = document.getElementById('sb-sync-log');
            if (!logEl) return;
            logEl.style.display = 'block';
            const time = new Date().toLocaleTimeString();
            let color = 'var(--text2)';
            let icon = 'ℹ';
            if (type === 'success') { color = 'var(--green)'; icon = '✔'; }
            if (type === 'error') { color = 'var(--red2)'; icon = '✘'; }
            if (type === 'warning') { color = 'var(--gold2)'; icon = '⚠'; }
            const entry = document.createElement('div');
            entry.style.color = color;
            entry.style.marginBottom = '0.25rem';
            entry.textContent = `[${time}] ${icon} ${String(msg || '')}`;
            logEl.appendChild(entry);
            logEl.scrollTop = logEl.scrollHeight;
        }

        // Test connection
        document.getElementById('btn-sb-test').addEventListener('click', async () => {
            const resultEl = document.getElementById('sb-test-result');
            const badgeEl = document.getElementById('sb-conn-badge');
            
            resultEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:var(--text3)"></i> Testing connection via relay...';
            badgeEl.style.display = 'none';

            try {
                const table = document.getElementById('set-supabase-table').value.trim() || 'users';
                const headers = await getAuthHeaders();
                const res = await fetchAllPages(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, { headers });
                if (!res.ok) throw new Error(res.statusText);
                const data = await res.json();
                if (!data.success) throw new Error(data.error);
                
                resultEl.innerHTML = '<span style="color:var(--green)"><i class="fa-solid fa-circle-check"></i> Connected successfully!</span>';
                badgeEl.style.display = 'inline-flex';
                showToast('Supabase connection successful!', 'ok');
            } catch (err) {
                console.error(err);
                resultEl.innerHTML = `<span style="color:var(--red2)"><i class="fa-solid fa-circle-xmark"></i> Connection failed: ${esc(err.message || 'Unknown error')}</span>`;
                badgeEl.style.display = 'none';
                showToast('Supabase connection failed', 'err');
            }
        });

        // Toggle Key Visibility
        document.getElementById('toggle-sb-key').addEventListener('click', function () {
            const inp = document.getElementById('set-supabase-key');
            const isPw = inp.type === 'password';
            inp.type = isPw ? 'text' : 'password';
            this.setAttribute('aria-label', isPw ? 'Hide service key' : 'Show service key');
            this.querySelector('i').className = `fa-solid fa-eye${isPw ? '-slash' : ''}`;
        });

        // Refresh Counts
        async function refreshSbCounts() {
            // Local count
            const localM = getMembers();
            document.getElementById('sb-stat-local').textContent = localM.length;
            
            const remoteEl = document.getElementById('sb-stat-remote');
            remoteEl.textContent = '...';
            try {
                const table = settings.supabaseTable || 'users';
                const headers = await getAuthHeaders();
                const res = await fetchAllPages(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, { headers });
                if (!res.ok) throw new Error(res.statusText);
                const result = await res.json();
                if (!result.success) throw new Error(result.error);
                remoteEl.textContent = result.data ? result.data.length : 0;
            } catch (err) {
                console.error(err);
                remoteEl.textContent = 'error';
            }
        }
        document.getElementById('btn-sb-count').addEventListener('click', refreshSbCounts);

        // Pull from Supabase
        document.getElementById('btn-sb-pull').addEventListener('click', async () => {
            const btn = document.getElementById('btn-sb-pull');
            const orig = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Pulling...';
            
            logSbSync('Starting members pull from Supabase table...');
            try {
                const table = settings.supabaseTable || 'users';
                const headers = await getAuthHeaders();
                const res = await fetchAllPages(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, { headers });
                if (!res.ok) throw new Error(res.statusText);
                const result = await res.json();
                if (!result.success) throw new Error(result.error);
                
                const data = result.data;
                if (!data || !data.length) {
                    logSbSync('No members found in remote database table.', 'warning');
                    showToast('No remote members found', 'warn');
                    btn.disabled = false;
                    btn.innerHTML = orig;
                    refreshSbCounts();
                    return;
                }
                
                logSbSync(`Fetched ${data.length} member records from Supabase. Merging into local database...`);
                
                const deletedIds = new Set(JSON.parse(localStorage.getItem('mf_deleted_ids') || '[]'));
                
                const remoteMembers = data.map(remote => ({
                    id: remote.id || remote.email,
                    name: remote.name || remote.email.split('@')[0],
                    email: remote.email,
                    college: remote.college || '',
                    phone: remote.phone || '',
                    group: remote.group || (remote.role === 'admin' ? 'Admin' : 'General'),
                    custom: remote.custom || null
                }));

                // Filter out deleted IDs
                const filteredRemote = remoteMembers.filter(m => !deletedIds.has(m.id));
                
                let localMembers = getMembers();
                let added = 0;
                let updated = 0;
                
                filteredRemote.forEach(remote => {
                    const email = (remote.email || '').trim().toLowerCase();
                    if (!email) return;
                    
                    const idx = localMembers.findIndex(m => (m.email || '').trim().toLowerCase() === email);
                    if (idx > -1) {
                        localMembers[idx] = { ...localMembers[idx], ...remote };
                        updated++;
                    } else {
                        localMembers.push(remote);
                        added++;
                    }
                });
                
                localStorage.setItem('mf_members', JSON.stringify(localMembers));
                
                const groups = Array.from(new Set(localMembers.map(m => m.group || 'General')));
                if (!groups.includes('General')) groups.unshift('General');
                localStorage.setItem('mf_groups', JSON.stringify(groups));
                
                logSbSync(`Pull completed! Added ${added} new members, updated ${updated} existing.`, 'success');
                showToast(`Pulled ${added + updated} members from Supabase`, 'ok');
                
                localStorage.setItem('mf_last_modified', Date.now().toString());
                
                refreshDataStats();
                refreshSbCounts();
            } catch (err) {
                console.error(err);
                logSbSync(`Pull failed: ${err.message || 'Unknown error'}`, 'error');
                showToast('Pull failed', 'err');
            } finally {
                btn.disabled = false;
                btn.innerHTML = orig;
            }
        });

        // Push to Supabase
        document.getElementById('btn-sb-push').addEventListener('click', async () => {
            const localMembers = getMembers();
            if (!localMembers.length) {
                showToast('No local members to push', 'warn');
                return;
            }
            
            const btn = document.getElementById('btn-sb-push');
            const orig = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Pushing...';
            
            logSbSync('Starting members push to Supabase table...');
            try {
                const table = settings.supabaseTable || 'users';
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const localBatch = localMembers.filter(m => !m.id || String(m.id).startsWith('mp_'));
                const legacyOnes = localMembers.filter(m => m.id && !String(m.id).startsWith('mp_'));
                if (localBatch.length) {
                    const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, {
                        method: 'POST',
                        headers: headers,
                        body: JSON.stringify(localBatch)
                    });
                    const result = await response.json();
                    if (!result.success) throw new Error(result.error);
                }
                for (const m of legacyOnes) {
                    const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, {
                        method: 'POST',
                        headers: headers,
                        body: JSON.stringify([m])
                    });
                    const result = await response.json();
                    if (!result.success) throw new Error(result.error);
                }
                
                logSbSync(`Push completed! Successfully synchronized ${localMembers.length} member records.`, 'success');
                showToast(`Pushed ${localMembers.length} members to Supabase`, 'ok');
                
                refreshSbCounts();
            } catch (err) {
                console.error(err);
                logSbSync(`Push failed: ${err.message || 'Unknown error'}.`, 'error');
                showToast('Push failed', 'err');
            } finally {
                btn.disabled = false;
                btn.innerHTML = orig;
            }
        });

        // ── INIT ────────────────────────────────────────────────────
        document.addEventListener('DOMContentLoaded', () => {
            (async () => {
                await loadSettings();
                populateForm();
                const urlParams = new URLSearchParams(location.search);
                const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
                const hashProvider = hashParams.get('oauth') === 'handoff' ? hashParams.get('provider') : '';
                const oauthProvider = ['gmail', 'outlook', 'zoho'].find(provider => urlParams.has(provider) || hashProvider === provider);
                if (oauthProvider) {
                    document.querySelector('[data-target="smtp"]')?.click();
                    const oauthResult = urlParams.get(oauthProvider) || (hashProvider === oauthProvider ? 'handoff' : '');
                    const handoff = urlParams.get('handoff') || hashParams.get('handoff');
                    history.replaceState({}, '', location.pathname + '#smtp');
                    if (oauthResult === 'handoff') {
                        const result = await window.completeOAuthHandoff(oauthProvider, handoff);
                        if (result.success) {
                            await loadSettings();
                            populateForm();
                            renderGmailOAuthUI(settings);
                            renderOutlookOAuthUI(settings);
                            renderZohoOAuthUI(settings);
                            const label = oauthProvider === 'zoho' ? 'Zoho Mail' : oauthProvider === 'outlook' ? 'Outlook' : 'Gmail';
                            showToast(result.email ? `${label} connected: ${result.email}` : `${label} connected successfully!`);
                            if (typeof window.completeSetupStep === 'function') window.completeSetupStep('smtp');
                        } else {
                            showToast(result.error, 'err');
                        }
                    } else if (oauthResult === 'error') {
                        showToast(urlParams.get('reason') || 'Could not connect your email account.', 'err');
                    } else {
                        showToast('Please connect your email account again to finish setup.', 'err');
                    }
                } else if (location.hash) {
                    const tab = [...document.querySelectorAll('.nav-item[data-target]')]
                        .find(item => item.dataset.target === location.hash.slice(1) && item.style.display !== 'none');
                    tab?.click();
                }
                renderAppPasswords();
                renderGmailOAuthUI(settings);
                renderOutlookOAuthUI(settings);
                renderZohoOAuthUI(settings);
                bindFormListeners();
                refreshDataStats();
                updateSaveStatus();

                // Auto pull on load if configured
                setTimeout(() => {
                    refreshSbCounts();
                    if (settings.sbAutoPull) {
                        const btn = document.getElementById('btn-sb-pull');
                        if (btn) btn.click();
                    }
                }, 800);
            })();
        });

        // ════════════════════════════════════════
        // ACCOUNT SECURITY MODULE
        // ════════════════════════════════════════

        /* Toggle password visibility helper */
        function secTogglePw(inputId, btn) {
            const inp = document.getElementById(inputId);
            if (!inp) return;
            const isHidden = inp.type === 'password';
            inp.type = isHidden ? 'text' : 'password';
            btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
            btn.querySelector('i').className = `fa-solid fa-eye${isHidden ? '-slash' : ''}`;
        }
        window.secTogglePw = secTogglePw;

        /* Password strength checker */
        function checkPasswordStrength(pw) {
            let score = 0;
            if (pw.length >= 8)  score++;
            if (pw.length >= 12) score++;
            if (/[A-Z]/.test(pw)) score++;
            if (/[0-9]/.test(pw)) score++;
            if (/[^A-Za-z0-9]/.test(pw)) score++;
            const labels = ['Very Weak', 'Weak', 'Fair', 'Good', 'Strong'];
            const colors = ['#da3633', '#f5a623', '#d29922', '#4f8ef7', '#22d3a3'];
            return { score, label: labels[Math.min(score, 4)], color: colors[Math.min(score, 4)], pct: (score / 5) * 100 };
        }

        document.getElementById('sec-new-password')?.addEventListener('input', function () {
            const { label, color, pct } = checkPasswordStrength(this.value);
            const bar = document.getElementById('pw-strength-bar');
            const lbl = document.getElementById('pw-strength-label');
            if (bar) { bar.style.width = pct + '%'; bar.style.background = color; }
            if (lbl) { lbl.textContent = this.value ? label : '—'; lbl.style.color = color; }
        });

        /* Detect auth method and populate session info */
        async function loadSecurityInfo() {
            const client = typeof initSupabaseClient === 'function' ? initSupabaseClient() : null;
            if (!client) { setTimeout(loadSecurityInfo, 200); return; }

            try {
                const { data: { session } } = await client.auth.getSession();
                if (!session) return;

                const user = session.user;
                const providers = user.app_metadata?.providers || [user.app_metadata?.provider || 'email'];
                const isGoogleOnly = providers.includes('google') && !providers.includes('email');
                const hasPassword = user.app_metadata?.providers?.includes('email') || false;

                // Banner
                const banner = document.getElementById('auth-method-banner');
                const bannerText = document.getElementById('auth-method-text');
                if (isGoogleOnly) {
                    banner.className = 'alert alert-warn';
                    banner.querySelector('i').className = 'fa-brands fa-google';
                    bannerText.innerHTML = 'You signed in with <strong>Google</strong>. Set an account password below to also enable email and password sign-in.';
                } else if (hasPassword) {
                    banner.className = 'alert alert-info';
                    bannerText.innerHTML = '<i class="fa-solid fa-circle-check" style="color:var(--green)"></i> You have both Google and email/password sign-in enabled.';
                } else {
                    banner.className = 'alert alert-info';
                    bannerText.innerHTML = 'Signed in with <strong>email/password</strong>. Use the form below to update your password.';
                }

                // Password section desc & button label
                const badge = document.getElementById('pw-status-badge');
                const desc = document.getElementById('pw-section-desc');
                const btnLabel = document.getElementById('btn-set-pw-label');

                if (hasPassword) {
                    badge.innerHTML = '<i class="fa-solid fa-circle-check"></i> Password Set';
                    badge.style.cssText = 'background:rgba(34,211,163,.15);color:var(--green)';
                    if (desc) desc.textContent = 'Update your existing account password. Changes take effect on your next login.';
                    if (btnLabel) btnLabel.textContent = 'Update Password';
                } else {
                    badge.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> No Password';
                    badge.style.cssText = 'background:rgba(242,92,110,.15);color:var(--red2)';
                    if (desc) desc.textContent = 'No password set. Set one to enable email and password sign-in alongside Google.';
                    if (btnLabel) btnLabel.textContent = 'Set Password';
                }

                // Session info
                const el = id => document.getElementById(id);
                if (el('session-email'))      el('session-email').textContent = user.email || '—';
                if (el('session-provider'))   el('session-provider').textContent = providers.join(', ');
                if (el('session-last-signin')) {
                    const ts = user.last_sign_in_at;
                    el('session-last-signin').textContent = ts ? new Date(ts).toLocaleString() : '—';
                }

            } catch (e) {
                console.warn('Security info load error:', e);
            }
        }

        /* Set / Update Password form submit */
        document.getElementById('sec-password-form')?.addEventListener('submit', async function (e) {
            e.preventDefault();
            const newPw  = document.getElementById('sec-new-password').value.trim();
            const confPw = document.getElementById('sec-confirm-password').value.trim();
            const feedback = document.getElementById('sec-pw-feedback');
            const btn = document.getElementById('btn-set-password');

            const showFeedback = (msg, ok) => {
                feedback.style.display = 'block';
                feedback.style.color = ok ? 'var(--green)' : 'var(--red2)';
                feedback.innerHTML = (ok ? '<i class="fa-solid fa-circle-check"></i> ' : '<i class="fa-solid fa-circle-xmark"></i> ') + msg;
            };

            if (!newPw || newPw.length < 8) { showFeedback('Password must be at least 8 characters.', false); return; }
            if (newPw !== confPw)           { showFeedback('Passwords do not match.', false); return; }

            const origHTML = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

            try {
                const client = initSupabaseClient();
                if (!client) throw new Error('Unable to update your password right now. Please try again in a moment.');

                const { error } = await client.auth.updateUser({ password: newPw });
                if (error) throw error;

                showFeedback('Password updated successfully! You can now log in with your email + password.', true);
                showToast('Password updated successfully', 'ok');

                document.getElementById('sec-new-password').value = '';
                document.getElementById('sec-confirm-password').value = '';
                const bar = document.getElementById('pw-strength-bar');
                if (bar) { bar.style.width = '0%'; }
                const lbl = document.getElementById('pw-strength-label');
                if (lbl) lbl.textContent = '—';

                // Refresh UI state
                await loadSecurityInfo();

            } catch (err) {
                console.error('Password update error:', err);
                showFeedback(err.message || 'Failed to update password. Try again.', false);
                showToast('Password update failed', 'err');
            } finally {
                btn.disabled = false;
                btn.innerHTML = origHTML;
            }
        });

        // ── GOOGLE APP PASSWORDS MANAGEMENT ───────────────────────────
        function renderAppPasswords() {
            const list = settings.googleAppPasswords || [];
            const container = document.getElementById('app-passwords-list');
            document.getElementById('btn-apply-app-pw-to-smtp').style.display = list.length ? 'inline-flex' : 'none';
            container.replaceChildren();
            if (!list.length) {
                container.textContent = 'No app passwords saved yet. Add one below.';
                return;
            }
            for (const entry of list) {
                const row = document.createElement('div');
                row.className = 'switch-row';
                row.innerHTML = `<div class="switch-info"><strong>${esc(entry.label)}</strong>
                    <span>${esc(entry.email)} · ${entry.active ? 'Applied to SMTP' : 'Saved'}</span></div>
                    <button type="button" class="btn btn-ghost btn-sm">Apply to SMTP</button>
                    <button type="button" class="btn btn-danger-outline btn-sm">Remove</button>`;
                const [apply, remove] = row.querySelectorAll('button');
                apply.onclick = () => updateAppPasswords({ action: 'apply', id: entry.id });
                remove.onclick = async () => {
                    if (entry.active && !(await window.mpConfirm({ title: 'Remove active app password?', message: 'Removing this app password also clears your current SMTP password. Continue?', confirmText: 'Remove password', danger: true }))) return;
                    updateAppPasswords({ action: 'remove', id: entry.id });
                };
                container.append(row);
            }
        }

        let updatingPasswords = false;
        async function updateAppPasswords(payload) {
            if (updatingPasswords) return;
            updatingPasswords = true;
            try {
                clearTimeout(autosaveTimer);
                if (dirty && !await persistSettings()) return;
                const data = await workspaceRequest('/api/settings/app-passwords', payload);
                settings = { ...settings, ...data.settings };
                localStorage.setItem(SETTINGS_KEY, JSON.stringify(portableSettings(settings)));
                populateForm();
                renderAppPasswords();
                if (payload.action === 'apply') document.querySelector('[data-target="smtp"]').click();
                if (payload.action === 'add') document.getElementById('btn-cancel-app-pw').click();
                showToast({ add: 'App password saved', remove: 'App password removed', apply: 'App password applied to SMTP' }[payload.action]);
            } catch (error) {
                showToast(error.message, 'err');
            } finally {
                updatingPasswords = false;
            }
        }

        document.getElementById('btn-add-app-pw')?.addEventListener('click', () => {
            document.getElementById('app-pw-add-form').style.display = 'block';
            document.getElementById('btn-add-app-pw').style.display = 'none';
            document.getElementById('app-pw-label').focus();
        });

        document.getElementById('btn-cancel-app-pw')?.addEventListener('click', () => {
            document.getElementById('app-pw-add-form').style.display = 'none';
            document.getElementById('btn-add-app-pw').style.display = 'inline-flex';
            document.getElementById('app-pw-label').value = '';
            document.getElementById('app-pw-email').value = '';
            document.getElementById('app-pw-value').value = '';
        });

        document.getElementById('btn-save-app-pw')?.addEventListener('click', () => {
            const label = document.getElementById('app-pw-label').value.trim();
            const email = document.getElementById('app-pw-email').value.trim();
            const value = document.getElementById('app-pw-value').value.trim().replace(/\s/g, '');

            if (!label) { showToast('Enter a label', 'warn'); return; }
            if (!email || !email.includes('@')) { showToast('Enter a valid Gmail address', 'warn'); return; }
            if (value.length !== 16) { showToast('App password must be 16 characters', 'warn'); return; }
            updateAppPasswords({ action: 'add', label, email, value });
        });

        document.getElementById('btn-apply-app-pw-to-smtp').addEventListener('click', () => {
            const first = settings.googleAppPasswords?.[0];
            if (first) updateAppPasswords({ action: 'apply', id: first.id });
        });

        /* Sign out of all sessions */
        document.getElementById('btn-sign-out-all')?.addEventListener('click', () => signOutWorkspace('global'));

        function renderGmailOAuthUI(s = {}) {
            const statusText = document.getElementById('gmail-oauth-status-text');
            const connectBtn = document.getElementById('btn-connect-gmail');
            const disconnectBtn = document.getElementById('btn-disconnect-gmail');
            const note = document.getElementById('gmail-oauth-note');
            if (!statusText || !connectBtn || !disconnectBtn) return;

            if (s.gmailConnected) {
                statusText.innerHTML = `<strong style="color:var(--green)">✓ Connected: ${esc(s.gmailEmail || 'Gmail account')}</strong> — ready to send directly from your Gmail account.`;
                connectBtn.innerHTML = '<i class="fa-brands fa-google"></i> Reconnect';
                connectBtn.classList.remove('btn-primary');
                connectBtn.classList.add('btn-outline');
                disconnectBtn.style.display = 'inline-flex';
                if (note) note.style.display = 'none';
            } else {
                statusText.textContent = 'Send directly from your Gmail or Google Workspace account — no App Password needed.';
                connectBtn.innerHTML = '<i class="fa-brands fa-google"></i> Connect Gmail';
                connectBtn.classList.add('btn-primary');
                connectBtn.classList.remove('btn-outline');
                disconnectBtn.style.display = 'none';
                if (note) {
                    const isAdmin = typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin();
                    if (s.gmailConfigured === false && isAdmin) {
                        note.style.display = 'block';
                        note.innerHTML = '<strong>Admin setup needed:</strong> add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in Render environment variables to enable 1-click Gmail OAuth.';
                    } else {
                        note.style.display = 'none';
                    }
                }
            }
            const dot = document.getElementById('smtp-status-dot');
            if (dot) dot.style.background = (s.gmailConnected || s.outlookConnected || s.smtpHost) ? 'var(--green)' : 'var(--text2)';
        }

        function renderOutlookOAuthUI(s = {}) {
            const card = document.getElementById('outlook-oauth-card');
            const statusText = document.getElementById('outlook-oauth-status-text');
            const connectBtn = document.getElementById('btn-connect-outlook');
            const disconnectBtn = document.getElementById('btn-disconnect-outlook');
            const note = document.getElementById('outlook-oauth-note');
            if (!statusText || !connectBtn || !disconnectBtn) return;

            const isAdmin = typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin();
            const configured = s.outlookConfigured !== false;
            if (card) card.style.display = '';
            connectBtn.disabled = !configured;
            connectBtn.title = configured ? '' : 'One-click Outlook sign-in is not available for this workspace yet.';

            if (s.outlookConnected) {
                statusText.innerHTML = `<strong style="color:var(--green)">✓ Connected: ${esc(s.outlookEmail || 'Outlook account')}</strong> — ready to send directly from your Microsoft account.`;
                connectBtn.innerHTML = '<i class="fa-brands fa-microsoft"></i> Reconnect';
                disconnectBtn.style.display = 'inline-flex';
                if (note) {
                    note.style.display = configured ? 'none' : 'block';
                    if (!configured) note.textContent = 'Your Outlook account is connected, but sending is temporarily unavailable. Please contact support or your administrator.';
                }
            } else {
                statusText.textContent = 'Send directly from your Outlook, Hotmail, or Microsoft 365 account — no App Password needed.';
                connectBtn.innerHTML = '<i class="fa-brands fa-microsoft"></i> Connect Outlook';
                disconnectBtn.style.display = 'none';
                if (note) {
                    if (!configured) {
                        note.style.display = 'block';
                        note.innerHTML = isAdmin
                            ? '<strong>Outlook setup needed.</strong> Add <code>MICROSOFT_CLIENT_ID</code> and <code>MICROSOFT_CLIENT_SECRET</code> to the server environment. MailPilot sends through Microsoft Graph and does not provision Azure services. If Azure signup asks for a payment card, stop and check whether an existing work or school Microsoft Entra tenant allows app registration, or ask that tenant administrator. Microsoft’s new Azure Free Account signup may require a card.'
                            : '<strong>Outlook is not enabled for this workspace yet.</strong> Contact your workspace administrator to enable 1-click Outlook sign-in.';
                    } else {
                        note.style.display = 'none';
                    }
                }
            }
            const dot = document.getElementById('smtp-status-dot');
            if (dot) dot.style.background = (s.gmailConnected || s.outlookConnected || s.zohoConnected || s.smtpHost) ? 'var(--green)' : 'var(--text2)';
        }

        function renderZohoOAuthUI(s = {}) {
            const card = document.getElementById('zoho-oauth-card');
            const statusText = document.getElementById('zoho-oauth-status-text');
            const connectBtn = document.getElementById('btn-connect-zoho');
            const disconnectBtn = document.getElementById('btn-disconnect-zoho');
            const note = document.getElementById('zoho-oauth-note');
            if (!statusText || !connectBtn || !disconnectBtn) return;

            const isAdmin = typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin();
            if (card) card.style.display = (!s.zohoConnected && s.zohoConfigured === false && !isAdmin) ? 'none' : '';

            if (s.zohoConnected) {
                statusText.innerHTML = `<strong style="color:var(--green)">✓ Connected: ${esc(s.zohoEmail || 'Zoho account')}</strong> — ready to send directly from Zoho Mail.`;
                connectBtn.textContent = 'Reconnect';
                disconnectBtn.style.display = 'inline-flex';
                if (note) note.style.display = 'none';
            } else {
                statusText.textContent = 'Send directly from your Zoho Mail account — no App Password needed.';
                connectBtn.textContent = 'Connect Zoho';
                disconnectBtn.style.display = 'none';
                if (note) {
                    if (s.zohoConfigured === false && isAdmin) {
                        note.style.display = 'block';
                        note.innerHTML = '<strong>Admin setup needed:</strong> add <code>ZOHO_CLIENT_ID</code> and <code>ZOHO_CLIENT_SECRET</code> in Render environment variables to enable 1-click Zoho Mail OAuth (hidden from regular users until configured).';
                    } else {
                        note.style.display = 'none';
                    }
                }
            }
        }

        document.getElementById('btn-connect-zoho')?.addEventListener('click', async () => {
            const btn = document.getElementById('btn-connect-zoho');
            btn.disabled = true;
            btn.textContent = 'Opening Zoho…';
            try {
                const headers = await getAuthHeaders();
                const res = await fetch(`${window.API_BASE_URL}/api/zoho/connect?returnOrigin=${encodeURIComponent(location.origin)}`, { headers });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success || !data.url) {
                    showToast(data.error || 'Zoho connection is unavailable right now.', 'err');
                    btn.disabled = false;
                    btn.textContent = 'Connect Zoho';
                    return;
                }
                location.href = data.url;
            } catch {
                showToast('Network error starting Zoho sign-in.', 'err');
                btn.disabled = false;
                btn.textContent = 'Connect Zoho';
            }
        });

        document.getElementById('btn-disconnect-zoho')?.addEventListener('click', async () => {
            if (!(await window.mpConfirm({ title: 'Disconnect Zoho Mail?', message: 'Your Zoho Mail account will be disconnected from MailPilot.', confirmText: 'Disconnect', danger: true }))) return;
            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/zoho/disconnect`, { method: 'POST', headers });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) { showToast(data.error || 'Failed to disconnect Zoho.', 'err'); return; }
                settings.zohoConnected = false;
                settings.zohoEmail = '';
                renderZohoOAuthUI(settings);
                showToast('Zoho Mail disconnected.');
            } catch {
                showToast('Network error disconnecting Zoho.', 'err');
            }
        });

        document.getElementById('btn-connect-outlook')?.addEventListener('click', async () => {
            const btn = document.getElementById('btn-connect-outlook');
            const prev = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Opening Microsoft…';
            try {
                const headers = await getAuthHeaders();
                const res = await fetch(`${window.API_BASE_URL}/api/outlook/connect?returnOrigin=${encodeURIComponent(location.origin)}`, { headers });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success || !data.url) {
                    showToast(data.error || 'Outlook connection is unavailable right now.', 'err');
                    btn.disabled = false;
                    btn.innerHTML = prev;
                    return;
                }
                location.href = data.url;
            } catch {
                showToast('Network error starting Microsoft sign-in.', 'err');
                btn.disabled = false;
                btn.innerHTML = prev;
            }
        });

        document.getElementById('btn-disconnect-outlook')?.addEventListener('click', async () => {
            if (!(await window.mpConfirm({ title: 'Disconnect Outlook?', message: 'Your Outlook account will be disconnected from MailPilot.', confirmText: 'Disconnect', danger: true }))) return;
            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/outlook/disconnect`, { method: 'POST', headers });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) {
                    showToast(data.error || 'Failed to disconnect Outlook.', 'err');
                    return;
                }
                settings.outlookConnected = false;
                settings.outlookEmail = '';
                const sanitized = portableSettings(settings);
                localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized));
                renderOutlookOAuthUI(settings);
                showToast('Outlook disconnected.');
            } catch {
                showToast('Network error disconnecting Outlook.', 'err');
            }
        });

        document.getElementById('btn-connect-gmail')?.addEventListener('click', async () => {
            const btn = document.getElementById('btn-connect-gmail');
            const prev = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Opening Google…';
            try {
                const headers = await getAuthHeaders();
                const res = await fetch(`${window.API_BASE_URL}/api/gmail/connect?returnOrigin=${encodeURIComponent(location.origin)}`, { headers });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success || !data.url) {
                    showToast(data.error || 'Google sign-in is temporarily unavailable. Please try again later or contact support.', 'err');
                    btn.disabled = false;
                    btn.innerHTML = prev;
                    return;
                }
                location.href = data.url;
            } catch (e) {
                showToast('Network error starting Google sign-in.', 'err');
                btn.disabled = false;
                btn.innerHTML = prev;
            }
        });

        document.getElementById('btn-disconnect-gmail')?.addEventListener('click', async () => {
            if (!(await window.mpConfirm({ title: 'Disconnect Gmail?', message: 'Your Gmail account will be disconnected from MailPilot.', confirmText: 'Disconnect', danger: true }))) return;
            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/gmail/disconnect`, { method: 'POST', headers });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) {
                    showToast(data.error || 'Failed to disconnect Gmail.', 'err');
                    return;
                }
                settings.gmailConnected = false;
                settings.gmailEmail = '';
                const sanitized = portableSettings(settings);
                localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized));
                renderGmailOAuthUI(settings);
                showToast('Gmail disconnected.');
            } catch {
                showToast('Network error disconnecting Gmail.', 'err');
            }
        });

        /* Initialise security panel when tab is first clicked */
        let securityPanelLoaded = false;
        document.querySelector('[data-target="security"]')?.addEventListener('click', () => {
            if (!securityPanelLoaded) {
                securityPanelLoaded = true;
                loadSecurityInfo();
                renderAppPasswords();
            }
        });

for (const button of document.querySelectorAll('[data-toggle-password]')) {
  button.addEventListener('click', () => secTogglePw(button.dataset.togglePassword, button));
}
