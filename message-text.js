// Word segmentation avoids treating the の in あの or the が in ながら as particles.
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('ja', {granularity:'word'}) : null;
const particles = new Set(['は','が','を','に','へ','で','と','の','も','から','まで','より']);
const japanese = /[\u3040-\u30ff\u3400-\u9fff]/u;
// Never at the start of a line: a second particle (には, でも) and closing marks.
const leans = word => particles.has(word) || /^[、。！？…」]/.test(word);
export function messagePhrases(value) {
  const result=[];
  for (const line of String(value).split('\n')) {
    if(result.length)result.push('\n');
    // Text without Japanese wraps between words; the spaces stay separate so lines can break there.
    if(!japanese.test(line)){result.push(...(line.match(/\S+|\s+/gu)??[]));continue;}
    const tokens=[];
    // Quotes, numeric room identifiers and ellipses are indivisible tokens.
    for(const chunk of line.match(/「[^」]*」|\d+号室|\.{3,}|[^「\d.]+|\d+|./gu)??[]) {
      const protectedToken=/^(「|\d+号室|\.{3})/.test(chunk);
      const words=protectedToken?[chunk]:segmenter?[...segmenter.segment(chunk)].map(s=>s.segment):chunk.match(/から|まで|より|[^はがをにへでとのも。、！？…]+[はがをにへでとのも]?|./gu)??[];
      tokens.push(...words);
    }
    let phrase='';
    tokens.forEach((word,i)=>{
      phrase+=word;
      if(i===tokens.length-1||((particles.has(word)||/[。、！？…]$/.test(word))&&!leans(tokens[i+1]))){result.push(phrase);phrase='';}
    });
  }
  return result;
}
export function renderMessage(element,value,{highlight=''}={}) {
  fitMessageWidth(element);
  element.replaceChildren();
  // The highlighted item name may sit anywhere in the message (English puts it mid-sentence).
  const from=highlight?String(value).indexOf(highlight):-1,to=from+highlight.length;
  let offset=0;
  for(const phrase of messagePhrases(value)) {
    if(phrase==='\n'||/^\s+$/.test(phrase)){element.append(document.createTextNode(phrase));offset+=phrase.length;continue;}
    const span=document.createElement('span');span.className='messagePhrase';
    const a=Math.max(0,from-offset),b=Math.min(phrase.length,to-offset);
    if(from>=0&&a<b){const name=document.createElement('span');name.className='itemName';name.textContent=phrase.slice(a,b);span.append(...[phrase.slice(0,a),name,phrase.slice(b)].filter(x=>x!==''));}
    else span.textContent=phrase;
    element.append(span);offset+=phrase.length;
  }
}

// A Japanese text that does not fit on one line: every sentence starts a line of its own. A sentence that is still too long
// is cut where it reads best (after 、 rather than after another particle, and hardly ever after の) into lines of like length.
function cuts(widths,ends,max){   // -> the phrases that start a new line
  const n=widths.length,best=[0],from=[];
  for(let j=1;j<=n;j++){
    best[j]=Infinity;
    for(let i=j-1,sum=0;i>=0;i--){
      sum+=widths[i];if(sum>max&&i<j-1)break;
      const cost=best[i]+.4+(1-sum/max)**2+(j<n?ends[j-1]:0);
      if(cost<best[j]){best[j]=cost;from[j]=i;}
    }
  }
  const starts=[];for(let j=from[n];j>0;j=from[j])starts.push(j);
  return starts;
}
function breakLines(el){
  for(const br of el.querySelectorAll('br.wrap'))br.remove();
  if(!japanese.test(el.textContent))return;
  const paragraphs=[[]];   // the text between two line breaks of its own
  for(const node of el.childNodes)if(node.className==='messagePhrase')paragraphs.at(-1).push(node);else if(node.nodeType===3&&node.data.includes('\n'))paragraphs.push([]);
  const max=el.getBoundingClientRect().width,starts=[];
  for(const phrases of paragraphs){
    for(const p of phrases){p.style.whiteSpace='';if(p.offsetWidth>max)p.style.whiteSpace='normal';}   // wider than the smallest screens
    const top=phrases[0]?.offsetTop;if(phrases.every(p=>p.offsetTop===top))continue;
    let sentence=[];
    for(const p of phrases){
      sentence.push(p);if(p!==phrases.at(-1)&&!/[。！？]$/.test(p.textContent))continue;
      const s=sentence;sentence=[];if(s[0]!==phrases[0])starts.push(s[0]);
      starts.push(...cuts(s.map(q=>q.getBoundingClientRect().width),s.map(q=>/、$/.test(q.textContent)?0:/の$/.test(q.textContent)?1:.3),max).map(i=>s[i]));
    }
  }
  for(const p of starts){const br=document.createElement('br');br.className='wrap';p.before(br);}
}

// Shrink-to-fit after wrapping: CSS keeps a wrapped block at full available width, which pushes left-aligned
// lines off-centre. Measure the widest rendered line and size the block to it so the block itself stays centred.
const fitted=new Map();
function fitAll(){
  scheduled=false;
  for(const [el,state] of fitted){
    if(!el.isConnected){fitted.delete(el);continue;}
    const visible=el.offsetParent!==null&&!el.closest('[hidden]');
    const key=visible?el.textContent+'|'+innerWidth+'x'+innerHeight:'';
    if(key===state.key)continue;
    state.key=key;el.style.width='';
    if(!visible)continue;
    breakLines(el);
    const box=el.getBoundingClientRect();let right=box.left;
    for(const r of el.querySelectorAll('.messagePhrase'))for(const rect of r.getClientRects())right=Math.max(right,rect.right);
    if(right>box.left)el.style.width=Math.ceil(right-box.left+1)+'px';
  }

}
let scheduled=false;
// Fit in a microtask, i.e. after the current change but before the browser paints. A requestAnimationFrame
// callback would land one frame late when the text is set from inside the game loop, so the unfitted
// (left-shifted) block was visible for a frame.
function scheduleFit(){if(!scheduled){scheduled=true;queueMicrotask(fitAll);}}
function fitMessageWidth(element){fitted.set(element,{key:null});scheduleFit();}
addEventListener('resize',scheduleFit);
visualViewport?.addEventListener('resize',scheduleFit);
const refitAll=()=>{for(const state of fitted.values())state.key=null;scheduleFit();};   // letters have new widths
document.fonts?.ready.then(refitAll);
document.fonts?.addEventListener('loadingdone',refitAll);
// Captions can become visible after renderMessage; observe visibility/content changes, not fitted widths.
new MutationObserver(records=>{
  if(records.some(r=>[...fitted.keys()].some(el=>r.target===el||el.contains(r.target)||r.target.contains?.(el))))scheduleFit();
}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','class']});
