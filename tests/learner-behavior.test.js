const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>\s*([\s\S]*?)<\/script>\s*<\/body>/)[1];
const extract = (name, end) => {
  const start = script.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  const finish = script.indexOf(end, start);
  assert.notEqual(finish, -1, `end marker for ${name} exists`);
  return script.slice(start, finish).trim();
};

test('skipping a question does not complete a lesson section', () => {
  const grade = extract('grade', '\nfunction end(');
  const finish = extract('finish', '\n\n/* ---------- script practice');
  const ended = [];
  const context = {
    L: {
      q: [{}], miss: 0, seen: new Set(), bad: new Set(),
      id: 'lesson-1', section: 0, sectionCount: 2
    },
    X: { type: 'multiple_choice', answer: 'hello', lid: 'lesson-1', direction: 'my-en' },
    P: { weak: {}, sec: {}, done: {}, skip: {}, skill: {}, hearts: 10 },
    D: { units: [{ lessons: [{ id: 'lesson-1' }] }] },
    $: selector => selector === '#q' ? { inert: false } : { innerHTML: '' },
    maxHearts: () => 10,
    save() {},
    fx() {},
    progress() {},
    foot() {},
    next() {},
    ruby: String,
    esc: String,
    mm: () => '',
    clipFor: () => '',
    touchStreak() {},
    dialogueHTML: () => '',
    end: title => ended.push(title)
  };
  vm.runInNewContext(`${grade}\n${finish}`, context);
  vm.runInNewContext('grade(false, "hello", true); finish();', context);
  assert.equal(context.P.sec['lesson-1'], undefined);
  assert.equal(context.P.done['lesson-1'], undefined);
  assert.equal(ended[0], 'Section not completed');
});

test('review styles do not silently fall back to unrelated exercises', () => {
  const review = extract('review', '\nconst playListen');
  const messages = [];
  const context = {
    completedLessons: () => [{
      id: 'lesson-1',
      exercises: [{ type: 'multiple_choice', answer: 'hello' }]
    }],
    sel: new Set(['lesson-1']),
    style: 'reviewWordBank',
    STYLES: { reviewWordBank: 'Word-bank recall' },
    shuffle: items => items,
    S: { reviewQuestions: 10 },
    toast: message => messages.push(message),
    start() { assert.fail('No unrelated review should start'); }
  };
  vm.runInNewContext(review, context);
  vm.runInNewContext('review()', context);
  assert.deepEqual(messages, ['No word-bank recall exercises in the selected lessons.']);
});

test('end-of-lesson dialogue renders playable Burmese lines safely', () => {
  const dialogue = extract('dialogueHTML', '\nfunction showTips(');
  const context = {
    esc: value => String(value ?? '').replace(/[&<>"]/g, char =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]),
    ruby: value => `ruby(${value})`
  };
  const render = vm.runInNewContext(`${dialogue}; dialogueHTML`, context);
  const html = render({
    dialogue: {
      title: 'At the shop',
      lines: [{ speaker: 'Mya', my: '<hello>', roman: 'mingalaba', meaning: 'hello', audio: 'audio/hello.mp3' }]
    }
  });
  assert.match(html, /data-say="&lt;hello&gt;"/);
  assert.match(html, /data-src="audio\/hello\.mp3"/);
  assert.ok(html.includes('ruby(<hello>)'));
  assert.match(html, /mingalaba — hello/);
});

test('tap-to-translate words render for all editor-enabled question types', () => {
  const questionText = extract('questionText', '\nfunction wordEntry(');
  const context = {
    MYANMAR: /[\u1000-\u109F]/,
    esc: value => String(value ?? '').replace(/[&<>"]/g, char =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
  };
  const render = vm.runInNewContext(`${questionText}; questionText`, context);
  for (const type of ['multiple_choice', 'word_bank', 'type_answer', 'picture']) {
    assert.match(render('မင်္ဂလာပါ', { type, wordTags: ['မင်္ဂလာပါ'] }),
      /data-word-tag="မင်္ဂလာပါ"/);
  }
});

test('refreshing preferences does not restart the active exercise', () => {
  const refresh = script.match(/function refresh\(\)\{[^}]*\}/)[0];
  let rendered = 0;
  const context = { render: () => rendered++, next() { assert.fail('Active exercise was restarted'); } };
  vm.runInNewContext(refresh, context);
  vm.runInNewContext('refresh()', context);
  assert.equal(rendered, 1);
});

test('the configured heart limit is honored below ten hearts', () => {
  const declaration = script.match(/const maxHearts=.*;/)[0];
  const context = { S: { maxHearts: 3 } };
  vm.runInNewContext(declaration, context);
  assert.equal(vm.runInNewContext('maxHearts()', context), 3);
});
