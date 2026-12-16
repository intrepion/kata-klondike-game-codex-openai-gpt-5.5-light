const a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),test=require('node:test');
const storageKey='klondike.savedGame.v1';
function fixture(data=new Map()){
 const nodes=new Map(),intervals=new Map();let confirmed=true,now=1000;
 class N extends EventTarget{
  attrs={};style={};dataset={};children=[];classes=new Set;tagName='DIV';value='';
  classList={toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k),add:k=>this.classes.add(k),remove:k=>this.classes.delete(k)};
  getBoundingClientRect(){return {height:25}}remove(){this.removed=true}
  append(n){this.children.push(n)}setAttribute(k,v){this.attrs[k]=v}
  set innerHTML(v){this.children=[]}
  focus(){document.activeElement=this}
  click(){if(!this.disabled)this.dispatchEvent(new Event('click',{cancelable:true}));}
 }
 const get=id=>{if(!nodes.has(id))nodes.set(id,new N);return nodes.get(id);};
 get('draw-mode').tagName='SELECT';get('seed-entry').tagName='INPUT';
 const visible=()=>[...['stock','new-game','hint'].map(get),...get('tableau').children,...get('foundations').children];
 const descendants=node=>[node,...node.children.flatMap(descendants)];
 const document=Object.assign(new EventTarget(),{body:new N,getElementById:get,createElement:()=>new N,querySelectorAll:s=>s==='.pile.legal'?visible().filter(n=>n.classes.has('legal')):s==='.card.dragging'?[...nodes.values()].flatMap(descendants).filter(n=>n.classes.has('dragging')):visible(),querySelector:s=>visible().find(n=>n.dataset.area===s.match(/data-area="([^"]+)/)?.[1]&&n.dataset.pileIndex===s.match(/data-pile-index="([^"]+)/)?.[1])});
 const c=vm.createContext({document,HTMLElement:N,Element:N,HTMLSelectElement:N,HTMLInputElement:N,structuredClone,Date:{now:()=>now}});
 const window=Object.assign(new EventTarget(),{confirm:()=>confirmed,localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},requestAnimationFrame:()=>1,setInterval:(f,ms)=>{intervals.set(1,f);return 1;},clearInterval:id=>intervals.delete(id)});
 c.window=window;
 Object.defineProperty(c,'globalThis',{value:window});
 vm.runInContext(fs.readFileSync('game.js','utf8'),c,{timeout:1000});
 document.dispatchEvent(new Event('DOMContentLoaded'));
 const emit=(target,name,props={})=>{const {target:origin,...rest}=props,e=Object.assign(new Event(name,{cancelable:true}),rest);if(origin)Object.defineProperty(e,'target',{value:origin});target.dispatchEvent(e);return e;};
 return {get,emit,document,window,api:window.Klondike,data,state:()=>JSON.parse(data.get(storageKey)).state,confirm:x=>confirmed=x,tick(){now+=2000;for(const f of intervals.values())f();},intervals};
}
test('seeded deal, Draw 3 confirmation, stock, undo, same-deal and reload exercise actual UI',()=>{
 const f=fixture(new Map([[storageKey,'bad JSON']]));a.equal(f.data.has(storageKey),false);
 const seed=f.get('seed-entry');seed.value='COVERAGE';f.emit(seed,'keydown',{key:'Enter'});a.equal(f.state().seed,'COVERAGE');
 f.get('stock').click();a.equal(f.state().waste.length,1);a.equal(f.get('moves').textContent,'1');
 f.confirm(false);f.get('draw-mode').value='3';f.emit(f.get('draw-mode'),'change');a.equal(f.get('draw-mode').value,'1');a.equal(f.state().moveCount,1);
 f.get('new-game').click();a.equal(f.state().seed,'COVERAGE');
 f.get('undo').click();a.equal(f.state().waste.length,0);f.get('stock').click();f.emit(f.document,'keydown',{key:'u'});a.equal(f.state().waste.length,0);
 f.confirm(true);f.get('draw-mode').value='3';f.emit(f.get('draw-mode'),'change');f.get('stock').click();a.equal(f.state().waste.length,3);
 a.deepEqual(f.get('waste').children.map(x=>Boolean(x.disabled)),[true,true,false]);f.get('same-deal').click();a.equal(f.state().moveCount,0);
 f.get('stock').click();f.tick();a.match(f.get('timer').textContent,/^0:0[12]$/);
 const g=fixture(f.data);a.equal(g.get('moves').textContent,'1');a.equal(g.get('draw-mode').value,'3');
 f.window.dispatchEvent(new Event('beforeunload'));a.equal(f.intervals.size,0);
});
test('select, reject and move cards with hint, keyboard and accessible destinations',()=>{
 const base=fixture();const game=base.api.createGame({seed:'UI MOVE',drawMode:1});
 game.state.tableau=[[{id:'9C',suit:'C',rank:'9',faceUp:false},{id:'8H',suit:'H',rank:'8',faceUp:true}],[{id:'9S',suit:'S',rank:'9',faceUp:true}],[],[],[],[],[]];
 game.state.waste=[];game.state.stock=[];
 const f=fixture(new Map([[storageKey,JSON.stringify(base.api.serialize(game))]])),piles=()=>f.get('tableau').children;
 f.emit(f.document,'keydown',{key:'ArrowRight'});a.equal(f.document.activeElement,f.get('stock'));
 f.emit(f.document,'keydown',{key:'ArrowRight'});a.equal(f.document.activeElement,f.get('new-game'));
 const input=f.get('seed-entry');f.emit(f.document,'keydown',{key:'u',target:input});a.equal(f.get('moves').textContent,'0');
 f.emit(f.document,'keydown',{key:'h'});a.match(f.get('status').textContent,/Hint: move/);
 piles()[0].children.at(-1).click();a.ok(piles()[1].classes.has('legal'));
 const rejected=piles()[2];f.emit(rejected,'keydown',{key:'Enter'});a.ok(rejected.classes.has('reject'));a.equal(f.state().moveCount,0);
 f.emit(piles()[1],'keydown',{key:'Enter'});a.equal(f.state().moveCount,1);a.equal(f.state().tableau[0][0].faceUp,true);
 f.get('undo').click();a.equal(f.state().tableau[0][0].faceUp,false);f.emit(f.document,'keydown',{key:'Escape'});
});

