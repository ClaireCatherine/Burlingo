function rich(text, highlights) {
  const words = (highlights || []).filter(Boolean).sort((a, b) => b.length - a.length)
    .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = words.length ? new RegExp('(' + words.join('|') + ')(?![\\u102B-\\u103E])') : null;
  const styles = {
    '**': ['<b>', '</b>'], '*': ['<i>', '</i>'], '_': ['<i>', '</i>'],
    '__': ['<u>', '</u>'], '~~': ['<s>', '</s>'],
    '||': ['<button type="button" class="rich-spoiler" data-spoiler aria-label="Reveal spoiler" aria-pressed="false"><span aria-hidden="true">', '</span></button>']
  };
  const htmlTags = {
    b: ['<b>', '</b>'], strong: ['<strong>', '</strong>'],
    i: ['<i>', '</i>'], em: ['<em>', '</em>'], u: ['<u>', '</u>'],
    s: ['<s>', '</s>'], del: ['<del>', '</del>'], strike: ['<s>', '</s>'],
    mark: ['<mark>', '</mark>'], small: ['<small>', '</small>'],
    sub: ['<sub>', '</sub>'], sup: ['<sup>', '</sup>'],
    h1: ['<span class="rich-heading-1">', '</span>'],
    h2: ['<span class="rich-heading-2">', '</span>'],
    h3: ['<span class="rich-heading-3">', '</span>']
  };
  const markers = ['**', '__', '~~', '||', '*', '_'];
  const plain = value => {
    const parts = pattern ? value.split(pattern) : [value];
    return parts.map((part, i) => i % 2 ? `<mark data-say="${esc(part)}">${esc(part)}</mark>` : esc(part)).join('');
  };
  const render = nodes => nodes.map(node => {
    if (node.text != null) return plain(node.text);
    if (node.legacy) return TAGS[node.legacy][node.closing ? 1 : 0];
    if (node.html) return node.html === 'br' ? '<br>' : htmlTags[node.html][node.closing ? 1 : 0];
    const content = render(node.children);
    return node.closed ? styles[node.marker][0] + content + styles[node.marker][1] : esc(node.marker) + content;
  }).join('');
  return String(text).split('\n').map(line => {
    const heading = line.match(/^(#{1,3}|-#) /);
    if (heading) line = line.slice(heading[0].length);
    const root = { children: [] }, stack = [root];
    const addText = value => {
      const children = stack[stack.length - 1].children, last = children[children.length - 1];
      if (last && last.text != null) last.text += value;
      else children.push({ text: value });
    };
    for (let i = 0; i < line.length;) {
      if (line[i] === '\\' && i + 1 < line.length && /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/.test(line[i + 1])) {
        const length = '*_~|'.includes(line[i + 1]) && line[i + 1] === line[i + 2] ? 2 : 1;
        addText(line.slice(i + 1, i + 1 + length)); i += 1 + length; continue;
      }
      const current = stack[stack.length - 1];
      if (current.marker && line.startsWith(current.marker, i) && i > 0 && !/\s/.test(line[i - 1])) {
        current.closed = true; stack.pop(); i += current.marker.length; continue;
      }
      const legacy = line.slice(i).match(/^\[(\/?)(fc-red|fc-blue|fc-green|fc-purple|rh|bl|b|i|u|r|y|g|p)\]/);
      if (legacy) {
        current.children.push({ legacy: legacy[2], closing: !!legacy[1] }); i += legacy[0].length; continue;
      }
      const html = line.slice(i).match(/^<(\/?)(b|strong|i|em|u|s|del|strike|mark|small|sub|sup|h1|h2|h3|br)\s*(\/?)>/i);
      if (html && !(html[2].toLowerCase() === 'br' && html[1]) && !(html[3] && html[2].toLowerCase() !== 'br')) {
        current.children.push({ html: html[2].toLowerCase(), closing: !!html[1] }); i += html[0].length; continue;
      }
      const marker = markers.find(value => line.startsWith(value, i) && i + value.length < line.length && !/\s/.test(line[i + value.length]));
      if (marker && stack.length < 33) {
        const node = { marker, children: [] };
        current.children.push(node); stack.push(node); i += marker.length; continue;
      }
      addText(line[i++]);
    }
    const html = render(root.children);
    return heading ? `<span class="rich-${heading[1] === '-#' ? 'subtext' : 'heading-' + heading[1].length}">${html}</span>` : html;
  }).join('<br>');
}

function toggleSpoiler(button) {
  const revealed = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(revealed));
  button.querySelector('span').setAttribute('aria-hidden', String(!revealed));
  if (revealed) button.removeAttribute('aria-label');
  else button.setAttribute('aria-label', 'Reveal spoiler');
}
