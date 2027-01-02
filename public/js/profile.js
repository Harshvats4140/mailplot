/* ══ PROFILE METADATA SYNC ══ */
async function loadUserProfile() {
  const client = initSupabaseClient();
  if (!client) {
    setTimeout(loadUserProfile, 100);
    return;
  }
  try {
    let user = null;
    try {
      const { data } = await client.auth.getUser();
      user = data?.user;
    } catch (e) {
      console.warn('getUser failed, checking session cache:', e);
    }
    
    if (!user) {
      const { data } = await client.auth.getSession();
      user = data?.session?.user;
    }
    
    if (!user) return;

    // Populate profile details
    const name = user.user_metadata?.full_name || '';
    const username = user.user_metadata?.username || '';
    const email = user.email || '';
    const phone = user.user_metadata?.phone || '';
    const country = user.user_metadata?.country || 'IN';
    const timezone = user.user_metadata?.timezone || 'IST';
    const lang = user.user_metadata?.lang || 'en';
    const bio = user.user_metadata?.bio || '';
    const avatarUrl = user.user_metadata?.avatar_url || '';

    // Form inputs
    document.getElementById('f-name').value = name;
    document.getElementById('f-username').value = username;
    document.getElementById('f-email').value = email;
    document.getElementById('f-phone').value = phone;
    document.getElementById('f-country').value = country;
    document.getElementById('f-timezone').value = timezone;
    document.getElementById('f-lang').value = lang;
    document.getElementById('f-bio').value = bio;

    // Hero display
    document.getElementById('hero-name').textContent = name || email.split('@')[0];
    const heroEmail = document.getElementById('hero-email');
    heroEmail.textContent = email;
    heroEmail.href = email ? `mailto:${encodeURIComponent(email)}` : 'mailto:';
    const heroPhone = document.getElementById('hero-phone');
    const heroPhoneWrap = document.getElementById('hero-phone-wrap');
    if (heroPhone && heroPhoneWrap) {
      const dial = phone.replace(/[^\d+]/g, '');
      heroPhone.textContent = phone;
      heroPhone.href = /^\+?\d{5,15}$/.test(dial) ? `tel:${dial}` : 'tel:';
      heroPhoneWrap.hidden = !phone;
    }

    // Initials & Avatars
    const initialsStr = initials(name || email.split('@')[0]);
    
    // Set initials in hero avatar and preview avatar
    const heroInitialsEl = document.getElementById('hero-avatar-initials');
    if (heroInitialsEl) heroInitialsEl.textContent = initialsStr;
    const previewInitialsEl = document.getElementById('avatar-preview-initials');
    if (previewInitialsEl) previewInitialsEl.textContent = initialsStr;

    const heroImgEl = document.getElementById('hero-avatar-img');
    const previewImgEl = document.getElementById('avatar-preview-img');
    const removeBtn = document.getElementById('hero-remove-photo-btn');

    if (avatarUrl) {
      if (heroImgEl) {
        heroImgEl.src = avatarUrl;
        heroImgEl.style.display = 'block';
      }
      if (heroInitialsEl) heroInitialsEl.style.display = 'none';
      
      if (previewImgEl) {
        previewImgEl.src = avatarUrl;
        previewImgEl.style.display = 'block';
      }
      if (previewInitialsEl) previewInitialsEl.style.display = 'none';
      if (removeBtn) removeBtn.style.display = '';
    } else {
      if (heroImgEl) heroImgEl.style.display = 'none';
      if (heroInitialsEl) heroInitialsEl.style.display = 'block';
      if (previewImgEl) previewImgEl.style.display = 'none';
      if (previewInitialsEl) previewInitialsEl.style.display = 'block';
      if (removeBtn) removeBtn.style.display = 'none';
    }

    refreshProfileStats();
    updateCounter();
    document.getElementById('verification-state').textContent = user.email_confirmed_at ? 'Verified' : 'Not confirmed';
    document.getElementById('profile-joined').textContent = user.created_at ? 'Joined ' + new Date(user.created_at).toLocaleDateString() : '';
    document.getElementById('completion-state').textContent = [name,username,email,phone,bio].filter(Boolean).length+' of 5 contact and bio fields completed';
    document.getElementById('compact-toggle').checked = localStorage.getItem('mp_compact')==='true';
    document.getElementById('sidebar-pref-toggle').checked = localStorage.getItem('mf_sidebar_collapsed')==='true';

    // Initialize UI theme states
    const activeTheme = localStorage.getItem('mf_theme') || 'light';
    updateThemeUI(activeTheme);

    // Initialize UI accent dot
    const activeAccent = localStorage.getItem('mp_accent_color') || '';
    document.documentElement.style.setProperty('--accent', activeAccent);
    document.querySelectorAll('.accent-dot').forEach(dot => {
      dot.classList.toggle('active', dot.dataset.accent === activeAccent);
    });

  } catch (err) {
    console.error('loadUserProfile error:', err);
  }
}

