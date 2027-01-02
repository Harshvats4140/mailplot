        /* ══════════════════════════════════════════════════════════
           MAILPILOT ADMIN — Engine (Connected to Supabase)
        ══════════════════════════════════════════════════════════ */

        // ── UTILS ──────────────────────────────────────────────────
        function updateAdminMemberCounts() {
            // The admin directory must never be cached as the personal audience.
            const activeCount = (STATE.members || []).filter(m => !m.is_deleted).length;
            const navBadge = document.getElementById('nav-member-count');
            if (navBadge) navBadge.textContent = String(activeCount);
            if (typeof updateMemberBadge === 'function') updateMemberBadge();
        }

        function initials(name) { const p = (name || '?').trim().split(/\s+/); return (p[0][0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
        function timeAgo(iso) {
            if (!iso) return 'never';
            const diff = (Date.now() - new Date(iso).getTime()) / 1000;
            if (diff < 60) return 'just now';
            if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
            if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
            return Math.floor(diff / 86400) + 'd ago';
        }
        
        function showToast(msg, type = 'ok') {
            const t = document.getElementById('toast');
            t.querySelector('#toast-msg').textContent = msg;
            t.querySelector('i').className = `fa-solid fa-${type === 'ok' ? 'circle-check' : type === 'err' ? 'circle-xmark' : 'triangle-exclamation'}`;
            t.className = `toast show ${type}`;
            clearTimeout(t._t); t._t = setTimeout(() => { t.className = 'toast'; }, 2800);
        }

        // ── AUTH & SECURITY GUARD ──────────────────────────────────
        document.addEventListener('DOMContentLoaded', async () => {
            try {
                const access = await workspaceRequest('/api/subscription');
                if (!access.admin) { location.replace('dashboard.html'); return; }
                updateSubscription(access);
                initAdmin();
                const initialHash = location.hash.replace(/^#/, '');
                if (['overview','campaigns','templates','members','groups','plans','roles','logs','support','health','payments','coupons','sponsorships','announcements','security','platform-settings'].includes(initialHash)) {
                    navigateTo(initialHash);
                }
            } catch {
                location.replace('dashboard.html');
            }
        });

        function initAdmin() {
            const adminNav = document.getElementById('admin-nav');
            const adminOverlay = document.getElementById('admin-nav-overlay');
            const adminToggle = document.getElementById('admin-mobile-toggle');
            const adminClose = document.getElementById('admin-nav-close');
            const setAdminDrawer = (open) => {
                if (!adminNav) return;
                adminNav.classList.toggle('mobile-open', open);
                if (adminOverlay) adminOverlay.classList.toggle('open', open);
                if (adminToggle) adminToggle.setAttribute('aria-expanded', String(open));
            };
            if (adminToggle) adminToggle.addEventListener('click', () => setAdminDrawer(true));
            if (adminClose) adminClose.addEventListener('click', () => setAdminDrawer(false));
            if (adminOverlay) adminOverlay.addEventListener('click', () => setAdminDrawer(false));
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && adminNav?.classList.contains('mobile-open')) setAdminDrawer(false);
            });

            // Nav item click events
            document.querySelectorAll('.nav-item[data-target]').forEach(item => {
                item.addEventListener('click', () => {
                    navigateTo(item.dataset.target);
                    setAdminDrawer(false);
                });
            });
            document.querySelectorAll('[data-nav]').forEach(el => {
                el.addEventListener('click', () => navigateTo(el.dataset.nav));
            });
            
            // Global Search
            document.getElementById('global-search').addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && this.value.trim()) {
                    navigateTo('members');
                    document.getElementById('admin-member-search').value = this.value;
                    renderAdminMembersTable();
                }
            });

            // Notifications Toggle
            document.getElementById('btn-notifications').addEventListener('click', function () {
                document.getElementById('notif-ping').style.display = 'none';
                showToast('No new notifications');
            });

            // Refresh Button
            document.getElementById('btn-refresh-overview').addEventListener('click', async () => {
                if (typeof fetchMembersFromSupabase === 'function') await fetchMembersFromSupabase();
                await refreshAll();
                showToast('Dashboard refreshed');
            });

            // Payments & Revenue controls
            const btnRefreshPayments = document.getElementById('btn-refresh-payments');
            if (btnRefreshPayments) btnRefreshPayments.addEventListener('click', () => renderPaymentsOverview(true));
            const payFilter = document.getElementById('pay-event-filter');
            if (payFilter) payFilter.addEventListener('change', () => renderPaymentsEventsTable());

            // Coupons
            document.getElementById('btn-refresh-coupons')?.addEventListener('click', () => renderAdminCoupons(true));
            document.getElementById('form-admin-coupon')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const code = document.getElementById('coupon-code-input').value.trim().toUpperCase();
                const percent = Number(document.getElementById('coupon-percent-input').value);
                try {
                    const headers = { ...(await getAuthHeaders()), 'Content-Type': 'application/json' };
                    const res = await fetch(`${window.API_BASE_URL}/api/admin/coupons`, {
                        method: 'POST', headers, body: JSON.stringify({ code, percent })
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) throw new Error(data.error || 'Could not create coupon.');
                    document.getElementById('form-admin-coupon').reset();
                    showToast(`Coupon ${code} saved`);
                    renderAdminCoupons();
                } catch (err) {
                    showToast(err.message || 'Failed to add coupon', 'err');
                }
            });

            // Sponsorships
            document.getElementById('btn-refresh-sponsorships')?.addEventListener('click', () => renderAdminSponsorships(true));

            // Announcements
            document.getElementById('btn-refresh-announcements')?.addEventListener('click', () => renderAdminAnnouncements(true));
            document.getElementById('form-admin-announcement')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const title = document.getElementById('ann-title').value.trim();
                const level = document.getElementById('ann-level').value;
                const message = document.getElementById('ann-message').value.trim();
                try {
                    const headers = { ...(await getAuthHeaders()), 'Content-Type': 'application/json' };
                    const res = await fetch(`${window.API_BASE_URL}/api/admin/announcements`, {
                        method: 'POST', headers, body: JSON.stringify({ title, level, message })
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) throw new Error(data.error || 'Could not publish announcement.');
                    document.getElementById('form-admin-announcement').reset();
                    showToast('Announcement published');
                    renderAdminAnnouncements();
                } catch (err) {
                    showToast(err.message || 'Failed to publish', 'err');
                }
            });

            // Security & Platform Settings
            document.getElementById('btn-refresh-security')?.addEventListener('click', () => renderAdminSecurity(true));
            document.getElementById('form-platform-settings')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const payload = {
                    allowSignups: document.getElementById('ps-allow-signups').checked,
                    maintenanceMode: document.getElementById('ps-maintenance').checked,
                    notifyAdminOnSignup: document.getElementById('ps-notify-signup').checked,
                    maintenanceBanner: document.getElementById('ps-banner').value.trim(),
                    supportEmail: document.getElementById('ps-support-email').value.trim(),
                    defaultFreeQuota: Number(document.getElementById('ps-free-quota').value) || 100
                };
                try {
                    const headers = { ...(await getAuthHeaders()), 'Content-Type': 'application/json' };
                    const res = await fetch(`${window.API_BASE_URL}/api/admin/platform-settings`, {
                        method: 'POST', headers, body: JSON.stringify(payload)
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) throw new Error(data.error || 'Could not save settings.');
                    try { localStorage.setItem('mf_platform_settings', JSON.stringify(data.settings || payload)); } catch {}
                    const note = document.getElementById('ps-save-note');
                    if (note) note.textContent = 'Saved just now';
                    showToast('Platform settings saved');
                } catch (err) {
                    showToast(err.message || 'Save failed', 'err');
                }
            });

            // Sync database profile data
            populateGroupFilter();
            refreshAll();
            logAudit('info', 'Admin panel accessed');
        }

        // ── NAV CONTROLLER ──────────────────────────────────────────
        function navigateTo(target) {
            document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
            document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
            const navItem = document.querySelector(`.nav-item[data-target="${target}"]`);
            if (navItem) navItem.classList.add('active');
            const sec = document.getElementById('sec-' + target);
            if (sec) sec.classList.add('active');
            document.querySelector('.admin-main').scrollTop = 0;
            
            history.replaceState(null,'','#'+target);
            if (target === 'members') {
                if ((!STATE.members || !STATE.members.length) && typeof fetchMembersFromSupabase === 'function') {
                    fetchMembersFromSupabase().finally(() => renderAdminMembersTable());
                }
                renderAdminMembersTable();
            }
            if (target === 'groups') renderGroupsGrid();
            if (target === 'plans') loadAdminPlans();
            if (target === 'roles') renderAdminsTable();
            if (target === 'logs') renderAdminLogs();
            if (target === 'support') renderAdminSupportTickets();
            if (target === 'health') renderSystemHealth();
            if (target === 'campaigns') renderCampaignsTable();
            if (target === 'templates') renderTemplateGallery();
            if (target === 'payments') renderPaymentsOverview();
            if (target === 'coupons') renderAdminCoupons();
            if (target === 'sponsorships') renderAdminSponsorships();
            if (target === 'announcements') renderAdminAnnouncements();
            if (target === 'security') renderAdminSecurity();
            if (target === 'platform-settings') renderPlatformSettings();
        }

        // ── REFRESH ALL COMPONENTS ─────────────────────────────────
        async function refreshAll() {
            const count = STATE.members ? STATE.members.filter(m => !m.is_deleted).length : 0;
            document.getElementById('nav-member-count').textContent = count;
            const navGroupCount = document.getElementById('nav-group-count');
            if (navGroupCount) navGroupCount.textContent = STATE.groups ? STATE.groups.length : 0;
            
            const tasks = [renderOverview(), renderAdminSupportTickets()];
            const activeSection = document.querySelector('.admin-section.active');
            if (activeSection) {
                const id = activeSection.id.replace('sec-', '');
                if (id === 'members') tasks.push(renderAdminMembersTable());
                if (id === 'groups') tasks.push(renderGroupsGrid());
                if (id === 'roles') tasks.push(renderAdminsTable());
                if (id === 'logs') tasks.push(renderAdminLogs());
                if (id === 'health') tasks.push(renderSystemHealth());
                if (id === 'campaigns') tasks.push(renderCampaignsTable());
                if (id === 'templates') tasks.push(renderTemplateGallery());
                if (id === 'payments') tasks.push(renderPaymentsOverview());
                if (id === 'coupons') tasks.push(renderAdminCoupons());
                if (id === 'sponsorships') tasks.push(renderAdminSponsorships());
                if (id === 'announcements') tasks.push(renderAdminAnnouncements());
                if (id === 'security') tasks.push(renderAdminSecurity());
                if (id === 'platform-settings') tasks.push(renderPlatformSettings());
            }
            await Promise.allSettled(tasks);
        }
        window.refreshAll = refreshAll;
        window.onMemberDirectoryUnavailable = () => {
            const body = document.getElementById('admin-members-table');
            renderRetryState(body, {
                title: 'Member directory could not load',
                message: 'Check your connection and retry loading the directory.',
                onRetry: fetchMembersFromSupabase,
                colSpan: 7
            });
        };

        // ── PAYMENTS & REVENUE RENDER ───────────────────────────────
        let _cachedPaymentEvents = [];

        async function renderPaymentsOverview(toastOnDone = false) {
            const breakdownBody = document.getElementById('pay-breakdown-body');
            const eventsBody = document.getElementById('pay-events-body');
            const gwBadge = document.getElementById('pay-gateway-status');
            if (!breakdownBody || !eventsBody) return;
            try {
                const headers = await getAuthHeaders();
                const res = await fetch(`${window.API_BASE_URL}/api/admin/payments`, { headers });
                const data = await res.json();
                if (!res.ok || !data.success) throw new Error(data.error || 'Could not load payments data.');

                const k = data.kpis || {};
                const fmtInr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
                document.getElementById('pay-kpi-mrr').textContent = fmtInr(k.mrrInr);
                document.getElementById('pay-kpi-paid').textContent = Number(k.activePaidCount || 0).toLocaleString();
                document.getElementById('pay-kpi-rev').textContent = fmtInr(k.recordedRevenueInr);
                document.getElementById('pay-kpi-tx-trend').textContent = `${k.paymentCount || 0} payment${k.paymentCount === 1 ? '' : 's'}`;
                document.getElementById('pay-kpi-pending').textContent = Number(k.pendingRequests || 0).toLocaleString();

                if (gwBadge) {
                    gwBadge.textContent = data.gatewayConfigured ? 'Online Payments Active' : 'Manual Approval Mode';
                    gwBadge.className = 'badge ' + (data.gatewayConfigured ? 'badge-green' : 'badge-gold');
                }

                const breakdown = data.breakdown || [];
                if (!breakdown.length) {
                    breakdownBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:1.2rem">No plans configured yet.</td></tr>';
                } else {
                    breakdownBody.innerHTML = breakdown.map(p => `
                        <tr>
                            <td><strong>${esc(p.name)}</strong></td>
                            <td>${p.price ? fmtInr(p.price) : 'Free'}</td>
                            <td>${p.subscribers}</td>
                            <td><strong>${p.monthlyEstimate ? fmtInr(p.monthlyEstimate) : '₹0'}</strong></td>
                            <td><span class="badge ${p.active ? 'badge-green' : 'badge-red'}">${p.active ? 'Active' : 'Hidden'}</span></td>
                        </tr>
                    `).join('');
                }

                _cachedPaymentEvents = data.events || [];
                renderPaymentsEventsTable();
                if (toastOnDone) showToast('Payments & Revenue refreshed');
            } catch (err) {
                breakdownBody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--red);padding:1.2rem">${esc(err.message || 'Unable to load revenue data.')}</td></tr>`;
                eventsBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:1.2rem">Please try refreshing in a moment.</td></tr>';
            }
        }

        function renderPaymentsEventsTable() {
            const eventsBody = document.getElementById('pay-events-body');
            if (!eventsBody) return;
            const filter = document.getElementById('pay-event-filter')?.value || 'all';
            const rows = _cachedPaymentEvents.filter(e => filter === 'all' || e.type === filter);
            if (!rows.length) {
                eventsBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:1.5rem">No matching billing events yet.</td></tr>';
                return;
            }
            eventsBody.innerHTML = rows.map(e => {
                const dateStr = e.changed ? new Date(e.changed).toLocaleString() : '—';
                const badgeCls = e.type === 'payment' ? 'badge-green' : e.type === 'request' ? 'badge-gold' : 'badge-blue';
                const badgeLbl = e.type === 'payment' ? 'Payment' : e.type === 'request' ? 'Request' : 'Plan Change';
                const detail = e.paymentId ? `Ref: ${esc(e.paymentId)}` : esc(e.action || '—');
                const amt = typeof e.amount === 'number' ? '₹' + e.amount.toLocaleString('en-IN') : '—';
                return `
                    <tr>
                        <td style="white-space:nowrap;color:var(--text2)">${esc(dateStr)}</td>
                        <td>${esc(e.email)}</td>
                        <td><span class="badge ${badgeCls}">${badgeLbl}</span></td>
                        <td>${detail}</td>
                        <td><strong>${amt}</strong></td>
                    </tr>
                `;
            }).join('');
        }

        // ── COUPONS RENDER ──────────────────────────────────────────
        async function renderAdminCoupons(toastOnDone = false) {
            const tbody = document.getElementById('admin-coupons-body');
            const badge = document.getElementById('coupons-count-badge');
            if (!tbody) return;
            try {
                const headers = await getAuthHeaders();
                const res = await fetch(`${window.API_BASE_URL}/api/admin/coupons`, { headers });
                const data = await res.json();
                if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load coupons.');
                const list = data.coupons || [];
                if (badge) badge.textContent = `${list.length} active`;
                if (!list.length) {
                    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text2);padding:1.4rem">No active coupons yet. Create one above.</td></tr>';
                } else {
                    tbody.innerHTML = list.map(c => `
                        <tr>
                            <td><strong style="font-family:var(--font-m)">${esc(c.code)}</strong></td>
                            <td><span class="badge badge-green">${Number(c.percent)}% OFF</span></td>
                            <td><span class="badge badge-blue">Active</span></td>
                            <td style="text-align:right">
                                <button type="button" class="btn btn-outline btn-sm" data-copy-coupon="${esc(c.code)}" style="margin-right:0.35rem">Copy</button>
                                <button type="button" class="btn btn-outline btn-sm" data-del-coupon="${esc(c.code)}" style="color:var(--red2)">Delete</button>
                            </td>
                        </tr>
                    `).join('');
                    tbody.querySelectorAll('[data-copy-coupon]').forEach(btn => {
                        btn.addEventListener('click', () => {
                            navigator.clipboard?.writeText(btn.dataset.copyCoupon);
                            showToast(`Copied ${btn.dataset.copyCoupon}`);
                        });
                    });
                    tbody.querySelectorAll('[data-del-coupon]').forEach(btn => {
                        btn.addEventListener('click', async () => {
                            try {
                                const h = await getAuthHeaders();
                                const r = await fetch(`${window.API_BASE_URL}/api/admin/coupons/${encodeURIComponent(btn.dataset.delCoupon)}`, { method: 'DELETE', headers: h });
                                const d = await r.json();
                                if (!r.ok || !d.success) throw new Error(d.error || 'Delete failed.');
                                showToast(`Deleted ${btn.dataset.delCoupon}`);
                                renderAdminCoupons();
                            } catch (err) {
                                showToast(err.message || 'Delete failed', 'err');
                            }
                        });
                    });
                }
                if (toastOnDone) showToast('Coupons refreshed');
            } catch (err) {
                tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--red);padding:1.4rem">${esc(err.message)}</td></tr>`;
            }
        }

        // ── SPONSORSHIPS RENDER ─────────────────────────────────────
        async function renderAdminSponsorships(toastOnDone = false) {
            const tbody = document.getElementById('admin-sponsorships-body');
            if (!tbody) return;
            try {
                const headers = await getAuthHeaders();
                const res = await fetchAllPages(`${window.API_BASE_URL}/api/support/tickets?all=true`, { headers });
                const data = await res.json();
                const all = Array.isArray(data?.data) ? data.data : [];
                const list = all.filter(t => /sponsor|partner|event|custom/i.test(`${t.category || ''} ${t.subject || ''}`));
                document.getElementById('sp-kpi-total').textContent = list.length;
                document.getElementById('sp-kpi-open').textContent = list.filter(t => t.status === 'open').length;
                document.getElementById('sp-kpi-progress').textContent = list.filter(t => t.status === 'in_progress').length;
                document.getElementById('sp-kpi-resolved').textContent = list.filter(t => t.status === 'resolved').length;
                if (!list.length) {
                    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:1.5rem">No sponsorship or partner requests yet.</td></tr>';
                } else {
                    tbody.innerHTML = list.map(t => {
                        const cls = t.status === 'resolved' ? 'badge-green' : t.status === 'in_progress' ? 'badge-blue' : 'badge-gold';
                        return `
                            <tr>
                                <td style="white-space:nowrap;color:var(--text2)">${esc(t.createdAt ? new Date(t.createdAt).toLocaleDateString() : '—')}</td>
                                <td><strong>${esc(t.userName || '—')}</strong><br><small style="color:var(--text2)">${esc(t.userEmail || '')}</small></td>
                                <td>${esc(t.subject || '—')}</td>
                                <td><span class="badge ${cls}">${esc(String(t.status || 'open').replace('_', ' '))}</span></td>
                                <td style="text-align:right"><button type="button" class="btn btn-outline btn-sm" data-open-support-nav>Review</button></td>
                            </tr>
                        `;
                    }).join('');
                    tbody.querySelectorAll('[data-open-support-nav]').forEach(b => b.addEventListener('click', () => navigateTo('support')));
                }
                if (toastOnDone) showToast('Sponsorships refreshed');
            } catch (err) {
                tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--red);padding:1.5rem">${esc(err.message || 'Unable to load requests.')}</td></tr>`;
            }
        }

        // ── ANNOUNCEMENTS RENDER ────────────────────────────────────
        async function renderAdminAnnouncements(toastOnDone = false) {
            const box = document.getElementById('admin-announcements-list');
            if (!box) return;
            try {
                const headers = await getAuthHeaders();
                const res = await fetch(`${window.API_BASE_URL}/api/admin/announcements`, { headers });
                const data = await res.json();
                const list = data.announcements || [];
                if (!list.length) {
                    box.innerHTML = '<div class="a-card" style="text-align:center;color:var(--text2)">No announcements published yet.</div>';
                } else {
                    box.innerHTML = list.map(a => {
                        const badgeCls = a.level === 'warning' ? 'badge-gold' : a.level === 'success' ? 'badge-green' : 'badge-blue';
                        return `
                            <div class="a-card" style="margin:0;display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap">
                                <div style="min-width:0;flex:1">
                                    <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.25rem">
                                        <strong>${esc(a.title)}</strong>
                                        <span class="badge ${badgeCls}">${esc(a.level)}</span>
                                        <span class="badge ${a.active ? 'badge-green' : 'badge-red'}">${a.active ? 'Live' : 'Paused'}</span>
                                    </div>
                                    <p style="font-size:0.82rem;color:var(--text2);margin:0">${esc(a.message)}</p>
                                    <small style="color:var(--text2);display:block;margin-top:0.35rem">${esc(a.createdAt ? new Date(a.createdAt).toLocaleString() : '')}</small>
                                </div>
                                <div style="display:flex;gap:0.4rem">
                                    <button type="button" class="btn btn-outline btn-sm" data-toggle-ann="${esc(a.id)}" data-next-active="${!a.active}">${a.active ? 'Pause' : 'Publish'}</button>
                                    <button type="button" class="btn btn-outline btn-sm" data-del-ann="${esc(a.id)}" style="color:var(--red2)">Delete</button>
                                </div>
                            </div>
                        `;
                    }).join('');
                    box.querySelectorAll('[data-toggle-ann]').forEach(btn => {
                        btn.addEventListener('click', async () => {
                            const h = { ...(await getAuthHeaders()), 'Content-Type': 'application/json' };
                            await fetch(`${window.API_BASE_URL}/api/admin/announcements/${encodeURIComponent(btn.dataset.toggleAnn)}`, {
                                method: 'PATCH', headers: h, body: JSON.stringify({ active: btn.dataset.nextActive === 'true' })
                            });
                            renderAdminAnnouncements();
                        });
                    });
                    box.querySelectorAll('[data-del-ann]').forEach(btn => {
                        btn.addEventListener('click', async () => {
                            const h = await getAuthHeaders();
                            await fetch(`${window.API_BASE_URL}/api/admin/announcements/${encodeURIComponent(btn.dataset.delAnn)}`, { method: 'DELETE', headers: h });
                            showToast('Announcement deleted');
                            renderAdminAnnouncements();
                        });
                    });
                }
                if (toastOnDone) showToast('Announcements refreshed');
            } catch (err) {
                box.innerHTML = `<div class="a-card" style="color:var(--red)">${esc(err.message || 'Unable to load announcements.')}</div>`;
            }
        }

        // ── SECURITY & ABUSE RENDER ─────────────────────────────────
        async function renderAdminSecurity(toastOnDone = false) {
            const tbody = document.getElementById('admin-security-body');
            if (!tbody) return;
            try {
                const headers = await getAuthHeaders();
                const res = await fetch(`${window.API_BASE_URL}/api/admin/security`, { headers });
                const data = await res.json();
                if (!res.ok || !data.success) throw new Error(data.error || 'Unable to load security overview.');
                document.getElementById('sec-kpi-rate').textContent = `${data.errorRate || 0}%`;
                document.getElementById('sec-kpi-failed').textContent = Number(data.totalFailed || 0).toLocaleString();
                document.getElementById('sec-kpi-unverified').textContent = Number(data.unverifiedOrgs || 0).toLocaleString();
                document.getElementById('sec-kpi-accounts').textContent = Number(data.totalAccounts || 0).toLocaleString();
                const rows = data.recentFailures || [];
                if (!rows.length) {
                    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--green);padding:1.5rem"><i class="fa-solid fa-circle-check"></i> No delivery failures recorded.</td></tr>';
                } else {
                    tbody.innerHTML = rows.map(r => `
                        <tr>
                            <td style="white-space:nowrap;color:var(--text2)">${esc(r.timestamp ? new Date(r.timestamp).toLocaleString() : '—')}</td>
                            <td>${esc(r.recipient)}</td>
                            <td>${esc(r.subject)}</td>
                            <td style="color:var(--red2)">${esc(r.reason)}</td>
                        </tr>
                    `).join('');
                }
                if (toastOnDone) showToast('Security monitor refreshed');
            } catch (err) {
                tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--red);padding:1.4rem">${esc(err.message)}</td></tr>`;
            }
        }

        // ── PLATFORM SETTINGS RENDER ────────────────────────────────
        async function renderPlatformSettings() {
            const form = document.getElementById('form-platform-settings');
            if (!form) return;
            try {
                const headers = await getAuthHeaders();
                const res = await fetch(`${window.API_BASE_URL}/api/admin/platform-settings`, { headers });
                const data = await res.json();
                const s = data.settings || {};
                try { localStorage.setItem('mf_platform_settings', JSON.stringify(s)); } catch {}
                document.getElementById('ps-allow-signups').checked = s.allowSignups !== false;
                document.getElementById('ps-maintenance').checked = Boolean(s.maintenanceMode);
                document.getElementById('ps-notify-signup').checked = s.notifyAdminOnSignup !== false;
                document.getElementById('ps-banner').value = s.maintenanceBanner || '';
                document.getElementById('ps-support-email').value = s.supportEmail || '';
                document.getElementById('ps-free-quota').value = Number(s.defaultFreeQuota || 100);
                const note = document.getElementById('ps-save-note');
                if (note && s.updatedAt) note.textContent = `Last saved ${new Date(s.updatedAt).toLocaleString()}`;
            } catch (err) {
                showToast(err.message || 'Could not load platform settings', 'err');
            }
        }

        // ── OVERVIEW RENDER ─────────────────────────────────────────
        async function renderOverview() {
            const members = (STATE.members || []).filter(m => !m.is_deleted);
            const groups = STATE.groups || [];
            
            document.getElementById('kpi-total-members').textContent = members.length.toLocaleString();
            document.getElementById('kpi-total-groups').textContent = groups.length;
            
            let campaigns = [];
            let totalSent = 0;
            let totalDelivered = 0;
            try {
                const headers = await getAuthHeaders();
                const response = await fetchAllPages(`${window.API_BASE_URL}/api/campaigns?all=true`, { headers });
                if (response.ok) {
                    const res = await response.json();
                    if (res.success) {
                        campaigns = (res.data || []).map(c => ({
                            ...c,
                            delivered: c.sent_count || 0
                        }));
                        totalSent = campaigns.reduce((acc, c) => acc + (c.sent_count || 0) + (c.failed_count || 0), 0);
                        totalDelivered = campaigns.reduce((acc, c) => acc + (c.sent_count || 0), 0);
                    }
                }
                // Always read permanent mail_events totals so deleting a campaign never resets all-time stats
                const statsRes = await fetch(`${window.API_BASE_URL}/api/admin/overview-stats`, { headers });
                if (statsRes.ok) {
                    const stats = await statsRes.json();
                    if (stats.success) {
                        totalDelivered = Math.max(totalDelivered, Number(stats.sent) || 0);
                        totalSent = Math.max(totalSent, Number(stats.total) || 0);
                    }
                }
            } catch (e) {
                console.error('Error fetching overview stats:', e);
            }
            
            document.getElementById('kpi-total-sent').textContent = totalDelivered.toLocaleString();
            const rate = totalSent ? Math.round((totalDelivered / totalSent) * 100) : 0;
            document.getElementById('kpi-success-rate').textContent = rate + '%';

            document.getElementById('kpi-members-trend').innerHTML = members.length ? `<i class="fa-solid fa-arrow-up"></i> Active` : `<i class="fa-solid fa-minus"></i> Empty`;
            document.getElementById('kpi-sent-trend').innerHTML = campaigns.length ? `<i class="fa-solid fa-arrow-up"></i> ${campaigns.length} runs` : `<i class="fa-solid fa-minus"></i> None yet`;
            document.getElementById('kpi-rate-trend').innerHTML = rate >= 90 ? `<i class="fa-solid fa-arrow-up"></i> Healthy` : (totalSent ? `<i class="fa-solid fa-arrow-down"></i> Watch` : `<i class="fa-solid fa-minus"></i> —`);
            document.getElementById('kpi-groups-trend').innerHTML = `<i class="fa-solid fa-tags"></i> ${groups.length} total`;
            document.getElementById('nav-campaign-count').textContent = campaigns.length;

            // Bar Chart - Last 7 campaigns
            const barChart = document.getElementById('bar-chart');
            const recent = campaigns.slice(0, 7).reverse();
            if (!recent.length) {
                barChart.innerHTML = `<div class="empty-state" style="width:100%"><i class="fa-solid fa-chart-column"></i><p>No campaign data yet</p></div>`;
                document.getElementById('chart-sub').textContent = 'No campaigns yet';
            } else {
                const max = Math.max(...recent.map(c => c.delivered || 0), 1);
                barChart.innerHTML = recent.map((c, i) => {
                    const h = Math.max(8, Math.round(((c.delivered || 0) / max) * 130));
                    return `<div class="bar-col">
                        <div class="bar-fill" data-val="${c.delivered || 0}" style="height:${h}px"></div>
                        <span class="bar-lbl">${esc(c.name.slice(0, 8))}…</span>
                    </div>`;
                }).join('');
                document.getElementById('chart-sub').textContent = `${recent.length} most recent campaign(s)`;
            }

            renderMemberDonut(members, groups);
            await renderOverviewActivity();

            // SMTP Connection Indicators
            let meta = {};
            try {
                meta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}');
            } catch (e) {}
            const smtpConfigured = !!(meta.smtpHost);
            document.getElementById('health-smtp').style.width = smtpConfigured ? '100%' : '15%';
            document.getElementById('health-smtp').style.background = smtpConfigured ? 'var(--green)' : 'var(--red2)';
            document.getElementById('health-smtp-val').textContent = smtpConfigured ? 'Configured' : 'Not set';

            const validEmails = members.filter(m => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)).length;
            const quality = members.length ? Math.round((validEmails / members.length) * 100) : 0;
            document.getElementById('health-quality').style.width = quality + '%';
            document.getElementById('health-quality-val').textContent = members.length ? quality + '%' : '—';

            // Cache size
            const localSize = JSON.stringify(STATE.members).length;
            document.getElementById('health-storage').style.width = '100%';
            document.getElementById('health-storage').style.background = 'var(--accent2)';
            document.getElementById('health-storage-val').textContent = (localSize / 1024).toFixed(1) + ' KB (cache)';
        }

        // Parse campaigns from dispatch logs
        function getCampaignsFromLogs(logs) {
            const cmap = new Map();
            const sortedLogs = logs.slice().reverse();
            sortedLogs.forEach(l => {
                if (!l.subject) return;
                const key = l.subject;
                if (!cmap.has(key)) {
                    cmap.set(key, {
                        name: key,
                        audienceLabel: l.audienceLabel || 'All Members',
                        sent: 0,
                        delivered: 0,
                        failed: 0,
                        status: 'completed',
                        date: l.timestamp || new Date().toISOString()
                    });
                }
                const c = cmap.get(key);
                if (l.type === 'sent') {
                    c.sent++;
                    c.delivered++;
                } else if (l.type === 'error') {
                    c.failed++;
                }
            });
            return Array.from(cmap.values());
        }

        // Donut Chart - Group Breakdown
        function renderMemberDonut(members, groups) {
            const donut = document.getElementById('member-donut');
            const legend = document.getElementById('donut-legend');
            if (!members.length) {
                donut.style.background = 'var(--surface2)';
                donut.innerHTML = `<div class="donut-center"><span class="dnum">0</span><span class="dlbl">members</span></div>`;
                legend.innerHTML = `<div class="legend-item" style="color:var(--text2)">No members yet</div>`;
                return;
            }
            const colors = ['#1f6feb', '#238636', '#d29922', '#a371f7', '#da3633', '#39c5cf', '#f76791'];
            const counts = {};
            members.forEach(m => { const g = m.group || 'General'; counts[g] = (counts[g] || 0) + 1; });
            const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
            let cursor = 0;
            const stops = entries.map(([g, count], i) => {
                const pct = (count / members.length) * 100;
                const start = cursor; cursor += pct;
                return `${colors[i % colors.length]} ${start}% ${cursor}%`;
            }).join(', ');
            donut.style.background = `conic-gradient(${stops})`;
            donut.innerHTML = `<div class="donut-center"><span class="dnum">${members.length}</span><span class="dlbl">members</span></div>`;
            legend.innerHTML = entries.map(([g, count], i) => `
                <div class="legend-item">
                    <span class="legend-dot" style="background:${colors[i % colors.length]}"></span>
                    ${esc(g)} <strong>${count}</strong>
                </div>`).join('');
        }

        // Render dashboard overview mini timeline
        async function renderOverviewActivity() {
            const feed = document.getElementById('activity-feed');
            try {
                const headers = await getAuthHeaders();
                const response = await fetchAllPages(`${window.API_BASE_URL}/api/logs?all=true`, { headers });
                if (response.ok) {
                    const result = await response.json();
                    if (result.success && result.data && result.data.length > 0) {
                        const logs = result.data.slice(0, 6);
                        const iconMap = { success: ['fa-circle-check', 'var(--green)'], error: ['fa-circle-xmark', 'var(--red2)'], warning: ['fa-triangle-exclamation', 'var(--gold2)'], info: ['fa-circle-info', 'var(--text2)'] };
                        feed.innerHTML = logs.map(l => {
                            const [icon, color] = iconMap[l.actionType] || iconMap.info;
                            return `<div class="feed-item">
                                <div class="feed-icon" style="background:${color}22;color:${color}"><i class="fa-solid ${icon}"></i></div>
                                <div class="feed-body"><strong>${esc(l.userName)}:</strong> ${esc(l.details)}</div>
                                <span class="feed-time">${timeAgo(l.timestamp)}</span>
                            </div>`;
                        }).join('');
                        return;
                    }
                }
            } catch (e) {
                console.error(e);
            }
            feed.innerHTML = `<div class="empty-state"><i class="fa-solid fa-clock"></i><p>No activity logs recorded</p></div>`;
        }

        // ── CAMPAIGNS PANEL ──────────────────────────────────────────
        window.resumeCampaign = function(id) {
            localStorage.setItem('mf_active_campaign_id', id);
            window.location.href = 'broadcast.html';
        };

        window.editCampaignInComposer = function(id) {
            localStorage.setItem('mf_active_campaign_id', id);
            window.location.href = 'composer.html';
        };

        window.deleteCampaignFromAdmin = async function(id) {
            if (!(await window.mpConfirm({ title: 'Delete this campaign?', message: 'Are you sure you want to delete this campaign? This cannot be undone.', confirmText: 'Delete campaign', danger: true }))) return;
            try {
                const headers = await getAuthHeaders();
                const response = await fetch(`${window.API_BASE_URL}/api/campaigns/${encodeURIComponent(id)}`, {
                    method: 'DELETE',
                    headers
                });
                const result = await response.json();
                if (result.success) {
                    showToast('Campaign deleted successfully', 'ok');
                    renderCampaignsTable();
                } else {
                    showToast(result.error || 'Failed to delete campaign', 'err');
                }
            } catch (e) {
                console.error(e);
                showToast('Network error deleting campaign', 'err');
            }
        };

        async function renderCampaignsTable() {
            const body = document.getElementById('campaigns-table-body');
            body.setAttribute('aria-busy', 'true');
            body.innerHTML = Array.from({length:4},(_,index)=>`<tr class="skeleton-row" aria-hidden="true"><td colspan="9"><span class="skeleton skeleton-line ${index % 2 ? 'skeleton-name' : ''}"></span></td></tr>`).join('');
            
            try {
                const headers = await getAuthHeaders();
                const response = await fetchAllPages(`${window.API_BASE_URL}/api/campaigns?all=true`, { headers });
                if (!response.ok) throw new Error('Campaigns API failed');
                const result = await response.json();
                const campaigns = result.data || [];
                body.removeAttribute('aria-busy');
                
                if (!campaigns.length) {
                    body.innerHTML = `<tr><td colspan="9"><div class="empty-state"><i class="fa-solid fa-inbox"></i><p>No campaigns recorded yet.</p></div></td></tr>`;
                    return;
                }
                
                body.innerHTML = campaigns.map(c => {
                    const aud = c.audience_filter === 'group' ? `Group: ${c.audience_group}` : (c.audience_filter === 'selected' ? 'Selected Members' : 'All Members');
                    const displayName = (window.isGenericCampaignName && window.isGenericCampaignName(c.name))
                        ? (window.deriveCampaignName ? window.deriveCampaignName(c, c.name || 'Untitled Campaign') : (c.subject || c.title || 'Untitled Campaign'))
                        : (c.name || c.subject || 'Untitled Campaign');
                    const creatorName = c.created_by_name || (c.created_by_email ? c.created_by_email.split('@')[0] : 'Unknown');
                    const creatorEmail = c.created_by_email || '';
                    
                    let statusBadge = '<span class="badge badge-gray">Draft</span>';
                    if (c.status === 'completed') statusBadge = '<span class="badge badge-green">Completed</span>';
                    else if (c.status === 'sending') statusBadge = '<span class="badge badge-blue">Sending</span>';
                    else if (c.status === 'paused') statusBadge = '<span class="badge badge-warn">Paused</span>';

                    const isResumeable = c.status === 'sending' || c.status === 'paused';
                    const canManage = c.accessRole === 'owner';
                    
                    return `<tr>
                        <td>
                            <strong>${esc(displayName)}</strong>
                            ${c.subject && c.subject !== displayName ? `<div style="font-size:0.75rem;color:var(--text2);margin-top:2px;">${esc(c.subject)}</div>` : ''}
                        </td>
                        <td>
                            <div style="font-weight:600;font-size:0.8rem">${esc(creatorName)}</div>
                            ${creatorEmail ? `<div style="font-size:0.72rem;color:var(--text2)">${esc(creatorEmail)}</div>` : ''}
                        </td>
                        <td>${esc(aud)}</td>
                        <td>${(c.sent_count || 0) + (c.failed_count || 0)}</td>
                        <td style="color:var(--green)">${c.sent_count || 0}</td>
                        <td style="color:var(--red2)">${c.failed_count || 0}</td>
                        <td>${statusBadge}</td>
                        <td style="color:var(--text2);font-size:0.76rem">${new Date(c.updated_at || c.created_at).toLocaleString()}</td>
                        <td><div class="td-actions" style="display:flex;gap:0.4rem;align-items:center;">
                            ${canManage ? `<button class="btn btn-outline btn-sm" style="padding: 2px 6px; font-size: 0.72rem;" data-action="edit-campaign" data-id="${esc(c.id)}"><i class="fa-solid fa-pen"></i> Edit</button>` : ''}
                            ${canManage && isResumeable ? `<button class="btn btn-primary btn-sm" style="padding: 2px 6px; font-size: 0.72rem;" data-action="resume-campaign" data-id="${esc(c.id)}"><i class="fa-solid fa-play"></i> Resume</button>` : ''}
                            ${canManage ? `<button class="btn btn-outline btn-sm" style="padding: 2px 6px; font-size: 0.72rem; color:var(--red2); border-color:rgba(218,54,51,0.3);" data-action="delete-campaign" data-id="${esc(c.id)}"><i class="fa-solid fa-trash"></i> Delete</button>` : `<span class="badge badge-gray">User controlled</span>`}
                        </div></td>
                    </tr>`;
                }).join('');
            } catch (e) {
                console.error(e);
                body.removeAttribute('aria-busy');
                renderRetryState(body, { title: 'Campaigns could not load', message: e.message, onRetry: renderCampaignsTable, colSpan: 9 });
            }
        }


        document.getElementById('btn-export-campaigns').addEventListener('click', async () => {
            try {
                const headers = await getAuthHeaders();
                const response = await fetchAllPages(`${window.API_BASE_URL}/api/campaigns?all=true`, { headers });
                const result = await response.json();
                const campaigns = result.data || [];
                if (!campaigns.length) { showToast('No campaigns to export', 'warn'); return; }
                const rows = [['name', 'subject', 'created_by_name', 'created_by_email', 'audience', 'sent', 'failed', 'status', 'date'],
                ...campaigns.map(c => [
                    c.name || '',
                    c.subject || '',
                    c.created_by_name || '',
                    c.created_by_email || '',
                    c.audience_filter === 'group' ? `Group: ${c.audience_group}` : (c.audience_filter === 'selected' ? 'Selected' : 'All'),
                    c.sent_count || 0,
                    c.failed_count || 0,
                    c.status || 'draft',
                    c.updated_at || c.created_at || ''
                ])];
                const csv = encodeCsv(rows);
                const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'campaigns.csv'; a.click();
                showToast('Campaigns exported');
            } catch (e) {
                showToast('Failed to export', 'err');
            }
        });

        // ── TEMPLATE GALLERY ─────────────────────────────────────────
        function buildBuiltinTemplateHtml({ accent, heading, sub, body, cta, footer }) {
            return `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#111827">
              <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb">
                <tr><td style="background:${accent};padding:28px 32px;color:#ffffff">
                  <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.85;margin-bottom:6px">MailPilot Studio</div>
                  <h1 style="margin:0;font-size:24px;line-height:1.25">${heading}</h1>
                </td></tr>
                <tr><td style="padding:28px 32px">
                  <p style="margin:0 0 12px;font-size:15px;font-weight:700;color:#111827">${sub}</p>
                  <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#4b5563">${body}</p>
                  <a href="#" style="display:inline-block;padding:11px 22px;background:${accent};color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:700">${cta}</a>
                </td></tr>
                <tr><td style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280">${footer}</td></tr>
              </table>
            </body></html>`;
        }
        const TEMPLATE_DEFS = [
            { id: 'event', name: 'Event Invite', subject: 'You’re Invited: Upcoming Community Event', desc: 'Invite members to an event with date, time & venue', icon: 'fa-calendar-days', color: '#1f6feb',
              html: buildBuiltinTemplateHtml({ accent: '#2453dd', heading: 'You’re Invited!', sub: 'Join us for our upcoming live event', body: 'We’re excited to invite you to connect, learn, and network with our community. Reserve your seat early — spots are limited.<br><br><strong>Date:</strong> Saturday, 15th<br><strong>Time:</strong> 6:00 PM<br><strong>Venue:</strong> Main Hall / Online', cta: 'Reserve My Seat', footer: 'Sent via MailPilot Studio. Reply to this email if you have any questions.' }) },
            { id: 'newsletter', name: 'Newsletter', subject: 'Monthly Community Roundup & Updates', desc: 'Regular updates and roundups for your community', icon: 'fa-newspaper', color: '#238636',
              html: buildBuiltinTemplateHtml({ accent: '#12805a', heading: 'This Month’s Roundup', sub: 'Highlights, stories, and what’s coming next', body: 'Here is a quick recap of our biggest wins, new resources, and upcoming opportunities for you this month. Thank you for being part of the community.', cta: 'Read Full Update', footer: 'You are receiving this newsletter because you subscribed to our updates.' }) },
            { id: 'announcement', name: 'Announcement', subject: 'Important Update: Something New Is Here', desc: 'Important, time-sensitive notices', icon: 'fa-bullhorn', color: '#d29922',
              html: buildBuiltinTemplateHtml({ accent: '#b45309', heading: 'Important Announcement', sub: 'Please read this quick update', body: 'We wanted to share an important update that affects your account and upcoming activities. Take a quick look at the details below.', cta: 'View Details', footer: 'Thank you for staying connected with us.' }) },
            { id: 'welcome', name: 'Welcome', subject: 'Welcome to the Community!', desc: 'Greet new members joining your list', icon: 'fa-face-smile', color: '#a371f7',
              html: buildBuiltinTemplateHtml({ accent: '#7950bd', heading: 'Welcome Aboard!', sub: 'We’re glad you’re here', body: 'Thanks for joining us! Here’s where you can get started, explore resources, and stay up to date with everything happening in our community.', cta: 'Get Started', footer: 'Need a hand? Just hit reply — we’re happy to help.' }) },
            { id: 'promotion', name: 'Promotion', subject: 'Exclusive Offer — Limited Time Only', desc: 'Exclusive offers and limited-time deals', icon: 'fa-tag', color: '#39c5cf',
              html: buildBuiltinTemplateHtml({ accent: '#087484', heading: 'Special Offer Inside', sub: 'Enjoy an exclusive member discount', body: 'For a limited time, claim special pricing on your next upgrade or order. Don’t miss out — this offer ends soon.', cta: 'Claim Offer', footer: 'Terms apply. Available for a limited time only.' }) },
            { id: 'reminder', name: 'Reminder', subject: 'Friendly Reminder: Coming Up Soon', desc: 'Friendly nudges before a deadline or event', icon: 'fa-bell', color: '#ff7b72',
              html: buildBuiltinTemplateHtml({ accent: '#c73743', heading: 'Friendly Reminder', sub: 'Just a quick heads-up', body: 'Your upcoming event or deadline is right around the corner. Take a moment now to confirm your participation so you don’t miss out.', cta: 'Confirm Now', footer: 'We look forward to seeing you there!' }) },
        ];
        let _activePreviewTpl = null;
        function applyTemplateToComposer(tpl) {
            if (!tpl) return;
            let meta = {};
            try { meta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}') || {}; } catch { meta = {}; }
            meta.subject = tpl.subject || meta.subject || '';
            meta.customHtml = tpl.html || '';
            meta.codeEdited = true;
            if (typeof saveComposerMeta === 'function') saveComposerMeta(meta);
            else localStorage.setItem('mf_composer_meta', JSON.stringify(meta));
            location.href = 'composer.html';
        }
        function openAdminTemplatePreview(tpl) {
            if (!tpl) return;
            _activePreviewTpl = tpl;
            const modal = document.getElementById('modal-admin-template-preview');
            if (!modal) { applyTemplateToComposer(tpl); return; }
            document.getElementById('admin-tpl-preview-title').textContent = tpl.name || 'Template Preview';
            document.getElementById('admin-tpl-preview-subject').textContent = tpl.subject ? 'Subject: ' + tpl.subject : (tpl.desc || '');
            document.getElementById('admin-tpl-preview-frame').srcdoc = tpl.html || '';
            modal.classList.add('open');
        }
        function bindTemplatePreviewModal() {
            const modal = document.getElementById('modal-admin-template-preview');
            if (!modal || modal._bound) return;
            modal._bound = true;
            const close = () => modal.classList.remove('open');
            document.getElementById('admin-tpl-preview-close')?.addEventListener('click', close);
            document.getElementById('admin-tpl-preview-cancel')?.addEventListener('click', close);
            modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
            document.getElementById('admin-tpl-preview-use')?.addEventListener('click', () => {
                if (_activePreviewTpl) applyTemplateToComposer(_activePreviewTpl);
            });
        }
        async function renderTemplateGallery() {
            bindTemplatePreviewModal();
            const gallery = document.getElementById('template-gallery');
            if (gallery) {
                gallery.innerHTML = TEMPLATE_DEFS.map(t => {
                    return `<div class="tg-card" data-preview-builtin="${esc(t.id)}" style="cursor:pointer">
                        <div class="tg-thumb" style="background:linear-gradient(135deg,${t.color}33,${t.color}11)"><i class="fa-solid ${t.icon}" style="color:${t.color}"></i></div>
                        <div class="tg-body"><h4>${esc(t.name)}</h4><p>${esc(t.desc)}</p></div>
                        <div class="tg-foot" style="gap:0.4rem">
                            <button type="button" class="btn btn-outline btn-sm" data-preview-btn="${esc(t.id)}">Preview</button>
                            <button type="button" class="btn btn-primary btn-sm" data-use-builtin="${esc(t.id)}">Use</button>
                        </div>
                    </div>`;
                }).join('');
                gallery.querySelectorAll('[data-preview-btn]').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        openAdminTemplatePreview(TEMPLATE_DEFS.find(x => x.id === btn.dataset.previewBtn));
                    });
                });
                gallery.querySelectorAll('[data-use-builtin]').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        applyTemplateToComposer(TEMPLATE_DEFS.find(x => x.id === btn.dataset.useBuiltin));
                    });
                });
                gallery.querySelectorAll('[data-preview-builtin]').forEach(card => {
                    card.addEventListener('click', () => {
                        openAdminTemplatePreview(TEMPLATE_DEFS.find(x => x.id === card.dataset.previewBuiltin));
                    });
                });
            }
            const savedCard = document.getElementById('admin-saved-tpl-card');
            const savedGrid = document.getElementById('admin-saved-templates');
            if (!savedCard || !savedGrid) return;
            try {
                const headers = await getAuthHeaders();
                const res = await fetchAllPages(`${window.API_BASE_URL}/api/templates`, { headers });
                const data = await res.json().catch(() => ({}));
                const list = Array.isArray(data?.data) ? data.data : [];
                if (!list.length) { savedCard.style.display = 'none'; return; }
                savedCard.style.display = '';
                savedGrid.innerHTML = list.map(t => `
                    <div class="tg-card" style="padding:0.9rem;display:flex;flex-direction:column;gap:0.5rem">
                        <div style="display:flex;justify-content:space-between;align-items:start;gap:0.5rem">
                            <h4 style="margin:0">${esc(t.name)}</h4>
                            <span class="badge badge-blue">${esc(t.category || 'Custom')}</span>
                        </div>
                        <p style="margin:0;font-size:0.78rem;color:var(--text2)">${esc(t.subject || 'No default subject')}</p>
                        <div style="display:flex;gap:0.4rem;margin-top:auto">
                            <button type="button" class="btn btn-primary btn-sm" data-admin-use-tpl="${esc(t.id)}">Use</button>
                            <button type="button" class="btn btn-outline btn-sm" data-admin-del-tpl="${esc(t.id)}" style="color:var(--red2)">Delete</button>
                        </div>
                    </div>`).join('');
                savedGrid.querySelectorAll('[data-admin-use-tpl]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const tpl = list.find(x => x.id === btn.dataset.adminUseTpl);
                        if (!tpl) return;
                        let meta = {};
                        try { meta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}') || {}; } catch { meta = {}; }
                        meta.subject = tpl.subject || meta.subject || '';
                        meta.customHtml = tpl.html;
                        meta.codeEdited = true;
                        saveComposerMeta(meta);
                        location.href = 'composer.html';
                    });
                });
                savedGrid.querySelectorAll('[data-admin-del-tpl]').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        if (!(await window.mpConfirm({ title: 'Delete saved template?', message: 'This saved template will be permanently removed.', confirmText: 'Delete template', danger: true }))) return;
                        const h = await getAuthHeaders();
                        await fetch(`${window.API_BASE_URL}/api/templates/${encodeURIComponent(btn.dataset.adminDelTpl)}`, { method: 'DELETE', headers: h });
                        showToast('Template deleted.');
                        renderTemplateGallery();
                    });
                });
            } catch { /* ignore */ }
        }

        // ── MEMBERS OVERSIGHT ────────────────────────────────────────
        function memberOwnerKey(m) {
            const raw = String(m?.custom?.created_by || '').trim().toLowerCase();
            if (!raw || raw === 'unknown') return '__unassigned__';
            return raw;
        }
        function memberOwnerLabel(m) {
            const key = memberOwnerKey(m);
            if (key === '__unassigned__') return 'Unassigned (Legacy)';
            const name = String(m?.custom?.created_by_name || '').trim();
            return name || key;
        }
        function memberOwner(m) {
            const key = memberOwnerKey(m);
            if (key === '__unassigned__') return 'Unassigned (Legacy)';
            const name = String(m?.custom?.created_by_name || '').trim();
            return name && name.toLowerCase() !== key ? `${name} (${key})` : key;
        }
        function isMemberUnsubscribed(m) {
            return m?.custom?.unsubscribed === true;
        }

        function populateGroupFilter() {
            const groups = STATE.groups || [];
            const sel = document.getElementById('admin-group-filter');
            const prev = sel.value || 'all';
            sel.innerHTML = `<option value="all">All Groups</option>${groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}`;
            if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
            populateOwnerFilter();
        }

        function populateOwnerFilter() {
            const sel = document.getElementById('admin-owner-filter');
            if (!sel) return;
            const prev = sel.value || 'all';
            const ownerMap = new Map();
            for (const m of (STATE.members || [])) {
                const key = memberOwnerKey(m);
                if (!ownerMap.has(key)) ownerMap.set(key, memberOwner(m));
            }
            const entries = [...ownerMap.entries()].sort((a, b) => {
                if (a[0] === '__unassigned__') return 1;
                if (b[0] === '__unassigned__') return -1;
                return a[1].localeCompare(b[1]);
            });
            sel.innerHTML = `<option value="all">All Users (Added By)</option>${entries.map(([k, label]) => `<option value="${esc(k)}">${esc(label)}</option>`).join('')}`;
            if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
        }

        function updateAdminSelectedUI() {
            const checked = document.querySelectorAll('.admin-row-cb:checked').length;
            const btn = document.getElementById('btn-admin-delete-selected');
            const countEl = document.getElementById('admin-selected-count');
            if (countEl) countEl.textContent = String(checked);
            if (btn) btn.style.display = checked > 0 ? '' : 'none';
        }

        function renderAdminMembersTable() {
            const members = STATE.members || [];
            populateOwnerFilter();
            const q = (document.getElementById('admin-member-search')?.value || '').toLowerCase();
            const ownerFilter = document.getElementById('admin-owner-filter')?.value || 'all';
            const subFilter = document.getElementById('admin-sub-filter')?.value || 'all';
            const groupFilter = document.getElementById('admin-group-filter')?.value || 'all';
            const deletedFilter = document.getElementById('admin-deleted-filter')?.value || 'active';
            const sortBy = document.getElementById('admin-sort-filter')?.value || 'name-asc';

            const filtered = members.filter(m => {
                if (deletedFilter === 'active' && m.is_deleted) return false;
                if (deletedFilter === 'deleted' && !m.is_deleted) return false;
                const unsub = isMemberUnsubscribed(m);
                if (subFilter === 'subscribed' && unsub) return false;
                if (subFilter === 'unsubscribed' && !unsub) return false;
                if (ownerFilter !== 'all' && memberOwnerKey(m) !== ownerFilter) return false;
                const matchG = groupFilter === 'all' || m.group === groupFilter;
                const ownerText = memberOwner(m).toLowerCase();
                const matchQ = !q ||
                    (m.name || '').toLowerCase().includes(q) ||
                    (m.email || '').toLowerCase().includes(q) ||
                    (m.college || '').toLowerCase().includes(q) ||
                    ownerText.includes(q);
                return matchQ && matchG;
            });

            filtered.sort((a, b) => {
                switch (sortBy) {
                    case 'name-desc': return (b.name || '').localeCompare(a.name || '');
                    case 'email-asc': return (a.email || '').localeCompare(b.email || '');
                    case 'owner-asc': return memberOwner(a).localeCompare(memberOwner(b)) || (a.name || '').localeCompare(b.name || '');
                    case 'sub-first': return Number(isMemberUnsubscribed(a)) - Number(isMemberUnsubscribed(b)) || (a.name || '').localeCompare(b.name || '');
                    case 'unsub-first': return Number(isMemberUnsubscribed(b)) - Number(isMemberUnsubscribed(a)) || (a.name || '').localeCompare(b.name || '');
                    case 'group-asc': return (a.group || '').localeCompare(b.group || '') || (a.name || '').localeCompare(b.name || '');
                    default: return (a.name || '').localeCompare(b.name || '');
                }
            });

            window._adminFilteredIds = filtered.map(m => String(m.id));
            document.getElementById('admin-filtered-count').textContent = `${filtered.length} member${filtered.length !== 1 ? 's' : ''}`;
            const delAllBtn = document.getElementById('btn-admin-delete-all');
            const delAllCount = document.getElementById('admin-delete-all-count');
            const delAllLabel = document.getElementById('admin-delete-all-label');
            if (delAllBtn && delAllCount && delAllLabel) {
                const isTrash = deletedFilter === 'deleted';
                delAllLabel.textContent = isTrash ? 'Delete All Permanently' : 'Delete All Filtered';
                delAllCount.textContent = filtered.length.toLocaleString();
                delAllBtn.style.display = filtered.length > 0 ? '' : 'none';
            }
            const selectAll = document.getElementById('admin-select-all');
            if (selectAll) selectAll.checked = false;
            const body = document.getElementById('admin-members-table');
            if (!filtered.length) {
                body.innerHTML = '<tr><td colspan="7"><div class="empty-state"><i class="fa-solid fa-users-slash"></i><p>No members match your filters.</p></div></td></tr>';
                updateAdminSelectedUI();
                return;
            }
            const MAX_RENDER = 300;
            const shown = filtered.slice(0, MAX_RENDER);
            const overflowNote = filtered.length > MAX_RENDER
                ? `<tr><td colspan="7" style="text-align:center;padding:0.9rem;color:var(--text2);font-size:0.78rem">Showing first ${MAX_RENDER} of ${filtered.length} members — use search or filters to narrow results.</td></tr>`
                : '';

            body.innerHTML = shown.map(m => {
                const unsub = isMemberUnsubscribed(m);
                const statusBadge = m.is_deleted
                    ? '<span class="badge badge-red">Trash</span>'
                    : unsub
                        ? '<span class="badge badge-gold">Unsubscribed</span>'
                        : '<span class="badge badge-green">Subscribed</span>';
                return `
                <tr>
                  <td><input type="checkbox" class="admin-row-cb" data-id="${esc(m.id)}"></td>
                  <td>
                    <div class="td-avatar">
                      <div class="row-avatar" style="background:${avatarColor(m.name)}">${initials(m.name)}</div>
                      <div style="min-width:0">
                        <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:210px">${esc(m.name)}</div>
                        <div style="color:var(--text2);font-size:0.76rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:210px">${window.contactEmailMarkup(m.email)}</div>
                      </div>
                    </div>
                  </td>
                  <td style="color:var(--text2);font-size:0.78rem">
                    <div>${esc(m.college || '—')}</div>
                    <div>${window.contactPhoneMarkup(m.phone)}</div>
                  </td>
                  <td style="color:var(--text2);font-size:0.76rem;white-space:nowrap">
                    <div style="color:var(--text);font-weight:500">${esc(memberOwnerLabel(m))}</div>
                    ${memberOwnerKey(m) !== '__unassigned__' && memberOwnerLabel(m).toLowerCase() !== memberOwnerKey(m)
                      ? `<div style="font-size:0.7rem;color:var(--text2)">${esc(memberOwnerKey(m))}</div>`
                      : ''}
                    ${m.custom?.user_hidden ? `<div style="font-size:0.68rem;color:var(--gold2)">Removed from user list</div>` : ''}
                  </td>
                  <td>${m.group ? `<span class="badge" style="background:${avatarColor(m.group)}22;color:${avatarColor(m.group)}">${esc(m.group)}</span>` : ''}</td>
                  <td>${statusBadge}</td>
                  <td style="position:sticky;right:0;background:var(--bg2);z-index:1;text-align:right">
                    <div class="td-actions" style="justify-content:flex-end">
                      ${m.is_deleted ? `
                        <button class="tbl-btn edit" data-action="restore-member" data-id="${esc(m.id)}" title="Restore Member"><i class="fa-solid fa-arrow-rotate-left"></i></button>
                        <button class="tbl-btn del" data-action="purge-member" data-id="${esc(m.id)}" title="Delete Permanently"><i class="fa-solid fa-trash-can" style="color:var(--red)"></i></button>
                      ` : `
                        <button class="tbl-btn edit" data-action="edit-member" data-id="${esc(m.id)}" title="Edit Member"><i class="fa-solid fa-pen"></i></button>
                        <button class="tbl-btn del" data-action="delete-member" data-id="${esc(m.id)}" title="Delete Member"><i class="fa-solid fa-trash"></i></button>
                      `}
                    </div>
                  </td>
                </tr>`;
            }).join('') + overflowNote;
            updateAdminSelectedUI();
        }

        window.adminRestoreMember = async function(id) {
            const member = STATE.members.find(m => String(m.id) === String(id));
            if (!member) return;
            const restored = { ...member, is_deleted: false };
            try {
                const table = getSupabaseTableName();
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify([restored])
                });
                const result = await response.json().catch(() => ({}));
                if (response.ok && result.success) {
                    member.is_deleted = false;
                    updateAdminMemberCounts();
                    await logAudit('info', `Restored member ${member.email}`);
                    renderAdminMembersTable();
                    renderOverview();
                    showToast('Member restored');
                } else {
                    showToast(result.error || 'Failed to restore member', 'err');
                }
            } catch (e) {
                console.error(e);
                showToast('Network error restoring member', 'err');
            }
        };

        window.adminPurgeMember = function(id) {
            const member = STATE.members.find(m => String(m.id) === String(id));
            if (!member) return;
            openConfirm('Purge this member permanently?', `This will permanently delete ${member.name} from the database. This action CANNOT be undone.`, async () => {
                const ok = await deleteMemberFromDatabase(member.id, true);
                if (!ok) return;
                STATE.members = STATE.members.filter(m => String(m.id) !== String(member.id));
                updateAdminMemberCounts();
                await logAudit('danger', `Permanently purged member ${member.email} from database`);
                renderAdminMembersTable();
                renderOverview();
                showToast('Member permanently deleted');
            });
        };

        window.adminDeleteMember = function (id) {
            const member = STATE.members.find(m => String(m.id) === String(id));
            if (!member) return;
            openConfirm('Move member to Trash?', `This will move ${member.name} to Deleted (Trash). You can restore or permanently delete them from the Trash filter.`, async () => {
                const ok = await deleteMemberFromDatabase(member.id, false);
                if (!ok) return;
                member.is_deleted = true;
                updateAdminMemberCounts();
                await logAudit('warning', `Soft-deleted member ${member.email}`);
                renderAdminMembersTable();
                renderOverview();
                showToast('Member moved to Trash');
            });
        };

        window.adminEditMember = function(id) {
            const m = STATE.members.find(x => String(x.id) === String(id));
            if (!m) return;
            document.getElementById('admin-m-id').value = id;
            document.getElementById('admin-m-name').value = m.name;
            document.getElementById('admin-m-email').value = m.email;
            document.getElementById('admin-m-college').value = m.college || '';
            document.getElementById('admin-m-phone').value = m.phone || '';
            document.getElementById('admin-m-group').value = m.group || 'General';
            document.getElementById('admin-modal-edit-member').classList.add('open');
        };

        function closeAdminEditModal() {
            document.getElementById('admin-modal-edit-member').classList.remove('open');
        }

        document.getElementById('admin-modal-edit-close').addEventListener('click', closeAdminEditModal);
        document.getElementById('admin-modal-edit-cancel').addEventListener('click', closeAdminEditModal);

        document.getElementById('admin-modal-edit-save').addEventListener('click', async () => {
            const id = document.getElementById('admin-m-id').value;
            const name = document.getElementById('admin-m-name').value.trim();
            const email = document.getElementById('admin-m-email').value.trim();
            const college = document.getElementById('admin-m-college').value.trim();
            const phone = document.getElementById('admin-m-phone').value.trim();
            const group = document.getElementById('admin-m-group').value.trim() || 'General';

            if (!name || !email) { showToast('Name and Email are required', 'warn'); return; }
            const dup = STATE.members.find(m => m.email.toLowerCase() === email.toLowerCase() && m.id !== id);
            if (dup) { showToast('Another member already has this email', 'warn'); return; }

            const idx = STATE.members.findIndex(m => String(m.id) === String(id));
            if (idx > -1) {
                const updatedMember = { ...STATE.members[idx], name, email, college, phone, group };
                try {
                    const table = getSupabaseTableName();
                    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                    const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, {
                        method: 'POST',
                        headers: headers,
                        body: JSON.stringify([updatedMember])
                    });
                    const result = await response.json().catch(() => ({}));
                    if (response.ok && result.success) {
                        STATE.members[idx] = result.data?.[0] || updatedMember;
                        updateAdminMemberCounts();
                        await logAudit('info', `Edited member ${updatedMember.email}`);
                        renderAdminMembersTable();
                        renderOverview();
                        showToast('Member updated successfully');
                        closeAdminEditModal();
                    } else {
                        showToast(result.error || 'Failed to save changes', 'err');
                    }
                } catch(e) {
                    console.error(e);
                    showToast('Network error saving changes', 'err');
                }
            }
        });

        document.getElementById('admin-member-search').addEventListener('input', debounce(renderAdminMembersTable, 180));
        document.getElementById('admin-owner-filter')?.addEventListener('change', renderAdminMembersTable);
        document.getElementById('admin-sub-filter')?.addEventListener('change', renderAdminMembersTable);
        document.getElementById('admin-group-filter').addEventListener('change', renderAdminMembersTable);
        document.getElementById('admin-deleted-filter').addEventListener('change', renderAdminMembersTable);
        document.getElementById('admin-sort-filter')?.addEventListener('change', renderAdminMembersTable);
        document.getElementById('admin-select-all').addEventListener('change', function () {
            document.querySelectorAll('.admin-row-cb').forEach(cb => { cb.checked = this.checked; });
            updateAdminSelectedUI();
        });
        document.getElementById('admin-members-table')?.addEventListener('change', (e) => {
            if (e.target.classList.contains('admin-row-cb')) updateAdminSelectedUI();
        });
        async function runBulkDelete(ids, hardMode) {
            if (!ids.length) return;
            const label = hardMode ? 'permanently deleting' : 'moving to Trash';
            showToast(`${hardMode ? 'Permanently deleting' : 'Moving'} ${ids.length.toLocaleString()} member(s)…`);
            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/members/bulk-delete`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ ids, hard: hardMode })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) {
                    showToast(data.error || `Failed while ${label}`, 'err');
                    return;
                }
                const idSet = new Set(ids.map(String));
                if (hardMode) {
                    STATE.members = STATE.members.filter(m => !idSet.has(String(m.id)));
                } else {
                    for (const m of STATE.members) {
                        if (idSet.has(String(m.id))) m.is_deleted = true;
                    }
                }
                updateAdminMemberCounts();
                document.getElementById('nav-member-count').textContent = STATE.members.filter(m => !m.is_deleted).length;
                renderAdminMembersTable();
                renderGroupsGrid();
                renderOverview();
                showToast(`${hardMode ? 'Permanently deleted' : 'Moved to Trash:'} ${(data.deleted ?? ids.length).toLocaleString()} member(s)`);
            } catch (err) {
                console.error('Bulk delete failed:', err);
                showToast(err.message || 'Network error during bulk delete', 'err');
            }
        }

        document.getElementById('btn-admin-delete-selected')?.addEventListener('click', () => {
            const ids = [...document.querySelectorAll('.admin-row-cb:checked')].map(cb => cb.dataset.id).filter(Boolean);
            if (!ids.length) return;
            const hardMode = document.getElementById('admin-deleted-filter')?.value === 'deleted';
            openConfirm(
                hardMode ? `Permanently delete ${ids.length} member(s)?` : `Delete ${ids.length} selected member(s)?`,
                hardMode
                    ? 'This permanently removes the selected members from the database and cannot be undone.'
                    : 'Selected members will be moved to Trash (you can restore or permanently delete them later).',
                () => runBulkDelete(ids, hardMode)
            );
        });

        document.getElementById('btn-admin-delete-all')?.addEventListener('click', () => {
            const ids = Array.isArray(window._adminFilteredIds) ? [...window._adminFilteredIds] : [];
            if (!ids.length) return;
            const hardMode = document.getElementById('admin-deleted-filter')?.value === 'deleted';
            openConfirm(
                hardMode ? `PERMANENTLY delete ALL ${ids.length.toLocaleString()} members?` : `Move ALL ${ids.length.toLocaleString()} filtered members to Trash?`,
                hardMode
                    ? 'This will PERMANENTLY erase every member currently listed in Trash. This CANNOT be undone!'
                    : 'Every member matching your current filters will be moved to Deleted (Trash) in one fast batch.',
                () => runBulkDelete(ids, hardMode)
            );
        });

        document.getElementById('btn-export-members-admin').addEventListener('click', () => {
            const members = (STATE.members || []).filter(m => !m.is_deleted);
            if (!members.length) { showToast('No active members to export', 'warn'); return; }
            const rows = [['name', 'email', 'college', 'phone', 'group'], ...members.map(m => [m.name, m.email, m.college || '', m.phone || '', m.group || ''])];
            const csv = encodeCsv(rows);
            const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'members.csv'; a.click();
            showToast('Members exported');
        });

        // ── GROUPS GRID ─────────────────────────────────────────────
        function renderGroupsGrid() {
            const groups = STATE.groups || [];
            const members = STATE.members || [];
            const grid = document.getElementById('groups-grid');
            if (!groups.length) {
                grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-layer-group"></i><p>No groups segments created.</p></div>`;
                return;
            }
            grid.innerHTML = groups.map(g => {
                const count = members.filter(m => !m.is_deleted && m.group === g).length;
                const trashed = members.filter(m => m.is_deleted && m.group === g).length;
                const color = avatarColor(g);
                return `<div class="a-card" style="margin-bottom:0">
              <div class="a-card-head">
                <h3><span style="width:10px;height:10px;border-radius:50%;background:${color};display:inline-block"></span> ${esc(g)}</h3>
                ${g !== 'General' && g !== 'Admin' ? `<button class="tbl-btn del" data-action="delete-group" data-group="${esc(g)}" title="Delete group"><i class="fa-solid fa-trash"></i></button>` : ''}
              </div>
              <div class="kpi-val" style="font-size:1.6rem">${count.toLocaleString()}</div>
              <div class="kpi-lbl">active member${count !== 1 ? 's' : ''}${trashed ? ` · ${trashed.toLocaleString()} in trash` : ''}</div>
            </div>`;
            }).join('');
        }

        window.deleteGroupAdmin = function (g) {
            openConfirm(`Delete "${g}" group?`, 'Members in this group will be moved to "General". This does not delete the members from the database.', async () => {
                const affectedMembers = STATE.members.filter(m => m.group === g).map(m => ({ ...m, group: 'General' }));
                
                const table = getSupabaseTableName();
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const localBatch = affectedMembers.filter(m => !m.id || String(m.id).startsWith('mp_'));
                const legacyOnes = affectedMembers.filter(m => m.id && !String(m.id).startsWith('mp_'));
                if (localBatch.length) {
                    const batchRes = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, {
                        method: 'POST',
                        headers,
                        body: JSON.stringify(localBatch)
                    });
                    const batchData = await batchRes.json().catch(() => ({}));
                    if (!batchRes.ok || !batchData.success) {
                        showToast(batchData.error || 'Failed to move members to General', 'err');
                        return;
                    }
                }
                for (const m of legacyOnes) {
                    const legRes = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, {
                        method: 'POST',
                        headers,
                        body: JSON.stringify([m])
                    });
                    const legData = await legRes.json().catch(() => ({}));
                    if (!legRes.ok || !legData.success) {
                        showToast(legData.error || `Failed to update ${m.email}`, 'err');
                        return;
                    }
                }
                
                await fetchMembersFromSupabase();
                await logAudit('warning', `Deleted segment group: "${g}"`);
                renderGroupsGrid();
                renderOverview();
                showToast('Group deleted');
            });
        };

        document.getElementById('btn-add-group-admin').addEventListener('click', () => {
            document.getElementById('new-group-name-admin').value = '';
            document.getElementById('modal-add-group').classList.add('open');
        });
        document.getElementById('cancel-add-group').addEventListener('click', () => document.getElementById('modal-add-group').classList.remove('open'));
        
        document.getElementById('confirm-add-group').addEventListener('click', async () => {
            const name = document.getElementById('new-group-name-admin').value.trim();
            if (!name) { showToast('Enter a group name', 'warn'); return; }
            if (STATE.groups.includes(name)) { showToast('Group already exists', 'warn'); return; }
            
            STATE.groups.push(name);
            localStorage.setItem('mf_groups', JSON.stringify(STATE.groups));
            
            await logAudit('success', `Created segment group: "${name}"`);
            document.getElementById('modal-add-group').classList.remove('open');
            renderGroupsGrid();
            populateGroupFilter();
            renderOverview();
            showToast(`Group "${name}" created`);
        });

        // ── IAM: OWNER, ADMIN, MANAGER (PER-CAMPAIGN) & USER ────────
        let _iamMembers = [];
        let _iamGrants = [];
        let _iamCurrentEmail = '';
        let _iamRoles = [];
        let _iamCanEdit = false;

        function iamRoleBadge(role) {
            switch (role) {
                case 'owner': return '<span class="badge badge-gold">Owner</span>';
                case 'admin': return '<span class="badge badge-blue">Admin</span>';
                case 'manager': return '<span class="badge badge-green">Manager</span>';
                default: return '<span class="badge" style="background:var(--surface2);color:var(--text2)">User</span>';
            }
        }

        function iamSourceBadge(source, isProtected) {
            if (isProtected || source === 'env') return '<span class="badge badge-gold">Owner (env)</span>';
            if (source === 'panel') return '<span class="badge badge-blue">Admin Panel</span>';
            return '<span class="badge" style="background:var(--surface2);color:var(--text2)">Supabase Auth</span>';
        }

        function updateIamKpis(members, grants) {
            const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
            setTxt('iam-stat-total', members.length);
            setTxt('iam-stat-owners', members.filter(m => m.role === 'owner').length);
            setTxt('iam-stat-admins', members.filter(m => m.role === 'admin').length);
            setTxt('iam-stat-staff', grants.length);
            setTxt('iam-grants-count', `${grants.length} active`);
        }

        function renderIamMatrix(roles) {
            const matrixBody = document.getElementById('iam-matrix-body');
            if (!matrixBody) return;
            const cols = ['ownWorkspace', 'managedCampaigns', 'adminPanel', 'changeRoles'];
            const tick = '<span style="color:var(--green);font-weight:700">✓</span>';
            const dash = '<span style="color:var(--text2);opacity:0.55">—</span>';
            matrixBody.innerHTML = (roles || []).map(r => `
                <tr>
                    <td>
                        <div style="display:flex;align-items:center;gap:0.45rem">${iamRoleBadge(r.id)}</div>
                        <div style="font-size:0.72rem;color:var(--text2);margin-top:0.2rem">${esc(r.desc || '')}</div>
                    </td>
                    ${cols.map(c => `<td style="text-align:center">${r.perms && r.perms[c] ? tick : dash}</td>`).join('')}
                </tr>
            `).join('');
        }

        function populateIamDatalist(members) {
            const dl = document.getElementById('iam-email-datalist');
            if (!dl) return;
            dl.innerHTML = members
                .filter(m => !m.protected)
                .map(m => `<option value="${esc(m.email)}">${esc(m.name || m.email)}</option>`)
                .join('');
        }

        function renderIamRows() {
            const body = document.getElementById('admins-table-body');
            if (!body) return;
            body.removeAttribute('aria-busy');
            const q = (document.getElementById('iam-search')?.value || '').trim().toLowerCase();
            const filter = document.getElementById('iam-role-filter')?.value || 'all';
            const filtered = _iamMembers.filter(m => {
                if (filter === 'privileged' && m.role === 'user') return false;
                if (filter === 'has-manager' && !(m.managedCampaignCount > 0)) return false;
                if (!['all', 'privileged', 'has-manager'].includes(filter) && m.role !== filter) return false;
                if (q && !`${m.name || ''} ${m.email || ''} ${m.role || ''}`.toLowerCase().includes(q)) return false;
                return true;
            });
            if (!filtered.length) {
                body.innerHTML = '<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-user-shield"></i><p>No matching users found.</p></div></td></tr>';
                return;
            }
            body.innerHTML = filtered.map(m => {
                const isSelf = m.email === _iamCurrentEmail;
                const displayName = m.name || (m.email || '').split('@')[0];
                const verifiedIcon = m.verified
                    ? '<i class="fa-solid fa-circle-check" title="Email verified" style="color:var(--green);font-size:0.72rem;margin-left:5px"></i>'
                    : '<i class="fa-regular fa-clock" title="Pending verification" style="color:var(--gold2);font-size:0.72rem;margin-left:5px"></i>';
                const roleCell = m.protected
                    ? iamRoleBadge('owner')
                    : !_iamCanEdit
                        ? iamRoleBadge(m.role)
                        : `<select class="iam-role-select" data-email="${esc(m.email)}" data-prev-role="${esc(m.role)}" aria-label="Role for ${esc(m.email)}" style="padding:0.3rem 0.5rem;background:var(--bg3);border:1px solid var(--border);border-radius:var(--r);color:var(--text);font-size:0.78rem;outline:none;cursor:pointer">
                            <option value="user"${m.role === 'user' ? ' selected' : ''}>User</option>
                            <option value="admin"${m.role === 'admin' ? ' selected' : ''}>Admin</option>
                          </select>`;
                const managesCell = m.managedCampaignCount > 0
                    ? `<span class="badge badge-green">${m.managedCampaignCount} ${m.managedCampaignCount === 1 ? 'campaign' : 'campaigns'}</span>`
                    : '<span style="color:var(--text2)">—</span>';
                const lastActive = m.lastSignIn
                    ? esc(typeof window.formatAppDate === 'function' ? window.formatAppDate(m.lastSignIn, true) : new Date(m.lastSignIn).toLocaleString())
                    : '<span style="color:var(--text2)">—</span>';
                const action = m.protected
                    ? '<span style="font-size:0.75rem;color:var(--text2)">Protected</span>'
                    : !_iamCanEdit
                        ? '<span style="font-size:0.72rem;color:var(--text2)">Owner only</span>'
                        : m.role === 'admin'
                            ? `<button class="tbl-btn del" data-action="remove-admin" data-email="${esc(m.email)}" title="Revoke Admin back to User"><i class="fa-solid fa-user-minus"></i></button>`
                            : '<span style="font-size:0.72rem;color:var(--text2)">Standard</span>';
                return `
                <tr>
                  <td>
                    <div class="td-avatar">
                      <div class="row-avatar" style="background:${avatarColor(displayName)}">${esc((displayName[0] || '?').toUpperCase())}</div>
                      <div>
                        <div style="font-weight:600">${esc(displayName)}${verifiedIcon}${isSelf ? ' <span class="badge badge-green" style="margin-left:5px">You</span>' : ''}</div>
                        <div style="font-size:0.74rem;color:var(--text2)">${window.contactEmailMarkup(m.email)}</div>
                      </div>
                    </div>
                  </td>
                  <td>${roleCell}</td>
                  <td>${managesCell}</td>
                  <td>${iamSourceBadge(m.source, m.protected)}</td>
                  <td style="font-size:0.78rem;color:var(--text2);white-space:nowrap">${lastActive}</td>
                  <td><div class="td-actions">${action}</div></td>
                </tr>`;
            }).join('');
        }

        function renderIamGrants(grants) {
            const body = document.getElementById('iam-grants-body');
            if (!body) return;
            if (!grants.length) {
                body.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:1.2rem;color:var(--text2)">No per-campaign managers assigned yet. Users can add Managers in Profile → Campaign Managers.</td></tr>';
                return;
            }
            body.innerHTML = grants.map(g => {
                const scopeLabel = g.scope === 'all'
                    ? '<span class="badge badge-blue">All campaigns</span>'
                    : `<strong>${esc(g.campaignName || g.campaignId)}</strong>`;
                const addedAt = g.createdAt
                    ? esc(typeof window.formatAppDate === 'function' ? window.formatAppDate(g.createdAt, false) : new Date(g.createdAt).toLocaleDateString())
                    : '—';
                const action = _iamCanEdit
                    ? `<button class="tbl-btn del" data-action="remove-manager-grant" data-id="${esc(g.id)}" data-owner-id="${esc(g.ownerId)}" title="Remove manager grant"><i class="fa-solid fa-trash"></i></button>`
                    : '<span style="font-size:0.72rem;color:var(--text2)">Owner only</span>';
                return `
                <tr>
                    <td><strong>${esc(g.managerEmail)}</strong></td>
                    <td>${scopeLabel}</td>
                    <td>${esc(g.ownerEmail || g.ownerName || 'Unknown')}</td>
                    <td style="font-size:0.78rem;color:var(--text2)">${addedAt}</td>
                    <td><div class="td-actions">${action}</div></td>
                </tr>`;
            }).join('');
        }

        function applyIamPayload(data) {
            _iamCurrentEmail = data.currentEmail || _iamCurrentEmail;
            if (typeof data.canEditRoles === 'boolean') _iamCanEdit = data.canEditRoles;
            if (Array.isArray(data.roles)) _iamRoles = data.roles;
            _iamGrants = Array.isArray(data.managerGrants) ? data.managerGrants : _iamGrants;
            _iamMembers = Array.isArray(data.members) && data.members.length
                ? data.members
                : (data.admins || []).map(a => ({ ...a, name: (a.email || '').split('@')[0], verified: true, lastSignIn: '', managedCampaignCount: 0 }));

            const banner = document.getElementById('iam-readonly-banner');
            const assignCard = document.getElementById('iam-assign-card');
            if (banner) banner.style.display = _iamCanEdit ? 'none' : 'block';
            if (assignCard) assignCard.style.display = _iamCanEdit ? 'block' : 'none';

            updateIamKpis(_iamMembers, _iamGrants);
            renderIamMatrix(_iamRoles);
            populateIamDatalist(_iamMembers);
            renderIamRows();
            renderIamGrants(_iamGrants);
        }

        async function renderAdminsTable() {
            const body = document.getElementById('admins-table-body');
            if (!body) return;
            body.setAttribute('aria-busy', 'true');
            body.innerHTML = Array.from({length:4},(_,index)=>`<tr class="skeleton-row" aria-hidden="true"><td colspan="6"><span class="skeleton skeleton-line ${index % 2 ? 'skeleton-name' : ''}"></span></td></tr>`).join('');
            try {
                const headers = await getAuthHeaders();
                const res = await fetchAllPages(`${window.API_BASE_URL}/api/admin/roles`, { headers });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load IAM directory.');
                applyIamPayload(data);
            } catch (err) {
                body.removeAttribute('aria-busy');
                body.innerHTML = `<tr><td colspan="6"><div class="empty-state"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><strong>IAM directory could not load</strong><p>${esc(err.message)}</p></div></td></tr>`;
            }
        }

        window.removeAdmin = function (email) {
            if (!email) return;
            openConfirm('Revoke Admin Role?', `Reset ${email} back to a standard User account?`, async () => {
                try {
                    const headers = await getAuthHeaders();
                    const res = await fetch(`${window.API_BASE_URL}/api/admin/roles/${encodeURIComponent(email)}`, {
                        method: 'DELETE',
                        headers
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || !data.success) {
                        showToast(data.error || 'Failed to revoke role', 'err');
                        return;
                    }
                    showToast(`Revoked Admin role for ${email}`);
                    applyIamPayload(data);
                } catch (err) {
                    showToast(err.message || 'Network error', 'err');
                }
            });
        };

        window.removeManagerGrant = function (id, ownerId) {
            if (!id) return;
            openConfirm('Remove Campaign Manager?', 'Revoke this per-campaign Manager assignment?', async () => {
                try {
                    const headers = await getAuthHeaders();
                    const qs = ownerId ? `?ownerId=${encodeURIComponent(ownerId)}` : '';
                    const res = await fetch(`${window.API_BASE_URL}/api/managers/${encodeURIComponent(id)}${qs}`, {
                        method: 'DELETE',
                        headers
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || !data.success) {
                        showToast(data.error || 'Failed to remove manager', 'err');
                        return;
                    }
                    showToast('Campaign Manager removed');
                    renderAdminsTable();
                } catch (err) {
                    showToast(err.message || 'Network error', 'err');
                }
            });
        };

        async function handleIamRoleChange(selectEl) {
            const email = selectEl.dataset.email;
            const prevRole = selectEl.dataset.prevRole || 'user';
            const nextRole = selectEl.value;
            if (!email || nextRole === prevRole) return;
            selectEl.disabled = true;
            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/admin/roles/${encodeURIComponent(email)}`, {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify({ role: nextRole })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) {
                    selectEl.value = prevRole;
                    showToast(data.error || 'Could not update role.', 'err');
                    return;
                }
                showToast(`Updated ${email} to ${nextRole.toUpperCase()}`);
                applyIamPayload(data);
            } catch (err) {
                selectEl.value = prevRole;
                showToast(err.message || 'Network error', 'err');
            } finally {
                selectEl.disabled = false;
            }
        }

        document.getElementById('admins-table-body')?.addEventListener('change', (event) => {
            const selectEl = event.target.closest('.iam-role-select');
            if (selectEl) handleIamRoleChange(selectEl);
        });
        document.getElementById('iam-search')?.addEventListener('input', debounce(renderIamRows, 180));
        document.getElementById('iam-role-filter')?.addEventListener('change', renderIamRows);
        document.getElementById('btn-refresh-admins')?.addEventListener('click', renderAdminsTable);

        document.getElementById('form-add-admin')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const input = document.getElementById('new-admin-email');
            const btn = document.getElementById('btn-add-admin-submit');
            const email = (input?.value || '').trim().toLowerCase();
            if (!email) return;
            if (btn) btn.disabled = true;
            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/admin/roles`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ email, role: 'admin' })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) {
                    showToast(data.error || 'Could not grant Admin role.', 'err');
                    return;
                }
                if (input) input.value = '';
                showToast(`Granted Admin access to ${email}`);
                applyIamPayload(data);
            } catch (err) {
                showToast(err.message || 'Network error', 'err');
            } finally {
                if (btn) btn.disabled = false;
            }
        });

        // ── ACTIVITY LOGS PANEL ──────────────────────────────────────
        async function renderAdminLogs() {
            const terminal = document.getElementById('admin-log-terminal');
            if (!terminal) return;
            terminal.innerHTML = `<div class="log-line info">Fetching system logs...</div>`;
            
            try {
                const headers = await getAuthHeaders();
                const response = await fetchAllPages(`${window.API_BASE_URL}/api/logs?all=true`, { headers });
                if (!response.ok) throw new Error('Failed to fetch logs');
                const result = await response.json();
                
                if (result.success && result.data && result.data.length > 0) {
                    terminal.innerHTML = result.data.map(l => {
                        let typeClass = 'info';
                        if (l.actionType === 'success') typeClass = 'ok';
                        if (l.actionType === 'warning') typeClass = 'warn';
                        if (l.actionType === 'error') typeClass = 'err';
                        
                        return `<div class="log-line ${typeClass}"><span class="log-ts">[${new Date(l.timestamp).toLocaleTimeString()}]</span> <strong>${esc(l.userName)} (${esc(l.userRole)}):</strong> ${esc(l.details)}</div>`;
                    }).join('');
                } else {
                    terminal.innerHTML = `<div class="log-line info">No activity recorded yet in this workspace.</div>`;
                }
            } catch (e) {
                console.error(e);
                terminal.innerHTML = `<div class="log-line err">Failed to load system logs. Check Supabase connection.</div>`;
            }
        }

        document.getElementById('btn-clear-admin-logs').addEventListener('click', () => {
            openConfirm('Clear all logs?', 'This is protected. Supabase auditLogs are immutable.', () => {
                showToast('Audit logs are read-only.', 'warn');
            });
        });

        document.getElementById('btn-export-admin-logs').addEventListener('click', async () => {
            try {
                const headers = await getAuthHeaders();
                const response = await fetchAllPages(`${window.API_BASE_URL}/api/logs?all=true`, { headers });
                const result = await response.json();
                if (result.success && result.data) {
                    const txt = result.data.map(l => `[${l.timestamp}] (${l.actionType}) ${l.userName} (${l.userRole}): ${l.details}`).join('\n');
                    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' })); a.download = 'admin-logs.txt'; a.click();
                    showToast('Logs exported');
                }
            } catch (e) {
                showToast('Export failed', 'err');
            }
        });

        // ── SYSTEM HEALTH ────────────────────────────────────────────
        function renderSystemHealth() {
            document.getElementById('env-browser').textContent = navigator.userAgent.includes('Chrome') ? 'Chrome' : navigator.userAgent.includes('Firefox') ? 'Firefox' : navigator.userAgent.includes('Safari') ? 'Safari' : 'Unknown';
            document.getElementById('env-platform').textContent = navigator.platform || 'Unknown';
            document.getElementById('env-screen').textContent = `${window.screen.width} × ${window.screen.height}`;
            document.getElementById('env-lang').textContent = navigator.language || 'en-US';
            
            apiFetch(`${window.API_BASE_URL}/api/health`)
                .then(res => res.json().then(data => ({ ok: res.ok && data.status === 'ok' })))
                .then(({ ok }) => {
                    const statusEl = document.getElementById('hs-settings-bar');
                    statusEl.style.width = ok ? '100%' : '30%';
                    statusEl.style.background = ok ? 'var(--green)' : 'var(--red)';
                    let host = '';
                    try { host = ` (${new URL(window.API_BASE_URL).host})`; } catch {}
                    document.getElementById('hs-settings-kb').textContent = ok ? `ONLINE${host}` : 'DEGRADED';
                })
                .catch(err => {
                    const statusEl = document.getElementById('hs-settings-bar');
                    statusEl.style.width = '15%';
                    statusEl.style.background = 'var(--red)';
                    document.getElementById('hs-settings-kb').textContent = 'OFFLINE';
                });
                
            const client = initSupabaseClient();
            const statusDBBar = document.getElementById('hs-members-bar');
            const statusDBLbl = document.getElementById('hs-members-kb');
            if (client) {
                statusDBBar.style.width = '100%';
                statusDBBar.style.background = 'var(--green)';
                statusDBLbl.textContent = 'CONNECTED';
            } else {
                statusDBBar.style.width = '15%';
                statusDBBar.style.background = 'var(--red)';
                statusDBLbl.textContent = 'DISCONNECTED';
            }
            
            const statusGroupsBar = document.getElementById('hs-groups-bar');
            const groupsCount = STATE.groups ? STATE.groups.length : 0;
            statusGroupsBar.style.width = Math.min(100, (groupsCount / 10) * 100) + '%';
            statusGroupsBar.style.background = 'var(--purple)';
            document.getElementById('hs-groups-kb').textContent = `${groupsCount} active segments`;
        }

        // ── REALTIME REFRESH TRIGGER ───────────────────────────────
        window.refreshAuditLogs = function(newLog) {
            const activeSection = document.querySelector('.admin-section.active');
            if (activeSection && activeSection.id === 'sec-logs') {
                renderAdminLogs();
            }
            showToast(`System Audit Logged: ${newLog.details}`, 'info');
        };

        // ── GENERIC CONFIRM MODAL ───────────────────────────────────
        function openConfirm(title, desc, onConfirm) {
            const titleEl = document.getElementById('confirm-title');
            const icon = document.createElement('i');
            icon.className = 'fa-solid fa-triangle-exclamation';
            icon.style.color = 'var(--red2)';
            titleEl.replaceChildren(icon, document.createTextNode(' ' + String(title || '')));
            document.getElementById('confirm-desc').textContent = desc;
            const modal = document.getElementById('confirm-modal');
            modal.classList.add('open');
            document.getElementById('confirm-ok').onclick = () => { onConfirm(); modal.classList.remove('open'); };
        }
        document.getElementById('confirm-cancel').addEventListener('click', () => document.getElementById('confirm-modal').classList.remove('open'));

        // Delegated click handler for dynamically rendered admin actions
        document.addEventListener('click', (event) => {
            const el = event.target.closest('[data-action]');
            if (!el) return;
            const { action, id, group, email } = el.dataset;
            switch (action) {
                case 'edit-campaign': editCampaignInComposer(id); break;
                case 'resume-campaign': resumeCampaign(id); break;
                case 'delete-campaign': deleteCampaignFromAdmin(id); break;
                case 'open-dashboard': window.location.href = 'dashboard.html'; break;
                case 'restore-member': adminRestoreMember(id); break;
                case 'purge-member': adminPurgeMember(id); break;
                case 'edit-member': adminEditMember(id); break;
                case 'delete-member': adminDeleteMember(id); break;
                case 'delete-group': deleteGroupAdmin(group); break;
                case 'view-campaigns': viewCampaignsByUser(id, email); break;
                case 'view-members': viewMembersByUser(id, email); break;
                case 'remove-admin': removeAdmin(email); break;
                case 'remove-manager-grant': removeManagerGrant(id, el.dataset.ownerId); break;
                case 'save-support-reply': saveAdminSupportReply(id); break;
            }
        });

        // ── SUPPORT TICKETS INBOX (ADMIN) ──────────────────────────
        let _adminTickets = [];

        function supportStatusBadge(status) {
            if (status === 'resolved') return '<span class="badge badge-green">Resolved</span>';
            if (status === 'in_progress') return '<span class="badge badge-blue">In Progress</span>';
            return '<span class="badge badge-gold">Open</span>';
        }

        function renderAdminSupportList() {
            const container = document.getElementById('admin-support-list');
            if (!container) return;
            container.removeAttribute('aria-busy');
            const filter = document.getElementById('admin-support-filter')?.value || 'all';
            const rows = _adminTickets.filter(t => filter === 'all' || t.status === filter);
            const openCount = _adminTickets.filter(t => t.status !== 'resolved').length;
            const navBadge = document.getElementById('nav-support-count');
            if (navBadge) navBadge.textContent = String(openCount);

            if (!rows.length) {
                container.innerHTML = '<div class="a-card" style="text-align:center;color:var(--text2);padding:2rem">No support tickets match this filter.</div>';
                return;
            }

            container.innerHTML = rows.map(t => {
                const when = t.createdAt
                    ? esc(typeof window.formatAppDate === 'function' ? window.formatAppDate(t.createdAt, true) : new Date(t.createdAt).toLocaleString())
                    : '—';
                return `
                <div class="a-card" data-ticket-card="${esc(t.id)}">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.65rem">
                        <div>
                            <div style="font-size:1rem;font-weight:700">${esc(t.subject)}</div>
                            <div style="font-size:0.78rem;color:var(--text2);margin-top:0.15rem">
                                <strong>${esc(t.userName || t.userEmail)}</strong> (${esc(t.userEmail)}) · ${esc(t.category || 'General')} · ${when}
                            </div>
                        </div>
                        ${supportStatusBadge(t.status)}
                    </div>
                    <div style="font-size:0.86rem;line-height:1.6;padding:0.75rem 0.9rem;border-radius:var(--r);background:var(--bg3);border:1px solid var(--border);white-space:pre-wrap;margin-bottom:0.75rem">${esc(t.message)}</div>
                    <div style="display:grid;gap:0.55rem">
                        <label style="font-size:0.74rem;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:0.05em">Admin Reply</label>
                        <textarea class="support-reply-input" data-ticket-id="${esc(t.id)}" rows="2" placeholder="Write your reply to the user…" style="width:100%;padding:0.55rem 0.75rem;border:1px solid var(--border);border-radius:var(--r);background:var(--bg3);color:var(--text);font-size:0.84rem;resize:vertical">${esc(t.adminReply || '')}</textarea>
                        <div style="display:flex;gap:0.55rem;align-items:center;flex-wrap:wrap">
                            <select class="support-status-select" data-ticket-id="${esc(t.id)}" style="padding:0.42rem 0.65rem;border:1px solid var(--border);border-radius:var(--r);background:var(--bg3);color:var(--text);font-size:0.8rem">
                                <option value="open"${t.status === 'open' ? ' selected' : ''}>Open</option>
                                <option value="in_progress"${t.status === 'in_progress' ? ' selected' : ''}>In Progress</option>
                                <option value="resolved"${t.status === 'resolved' ? ' selected' : ''}>Resolved</option>
                            </select>
                            <button type="button" class="btn btn-primary btn-sm" data-action="save-support-reply" data-id="${esc(t.id)}"><i class="fa-solid fa-paper-plane"></i> Save Reply</button>
                        </div>
                    </div>
                </div>`;
            }).join('');
        }

        async function renderAdminSupportTickets() {
            const container = document.getElementById('admin-support-list');
            if (!container) return;
            container.setAttribute('aria-busy', 'true');
            container.innerHTML = '<div class="skeleton-card"><span class="skeleton skeleton-line"></span><p style="margin-top:18px"><span class="skeleton skeleton-line skeleton-name"></span></p></div><div class="skeleton-card"><span class="skeleton skeleton-line skeleton-short"></span><p style="margin-top:18px"><span class="skeleton skeleton-line"></span></p></div>';
            try {
                const headers = await getAuthHeaders();
                const res = await fetchAllPages(`${window.API_BASE_URL}/api/support/tickets?all=true`, { headers });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) throw new Error(data.error || 'Could not load tickets.');
                _adminTickets = data.data || [];
                renderAdminSupportList();
            } catch (err) {
                container.removeAttribute('aria-busy');
                renderRetryState(container, { title: 'Requests could not load', message: err.message, onRetry: renderAdminSupportTickets });
            }
        }

        async function saveAdminSupportReply(ticketId) {
            if (!ticketId) return;
            const replyEl = document.querySelector(`.support-reply-input[data-ticket-id="${CSS.escape(ticketId)}"]`);
            const statusEl = document.querySelector(`.support-status-select[data-ticket-id="${CSS.escape(ticketId)}"]`);
            try {
                const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
                const res = await fetch(`${window.API_BASE_URL}/api/support/tickets/${encodeURIComponent(ticketId)}`, {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify({
                        adminReply: replyEl ? replyEl.value.trim() : '',
                        status: statusEl ? statusEl.value : 'open'
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.success) throw new Error(data.error || 'Could not save reply.');
                const idx = _adminTickets.findIndex(t => t.id === ticketId);
                if (idx >= 0) _adminTickets[idx] = data.ticket;
                renderAdminSupportList();
                showToast('Reply saved — visible to the user in Support Center!');
            } catch (err) {
                showToast(err.message || 'Save failed', 'err');
            }
        }

        document.getElementById('admin-support-filter')?.addEventListener('change', renderAdminSupportList);
        document.getElementById('btn-refresh-support')?.addEventListener('click', renderAdminSupportTickets);
