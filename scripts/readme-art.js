// Build self-contained full-3D animated SVG artwork for README.md.
// Every scene renders extruded isometric geometry, perspective-projected
// rotating 3D mail prisms, shadows, highlights, and animated data packets,
// plus a matching prefers-reduced-motion *-still.svg fallback.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name, format) => fs.readFileSync(path.join(root, 'public/assets', name), format);
const logo = read('mark.svg', 'utf8').replace('<svg ', '<svg width="56" height="56" ');
const sky = read('skyline.webp').toString('base64');

const escXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const COMMON_DEFS = `
  <linearGradient id="sky" x1="0" y1="0" x2="1" y2="0">
    <stop stop-color="#04194a"/>
    <stop offset=".38" stop-color="#073cb8" stop-opacity=".78"/>
    <stop offset=".72" stop-color="#003eae" stop-opacity=".18"/>
    <stop offset="1" stop-color="#04194a" stop-opacity=".28"/>
  </linearGradient>
  <linearGradient id="bg-deep" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="#07112b"/>
    <stop offset=".52" stop-color="#0d2254"/>
    <stop offset="1" stop-color="#0b3688"/>
  </linearGradient>
  <linearGradient id="bg-slate" x1="0" y1="0" x2="0" y2="1">
    <stop stop-color="#091536"/>
    <stop offset="1" stop-color="#061028"/>
  </linearGradient>
  <linearGradient id="pearl" x1="0" y1="0" x2=".8" y2="1">
    <stop stop-color="#ffffff"/>
    <stop offset="1" stop-color="#cfe4ff"/>
  </linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2=".4" y2="1">
    <stop stop-color="#fff6b0"/>
    <stop offset=".5" stop-color="#ffcf4a"/>
    <stop offset="1" stop-color="#e59a1a"/>
  </linearGradient>
  <linearGradient id="cyan" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="#9cf2ff"/>
    <stop offset="1" stop-color="#2ea8ff"/>
  </linearGradient>
  <linearGradient id="emerald" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="#6ef2be"/>
    <stop offset="1" stop-color="#179b68"/>
  </linearGradient>
  <linearGradient id="violet" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="#c8a8ff"/>
    <stop offset="1" stop-color="#6c45dc"/>
  </linearGradient>
  <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
    <stop stop-color="#ffffff" stop-opacity=".22"/>
    <stop offset="1" stop-color="#9bc1ff" stop-opacity=".04"/>
  </linearGradient>
  <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
    <feGaussianBlur stdDeviation="5" result="b"/>
    <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <filter id="soft-shadow" x="-30%" y="-30%" width="160%" height="160%">
    <feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#01081c" flood-opacity=".55"/>
  </filter>
`;

const COMMON_STYLE = `
  text{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,Helvetica,sans-serif}
  .trail{animation:flow 3.2s linear infinite}
  .pulse{animation:pulse 2.8s ease-in-out infinite}
  @keyframes flow{to{stroke-dashoffset:-100}}
  @keyframes pulse{0%,100%{opacity:.55}50%{opacity:1}}
  @media(prefers-reduced-motion:reduce){
    .trail,.pulse{animation:none}
    .moving{display:none}
    .still{display:inline}
  }
  @media(prefers-reduced-motion:no-preference){
    .still{display:none}
  }
`;

function stripMovingGroups(xml) {
  let out = xml;
  const openTag = '<g class="moving">';
  while (out.includes(openTag)) {
    const start = out.indexOf(openTag);
    let depth = 0;
    let i = start;
    while (i < out.length) {
      if (out.startsWith('<g', i) && (out[i + 2] === ' ' || out[i + 2] === '>')) {
        depth++;
        i += 2;
      } else if (out.startsWith('</g>', i)) {
        depth--;
        i += 4;
        if (depth === 0) {
          out = out.slice(0, start) + out.slice(i);
          break;
        }
      } else {
        i++;
      }
    }
    if (depth !== 0) break;
  }
  return out;
}

