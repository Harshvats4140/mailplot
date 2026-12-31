/* ══════════════════════════════════════════════════════════
   MAILPILOT — Members Javascript Module
   ══════════════════════════════════════════════════════════ */

let memberViewRows = [];
let memberViewKey = '';
let memberRenderFrame = 0;
const MEMBER_VIRTUAL_THRESHOLD = 100;
const MEMBER_MAX_VIRTUAL_HEIGHT = 16000000;

document.addEventListener('DOMContentLoaded', () => {
  initMembers();
});

function initMembers() {
  refreshAll();
  const membersPanel = document.querySelector('.members-table-panel');
  membersPanel?.addEventListener('scroll', scheduleMemberVirtualRender, { passive: true });
  if (membersPanel && window.ResizeObserver) {
    const observer = new ResizeObserver(scheduleMemberVirtualRender);
    observer.observe(membersPanel);
  } else {
    window.addEventListener('resize', scheduleMemberVirtualRender, { passive: true });
  }
  
  for (const header of document.querySelectorAll('[data-sort]')) {
    header.addEventListener('click', () => sortTable(header.dataset.sort));
  }
  document.getElementById('members-table-body').addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const id = button.closest('tr').querySelector('.row-cb').dataset.id;
    switch (button.dataset.action) {
      case 'toggleMemberSubscription': return toggleMemberSubscription(id);
      case 'restoreMember': return restoreMember(id);
      case 'adminDeleteMemberPermanent': return adminDeleteMemberPermanent(id);
      case 'editMember': return editMember(id);
      case 'deleteMember': return deleteMember(id);
    }
  });
  document.getElementById('group-list-display').addEventListener('click', event => {
    const button = event.target.closest('[data-remove-group]');
    if (button) deleteGroup(button.dataset.removeGroup);
  });
  document.getElementById('btn-save-member').addEventListener('click', saveMember);
  
  // Add Member Choice Modal Trigger
  document.getElementById('btn-add-member-open').addEventListener('click', () => {
    document.getElementById('modal-add-choice').classList.add('open');
  });

  // Choice Selection Actions
  document.getElementById('choice-individual').addEventListener('click', () => {
    document.getElementById('modal-add-choice').classList.remove('open');
    clearMemberForm();
    document.getElementById('m-edit-id').value = '';
    document.getElementById('modal-member-title').innerHTML = '<i class="fa-solid fa-user-plus" style="color:var(--green);margin-right:0.4rem"></i> Add New Member';
    document.getElementById('btn-save-member').innerHTML = '<i class="fa-solid fa-plus"></i> Add Member';
    document.getElementById('modal-member').classList.add('open');
  });

  document.getElementById('choice-bulk').addEventListener('click', () => {
    document.getElementById('modal-add-choice').classList.remove('open');
    document.getElementById('modal-csv').classList.add('open');
    document.getElementById('csv-preview-wrap').style.display = 'none';
    document.getElementById('modal-csv-confirm').disabled = true;
    STATE.pendingCSVData = [];
  });

  // Close Choice Modal triggers
  ['modal-add-choice-close', 'modal-add-choice-cancel'].forEach(id => {
    document.getElementById(id).addEventListener('click', () => {
      document.getElementById('modal-add-choice').classList.remove('open');
    });
  });

  // Close Member Modal triggers
  ['modal-member-close', 'modal-member-cancel'].forEach(id => {
    document.getElementById(id).addEventListener('click', () => {
      document.getElementById('modal-member').classList.remove('open');
      clearMemberForm();
    });
  });

  // Manage Groups Modal Trigger
  document.getElementById('btn-manage-groups-open').addEventListener('click', () => {
    renderGroups();
    document.getElementById('modal-groups').classList.add('open');
  });

  // Close Groups Modal triggers
  ['modal-groups-close', 'modal-groups-cancel'].forEach(id => {
    document.getElementById(id).addEventListener('click', () => {
      document.getElementById('modal-groups').classList.remove('open');
    });
  });

  document.getElementById('member-table-search').addEventListener('input', debounce(function() {
    renderMemberTable(this.value, document.getElementById('filter-group').value);
  }, 180));
  document.getElementById('filter-group').addEventListener('change', function() {
    renderMemberTable(document.getElementById('member-table-search').value, this.value);
  });
  
  {
    const trashLabel = document.getElementById('admin-trash-toggle-label');
    if (trashLabel && isCurrentUserAdmin()) trashLabel.style.display = 'flex';
    document.getElementById('filter-deleted')?.addEventListener('change', function() {
      renderMemberTable(document.getElementById('member-table-search').value, document.getElementById('filter-group').value);
    });
  }
  
  // Select all checkbox
  document.getElementById('select-all-cb').addEventListener('change', function() {
    for (const member of memberViewRows) {
      const id = String(member.id);
      if (this.checked) STATE.selectedIds.add(id);
      else STATE.selectedIds.delete(id);
    }
    document.querySelectorAll('.row-cb').forEach(cb => cb.checked = this.checked);
    updateSelectedCount();
  });
  document.getElementById('members-table-body').addEventListener('change', e => {
    if (e.target.classList.contains('row-cb')) updateSelectedCount();
  });

  // Bulk delete selected members
  document.getElementById('btn-delete-selected')?.addEventListener('click', bulkDeleteSelectedMembers);
  
  // Clear all (removes from user's list only via bulk-delete scope=user; Admin keeps them active)
  document.getElementById('btn-clear-all-members')?.addEventListener('click', async () => {
    const active = STATE.members.filter(m => !m.is_deleted && !m.custom?.user_hidden);
    if (!active.length) { showToast('No members to clear', 'warn'); return; }
    if (!(await window.mpConfirm({ title: 'Clear all members?', message: `Remove all ${active.length.toLocaleString()} members from your list?`, confirmText: 'Remove all', danger: true }))) return;
    const ids = active.map(m => String(m.id)).filter(Boolean);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`${window.API_BASE_URL}/api/members/bulk-delete`, {
        method: 'POST', headers,
        body: JSON.stringify({ ids, hard: false, scope: 'user' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) { showToast(data.error || 'Could not clear members.', 'err'); return; }
      for (const m of active) m.custom = { ...(m.custom || {}), user_hidden: true };
      STATE.selectedIds.clear();
      saveSelectedIds();
      STATE.previewMemberId = null;
      if (typeof window.safeSaveMembersCache === 'function') window.safeSaveMembersCache(STATE.members);
      refreshAll();
      showToast(`Removed ${ids.length.toLocaleString()} member(s) from your list`);
    } catch { showToast('Network error clearing members.', 'err'); }
  });

  // Clean list (remove invalid & duplicate emails from user's list)
  document.getElementById('btn-clean-members')?.addEventListener('click', async () => {
    const active = STATE.members.filter(m => !m.is_deleted && !m.custom?.user_hidden);
    if (!active.length) { showToast('No members to clean', 'warn'); return; }
    const seen = new Set();
    const toRemove = [];
    for (const m of active) {
      const email = String(m.email || '').trim().toLowerCase();
      if (!isValidEmail(email) || seen.has(email)) toRemove.push(m);
      else seen.add(email);
    }
    if (!toRemove.length) { showToast('List is already clean! No issues found.', 'ok'); return; }
    if (!(await window.mpConfirm({ title: 'Clean up member list?', message: `Remove ${toRemove.length} invalid or duplicate member(s) from your list?`, confirmText: 'Remove them', danger: true }))) return;
    const ids = toRemove.map(m => String(m.id)).filter(Boolean);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`${window.API_BASE_URL}/api/members/bulk-delete`, {
        method: 'POST', headers,
        body: JSON.stringify({ ids, hard: false, scope: 'user' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) { showToast(data.error || 'Could not clean list.', 'err'); return; }
      for (const m of toRemove) m.custom = { ...(m.custom || {}), user_hidden: true };
      if (typeof window.safeSaveMembersCache === 'function') window.safeSaveMembersCache(STATE.members);
      refreshAll();
      showToast(`Removed ${toRemove.length} invalid/duplicate member${toRemove.length !== 1 ? 's' : ''}`, 'ok');
    } catch { showToast('Network error cleaning list.', 'err'); }
  });

  // Export CSV
  document.getElementById('btn-export-members').addEventListener('click', exportCSV);

  // Add group
  document.getElementById('btn-add-group').addEventListener('click', () => {
    const val = document.getElementById('new-group-input').value.trim();
    if (!val) return;
    if (STATE.groups.includes(val)) { showToast('Group already exists', 'warn'); return; }
    STATE.groups.push(val);
    document.getElementById('new-group-input').value = '';
    save(); renderGroups(); showToast(`Group "${val}" added`);
  });

  const more = document.querySelector('.list-tools');
  document.addEventListener('click', event => {
    if (!event.target.closest('.list-tools summary')) more.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') more.open = false;
  });

  // Sample CSV / Excel sheet downloads
  const SAMPLE_ROWS = [
    ['name', 'email', 'college', 'phone', 'group', 'birthday'],
    ['Aarav Sharma', 'aarav.sharma@example.com', 'Delhi University', '+91 9876543210', 'Students', '2003-08-14'],
    ['Priya Nair', 'priya.nair@example.com', 'IIT Bombay', '+91 9123456780', 'VIP', '2002-03-27'],
    ['Rohan Verma', 'rohan.verma@example.com', 'BITS Pilani', '+91 9988776655', 'General', '']
  ];
  document.getElementById('btn-download-sample-csv')?.addEventListener('click', () => {
    downloadCsv(SAMPLE_ROWS, 'mailpilot-sample-members.csv');
    showToast('Sample CSV downloaded');
  });
  let _xlsxPromise = null;
  function ensureXlsxLoaded() {
    if (typeof XLSX !== 'undefined') return Promise.resolve(true);
    if (_xlsxPromise) return _xlsxPromise;
    _xlsxPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'assets/xlsx.full.min.js';
      s.onload = () => resolve(typeof XLSX !== 'undefined');
      s.onerror = () => { _xlsxPromise = null; resolve(false); };
      document.head.appendChild(s);
    });
    return _xlsxPromise;
  }
  window.ensureXlsxLoaded = ensureXlsxLoaded;

  document.getElementById('btn-download-sample-xlsx')?.addEventListener('click', async () => {
    const ok = await ensureXlsxLoaded();
    if (!ok) {
      showToast('Excel generator unavailable — download Sample CSV instead.', 'warn');
      return;
    }
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(SAMPLE_ROWS);
    ws['!cols'] = [{ wch: 18 }, { wch: 28 }, { wch: 20 }, { wch: 18 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Members');
    XLSX.writeFile(wb, 'mailpilot-sample-members.xlsx');
    showToast('Sample Excel sheet downloaded');
  });

  // Modal CSV import
  ['modal-csv-close', 'modal-csv-cancel'].forEach(id => {
    document.getElementById(id).addEventListener('click', () => document.getElementById('modal-csv').classList.remove('open'));
  });

  const modalDrop = document.getElementById('modal-csv-drop');
  const modalInput = document.getElementById('modal-csv-input');
  modalDrop.addEventListener('click', () => modalInput.click());
  modalDrop.addEventListener('dragover', e => { e.preventDefault(); modalDrop.classList.add('drag'); });
  modalDrop.addEventListener('dragleave', () => modalDrop.classList.remove('drag'));
  modalDrop.addEventListener('drop', e => {
    e.preventDefault(); modalDrop.classList.remove('drag');
    const f = e.dataTransfer.files[0];
    if (f) handleCSVFile(f, modalDrop, document.getElementById('modal-csv-confirm'),
      document.getElementById('csv-preview-info'),
      document.getElementById('csv-preview-table'),
      document.getElementById('csv-preview-wrap'));
  });
  modalInput.addEventListener('change', function() {
    if (this.files[0]) handleCSVFile(this.files[0], modalDrop, document.getElementById('modal-csv-confirm'),
      document.getElementById('csv-preview-info'),
      document.getElementById('csv-preview-table'),
      document.getElementById('csv-preview-wrap'));
    this.value = '';
  });
  document.getElementById('modal-csv-confirm').addEventListener('click', () => {
    if (!STATE.pendingCSVData.length) return;
    importMembers(STATE.pendingCSVData);
  });
}

function refreshAll() {
  renderMemberTable(
    document.getElementById('member-table-search').value,
    document.getElementById('filter-group').value
  );
  renderGroups();
  updateMemberCounts();
}
window.refreshAll = refreshAll;
window.onMemberDirectoryUnavailable = () => {
  const body = document.getElementById('members-table-body');
  renderRetryState(body, {
    title: 'Members could not load',
    message: 'Check your connection and retry loading the directory.',
    onRetry: fetchMembersFromSupabase,
    colSpan: 8
  });
};

function updateMemberCounts() {
  const activeMembers = STATE.members.filter(m => !m.is_deleted && !m.custom?.user_hidden);
  const unsubscribedCount = activeMembers.filter(m => m.custom && m.custom.unsubscribed === true).length;
  updateMemberBadge();
  
  const statTotal = document.getElementById('stat-total');
  if (statTotal) statTotal.textContent = activeMembers.length;
  
  const statGroups = document.getElementById('stat-groups');
  if (statGroups) statGroups.textContent = STATE.groups.length;

  const statUnsubscribed = document.getElementById('stat-unsubscribed');
  if (statUnsubscribed) statUnsubscribed.textContent = unsubscribedCount;
  
}

function updateSelectedCount() {
  const showDeleted = document.getElementById('filter-deleted')?.checked || false;
  const rows = Array.from(document.querySelectorAll('.row-cb'));
  for (const cb of rows) {
    if (cb.checked) STATE.selectedIds.add(String(cb.dataset.id));
    else STATE.selectedIds.delete(String(cb.dataset.id));
  }
  const eligibleIds = new Set(
    STATE.members
      .filter(m => (showDeleted ? !!m.is_deleted : !m.is_deleted && !m.custom?.user_hidden))
      .map(m => String(m.id))
  );
  STATE.selectedIds = new Set([...STATE.selectedIds].map(String).filter(id => eligibleIds.has(id)));
  saveSelectedIds();
  const all = document.getElementById('select-all-cb');
  const viewIds = memberViewRows.map(member => String(member.id));
  const selectedInView = viewIds.reduce((count, id) => count + Number(STATE.selectedIds.has(id)), 0);
  all.checked = viewIds.length > 0 && selectedInView === viewIds.length;
  all.indeterminate = selectedInView > 0 && selectedInView < viewIds.length;
  const count = STATE.selectedIds.size;
  const label = document.getElementById('selected-label');
  if (label) label.textContent = count ? `${count.toLocaleString()} selected` : '';
  const delBtn = document.getElementById('btn-delete-selected');
  if (delBtn) {
    if (count > 0) {
      const hardMode = showDeleted && isCurrentUserAdmin();
      delBtn.style.display = 'inline-flex';
      delBtn.innerHTML = hardMode
        ? `<i class="fa-solid fa-trash-can"></i> Delete Permanently (${count.toLocaleString()})`
        : `<i class="fa-solid fa-trash"></i> Delete Selected (${count.toLocaleString()})`;
    } else {
      delBtn.style.display = 'none';
    }
  }
}

async function bulkDeleteSelectedMembers() {
  const showDeleted = document.getElementById('filter-deleted')?.checked || false;
  const hardMode = showDeleted && isCurrentUserAdmin();
  const ids = [...STATE.selectedIds].map(String).filter(Boolean);
  if (!ids.length) return;
  const msg = hardMode
    ? `Permanently delete ${ids.length.toLocaleString()} selected member(s)? This cannot be undone.`
    : `Delete ${ids.length.toLocaleString()} selected member(s)?`;
  if (!(await window.mpConfirm({ title: hardMode ? 'Permanently delete members?' : 'Delete selected members?', message: msg, confirmText: hardMode ? 'Delete permanently' : 'Delete selected', danger: true }))) return;

  const delBtn = document.getElementById('btn-delete-selected');
  if (delBtn) { delBtn.disabled = true; delBtn.textContent = 'Deleting…'; }
  const previousMembers = STATE.members.map(member => ({
    ...member, custom: member.custom ? { ...member.custom } : member.custom
  }));
  const idSet = new Set(ids);
  if (hardMode) STATE.members = STATE.members.filter(member => !idSet.has(String(member.id)));
  else for (const member of STATE.members) if (idSet.has(String(member.id))) {
    member.custom = { ...(member.custom || {}), user_hidden: true };
  }
  refreshAll();

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${window.API_BASE_URL}/api/members/bulk-delete`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ids, hard: hardMode, ...(hardMode ? {} : { scope: 'user' }) })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      STATE.members = previousMembers;
      refreshAll();
      showToast(data.error || 'Failed to delete selected members.', 'err');
      return;
    }
    if (STATE.previewMemberId && idSet.has(String(STATE.previewMemberId))) {
      STATE.previewMemberId = null;
    }
    STATE.selectedIds.clear();
    saveSelectedIds();
    if (typeof window.safeSaveMembersCache === 'function') {
      window.safeSaveMembersCache(STATE.members);
    } else {
      try { localStorage.setItem('mf_members', JSON.stringify(STATE.members)); } catch {}
    }
    refreshAll();
    showToast(`${hardMode ? 'Permanently deleted' : 'Deleted'} ${(data.deleted ?? ids.length).toLocaleString()} member(s)`);
  } catch (err) {
    STATE.members = previousMembers;
    refreshAll();
    console.error('Bulk delete failed:', err);
    showToast(err.message || 'Network error while deleting members.', 'err');
  } finally {
    if (delBtn) delBtn.disabled = false;
    updateSelectedCount();
  }
}

STATE.sortCol = 'name';
STATE.sortDir = 1;

window.sortTable = function(col) {
  if (STATE.sortCol === col) STATE.sortDir *= -1;
  else { STATE.sortCol = col; STATE.sortDir = 1; }
  renderMemberTable(
    document.getElementById('member-table-search').value,
    document.getElementById('filter-group').value
  );
};

function renderMemberTable(filter = '', group = 'all') {
  const body = document.getElementById('members-table-body');
  const panel = document.querySelector('.members-table-panel');
  if (!window.memberDirectoryLoaded && !STATE.members.length) {
    memberViewRows = [];
    panel?.classList.remove('is-virtualized');
    body.setAttribute('aria-busy', 'true');
    body.innerHTML = Array.from({ length: 6 }, () => `<tr class="skeleton-row" aria-hidden="true">
      <td><span class="skeleton skeleton-dot"></span></td>
      <td><span class="skeleton skeleton-line skeleton-name"></span></td>
      <td><span class="skeleton skeleton-line"></span></td>
      <td><span class="skeleton skeleton-line skeleton-short"></span></td>
      <td><span class="skeleton skeleton-line skeleton-short"></span></td>
      <td><span class="skeleton skeleton-line skeleton-short"></span></td>
      <td><span class="skeleton skeleton-pill"></span></td>
      <td><span class="skeleton skeleton-line skeleton-short"></span></td>
    </tr>`).join('');
    return;
  }
  body.removeAttribute('aria-busy');
  const showDeleted = document.getElementById('filter-deleted')?.checked || false;
  const q = filter.toLowerCase();
  const list = STATE.members.filter(m => {
    if (m.is_deleted && !showDeleted) return false;
    if (showDeleted && !m.is_deleted) return false;
    if (!showDeleted && m.custom?.user_hidden) return false;
    const match = !q ||
      (m.name || '').toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      (m.college || '').toLowerCase().includes(q) ||
      (m.phone || '').toLowerCase().includes(q) ||
      (m.group || '').toLowerCase().includes(q);
    return match && (group === 'all' || m.group === group);
  });
  const col = STATE.sortCol || 'name';
  const dir = STATE.sortDir || 1;
  list.sort((a, b) => {
    const av = (a[col] || '').toLowerCase();
    const bv = (b[col] || '').toLowerCase();
    return av < bv ? -dir : av > bv ? dir : 0;
  });
  ['name', 'email', 'college', 'group'].forEach(c => {
    const el = document.getElementById('sort-' + c);
    if (!el) return;
    el.textContent = c === col ? String.fromCharCode(dir === 1 ? 8593 : 8595) : String.fromCharCode(8597);
    el.style.opacity = c === col ? '1' : '0.4';
  });

  updateMemberCounts();
  const viewKey = JSON.stringify([q, group, showDeleted, col, dir]);
  if (viewKey !== memberViewKey && panel) panel.scrollTop = 0;
  memberViewKey = viewKey;
  memberViewRows = list;
  if (!list.length) {
    panel?.classList.remove('is-virtualized');
    const activeTotal = STATE.members.filter(m => !m.is_deleted && !m.custom?.user_hidden).length;
    if (activeTotal === 0 && !showDeleted) {
      body.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text2);padding:4rem 2rem">
        <div style="font-size:2rem;margin-bottom:1rem;color:var(--text3);opacity:0.6"><i class="fa-solid fa-users-slash"></i></div>
        <h4 style="margin:0 0 0.4rem 0;color:var(--text);font-weight:600">No members in directory yet</h4>
        <p style="margin:0;font-size:0.8rem;color:var(--text2);opacity:0.8">Get started by clicking the "Add Member" button to add manually or upload a CSV file.</p>
      </td></tr>`;
    } else {
      body.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text2);padding:4rem 2rem">
        <div style="font-size:2rem;margin-bottom:1rem;color:var(--text3);opacity:0.6"><i class="fa-solid fa-magnifying-glass"></i></div>
        <h4 style="margin:0;color:var(--text);font-weight:600">No matching members found</h4>
        <p style="margin:0;font-size:0.8rem;color:var(--text2);opacity:0.8;margin-top:0.3rem">Try adjusting your search query or group filter selection.</p>
      </td></tr>`;
    }
    updateSelectedCount();
    return;
  }
  const virtualized = list.length > MEMBER_VIRTUAL_THRESHOLD;
  panel?.classList.toggle('is-virtualized', virtualized);
  if (panel && !virtualized) panel.style.removeProperty('--member-row-step');
  renderMemberRows(virtualized ? getMemberWindow(panel) : list);
  updateSelectedCount();
}

function scheduleMemberVirtualRender() {
  if (memberRenderFrame || memberViewRows.length <= MEMBER_VIRTUAL_THRESHOLD) return;
  memberRenderFrame = requestAnimationFrame(() => {
    memberRenderFrame = 0;
    const panel = document.querySelector('.members-table-panel');
    if (panel?.classList.contains('is-virtualized')) renderMemberRows(getMemberWindow(panel));
  });
}

function getMemberWindow(panel) {
  if (!panel || memberViewRows.length <= MEMBER_VIRTUAL_THRESHOLD) return memberViewRows;
  const width = panel.clientWidth;
  const baseStep = width >= 900 ? 64 : width >= 540 ? 128 : 180;
  const step = Math.max(1, Math.min(baseStep, MEMBER_MAX_VIRTUAL_HEIGHT / memberViewRows.length));
  panel.style.setProperty('--member-row-step', `${step}px`);
  const headerHeight = panel.querySelector('thead')?.getBoundingClientRect().height || 0;
  const overscan = 6;
  const firstVisible = Math.floor(Math.max(0, panel.scrollTop - headerHeight) / step);
  const start = Math.max(0, firstVisible - overscan);
  const visibleCount = Math.ceil(Math.max(panel.clientHeight, step) / step) + overscan * 2;
  const end = Math.min(memberViewRows.length, start + visibleCount);
  return [
    ...(start ? [{ virtualSpacer: Math.ceil(start * step) }] : []),
    ...memberViewRows.slice(start, end),
    ...(end < memberViewRows.length ? [{ virtualSpacer: Math.ceil((memberViewRows.length - end) * step) }] : [])
  ];
}

function renderMemberRows(rows) {
  const body = document.getElementById('members-table-body');
  body.innerHTML = rows.map(member => {
    if (member.virtualSpacer !== undefined) {
      return `<tr class="member-virtual-spacer" aria-hidden="true"><td colspan="8" style="height:${member.virtualSpacer}px"></td></tr>`;
    }
    const m = member;
    const isUnsubscribed = m.custom && m.custom.unsubscribed === true;
    const isBounced = m.custom && m.custom.bounced === true;
    return `<tr class="member-virtual-row">
      <td><input type="checkbox" aria-label="Select member" class="row-cb" data-id="${esc(String(m.id))}"></td>
      <td><div class="td-avatar">
        <div class="member-avatar" style="background:${avatarColor(m.name)};width:28px;height:28px;font-size:0.68rem">${esc(initials(m.name))}</div>
        <span>${esc(m.name)}</span>
      </div></td>
      <td style="color:var(--text2)">${window.contactEmailMarkup(m.email)}</td>
      <td style="color:var(--text2)">${esc(m.college || String.fromCharCode(8212))}</td>
      <td style="color:var(--text2)">${window.contactPhoneMarkup(m.phone)}</td>
      <td>${m.group ? `<span class="group-pill" style="background:${avatarColor(m.group)}22;color:${avatarColor(m.group)}">${esc(m.group)}</span>` : ''}</td>
      <td>${isBounced
        ? `<span class="status-pill unsubscribed" title="Suppressed after repeated delivery failures"><i class="fa-solid fa-triangle-exclamation"></i> Bounced</span>`
        : `<span data-action="toggleMemberSubscription" style="cursor:pointer;user-select:none" class="status-pill ${isUnsubscribed ? 'unsubscribed' : 'subscribed'}">
        <i class="fa-solid ${isUnsubscribed ? 'fa-user-slash' : 'fa-check-circle'}"></i>
        ${isUnsubscribed ? 'Unsubscribed' : 'Subscribed'}
      </span>`}</td>
      <td><div class="td-actions">
        ${m.is_deleted ? `
          <button type="button" class="tbl-btn edit" data-action="restoreMember" title="Restore Member"><i class="fa-solid fa-arrow-rotate-left"></i></button>
          <button type="button" class="tbl-btn del" data-action="adminDeleteMemberPermanent" title="Delete Permanently"><i class="fa-solid fa-trash-can" style="color:var(--red)"></i></button>
        ` : `
          <button type="button" class="tbl-btn edit" data-action="editMember" title="Edit"><i class="fa-solid fa-pen"></i></button>
          <button type="button" class="tbl-btn del" data-action="deleteMember" title="Delete"><i class="fa-solid fa-trash"></i></button>
        `}
      </div></td>
    </tr>`;
  }).join('');
  for (const cb of body.querySelectorAll('.row-cb')) cb.checked = STATE.selectedIds.has(String(cb.dataset.id));
}

window.editMember = function(id) {
  const m = STATE.members.find(x => x.id === id);
  if (!m) return;
  document.getElementById('m-edit-id').value = id;
  document.getElementById('m-name').value = m.name;
  document.getElementById('m-email').value = m.email;
  document.getElementById('m-college').value = m.college || '';
  document.getElementById('m-phone').value = m.phone || '';
  document.getElementById('m-group').value = m.group || 'General';
  document.getElementById('m-birthday').value = m.custom?.birthday || '';
  const reservedKeys = new Set(['birthday','created_by_name','consent','consent_at','signup','created_by', 'unsubscribed', 'settings', 'role', 'owner']);
  const keys = m.custom ? Object.keys(m.custom).filter(k => !reservedKeys.has(k)) : [];
  document.getElementById('m-custom-key').value = keys[0] || '';
  document.getElementById('m-custom-val').value = m.custom && keys[0] ? m.custom[keys[0]] : '';
  
  document.getElementById('modal-member-title').innerHTML = '<i class="fa-solid fa-pen" style="color:var(--accent2);margin-right:0.4rem"></i> Edit Member';
  document.getElementById('btn-save-member').innerHTML = '<i class="fa-solid fa-save"></i> Save Changes';
  
  document.getElementById('modal-member').classList.add('open');
};

window.deleteMember = async function(id) {
  if (!(await window.mpConfirm({ title: 'Remove this member?', message: 'This member will be removed from your list.', confirmText: 'Remove member', danger: true }))) return;
  const before = STATE.members;
  const previousIndex = before.findIndex(member => String(member.id) === String(id));
  const removed = before.find(member => String(member.id) === String(id));
  if (!removed) return;
  STATE.members = before.filter(m => String(m.id) !== String(id));
  refreshAll();
  if (!await deleteMemberFromDatabase(id, false, 'user')) { STATE.members = before; refreshAll(); return; }
  if (STATE.previewMemberId === id) STATE.previewMemberId = null;
  save(); refreshAll();
  showToast('Member removed from your list', 'ok', {
    label: 'Undo',
    onClick: async () => {
      const restoredCopy = { ...removed, custom: { ...(removed.custom || {}), user_hidden: false } };
      const result = await workspaceRequest('/api/members?table=users', [restoredCopy]);
      const restored = result.data?.[0] || restoredCopy;
      const existingIndex = STATE.members.findIndex(member => String(member.id) === String(id));
      if (existingIndex >= 0) STATE.members[existingIndex] = restored;
      else STATE.members.splice(Math.min(previousIndex, STATE.members.length), 0, restored);
      if (typeof window.safeSaveMembersCache === 'function') window.safeSaveMembersCache(STATE.members);
      else save();
      refreshAll();
      showToast('Member restored');
    }
  });
};

window.restoreMember = async function(id) {
  const m = STATE.members.find(x => x.id === id);
  if (!m) return;
  try {
    const table = getSupabaseTableName();
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}&preference=true`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify([m])
    });
    const result = await response.json();
    if (result.success) {
      m.is_deleted = false;
      showToast('Member restored');
      save(); refreshAll();
    } else {
      showToast('Failed to restore member', 'err');
    }
  } catch(e) {
    console.error('Error restoring member:', e);
  }
};

