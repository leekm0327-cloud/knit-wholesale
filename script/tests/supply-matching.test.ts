import assert from 'node:assert/strict';
import { suggestItems, similarItems, compatiblePacks } from '../../shared/supply-matching';
import { itemKey } from '../../shared/supply-lines';

const box={id:1,name:'매일우유 오리지널',spec:'1L × 12팩',orders:6,lastPrice:28000,aliases:[
  {id:2,name:'흰우유 박스',spec:'1L × 12팩'},
]};
const carton={...box,id:3,spec:'1L',aliases:[]};
const cream={...carton,id:4,name:'생크림'};
const history=[box,carton,cream];
assert.equal(suggestItems(history,{name:'흰우유'})[0],box);
assert.deepEqual(suggestItems(history,{name:'매일'}),[box,carton]);
assert.equal(similarItems({name:'매일 우유',spec:'1L x 12팩'},history,[])[0],box);
assert.equal(similarItems({name:'매일우유',spec:'1L'},history,[])[0],carton);
assert.equal(similarItems({name:'매일우유',spec:'900ml'},history,[]).length,0);
assert.equal(similarItems(box.aliases[0],history,[]).length,0);
assert.equal(similarItems({name:'매일우유',spec:'1L'},[],[carton])[0],carton);
const yolk={...carton,name:'난황액',spec:'1kg'};
const white={...carton,name:'난백액',spec:'1kg'};
assert.deepEqual(similarItems(white,[],[yolk]),[]);
assert.deepEqual(similarItems(yolk,[white],[]),[]);
assert.deepEqual(similarItems({name:'난백',spec:'1kg'},[],[yolk]),[]);
assert.deepEqual(similarItems({name:'난황',spec:'1kg'},[white],[]),[]);
assert.deepEqual(suggestItems([yolk],white),[]);
assert.deepEqual(similarItems({name:'살균 난백액 1kg'},[],[{name:'살균 난황액',spec:'1kg'}]),[]);
assert.deepEqual(similarItems({name:'생크림',spec:'1L'},[],[{name:'생크림류',spec:'1L'}]),[{name:'생크림류',spec:'1L'}]);
assert.deepEqual(similarItems({name:'생크렘',spec:'1L'},[],[{name:'생크림',spec:'1L'}]),[{name:'생크림',spec:'1L'}]);
assert(!compatiblePacks(box,carton));
assert(!compatiblePacks({name:'무염버터 450g'},{name:'무염버터 200g'}));
assert(compatiblePacks({name:'무염버터 450g'},{name:'버터 무염',spec:'450 g'}));
assert.notEqual(itemKey(box),itemKey(carton));
assert.notEqual(itemKey({name:'a',spec:'b c'}),itemKey({name:'a b',spec:'c'}));
console.log('PASS: alias and partial search, prior lines, omitted and multiple pack sizes');
