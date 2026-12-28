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

test('completed sections show their corresponding flower, but skipped sections do not', () => {
  const finish = extract('finish', '\n\n/* ---------- script practice');
  const ended = [];
  const context = {
    L: { q: [], seen: new Set(), bad: new Set(), id: 'lesson-1', section: 0, sectionCount: 3 },
    P: { sec: {}, done: {}, skip: {}, weak: {}, streak: 1 },
    D: { units: [{ lessons: [{ id: 'lesson-1' }] }] },
    touchStreak() {},
    dialogueHTML: () => '',
    end: (...args) => ended.push(args),
    fx() {}
  };
  vm.runInNewContext(finish, context);
  for (const [section, file] of ['daisy-section-1.png', 'rose-section-2.png', 'padauk-section-3.png'].entries()) {
    context.L.section = section;
    context.finish();
    const [title, message, , art] = ended.at(-1);
    assert.equal(title, `Section ${section + 1}/3 is done`);
    assert.equal(message, `You're amazing <img src="./heart.png" alt="">, keep it going!`);
    assert.equal(art, file);
  }
  context.L.skipped = true;
  context.finish();
  assert.equal(ended.at(-1)[0], 'Section not completed');
  assert.equal(ended.at(-1)[3], null);
});

test('section completion puts artwork above the heading', () => {
  const end = extract('end', '\nfunction quit(');
  const question = { inert: true, className: 'correct', innerHTML: '' };
  const context = { L: {}, $: () => question, foot() {}, quit() {} };
  vm.runInNewContext(end, context);
  context.end('Section 3/3 is done', "You're amazing!", '<section>Dialogue</section>', 'padauk-section-3.png');
  assert.match(question.innerHTML, /^<img class="section-icon"[^>]+><h1 class="section-complete">Section 3\/3 is done<\/h1><p class="section-complete">/);
  assert.match(question.innerHTML, /<section>Dialogue<\/section>$/);
  context.end('Review complete', 'Streak: 1 day');
  assert.equal(question.innerHTML, '<h1>Review complete</h1><p>Streak: 1 day</p>');
});

