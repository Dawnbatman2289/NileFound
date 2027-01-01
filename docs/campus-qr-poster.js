/**
 * CSP-safe print handler for docs/campus-qr-poster.html.
 * Works both when served over HTTPS with strict CSP and offline via file://.
 */
const printButton = document.getElementById('print-poster-btn');
if (printButton) {
  printButton.addEventListener('click', () => {
    window.print();
  });
}
