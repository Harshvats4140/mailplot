// Reveal only the password attached to the selected control.
for (const input of document.querySelectorAll('.field-wrap input[type="password"]')) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'reveal-password';
  button.setAttribute('aria-controls', input.id);
  function update() {
    const hidden = input.type === 'password';
    button.setAttribute('aria-label', hidden ? 'Show password' : 'Hide password');
    button.innerHTML = '<svg class="mp-icon" aria-hidden="true"><use href="assets/icons.svg#' +
      (hidden ? 'eye' : 'eye-off') + '"/></svg>';
  }
  button.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    update();
  });
  update();
  input.after(button);
}

// The feature tour is manual so the copy stays still while users sign in.
const tour = document.querySelector('.stationery');
if (tour) {
  const heading = tour.querySelector('h2');
  const description = tour.querySelector('p');
  const slides = [
    [heading.textContent, description.textContent],
    ['Start with a template.', 'Choose a design, personalize it for each reader, and preview it on desktop and mobile.'],
    ['See what gets opened.', 'Review successful sends, failed deliveries, and opens for your recent campaigns.']
  ];
  const controls = tour.querySelectorAll('button');
  controls.forEach((button, index) => {
    button.addEventListener('click', () => {
      controls.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      [heading.textContent, description.textContent] = slides[index];
    });
  });
}
