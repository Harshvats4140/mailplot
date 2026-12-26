(() => {
  const updateCopyrightYear = () => {
    const year = String(new Date().getFullYear());
    document.querySelectorAll('.copyright-year').forEach(node => { node.textContent = year; });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateCopyrightYear, { once: true });
  else updateCopyrightYear();
})();
