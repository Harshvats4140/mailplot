// Keep the section index available above the article on small screens.
(() => {
  const contents = document.querySelector('.contents details');
  const compact = window.matchMedia('(max-width: 850px)');
  const setLayout = () => { contents.open = !compact.matches; };
  setLayout();
  compact.addEventListener('change', setLayout);
  contents.addEventListener('click', event => {
    if (compact.matches && event.target.closest('a')) contents.open = false;
  });
})();
