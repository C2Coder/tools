// Landing page: filter the tool cards.
const q = document.getElementById('q');
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
q.addEventListener('input', () => {
  const terms = norm(q.value).split(/\s+/).filter(Boolean);
  let shown = 0;
  document.querySelectorAll('.card').forEach(c => {
    const ok = terms.every(t => norm(c.dataset.q).includes(t));
    c.hidden = !ok;
    shown += ok;
  });
  document.getElementById('empty').hidden = shown > 0;
});