/* ══ THEME ══ */
function updateThemeUI(theme) {
  const darkCard = document.getElementById('theme-dark-card');
  const lightCard = document.getElementById('theme-light-card');
  if (darkCard) darkCard.classList.toggle('selected', theme === 'dark');
  if (lightCard) lightCard.classList.toggle('selected', theme === 'light');
}

document.querySelectorAll('.theme-card').forEach(c => {
  c.addEventListener('click', () => {
    const t = c.dataset.themeVal;
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('mf_theme', t);
    updateThemeUI(t);
    // Update toggle icon in topbar
    updateThemeIcon();
    showToast('Theme updated to ' + (t === 'dark' ? 'Dark Mode' : 'Light Mode'));
  });
});

/* ══ AVATAR UPLOAD ══ */
const avatarFileInput = document.getElementById('avatar-file-input');
const heroAvatarImg = document.getElementById('hero-avatar-img');
const heroAvatarInitials = document.getElementById('hero-avatar-initials');
const avatarPreviewImg = document.getElementById('avatar-preview-img');
const avatarPreviewInitials = document.getElementById('avatar-preview-initials');
const avatarFilename = document.getElementById('avatar-filename');
const heroRemoveBtn = document.getElementById('hero-remove-photo-btn');
const dropZone = document.getElementById('drop-zone');

function convertAvatarImageToWebP(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.decoding = 'async';
    const finish = (callback, value) => {
      URL.revokeObjectURL(objectUrl);
      callback(value);
    };
    image.onerror = () => finish(reject, new Error('Could not decode this image. Try a PNG, JPG, WebP, GIF or AVIF photo.'));
    image.onload = () => {
      try {
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
        canvas.height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Image conversion is unavailable in this browser.');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let output = canvas.toDataURL('image/webp', 0.84);
        if (!output.startsWith('data:image/webp;')) {
          context.fillStyle = '#ffffff';
          context.globalCompositeOperation = 'destination-over';
          context.fillRect(0, 0, canvas.width, canvas.height);
          output = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (output.length > 700000) throw new Error('The converted photo is still too large. Try a smaller image.');
        finish(resolve, output);
      } catch (error) {
        finish(reject, error);
      }
    };
    image.src = objectUrl;
  });
}
window.convertAvatarImageToWebP = convertAvatarImageToWebP;

async function applyAvatar(file) {
  if (!file || !/^image\/(?:jpeg|png|webp|gif|avif)$/i.test(file.type)) { showToast('Please upload a PNG, JPG, WebP, GIF or AVIF photo.', 'err'); return; }
  if (file.size > 5 * 1024 * 1024) { showToast('Image too large (max 5MB)', 'err'); return; }
  try {
    const src = await convertAvatarImageToWebP(file);
    if (heroAvatarImg) { heroAvatarImg.src = src; heroAvatarImg.style.display = 'block'; }
    if (heroAvatarInitials) heroAvatarInitials.style.display = 'none';
    if (avatarPreviewImg) { avatarPreviewImg.src = src; avatarPreviewImg.style.display = 'block'; }
    if (avatarPreviewInitials) avatarPreviewInitials.style.display = 'none';
    if (avatarFilename) avatarFilename.textContent = file.name;
    if (heroRemoveBtn) heroRemoveBtn.style.display = '';
    
    const client = initSupabaseClient();
    if (client) {
      try {
        const { error } = await client.auth.updateUser({
          data: { avatar_url: src }
        });
        if (error) throw error;
        showToast('Avatar updated successfully');
        const { data: { session } } = await client.auth.getSession();
        if (session?.user) updateSidebarUser(session.user);
      } catch (err) {
        console.warn('updateUser avatar error, fallback to offline local storage:', err);
        try {
          const { data: { session } } = await client.auth.getSession();
          if (session && session.user) {
            let userCopy = JSON.parse(JSON.stringify(session.user));
            userCopy.user_metadata = {
              ...userCopy.user_metadata,
              avatar_url: src
            };
            const storageKey = `sb-${SUPABASE_URL.split('://')[1].split('.')[0]}-auth-token`;
            const cachedSessionStr = localStorage.getItem(storageKey);
            if (cachedSessionStr) {
              const cachedSession = JSON.parse(cachedSessionStr);
              cachedSession.user = userCopy;
              localStorage.setItem(storageKey, JSON.stringify(cachedSession));
            }
            updateSidebarUser(userCopy);
            showToast('Avatar updated (offline mode - saved locally)');
          } else {
            showToast(err.message || 'Error updating avatar', 'err');
          }
        } catch (localErr) {
          showToast(err.message || 'Error updating avatar', 'err');
        }
      }
    }
  } catch (error) {
    showToast(error.message || 'Could not process this photo.', 'err');
  }
}

