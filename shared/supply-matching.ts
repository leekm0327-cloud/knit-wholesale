import { cleanItemName, itemKey, type ItemLabel, type SupplyItem } from './supply-lines';

// Search tolerates punctuation and spacing. Storage and reporting always use the exact pair.
const compact = (s:string) => cleanItemName(s).toLowerCase().replace(/[\s·._(),\-/]/g,'');
const pack = (s:string) => cleanItemName(s).toLowerCase().replace(/[×*]/g,'x')
  .replace(/(\d)\s+(?=\d)/g,'$1|').replace(/\s/g,'');
// Old rows often have the size at the end of the name. Only use this hint for comparisons.
const suffix = /(\d+(?:\.\d+)?\s*(?:kg|mg|g|ml|l|oz|개입|개|팩|매|입|박스|병|봉|장|롤)(?:\s*[×*x]\s*\d+(?:\s*(?:개입|개|팩|매|입|박스|병|봉|장|롤))?)?)\s*\)?$/i;
function parts(item:ItemLabel) {
  const match = !item.spec?.trim() && item.name.trim().match(suffix);
  return {
    name: compact(match ? item.name.trim().slice(0,match.index) : item.name),
    size: pack(match ? match[1] : item.spec ?? ''),
  };
}

export function compatiblePacks(a:ItemLabel,b:ItemLabel) {
  const left=parts(a), right=parts(b);
  return left.size===right.size && (left.name.match(/\d+/g) || []).join('|')===(right.name.match(/\d+/g) || []).join('|');
}

function similarName(a:string,b:string) {
  if (!a || !b) return 0;
  if (a===b) return 100;
  // Egg whites and yolks differ by a single syllable even at the same pack size.
  if ((a.includes('난백') && b.includes('난황')) || (a.includes('난황') && b.includes('난백'))) return 0;
  const [short,long] = a.length<=b.length ? [a,b] : [b,a];
  if (short.length<2) return 0;
  if (long.includes(short)) return 70+Math.round(20*short.length/long.length);
  if (short.length>=4 && long.length>short.length && long.startsWith(short.slice(0,2)) && long.endsWith(short.slice(2))) return 68;
  // A single added, missing or mistyped syllable. Avoid matching two-letter opposites.
  if (short.length>=3 && long.length-short.length<=1) {
    let i=0;
    while (i<short.length && short[i]===long[i]) i++;
    if (short.slice(i+(short.length===long.length?1:0))===long.slice(i+1)) return 75;
  }
  // Reordered words such as '버터 무염' and '무염버터'.
  if (short.length>=4 && short.length===long.length && short.split('').sort().join('')===long.split('').sort().join('')) return 72;
  return 0;
}

export function matchScore(input:ItemLabel, candidate:ItemLabel) {
  const a=parts(input), b=parts(candidate);
  if (a.size && a.size!==b.size) return 0;
  return similarName(a.name,b.name);
}

export function suggestItems(items:SupplyItem[],input:ItemLabel) {
  const query=compact(input.name);
  if (!query) return items.slice(0,4);
  return items.map(item=>{
    const score=Math.max(...[item,...item.aliases].map(label=>{
      const name=compact(label.name);
      if (query===name) return itemKey(input)===itemKey(label)?150:130;
      if (name.startsWith(query)) return 120;
      if ((name+compact(label.spec || '')).includes(query)) return 110;
      return matchScore(input,label);
    }));
    return {item,score};
  }).filter(x=>x.score).sort((a,b)=>b.score-a.score).slice(0,5).map(x=>x.item);
}

// Also catch two new spellings in the same unsaved order. An exact alias is already mapped.
export function similarItems(input:ItemLabel,items:SupplyItem[],previous:ItemLabel[]) {
  const key=itemKey(input);
  const matches:{item:ItemLabel;score:number}[]=[];
  for (const item of items) {
    const labels=[item,...item.aliases];
    if (labels.some(l=>itemKey(l)===key)) return [];
    const score=Math.max(...labels.map(l=>matchScore(input,l)));
    if (score) matches.push({item,score});
  }
  for (const line of previous) {
    if (itemKey(line)===key) return [];
    const score=matchScore(input,line);
    if (score && !matches.some(m=>itemKey(m.item)===itemKey(line))) matches.push({item:line,score});
  }
  return matches.sort((a,b)=>b.score-a.score).slice(0,4).map(m=>m.item);
}