function render(file, title, height, inside) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1280" height="${height}" viewBox="0 0 1280 ${height}" role="img" aria-label="${title}">
  <defs>${COMMON_DEFS}<clipPath id="round-${file}"><rect width="1280" height="${height}" rx="28"/></clipPath></defs>
  <style>${COMMON_STYLE}</style>
  <g clip-path="url(#round-${file})">${inside}</g>
  <rect x=".75" y=".75" width="1278.5" height="${height - 1.5}" rx="28" fill="none" stroke="#85baff" stroke-opacity=".22" stroke-width="1.5"/>
</svg>`;
  fs.writeFileSync(path.join(root, 'docs', file + '.svg'), svg + '\n');
  const still = stripMovingGroups(
    svg.replace(/<style>[\s\S]*?<\/style>/, `<style>text{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,Helvetica,sans-serif}</style>`)
  );
  fs.writeFileSync(path.join(root, 'docs', file + '-still.svg'), still + '\n');
}

// ── 3D PRIMITIVES ────────────────────────────────────────────────────────────
const sparkle = (x, y, s = 1, color = '#ffdf70') =>
  `<path transform="translate(${x} ${y}) scale(${s})" fill="${color}" d="M0-14Q1-1 12 0Q1 1 0 14Q-1 1-12 0Q-1-1 0-14"/>`;

// Extruded isometric 3D box centered at (cx, cy) with half-width w, half-depth d, height h
function isoBox(cx, cy, w, d, h, topFill, leftFill, rightFill, stroke = '#ffffff26') {
  const top = `${cx},${cy - d - h} ${cx + w},${cy - h} ${cx},${cy + d - h} ${cx - w},${cy - h}`;
  const left = `${cx - w},${cy - h} ${cx},${cy + d - h} ${cx},${cy + d} ${cx - w},${cy}`;
  const right = `${cx},${cy + d - h} ${cx + w},${cy - h} ${cx + w},${cy} ${cx},${cy + d}`;
  const shadow = `${cx},${cy + d + 10} ${cx + w + 6},${cy + 8} ${cx},${cy - d + 10} ${cx - w - 6},${cy + 8}`;
  return `
    <polygon points="${shadow}" fill="#020817" opacity=".42"/>
    <polygon points="${left}" fill="${leftFill}" stroke="${stroke}" stroke-width=".8"/>
    <polygon points="${right}" fill="${rightFill}" stroke="${stroke}" stroke-width=".8"/>
    <polygon points="${top}" fill="${topFill}" stroke="${stroke}" stroke-width="1"/>
  `;
}

// Bobbing wrapper for subtle 3D levitation animation
function bob(content, dy = 8, dur = 4.2, delay = 0) {
  const anim = `<animateTransform attributeName="transform" type="translate" values="0 0;0 -${dy};0 0" dur="${dur}s" begin="${delay}s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" keyTimes="0;.5;1"/>`;
  return `<g class="still">${content}</g><g class="moving">${content}${anim}</g>`;
}

// Animated glowing data packet travelling along an SVG path
function packet(pathId, color, dur = 3.2, begin = 0, r = 5) {
  return `<g class="moving">
    <circle r="${r}" fill="${color}" filter="url(#glow)">
      <animateMotion dur="${dur}s" begin="${begin}s" repeatCount="indefinite"><mpath href="#${pathId}"/></animateMotion>
    </circle>
  </g>`;
}

// Perspective-projected rotating 3D envelope prism
function mail3d(cx, cy, size, turn, seed, gold = false) {
  const points = [
    [-1, -.66, -.09], [1, -.66, -.09], [1, .66, -.09], [-1, .66, -.09],
    [-1, -.66, .09], [1, -.66, .09], [1, .66, .09], [-1, .66, .09],
    [0, -.09, .10], [0, .18, .17]
  ];
  const faces = [
    [[3, 2, 6, 7], gold ? '#b8700a' : '#4a72d4'],
    [[0, 3, 7, 4], gold ? '#d9901c' : '#89b4ff'],
    [[1, 2, 6, 5], gold ? '#c98014' : '#6f99f0'],
    [[4, 5, 6, 7], gold ? '#efa92e' : '#b8d7ff'],
    [[7, 8, 6], gold ? '#ffd159' : 'url(#pearl)'],
    [[4, 5, 9], gold ? 'url(#gold)' : 'url(#pearl)']
  ];
  const frames = Array.from({ length: 25 }, (_, i) => {
    const t = (i / 24) * Math.PI * 2 + seed;
    const a = turn + 0.34 * Math.cos(t);
    const b = -0.26 + 0.12 * Math.sin(t);
    const c = turn * 0.42 + 0.09 * Math.sin(t);
    return points.map(([x, y, z]) => {
      const xx = x * Math.cos(a) - z * Math.sin(a);
      const zz = x * Math.sin(a) + z * Math.cos(a);
      const yy = y * Math.cos(b) - zz * Math.sin(b);
      const k = size / (1 - (y * Math.sin(b) + zz * Math.cos(b)) * 0.18);
      return [
        (cx + k * (xx * Math.cos(c) - yy * Math.sin(c))).toFixed(1),
        (cy + size * 0.25 * Math.sin(t) + k * (xx * Math.sin(c) + yy * Math.cos(c))).toFixed(1)
      ].join(',');
    });
  });
  const make = (moving) => faces.map(([ids, fill]) => {
    const poses = frames.map(pts => ids.map(i => pts[i]).join(' '));
    return `<polygon fill="${fill}" stroke="${gold ? '#fff2b055' : '#ffffff44'}" stroke-width=".6" points="${poses[0]}">${
      moving ? `<animate attributeName="points" values="${poses.join(';')}" dur="${5.8 + (seed % 2.4)}s" repeatCount="indefinite"/>` : ''
    }</polygon>`;
  }).join('');
  return `<g class="still">${make(false)}</g><g class="moving">${make(true)}</g>`;
}

// Perspective floor grid for true 3D depth
function floorGrid(y0, h, w = 1280, color = '#7eb2ff') {
  const lines = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    const y = y0 + Math.pow(t, 1.8) * h;
    lines.push(`<line x1="0" y1="${y.toFixed(1)}" x2="${w}" y2="${y.toFixed(1)}" stroke="${color}" stroke-opacity="${(0.05 + t * 0.14).toFixed(2)}" stroke-width="1"/>`);
  }
  const vx = w / 2, vy = y0 - 110;
  for (let j = -9; j <= 9; j++) {
    const bx = vx + j * 125;
    const tx = vx + (bx - vx) * ((y0 - vy) / (y0 + h - vy));
    lines.push(`<line x1="${tx.toFixed(1)}" y1="${y0}" x2="${bx.toFixed(1)}" y2="${y0 + h}" stroke="${color}" stroke-opacity=".1" stroke-width="1"/>`);
  }
  return lines.join('');
}

// ── 1. HERO (560px) ──────────────────────────────────────────────────────────
render('hero', 'MailPilot Studio — Full 3D Email Workspace', 560, `
  <rect width="1280" height="560" fill="#052160"/>
  <image width="1280" height="560" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/webp;base64,${sky}"/>
  <rect width="1280" height="560" fill="url(#sky)"/>
  ${floorGrid(420, 140, 1280, '#a8d1ff')}

  <!-- Floating 3D Glass Telemetry Card -->
  ${bob(`
  <g transform="translate(888 188) skewY(-8)" filter="url(#soft-shadow)">
    <rect x="0" y="0" width="290" height="196" rx="18" fill="#0b1f4e" fill-opacity=".86" stroke="#85c4ff" stroke-opacity=".45" stroke-width="1.4"/>
    <rect x="0" y="0" width="290" height="36" rx="18" fill="url(#glass)"/>
    <circle cx="20" cy="18" r="4.5" fill="#ff6b6b"/><circle cx="35" cy="18" r="4.5" fill="#ffd93d"/><circle cx="50" cy="18" r="4.5" fill="#4ce098"/>
    <text x="68" y="23" fill="#dbeaff" font-size="12" font-weight="700" letter-spacing=".4">LIVE CAMPAIGN ANALYTICS</text>
    <text x="20" y="64" fill="#8eb4f0" font-size="11" font-weight="600">OPEN RATE</text>
    <text x="20" y="92" fill="#ffffff" font-size="28" font-weight="800">68.4%</text>
    <text x="155" y="64" fill="#8eb4f0" font-size="11" font-weight="600">CLICK RATE</text>
    <text x="155" y="92" fill="#ffdf6b" font-size="28" font-weight="800">24.9%</text>
    ${[34, 52, 44, 68, 58, 84, 72, 92, 78].map((v, i) => `
      <rect x="${22 + i * 28}" y="${178 - v * .65}" width="16" height="${v * .65}" rx="4" fill="${i === 7 ? 'url(#gold)' : 'url(#cyan)'}" opacity="${i === 7 ? 1 : 0.78}"/>
    `).join('')}
  </g>
  `, 10, 4.8, 0.2)}

  <!-- Brand & Copy -->
  <g transform="translate(66 56)">${logo}</g>
  <text x="136" y="96" fill="white" font-size="31" letter-spacing="-1.4" font-weight="800">MailPilot <tspan font-weight="400" fill="#c9e0ff">Studio</tspan></text>
  <g font-size="82" font-weight="800" fill="white" letter-spacing="-4">
    <text x="64" y="232">Give your</text>
    <text x="64" y="316">emails <tspan fill="#ffdf6b" style="font-family:Georgia,serif;font-style:italic;letter-spacing:-2px">wings.</tspan></text>
  </g>
  <text x="68" y="378" fill="#dcebff" font-size="23" font-weight="500">1-Click Gmail · Outlook · Zoho · 3D Composer · Live Analytics</text>

  <!-- 3D Pill Badges -->
  ${[
    ['FREE TO START', 68, 138, '#179b68'],
    ['HTTPS PORT 443', 218, 152, '#2453dd'],
    ['4-ROLE IAM', 382, 122, '#6c45dc'],
    ['PWA INSTALLABLE', 516, 156, '#c98014']
  ].map(([txt, x, w, fill]) => `
    <g transform="translate(${x} 414)">
      <rect y="5" width="${w}" height="34" rx="17" fill="#020817" opacity=".45"/>
      <rect width="${w}" height="34" rx="17" fill="${fill}" stroke="#ffffff55" stroke-width="1"/>
      <text x="${w / 2}" y="22" text-anchor="middle" fill="#fff" font-size="11.5" font-weight="800" letter-spacing=".8">${txt}</text>
    </g>
  `).join('')}

  <!-- Flight Arcs & 3D Envelopes -->
  <path id="hero-arc" class="trail" d="M510 120C645 215 620 8 830 112" fill="none" stroke="#c5eaff" stroke-dasharray="6 6" stroke-width="2.2" opacity=".72"/>
  ${packet('hero-arc', '#ffdf6b', 3.4, 0, 5)}
  ${mail3d(550, 126, 30, 0.52, 0.6)}
  ${mail3d(790, 88, 28, -0.45, 2.1, true)}
  ${mail3d(1204, 126, 35, -0.5, 0, true)}
  ${mail3d(790, 444, 24, 0.4, 1.4)}
  ${sparkle(1134, 62, 1.05)}${sparkle(660, 248, 0.85)}${sparkle(602, 54, 0.6)}${sparkle(1206, 405, 1.1)}