test('empty stock recycles waste and undo restores the top card',()=>{
 const base=fixture(), game=base.api.createGame({seed:'RECYCLE',drawMode:1});
 game.state.stock=[];game.state.waste=[{id:'AC',suit:'C',rank:'A',faceUp:true},{id:'2C',suit:'C',rank:'2',faceUp:true}];
 const f=fixture(new Map([[storageKey,JSON.stringify(base.api.serialize(game))]]));
 f.get('stock').click();
 a.equal(f.state().waste.length,0);
 a.deepEqual(f.state().stock.map(x=>x.id),['2C','AC']);
 a.ok(f.state().stock.every(x=>!x.faceUp));
 f.get('undo').click();
 a.deepEqual(f.state().waste.map(x=>x.id),['AC','2C']);
 a.equal(f.state().stock.length,0);
});

test('dragging a waste ace advertises a legal foundation, moves once, and can be undone',()=>{
 const f0=fixture(), game=f0.api.createGame({seed:'DRAG ACE',drawMode:1});
 game.state.stock=[];game.state.waste=[{id:'AC',suit:'C',rank:'A',faceUp:true}];game.state.foundations=[[],[],[],[]];game.state.tableau=[[],[],[],[],[],[],[]];
 const f=fixture(new Map([[storageKey,JSON.stringify(f0.api.serialize(game))]]));
 const card=f.get('waste').children.at(-1);
 const data=new Map,transfer={setData:(k,v)=>data.set(k,v),getData:k=>data.get(k)};
 const index=f.api.suits.indexOf('C'),legal=f.get('foundations').children[index],illegal=f.get('tableau').children[0];
 a.equal(f.emit(legal,'dragover',{dataTransfer:transfer}).defaultPrevented,false);
 f.emit(card,'dragstart',{dataTransfer:transfer});
 a.equal(transfer.getData('text/plain'),'AC');a.equal(transfer.effectAllowed,'move');
 a.equal(f.emit(illegal,'dragover',{dataTransfer:transfer}).defaultPrevented,false);
 a.equal(f.emit(legal,'dragover',{dataTransfer:transfer}).defaultPrevented,true);a.equal(transfer.dropEffect,'move');
 f.emit(legal,'drop',{dataTransfer:transfer});
 a.equal(f.state().moveCount,1);a.deepEqual(f.state().foundations[index].map(x=>x.id),['AC']);a.equal(f.state().waste.length,0);
 f.get('undo').click();a.deepEqual(f.state().waste.map(x=>x.id),['AC']);a.equal(f.state().foundations[index].length,0);
});
test('auto-finish preserves a remaining tableau choice, and double-click can win and undo',()=>{
 const f0=fixture(),g=f0.api.createGame({seed:'LAST KING',drawMode:1});
 const ranks=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
 const card=(rank,suit)=>({id:rank+suit,rank,suit,faceUp:true});
 g.state.foundations=f0.api.suits.map(s=>ranks.slice(0,s==='C'?12:13).map(r=>card(r,s)));
 g.state.stock=[];g.state.waste=[card('K','C')];
 g.state.tableau=[[],[],[],[],[],[],[]];
 const f=fixture(new Map([[storageKey,JSON.stringify(f0.api.serialize(g))]]));
 a.equal(f.get('win-panel').hidden,true);
 f.get('auto-finish').click();
 a.match(f.get('status').textContent,/only when tableau choices are exhausted/);
 a.equal(f.state().moveCount,0);
 f.emit(f.get('waste').children.at(-1),'dblclick');
 a.equal(f.state().foundations[3].length,13);a.equal(f.state().waste.length,0);
 a.equal(f.get('win-panel').hidden,false);a.match(f.get('win-summary').textContent,/1 moves in .*Seed LAST KING\./);
 f.get('undo').click();
 a.equal(f.get('win-panel').hidden,true);a.equal(f.state().waste[0].id,'KC');
 f.emit(f.get('waste').children.at(-1),'dblclick');
 a.equal(f.get('win-panel').hidden,false);
 f.get('win-new-game').click();
 a.equal(f.get('win-panel').hidden,true);
 a.equal(f.state().moveCount,0);a.equal(f.state().stock.length,24);
});
test('auto-finish follows two exposed foundation moves and same deal starts cleanly',()=>{
 const f0=fixture(),g=f0.api.createGame({seed:'QUEEN THEN KING',drawMode:1});
 const ranks=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
 const card=(rank,suit)=>({id:rank+suit,rank,suit,faceUp:true});
 g.state.foundations=f0.api.suits.map(s=>ranks.slice(0,s==='C'?11:13).map(r=>card(r,s)));
 g.state.stock=[];g.state.waste=[card('K','C'),card('Q','C')];
 g.state.tableau=[[],[],[],[],[],[],[]];
 const f=fixture(new Map([[storageKey,JSON.stringify(f0.api.serialize(g))]]));
 f.emit(f.document,'keydown',{key:'ArrowRight'});f.emit(f.document,'keydown',{key:'ArrowLeft'});
 a.equal(f.document.activeElement,f.get('foundations').children.at(-1));
 f.get('auto-finish').click();
 a.equal(f.state().moveCount,2);a.equal(f.state().foundations[3].length,13);
 a.equal(f.get('win-panel').hidden,false);
 f.get('win-same-deal').click();
 a.equal(f.get('win-panel').hidden,true);a.equal(f.state().seed,'QUEEN THEN KING');a.equal(f.state().moveCount,0);
});
test('undo after reopening a saved deal restores the exact next draw',()=>{
 const f=fixture(),seed=f.get('seed-entry');seed.value='PERSISTED UNDO';f.emit(seed,'keydown',{key:'Enter'});
 const before=f.state().stock.map(card=>card.id);
 f.get('stock').click();
 const drawn=f.state().waste.at(-1).id;
 const reopened=fixture(f.data);
 a.equal(reopened.get('moves').textContent,'1');a.equal(reopened.get('waste').children.at(-1).dataset.cardId,drawn);
 reopened.get('undo').click();
 a.equal(reopened.get('moves').textContent,'0');a.deepEqual(reopened.state().stock.map(card=>card.id),before);
 a.equal(reopened.state().waste.length,0);
 reopened.get('stock').click();a.equal(reopened.state().waste.at(-1).id,drawn);
});
test('foundation exposes only its top card and Undo restores a legal retreat',()=>{
 const {api}=fixture(),g=api.createGame({seed:'RETREAT'});
 const c=(rank,suit,faceUp=true)=>({id:rank+suit,rank,suit,faceUp});
 g.state.foundations=[[],[],[],[c('A','C'),c('2','C')]];g.state.waste=[c('7','D'),c('8','D')];g.state.stock=[];
 g.state.tableau=[[c('3','H')],[],[],[],[],[],[]];
 const dest={area:'tableau',pileIndex:0};
 a.deepEqual(Array.from(api.legalDestinations(g,'AC')),[]);
 a.equal(api.move(g,'AC',dest),false);a.equal(api.move(g,'7D',dest),false);
 a.equal(api.move(g,'not-a-card',dest),false);
 a.equal(api.move(g,'2C',dest,123),true);a.deepEqual(g.state.tableau[0].map(x=>x.id),['3H','2C']);
 a.equal(api.undo(g),true);a.deepEqual(g.state.foundations[3].map(x=>x.id),['AC','2C']);
});
test('alternating descending runs move as a unit, and cannot auto-move to foundations',()=>{
 const {api}=fixture(),g=api.createGame({seed:'CHAIN'});
 const c=(rank,suit)=>({id:rank+suit,rank,suit,faceUp:true});
 const dest={area:'tableau',pileIndex:1};
 g.state.tableau=[[c('8','C'),c('7','H'),c('6','S')],[c('9','D')],[],[],[],[],[]];
 a.equal(api.autoMove(g,'8C'),false);a.match(g.state.status,/Only one card/);
 a.equal(api.move(g,'8C',dest,456),true);
 a.deepEqual(g.state.tableau[1].map(x=>x.id),['9D','8C','7H','6S']);
 a.equal(api.undo(g),true);
 g.state.tableau[0][1]=c('7','S');
 a.equal(api.move(g,'8C',dest),false);
 g.state.tableau[0][1]=c('6','H');
 a.equal(api.move(g,'8C',dest),false);
});
test('repeated selection clears, and clicking a legal card moves to its pile',()=>{
 const {api}=fixture(),g=api.createGame({seed:'CLICK PATHS'});
 const c=(rank,suit)=>({id:rank+suit,rank,suit,faceUp:true});
 g.state.tableau=[[c('7','H')],[c('8','C')],[c('8','D')],[],[],[],[]];
 g.state.foundations=[[],[],[],[c('A','C')]];
 g.state.stock=[];g.state.waste=[c('2','C')];
 const f=fixture(new Map([[storageKey,JSON.stringify(api.serialize(g))]]));
 const top=i=>f.get('tableau').children[i].children.at(-1);
 top(0).click();a.ok(top(0).classes.has('selected'));
 top(0).click();a.equal(top(0).classes.has('selected'),false);
 top(0).click();top(2).click();a.equal(f.state().moveCount,0);a.ok(top(2).classes.has('selected'));
 top(0).click();top(1).click();
 a.deepEqual(f.state().tableau[1].map(x=>x.id),['8C','7H']);
 const waste=()=>f.get('waste').children.at(-1);
 top(1).click();waste().click();
 a.equal(f.state().moveCount,1);a.ok(waste().classes.has('selected'));
 f.get('foundations').children[3].children.at(-1).click();
 a.deepEqual(f.state().foundations[3].map(x=>x.id),['AC','2C']);
 a.equal(f.state().moveCount,2);
});

