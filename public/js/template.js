        /* ══════════════════════════════════════════════════════════
           TEMPLATES PAGE LOGIC
           ══════════════════════════════════════════════════════════ */

        // ── BUILT-IN TEMPLATE DEFINITIONS ──────────────────────────
        const BUILTIN_TEMPLATES = [
            {
                id: 'tpl_event_001',
                name: 'Event Invite — Classic',
                category: 'event',
                tags: ['event', 'invite', 'formal'],
                desc: 'A polished event invitation with date, time, venue, agenda, and a prominent CTA button. Best for college fests, corporate meetups, or community gatherings.',
                uses: 1284,
                stars: 5,
                pro: false,
                accent: '#4f8ef7',
                btn: '#4f8ef7',
                bg: '#ffffff',
                font: 'Arial, sans-serif',
                title: "You're Invited to Something Special",
                greeting: 'Hi {{Name}},',
                body: "We're thrilled to invite you to an exclusive event. Join us for an unforgettable experience filled with learning, networking, and innovation.\n\nThis is a unique opportunity to connect with like-minded individuals and grow together.",
                btnText: 'Reserve Your Spot Now',
                btnUrl: 'https://ascentcircle.in',
                sig: 'With excitement, Ascent Circle Team',
                footer: "You're receiving this because you're part of our community.",
                org: 'Ascent Circle',
                orgUrl: 'https://ascentcircle.in',
                showEvent: true,
                eDate: 'Saturday, July 12, 2026',
                eTime: '6:00 PM – 9:00 PM',
                eLoc: 'Main Hall, City Convention Centre',
                agenda: '6:00 PM — Doors Open\n7:00 PM — Keynote Address\n8:30 PM — Networking',
                banner: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?q=80&w=600',
                createdAt: '2026-05-10',
            },
            {
                id: 'tpl_newsletter_001',
                name: 'Monthly Newsletter',
                category: 'newsletter',
                tags: ['newsletter', 'monthly', 'digest'],
                desc: 'A clean, readable newsletter layout with a warm greeting, content body, and subtle footer. Ideal for community updates, club journals, and digest emails.',
                uses: 874,
                stars: 4,
                pro: false,
                accent: '#22d3a3',
                btn: '#22d3a3',
                bg: '#f6f8fa',
                font: 'Georgia, serif',
                title: 'This Month at Ascent Circle',
                greeting: 'Hello {{Name}},',
                body: "Here's what's been happening across our community this month — highlights, wins, and what's coming up next.\n\nWe've seen incredible growth in participation and can't wait to share it all with you.",
                btnText: 'Read More Online',
                btnUrl: 'https://ascentcircle.in',
                sig: 'Warm regards, The Ascent Circle Team',
                footer: "You're subscribed to our monthly newsletter. {{Email}}",
                org: 'Ascent Circle',
                orgUrl: 'https://ascentcircle.in',
                showEvent: false,
                banner: 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?q=80&w=600',
                createdAt: '2026-04-22',
            },
            {
                id: 'tpl_announcement_001',
                name: 'Important Announcement',
                category: 'announcement',
                tags: ['announcement', 'official', 'urgent'],
                desc: 'A bold, attention-grabbing announcement template with high contrast. Use for results declarations, policy changes, or critical community updates.',
                uses: 612,
                stars: 4,
                pro: false,
                accent: '#f5a623',
                btn: '#f5a623',
                bg: '#ffffff',
                font: 'Arial, sans-serif',
                title: 'Important Announcement for Our Community',
                greeting: 'Dear {{Name}},',
                body: 'We have an important update to share with all members. Please read this message carefully and take the required action before the deadline.\n\nThank you for being a valued part of our community.',
                btnText: 'Learn More',
                btnUrl: 'https://ascentcircle.in',
                sig: 'Sincerely, Ascent Circle Leadership',
                footer: 'This is an official communication from Ascent Circle. {{Email}}',
                org: 'Ascent Circle',
                orgUrl: 'https://ascentcircle.in',
                showEvent: false,
                banner: 'none',
                createdAt: '2026-04-01',
            },
            {
                id: 'tpl_welcome_001',
                name: 'New Member Welcome',
                category: 'welcome',
                tags: ['welcome', 'onboarding', 'friendly'],
                desc: 'A warm, conversational welcome email for new members. Sets the tone for the relationship and guides them to take their first action.',
                uses: 2341,
                stars: 5,
                pro: false,
                accent: '#a78bfa',
                btn: '#a78bfa',
                bg: '#ffffff',
                font: "'Trebuchet MS', sans-serif",
                title: 'Welcome to the Community, {{Name}}!',
                greeting: 'Hi {{Name}}! 👋',
                body: "We're so glad you've joined Ascent Circle. You're now part of a growing community of ambitious students, leaders, and changemakers.\n\nHere's what you can do next — explore our events, join a team, and connect with fellow members.",
                btnText: 'Explore Now',
                btnUrl: 'https://ascentcircle.in',
                sig: 'Excited to have you, Ascent Circle Team',
                footer: "You're receiving this because you recently joined Ascent Circle.",
                org: 'Ascent Circle',
                orgUrl: 'https://ascentcircle.in',
                showEvent: false,
                banner: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?q=80&w=600',
                createdAt: '2026-03-15',
            },
            {
                id: 'tpl_promo_001',
                name: 'Exclusive Offer',
                category: 'promotion',
                tags: ['promotion', 'offer', 'limited'],
                desc: 'A vibrant promotion email designed to create urgency. Features a strong headline, personalized offer text, and a prominent call-to-action.',
                uses: 445,
                stars: 4,
                pro: true,
                accent: '#22d3ee',
                btn: '#22d3ee',
                bg: '#fdf6ec',
                font: 'Arial, sans-serif',
                title: 'Exclusive Offer Just for You, {{Name}}',
                greeting: 'Hey {{Name}},',
                body: "We have something special lined up exclusively for you. This offer is available for a limited time only — don't let it slip by!\n\nAs a valued member of our community, you get early access before anyone else.",
                btnText: 'Claim Your Offer',
                btnUrl: 'https://ascentcircle.in',
                sig: 'Cheers, Ascent Circle Team',
                footer: "You're getting this exclusive offer as an Ascent Circle member. {{Email}}",
                org: 'Ascent Circle',
                orgUrl: 'https://ascentcircle.in',
                showEvent: false,
                banner: 'https://images.unsplash.com/photo-1495592822108-9e6261896da8?q=80&w=600',
                createdAt: '2026-05-02',
            },
            {
                id: 'tpl_reminder_001',
                name: 'Event Reminder',
                category: 'reminder',
                tags: ['reminder', 'deadline', 'follow-up'],
                desc: 'A friendly but firm reminder email. Perfect for last-minute registrations, payment deadlines, or event day reminders.',
                uses: 987,
                stars: 4,
                pro: false,
                accent: '#f25c6e',
                btn: '#f25c6e',
                bg: '#ffffff',
                font: 'Verdana, sans-serif',
                title: "Friendly Reminder: Don't Miss Out!",
                greeting: 'Hi {{Name}},',
                body: "Just a quick reminder that the deadline is approaching fast. We'd hate for you to miss this!\n\nPlease take a moment to complete your registration or confirm your attendance before time runs out.",
                btnText: 'Take Action Now',
                btnUrl: 'https://ascentcircle.in',
                sig: 'Warmly, Ascent Circle Team',
                footer: "You're receiving this reminder as part of the Ascent Circle community. {{Email}}",
                org: 'Ascent Circle',
                orgUrl: 'https://ascentcircle.in',
                showEvent: true,
                eDate: 'Sunday, July 20, 2026',
                eTime: 'Deadline: 11:59 PM',
                eLoc: 'Online — Check your dashboard',
                agenda: '',
                banner: 'none',
                createdAt: '2026-04-18',
            },
            {
                id: 'tpl_dark_001',
                name: 'Dark Mode Invite',
                category: 'event',
                tags: ['dark', 'modern', 'premium'],
                desc: 'A sleek dark-themed invite email that feels like a premium product launch. Ideal for tech events, hackathons, and high-energy activations.',
                uses: 763,
                stars: 5,
                pro: true,
                accent: '#4f8ef7',
                btn: '#6366f1',
                bg: '#0d1117',
                font: 'Arial, sans-serif',
                title: 'Join Us for an Exclusive Experience',
                greeting: 'Hi {{Name}},',
                body: "You've been selected for an exclusive invite to our most ambitious event yet. Expect cutting-edge talks, live demos, and a community of builders who think beyond the ordinary.",
                btnText: 'Secure Your Seat',
                btnUrl: 'https://ascentcircle.in',
                sig: '— Ascent Circle Core Team',
                footer: 'This invite was sent exclusively to Ascent Circle members.',
                org: 'Ascent Circle',
                orgUrl: 'https://ascentcircle.in',
                showEvent: true,
                eDate: 'Friday, August 8, 2026',
                eTime: '7:00 PM Onwards',
                eLoc: 'Auditorium Block A, Chandigarh University',
                agenda: "7:00 PM — Welcome & Networking\n7:30 PM — Keynote\n9:00 PM — Afterparty",
                banner: 'https://images.unsplash.com/photo-1531297484001-80022131f5a1?q=80&w=600',
                createdAt: '2026-05-20',
            },
            {
                id: 'tpl_newsletter_002',
                name: 'Skills Digest',
                category: 'newsletter',
                tags: ['skills', 'learning', 'weekly'],
                desc: 'A structured digest for sharing curated resources, event recaps, and member spotlights. Great for weekly community roundups.',
                uses: 391,
                stars: 4,
                pro: false,
                accent: '#22d3a3',
                btn: '#238636',
                bg: '#eef2ff',
                font: 'Arial, sans-serif',
                title: 'Your Weekly Skills Digest ✨',
                greeting: 'Hello {{Name}},',
                body: "This week was packed — from workshops to wins. Here's your curated digest of everything worth knowing in the Ascent Circle community.\n\nDive in and keep growing!",
                btnText: 'View Full Digest',
                btnUrl: 'https://ascentcircle.in',
                sig: 'Keep learning, Ascent Circle',
                footer: "You're subscribed to Ascent Circle's weekly digest. {{Email}}",
                org: 'Ascent Circle',
                orgUrl: 'https://ascentcircle.in',
                showEvent: false,
                banner: 'https://images.unsplash.com/photo-1515187029135-18ee286d815b?q=80&w=600',
                createdAt: '2026-05-28',
            },
            {
                id: 'tpl_launch_001',
                name: 'Product Launch',
                category: 'promotion',
                tags: ['launch', 'product', 'announcement'],
                desc: 'A crisp product launch email with a bold headline, concise value pitch, and clear call-to-action button for new releases.',
                uses: 462,
                stars: 5,
                pro: true,
                accent: '#2453dd',
                btn: '#2453dd',
                bg: '#ffffff',
                font: 'Arial, sans-serif',
                title: 'Introducing Something Brand New 🚀',
                greeting: 'Hi {{Name}},',
                body: "We've been working hard behind the scenes, and today we're excited to share our latest release with you.\n\nExplore what's new and be among the first to try it out.",
                btnText: 'Explore the Launch',
                btnUrl: 'https://www.mailpilot.cv',
                sig: 'Cheers, The Team',
                footer: "You're receiving this because you subscribed to updates. {{Email}}",
                org: 'Your Organization',
                orgUrl: 'https://www.mailpilot.cv',
                showEvent: false,
                banner: 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?q=80&w=600',
                createdAt: '2026-06-05',
            },
            {
                id: 'tpl_feedback_001',
                name: 'Feedback Survey',
                category: 'announcement',
                tags: ['feedback', 'survey', 'community'],
                desc: 'A short, friendly survey email to collect member feedback after an event, launch, or campaign.',
                uses: 318,
                stars: 4,
                pro: true,
                accent: '#0ea5e9',
                btn: '#0284c7',
                bg: '#ffffff',
                font: 'Arial, sans-serif',
                title: 'We’d Love Your Quick Feedback',
                greeting: 'Hi {{Name}},',
                body: "Thanks for being part of our community! Could you spare 60 seconds to tell us what went well and what we can improve next time?\n\nYour thoughts directly shape what we build next.",
                btnText: 'Share Feedback',
                btnUrl: 'https://example.com/feedback',
                sig: 'Thank you, The Team',
                footer: "You're receiving this email because you subscribed. {{Email}}",
                org: 'Your Organization',
                orgUrl: 'https://example.com',
                showEvent: false,
                banner: 'none',
                createdAt: '2026-06-12',
            },
            {
                id: 'tpl_webinar_followup_001',
                name: 'Webinar Follow-up',
                category: 'event',
                tags: ['webinar', 'recap', 'follow-up'],
                desc: 'Send attendees the replay link, key takeaways, and next steps immediately after an online session or workshop.',
                uses: 355,
                stars: 5,
                pro: true,
                accent: '#7c3aed',
                btn: '#7c3aed',
                bg: '#f8fafc',
                font: 'Arial, sans-serif',
                title: 'Thanks for Joining — Here’s Your Replay',
                greeting: 'Hi {{Name}},',
                body: "Thank you for attending our live session! If you missed anything or want to share it with a friend, the full recap and resources are ready below.\n\nSee you at the next one!",
                btnText: 'Watch Replay',
                btnUrl: 'https://example.com/replay',
                sig: 'Best regards, The Host Team',
                footer: "You're receiving this because you registered for the session. {{Email}}",
                org: 'Your Organization',
                orgUrl: 'https://example.com',
                showEvent: false,
                banner: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?q=80&w=600',
                createdAt: '2026-06-18',
            },
            {
                id: 'tpl_roundup_001',
                name: 'Monthly Roundup',
                category: 'newsletter',
                tags: ['roundup', 'monthly', 'highlights'],
                desc: 'A clean, editorial monthly roundup designed for sharing top stories, upcoming dates, and community milestones.',
                uses: 404,
                stars: 5,
                pro: true,
                accent: '#16a34a',
                btn: '#15803d',
                bg: '#ffffff',
                font: 'Georgia, serif',
                title: 'This Month’s Top Highlights',
                greeting: 'Hello {{Name}},',
                body: "Here is a quick look back at our favorite moments, biggest updates, and what's coming up next month.\n\nThank you for reading and staying connected.",
                btnText: 'Read Full Issue',
                btnUrl: 'https://example.com/roundup',
                sig: 'Warmly, Editorial Team',
                footer: "You're subscribed to our monthly roundup. {{Email}}",
                org: 'Your Organization',
                orgUrl: 'https://example.com',
                showEvent: false,
                banner: 'https://images.unsplash.com/photo-1495592822108-9e6261896da8?q=80&w=600',
                createdAt: '2026-06-24',
            },
        ];

        // ── STATE ──────────────────────────────────────────────────
        let activeFilter = 'all';
        let viewMode = 'grid';
        let searchQuery = '';
        let sortMode = 'popular';
        let favorites = new Set(cachedList(templateStorageKey('mf_tpl_favs')));
        let customTemplates = cachedList(templateStorageKey('mf_custom_templates'));
        let activeTplId = null;

        // ── HELPERS ────────────────────────────────────────────────

        function showToast(msg, type = 'ok') {
            const t = document.getElementById('toast');
            t.querySelector('#toast-msg').textContent = msg;
            const ic = t.querySelector('i');
            ic.className = `fa-solid fa-${type === 'ok' ? 'circle-check' : type === 'err' ? 'circle-xmark' : 'triangle-exclamation'}`;
            t.className = `toast show ${type}`;
            clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast', 3000);
        }

        function saveFavs() { localStorage.setItem(templateStorageKey('mf_tpl_favs'), JSON.stringify([...favorites])); }

        function buildEmailHTML(tpl, memberName) {
            const name = memberName || 'Friend';
            const merge = s => (s || '').replace(/\{\{Name\}\}/gi, name).replace(/\{\{Email\}\}/gi, 'member@example.com').replace(/\{\{College\}\}/gi, 'Chandigarh University');

            const hasBanner = tpl.banner && tpl.banner !== 'none';
            const isDark = tpl.bg === '#0d1117';
            const textMain = isDark ? '#e6edf3' : '#1a1a2e';
            const textSub = isDark ? '#8b949e' : '#555';
            const cardBg = isDark ? '#161b22' : '#f8f9fc';
            const borderC = isDark ? '#30363d' : '#e8ecf0';
            const w = 600;

            const agendaItems = (tpl.agenda || '').split('\n').filter(x => x.trim()).map(a =>
                `<tr><td style="padding:5px 0;color:${textSub};font-size:14px;border-bottom:1px solid ${borderC}">• ${esc(a.trim())}</td></tr>`
            ).join('');

            return `<!DOCTYPE html><h` + `tml><h` + `ead><meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  </h` + `ead>
  <b` + `ody style="margin:0;padding:0;background:#e8ecf0;font-family:${esc(tpl.font)}">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#e8ecf0;padding:20px 0">
  <tr><td align="center">
  <table width="${w}" cellpadding="0" cellspacing="0" style="max-width:${w}px;width:100%;background:${tpl.bg};border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.10)">
  <tr><td style="background:linear-gradient(90deg,${tpl.accent},${tpl.btn});height:4px;line-height:4px;font-size:4px">&nbsp;</td></tr>
  ${hasBanner ? `<tr><td style="padding:0;line-height:0"><img src="${esc(tpl.banner)}" width="${w}" alt="Banner" style="display:block;width:100%;max-height:220px;object-fit:cover"></td></tr>` : ''}
  <tr><td style="padding:36px 40px 28px;background:${tpl.bg}">
  <h1 style="margin:0 0 18px;font-size:26px;font-weight:700;color:${textMain};line-height:1.2">${esc(merge(tpl.title))}</h1>
  <p style="margin:0 0 12px;font-size:16px;color:${textMain};font-weight:600">${esc(merge(tpl.greeting))}</p>
  <p style="margin:0 0 22px;font-size:15px;color:${textSub};line-height:1.7">${merge(tpl.body).replace(/\n/g, '<br>')}</p>
  ${tpl.showEvent && (tpl.eDate || tpl.eLoc) ? `
  <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:22px;background:${cardBg};border-radius:8px;border:1px solid ${borderC}">
  <tr><td style="padding:18px 20px">
  <p style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${tpl.accent}">Event Details</p>
  ${tpl.eDate ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px"><tr><td width="24" style="vertical-align:top;padding-top:2px"><span style="color:${tpl.accent}">📅</span></td><td style="font-size:14px;color:${textMain};font-weight:600">${esc(tpl.eDate)}${tpl.eTime ? ` &nbsp;·&nbsp; <span style="font-weight:400;color:${textSub}">${esc(tpl.eTime)}</span>` : ''}</td></tr></table>` : ''}
  ${tpl.eLoc ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px"><tr><td width="24" style="vertical-align:top"><span style="color:${tpl.accent}">📍</span></td><td style="font-size:14px;color:${textMain}">${esc(tpl.eLoc)}</td></tr></table>` : ''}
  ${agendaItems ? `<p style="margin:12px 0 6px;font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${textSub}">Agenda</p><table width="100%" cellpadding="0" cellspacing="0">${agendaItems}</table>` : ''}
  </td></tr></table>` : ''}
  ${tpl.btnUrl ? `<table cellpadding="0" cellspacing="0" style="margin-bottom:26px"><tr><td style="border-radius:8px;background:${tpl.btn}"><a href="${esc(tpl.btnUrl)}" target="_blank" style="display:inline-block;padding:14px 32px;color:#fff;font-size:15px;font-weight:700;text-decoration:none;border-radius:8px">${esc(merge(tpl.btnText))}</a></td></tr></table>` : ''}
  <p style="margin:0 0 4px;font-size:14px;color:${textSub}">${esc(tpl.sig)}</p>
  </td></tr>
  <tr><td style="background:${cardBg};border-top:1px solid ${borderC};padding:18px 40px;text-align:center">
  <p style="margin:0 0 5px;font-size:13px;font-weight:600"><a href="${esc(tpl.orgUrl)}" style="color:${tpl.accent};text-decoration:none">${esc(tpl.org)}</a></p>
  <p style="margin:0;font-size:11px;color:${textSub}">${merge(tpl.footer)}</p>
  <p style="margin:7px 0 0;font-size:10px;color:${textSub}"><a href="#" style="color:${textSub}">Unsubscribe</a> &nbsp;·&nbsp; <a href="${esc(tpl.orgUrl)}" style="color:${textSub}">${esc(tpl.org)}</a></p>
  </td></tr>
  <tr><td style="background:linear-gradient(90deg,${tpl.btn},${tpl.accent});height:3px;line-height:3px;font-size:3px">&nbsp;</td></tr>
  </table>
  </td></tr>
  </table>
  </b` + `ody></h` + `tml>`;
        }

        // ── CATEGORY BADGE COLORS ──────────────────────────────────
        const CAT_COLORS = {
            event: { bg: 'rgba(79,142,247,0.18)', color: '#4f8ef7' },
            newsletter: { bg: 'rgba(34,211,163,0.18)', color: '#22d3a3' },
            announcement: { bg: 'rgba(245,166,35,0.18)', color: '#f5a623' },
            welcome: { bg: 'rgba(167,139,250,0.18)', color: '#a78bfa' },
            promotion: { bg: 'rgba(34,211,238,0.18)', color: '#22d3ee' },
            reminder: { bg: 'rgba(242,92,110,0.18)', color: '#f25c6e' },
            custom: { bg: 'rgba(251,133,0,0.18)', color: '#fb8500' },
        };

        function catStyle(cat) {
            const c = CAT_COLORS[cat] || { bg: 'rgba(255,255,255,0.1)', color: '#aaa' };
            return `background:${c.bg};color:${c.color}`;
        }

        async function loadSubscriptionPlan() {
            try {
                const sub = await workspaceRequest('/api/subscription');
                currentPlanId = String(sub?.current?.plan || 'free').toLowerCase();
                renderGrid();
            } catch { /* default to free restrictions */ }
        }
        loadSubscriptionPlan();
        // ── RENDER ─────────────────────────────────────────────────
        const ESSENTIAL_TEMPLATE_IDS = new Set(['tpl_welcome_001', 'tpl_event_001', 'tpl_reminder_001']);
        let currentPlanId = 'free';
        function isTemplateLocked(tpl) {
            if (!tpl || tpl.id.startsWith('custom_')) return false;
            const allUnlocked = ['campaigns', 'unlimited-month', 'unlimited-year', 'pro', 'premium', 'business', 'enterprise'].includes(currentPlanId);
            if (allUnlocked) return false;
            if (currentPlanId === 'mail100') return !ESSENTIAL_TEMPLATE_IDS.has(tpl.id);
            return true; // Free plan has no built-in template access
        }

        function allTemplates() {
            return [...BUILTIN_TEMPLATES, ...customTemplates];
        }

        function filteredTemplates() {
            let list = allTemplates();

            if (activeFilter !== 'all') {
                list = list.filter(t => t.category === activeFilter);
            }

            if (searchQuery) {
                const q = searchQuery.toLowerCase();
                list = list.filter(t =>
                    t.name.toLowerCase().includes(q) ||
                    t.desc.toLowerCase().includes(q) ||
                    (t.tags || []).some(g => g.toLowerCase().includes(q))
                );
            }

            if (sortMode === 'newest') list.sort((a, b) => (b.createdAt || '') > (a.createdAt || '') ? 1 : -1);
            else if (sortMode === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
            else list.sort((a, b) => (b.uses || 0) - (a.uses || 0));

            return list;
        }

        function renderGrid() {
            const grid = document.getElementById('templates-grid');
            const list = filteredTemplates();
            const isList = viewMode === 'list';

            document.getElementById('result-count').textContent = list.length;

            if (!list.length) {
                grid.innerHTML = `<div class="tpl-empty" style="grid-column:1/-1">
      <i class="fa-solid fa-layer-group"></i>
      <h3>No templates found</h3>
      <p>Try a different search or category filter.</p>
    </div>`;
                return;
            }

            let html = list.map(tpl => {
                const isFav = favorites.has(tpl.id);
                const isCustom = customTemplates.some(c => c.id === tpl.id);
                const locked = isTemplateLocked(tpl);
                const catC = CAT_COLORS[tpl.category] || { color: '#aaa' };

                return `
    <div class="tpl-card-item ${isList ? 'list-mode' : ''}${locked ? ' is-locked' : ''}" data-id="${esc(tpl.id)}">
      <div class="card-preview-wrap">
        <div class="tpl-cat-badge" style="${catStyle(tpl.category)}">${esc(tpl.category)}${locked ? ' · 🔒 Pro' : ''}</div>
        <div class="card-preview-overlay">
          <button class="btn btn-sm btn-outline" data-action="openPreview">
            <i class="fa-solid fa-eye"></i> Preview
          </button>
          <button class="btn btn-sm ${locked ? 'btn-outline' : 'btn-gradient'}" data-action="useTemplate">
            <i class="fa-solid ${locked ? 'fa-lock' : 'fa-wand-magic-sparkles'}"></i> ${locked ? 'Upgrade' : 'Use'}
          </button>
        </div>
        <div style="background:#e8ecf0;height:100%;overflow:hidden" id="card-preview-${esc(tpl.id)}"></div>
      </div>
      <div class="card-meta">
        <div class="card-meta-top">
          <div class="card-name">${esc(tpl.name)}</div>
          <button class="card-fav ${isFav ? 'active' : ''}" data-fav="${esc(tpl.id)}" title="Favourite" data-action="toggleFav">
            <i class="fa-${isFav ? 'solid' : 'regular'} fa-heart"></i>
          </button>
        </div>
        <div class="card-desc">${esc(tpl.desc)}</div>
        <div class="card-tags">
          ${(tpl.tags || []).map(t => `<span class="card-tag">${esc(t)}</span>`).join('')}
          ${isCustom ? '<span class="card-tag" style="color:var(--gold);border-color:rgba(245,166,35,0.3)">custom</span>' : ''}
        </div>
      </div>
      <div class="card-footer">
        <button class="card-uses">Preview template ↗</button>
        ${isCustom ? `<button class="tbl-btn del" title="Delete" data-action="deleteCustomTemplate"><i class="fa-solid fa-trash"></i></button>` : ''}
      </div>
    </div>`;
            }).join('');

            // Add "Create New" card at end
            html += `
  <button class="create-tpl-card" id="create-tpl-card">
    <i class="fa-solid fa-plus"></i>
    <span>Import Custom Template</span>
    <small>Upload .html or paste inline HTML</small>
  </button>`;

            grid.innerHTML = html;
            grid.className = `templates-grid${isList ? ' list-view' : ''}`;

            // Let the browser defer previews below the fold, including imported designs.
            list.forEach(renderCardPreview);
        }

        function renderCardPreview(tpl) {
            const wrap = document.getElementById(`card-preview-${tpl.id}`);
            if (!wrap) return;

            // Use raw imported HTML if available, otherwise build from template fields
            const html = tpl.customHtml ? tpl.customHtml : buildEmailHTML(tpl, 'Preview');

            const iframe = document.createElement('iframe');
            iframe.style.cssText = 'width:200%;max-width:none;height:200%;border:none;transform:scale(0.5);transform-origin:top left;pointer-events:none;display:block';
            iframe.loading = 'lazy';
            iframe.tabIndex = -1;
            wrap.innerHTML = '';
            wrap.appendChild(iframe);
            iframe.title = tpl.name;
            iframe.setAttribute('sandbox','');
            iframe.srcdoc = html;
        }

        // ── PREVIEW MODAL ──────────────────────────────────────────
        function openPreview(id) {
            const tpl = allTemplates().find(t => t.id === id);
            if (!tpl) return;
            activeTplId = id;

            document.getElementById('modal-title').textContent = tpl.name;
            document.getElementById('modal-cat-badge').textContent = tpl.category;
            document.getElementById('modal-cat-badge').style = catStyle(tpl.category);
            document.getElementById('modal-desc').textContent = tpl.desc;

            const tagsEl = document.getElementById('modal-tags');
            tagsEl.innerHTML = (tpl.tags || []).map(t => `<span class="card-tag">${esc(t)}</span>`).join('');

            document.getElementById('modal-details').innerHTML = `
    <div><i class="fa-solid fa-calendar" style="color:var(--text2);width:14px;text-align:center;margin-right:4px"></i> Added ${esc(tpl.createdAt || '—')}</div>
    <div><i class="fa-solid fa-font" style="color:var(--text2);width:14px;text-align:center;margin-right:4px"></i> ${esc(tpl.font)}</div>
  `;

            const iframe = document.getElementById('modal-preview-iframe');
            const html = tpl.customHtml ? tpl.customHtml : buildEmailHTML(tpl, 'Preview');
            iframe.setAttribute('sandbox','');
            iframe.srcdoc = html;
            iframe.style.width = '100%';

            const copyBtn = document.getElementById('modal-copy-html');
            const useBtn = document.getElementById('modal-use-tpl');
            const locked = isTemplateLocked(tpl);
            if (copyBtn) {
                copyBtn.disabled = locked;
                copyBtn.title = locked ? 'Upgrade your plan to copy this template HTML' : 'Copy HTML';
                copyBtn.style.opacity = locked ? '0.45' : '';
            }
            if (useBtn) {
                useBtn.innerHTML = locked
                    ? '<i class="fa-solid fa-lock"></i> Upgrade to Use'
                    : '<i class="fa-solid fa-wand-magic-sparkles"></i> Use Template';
            }
            document.getElementById('modal-preview').classList.add('open');
        }

        async function useTemplate(id) {
            const tpl = allTemplates().find(t => t.id === id);
            if (!tpl) return;
            if (isTemplateLocked(tpl)) {
                const go = typeof window.mpConfirm === 'function'
                    ? await window.mpConfirm({
                        title: currentPlanId === 'free' ? 'Upgrade to unlock templates' : 'Upgrade to unlock all templates',
                        message: currentPlanId === 'free'
                            ? `"${tpl.name}" is locked on the Free plan. Upgrade to ₹49 (3 essential templates), Campaign tools (₹449), or Unlimited to unlock templates.`
                            : `"${tpl.name}" is included in Campaign tools (₹449 / 30 days) and Unlimited plans. Your current plan includes the 3 essential templates.`,
                        confirmText: 'View plans',
                        cancelText: 'Maybe later'
                    })
                    : false;
                if (go) location.href = 'plans.html';
                return;
            }

            // For custom imported HTML templates, store raw HTML for the composer
            const existing = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}');
            const updated = {
                ...existing,
                title: tpl.title || tpl.name || '',
                greeting: tpl.greeting || '',
                body: tpl.body || '',
                btnText: tpl.btnText || '',
                btnUrl: tpl.btnUrl || '',
                signature: tpl.sig || '',
                footer: tpl.footer || '',
                orgName: tpl.org || '',
                orgUrl: tpl.orgUrl || '',
                banner: tpl.banner || 'none',
                showEventDetails: !!tpl.showEvent,
                eventDate: tpl.eDate || '',
                eventTime: tpl.eTime || '',
                eventLoc: tpl.eLoc || '',
                eventAgenda: tpl.agenda || '',
                btnColor: tpl.btn || '#4f8ef7',
                accentColor: tpl.accent || '#4f8ef7',
                bgColor: tpl.bg || '#ffffff',
                fontFamily: tpl.font || 'Arial, sans-serif',
                emailWidth: 600,
                template: tpl.category || 'event',
                // For custom-imported HTML: store raw HTML so composer can load it directly
                customHtml: tpl.customHtml || '',
                codeEdited: !!tpl.customHtml,
            };
            // Reuse an existing draft with the same template name instead of creating duplicates
            const existingDraft = (STATE.campaigns || []).find(c =>
              c && c.status === 'draft' && String(c.name || '').trim().toLowerCase() === String(tpl.name || '').trim().toLowerCase()
            );
            const draft = mapMetaToCampaign(updated, existingDraft
              ? { ...existingDraft, name: tpl.name, status: 'draft', updated_at: new Date().toISOString() }
              : { id: uid(), name: tpl.name, status: 'draft', sent_count: 0, failed_count: 0, progress_index: 0 }
            );
            if (!await saveCampaignRemote(draft)) return;
            if (existingDraft) {
              const idx = STATE.campaigns.findIndex(c => c.id === existingDraft.id);
              if (idx >= 0) STATE.campaigns[idx] = draft;
            } else {
              STATE.campaigns.unshift(draft);
            }
            saveCampaignsToLocalStorage();
            localStorage.setItem('mf_active_campaign_id',draft.id);
            saveComposerMeta(updated);
            window.location.href = 'composer.html';
        }

        // ── FAVOURITE ──────────────────────────────────────────────
        function toggleFav(id) {
            if (favorites.has(id)) favorites.delete(id);
            else favorites.add(id);
            saveFavs();
            const btn = document.querySelector(`[data-fav="${id}"]`);
            if (btn) {
                const isFav = favorites.has(id);
                btn.classList.toggle('active', isFav);
                btn.innerHTML = `<i class="fa-${isFav ? 'solid' : 'regular'} fa-heart"></i>`;
            }
        }

        // ── DELETE CUSTOM ──────────────────────────────────────────
        async function deleteCustomTemplate(id) {
            if (!(await window.mpConfirm({ title: 'Delete custom template?', message: 'This custom template will be removed from your library.', confirmText: 'Delete template', danger: true }))) return;
            customTemplates = customTemplates.filter(t => t.id !== id);
            localStorage.setItem(templateStorageKey('mf_custom_templates'), JSON.stringify(customTemplates));
            showToast('Template deleted.', 'warn');
            renderGrid();
        }

        // ── IMPORT MODAL ───────────────────────────────────────────
        function openImportModal() {
            document.getElementById('modal-import').classList.add('open');
        }

        // ── VIEWPORT TOGGLE (MODAL) ────────────────────────────────
        document.querySelectorAll('.modal-vp-btn').forEach(btn => {
            btn.addEventListener('click', function () {
                document.querySelectorAll('.modal-vp-btn').forEach(b => b.classList.remove('active'));
                this.classList.add('active');
                const iframe = document.getElementById('modal-preview-iframe');
                iframe.style.width = this.dataset.vp === 'mobile' ? '390px' : '100%';
            });
        });

        // ── INIT ───────────────────────────────────────────────────
        document.addEventListener('DOMContentLoaded', () => {
            renderGrid();

            // Category filter
            document.querySelectorAll('.cat-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    activeFilter = btn.dataset.cat;
                    renderGrid();
                });
            });

            // Search
            document.getElementById('tpl-search-input').addEventListener('input', debounce(function () {
                searchQuery = this.value.trim();
                renderGrid();
            }, 180));

            // Sort
            document.getElementById('tpl-sort').addEventListener('change', function () {
                sortMode = this.value;
                renderGrid();
            });

            // View toggle
            document.getElementById('view-grid').addEventListener('click', () => {
                viewMode = 'grid';
                document.getElementById('view-grid').classList.add('active');
                document.getElementById('view-list').classList.remove('active');
                renderGrid();
            });
            document.getElementById('view-list').addEventListener('click', () => {
                viewMode = 'list';
                document.getElementById('view-list').classList.add('active');
                document.getElementById('view-grid').classList.remove('active');
                renderGrid();
            });

            // Card click → open preview
            document.getElementById('templates-grid').addEventListener('click', e => {
                const card = e.target.closest('.tpl-card-item');
                if (e.target.closest('#create-tpl-card')) return openImportModal();
                if (!card?.dataset.id) return;
                const id = card.dataset.id;
                switch (e.target.closest('[data-action]')?.dataset.action) {
                    case 'useTemplate': return useTemplate(id);
                    case 'toggleFav': return toggleFav(id);
                    case 'deleteCustomTemplate': return deleteCustomTemplate(id);
                    default: openPreview(id);
                }
            });

            // Modal: close
            document.getElementById('modal-close').addEventListener('click', () => {
                document.getElementById('modal-preview').classList.remove('open');
                activeTplId = null;
            });
            document.getElementById('modal-preview').addEventListener('click', e => {
                if (e.target === document.getElementById('modal-preview')) {
                    document.getElementById('modal-preview').classList.remove('open');
                }
            });

            // Modal: use
            document.getElementById('modal-use-tpl').addEventListener('click', () => {
                if (activeTplId) useTemplate(activeTplId);
            });

            // Modal: copy HTML
            document.getElementById('modal-copy-html').addEventListener('click', () => {
                if (!activeTplId) return;
                const tpl = allTemplates().find(t => t.id === activeTplId);
                if (!tpl) return;
                if (isTemplateLocked(tpl)) {
                    showToast('Upgrade your plan to copy HTML from locked templates.', 'warn');
                    return;
                }
                navigator.clipboard.writeText(tpl.customHtml || buildEmailHTML(tpl)).then(() => showToast('HTML copied!'));
            });

            // Header buttons
            document.getElementById('btn-create-tpl').addEventListener('click', openImportModal);
            document.getElementById('btn-import-tpl').addEventListener('click', openImportModal);
            document.getElementById('btn-quick-send').addEventListener('click', () => window.location.href = 'broadcast.html');
            document.getElementById('btn-export-csv')?.addEventListener('click', () => showToast('Export from Members tab.', 'warn'));

            // Import modal: close
            document.getElementById('import-modal-close').addEventListener('click', () => {
                document.getElementById('modal-import').classList.remove('open');
            });
            document.getElementById('import-modal-cancel').addEventListener('click', () => {
                document.getElementById('modal-import').classList.remove('open');
            });
            document.getElementById('modal-import').addEventListener('click', e => {
                if (e.target === document.getElementById('modal-import')) document.getElementById('modal-import').classList.remove('open');
            });

            // Import: file picker
            document.getElementById('html-file-input').addEventListener('change', function () {
                const file = this.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = e => {
                    document.getElementById('import-html-code').value = e.target.result;
                    if (!document.getElementById('import-tpl-name').value) {
                        document.getElementById('import-tpl-name').value = file.name.replace(/\.(html|htm)$/i, '');
                    }
                };
                reader.readAsText(file);
            });

            // Import: drop zone drag
            const dz = document.getElementById('html-drop-zone');
            dz.addEventListener('click', () => document.getElementById('html-file-input').click());
            ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
            ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
            dz.addEventListener('drop', e => {
                const file = e.dataTransfer.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = ev => { document.getElementById('import-html-code').value = ev.target.result; };
                reader.readAsText(file);
            });

            // Import: confirm save
            document.getElementById('btn-confirm-import').addEventListener('click', () => {
                const name = document.getElementById('import-tpl-name').value.trim();
                const code = document.getElementById('import-html-code').value.trim();
                if (!name) { showToast('Please enter a template name.', 'warn'); return; }
                if (!code) { showToast('Please paste or upload HTML.', 'warn'); return; }

                const newTpl = {
                    id: 'custom_' + Date.now(),
                    name,
                    category: 'custom',
                    tags: ['custom', 'imported'],
                    desc: 'A custom imported HTML template.',
                    uses: 0,
                    stars: 5,
                    pro: false,
                    accent: '#4f8ef7',
                    btn: '#4f8ef7',
                    bg: '#ffffff',
                    font: 'Arial, sans-serif',
                    title: name,
                    greeting: 'Hi {{Name}},',
                    body: '',
                    btnText: '',
                    btnUrl: '',
                    sig: '',
                    footer: '',
                    org: 'Ascent Circle',
                    orgUrl: 'https://ascentcircle.in',
                    showEvent: false,
                    banner: 'none',
                    customHtml: code,
                    createdAt: new Date().toISOString().slice(0, 10),
                };

                customTemplates.push(newTpl);
                localStorage.setItem(templateStorageKey('mf_custom_templates'), JSON.stringify(customTemplates));
                document.getElementById('import-html-code').value = '';
                document.getElementById('import-tpl-name').value = '';
                document.getElementById('modal-import').classList.remove('open');
                showToast(`Template "${name}" saved!`);
                activeFilter = 'custom';
                document.querySelectorAll('.cat-btn').forEach(b => b.classList.toggle('active', b.dataset.cat === 'custom'));
                renderGrid();
            });

            // Profile clear
            document.getElementById('pd-clear')?.addEventListener('click', async () => {
                if (await window.mpConfirm({ title: 'Clear browser data?', message: 'This clears locally cached MailPilot data in this browser and reloads the page.', confirmText: 'Clear & reload', danger: true })) { localStorage.clear(); location.reload(); }
            });
        });


