// Optional public installation branding. Never put secrets in this file.
// Use a short name, a local or HTTPS logo URL and a six-digit hex color.
const installationBrand = {name:'',logo:'',accent:''};
document.documentElement.classList.add('page-transition-enabled');
document.addEventListener('click', event => {
  const link = event.target.closest('a[href]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      link.target || link.hasAttribute('download') || link.relList.contains('external')) return;
  let destination;
  try { destination = new URL(link.href, location.href); } catch { return; }
  if (destination.origin !== location.origin || destination.pathname === location.pathname ||
      !/\.html?$/i.test(destination.pathname) || (destination.hash && destination.pathname === location.pathname)) return;
  event.preventDefault();
  document.documentElement.classList.add('page-leaving');
  setTimeout(() => location.assign(destination.href), 140);
});
window.addEventListener('pageshow', () => document.documentElement.classList.remove('page-leaving'));
document.addEventListener('DOMContentLoaded',()=>{
  const name=typeof installationBrand.name==='string'?installationBrand.name.trim().slice(0,48):'';
  const candidate=typeof installationBrand.logo==='string'?installationBrand.logo.trim():'';
  const logo=/^(?:\/[^/]|https:\/\/)/i.test(candidate)?candidate:'';
  const accent=installationBrand.accent;
  if(/^#[a-f0-9]{6}$/i.test(accent)){
    for(const token of ['--brand','--accent'])document.documentElement.style.setProperty(token,accent);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',accent);
  }
  if(name)document.title=document.title.replace('MailPilot Studio',name);
  if(logo)document.querySelector('link[rel=icon]')?.setAttribute('href',logo);
  for(const link of document.querySelectorAll('.sidebar-brand,.wordmark,.lp-brand,.legal-brand')){
    const img=link.querySelector('img');
    if(!img)continue;
    if(logo)img.src=logo;
    if(name){
      const text=document.createElement('span');
      text.textContent=name;
      text.style.cssText='min-width:0;overflow:hidden;text-overflow:ellipsis';
      link.setAttribute('aria-label',name);
      link.style.maxWidth='100%';
      link.replaceChildren(img,text);
    }
  }
});