if (avatarFileInput) {
  avatarFileInput.addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) applyAvatar(file);
  });
}

if (dropZone) {
  dropZone.addEventListener('click', () => avatarFileInput.click());
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault(); dropZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) applyAvatar(file);
  });
}

async function removeAvatar() {
  if (heroAvatarImg) { heroAvatarImg.src = ''; heroAvatarImg.style.display = 'none'; }
  if (heroAvatarInitials) heroAvatarInitials.style.display = '';
  if (avatarPreviewImg) { avatarPreviewImg.src = ''; avatarPreviewImg.style.display = 'none'; }
  if (avatarPreviewInitials) avatarPreviewInitials.style.display = '';
  if (avatarFilename) avatarFilename.textContent = 'No file selected';
  if (heroRemoveBtn) heroRemoveBtn.style.display = 'none';
  if (avatarFileInput) avatarFileInput.value = '';

  const client = initSupabaseClient();
  if (client) {
    try {
      const { error } = await client.auth.updateUser({
        data: { avatar_url: null }
      });
      if (error) throw error;
      showToast('Avatar removed', 'warn');
      const { data: { session } } = await client.auth.getSession();
      if (session?.user) updateSidebarUser(session.user);
    } catch (err) {
      console.warn('removeAvatar error, fallback to offline local storage:', err);
      try {
        const { data: { session } } = await client.auth.getSession();
        if (session && session.user) {
          let userCopy = JSON.parse(JSON.stringify(session.user));
          userCopy.user_metadata = {
            ...userCopy.user_metadata,
            avatar_url: null
          };
          const storageKey = `sb-${SUPABASE_URL.split('://')[1].split('.')[0]}-auth-token`;
          const cachedSessionStr = localStorage.getItem(storageKey);
          if (cachedSessionStr) {
            const cachedSession = JSON.parse(cachedSessionStr);
            cachedSession.user = userCopy;
            localStorage.setItem(storageKey, JSON.stringify(cachedSession));
          }
          updateSidebarUser(userCopy);
          showToast('Avatar removed (offline mode - saved locally)', 'warn');
        } else {
          showToast(err.message || 'Error removing avatar', 'err');
        }
      } catch (localErr) {
        showToast(err.message || 'Error removing avatar', 'err');
      }
    }
  }
}

document.getElementById('remove-avatar-btn')?.addEventListener('click', removeAvatar);
heroRemoveBtn?.addEventListener('click', removeAvatar);

/* ══ PROFILE FORM ══ */
const formFields = ['f-name','f-username','f-email','f-phone','f-country','f-timezone','f-lang','f-bio'];
let isEditing = false;

function setFormEditable(editable) {
  isEditing = editable;
  formFields.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      // Don't allow editing email address as it is the primary login identifier in Auth
      if (id === 'f-email') el.disabled = true;
      else el.disabled = !editable;
    }
  });
  document.getElementById('form-actions').style.display = editable ? 'flex' : 'none';
  const editBtn = document.getElementById('edit-toggle-btn');
  if (editBtn) {
    editBtn.innerHTML = editable ? '<i class="fa-solid fa-xmark"></i> Cancel' : '<i class="fa-solid fa-pen"></i> Edit';
  }
}

document.getElementById('edit-toggle-btn')?.addEventListener('click', () => {
  if (isEditing) { setFormEditable(false); showToast('Edit cancelled', 'warn'); }
  else setFormEditable(true);
});

document.getElementById('hero-edit-btn')?.addEventListener('click', () => {
  setFormEditable(true);
  document.getElementById('personal-info-card').scrollIntoView({ behavior:'smooth', block:'start' });
});

document.getElementById('cancel-btn')?.addEventListener('click', () => {
  setFormEditable(false); showToast('Changes discarded', 'warn');
  loadUserProfile(); // Reload original values
});