test('review styles do not silently fall back to unrelated exercises', () => {
  const review = extract('review', '\nconst playListen');
  const messages = [];
  const context = {
    completedLessons: () => [{
      id: 'lesson-1',
      exercises: [{ type: 'multiple_choice', answer: 'hello' }]
    }],
    unitSections: () => null,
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

test('lesson notes advance without grading and preserve their position', () => {
  const next = extract('next', '\nfunction check(');
  const note = { type: 'note', prompt: 'Grammar', tips: [{ type: 'text', text: 'Example' }] };
  const q = { innerHTML: '', className: '', inert: true }, run = { scrollTop: 10 };
  let continued, finished = 0;
  const context = {
    L: { q: [note], miss: 0 }, P: { hearts: 4 }, S: {},
    $: selector => selector === '#q' ? q : run,
    progress() {}, noteHTML: x => `<h2>${x.prompt}</h2>`,
    foot: (cls, msg, label, fn) => { assert.equal(label, 'Continue'); continued = fn; },
    finish: () => { finished++; }
  };
  vm.runInNewContext(next, context);
  context.next();
  assert.match(q.innerHTML, /Grammar/);
  assert.equal(context.L.q.length, 1);
  continued();
  assert.equal(finished, 1);
  assert.equal(context.L.miss, 0);
  assert.equal(context.P.hearts, 4);
});

test('Tips collects notes in section order without changing existing tips', () => {
  const showTips = extract('showTips', '\n\n/* ---------- revision');
  const sheet = { innerHTML: '', hidden: true };
  const first = { type: 'note', prompt: 'First' }, second = { type: 'note', prompt: 'Second' };
  const lesson = { title: 'Unit', tips: [{ text: 'Existing' }], exercises: [first] };
  const context = {
    $: () => sheet, esc: String, block: b => b.text,
    noteHTML: n => n.prompt,
    unitSections: () => [{ exercises: [first, { type: 'match' }] }, { exercises: [second] }, { exercises: [], legacyFallback: true }]
  };
  vm.runInNewContext(showTips, context);
  context.showTips(lesson);
  assert.match(sheet.innerHTML, /ExistingFirstSecond/);
  assert.equal((sheet.innerHTML.match(/First/g) || []).length, 1);
  assert.equal(sheet.hidden, false);
  assert.equal(lesson.tips.length, 1);
});

test('mixed revision excludes ungraded notes', () => {
  const review = script.slice(script.indexOf('function review()'), script.indexOf('\nfunction startFlashcards('));
  const context = {
    completedLessons: () => [{ id: 'one', exercises: [{ type: 'note' }, { type: 'multiple_choice' }] }],
    unitSections: () => null, sel: new Set(['one']), style: 'reviewMixed',
    shuffle: x => x, S: { reviewQuestions: 10 }, start: q => { context.questions = q; },
    toast: msg => assert.fail(msg)
  };
  vm.runInNewContext(review, context);
  context.review();
  assert.equal(context.questions.length, 1);
  assert.equal(context.questions[0].type, 'multiple_choice');
});

test('Burmese text is marked with its language with and without reading guides', () => {
  const ruby = extract('ruby', '\nconst unitSections');
  const context = {
    P: { prefs: { read: '' } },
    MYANMAR: /[\u1000-\u109F]/,
    readKeys: [['နေကောင်း', { ipa: '/ne-kaung/' }]],
    esc: value => String(value)
  };
  vm.runInNewContext(ruby, context);
  assert.equal(context.ruby('နေကောင်း'), '<span class="myanmar" lang="my">နေကောင်း</span>');
  assert.equal(context.ruby('Hello'), 'Hello');
  context.P.prefs.read = 'ipa';
  assert.equal(context.ruby('နေကောင်း'), '<ruby lang="my">နေကောင်း<rt>/ne-kaung/</rt></ruby>');
  assert.equal(context.ruby('Hello'), 'Hello');
});

test('the Script tab has a single About the script button above all letter groups', () => {
  const start = script.indexOf('const scriptTab=()=>');
  const end = script.indexOf('\n\nfunction render()', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const source = script.slice(start, end);
  const context = {
    D: {
      script: [
        { title: 'Consonants', letters: [{ char: 'က', roman: 'ka' }] },
        { title: 'Vowels', letters: [{ char: 'အ', roman: 'a' }] }
      ]
    },
    P: { prefs: { read: '' }, skill: {} },
    esc: String
  };
  const render = vm.runInNewContext(`${source};scriptTab`, context);
  const html = render();
  assert.equal((html.match(/data-script-note/g) || []).length, 1);
  assert.ok(html.indexOf('Consonants') < html.indexOf('Vowels'));
});

test('listening grades both a selected English choice and a typed alternative', () => {
  const check = extract('check', '\nfunction grade(');
  const results = [];
  const context = {
    X: { type: 'listening', answers: ['hello', 'hi'] },
    pick: ['hello'], bank: [], typingBurmese: () => false,
    norm: s => String(s).toLowerCase().trim(), akey: String,
    $: () => ({ value: 'Hi' }), grade: (ok, answer) => results.push({ ok, answer })
  };
  vm.runInNewContext(`let listenMode='choice'; ${check}`, context);
  context.check();
  vm.runInNewContext("listenMode='type'", context);
  context.check();
  assert.deepEqual(results.map(r => r.ok), [true, true]);
  assert.equal(results[1].answer, 'hello');
});

test('flashcard review starts only selected Word Bank entries', () => {
  const review = script.slice(script.indexOf('function review()'), script.indexOf('\nfunction startFlashcards('));
  const context = {
    style: 'reviewFlashcards',
    D: { mediaBank: [{ text: 'ရေ', gloss: 'water' }, { text: 'စား', gloss: '' }, { text: 'hello', gloss: 'hello' }] },
    flashcardEntries: () => context.D.mediaBank.filter(m => m.text && m.gloss && /[\u1000-\u109F]/.test(m.text)),
    flashcardSelection: new Set(['ရေ']),
    MYANMAR: /[\u1000-\u109F]/, shuffle: x => x,
    startFlashcards: cards => { context.cards = cards; },
    toast: msg => assert.fail(msg)
  };
  vm.runInNewContext(review, context);
  context.review();
  assert.equal(context.cards.length, 1);
  assert.equal(context.cards[0].gloss, 'water');
});

test('flashcard selections default to all words, retain choices, and discard removed words', () => {
  const prepare = extract('prepareFlashcardSelection', '\nfunction updateFlashcardSelectionUI');
  const context = { flashcardSelection: new Set(), flashcardSelectionReady: false };
  vm.runInNewContext(prepare, context);
  context.prepareFlashcardSelection([{ text: 'one' }, { text: 'two' }]);
  assert.deepEqual([...context.flashcardSelection], ['one', 'two']);
  context.flashcardSelection.delete('one');
  context.prepareFlashcardSelection([{ text: 'one' }, { text: 'two' }, { text: 'three' }]);
  assert.deepEqual([...context.flashcardSelection], ['two']);
});

test('flashcard review refuses to start with an empty word selection', () => {
  const review = script.slice(script.indexOf('function review()'), script.indexOf('\nfunction startFlashcards('));
  const messages = [];
  const context = {
    style: 'reviewFlashcards',
    flashcardEntries: () => [{ text: 'ရေ', gloss: 'water' }],
    flashcardSelection: new Set(),
    toast: message => messages.push(message),
    startFlashcards: () => assert.fail('Flashcards should not start with no selected words')
  };
  vm.runInNewContext(review, context);
  context.review();
  assert.deepEqual(messages, ['Select at least one word to start flashcards.']);
});

test('flashcards reveal a meaning and move through cards without grading', () => {
  const flashcards = extract('startFlashcards', '\nconst playListen');
  const elements = { '#run': { hidden: true }, '#q': { innerHTML: '', inert: true, className: '' } };
  let next;
  const context = {
    clip: null, window: {}, $: selector => elements[selector],
    ruby: String, esc: String, spk: () => '[audio]', progress() {},
    foot: (cls, msg, label, fn) => { next = fn; },
    end: (title, message) => { context.ended = { title, message }; }
  };
  vm.runInNewContext(flashcards, context);
  context.startFlashcards([{ text: 'ရေ', gloss: 'water' }, { text: 'စား', gloss: 'eat' }]);
  assert.equal(elements['#run'].hidden, false);
  assert.match(elements['#q'].innerHTML, /id="flash-meaning" hidden>water/);
  assert.doesNotMatch(elements['#q'].innerHTML, />eat</);
  next();
  assert.match(elements['#q'].innerHTML, /id="flash-meaning" hidden>eat/);
  next();
  assert.equal(context.ended.title, 'Flashcards complete!');
});

test('audio matching plays the selected recording and checks its corresponding meaning', () => {
  const pairTap = extract('pairTap', '\nfunction skipQ(');
  let active = null, checked = 0;
  const sounds = [], buttons = [];
  function button(id) {
    const b = { dataset: { m: id }, disabled: false, classes: new Set() };
    b.classList = {
      add: (...names) => names.forEach(name => { b.classes.add(name); if (name === 'on') active = b; }),
      remove: (...names) => names.forEach(name => { b.classes.delete(name); if (name === 'on' && active === b) active = null; })
    };
    buttons.push(b); return b;
  }
  const left = button('0:0'), wrong = button('1:1'), right = button('1:0');
  const context = {
    X: { type: 'audio_match', pairs: [['ရေ', 'water'], ['စား', 'eat']], tileAudio: { 'ရေ': 'custom.mp3' } },
    L: { miss: 0 }, $: selector => selector === '#q .on' ? active : null,
    clipFor: (text, x) => x.tileAudio[text], say: (...args) => sounds.push(args),
    check: () => { checked++; }, setTimeout: fn => fn()
  };
  vm.runInNewContext(pairTap, context);
  context.pairTap(left); context.pairTap(wrong);
  assert.equal(context.L.miss, 1);
  assert.equal(checked, 0);
  context.pairTap(left); context.pairTap(right);
  assert.equal(sounds.at(-1)[1], 'custom.mp3');
  assert.equal(left.disabled, true);
  assert.equal(right.disabled, true);
  assert.equal(checked, 1);
});

test('editor validates listening and audio-matching recordings and English answers', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const problem = admin.slice(admin.indexOf('function problem()'), admin.indexOf('\n\n/* ---------- save buttons'));
  const section = { exercises: [] };
  const context = {
    D: { units: [{ lessons: [{ lessonGroups: [{ sections: [section] }] }] }], script: [], mediaBank: [
      { text: 'ရေ', audio: 'audio/water.mp3' }, { text: 'စား', audio: 'audio/eat.mp3' }
    ], settings: { maxHearts: 10, testOutQuestions: 6 } },
    unitExercises: l => l.lessonGroups.flatMap(g => g.sections.flatMap(s => s.exercises)),
    TRANSLATION_TYPES: [], akey: String, norm: s => String(s).toLowerCase().trim()
  };
  vm.runInNewContext(problem, context);
  section.exercises = [{ type: 'listening', listenText: 'ရေ', options: ['water', 'eat'], answers: ['water'] }];
  assert.equal(context.problem(), undefined);
  section.exercises[0].listenText = 'သွား';
  assert.match(context.problem(), /audio/);
  section.exercises = [{ type: 'audio_match', pairs: [['ရေ', 'water'], ['စား', 'eat']] }];
  assert.equal(context.problem(), undefined);
  section.exercises[0].pairs[1][1] = 'water';
  assert.match(context.problem(), /different/);
  section.exercises[0].pairs[1][1] = 'eat';
  context.D.mediaBank[1].audio = '';
  assert.match(context.problem(), /audio/);
  section.exercises[0].tileAudio = { 'စား': 'audio/custom.mp3' };
  assert.equal(context.problem(), undefined);
  section.exercises = [{ type: 'note', tips: [] }];
  assert.match(context.problem(), /note content/);
  section.exercises[0].tips = [{ type: 'table', rows: [['', ''], ['ရေ', 'water']] }];
  assert.equal(context.problem(), undefined);
});

test('dialogue renders one playable Burmese line at a time safely', () => {
  const dialogue = extract('dialogueHTML', '\nfunction showTips(');
  const context = {
    DIALOGUE_CHARACTERS: [
      { name: 'U Ba Kyaung', image: './u-ba-kyaung.png' },
      { name: 'Ko Shwe Yone', image: './bunny.png' }
    ],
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
  }, 0);
  assert.match(html, /data-say="&lt;hello&gt;"/);
  assert.match(html, /data-src="audio\/hello\.mp3"/);
  assert.ok(html.includes('ruby(<hello>)'));
  assert.match(html, /mingalaba — hello/);
  const lesson = {
    dialogue: { lines: [
      { speaker: 'U Ba Kyaung', my: 'မင်္ဂလာပါ', audio: 'audio/one.mp3' },
      { speaker: 'Ko Shwe Yone', my: 'နေကောင်းလား', audio: 'audio/two.mp3' }
    ] }
  };
  const first = render(lesson, 0), second = render(lesson, 1);
  assert.match(first, /src="\.\/u-ba-kyaung\.png"/);
  assert.match(first, /data-src="audio\/one\.mp3"/);
  assert.doesNotMatch(first, /Ko Shwe Yone|audio\/two\.mp3/);
  assert.match(second, /src="\.\/bunny\.png"/);
  assert.match(second, /data-src="audio\/two\.mp3"/);
  assert.doesNotMatch(second, /U Ba Kyaung|audio\/one\.mp3/);
  assert.match(first, /Line 1 of 2/);
  assert.match(second, /Line 2 of 2/);
  assert.match(first, /Skip dialogue/);
});

test('final dialogue advances or skips before showing the section completion', () => {
  const finish = extract('finish', '\n\n/* ---------- script practice');
  const dialogue = extract('showDialogue', '\nfunction showTips(');
  const lesson = { id: 'lesson-1', dialogue: { lines: [{ my: 'first' }, { my: 'second' }] } };
  const events = [], skip = {}, q = { querySelector: () => skip }, run = {};
  const context = {
    L: { q: [], seen: new Set(), bad: new Set(), id: lesson.id, section: 2, sectionCount: 3 },
    P: { sec: {}, done: {}, skip: {}, weak: {}, streak: 1 },
    D: { units: [{ lessons: [lesson] }] },
    $: selector => selector === '#q' ? q : run,
    clip: { pause() {} }, touchStreak() {}, fx() {},
    dialogueHTML: (l, index) => l.dialogue.lines[index].my,
    foot: (cls, msg, label, fn) => { context.continue = fn; },
    end: title => events.push(title)
  };
  vm.runInNewContext(`${finish}\n${dialogue}`, context);
  context.finish();
  assert.equal(q.innerHTML, 'first');
  assert.deepEqual(events, []);
  assert.equal(context.P.done[lesson.id], 1);
  context.continue();
  assert.equal(q.innerHTML, 'second');
  assert.deepEqual(events, []);
  context.continue();
  assert.deepEqual(events, ['Section 3/3 is done']);
  context.finish();
  skip.onclick();
  assert.deepEqual(events, ['Section 3/3 is done', 'Section 3/3 is done']);
  context.L.section = 0;
  context.finish();
  assert.equal(events.at(-1), 'Section 1/3 is done');
});

test('leaving an active lesson asks for confirmation without losing the session on cancel', async () => {
  const requestQuit = 'async ' + extract('requestQuit', '\nfunction skipBefore(');
  let answer, exits = 0;
  const run = { hidden: false }, questions = [];
  const context = {
    L: {}, $: () => run,
    ask: async (...args) => { questions.push(args); return answer; },
    quit: () => { exits++; }
  };
  vm.runInNewContext(requestQuit, context);
  await context.requestQuit();
  assert.equal(exits, 0);
  assert.match(questions[0][0], /Leave this lesson/);
  answer = 'Leave';
  await context.requestQuit();
  assert.equal(exits, 1);
  context.L.ended = true;
  await context.requestQuit();
  assert.equal(exits, 2);
  assert.equal(questions.length, 2);
});

test('editor adds alternating characters and preserves existing speakers', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const characters = fs.readFileSync(path.join(__dirname, '..', 'dialogue-characters.js'), 'utf8');
  const ui = admin.slice(admin.indexOf('function dialoguePreview('), admin.indexOf('\nfunction tipSet('));
  const action = admin.slice(admin.indexOf('function dlgAct('), admin.indexOf('\nlet lastBox;'));
  const context = {
    esc: value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`),
    audioUI: () => '',
    dlgOpen: new WeakSet(),
    render() {}
  };
  vm.runInNewContext(`${characters}\n${ui}\n${action}`, context);
  const lesson = { dialogue: { title: '', intro: '', lines: [] } };
  context.dlgAct('dladd', lesson);
  context.dlgAct('dladd', lesson);
  assert.equal(lesson.dialogue.lines[0].speaker, 'U Ba Kyaung');
  assert.equal(lesson.dialogue.lines[1].speaker, 'Ko Shwe Yone');
  lesson.dialogue.lines.push({ speaker: 'Mya', my: '<legacy>', meaning: 'Hello' });
  const output = context.dialogueUI(lesson, 0);
  assert.match(output, /value="Mya" selected/);
  assert.match(output, /src="\.\/u-ba-kyaung\.png"/);
  assert.match(output, /src="\.\/bunny\.png"/);
  assert.match(output, /&#60;legacy&#62;/);
});

test('tap-to-translate words render only for Burmese-to-English questions', () => {
  const questionText = extract('questionText', '\nfunction wordEntry(');
  const context = {
    MYANMAR: /[\u1000-\u109F]/,
    esc: value => String(value ?? '').replace(/[&<>"]/g, char =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
  };
  const render = vm.runInNewContext(`${questionText}; questionText`, context);
  for (const type of ['multiple_choice', 'word_bank', 'type_answer', 'picture']) {
    assert.match(render('မင်္ဂလာပါ', { type, direction: 'my-en', wordTags: ['မင်္ဂလာပါ'] }),
      /data-word-tag="မင်္ဂလာပါ"/);
    for (const direction of ['en-my', undefined]) {
      assert.doesNotMatch(render('မင်္ဂလာပါ', { type, direction, wordTags: ['မင်္ဂလာပါ'] }),
        /data-word-tag=/);
    }
  }
});

test('tap-to-translate preserves the original text and full-phrase reading', () => {
  const questionText = extract('questionText', '\nfunction wordEntry(');
  const ruby = extract('ruby', '\nconst unitSections=');
  const context = {
    MYANMAR: /[\u1000-\u109F]/,
    esc: value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`),
    P: { prefs: { read: 'ipa' } },
    readKeys: [
      ['နေကောင်းလား', { ipa: '/full phrase/' }],
      ['နေကောင်း', { ipa: '/partial/' }],
      ['လား', { ipa: '/suffix/' }]
    ]
  };
  vm.runInNewContext(`${ruby}\n${questionText}`, context);
  const text = 'နေကောင်းလား။ နေကောင်း  လား။';
  const question = { direction: 'my-en', wordTags: ['နေကောင်း', 'လား'] };
  const plain = context.ruby(text);
  const tagged = context.questionText(text, question, context.ruby);
  const readings = html => [...html.matchAll(/<rt>(.*?)<\/rt>/g)].map(match => match[1]);
  const base = html => html.replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]*>/g, '');
  assert.equal(base(tagged), text);
  assert.deepEqual(readings(tagged), readings(plain));
  assert.match(tagged, /data-word-tag="နေကောင်း"/);
  assert.match(tagged, /data-word-tag="လား"/);
  assert.match(tagged, /<rt>\/full phrase\/<\/rt>/);
  context.P.prefs.read = '';
  assert.equal(base(context.questionText(text, question, context.ruby)), text);
});