`);

// ── 2. 3D FEATURE PEDESTALS (380px) ──────────────────────────────────────────
const featureCards = [
  ['Composer Pro', '1-click themes, inline\nsignatures & Block Builder', 'url(#cyan)', '#1864ab', '#0f4175', 'DESIGN'],
  ['1-Click OAuth', 'Gmail, Outlook & Zoho\nover free HTTPS port 443', 'url(#gold)', '#b8760e', '#804f06', 'SEND'],
  ['Live Analytics', 'Per-campaign open rate,\nclick tracking & CTR', 'url(#emerald)', '#0d6f49', '#08472e', 'TRACK'],
  ['Automations', 'Welcome & birthday drips,\nA/B tests & scheduling', 'url(#violet)', '#4f2fa6', '#331d73', 'FLOW'],
  ['4-Role IAM', 'Owner, Admin, per-campaign\nManager & isolated User', '#ff99aa', '#9b2d47', '#691b2d', 'ACCESS'],
  ['Strict Isolation', 'Private member lists, RFC\n8058 unsubscribe & AES-GCM', '#90d0ff', '#1c569e', '#113766', 'SECURE']
];
render('features-3d', 'MailPilot Studio 3D Feature Modules', 390, `
  <rect width="1280" height="390" fill="url(#bg-deep)"/>
  ${floorGrid(220, 170, 1280, '#5f9aff')}
  <text x="640" y="48" text-anchor="middle" fill="#8bc2ff" font-size="12" font-weight="800" letter-spacing="3.2">ENGINEERED FOR MODERN EMAIL TEAMS</text>
  <text x="640" y="84" text-anchor="middle" fill="#ffffff" font-size="32" font-weight="800" letter-spacing="-1">Six Core Modules, Zero Paid APIs Required</text>
  ${featureCards.map(([title, sub, topCol, leftCol, rightCol, tag], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 228 + col * 412;
    const y = 178 + row * 144;
    const [l1, l2] = sub.split('\n');
    return bob(`
      <g transform="translate(${x} ${y})">
        ${isoBox(-118, 12, 46, 22, 24, topCol, leftCol, rightCol)}
        <text x="-118" y="2" text-anchor="middle" fill="#07112b" font-size="10" font-weight="900" letter-spacing=".5">${escXml(tag)}</text>
        <rect x="-56" y="-44" width="218" height="96" rx="16" fill="#0e2458" fill-opacity=".82" stroke="#85baff" stroke-opacity=".35" stroke-width="1.2"/>
        <text x="-38" y="-12" fill="#ffffff" font-size="19" font-weight="800">${escXml(title)}</text>
        <text x="-38" y="13" fill="#b8d4ff" font-size="13">${escXml(l1)}</text>
        <text x="-38" y="32" fill="#b8d4ff" font-size="13">${escXml(l2)}</text>
      </g>
    `, 5, 4.4 + (i % 3) * 0.4, i * 0.28);
  }).join('')}
