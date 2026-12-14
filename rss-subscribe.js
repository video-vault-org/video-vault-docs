const initializeRssSubscription = function () {
  document.querySelectorAll('[data-rss-subscribe]').forEach((button) => {
    const dialog = document.getElementById(button.dataset.rssSubscribe);
    if (!dialog || typeof dialog.showModal !== 'function') return;
    const input = dialog.querySelector('[data-rss-address]');
    const status = dialog.querySelector('[data-rss-status]');
    const share = dialog.querySelector('[data-rss-share]');
    const english = dialog.lang === 'en';
    button.hidden = false;

    button.addEventListener('click', () => {
      status.textContent = '';
      dialog.showModal();
    });

    dialog.querySelector('[data-rss-close]').addEventListener('click', () => dialog.close());

    dialog.querySelector('[data-rss-copy]').addEventListener('click', async () => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(input.value);
        status.textContent = english ? 'Feed address copied.' : 'Feed-Adresse kopiert.';
      } catch {
        input.focus();
        input.select();
        status.textContent = english ? 'Please copy the selected feed address manually.' : 'Bitte kopiere die markierte Feed-Adresse manuell.';
      }
    });

    if (typeof navigator.share === 'function') {
      share.hidden = false;
      share.addEventListener('click', async () => {
        try {
          await navigator.share({ title: english ? 'VideoVault release feed' : 'VideoVault-Release-Feed', url: input.value });
        } catch (error) {
          if (error?.name !== 'AbortError') status.textContent = english ? 'Sharing is unavailable. Please copy the feed address instead.' : 'Teilen ist nicht verfügbar. Bitte kopiere stattdessen die Feed-Adresse.';
        }
      });
    }
  });
};

initializeRssSubscription();