test('word tiles play exercise-specific audio before Word Bank audio', () => {
  const clipFor = script.match(/const clipFor=.*;/)[0];
  const playWord = script.match(/function playWord\(raw\)\{[^\n]*\}/)[0];
  const calls = [];
  const context = {
    X: { tileAudio: { 'မင်္ဂလာပါ': 'audio/custom.mp3' } },
    audioBank: { 'မင်္ဂလာပါ': 'audio/bank.mp3' },
    akey: String,
    mm: String,
    say: (...args) => calls.push(args)
  };
  vm.runInNewContext(`${clipFor}\n${playWord}`, context);
  vm.runInNewContext("playWord('မင်္ဂလာပါ')", context);
  assert.equal(calls[0][1], 'audio/custom.mp3');
  context.X.tileAudio = {};
  vm.runInNewContext("playWord('မင်္ဂလာပါ')", context);
  assert.equal(calls[1][1], 'audio/bank.mp3');
});

test('typing answers accept complete Word Bank readings in all four styles', () => {
  const helpers = script.slice(script.indexOf('const typingBurmese='), script.indexOf('\nfunction start('));
  const check = extract('check', '\nfunction grade(');
  const results = [];
  const context = {
    L: {}, X: { type: 'type_answer', answers: ['မင်္ဂလာပါ။ ရေ'] },
    D: { mediaBank: [
      { type: 'word', text: 'မင်္ဂလာပါ', roman: 'min ga. la ba', ipa: '/mɪɰ̃ ɡə là bà/', mlish: 'min ga lar par', akari: 'min gâ là bà' },
      { type: 'word', text: 'ရေ', roman: 're', ipa: '/jè/', mlish: 'yay', akari: 'yày' }
    ] },
    MYANMAR: /[\u1000-\u109F]/, shuffle: x => x, pick: [], bank: [],
    $: () => ({ value: context.input }), grade: (ok, answer) => results.push({ ok, answer })
  };
  vm.runInNewContext(`${script.match(/const norm=.*;/)[0]} const akey=s=>norm(s).replace(/ /g,''); let answerMode='type'; ${helpers}\n${check}`, context);
  for (const value of ['မင်္ဂလာပါ ရေ', 'min ga. la ba re', 'mɪɰ̃ ɡə là bà jè', 'min ga lar par yay', 'min gâ là bà yày']) {
    context.input = value; context.check();
    assert.equal(results.at(-1).ok, true, value);
  }
  context.input = 'min ga. la ba'; context.check();
  assert.equal(results.at(-1).ok, false);
  context.bank = ['ရေ', 'မင်္ဂလာပါ'];
  context.pick = [1, 0];
  vm.runInNewContext("answerMode='tiles'", context);
  context.check();
  assert.equal(results.at(-1).ok, true);
  context.pick = [0, 1];
  context.check();
  assert.equal(results.at(-1).ok, false);
  vm.runInNewContext("answerMode='type'", context);
  context.D.mediaBank[1].mlish = '';
  context.input = 'min ga lar par yay'; context.check();
  assert.equal(results.at(-1).ok, false);
  context.X.direction = 'my-en';
  context.input = 'min ga. la ba re'; context.check();
  assert.equal(results.at(-1).ok, false);
});

