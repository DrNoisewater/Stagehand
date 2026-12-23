/**
 * 4.62.1: marks <body> while the play screen or Jam is up: hw-showing, hw-whole (not the edit screen's small preview)
 * and jam-showing, for the styles. They used to ask body:has(.highway:not([hidden])): with that, any element added
 * anywhere made the browser work out the whole page's look again (nearly all its time while a song played at the list).
 */
export function marksBody(root) {
  const is = (c) => root.classList.contains(c);
  const paint = () => {
    const up = !root.hidden;
    const b = document.body.classList;
    if (is('jam')) return void b.toggle('jam-showing', up);
    b.toggle('hw-showing', up);
    b.toggle('hw-whole', up && !is('hw-preview'));
  };
  // (told before the next picture is drawn)
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['hidden', 'class'] });
  paint();
}
