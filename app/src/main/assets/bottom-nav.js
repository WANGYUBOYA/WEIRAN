(() => {
  'use strict';
  const root = document.documentElement;
  const nav = document.querySelector('.bottom-nav');
  function measure() {
    root.style.setProperty('--dock-height', `${Math.ceil(nav.getBoundingClientRect().height)}px`);
  }
  measure();
  if (window.ResizeObserver) new ResizeObserver(measure).observe(nav);
  else window.addEventListener('resize', measure);

  // Some WebViews resize the layout viewport; others resize only visualViewport.
  const visual = window.visualViewport;
  const height = () => visual ? visual.height : window.innerHeight;
  let resting = height(), width = window.innerWidth, frame = 0;
  const textFields = 'textarea:not([readonly]), input:not([readonly]):is(:not([type]),[type=text],[type=search],[type=url],[type=email],[type=tel],[type=number],[type=password]), [contenteditable]:not([contenteditable=false])';
  function update() {
    frame = 0;
    const h = height(), editing = document.activeElement?.matches(textFields);
    const rotated = Math.abs(window.innerWidth - width) > 40;
    if (rotated || !editing) { resting = h; width = window.innerWidth; }
    const shrink = Math.max(resting, window.innerHeight) - h;
    root.toggleAttribute('data-dock-keyboard', !!editing && (!visual || Math.abs(visual.scale - 1) < .05) && shrink > Math.max(90, resting * .16));
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update); }
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
  window.addEventListener('resize', schedule);
  visual?.addEventListener('resize', schedule);
})();