test('automatic typing tiles require complete Word Bank coverage and retain repeated words', () => {
  const helpers = script.slice(script.indexOf('const typingBurmese='), script.indexOf('\nfunction start('));
  const context = {
    L: {}, MYANMAR: /[\u1000-\u109F]/, shuffle: x => x,
    D: { mediaBank: [
      { type: 'word', text: 'ရေ' }, { type: 'word', text: 'စား' },
      { type: 'word', text: 'သွား' }, { type: 'word', text: 'လာ' }
    ] }
  };
  vm.runInNewContext(`${script.match(/const norm=.*;/)[0]} const akey=s=>norm(s).replace(/ /g,''); ${helpers}`, context);
  assert.deepEqual(Array.from(context.makeTypingTiles({ answers: ['ရေ ရေ'] })).slice(0, 2), ['ရေ', 'ရေ']);
  assert.deepEqual(Array.from(context.makeTypingTiles({ answers: ['ရေ မသိ'] })), []);
  assert.equal(vm.runInNewContext("typingBurmese({ type: 'type_answer', direction: 'my-en', answers: ['ရေ'] })", context), false);
  assert.equal(vm.runInNewContext("typingBurmese({ type: 'type_answer', answers: ['water'] })", context), false);
});

test('editor shows answer audio controls and tap-to-translate for the correct direction', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const items = admin.slice(admin.indexOf('function items('), admin.indexOf('\nfunction wordTagsUI('));
  const context = {
    refs: [], opened: new WeakSet(), ticked: new WeakSet(),
    TYPES: { multiple_choice: ['type', 'prompt', 'options', 'answer', 'audio', 'answerAudio'], word_bank: ['type', 'prompt', 'tiles', 'answer', 'audio', 'answerAudio'], picture: ['type', 'prompt', 'options', 'answer'] },
    TRANSLATION_TYPES: ['multiple_choice', 'word_bank', 'type_answer', 'picture'],
    FIELDS: {}, CHILD: {}, NOUN: { exercises: 'exercise' },
    esc: value => String(value ?? ''), field: (o, n, k) => `[${k}]`,
    wordTagsUI: () => '[word-tags]', tileRows: () => '[tile-rows]',
    optionAudioRows: () => '[option-rows]', pictureRows: () => '[picture-rows]',
    pictureMeaningRows: () => '[meaning-rows]'
  };
  const render = vm.runInNewContext(`${items}; items`, context);
  for (const type of ['multiple_choice', 'word_bank']) {
    for (const direction of ['en-my', undefined]) {
      const output = render([{ type, direction, prompt: 'hello' }], 'exercises');
      assert.match(output, /\[answerAudio\]/);
      assert.match(output, type === 'word_bank' ? /\[tile-rows\]/ : /\[option-rows\]/);
      if (type === 'multiple_choice') assert.match(output, /<div class="option-audio">/);
      assert.doesNotMatch(output, /\[word-tags\]/);
    }
    const output = render([{ type, direction: 'my-en', prompt: 'မင်္ဂလာပါ' }], 'exercises');
    assert.match(output, /\[word-tags\]/);
    assert.doesNotMatch(output, /\[answerAudio\]|\[tile-rows\]|\[option-rows\]/);
  }
  for (const direction of ['en-my', undefined]) {
    const output = render([{ type: 'picture', direction, prompt: 'hello' }], 'exercises');
    assert.match(output, /\[option-rows\]/);
    assert.match(output, /\[meaning-rows\]/);
    assert.match(output, /\[picture-rows\]/);
    assert.doesNotMatch(output, /\[word-tags\]/);
  }
  const reverse = render([{ type: 'picture', direction: 'my-en', prompt: 'မင်္ဂလာပါ' }], 'exercises');
  assert.match(reverse, /\[word-tags\]/);
  assert.match(reverse, /\[picture-rows\]/);
  assert.doesNotMatch(reverse, /\[option-rows\]|\[meaning-rows\]/);
});

