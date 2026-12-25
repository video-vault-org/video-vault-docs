document.querySelectorAll('.intro-film').forEach((figure) => {
  const link = figure.querySelector('a');
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    const video = figure.querySelector('template').content.querySelector('video').cloneNode(true);
    link.replaceWith(video);
    video.focus({ preventScroll: true });
    video.play().catch(() => {
      // Playback may require a second gesture on the native controls.
    });
  });
});
