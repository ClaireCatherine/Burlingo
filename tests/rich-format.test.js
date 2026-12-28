const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const formatter = fs.readFileSync(path.join(__dirname, '..', 'rich-format.js'), 'utf8');

for (const file of ['admin.html', 'index.html']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const escape = source.match(/^const esc=.*$/m)[0];
  const tags = source.match(/^const TAGS=.*$/m)[0];
  const rich = vm.runInNewContext(`${escape}\n${tags}\n${formatter}\nrich`);

  test(`${file}: renders inline styles and preserves existing formatting`, () => {
    assert.equal(rich('**hello** and **good morning** [i]there[/i]'),
      '<b>hello</b> and <b>good morning</b> <i>there</i>');
    assert.equal(rich('*a* _b_ __c__ ~~d~~'), '<i>a</i> <i>b</i> <u>c</u> <s>d</s>');
    assert.equal(rich('***bold italic*** __**underline bold**__'),
      '<b><i>bold italic</i></b> <u><b>underline bold</b></u>');
    assert.equal(rich('[i]**bold**[/i]'), '<i><b>bold</b></i>');
    assert.equal(rich('A <b>bold</b> <i>italic</i> <u>underlined</u> <br> line'),
      'A <b>bold</b> <i>italic</i> <u>underlined</u> <br> line');
    assert.equal(rich('<strong>**both**</strong> <H2>Title</H2>'),
      '<strong><b>both</b></strong> <span class="rich-heading-2">Title</span>');
    assert.equal(rich('[b]rude[/b]'), '<b>rude</b>');
    assert.equal(rich('[rh]red[/rh] [y]yellow[/y] [g]green[/g] [bl]blue[/bl] [p]purple[/p]'),
      '<mark class="rh">red</mark> <mark>yellow</mark> <mark class="g">green</mark> <mark class="bl">blue</mark> <mark class="p">purple</mark>');
    assert.equal(rich('[rh]**important**[/rh]'), '<mark class="rh"><b>important</b></mark>');
    assert.equal(rich('[r]older red text[/r]'), '<span class="r">older red text</span>');
    assert.equal(rich('[fc-red]red[/fc-red] [fc-blue]**blue**[/fc-blue] [fc-green]green[/fc-green] [fc-purple]purple[/fc-purple]'),
      '<span class="fc-red">red</span> <span class="fc-blue"><b>blue</b></span> <span class="fc-green">green</span> <span class="fc-purple">purple</span>');
    assert.equal(rich('<img src=x onerror=alert(1)> <b onclick=alert(1)>'),
      '&#60;img src=x onerror=alert(1)&#62; &#60;b onclick=alert(1)&#62;');
    assert.equal(rich('**x**\n**unfinished'), '<b>x</b><br>**unfinished');
    assert.equal(rich('**bold**', ['bold']), '<b><mark data-say="bold">bold</mark></b>');
    assert.equal(rich('**<script>**'), '<b>&#60;script&#62;</b>');
    assert.equal(rich('\\*text\\* \\__literal\\__'), '*text* __literal__');
    assert.equal(rich('\\**bold\\** \\||secret\\||'), '**bold** ||secret||');
    assert.equal(rich('# Big\n## Medium\n### Small\n-# note\n\\# literal'),
      '<span class="rich-heading-1">Big</span><br><span class="rich-heading-2">Medium</span><br><span class="rich-heading-3">Small</span><br><span class="rich-subtext">note</span><br># literal');
    assert.match(rich('||secret||'), /data-spoiler.*aria-hidden="true">secret<\/span><\/button>/);
  });
}