test('editor exposes one Tips-style Script note above the letter groups', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const source = admin.slice(admin.indexOf('function scriptView('), admin.indexOf('\nfunction render()', admin.indexOf('function scriptView(')));
  const context = {
    D: { scriptNote: { tips: [] }, script: [] },
    refs: [],
    tipsUI: () => '<note>',
    items: () => '<letters>'
  };
  vm.runInNewContext(source, context);
  const html = context.scriptView();
  assert.equal((html.match(/<note>/g) || []).length, 1);
  assert.ok(html.indexOf('<note>') < html.indexOf('<letters>'));
});

test('handwriting strokes survive saving and reloading', () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'tracing.js'), 'utf8'), context);
  const { encodeStroke, parseStroke } = context.Tracing;
  assert.equal(encodeStroke([[10, 20], [30, 40]]), '10,20 30,40');
  assert.equal(JSON.stringify(parseStroke('10,20 bad 30,40')), '[[10,20],[30,40]]');
});

test('picture meanings use saved values and Word Bank fallback', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const rows = admin.slice(admin.indexOf('const pictureMeaningRows='), admin.indexOf('\nfunction field('));
  const context = {
    D: { mediaBank: [{ text: 'နှုတ်ဆက်', gloss: 'hello' }] },
    akey: String,
    esc: value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)
  };
  const render = vm.runInNewContext(`${rows}\npictureMeaningRows`, context);
  const output = render({ options: ['နှုတ်ဆက်', 'ကျေးဇူးပါ'], pictureMeanings: { 'ကျေးဇူးပါ': 'thank you' } }, 0);
  assert.match(output, /data-picture-meaning="နှုတ်ဆက်" value="" placeholder="hello"/);
  assert.match(output, /data-picture-meaning="ကျေးဇူးပါ" value="thank you"/);
  assert.match(render({ options: [] }, 0), /Add options above/);
});