`);

// ── 3. 3D WORKFLOW RUNWAY (276px) ────────────────────────────────────────────
const steps = [
  ['01', 'Connect', 'Gmail · Outlook · Zoho', '#3b82f6', '#1e4ea8', '#13316d'],
  ['02', 'Grow', 'CSV, Excel & signup forms', '#22b8cf', '#117488', '#0a4a58'],
  ['03', 'Design', 'Themes, blocks & signature', '#8b5cf6', '#5630a8', '#361d6e'],
  ['04', 'Deliver', 'Schedule, A/B & automate', '#f59e0b', '#b56e06', '#784702'],
  ['05', 'Learn', 'Opens, clicks & CTR', '#10b981', '#0b7854', '#064d36']
];
render('workflow', '3D Five-Stage Email Campaign Workflow', 276, `
  <rect width="1280" height="276" fill="url(#bg-deep)"/>
  ${floorGrid(125, 151, 1280, '#6ba4ff')}
  <path id="wf-arc" class="trail" fill="none" d="M128 118 Q256 42 384 118 T640 118 T896 118 T1152 118" stroke="#89c4ff" stroke-width="2.6" stroke-dasharray="7 6"/>
  ${packet('wf-arc', '#ffdf6b', 4.5, 0, 5.5)}
  ${packet('wf-arc', '#7ef2ff', 4.5, 2.2, 4.5)}
  ${steps.map(([num, name, desc, topC, leftC, rightC], i) => {
    const x = 128 + i * 256;
    return `
      <g>
        ${bob(isoBox(x, 152, 72, 28, 22, topC, leftC, rightC), 4, 4.1 + i * 0.2, i * 0.3)}
        ${mail3d(x, 96, 26, i % 2 ? -0.4 : 0.4, i * 0.8, i === 3)}
        <text x="${x}" y="196" text-anchor="middle" fill="#ffdf6b" font-size="11" font-weight="800" letter-spacing="1.6">STEP ${escXml(num)}</text>
        <text x="${x}" y="222" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="800">${escXml(name)}</text>
        <text x="${x}" y="246" text-anchor="middle" fill="#bdd6ff" font-size="13.5">${escXml(desc)}</text>
      </g>
    `;
  }).join('')}
