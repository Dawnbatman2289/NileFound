(function () {
  var retryBtn = document.getElementById('retry-btn');
  var statusEl = document.getElementById('offline-status');

  if (retryBtn) {
    retryBtn.addEventListener('click', function () {
      retryBtn.disabled = true;
      retryBtn.textContent = 'Checking connection…';
      if (statusEl) {
        statusEl.textContent = 'Attempting to reconnect to NileFound…';
      }
      window.location.reload();
    });
  }

  window.addEventListener('online', function () {
    if (statusEl) {
      statusEl.textContent = 'Connection restored. Select Try again to load NileFound.';
    }
    if (retryBtn) {
      retryBtn.disabled = false;
      retryBtn.textContent = 'Try again';
    }
  });
})();
