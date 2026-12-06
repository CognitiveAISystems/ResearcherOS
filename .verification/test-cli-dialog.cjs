const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('CLI detection keeps retry and continue behavior with the new avatar',async()=>{
 let source=fs.readFileSync('web/cli-install-dialog.js','utf8').replace('import { cliAgentAvatars } from "./cli-agent-avatar.js";', 'const cliAgentAvatars = [["one", "two", "three"]];');
 const {installedAgentStatus}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const button={disabled:false,focus(){},textContent:''}, message={textContent:''}, heading={textContent:''}, intro={hidden:false};
 const dialog={classList:{add(){},remove(){}},setAttribute(){},addEventListener(){},showModal(){},close(){this.closed=true},remove(){this.removed=true},querySelector(s){return {button,'[role="status"]':message,h2:heading,p:intro}[s]}};
 global.document={createElement:()=>dialog,body:{append(){}}};let checks=0;
 const waiting=installedAgentStatus(async()=>({cli:[{available:++checks>1,label:'Codex'}]}));
 await new Promise(resolve=>setImmediate(resolve));assert.match(dialog.innerHTML,/cli-install-avatar/);
 await button.onclick();assert.equal(button.textContent,'Продолжить');assert.equal(heading.textContent,'Агент готов к работе');assert.equal(intro.hidden,true);
 await button.onclick();const result=await waiting;assert.equal(result.cli[0].label,'Codex');assert.ok(dialog.closed&&dialog.removed);delete global.document;
});