`);

// ── 4. 3D ARCHITECTURE STACK (340px) ─────────────────────────────────────────
render('architecture-3d', 'MailPilot Studio 3D Cloud Architecture', 340, `
  <rect width="1280" height="340" fill="url(#bg-slate)"/>
  ${floorGrid(196, 144, 1280, '#4f8ef7')}
  <text x="640" y="42" text-anchor="middle" fill="#8bc2ff" font-size="12" font-weight="800" letter-spacing="3">PRODUCTION ARCHITECTURE</text>
  <text x="640" y="74" text-anchor="middle" fill="#ffffff" font-size="28" font-weight="800" letter-spacing="-.8">Free-Tier Full-Stack · HTTPS Port 443 Everywhere</text>

  <!-- Connector Paths -->
  <path id="arch-1" class="trail" d="M296 206 C410 156 470 156 544 192" fill="none" stroke="#6ec5ff" stroke-width="2.6" stroke-dasharray="6 6"/>
  <path id="arch-2" class="trail" d="M736 178 C820 138 890 138 966 156" fill="none" stroke="#6ef2be" stroke-width="2.6" stroke-dasharray="6 6"/>
  <path id="arch-3" class="trail" d="M736 220 C820 260 890 260 966 242" fill="none" stroke="#ffcf4a" stroke-width="2.6" stroke-dasharray="6 6"/>
  ${packet('arch-1', '#6ec5ff', 2.8, 0, 5)}
  ${packet('arch-2', '#6ef2be', 2.9, 0.7, 5)}
  ${packet('arch-3', '#ffcf4a', 2.6, 1.3, 5)}

  <!-- Vercel Frontend Cube -->
  ${bob(`
    ${isoBox(214, 240, 88, 36, 46, '#2a5bd7', '#153278', '#0d2152')}
    ${isoBox(214, 190, 62, 24, 14, '#70b8ff', '#2767b5', '#17457e')}
    <text x="214" y="286" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="800">Vercel Frontend</text>
    <text x="214" y="308" text-anchor="middle" fill="#a8c9ff" font-size="13">mailpilot.cv · PWA · CSP</text>
  `, 6, 4.4, 0)}

  <!-- Render Backend Tower -->
  ${bob(`
    ${isoBox(640, 244, 108, 44, 26, '#1f4fb0', '#122f6d', '#0b1e49')}
    ${isoBox(640, 214, 96, 38, 28, '#3876e8', '#1e4ea8', '#133372')}
    ${isoBox(640, 182, 84, 32, 24, 'url(#cyan)', '#1e68a8', '#144472')}
    <text x="640" y="138" text-anchor="middle" fill="#07112b" font-size="10.5" font-weight="900" letter-spacing=".8">EXPRESS</text>
    <text x="640" y="288" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="800">Render API Server</text>
    <text x="640" y="310" text-anchor="middle" fill="#a8c9ff" font-size="13">AES-256-GCM · HMAC · Scheduler</text>
  `, 7, 4.8, 0.4)}

  <!-- Supabase Cube -->
  ${bob(`
    ${isoBox(1056, 178, 86, 34, 30, 'url(#emerald)', '#0d6f49', '#07472e')}
    <text x="1056" y="136" text-anchor="middle" fill="#07112b" font-size="10.5" font-weight="900" letter-spacing=".6">SUPABASE</text>
    <text x="1056" y="206" text-anchor="middle" fill="#c9ffea" font-size="11.5" font-weight="700">Auth · Postgres · app_kv</text>
  `, 5, 4.2, 0.7)}

  <!-- HTTPS 443 Providers Cube -->
  ${bob(`
    ${isoBox(1056, 264, 86, 34, 28, 'url(#gold)', '#b5730b', '#7a4b03')}
    <text x="1056" y="224" text-anchor="middle" fill="#07112b" font-size="10" font-weight="900" letter-spacing=".5">HTTPS 443</text>
    <text x="1056" y="294" text-anchor="middle" fill="#ffe7a6" font-size="11.5" font-weight="700">Gmail · Outlook · Zoho · APIs</text>
  `, 5, 4.6, 1.1)}
