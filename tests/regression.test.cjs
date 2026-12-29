'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
function editor() {
  const nodes = new Map(), stored = new Map(), confirmations = [], answers = [];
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

const dbKey='formwheel-note-v1';
function saveText(e,text){e.get('title').value='일기';e.get('content').value=text;e.get('content').input();e.get('save').onclick()}
function restore(e,i){e.get('patchback-list').click({target:{closest:()=>({dataset:{patch:String(i)}})}})}
test('PATCHBACK stores earlier content and restores just one changed paragraph',()=>{
  const e=editor();saveText(e,'첫 문단\n고정\n셋 문단');saveText(e,'첫 수정\n고정\n셋 수정');
  const note=JSON.parse(e.stored.get(dbKey))[0];assert.equal(note.revisions[0].content,'첫 문단\n고정\n셋 문단');
  assert.match(e.get('patchback-list').innerHTML,/첫 수정/);
  restore(e,0);assert.equal(e.get('content').value,'첫 문단\n고정\n셋 수정');
  assert.equal(JSON.parse(e.stored.get(dbKey))[0].content,'첫 수정\n고정\n셋 수정');
  e.get('save').onclick();assert.equal(JSON.parse(e.stored.get(dbKey))[0].content,'첫 문단\n고정\n셋 수정');
});
test('PATCHBACK rejects stale diff and cross-tab save, preserves history on delete undo',()=>{
  const e=editor();saveText(e,'a\nb');saveText(e,'x\nb');e.get('content').value='y\nb';restore(e,0);
  assert.equal(e.get('content').value,'y\nb');assert.match(e.get('status').textContent,/다시 선택/);
  const raw=e.stored.get(dbKey);e.stored.set(dbKey,raw+' ');e.get('save').onclick();assert.equal(e.stored.get(dbKey),raw+' ');
  e.stored.set(dbKey,raw);e.get('remove').onclick();e.get('undo').onclick();
  assert.equal(JSON.parse(e.stored.get(dbKey))[0].revisions[0].content,'a\nb');
});
test('PATCHBACK caps history, skips unchanged saves and escapes diff text',()=>{
  const e=editor();saveText(e,'<script>bad</script>');saveText(e,'changed');
  assert.match(e.get('patchback-list').innerHTML,/&lt;script&gt;/);assert.doesNotMatch(e.get('patchback-list').innerHTML,/<script>/);
  for(let i=0;i<13;i++)saveText(e,'revision '+i);
  const before=JSON.parse(e.stored.get(dbKey))[0].revisions;assert.equal(before.length,10);
  e.get('save').onclick();assert.deepEqual(JSON.parse(e.stored.get(dbKey))[0].revisions,before);
});
test('PATCHBACK imports and merges revision history without overwriting a newer note',async()=>{
  const e=editor();saveText(e,'prior');saveText(e,'latest');const raw=JSON.parse(e.stored.get(dbKey))[0];
  const old={...raw,content:'import older',updated:1,revisions:[{content:'import prior',updated:0}]};
  const input=e.get('importFile');input.files=[{size:100,text:async()=>JSON.stringify({...backup,notes:[old]})}];
  await input.onchange({target:input});const note=JSON.parse(e.stored.get(dbKey))[0];assert.equal(note.content,'latest');assert.ok(note.revisions.some(r=>r.content==='prior'));assert.ok(note.revisions.some(r=>r.content==='import prior'));
});
test('PATCHBACK pages a large set of edits without losing restore access',()=>{
  const e=editor(),old=Array.from({length:1200},(_,i)=>'old '+i),now=Array.from({length:1200},(_,i)=>'new '+i);
  saveText(e,old.join('\n'));saveText(e,now.join('\n'));
  const rendered=()=>[...e.get('patchback-list').innerHTML.matchAll(/data-patch="(\d+)"/g)].map(m=>Number(m[1]));
  assert.equal(rendered().length,40);
  assert.equal(rendered()[0],0);
  assert.match(e.get('patchback-page-info').textContent,/1.*40.*1200/);
  e.get('patchback-next').onclick();assert.equal(rendered()[0],40);
  restore(e,40);assert.equal(e.get('content').value.split('\n')[40],'old 40');
  assert.equal(e.get('content').value.split('\n')[41],'new 41');
  assert.equal(JSON.parse(e.stored.get(dbKey))[0].content,now.join('\n'));
  e.get('patchback-prev').onclick();assert.equal(rendered()[0],0);
  for(let page=1;page<30;page++)e.get('patchback-next').onclick();
  assert.equal(rendered().length,39);assert.equal(rendered().at(-1),1198);
  assert.equal(e.get('patchback-next').disabled,true);
  restore(e,1198);assert.equal(e.get('content').value.split('\n')[1199],'old 1199');
  e.get('save').onclick();assert.equal(e.get('patchback-pagination').hidden,true);
  assert.equal(JSON.parse(e.stored.get(dbKey))[0].content.split('\n')[1199],'old 1199');
});
