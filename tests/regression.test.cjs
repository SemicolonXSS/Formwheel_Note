'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
function editor(initial) {
  const nodes = new Map(), stored = new Map(), confirmations = [], answers = [];
  if (initial !== undefined) stored.set('formwheel-note-v1', initial);
  const document = {getElementById(id) {
    if (!nodes.has(id)) nodes.set(id, {value:'',selectedIndex:0,files:[],textContent:'',innerHTML:'',addEventListener(type,fn){this[type]=fn},click(){}});
    return nodes.get(id);
  }};
  const source = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  vm.runInNewContext(source, {document,window:{addEventListener(){}},localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)},confirm:msg=>{confirmations.push(msg);return answers.length?answers.shift():true},crypto:{randomUUID:()=> 'original'},Date,JSON,Map,Blob,URL,setTimeout});
  return {get:id=>document.getElementById(id),stored,confirmations,answers};
}
const backup = {app:'Formwheel_Note',version:1,notes:[{id:'imported',date:'2026-10-24',title:'백업',content:'내용',mood:'😊 행복',updated:1}]};
async function importBackup(e) {
  const input=e.get('importFile');input.files=[{size:100,text:async()=>JSON.stringify(backup)}];
  await input.onchange({target:input});
}
test('import warns before discarding unsaved edits, merges records and clears the editor', async()=>{
  const e=editor();e.get('title').value='기존 일기';e.get('content').value='기존 내용';e.get('save').onclick();
  e.get('content').value='미저장 초안';e.get('content').input();await importBackup(e);
  assert.equal(e.confirmations.length,2);
  assert.match(e.confirmations[0],/저장하지 않은/);
  assert.equal(e.get('title').value,'');assert.equal(e.get('content').value,'');
  assert.equal(JSON.parse(e.stored.get('formwheel-note-v1')).length,2);
  e.get('entries').click({target:{closest:()=>({dataset:{id:'imported'}})}});
  assert.equal(e.get('title').value,'백업');assert.equal(e.get('content').value,'내용');
});
test('cancelling import keeps unsaved text and stored records intact',async()=>{
  const e=editor();e.get('content').value='초안';e.get('content').input();e.answers.push(false);await importBackup(e);
  assert.equal(e.get('content').value,'초안');assert.equal(e.stored.size,0);assert.equal(e.confirmations.length,1);
});

const key = 'formwheel-note-v1';
function readBackup(e, notes, read = async () => JSON.stringify({...backup, notes})) {
  const input = e.get('importFile');
  input.files = [{size: 100, text: read}];
  return input.onchange({target: input});
}

test('backup validates dates and IDs, preserves equal revisions and counts only updated records', async () => {
  const previous = {...backup.notes[0], title: '이 기기의 기록'};
  const e = editor(JSON.stringify([previous]));
  await readBackup(e, [
    backup.notes[0],
    {...previous, id: 'impossible-day', date: '2026-02-30'},
    {...previous, id: ' '},
    {...previous, id: 'a'.repeat(101)},
    {...previous, id: 'leap-day', date: '2028-02-29'},
  ]);
  assert.deepEqual(JSON.parse(e.stored.get(key)).map(n => [n.id, n.title]), [
    ['imported', '이 기기의 기록'], ['leap-day', '이 기기의 기록'],
  ]);
  assert.match(e.get('status').textContent, /^1개.+3개 제외/);
});

test('empty or unchanged backups keep the current editor contents and need no confirmation', async () => {
  const e = editor(JSON.stringify(backup.notes));
  e.get('content').value = '초안';
  e.get('content').input();
  await readBackup(e, [{id: ''}]);
  assert.match(e.get('status').textContent, /가져올 수 있는 일기가 없어요/);
  await readBackup(e, backup.notes);
  assert.match(e.get('status').textContent, /더 최근 기록이 없어요/);
  assert.equal(e.get('content').value, '초안');
  assert.equal(e.confirmations.length, 0);
});

test('a slower file read cannot overwrite a subsequent backup selection', async () => {
  const e = editor();
  let resolveRead;
  const slow = readBackup(e, [], () => new Promise(resolve => { resolveRead = resolve; }));
  await readBackup(e, [{...backup.notes[0], id: 'latest'}]);
  resolveRead(JSON.stringify(backup));
  await slow;
  assert.deepEqual(JSON.parse(e.stored.get(key)).map(n => n.id), ['latest']);
  assert.equal(e.confirmations.length, 1);
});

test('corrupt storage does not produce an apparently successful empty backup', () => {
  const e = editor('{');
  e.get('export').onclick();
  assert.match(e.get('status').textContent, /백업할 수 없어요/);
  assert.equal(e.stored.get(key), '{');
});

test('current entry keeps its draft, search reports no match, and deleting describes draft loss', () => {
  const e = editor(JSON.stringify(backup.notes));
  const click = () => e.get('entries').click({target: {closest: () => ({dataset: {id: 'imported'}})}});
  click();
  e.get('content').value = '미저장 초안';
  e.get('content').input();
  click();
  assert.equal(e.get('content').value, '미저장 초안');
  assert.equal(e.confirmations.length, 0);

  e.get('search').value = '매칭되지 않는 검색어';
  e.get('search').input();
  assert.match(e.get('entries').innerHTML, /검색 조건에 맞는 일기가 없어요/);

  e.answers.push(false);
  e.get('remove').onclick();
  assert.match(e.confirmations[0], /저장하지 않은 변경사항을 삭제/);
  assert.equal(e.get('content').value, '미저장 초안');
  assert.equal(JSON.parse(e.stored.get(key)).length, 1);
});

test('saving after another tab updates storage preserves both the other tab and the editor draft', () => {
  const e = editor(JSON.stringify(backup.notes));
  const newer = JSON.stringify([{...backup.notes[0], content: '다른 탭에서 수정'}]);
  e.stored.set(key, newer);
  e.get('content').value = '초안';
  e.get('content').input();
  e.get('save').onclick();
  assert.equal(e.stored.get(key), newer);
  assert.equal(e.get('content').value, '초안');
  assert.match(e.get('status').textContent, /다른 탭에서 일기가 변경/);
});
