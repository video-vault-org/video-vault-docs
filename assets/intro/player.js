document.querySelectorAll('.intro-film').forEach((figure) => {
  const play = figure.querySelector('.intro-play');
  const player = figure.querySelector('.intro-player');
  const close = figure.querySelector('.intro-close');

  const unload = function () {
    player.replaceChildren();
    close.hidden = true;
    play.hidden = false;
  };

  play.hidden = false;
  play.addEventListener('click', () => {
    const frame = document.createElement('iframe');
    frame.title = player.dataset.title;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.src = `https://www.youtube-nocookie.com/embed/${figure.dataset.videoId}?autoplay=1&playsinline=1&hl=${figure.closest('main').lang}`;
    play.hidden = true;
    close.hidden = false;
    player.replaceChildren(frame);
    frame.focus({ preventScroll: true });
  });

  close.addEventListener('click', () => {
    unload();
    play.focus({ preventScroll: true });
  });

  window.addEventListener('pagehide', unload);

  // Language switches in the bilingual source page do not navigate away.
  const main = figure.closest('main');
  new MutationObserver(() => {
    if (main.hidden) unload();
  }).observe(main, { attributes: true, attributeFilter: ['hidden'] });
});
