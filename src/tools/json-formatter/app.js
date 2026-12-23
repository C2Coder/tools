// Format, minify and check JSON.
const INDENT = { 2: '  ', 4: '    ', tab: '\t', min: '' };
let errPos = 0;

function run() {
  const src = $('#in').value, err = $('#err');
  err.hidden = true;
  $('#out').value = $('#info').textContent = '';
  if (!src.trim()) return;
  try {
    const out = printJson(parseJson(src, $('#len').checked), INDENT[indSeg.get()], $('#sort').checked);
    const size = s => new TextEncoder().encode(s).length.toLocaleString(LANG);
    $('#out').value = out;
    $('#info').textContent = `${size(src)} B → ${size(out)} B`;
  } catch (e) {
    if (!e.key) throw e;
    errPos = e.pos;
    const found = e.ch === undefined || e.key === 'end' ? '' : ' ' + t('js.found', { c: e.ch === '\n' ? '\\n' : e.ch });
    err.innerHTML = `<button type="button" class="lnk" id="go">${t('js.at', { l: e.line, c: e.col })}</button>: ${escHtml(t('js.e.' + e.key) + found)}`;
    err.hidden = false;
  }
}

const indSeg = seg('ind', run);
let timer;
$('#in').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 100); });
$('#len').addEventListener('input', run);
$('#sort').addEventListener('input', run);
$('#err').addEventListener('click', e => {
  if (e.target.id !== 'go') return;
  const el = $('#in'), lh = parseFloat(getComputedStyle(el).lineHeight);
  el.focus();
  el.setSelectionRange(errPos, errPos + 1);
  el.scrollTop = (el.value.slice(0, errPos).split('\n').length - 4) * lh;
});
run();