test('picture meaning and audio edits are saved separately and can be cleared', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const assign = admin.slice(admin.indexOf('function assign('), admin.indexOf('\ned.oninput='));
  const context = {};
  vm.runInNewContext(assign, context);
  const ref = { o: {} };
  context.assign(ref, { pictureMeaning: 'မင်္ဂလာပါ' }, 'hello');
  context.assign(ref, { tile: 'မင်္ဂလာပါ' }, 'audio/hello.webm');
  assert.equal(ref.o.pictureMeanings['မင်္ဂလာပါ'], 'hello');
  assert.equal(ref.o.tileAudio['မင်္ဂလာပါ'], 'audio/hello.webm');
  context.assign(ref, { pictureMeaning: 'မင်္ဂလာပါ' }, '');
  assert.equal(ref.o.pictureMeanings['မင်္ဂလာပါ'], undefined);
  assert.equal(ref.o.tileAudio['မင်္ဂလာပါ'], 'audio/hello.webm');
});

test('multiple-choice audio controls explain empty options and retain per-option recordings', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const audioUI = admin.slice(admin.indexOf('function audioUI('), admin.indexOf('\nfunction iconUI('));
  const optionRows = admin.slice(admin.indexOf('const optionAudioRows='), admin.indexOf('\nconst pictureRows='));
  const context = {
    D: { mediaBank: [{ text: 'နှုတ်ဆက်', audio: 'audio/bank.mp3' }] },
    akey: value => value,
    esc: value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)
  };
  const render = vm.runInNewContext(`${audioUI}\n${optionRows}\noptionAudioRows`, context);
  assert.match(render({ options: [] }, 0), /Add options above/);
  const output = render({
    options: ['နှုတ်ဆက်', 'ကျေးဇူးပါ'],
    tileAudio: { 'ကျေးဇူးပါ': 'audio/custom.webm' }
  }, 0);
  assert.match(output, /data-tile="နှုတ်ဆက်"[^>]*data-bank="audio\/bank\.mp3"/);
  assert.match(output, /data-tile="ကျေးဇူးပါ" value="audio\/custom\.webm"/);
  assert.equal((output.match(/🎙 Record/g) || []).length, 2);
  assert.equal((output.match(/⬆ Upload audio/g) || []).length, 2);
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
