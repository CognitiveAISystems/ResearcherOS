const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const source=fs.readFileSync('web/app.js','utf8');const begin=source.indexOf('function workspaceSectionBusy(');const end=source.indexOf('\nfunction initWorkspaceSections()',begin);const body=source.slice(begin,end);
function setup({dirty=false}={}) {
 const paper={id:'paper-modal', hidden:false,classList:{contains:()=>paper.hidden},querySelector:()=>({click:()=>{if(!dirty)paper.hidden=true}})};
 const knowledge={id:'knowledge-modal',hidden:false,classList:{contains:()=>knowledge.hidden}};
 const drawing={id:'',open:false,querySelector:()=>({click:()=>{drawing.open=false}})};
 const literature={id:'workspace-literature',hidden:false};const widgets={id:'widgets-dialog',open:false,close:()=>{widgets.open=false}};
 const elements={'paper-modal':paper,'knowledge-modal':knowledge,'workspace-literature':literature,'widgets-dialog':widgets};
 const context={document:{getElementById:id=>elements[id],querySelector:s=>s==='.project-canvas[open]'&&drawing.open?drawing:null},hideModal:id=>{elements[id].hidden=true}};
 vm.runInNewContext(body,context);return {context,paper,knowledge,drawing,literature,widgets};
}
test('switch keeps a dirty paper open if the user cancels closing',()=>{const x=setup({dirty:true});assert.equal(x.context.workspaceSectionBusy('knowledge-modal'),true);assert.equal(x.paper.hidden,false)});
test('switch closes old sections after their own close handling',()=>{const x=setup();x.drawing.open=true;x.widgets.open=true;assert.equal(x.context.workspaceSectionBusy('knowledge-modal'),false);assert.equal(x.paper.hidden,true);assert.equal(x.drawing.open,false);assert.equal(x.widgets.open,false);assert.equal(x.literature.hidden,true);assert.equal(x.knowledge.hidden,false)});