`);

// ── 5. 3D 4-ROLE IAM PYRAMID (280px) ─────────────────────────────────────────
const iamRoles = [
  ['USER', 'Own workspace only\nAdd/remove own managers', 210, 224, 34, '#64748b', '#334155', '#1e293b', 0],
  ['MANAGER', 'Per-campaign access\nNo Admin Panel', 496, 224, 62, 'url(#emerald)', '#0d6f49', '#07472e', 1],
  ['ADMIN', 'Full Admin Panel\nRead-only IAM view', 782, 224, 92, 'url(#cyan)', '#1c63ad', '#103e70', 2],
  ['OWNER', 'Full control + sole\nglobal role editor', 1068, 224, 124, 'url(#gold)', '#b8760e', '#7a4b04', 3]
];
render('iam-3d', 'MailPilot 4-Role 3D IAM Hierarchy', 286, `
  <rect width="1280" height="286" fill="url(#bg-deep)"/>
  ${floorGrid(198, 88, 1280, '#72a8ff')}
  <text x="64" y="54" fill="#ffdf6b" font-size="12" font-weight="800" letter-spacing="2.8">IDENTITY &amp; ACCESS MANAGEMENT</text>
  <text x="64" y="88" fill="#ffffff" font-size="30" font-weight="800" letter-spacing="-.9">4-Role Ascending Access Model</text>
  <text x="64" y="114" fill="#b8d4ff" font-size="15">A person can be a regular User on their own campaigns and a Manager on someone else's.</text>
  ${iamRoles.map(([label, desc, x, y, h, topC, leftC, rightC, i]) => {
    const [d1, d2] = desc.split('\n');
    return bob(`
      ${isoBox(x, y, 76, 30, h, topC, leftC, rightC)}
      <text x="${x}" y="${y - h - 10}" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="900" letter-spacing="1.2">${label}</text>
      <text x="${x}" y="${y + 26}" text-anchor="middle" fill="#dcebff" font-size="12.5" font-weight="600">${d1}</text>
      <text x="${x}" y="${y + 44}" text-anchor="middle" fill="#9bc1ff" font-size="12">${d2}</text>
      ${i === 3 ? sparkle(x, y - h - 38, 1.15) : ''}
    `, 4 + i, 4.2 + i * 0.25, i * 0.35);
  }).join('')}
