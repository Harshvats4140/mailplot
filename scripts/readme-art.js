// Build self-contained SVG artwork. Each mail piece is a shallow 3D prism with
// separate faces for the folds, rotated and projected at each animation keyframe.
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=(name,format)=>fs.readFileSync(path.join(root,'public/assets',name),format);
const logo=read('mark.svg','utf8').replace('<svg ','<svg width="55" height="55" ');
const sky=read('skyline.webp').toString('base64');
function render(file,title,height,inside) {
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1280" height="${height}" viewBox="0 0 1280 ${height}" role="img" aria-label="${title}">
  <defs>
    <linearGradient id="sky"><stop stop-color="#062978"/><stop offset=".36" stop-color="#073cb8" stop-opacity=".64"/><stop offset=".64" stop-color="#003eae" stop-opacity="0"/></linearGradient>
    <linearGradient id="pearl" x2=".8" y2="1"><stop stop-color="white"/><stop offset="1" stop-color="#d9ebff"/></linearGradient>
    <linearGradient id="gold" x2=".4" y2="1"><stop stop-color="#fff5a6"/><stop offset="1" stop-color="#ffbf38"/></linearGradient>
    <linearGradient id="night" x2=".9" y2=".35"><stop stop-color="#10245c"/><stop offset="1" stop-color="#0d43b4"/></linearGradient>
    <clipPath id="round"><rect width="1280" height="${height}" rx="34"/></clipPath>
  </defs>
  <style>text{font-family:Arial,Helvetica,sans-serif} .trail{animation:flow 3s linear infinite} @keyframes flow{to{stroke-dashoffset:-100}} @media(prefers-reduced-motion:reduce){.trail{animation:none}.moving{display:none}.still{display:inline}} @media(prefers-reduced-motion:no-preference){.still{display:none}}</style>
  <g clip-path="url(#round)">${inside}</g>
</svg>`;
  fs.writeFileSync(path.join(root,'docs',file+'.svg'),svg+'\n');
  const still=svg.replace(/<style>[\s\S]*?<\/style>/,'<style>text{font-family:Arial,Helvetica,sans-serif}</style>')
    .replace(/<g class="moving">[\s\S]*?<\/g>/g,'');
  fs.writeFileSync(path.join(root,'docs',file+'-still.svg'),still+'\n');
}
function mail(cx,cy,size,turn,seed,gold=false){
  const points=[[-1,-.66,-.08],[1,-.66,-.08],[1,.66,-.08],[-1,.66,-.08],
    [-1,-.66,.08],[1,-.66,.08],[1,.66,.08],[-1,.66,.08],[0,-.09,.09],[0,.17,.15]];
  const faces=[[[3,2,6,7],'#668ae1'],[[0,3,7,4],'#9bc1ff'],[[1,2,6,5],'#83a3ee'],
    [[4,5,6,7],gold?'#eca730':'#b7d4ff'],[[7,8,6],gold?'#ffcd52':'url(#pearl)'],
    [[4,5,9],gold?'url(#gold)':'url(#pearl)']];
  const frames=Array.from({length:25},(_,i)=>{
    const t=i/24*Math.PI*2+seed, a=turn+.32*Math.cos(t), b=-.25+.11*Math.sin(t), c=turn*.42+.08*Math.sin(t);
    return points.map(([x,y,z])=>{
      const xx=x*Math.cos(a)-z*Math.sin(a), zz=x*Math.sin(a)+z*Math.cos(a);
      const yy=y*Math.cos(b)-zz*Math.sin(b);
      const k=size/(1-(y*Math.sin(b)+zz*Math.cos(b))*.17);
      return [(cx+k*(xx*Math.cos(c)-yy*Math.sin(c))).toFixed(1),
        (cy+size*.24*Math.sin(t)+k*(xx*Math.sin(c)+yy*Math.cos(c))).toFixed(1)].join(',');
    });
  });
  const make=moving=>faces.map(([ids,fill])=>{
    const poses=frames.map(pts=>ids.map(i=>pts[i]).join(' '));
    return `<polygon fill="${fill}" points="${poses[0]}">${moving?`<animate attributeName="points" values="${poses.join(';')}" dur="${6+seed}s" repeatCount="indefinite"/>`:''}</polygon>`;
  }).join('');
  return `<g class="still">${make(false)}</g><g class="moving">${make(true)}</g>`;
}
const sparkle=(x,y,s)=>`<path transform="translate(${x} ${y}) scale(${s})" fill="#ffdf70" d="M0-14Q1-1 12 0Q1 1 0 14Q-1 1-12 0Q-1-1 0-14"/>`;
render('hero','MailPilot Studio. Give your emails wings.',520,`
  <rect width="1280" height="520" fill="#0643b4"/>
  <image width="1280" height="520" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/webp;base64,${sky}"/>
  <rect width="1280" height="520" fill="url(#sky)"/>
  <g transform="translate(70 62)">${logo}</g>
  <text x="139" y="101" fill="white" font-size="32" letter-spacing="-1.6" font-weight="700">MailPilot <tspan font-weight="400">Studio</tspan></text>
  <g font-size="80" font-weight="bold" fill="white" letter-spacing="-4">
    <text x="66" y="226">Give your</text>
    <text x="66" y="307">emails <tspan fill="#ffdf6b" style="font-family:Georgia,serif;font-style:italic;letter-spacing:-3px">wings.</tspan></text>
  </g>
  <text x="71" y="373" fill="#fff" font-size="25">Design, automate and measure campaigns.</text>
  <path class="trail" d="M516 128C654 214 604 0 754 83" fill="none" stroke="#c5eaff" stroke-dasharray="5 5" stroke-width="2" opacity=".7"/>
  ${mail(548,139,31,.51,1)}${mail(1217,114,34,-.5,0,true)}
  ${sparkle(1136,67,1)}${sparkle(669,232,.9)}${sparkle(605,61,.6)}${sparkle(1186,335,1)}
`);
const steps=[['Connect','Choose a sender'],['Grow','Collect signups'],['Design','Build an email'],['Deliver','Schedule or automate'],['Learn','Compare results']];
render('workflow','From connected sender to campaign results',238,`
  <rect width="1280" height="238" fill="url(#night)"/>
  <path class="trail" fill="none" d="M-10 49Q80 12 148 79T394 79T640 79T886 79T1132 79T1378 79" stroke="#89baff" stroke-width="2.4" stroke-dasharray="6 6"/>
  ${steps.map(([name,description],i)=>{
    const x=148+246*i;
    return `<circle cx="${x}" cy="79" r="51" fill="#204fb6" stroke="#85baff" stroke-width="1.2"/>
      ${mail(x,79,31,i%2?-.37:.37,i*.7,i===3)}
      <g text-anchor="middle"><text x="${x}" y="170" font-size="26" font-weight="bold" fill="white">${name}</text>
      <text x="${x}" y="201" font-size="18" fill="#c9dcff">${description}</text></g>`;
  }).join('')}
`);
render('footer','MailPilot Studio by Ascent Circle',110,`
  <rect width="1280" height="110" fill="url(#night)"/>
  <path class="trail" stroke="#9edbff" stroke-width="2" stroke-dasharray="6 4" d="M0 90Q145 28 220 64T382 48C453 -14 283 -4 390 65Q439 93 500 55M855 52Q950 -18 1066 55T1290 41" fill="none"/>
  <text x="650" y="66" fill="white" font-weight="bold" font-size="26" text-anchor="middle" letter-spacing="-.75">MailPilot Studio</text>${mail(1200,65,28,-.4,.5,true)}
  ${sparkle(518,55,.8)}${sparkle(781,55,.8)}`);
