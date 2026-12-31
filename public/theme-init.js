/* CSP-safe synchronous theme bootstrap loaded in <head> to prevent dark-mode FOUC. */
(function () {
  try {
    var root = document.documentElement;
    var stored = localStorage.getItem('nilefound_theme');
    var mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    var prefersDark = Boolean(mq && mq.matches);
    var isDark = stored === 'dark' ? true : stored === 'light' ? false : prefersDark;

    root.classList.toggle('dark', isDark);
    root.dataset.theme = stored === 'light' || stored === 'dark' ? stored : 'system';
    root.style.colorScheme = isDark ? 'dark' : 'light';

    if (isDark) {
      root.style.backgroundColor = '#141311';
      root.style.color = '#F5F1EA';
      if (typeof MutationObserver === 'function') {
        var observer = new MutationObserver(function () {
          if (!root.classList.contains('dark')) {
            root.style.backgroundColor = '';
            root.style.color = '';
            observer.disconnect();
          }
        });
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });
      }
    }

    if (mq && typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', function (event) {
        try {
          var current = localStorage.getItem('nilefound_theme');
          if (current === 'dark' || current === 'light') return;
          root.classList.toggle('dark', event.matches);
          root.dataset.theme = 'system';
          root.style.colorScheme = event.matches ? 'dark' : 'light';
        } catch {
          // Ignore storage access errors in restricted WebViews.
        }
      });
    }
  } catch {
    // Ignore storage / matchMedia errors in restricted WebViews.
  }
})();
