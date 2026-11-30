(function () {
  const KEY = 'pico-store-view-v2';
  const shell = document.querySelector('[data-view-switch]');
  if (!shell) return;
  const page = shell.dataset.viewPage || document.documentElement.dataset.page || 'page';
  const fallback = shell.dataset.defaultView === 'list' ? 'list' : 'grid';
  const options = ['grid', 'list', 'compact'];
  const buttons = [...shell.querySelectorAll('[data-view]')];

  function read() {
    try {
      const stored = localStorage.getItem(`${KEY}:${page}`);
      return options.includes(stored) ? stored : fallback;
    } catch {
      return fallback;
    }
  }

  function apply(view) {
    document.body.dataset.view = view;
    for (const button of buttons) {
      const active = button.dataset.view === view;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  let view = read();
  apply(view);

  shell.addEventListener('click', event => {
    const button = event.target.closest('[data-view]');
    if (!button || !options.includes(button.dataset.view)) return;
    view = button.dataset.view;
    apply(view);
    try {
      localStorage.setItem(`${KEY}:${page}`, view);
    } catch {
      // Private mode: the view still applies for this visit.
    }
  });
})();
