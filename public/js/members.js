/* ══════════════════════════════════════════════════════════
   MAILPILOT — Members Javascript Module
   ══════════════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {
  initMembers();
});

function initMembers() {
  refreshAll();
  
  // Event listeners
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

  document.getElementById('member-table-search').addEventListener('input', function() {
    renderMemberTable(this.value, document.getElementById('filter-group').value);
  });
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
    if (!confirm(`Remove all ${active.length.toLocaleString()} members from your list?`)) return;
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
    if (!confirm(`Remove ${toRemove.length} invalid/duplicate member(s) from your list?`)) return;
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
    const csv = SAMPLE_ROWS.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = 'mailpilot-sample-members.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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
    document.getElementById('modal-csv').classList.remove('open');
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
      .filter(m => (showDeleted ? !!m.is_deleted : !m.is_deleted))
      .map(m => String(m.id))
  );
  STATE.selectedIds = new Set([...STATE.selectedIds].map(String).filter(id => eligibleIds.has(id)));
  saveSelectedIds();
  const all = document.getElementById('select-all-cb');
  all.checked = rows.length > 0 && rows.every(cb => cb.checked);
  all.indeterminate = !all.checked && rows.some(cb => cb.checked);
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
  if (!confirm(msg)) return;

  const delBtn = document.getElementById('btn-delete-selected');
  if (delBtn) { delBtn.disabled = true; delBtn.textContent = 'Deleting…'; }

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${window.API_BASE_URL}/api/members/bulk-delete`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ids, hard: hardMode, ...(hardMode ? {} : { scope: 'user' }) })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      showToast(data.error || 'Failed to delete selected members.', 'err');
      return;
    }
    const idSet = new Set(ids);
    if (hardMode) {
      STATE.members = STATE.members.filter(m => !idSet.has(String(m.id)));
    } else {
      for (const m of STATE.members) {
        if (idSet.has(String(m.id))) {
          m.custom = { ...(m.custom || {}), user_hidden: true };
        }
      }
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
  const showDeleted = document.getElementById('filter-deleted')?.checked || false;

  let list = STATE.members.filter(m => {
    if (m.is_deleted && !showDeleted) return false;
    if (showDeleted && !m.is_deleted) return false;
    if (!showDeleted && m.custom?.user_hidden) return false;

    const q = filter.toLowerCase();
    const match = !q || 
      (m.name || '').toLowerCase().includes(q) || 
      (m.email || '').toLowerCase().includes(q) || 
      (m.college || '').toLowerCase().includes(q) || 
      (m.phone || '').toLowerCase().includes(q) || 
      (m.group || '').toLowerCase().includes(q);
    const grpMatch = group === 'all' || m.group === group;
    return match && grpMatch;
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
    el.textContent = c === col ? (dir === 1 ? '↑' : '↓') : '↕';
    el.style.opacity = c === col ? '1' : '0.4';
  });

  updateMemberCounts();
  if (!list.length) {
    const activeTotal = STATE.members.filter(m => !m.is_deleted).length;
    if (activeTotal === 0 && !showDeleted) {
      body.innerHTML = `<tr>
        <td colspan="8" style="text-align:center;color:var(--text2);padding:4rem 2rem">
          <div style="font-size:2rem;margin-bottom:1rem;color:var(--text3);opacity:0.6"><i class="fa-solid fa-users-slash"></i></div>
          <h4 style="margin:0 0 0.4rem 0;color:var(--text);font-weight:600">No members in directory yet</h4>
          <p style="margin:0;font-size:0.8rem;color:var(--text2);opacity:0.8">Get started by clicking the "Add Member" button to add manually or upload a CSV file.</p>
        </td>
      </tr>`;
    } else {
      body.innerHTML = `<tr>
        <td colspan="8" style="text-align:center;color:var(--text2);padding:4rem 2rem">
          <div style="font-size:2rem;margin-bottom:1rem;color:var(--text3);opacity:0.6"><i class="fa-solid fa-magnifying-glass"></i></div>
          <h4 style="margin:0;color:var(--text);font-weight:600">No matching members found</h4>
          <p style="margin:0;font-size:0.8rem;color:var(--text2);opacity:0.8;margin-top:0.3rem">Try adjusting your search query or group filter selection.</p>
        </td>
      </tr>`;
    }
    document.getElementById("select-all-cb").checked = false;
    updateSelectedCount();
    return;
  }
  body.innerHTML = list.map(m => {
    const isUnsubscribed = m.custom && m.custom.unsubscribed === true;
    return `
    <tr>
      <td><input type="checkbox" aria-label="Select member" class="row-cb" data-id="${esc(String(m.id))}"></td>
      <td><div class="td-avatar">
        <div class="member-avatar" style="background:${avatarColor(m.name)};width:28px;height:28px;font-size:0.68rem">${initials(m.name)}</div>
        <span>${esc(m.name)}</span>
      </div></td>
      <td style="color:var(--text2)">${esc(m.email)}</td>
      <td style="color:var(--text2)">${esc(m.college || '—')}</td>
      <td style="color:var(--text2)">${esc(m.phone || '—')}</td>
      <td>${m.group ? `<span class="group-pill" style="background:${avatarColor(m.group)}22;color:${avatarColor(m.group)}">${esc(m.group)}</span>` : ''}</td>
      <td>
        <span onclick="toggleMemberSubscription('${m.id}')" style="cursor:pointer;user-select:none" class="status-pill ${isUnsubscribed ? 'unsubscribed' : 'subscribed'}">
          <i class="fa-solid ${isUnsubscribed ? 'fa-user-slash' : 'fa-check-circle'}"></i>
          ${isUnsubscribed ? 'Unsubscribed' : 'Subscribed'}
        </span>
      </td>
      <td><div class="td-actions">
        ${m.is_deleted ? `
          <button class="tbl-btn edit" onclick="restoreMember('${m.id}')" title="Restore Member"><i class="fa-solid fa-arrow-rotate-left"></i></button>
          <button class="tbl-btn del" onclick="adminDeleteMemberPermanent('${m.id}')" title="Delete Permanently"><i class="fa-solid fa-trash-can" style="color:var(--red)"></i></button>
        ` : `
          <button class="tbl-btn edit" onclick="editMember('${m.id}')" title="Edit"><i class="fa-solid fa-pen"></i></button>
          <button class="tbl-btn del" onclick="deleteMember('${m.id}')" title="Delete"><i class="fa-solid fa-trash"></i></button>
        `}
      </div></td>
    </tr>`;
  }).join('');
  for (const cb of body.querySelectorAll('.row-cb')) cb.checked = STATE.selectedIds.has(String(cb.dataset.id));
  updateSelectedCount();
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

window.deleteMember = function(id) {
  if (!confirm('Remove this member from your list?')) return;
  const m = STATE.members.find(x => String(x.id) === String(id));
  if (m) {
    m.custom = { ...(m.custom || {}), user_hidden: true };
  }
  if (STATE.previewMemberId === id) STATE.previewMemberId = null;
  deleteMemberFromDatabase(id, false, 'user');
  save(); refreshAll(); showToast('Member removed from your list');
};

window.restoreMember = async function(id) {
  const m = STATE.members.find(x => x.id === id);
  if (!m) return;
  m.is_deleted = false;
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

window.adminDeleteMemberPermanent = function(id) {
  if (!confirm('Permanently delete this member? This action cannot be undone.')) return;
  STATE.members = STATE.members.filter(m => m.id !== id);
  if (STATE.previewMemberId === id) STATE.previewMemberId = null;
  deleteMemberFromDatabase(id, true);
  save(); refreshAll(); showToast('Member permanently deleted');
};

function cancelEdit() {
  document.getElementById('modal-member').classList.remove('open');
  clearMemberForm();
}

function clearMemberForm() {
  ['m-name', 'm-email', 'm-college', 'm-phone', 'm-birthday', 'm-group', 'm-custom-key', 'm-custom-val'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
}

async function saveMember() {
  const name    = document.getElementById('m-name').value.trim();
  const email   = document.getElementById('m-email').value.trim();
  const college = document.getElementById('m-college').value.trim();
  const phone   = document.getElementById('m-phone').value.trim();
  const group   = document.getElementById('m-group').value.trim() || 'General';
  const cKey    = document.getElementById('m-custom-key').value.trim();
  const cVal    = document.getElementById('m-custom-val').value.trim();
  const editId  = document.getElementById('m-edit-id').value;

  if (!name || !email) { showToast('Name and Email are required', 'warn'); return; }
  if (!isValidEmail(email)) { showToast('Invalid email address format', 'warn'); return; }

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

  if (!editId && STATE.members.find(m => m.email.toLowerCase() === email.toLowerCase() && !m.is_deleted)) {
    showToast('A member with this email already exists', 'warn');
    return;
  }

  // Omit id for brand-new members so the server assigns a canonical mp_ ID.
  const member = editId
    ? { id: editId, name, email, college, phone, group, custom }
    : { name, email, college, phone, group, custom };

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
      showToast(result.error || 'Could not save member.', 'err');
      return;
    }
    const saved = result.data[0];
    if (editId) {
      const idx = STATE.members.findIndex(m => m.id === editId);
      if (idx > -1) STATE.members[idx] = saved;
      showToast('Member updated!');
      cancelEdit();
    } else {
      const idx = STATE.members.findIndex(m => m.id === saved.id || m.email.toLowerCase() === saved.email.toLowerCase());
      if (idx > -1) STATE.members[idx] = saved;
      else STATE.members.push(saved);
      showToast('Member added!');
      if (typeof window.completeSetupStep === 'function') window.completeSetupStep('members');
    }
  } catch (e) {
    console.error('Error saving member:', e);
    showToast('Network error saving member.', 'err');
    return;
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
  const activeMembers = STATE.members.filter(m => !m.is_deleted);
  if (!activeMembers.length) { showToast('No active members to export', 'warn'); return; }
  const rows = [['name', 'email', 'college', 'phone', 'group', 'custom_key', 'custom_val'],
    ...activeMembers.map(m => {
      const keys = m.custom ? Object.keys(m.custom) : [];
      const cKey = keys[0] || '';
      const cVal = m.custom && keys[0] ? m.custom[keys[0]] : '';
      return [m.name, m.email, m.college || '', m.phone || '', m.group || '', cKey, cVal];
    })
  ];
  let csvContent = "data:text/csv;charset=utf-8,";
  rows.forEach(r => {
    csvContent += r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(",") + "\r\n";
  });
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `mailpilot_members_${Date.now()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function renderGroups() {
  const wrap = document.getElementById('group-list-display');
  const sel  = document.getElementById('filter-group');
  const colors = ['#1f6feb', '#238636', '#d29922', '#a371f7', '#da3633', '#39c5cf'];

  wrap.innerHTML = STATE.groups.map((g, i) => `
    <div class="group-tag-item" style="background:${colors[i % colors.length]}22;color:${colors[i % colors.length]};border-color:${colors[i % colors.length]}44">
      ${esc(g)}
      ${g !== 'General' ? `<span class="del-g" onclick="deleteGroup('${esc(g)}')">✕</span>` : ''}
    </div>`).join('');

  const gOpts = `<option value="all">All Groups</option>${STATE.groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}`;
  sel.innerHTML = gOpts;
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
  const existing = new Set(STATE.members.filter(m => !m.is_deleted).map(m => String(m.email || '').trim().toLowerCase()));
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
        <td style="padding:0.3rem 0.6rem;color:var(--text2)">${esc(m.email)}</td>
        <td style="padding:0.3rem 0.6rem;color:var(--text2)">${esc(m.college)}</td>
        <td style="padding:0.3rem 0.6rem;color:var(--text2)">${esc(m.phone)}</td>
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

function importMembers(data) {
  let added = 0, skipped = 0;
  data.forEach(m => {
    if (STATE.members.find(x => x.email.toLowerCase() === m.email.toLowerCase())) { skipped++; return; }
    STATE.members.push(m);
    if (m.group && !STATE.groups.includes(m.group)) STATE.groups.push(m.group);
    added++;
  });
  save(); refreshAll();
  showToast(`Imported ${added} members${skipped ? `, skipped ${skipped} duplicates` : ''}`);
  if (added > 0 && typeof window.completeSetupStep === 'function') window.completeSetupStep('members');
}