`);

// ── 6. 3D FOOTER (140px) ─────────────────────────────────────────────────────
render('footer', 'MailPilot Studio — Built by Ascent Circle', 140, `
  <rect width="1280" height="140" fill="url(#bg-slate)"/>
  ${floorGrid(66, 74, 1280, '#6ba4ff')}
  <path class="trail" stroke="#9edbff" stroke-width="2" stroke-dasharray="6 4" d="M0 96Q150 28 240 68T440 50M840 50Q1030 98 1120 56T1290 42" fill="none" opacity=".75"/>
  ${mail3d(88, 68, 28, 0.42, 0.3)}
  ${mail3d(1192, 68, 28, -0.42, 1.2, true)}
  ${sparkle(492, 68, 0.85)}${sparkle(788, 68, 0.85)}
  <text x="640" y="66" fill="white" font-weight="800" font-size="29" text-anchor="middle" letter-spacing="-.8">MailPilot <tspan font-weight="400" fill="#a8cbff">Studio</tspan></text>
  <text x="640" y="96" fill="#ffdf6b" font-size="13" font-weight="700" text-anchor="middle" letter-spacing="2.2">POWERED BY ASCENT CIRCLE</text>
`);

console.log('Generated 6 full-3D animated SVG scenes + reduced-motion stills in docs/');