document.getElementById('profile-form')?.addEventListener('submit', async e => {
  e.preventDefault();
  const name = document.getElementById('f-name').value.trim();
  const username = document.getElementById('f-username').value.trim();
  const phone = document.getElementById('f-phone').value.trim();
  const country = document.getElementById('f-country').value;
  const timezone = document.getElementById('f-timezone').value;
  const lang = document.getElementById('f-lang').value;
  const bio = document.getElementById('f-bio').value.trim();

  if (!name) { showToast('Full name is required', 'err'); return; }

  const client = initSupabaseClient();
  if (!client) {
    showToast('Service is still loading. Please try again in a moment.', 'err');
    return;
  }

  try {
    const { data, error } = await client.auth.updateUser({
      data: {
        full_name: name,
        username: username,
        phone: phone,
        country: country,
        timezone: timezone,
        lang: lang,
        bio: bio
      }
    });

    if (error) {
      showToast(error.message, 'err');
      return;
    }

    // Update hero
    document.getElementById('hero-name').textContent = name;
    
    // Update initials
    const initialsStr = initials(name);
    const heroInitialsEl = document.getElementById('hero-avatar-initials');
    if (heroInitialsEl) heroInitialsEl.textContent = initialsStr;
    const previewInitialsEl = document.getElementById('avatar-preview-initials');
    if (previewInitialsEl) previewInitialsEl.textContent = initialsStr;

    // Trigger common.js topbar update
    updateSidebarUser(data.user);

    document.getElementById('last-updated-text').textContent = 'just now';
    setFormEditable(false);
    animateSaveBtn();
    showToast('Profile saved successfully');
  } catch (err) {
    console.warn('updateUser profile error, fallback to offline local storage:', err);
    try {
      const { data: { session } } = await client.auth.getSession();
      if (session && session.user) {
        let userCopy = JSON.parse(JSON.stringify(session.user));
        userCopy.user_metadata = {
          ...userCopy.user_metadata,
          full_name: name,
          username: username,
          phone: phone,
          country: country,
          timezone: timezone,
          lang: lang,
          bio: bio
        };
        
        // Find the Supabase auth token storage key in localStorage
        const storageKey = `sb-${SUPABASE_URL.split('://')[1].split('.')[0]}-auth-token`;
        const cachedSessionStr = localStorage.getItem(storageKey);
        if (cachedSessionStr) {
          const cachedSession = JSON.parse(cachedSessionStr);
          cachedSession.user = userCopy;
          localStorage.setItem(storageKey, JSON.stringify(cachedSession));
        }
        
        // Update hero and UI locally
        document.getElementById('hero-name').textContent = name;
        const initialsStr = initials(name);
        const heroInitialsEl = document.getElementById('hero-avatar-initials');
        if (heroInitialsEl) heroInitialsEl.textContent = initialsStr;
        const previewInitialsEl = document.getElementById('avatar-preview-initials');
        if (previewInitialsEl) previewInitialsEl.textContent = initialsStr;
        
        updateSidebarUser(userCopy);
        
        document.getElementById('last-updated-text').textContent = 'just now';
        setFormEditable(false);
        animateSaveBtn();
        showToast('Profile updated (offline mode - saved locally)');
        return;
      }
    } catch (localErr) {
      console.error("Local storage fallback failed:", localErr);
    }
    showToast(err.message || 'Error saving profile', 'err');
  }
});

function animateSaveBtn() {
  const btn = document.getElementById('save-btn');
  if (!btn) return;
  btn.innerHTML = '<i class="fa-solid fa-check"></i> Saved!';
  btn.style.background = 'var(--green)';
  setTimeout(() => {
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Changes';
    btn.style.background = '';
  }, 2000);
}

/* ══ BIO COUNTER ══ */
const bioEl = document.getElementById('f-bio');
const counter = document.getElementById('bio-counter');
function updateCounter() {
  if (!bioEl || !counter) return;
  const len = bioEl.value.length, max = 200;
  counter.textContent = len + ' / ' + max;
  counter.className = 'char-count' + (len > 180 ? ' danger' : len > 150 ? ' warn' : '');
}
if (bioEl) {
  bioEl.addEventListener('input', updateCounter);
  updateCounter();
}

/* ══ APPEARANCE PREFS SAVE ══ */
document.getElementById('save-appearance-btn')?.addEventListener('click', () => {
  const compact = document.getElementById('compact-toggle')?.checked;
  localStorage.setItem('mp_compact',String(compact));
  document.body.classList.toggle('compact-ui',compact);
  const collapsed = document.getElementById('sidebar-pref-toggle').checked;
  localStorage.setItem('mf_sidebar_collapsed',String(collapsed));
  document.getElementById('mp-sidebar').classList.toggle('collapsed',collapsed && innerWidth>960);
  showToast('Appearance preferences saved');
});