test('empty board reports no legal hint and an unselected drop is a no-op',()=>{
 const {api}=fixture(),g=api.createGame({seed:'EMPTY BOARD'});
 g.state.tableau=[[],[],[],[],[],[],[]];g.state.stock=[];g.state.waste=[];
 const f=fixture(new Map([[storageKey,JSON.stringify(api.serialize(g))]]));
 f.get('hint').click();
 a.equal(f.get('status').textContent,'No legal hint available.');
 const pile=f.get('tableau').children[0];
 f.emit(pile,'drop');a.equal(f.state().moveCount,0);
 f.emit(f.document,'keydown',{key:'n'});a.equal(f.state().stock.length,24);
});

test('a selected card remains draggable even without a browser drag payload',()=>{
 const {api}=fixture(),g=api.createGame({seed:'DRAG FALLBACK'});
 g.state.tableau=[[],[],[],[],[],[],[]];g.state.stock=[];
 g.state.waste=[{id:'AS',rank:'A',suit:'S',faceUp:true}];
 const f=fixture(new Map([[storageKey,JSON.stringify(api.serialize(g))]]));
 const card=f.get('waste').children.at(-1), pile=f.get('foundations').children[api.suits.indexOf('S')];
 f.emit(card,'dragstart');a.ok(card.classes.has('dragging'));
 a.equal(f.emit(pile,'dragover').defaultPrevented,true);
 f.emit(card,'dragend');a.equal(card.classes.has('dragging'),false);
 f.emit(pile,'drop');
 a.equal(f.state().foundations[0][0].id,'AS');a.equal(f.state().moveCount,1);
});

