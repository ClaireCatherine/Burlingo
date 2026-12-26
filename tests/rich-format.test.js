const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

for (const file of ['admin.html', 'index.html']) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const escape = source.match(/^const esc=.*$/m)[0];
  const tags = source.match(/^const TAGS=.*$/m)[0];
  const formatter = source.slice(source.indexOf('function rich('), source.indexOf('\nfunction block('));
  const rich = vm.runInNewContext(`${escape}\n${tags}\n${formatter}\nrich`);

  test(`${file}: renders bold shortcuts and preserves existing formatting`, () => {
    assert.equal(rich('**hello** and **good morning** [i]there[/i]'),
      '<b>hello</b> and <b>good morning</b> <i>there</i>');
    assert.equal(rich('**x**\n**unfinished'), '<b>x</b><br>**unfinished');
    assert.equal(rich('**bold**', ['bold']), '<b><mark data-say="bold">bold</mark></b>');
    assert.equal(rich('**<script>**'), '<b>&#60;script&#62;</b>');
  });
}
