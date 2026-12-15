function installed() {
  document.documentElement.dataset.cinecorpSync = "1";
  window.dispatchEvent(new Event("cinecorp-installed"));
}
if (document.documentElement) installed();
else document.addEventListener("DOMContentLoaded", installed, { once: true });