// ── Personal Saved Templates (server + Supabase app_kv) ──────
async function loadServerSavedTemplates() {
    const section = document.getElementById('my-templates-section');
    const grid = document.getElementById('my-templates-grid');
    if (!section || !grid) return;
    section.style.display = '';
    grid.setAttribute('aria-busy', 'true');
    grid.innerHTML = '<div class="skeleton-card"><span class="skeleton skeleton-line"></span><p style="margin-top:18px"><span class="skeleton skeleton-line skeleton-name"></span></p></div><div class="skeleton-card"><span class="skeleton skeleton-line skeleton-short"></span><p style="margin-top:18px"><span class="skeleton skeleton-line"></span></p></div>';
    try {
        const headers = await getAuthHeaders();
        const res = await fetchAllPages(`${window.API_BASE_URL}/api/templates`, { headers });
      if (!res.ok) throw new Error('Saved templates are unavailable.');
        const data = await res.json().catch(() => ({}));
        if (!data.success) throw new Error(data.error || 'Saved templates are unavailable.');
        const list = Array.isArray(data?.data) ? data.data : [];
      grid.removeAttribute('aria-busy');
      if (!list.length) {
        grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-layer-group" aria-hidden="true"></i><strong>No saved templates yet</strong><p>Save a design in the composer to keep a reusable template here.</p><a class="btn btn-outline btn-sm" href="composer.html">Open composer</a></div>';
        return;
      }
        grid.innerHTML = list.map(t => `
          <div class="tpl-card-item" style="padding:1rem;display:flex;flex-direction:column;gap:0.6rem;border:1px solid var(--border);border-radius:12px;background:var(--bg2)">
            <div style="display:flex;justify-content:space-between;align-items:start;gap:0.5rem">
              <strong style="font-size:0.95rem">${esc(t.name)}</strong>
              <span class="badge badge-blue">${esc(t.category || 'Custom')}</span>
            </div>
            <div style="font-size:0.78rem;color:var(--text2)">${esc(t.subject || 'No default subject')}</div>
            <div style="display:flex;gap:0.4rem;margin-top:auto">
              <button type="button" class="btn btn-primary btn-sm" data-use-saved="${esc(t.id)}">Use in Composer</button>
              <button type="button" class="btn btn-outline btn-sm" data-del-saved="${esc(t.id)}" style="color:var(--red2)">Delete</button>
            </div>
          </div>
        `).join('');
        grid.querySelectorAll('[data-use-saved]').forEach(btn => {
            btn.addEventListener('click', () => {
                const tpl = list.find(x => x.id === btn.dataset.useSaved);
                if (!tpl) return;
                const meta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}');
                meta.subject = tpl.subject || meta.subject || '';
                meta.customHtml = tpl.html;
                meta.codeEdited = true;
                saveComposerMeta(meta);
                location.href = 'composer.html';
            });
        });
        grid.querySelectorAll('[data-del-saved]').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!(await window.mpConfirm({ title: 'Delete saved template?', message: 'This saved template will be permanently removed.', confirmText: 'Delete template', danger: true }))) return;
                const card = btn.closest('.tpl-card-item');
                const next = card?.nextSibling;
                card?.remove();
                if (!grid.querySelector('.tpl-card-item')) grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><i class="fa-solid fa-layer-group" aria-hidden="true"></i><strong>No saved templates yet</strong><p>Save a design in the composer to keep a reusable template here.</p><a class="btn btn-outline btn-sm" href="composer.html">Open composer</a></div>';
                const h = await getAuthHeaders();
                try {
                  const response = await fetch(`${window.API_BASE_URL}/api/templates/${encodeURIComponent(btn.dataset.delSaved)}`, { method: 'DELETE', headers: h });
                  if (!response.ok) throw new Error('Could not delete this template.');
                  showToast('Template deleted.');
                } catch (error) {
                  if (card) {
                    grid.querySelector('.empty-state')?.remove();
                    grid.insertBefore(card, next?.parentNode === grid ? next : null);
                  }
                  showToast(error.message || 'Could not delete this template.', 'err');
                }
            });
        });
    } catch (error) {
        grid.removeAttribute('aria-busy');
        renderRetryState(grid, {
            title: 'Templates could not load',
            message: error.message || 'Check your connection and retry.',
            onRetry: loadServerSavedTemplates
        });
    }
}
document.addEventListener('DOMContentLoaded', loadServerSavedTemplates);