/* ══ ACCENT COLORS ══ */
document.querySelectorAll('.accent-dot').forEach(dot => {
  dot.addEventListener('click', () => {
    document.querySelectorAll('.accent-dot').forEach(d => d.classList.remove('active'));
    dot.classList.add('active');
    const color = dot.dataset.accent;
    document.documentElement.style.setProperty('--accent', color);
    localStorage.setItem('mp_accent_color', color);
    showToast('Accent color updated');
  });
});

function refreshProfileStats() {
  const list = STATE.campaigns || [];
  const totals = {
    campaigns: list.length,
    templates: cachedList(templateStorageKey('mf_custom_templates')).length,
    contacts: STATE.members.filter(m=>!m.is_deleted).length,
    sent: list.reduce((sum,c)=>sum+Number(c.sent_count || 0),0),
    drafts: list.filter(c=>c.status==='draft').length,
    scheduled: list.filter(c=>c.status==='completed').length
  };
  for (const [key,value] of Object.entries(totals)) {
    document.getElementById('profile-'+key).textContent = value.toLocaleString();
  }
  // Keep Profile "Emails Sent" in sync with Analytics server truth (/stats)
  void (async () => {
    try {
      const headers = typeof getAuthHeaders === 'function' ? await getAuthHeaders() : {};
      const res = await fetch(`${window.API_BASE_URL || ''}/stats?limit=1`, { headers });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data?.success && typeof data.summary?.totalSent === 'number') {
        const sentEl = document.getElementById('profile-sent');
        if (sentEl) sentEl.textContent = Math.max(totals.sent, data.summary.totalSent).toLocaleString();
      }
    } catch {}
  })();
}

async function loadProfileActivity() {
  const list = document.getElementById('profile-activity');
  try {
    const {data} = await workspaceRequest('/api/logs');
    const entries = data.filter(row=>row.userId===getCurrentUserId()).slice(0,5);
    list.innerHTML = entries.map(row=>'<div class="timeline-item"><div class="tl-content"><div class="tl-title">'+
      esc(row.details)+'</div><div class="tl-time">'+new Date(row.timestamp).toLocaleString()+'</div></div></div>').join('') || 'No activity recorded yet.';
  } catch { list.textContent = 'Activity unavailable.'; }
}

/* ══ KEYBOARD SHORTCUTS ══ */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.profile-dropdown,.notif-dropdown').forEach(d => d.classList.remove('show'));
    if (isEditing) setFormEditable(false);
  }
});

/* ══ ACCOUNT SECURITY FORM ══ */
function togglePassVisibility(id, btn) {
  const input = document.getElementById(id);
  const icon = btn.querySelector('i');
  if (input.type === 'password') {
    input.type = 'text';
    btn.setAttribute('aria-label', 'Hide password');
    icon.classList.remove('fa-eye');
    icon.classList.add('fa-eye-slash');
  } else {
    input.type = 'password';
    btn.setAttribute('aria-label', 'Show password');
    icon.classList.remove('fa-eye-slash');
    icon.classList.add('fa-eye');
  }
}

document.getElementById('password-form')?.addEventListener('submit', async e => {
  e.preventDefault();
  const newPass = document.getElementById('new-password').value;
  const confirmPass = document.getElementById('confirm-password').value;

  if (newPass.length < 6) {
    showToast('Password must be at least 6 characters long', 'err');
    return;
  }
  if (newPass !== confirmPass) {
    showToast('Passwords do not match', 'err');
    return;
  }

  const client = initSupabaseClient();
  if (!client) {
    showToast('Service is still loading. Please try again in a moment.', 'err');
    return;
  }

  const saveBtn = document.getElementById('btn-save-password');
  saveBtn.disabled = true;
  saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating...';

  try {
    const { error } = await client.auth.updateUser({ password: newPass });
    if (error) throw error;
    showToast('Password set successfully!');
    document.getElementById('password-form').reset();
  } catch (err) {
    showToast(err.message || 'Error updating password', 'err');
  } finally {
    saveBtn.disabled = false;
    saveBtn.innerHTML = '<i class="fa-solid fa-key"></i> Set Password';
  }
});

/* ══ INIT PROFILE ══ */
document.addEventListener('DOMContentLoaded', () => {
  loadUserProfile();
  loadProfileActivity();
});

for (const button of document.querySelectorAll('[data-toggle-password]')) {
  button.addEventListener('click', () => togglePassVisibility(button.dataset.togglePassword, button));
}
