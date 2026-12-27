const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
const code = html.slice(html.indexOf("const recordDialog=$('#recordDialog')"), html.indexOf("$('#pick').onchange="));

function setup(getUserMedia) {
  const elements = {};
  for (const id of ['recordDialog', 'recordStatus', 'recordPreview', 'recordName', 'recordNameLabel', 'recordStart', 'recordStop', 'recordSave', 'recordCancel']) {
    elements[id] = { hidden: false, disabled: false, value: '', pause() {}, focus() {}, removeAttribute() {} };
  }
  elements.recordDialog.showModal = function () { this.open = true; };
  elements.recordDialog.close = function () { this.open = false; };
  elements.recordDialog.addEventListener = function () {};
  const recorders = [];
  class FakeRecorder {
    static isTypeSupported(type) { return type === 'audio/webm;codecs=opus'; }
    constructor(stream, options) {
      this.stream = stream;
      this.options = options;
      this.mimeType = options.mimeType;
      this.state = 'inactive';
      recorders.push(this);
    }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({ data: new Blob(['recording']) });
      this.onstop();
    }
  }
  const uploads = [];
  class FakeFile {
    constructor(parts, name, options) { Object.assign(this, { parts, name, type: options.type }); }
  }
  const context = {
    $: selector => elements[selector.slice(1)],
    recording: null,
    navigator: { mediaDevices: { getUserMedia } },
    window: { MediaRecorder: FakeRecorder },
    MediaRecorder: FakeRecorder,
    Blob,
    File: FakeFile,
    URL: { createObjectURL: () => 'blob:recording', revokeObjectURL() {} },
    toast: message => { throw new Error(message); },
    upload: async (file, input) => { uploads.push({ file, input }); return true; }
  };
  vm.runInNewContext(code, context);
  return { elements, recorders, uploads, context };
}

test('recording waits for Start, requests quality settings, and supports preview and rename', async () => {
  const requests = [];
  let stopped = 0;
  const stream = { getTracks: () => [{ stop: () => stopped++ }] };
  const { elements, recorders, uploads, context } = setup(async constraints => {
    requests.push(constraints);
    return stream;
  });
  const input = {};
  context.startRecording(input);
  assert.equal(requests.length, 0);
  assert.equal(elements.recordStart.hidden, false);
  assert.equal(elements.recordDialog.open, true);

  await elements.recordStart.onclick();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].audio.autoGainControl, false);
  assert.equal(requests[0].audio.sampleRate.ideal, 48000);
  assert.equal(recorders[0].options.audioBitsPerSecond, 128000);
  assert.equal(recorders[0].state, 'recording');
  assert.equal(elements.recordStop.hidden, false);

  elements.recordStop.onclick();
  assert.equal(stopped, 1);
  assert.equal(elements.recordPreview.hidden, false);
  assert.equal(elements.recordNameLabel.hidden, false);
  elements.recordName.value = 'hello';
  await elements.recordSave.onclick();
  assert.equal(uploads[0].file.name, 'hello.webm');
  assert.equal(uploads[0].input, input);
  assert.equal(elements.recordDialog.open, false);
});

test('cancelling while microphone permission is pending stops a late stream', async () => {
  let resolvePermission;
  let stopped = 0;
  const { elements, recorders, context } = setup(() => new Promise(resolve => { resolvePermission = resolve; }));
  context.startRecording({});
  const pending = elements.recordStart.onclick();
  elements.recordCancel.onclick();
  resolvePermission({ getTracks: () => [{ stop: () => stopped++ }] });
  await pending;
  assert.equal(stopped, 1);
  assert.equal(recorders.length, 0);
  assert.equal(elements.recordDialog.open, false);
});

test('cancelling an active recording stops the microphone without showing a preview', async () => {
  let stopped = 0;
  const { elements, recorders, context } = setup(async () => ({
    getTracks: () => [{ stop: () => stopped++ }]
  }));
  context.startRecording({});
  await elements.recordStart.onclick();
  elements.recordCancel.onclick();
  assert.equal(recorders[0].state, 'inactive');
  assert.equal(stopped, 1);
  assert.equal(elements.recordPreview.hidden, true);
  assert.equal(elements.recordDialog.open, false);
});