window.toggleMemberSubscription = async function(id) {
  const m = STATE.members.find(x => x.id === id);
  if (!m) return;
  
  const wasUnsubscribed = m.custom && m.custom.unsubscribed === true;
  const targetUnsubscribed = !wasUnsubscribed;
  
  // Optimistically set the state
  if (!m.custom) m.custom = {};
  if (targetUnsubscribed) {
    m.custom.unsubscribed = true;
  } else {
    delete m.custom.unsubscribed;
  }
  
  renderMemberTable(
    document.getElementById('member-table-search')?.value || '',
    document.getElementById('filter-group')?.value || 'all'
  );
  
  try {
    const table = getSupabaseTableName();
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}&preference=true`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify([m])
    });
    
    const result = await response.json();
    if (result.success) {
      showToast(targetUnsubscribed ? 'Member unsubscribed' : 'Member resubscribed');
      save();
      updateMemberCounts();
    } else {
      throw new Error(result.error || 'Server error');
    }
  } catch (err) {
    console.error('Failed to toggle subscription:', err);
    showToast('Failed to update subscription: ' + err.message, 'err');
    
    // Revert state on error
    if (!m.custom) m.custom = {};
    if (wasUnsubscribed) {
      m.custom.unsubscribed = true;
    } else {
      delete m.custom.unsubscribed;
    }
    renderMemberTable(
      document.getElementById('member-table-search')?.value || '',
      document.getElementById('filter-group')?.value || 'all'
    );
  }
};

window.adminDeleteMemberPermanent = async function(id) {
  if (!(await window.mpConfirm({ title: 'Permanently delete member?', message: 'This action cannot be undone.', confirmText: 'Delete permanently', danger: true }))) return;
  const before = STATE.members;
  STATE.members = before.filter(m => String(m.id) !== String(id));
  refreshAll();
  if (!await deleteMemberFromDatabase(id, true)) { STATE.members = before; refreshAll(); return; }
  if (STATE.previewMemberId === id) STATE.previewMemberId = null;
  save(); refreshAll(); showToast('Member permanently deleted');
};

function cancelEdit() {
  document.getElementById('modal-member').classList.remove('open');
  clearMemberForm();
}

function clearMemberForm() {
  clearFormErrors(document.querySelector('#modal-member .modal-box'));
  ['m-name', 'm-email', 'm-college', 'm-phone', 'm-birthday', 'm-group', 'm-custom-key', 'm-custom-val'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
}

async function saveMember() {
  const nameField = document.getElementById('m-name');
  const emailField = document.getElementById('m-email');
  const formBox = document.querySelector('#modal-member .modal-box');
  clearFormErrors(formBox);
  const name    = nameField.value.trim();
  const email   = emailField.value.trim();
  const college = document.getElementById('m-college').value.trim();
  const phone   = document.getElementById('m-phone').value.trim();
  const group   = document.getElementById('m-group').value.trim() || 'General';
  const cKey    = document.getElementById('m-custom-key').value.trim();
  const cVal    = document.getElementById('m-custom-val').value.trim();
  const editId  = document.getElementById('m-edit-id').value;

  if (!name) {
    setFieldError(nameField, 'Enter the member’s name.');
    showFormError(formBox, 'A member name is required.');
    nameField.focus();
    return;
  }
  if (name.length > 120) {
    setFieldError(nameField, 'Use 120 characters or fewer.');
    showFormError(formBox, 'The member name is too long.');
    nameField.focus();
    return;
  }
  if (!email || email.length > 254 || !isValidEmail(email)) {
    setFieldError(emailField, email.length > 254 ? 'Use 254 characters or fewer.' : 'Enter a valid email address.');
    showFormError(formBox, 'Check the email address and try again.');
    emailField.focus();
    return;
  }

  const existingMember = editId ? STATE.members.find(m => String(m.id) === String(editId)) : null;
  const createdBy = (existingMember && existingMember.custom && existingMember.custom.created_by && existingMember.custom.created_by.toLowerCase() !== 'unknown')
    ? existingMember.custom.created_by
    : (window.getCurrentUserEmail ? window.getCurrentUserEmail().toLowerCase() : '');
  const createdByName = (existingMember && existingMember.custom && existingMember.custom.created_by_name)
    ? existingMember.custom.created_by_name
    : (window.getCurrentUserName ? window.getCurrentUserName() : '');
  
  const custom = {birthday:document.getElementById('m-birthday').value};
  if (existingMember && existingMember.custom && existingMember.custom.unsubscribed) {
    custom.unsubscribed = true;
  }
  if (createdBy) custom.created_by = createdBy;
  if (createdByName) custom.created_by_name = createdByName;
  if (cKey) {
    custom[cKey] = cVal;
  }

  if (!editId && STATE.members.find(m => m.email.toLowerCase() === email.toLowerCase() && !m.is_deleted && !m.custom?.user_hidden)) {
    setFieldError(emailField, 'This address is already in the active directory.');
    showFormError(formBox, 'Use a different email address for this member.');
    emailField.focus();
    showToast('A member with this email already exists', 'warn');
    return;
  }

  // Omit id for brand-new members so the server assigns a canonical mp_ ID.
  const member = editId
    ? { id: editId, name, email, college, phone, group, custom }
    : { name, email, college, phone, group, custom };

  const previousMembers = STATE.members.slice();
  const optimisticId = editId || `pending_${Date.now()}`;
  const optimisticMember = { ...existingMember, ...member, id: optimisticId, custom, is_deleted: false };
  const existingIndex = STATE.members.findIndex(m => String(m.id) === String(editId) || m.email?.toLowerCase() === email.toLowerCase());
  if (existingIndex >= 0) STATE.members[existingIndex] = optimisticMember;
  else STATE.members.push(optimisticMember);
  refreshAll();
  const saveButton = document.getElementById('btn-save-member');
  const saveButtonLabel = saveButton.innerHTML;
  saveButton.disabled = true;
  saveButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Saving…';
  try {
    const table = getSupabaseTableName();
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify([member])
    });
    const result = await response.json();
    if (!response.ok || !result.success || !Array.isArray(result.data) || !result.data[0]) {
      STATE.members = previousMembers;
      refreshAll();
      showFormError(formBox, result.error || 'Could not save the member. Review the details and retry.');
      showToast(result.error || 'Could not save member.', 'err');
      return;
    }
    const saved = result.data[0];
    const idx = STATE.members.findIndex(m => String(m.id) === String(optimisticId));
    if (idx > -1) STATE.members[idx] = saved;
    else {
      const match = STATE.members.findIndex(m => m.email?.toLowerCase() === saved.email?.toLowerCase());
      if (match > -1) STATE.members[match] = saved;
      else STATE.members.push(saved);
    }
    if (editId) {
      showToast('Member updated!');
      cancelEdit();
    } else {
      showToast('Member added!');
      if (typeof window.completeSetupStep === 'function') window.completeSetupStep('members');
    }
  } catch (e) {
    STATE.members = previousMembers;
    refreshAll();
    showFormError(formBox, e.message || 'Network error saving this member. Retry when the connection returns.');
    console.error('Error saving member:', e);
    showToast('Network error saving member.', 'err');
    return;
  } finally {
    saveButton.disabled = false;
    saveButton.innerHTML = saveButtonLabel;
  }

  if (group && !STATE.groups.includes(group)) {
    STATE.groups.push(group);
    renderGroups();
  }

  clearMemberForm();
  if (typeof window.safeSaveMembersCache === 'function') {
    window.safeSaveMembersCache(STATE.members);
  } else {
    try { localStorage.setItem('mf_members', JSON.stringify(STATE.members)); } catch {}
  }
  try { localStorage.setItem('mf_groups', JSON.stringify(STATE.groups)); } catch {}
  refreshAll();
}

function exportCSV() {
  const activeMembers = STATE.members.filter(m => !m.is_deleted && !m.custom?.user_hidden);
  if (!activeMembers.length) { showToast('No active members to export', 'warn'); return; }
  const rows = [['name', 'email', 'college', 'phone', 'group', 'custom_key', 'custom_val'],
    ...activeMembers.map(m => {
      const keys = Object.keys(m.custom || {}).filter(key => !['created_by', 'created_by_name', 'user_hidden', 'unsubscribed', 'consent', 'settings'].includes(key));
      const cKey = keys[0] || '';
      const cVal = m.custom && keys[0] ? m.custom[keys[0]] : '';
      return [m.name, m.email, m.college || '', m.phone || '', m.group || '', cKey, cVal];
    })
  ];
  downloadCsv(rows, `mailpilot_members_${Date.now()}.csv`);
}

function renderGroups() {
  const wrap = document.getElementById('group-list-display');
  const sel  = document.getElementById('filter-group');
  const colors = ['#1f6feb', '#238636', '#d29922', '#a371f7', '#da3633', '#39c5cf'];

  wrap.innerHTML = STATE.groups.map((g, i) => `
    <div class="group-tag-item" style="background:${colors[i % colors.length]}22;color:${colors[i % colors.length]};border-color:${colors[i % colors.length]}44">
      ${esc(g)}
      ${g !== 'General' ? `<button type="button" class="del-g" data-remove-group="${esc(g)}" aria-label="Remove ${esc(g)}">✕</button>` : ''}
    </div>`).join('');

  const gOpts = `<option value="all">All Groups</option>${STATE.groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}`;
  const current = sel.value;
  sel.innerHTML = gOpts;
  if (STATE.groups.includes(current)) sel.value = current;
}

window.deleteGroup = function(g) {
  STATE.groups = STATE.groups.filter(x => x !== g);
  save(); renderGroups();
};

function splitCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCSV(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = splitCSVLine(lines[0]).map(h => h.trim());
  const standardFields = ['name', 'full name', 'fullname', 'email', 'email address', 'college', 'organization', 'org', 'company', 'phone', 'phone number', 'mobile', 'group', 'tag', 'category', 'birthday', 'birth date', 'birth_date', 'birthdate', 'dob'];

  return lines.slice(1).map(line => {
    const vals = splitCSVLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = (vals[i] || '').trim(); });

    const nameKey = headers.find(h => ['name', 'full name', 'fullname'].includes(h.toLowerCase()));
    const emailKey = headers.find(h => ['email', 'email address'].includes(h.toLowerCase()));
    const collegeKey = headers.find(h => ['college', 'organization', 'org', 'company'].includes(h.toLowerCase()));
    const phoneKey = headers.find(h => ['phone', 'phone number', 'mobile'].includes(h.toLowerCase()));
    const groupKey = headers.find(h => ['group', 'tag', 'category'].includes(h.toLowerCase()));
    const birthdayKey = headers.find(h => ['birthday', 'birth date', 'birth_date', 'birthdate', 'dob'].includes(h.toLowerCase()));

    const custom = {};
    if (birthdayKey && obj[birthdayKey]) custom.birthday = obj[birthdayKey];
    headers.forEach(h => {
      if (!standardFields.includes(h.toLowerCase())) custom[h] = obj[h];
    });
    const userEmail = window.getCurrentUserEmail ? window.getCurrentUserEmail() : '';
    const userName = window.getCurrentUserName ? window.getCurrentUserName() : '';
    if (userEmail) custom.created_by = userEmail.toLowerCase();
    if (userName) custom.created_by_name = userName;

    return {
      name:    nameKey ? obj[nameKey] : '',
      email:   emailKey ? obj[emailKey] : '',
      college: collegeKey ? obj[collegeKey] : '',
      phone:   phoneKey ? obj[phoneKey] : '',
      group:   (groupKey && obj[groupKey]) ? obj[groupKey] : 'General',
      custom,
    };
  }).filter(m => m.name && m.email);
}

function renderParsedPreview(data, label, confirmBtn, infoEl, tableEl, previewWrap) {
  const existing = new Set(STATE.members.filter(m => !m.is_deleted && !m.custom?.user_hidden).map(m => String(m.email || '').trim().toLowerCase()));
  const seen = new Set();
  const valid = [];
  let dupCount = 0;
  let invalidCount = 0;
  for (const m of data) {
    const email = String(m.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) { invalidCount++; continue; }
    if (existing.has(email) || seen.has(email)) { dupCount++; continue; }
    seen.add(email);
    valid.push({ ...m, email });
  }
  STATE.pendingCSVData = valid;
  if (infoEl) {
    const parts = [`${valid.length} ready to import`];
    if (dupCount) parts.push(`${dupCount} duplicate${dupCount === 1 ? '' : 's'} skipped`);
    if (invalidCount) parts.push(`${invalidCount} invalid skipped`);
    infoEl.textContent = `${label}: ${parts.join(' · ')}`;
  }
  if (tableEl && valid.length) {
    tableEl.querySelector('thead').innerHTML = '<tr><th>Name</th><th>Email</th><th>College</th><th>Phone</th><th>Group</th></tr>';
    tableEl.querySelector('tbody').innerHTML = valid.slice(0, 5).map(m => `
      <tr>
        <td style="padding:0.3rem 0.6rem">${esc(m.name)}</td>
        <td style="padding:0.3rem 0.6rem;color:var(--text2)">${window.contactEmailMarkup(m.email)}</td>
        <td style="padding:0.3rem 0.6rem;color:var(--text2)">${esc(m.college)}</td>
        <td style="padding:0.3rem 0.6rem;color:var(--text2)">${window.contactPhoneMarkup(m.phone)}</td>
        <td style="padding:0.3rem 0.6rem">${esc(m.group)}</td>
      </tr>`).join('') + (valid.length > 5 ? `<tr><td colspan="5" style="padding:0.3rem 0.6rem;color:var(--text2);font-size:0.72rem">...and ${valid.length - 5} more</td></tr>` : '');
  } else if (tableEl) {
    tableEl.querySelector('thead').innerHTML = '';
    tableEl.querySelector('tbody').innerHTML = '';
  }
  if (previewWrap) previewWrap.style.display = 'block';
  if (confirmBtn) confirmBtn.disabled = valid.length === 0;
  if (valid.length === 0) showToast(`No new valid members found in ${label}`, 'err');
}

function handleCSVFile(file, previewEl, confirmBtn, infoEl, tableEl, previewWrap) {
  const isExcel = /\.(xlsx|xls)$/i.test(file.name);
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      let csvText = '';
      if (isExcel) {
        const loader = typeof window.ensureXlsxLoaded === 'function' ? window.ensureXlsxLoaded : () => Promise.resolve(typeof XLSX !== 'undefined');
        const ok = await loader();
        if (!ok) {
          showToast('Excel parser unavailable — please upload a .csv file.', 'err');
          return;
        }
        const wb = XLSX.read(e.target.result, { type: 'array' });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        csvText = XLSX.utils.sheet_to_csv(firstSheet);
      } else {
        csvText = e.target.result;
      }
      renderParsedPreview(parseCSV(csvText), isExcel ? 'Excel sheet' : 'CSV', confirmBtn, infoEl, tableEl, previewWrap);
    } catch {
      showToast('Could not read file. Try downloading the Sample CSV/Excel template.', 'err');
    }
  };
  if (isExcel) reader.readAsArrayBuffer(file);
  else reader.readAsText(file);
}

async function importMembers(data) {
  const button = document.getElementById('modal-csv-confirm');
  button.disabled = true;
  try {
    const { data: saved } = await workspaceRequest('/api/members', data);
    const byEmail = new Map(STATE.members.map(m => [m.email.toLowerCase(), m]));
    const groups = new Set(STATE.groups);
    for (const member of saved) {
      byEmail.set(member.email.toLowerCase(), member);
      groups.add(member.group);
    }
    STATE.members = [...byEmail.values()];
    STATE.groups = [...groups];
    STATE.pendingCSVData = [];
    save();
    refreshAll();
    document.getElementById('modal-csv').classList.remove('open');
    showToast(`Imported ${saved.length} members`);
    window.completeSetupStep?.('members');
  } catch (error) {
    showToast(error.message || 'Could not import members.', 'err');
  } finally {
    button.disabled = !STATE.pendingCSVData.length;
  }
}