test('foundation accepts pointer, Enter and Space while unrelated keys leave selection intact',()=>{
 const {api}=fixture(),game=api.createGame({seed:'FOUNDATION INPUT'});
 game.state.stock=[];game.state.waste=[{id:'AS',suit:'S',rank:'A',faceUp:true}];
 game.state.tableau=[[],[],[],[],[],[],[]];
 const f=fixture(new Map([[storageKey,JSON.stringify(api.serialize(game))]]));
 const ace=()=>f.get('waste').children.at(-1), foundation=()=>f.get('foundations').children[0];
 for (const key of [null,'Enter',' ']) {
  ace().click();
  a.equal(f.emit(foundation(),'keydown',{key:'Tab'}).defaultPrevented,false);
  a.equal(f.state().moveCount,0);
  if (key===null) foundation().click();
  else a.equal(f.emit(foundation(),'keydown',{key}).defaultPrevented,true);
  a.equal(f.state().foundations[0][0].id,'AS');
  f.get('undo').click();
 }
});

test('tableau ignores bubbled card clicks but accepts clicks on the pile background',()=>{
 const {api}=fixture(),game=api.createGame({seed:'PILE INPUT'});
 game.state.stock=[];game.state.waste=[{id:'KS',suit:'S',rank:'K',faceUp:true}];
 game.state.tableau=[[],[],[],[],[],[],[]];
 const f=fixture(new Map([[storageKey,JSON.stringify(api.serialize(game))]]));
 f.get('waste').children.at(-1).click();
 const pile=f.get('tableau').children[0];
 a.ok(pile.classes.has('legal'));
 f.emit(pile,'click',{target: f.get('stock')});
 a.equal(f.state().moveCount,0);
 f.emit(pile,'keydown',{key:'Tab'});
 a.equal(f.state().moveCount,0);
 f.emit(pile,'keydown',{key:' '});
 a.equal(f.state().tableau[0][0].id,'KS');
 f.get('undo').click();
 f.get('waste').children.at(-1).click();
 f.get('tableau').children[0].click();
 a.equal(f.state().tableau[0][0].id,'KS');
});

test('Tab does not start a deal; Enter submits the typed seed',()=>{
 const f=fixture();
 const seed=f.get('seed-entry');
 seed.value='AFTER WIN';
 f.emit(seed,'keydown',{key:'Tab'});
 f.emit(f.document,'keydown',{key:'Tab'});
 a.equal(f.data.has(storageKey),false);
 f.emit(seed,'keydown',{key:'Enter'});
 a.equal(f.state().seed,'AFTER WIN');
 a.equal(f.state().moveCount,0);
});
