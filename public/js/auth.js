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
