'use strict';
(() => {
const $=id=>document.getElementById(id),all=selector=>Array.from(document.querySelectorAll(selector))
const D=JSON.parse($('archive').textContent), pictures=D.shots
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const text=(id,s)=>$(id).textContent=s,markup=(id,s)=>$(id).innerHTML=s
const press=(el,on)=>el.setAttribute('aria-pressed',String(on)),fmt=(x,n=2)=>Number(x).toFixed(n)
const camera={ '01':'組裝全艦','02':'艦體縱剖','03':'艦島剖面','04':'分層俯視','05':'分層展開','06':'航行展示' }
const levels=['肋骨及舷側防護','內底板及主機','第二平台','第一平台','最下甲板','下甲板','中甲板','上甲板','高角砲甲板','飛行甲板']
const short=['艦底防護','內底板','第二平台','第一平台','最下甲板','下甲板','中甲板','上甲板','高角砲','飛行甲板']
const z=[-9.67,-8.26,-6.17,-3.78,-1.23,1.25,4.05,6.85,9.48,12.33]
const grades={A:'圖示用途同大致位置',B:'附近功能區推定',C:'補配或資料有歧義'}
let version='Upgraded',deck=6,pick='025',markers=true,showAll=false,album=0,topic=0
const mview=(key,label='3D 檢視')=>'<button class="spin" data-model="'+key+'">'+label+'</button>'
const selectedList=()=>[...D.rooms,...D.park[version]]
const entry=k=>selectedList().find(r=>r.code===k)
const actual=k=>version==='1944' && pictures['1944_'+k]?'1944_'+k:k
const shot=k=>pictures[k]||['','',0,0]
const title=k=>(k.startsWith('1944_')?'1944 對照　':'')+shot(k)[1]
const refs=s=>s.split(' ').filter(k=>D.sources[k]).map(k=>{
 const [label,url]=D.sources[k][0]
 return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(label)}" aria-label="${esc(k+' '+label)}">${esc(k)} ↗</a>`
}).join('')
const image=(k,c='plainphoto',lazy=true)=>pictures[k]?`<button class="${c}" data-open="${k}" aria-label="放大${esc(title(k))}"><img decoding="async" src="${shot(k)[5]}" width="${shot(k)[2]}" height="${shot(k)[3]}" alt="${esc(title(k))}" ${lazy?'loading="lazy"':''}><span class="expand" aria-hidden="true">⤢</span></button>`:''
const tile=(k,cl='')=>pictures[k]?`<button class="tile ${cl}" data-open="${k}"><span class="photo"><img loading="lazy" decoding="async" src="${shot(k)[4]}" width="${shot(k)[2]}" height="${shot(k)[3]}" alt=""></span><span class="lab"><span>${k.replace('1944_','').replace('F_','')}</span><strong>${esc(title(k))}</strong><i>↗</i></span></button>`:''
function pictureGroup(el,k){
 const parent=el.closest('#seatkit,#objects,#gallery,#airlist,#detail,#study,#camrows')
 const a=parent?Array.from(parent.querySelectorAll('[data-open]'),e=>e.dataset.open):['W1','W2','W4','W7','1944_W1']
 return [...new Set((a.includes(k)?a:[k]).filter(x=>pictures[x]))]
}
let view=[],vi=0
function zoomPhoto(large,x=.5,y=.5){
 const h=$('holder')
 h.classList.toggle('actual',large)
 text('scale',large?'配合視窗':'原大')
 h.scrollLeft=x*h.scrollWidth-h.clientWidth/2
 h.scrollTop=y*h.scrollHeight-h.clientHeight/2
}
function showFrame(i){
 vi=(i+view.length)%view.length
 const k=view[vi], [file,n,w,h]=shot(k),code=k.replace('1944_','').replace('F_','')
 const source=k.startsWith('1944_')?'1944':'Upgraded'
 const s=D.cams[source][code]
 const prefix=s?`${s[0]}　${code}　`:code+'　'
 text('vcap',prefix+title(k))
 text('vindex',`${vi+1} / ${view.length}`)
 $('big').src=file
 $('big').alt=title(k)
 $('original').href=file
 text('vdetail',`${w} × ${h} px`)
 $('prev').disabled=$('next').disabled=view.length<2
 zoomPhoto(false)
 const desc=k.startsWith('F_')||k.startsWith('T')||k.startsWith('N')?'':source==='1944'?'1944 對照':''
 if(desc)$('vcap').title=desc
}
function open(k,a=[k]){
 if(!pictures[k])return
 view=a.filter(x=>pictures[x])
 if(!view.includes(k))view.unshift(k)
 showFrame(view.indexOf(k))
 if(!$('viewer').open)$('viewer').showModal()
 $('dismiss').focus()
}
$('dismiss').onclick=()=>$('viewer').close()
$('next').onclick=()=>showFrame(vi+1)
$('prev').onclick=()=>showFrame(vi-1)
$('scale').onclick=()=>zoomPhoto(!$('holder').classList.contains('actual'))
$('holder').onclick=e=>{
 const b=$('big').getBoundingClientRect()
 zoomPhoto(!$('holder').classList.contains('actual'),(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height)
}
$('viewer').onkeydown=e=>{
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){showFrame(vi+(e.key==='ArrowLeft'?-1:1));e.preventDefault()}
}
const box=r=>r.serial?[145+r.xyz[0],30-r.xyz[1],0,0]:[145+Math.min(...r.x),30-Math.max(...r.y),Math.abs(r.x[1]-r.x[0]),Math.abs(r.y[1]-r.y[0])]
const middle=r=>{const [x,y,w,h]=box(r);return [x+w/2,y+h/2]}
const cur=()=>selectedList().filter(r=>r.d===deck)
const map=$('map'),ns='http://www.w3.org/2000/svg'
const limit=(v,a,b)=>Math.min(b,Math.max(a,v))
let zoom=1,cx=145,cy=30,drag=null,blocked=false
function frame(){
 const asp=map.clientWidth/Math.max(1,map.clientHeight)
 const w=290/zoom,h=Math.min(w/asp,60)
 cx=limit(cx,w*.5,290-w*.5)
 cy=limit(cy,h*.5,60-h*.5)
 map.setAttribute('viewBox',[cx-w/2,cy-h/2,w,h].join(' '))
 map.classList.toggle('zoomed',zoom>1.001)
 text('reset',+zoom.toFixed(1)+'×')
 $('minus').disabled=zoom<=1
 $('plus').disabled=zoom>=9
}
const xy=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse())
function magnify(z,p){
 const prev=zoom
 zoom=limit(z,1,9)
 if(p){
   cx=p[0]-(p[0]-cx)*prev/zoom
   cy=p[1]-(p[1]-cy)*prev/zoom
 }else if(zoom>1&&prev===1&&pick){
   ;[cx,cy]=middle(entry(pick))
 }
 frame()
}
function center(r,z=zoom){zoom=limit(z,1,9);[cx,cy]=middle(r);frame()}
$('reset').onclick=()=>magnify(1)
$('plus').onclick=()=>magnify(zoom*1.65)
$('minus').onclick=()=>magnify(zoom/1.65)
$('fullmap').onclick=()=>open(actual('D'+deck),levels.map((_,i)=>actual('D'+(9-i))))
$('markers').onclick=()=>{markers=!markers;refreshMarks()}
map.addEventListener('wheel',e=>{
 if(!e.ctrlKey&&!e.shiftKey)return
 e.preventDefault()
 const p=xy(e);magnify(zoom*(e.deltaY<0?1.28:1/1.28),[p.x,p.y])
},{passive:false})
map.addEventListener('dblclick',e=>{e.preventDefault();let p=xy(e);if(zoom>=7)magnify(1);else{cx=p.x;cy=p.y;zoom=Math.min(zoom*3.2,9);frame()}})
map.onpointerdown=e=>{
 if(e.button!==0)return
 blocked=false
 drag={id:e.pointerId,cx,cy,x:e.clientX,y:e.clientY,s:map.getScreenCTM().a}
}
map.onpointermove=e=>{
 if(drag&&drag.id===e.pointerId&&zoom>1){
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(Math.abs(dx)+Math.abs(dy)>4||blocked){
   blocked=true;map.setPointerCapture(e.pointerId)
   map.classList.add('moving');$('tooltip').hidden=true
   cx=drag.cx-dx/drag.s;cy=drag.cy-dy/drag.s;frame()
  }
  return
 }
 const t=$('tooltip'),r=e.target.dataset.code&&entry(e.target.dataset.code)
 t.hidden=!r||e.pointerType==='touch'
 if(!t.hidden){
    text('tooltip',r.code+'　'+r.name+(r.serial?'　'+r.serial:''))
    const rect=map.getBoundingClientRect()
    t.style.left=limit(e.clientX-rect.left+12,0,rect.width-t.offsetWidth-5)+'px'
    t.style.top=limit(e.clientY-rect.top-43,3,rect.height-t.offsetHeight-3)+'px'
 }
}
map.onpointerup=map.onpointercancel=()=>{drag=null;map.classList.remove('moving')}
map.onpointerleave=()=>{$('tooltip').hidden=true}
map.onclick=e=>{if(e.target.dataset.code&&!blocked){select(e.target.dataset.code,false,true)}blocked=false}
map.onkeydown=e=>{if(e.target.dataset.code&&['Enter',' '].includes(e.key)){select(e.target.dataset.code,false,true);e.preventDefault()}}
function refreshMarks(){
 $('traces').style.display=markers?'':'none'
 press($('markers'),markers);text('markers',markers?'隱藏標記':'顯示標記')
 for(const el of $('traces').children){
  const chosen=el.dataset.code===pick
  el.classList.toggle('chosen',chosen)
  press(el,chosen)
 }
}
function makeMap(){
 const records=cur(),planes=records.filter(r=>r.serial).length
 const k='D'+deck,file=actual(k)
 $('levelview').dataset.model='Deck'+deck
 all('#decks button').forEach(b=>press(b,+b.dataset.layer===deck))
 markup('maplabel',`<b>${k}</b><strong>${levels[deck]}</strong><small>Z ${z[deck]>0?'+':''}${fmt(z[deck])} m　·　${records.length?[(records.length-planes)?(records.length-planes)+' 處艙區':'',planes?planes+' 架飛機':''].filter(Boolean).join('　'):'全層視圖'}</small>`)
 $('deckpic').setAttribute('href',shot(file)[0])
 $('fullmap').disabled=!pictures[file]
 const g=$('traces');g.replaceChildren()
 for(const r of records){
  const [x,y,w,h]=box(r),mark=document.createElementNS(ns,r.serial?'circle':'rect')
  const attrs=r.serial?{cx:x,cy:y,r:1.3}:{x,y,width:w,height:h}
  Object.assign(attrs,{class:r.grade||'F','data-code':r.code,role:'button',tabindex:'0','aria-label':r.code+' '+r.name+' '+(r.serial||r.side)})
  for(const [k,v] of Object.entries(attrs))mark.setAttribute(k,v)
  g.append(mark)
 }
 refreshMarks();frame()
}
window.addEventListener('resize',frame)


const aliases={brief:'飛行員飛行機準備會議簡報',ward:'軍官飯堂士官室椅餐枱',repair:'發動機維修工場',photo:'寫真攝影沖曬暗房',woodshop:'木匠',berth:'水兵寢室',mess:'食堂飯廳',radio:'無線電通訊'}
const fold=s=>String(s||'').toLowerCase().replace(/\s+/g,'').replace(/[砲]/g,'炮').replace(/[眞]/g,'真').replace(/[臺枱]/g,'台').replace(/[櫈]/g,'凳')
function filtered(){
 const s=fold($('search').value)
 if(!s)return showAll?selectedList():cur()
 return selectedList().filter(r=>fold([r.code,r.name,r.grade,r.serial,r.k,r.camera,r.english,r.side,'D'+r.d,r.title,r.location,r.fit,aliases[r.k],r.basis,r.seats].join(' ')).includes(s))
}
function list(focus=false){
 const a=filtered(),search=!!$('search').value.trim()
 text('resultcount',`${search?'搜尋結果':showAll?'全艦':'D'+deck}　${a.length} 項`)
 text('all',search?'清除搜尋':showAll?'只顯示本層':'顯示全部')
 press($('all'),showAll)
 const old=$('hits').scrollTop
 markup('hits',a.length?a.map(r=>`<button data-id="${r.code}" aria-pressed="${r.code===pick}"><b>${r.code}</b><span>${esc(r.serial?r.serial+' '+r.name:r.name)}</span><small>D${r.d}　${r.grade||'✈'}</small></button>`).join(''):'<small>搵唔到相符項目。試吓另一個艙號、機種或者關鍵字。</small>')
 $('hits').scrollTop=old
 if(focus){
  const hit=$('hits').querySelector('[aria-pressed=true]')
  if(hit){
   const a=hit.getBoundingClientRect(),b=$('hits').getBoundingClientRect()
   if(a.top<b.top||a.bottom>b.bottom)$('hits').scrollTop+=a.top-b.top-25
  }
 }
}
function metadata(a){return '<div class="meta">'+a.filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join('')+'</div>'}
function detail(){
 const r=entry(pick)
 if(!r){
   const intro=[
     '呢層抽出肋骨、防護構造同軸系。喺場景 04 關閉 D0 下嘅舷側及水平防護組，就可以睇入框架。',
     '八座缶同四組主機按區域放置。主機設備集中喺 D1 展示，其他層嘅空白位置可能係跨層機房。',,,,,,,,
     '飛行甲板有前後兩部升降機、着艦標線同攔阻索。揀飛機圓點會顯示相應嘅獨立模型。'
   ]
   const pic=deck===0?'P1':deck===1?'D14':'D11'
   markup('detail',`<div><div class="over">04　／　D${deck}</div><h3>${levels[deck]}</h3><p>${intro[deck]||'揀色框或者搜尋列表入面嘅艙室。'}</p><p>呢層冇獨立編號嘅艙室。</p><div class="modelLinks">${mview("Deck"+deck,"3D 睇本層")}</div></div><figure>${image(pic)}<figcaption>${esc(title(pic))}</figcaption></figure>`)
   return
 }
 if(r.serial){
  const p=D.aircraft[r.k],k='F_'+r.k
  const msg=r.k==='A7M2_F'?'烈風摺翼係假想改裝，摺線同角度由模型空間推定。':r.k.endsWith('_F')?'摺翼鉸位同收納角度係近似。':'展翼停放。'
  markup('detail',`<div><div class="over">D${r.d}　／　${levels[r.d]}　·　${r.serial}</div><h3>${p.name}</h3><small>${r.k}　／　${version==='1944'?'1944 機種對照':'假想升級機群'}</small><p>${msg}尾號同停放次序用作模型識別。</p>${metadata(['停放 '+p.parked.map(n=>fmt(n,2)).join(' × ')+' m','離側緣 '+fmt(r.edge,3)+' m',r.clear==null?'':'上方淨空 '+fmt(r.clear,3)+' m','艏向角 '+r.yaw+'°','X, Y, Z　'+r.xyz.map(v=>fmt(v)).join(' / ')+' m'])}<div class="modelLinks">${mview(k)}<button class="spot" data-model="Deck${r.d}" data-focus="${r.code}">3D 睇機位</button></div></div>
  <figure>${image(k)}<figcaption>${p.name}　／　獨立機體示例</figcaption></figure>`)
  return
 }
 const link=r.camera.split(' ').filter(Boolean),k=link[0]
 const [px,py,pw,ph]=box(r),width=Math.max(23,pw*1.45,ph*2.8),height=width*.54
 const crop='<svg class="planmini" viewBox="'+[px+pw/2-width/2,py+ph/2-height/2,width,height].join(' ')+'" aria-label="局部甲板圖"><image x="0" y="0" href="'+shot(actual(r.deck))[0]+'" width="290" height="60"/><rect x="'+px+'" y="'+py+'" width="'+pw+'" height="'+ph+'" fill="none" stroke="#ffc665" stroke-width=".14"/></svg>'
 const pic=k&&pictures[k]?`<figure>${image(k)}<figcaption>01　／　${k}　${r.name}</figcaption>${link.slice(1).map(c=>`<button class="spot" data-open="${c}">放大 ${c} 細節　↗</button>`).join('')}</figure>`:
 `<div class="nopic">${crop}<small>${r.deck}　／　${r.code}</small><p>上圖金色框係呢個空間喺甲板上嘅位置。按 3D 掣可以睇入艙內。</p><p>${k?'相機　'+r.camera:'呢處冇專屬室內相機。'}</p><a href="ROOMS.csv" download>艙室表　↓</a></div>`
 const mid=middle(r)
 markup('detail',`<div><div class="over">${r.code}　／　${r.deck} ${r.title}　·　${r.side}</div><h3>${esc(r.name)}</h3><small>${r.grade}　${grades[r.grade]}　／　${esc(r.english)}</small>
 <p>${esc(r.location)}</p><p>${esc(r.fit)}</p>${r.seats?'<p class="seatinfo"><strong>模型坐具</strong>　'+esc(r.seats)+'</p>':''}${metadata([`${fmt(r.length)} × ${fmt(r.width)} × ${fmt(r.h)} m`,'X '+fmt(mid[0]-145)+'　Y '+fmt(30-mid[1]),r.access,r.ports?`${r.ports} 個舷窗`:''])}
 <div class="refs">${refs(r.refs)}<small>${esc(r.basis)}</small></div><div class="modelLinks">${mview(r.code,"3D 睇艙內")}<a class="spot walkTo" href="${walkURL(r.code)}">行去呢間艙　↗</a>${r.seats?'<button class="spot" data-model="'+r.code+'" data-focus="S1">逐件睇坐具</button>':''}<button class="spot" data-model="Deck${r.d}" data-focus="${r.code}">3D 睇四周</button><button class="spot" data-local="${r.code}">定位放大　＋</button></div></div>${pic}`)
}
function select(k,move=false,fromMap=false){
 const r=entry(k);if(!r)return
 const changed=r.d!==deck
 pick=k;deck=r.d;markers=true
 if(changed){zoom=1;makeMap()}else refreshMarks()
 if(fromMap){
  $('search').value='';showAll=false
 }else if(move)center(r,Math.max(zoom,3.5))
 else if(zoom>1)center(r)
 list(true);detail()
}
function chooseDeck(i){
 deck=i;zoom=1;markers=true
 $('search').value='';showAll=false
 const preferred=['','','','','213','037','025','007','016','F01'][i]
 pick=preferred||(cur()[0]||{}).code||''
 makeMap();list(true);detail()
}
function jump(k){
 $('search').value='';showAll=false
 select(k,true)
 $('atlas').scrollIntoView({block:'start'})
}
$('search').oninput=()=>{list();$('hits').scrollTop=0}
$('search').onkeydown=e=>{
 if(e.key==='Enter'&&filtered().length){select(filtered()[0].code,true);e.preventDefault()}
}
$('all').onclick=()=>{
 if($('search').value.trim()){$('search').value='';showAll=false}
 else showAll=!showAll
 list(true)
}
markup('decks',levels.map((_,j)=>9-j).map(i=>`<button type="button" data-layer="${i}" title="${levels[i]}"><b>D${i}</b>${short[i]}</button>`).join(''))

const subjects=[
 ['軍官用椅','025','R6','士官次室嘅木椅','高直木背、橫檔、淺色坐墊同釘邊，參照長門號士官次室嘅館藏椅。大鳳嘅甲板圖有標示士官次室。','館藏椅現有嘅腳輪未能證實係原裝。模型採用四腳落地，木料色澤、坐墊、枱凳數量同擺位均屬推定。','N1 G2 D1'],
 ['搭乘員待機室','016','R8','木長凳同飛行裝具','高角砲甲板嘅圖上標示 Pilot Room。按待機同簡報用途安排木長凳、海圖枱、黑板、飛行帽、護目鏡同救生衣。','未見本艦室內照片可以證實椅凳型式。牆上嘅圖同枱上記錄係模型示意。','G1 F1 F2 M1'],
 ['兵員居住區','022','R4','木衣箱兼坐具','日本海軍兵員用木衣箱兼做座位，幾個人共用。分格箱蓋、搭扣、把手同鉸鏈依用途推定，摺枱同鋪位共用空間。','採用多層吊鋪方案。關於大鳳嘅收納形式只有間接記述，床架、間距同吊索均屬推定。','G2 J1 J2 J3'],
 ['電信室','015','R3','無線電值勤席','工作枱設木製四腳凳，檯面配置收信機、耳機、電鍵同線圈盒。儀器面板依同期圖像重建。','艙室位置同無線電設備計畫可以由資料核對，個別房間用咩機型、操作席點樣排都未能確定。','G2 S1 R1 R2'],
 ['木工場','267','R11','鉋、鑿同手鋸','模型按木工作業需要放置工作枱、木料架、鉋同手鋸。手工具各自建模。','工作間嘅器物比例、木料種類、工具存放方式同件數都係推定。','G1'],
 ['寫眞室','050','R10','航空相機同暗房','攝影工作枱設框式取景相機、放大機同濕處理器具。相機亦可以喺 N6 單獨睇。','依照同期航空攝影器材作外觀類比，無法證明大鳳有同一部實機。','G1 P1']
]
function renderStudy(){
 markup('topics',subjects.map(([label],i)=>`<button data-study="${i}" aria-pressed="${topic===i}">${label}</button>`).join(''))
 const [label,id,k,name,p,q,s]=subjects[topic],r=entry(id)
 markup('study',`<figure class="studyphoto">${image(k)}<figcaption>01　／　${k}　·　${r.deck}　${r.side}　·　${id} ${r.name}</figcaption></figure><div class="note"><small class="mono">${id}　／　${r.deck}　·　${r.grade} 級區位</small><h3>${name}</h3><p>${p}</p><p>${q}</p><div class="refs">${refs(s)}</div><div class="modelLinks">${mview(id,"3D 睇艙內")}<button class="spot" data-jump="${id}">去甲板圖　↑</button></div></div>`)
}
markup('objects',['N1','N2','N4','N5','N7','N8','N3','N6'].filter(k=>pictures[k]).map(k=>'<div class="piece">'+tile(k)+mview(k==='N2'?'N1':k)+'</div>').join(''))
function renderAir(){
 const a=D.park[version],hist=version==='1944'
 text('airnote',hist?'以 1944 年 6 月所見機種作代表配搭。不同記錄對實載數目有出入，模型嘅尾碼同機位只供識別。':'保留大鳳嘅二戰艦體同內裝，配搭烈風、流星改同彗星三三型。呢套機群係假想配置，烈風摺翼同樣屬推定。')
 const files=Object.entries(D.aircraft).filter(([k,p])=>p.v===version)
 markup('airlist','<div class="planesum">'+Object.entries(D.flights[version]).map(([k,n])=>`<span><b>${n}</b> ${D.aircraft[k].name}</span>`).join('')+'</div><div class="hangar">'+files.map(([key,p])=>{
   const parked=a.find(r=>r.k===key)
   return `<article class="plane">${image('F_'+key,'photo')}<div class="row"><h3>${p.name}</h3><code>${key}</code></div><p>機軸長 ${p.dims[0]}　／　展翼 ${p.dims[1]} m<br>停放　${p.parked.map(n=>fmt(n,2)).join(' × ')} m</p><div class="row">${mview("F_"+key)}${parked?`<button class="spot" data-jump="${parked.code}">睇機位　↑</button>`:''}</div></article>`
 }).join('')+'</div>')
 $('parkingcsv').href=version+'_aircraft.csv'
}


if(D.seating?.length){
 const seats=D.seating.map(({key,room,name,note})=>`<div class="seatrow">
   <button class="seatpic" data-open="${key}" title="放大圖版"><img loading="lazy" decoding="async" src="${shot(key)[4]}" alt=""><small>${key}</small><b>${esc(name)}</b></button>
   <button class="spin" data-model="${room}" data-focus="S1" title="${esc(note)}" aria-label="3D 檢視${esc(name)}">3D</button>
   <button class="seatroom" data-jump="${room}" aria-label="前往艙室 ${room}">${room}　↑</button>
 </div>`).join('')
 markup('seatkit',`<div class="strip"><div><h3>六款艦上坐具</h3><span>原艙網格　／　S 系列</span></div><a href="history.txt">坐具出處　↗</a></div>
 <div class="seatset"><figure>${image('S0')}<figcaption>同一比例排列，點圖可以放大。　<a href="guide.txt">3D 操作指南　↗</a></figcaption></figure><div class="seatlist">${seats}</div></div>`)
 $('seatkit').hidden=false

}
const albums=[
 ['縱剖與分層','X1 P1 I1 X3 X4 X6 X7 X8 I2 I4 X2 X5 X9 X10 X11 X12 X13 X14 I3 I5 P2 P3 P4 P5 D11 1944_X1','X1 從左舷望入。赭色代表切邊，兩個實體主檔都可以切換至 02 至 05 研究各層。'],
 ['艦體','W1 W2 W7 W4 A1 A2 A3 A4 A5 A6 A7 A8 W3 W5 W6 W8 W9 W10 W11 W12 1944_W1 1944_W4 1944_A1 1944_A4','海面展示使用場景 06，艦底同軸系可喺 01 研究。航行效果係靜態展示。'],
 ['高角炮與機銃','T1 T2 T3 T4 T5 T6 A12 A11 A9 A10','獨立炮座 T1 依提供嘅斜視插圖取景。T2 睇防盾同兩邊觀瞄窗，T3、T4、T5 依次係正視、側視同俯視，T6 睇背面。後部支承同器械外觀屬推定。'],
 ['艦橋','B1 B3 B8 B7 B5 B6 B2 B4 B9 B10','羅針艦橋、操舵室同防空指揮所分層建模。'],
 ['飛行隊與機庫','C4 C3 C5 H1 H2 H3 H5 C1 C2 C6 C7 C8 H4 H6 H7 D13 D19 1944_C1 1944_C2 1944_C3 1944_C4 1944_C5 1944_C6 1944_C7 1944_C8 1944_H1 1944_H2 1944_H3 1944_H4 1944_H6 1944_H7 1944_D13 1944_D19','圖說有「1944 對照」嘅係當年機種配置，其他係假想升級配置。'],
 ['艙內生活','R6 R8 R3 R1 R14 R4 R13 R7 R15 R9 R2 R5 R10 R12 R11','相機編號由 R1 到 R15。按艙房搵考證資料可以用頁頂甲板圖。'],
 ['機械設備','E1 E2 E3 E4 E5 E6 L1 L2 L3 L4 L5 L6','發電設備、操舵機、缶室同機械室以外觀重建。管路只模擬可見接駁，未形成實際操作迴路。'],
 ['甲板圖','D11 D9 D8 D7 D6 D5 D4 D3 D2 D1 D0 D12 D14 D15 D16 D17 D18 1944_D9 1944_D7 1944_D5','數字由 D9 飛行甲板遞減至 D0 艦底防護。D0 至 D9 係個別全層，D11 係總圖，D12 起為局部放大。']
]
function renderAlbum(){
 const [name,keys,description]=albums[album]
 const codes=keys.split(' ').filter(k=>pictures[k])
 markup('albums',albums.map(([n,ks],i)=>`<button data-album="${i}" aria-pressed="${i===album}">${n}</button>`).join(''))
 text('albumhint',description);if(album===3)$('albumhint').insertAdjacentHTML('beforeend','<div class="modelLinks">'+mview('IslandCut','3D 逐層睇艦橋')+'</div>');if(album===2)$('albumhint').insertAdjacentHTML('beforeend','<div class="modelLinks">'+mview('T1','3D 檢查炮座')+'</div>');if(album===1)$('albumhint').insertAdjacentHTML('beforeend','<div class="modelLinks">'+mview('Ship','3D 全艦')+'</div>')
 markup('gallery',codes.map((k,i)=>tile(k,shot(k)[2]/shot(k)[3]>2.22||k==='D11'?'wide':/^T|^P|^I/.test(k)?'free':'')).join(''))
}
markup('scene',$('scene').innerHTML+Object.entries(camera).map(([s,n])=>`<option value="${s}">${s}　${n}</option>`).join(''))
function cameras(){
 const q=fold($('camsearch').value),scene=$('scene').value
 const a=Object.entries(D.cams[version]).filter(([k,[s,n]])=>(!scene||s===scene)&&(!q||fold([k,s,camera[s],n].join(' ')).includes(q)))
 text('camcount',a.length+' 部')
 markup('camrows',a.length?a.map(([k,[s,n,lens]])=>{
  const code=actual(k)
  const same=!(version==='1944'&&code===k&&/^[AXCPHW]|^D(11|13|19)/.test(k))
  return `<tr><td>${s}　${camera[s]}</td><td>${k}</td><td>${esc(n)}</td><td>${lens==='ORTHO'?'正交':'透視'}</td><td>${pictures[code]?`<button data-open="${code}">${same?'睇圖':'升級圖'} ↗</button>`:'—'}${s==='02'||s==='03'?`<button class="quickcut" data-model="${s==='02'?'LongCut':'IslandCut'}" data-focus="${k}">3D</button>`:''}</td></tr>`
 }).join(''):'<tr><td colspan="5">冇相符嘅相機。試吓清除搜尋或者轉去全部場景。</td></tr>')
 $('camcsv').href=version+'_cameras.csv'
 $('camrows').parentElement.parentElement.scrollTop=0
}
$('camsearch').oninput=cameras
$('scene').onchange=cameras
function walkURL(destination=''){
 const base='walk/'
 return base+'?wing='+(version==='1944'?'1944':'upgraded')+(destination?'&to='+encodeURIComponent(destination):'')
}
function switchVersion(v){
 const r=entry(pick)
 if(v!==version){
    version=v
    if(r?.serial){
       const newr=D.park[v].find(x=>x.code===pick&&x.d===deck)||D.park[v].find(x=>x.d===deck)
       pick=newr?.code||''
       if(newr&&zoom>1)center(newr)
    }
 }
 all('[data-version]').forEach(el=>press(el,el.dataset.version===v))
 all('[data-walk]').forEach(el=>el.href=walkURL())
 const k=actual('W1')
 $('lead').dataset.open=k
 $('lead').querySelector('img').src=shot(k)[5]
 text('leadcaption','右舷航行　／　'+(v==='1944'?'1944 年機種對照':'假想升級機群'))
 makeMap();list(true);detail();renderAir();cameras()
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset
 if(d.open)open(d.open,pictureGroup(b,d.open))
 else if(d.version)switchVersion(d.version)
 else if(d.layer!==undefined)chooseDeck(+d.layer)
 else if(d.id)select(d.id,true)
 else if(d.jump)jump(d.jump)
 else if(d.local)center(entry(d.local),6)
 else if(d.study!==undefined){topic=+d.study;renderStudy();$('topics').querySelector('[aria-pressed=true]').focus({preventScroll:true})}
 else if(d.album!==undefined){album=+d.album;renderAlbum();$('albums').querySelector('[aria-pressed=true]').focus({preventScroll:true})}
})
const links=all('nav a'),parts=links.map(e=>document.querySelector(e.hash))
let pending=false
function indicate(){
 const y=window.innerHeight*.36
 let on=parts.findLastIndex(el=>el.getBoundingClientRect().top<y)
 links.forEach((l,i)=>{l.classList.toggle('sel',i===on);if(i===on)l.setAttribute('aria-current','location');else l.removeAttribute('aria-current')})
 pending=false
}
window.addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(indicate)}},{passive:true})
all('[data-ref]').forEach(a=>a.innerHTML=refs(a.dataset.ref))
text('refsummary',`資料連結　／　${Object.keys(D.sources).length} 組　·　來源網頁需連線開啟`)
markup('sourcelist',Object.entries(D.sources).map(([k,links])=>`<div><b>${k}</b><span>${links.map(([title,url])=>`<a target="_blank" rel="noopener noreferrer" href="${esc(url)}">${esc(title)} ↗</a>`).join('')}</span></div>`).join(''))


switchVersion(new URLSearchParams(location.search).get('wing')==='upgraded'?'Upgraded':'1944');renderStudy();renderAlbum();indicate()
})()

;(function(){
 const node=id=>document.getElementById(id), dialog=node('library'),sel=node('book'),article=node('pagebody')
 const docs=Array.from(document.querySelectorAll('template[data-guide]'))
 docs.forEach(t=>sel.append(new Option(t.dataset.name,t.dataset.guide)))
 function show(t){
   sel.value=t.dataset.guide
   node('bookfile').href=t.dataset.guide
   article.replaceChildren(t.content.cloneNode(true))
   article.scrollTop=0
   if(!dialog.open)dialog.showModal()
   node('bookclose').focus({preventScroll:true})
 }
 node('bookclose').onclick=()=>dialog.close()
 sel.onchange=()=>show(docs.find(t=>t.dataset.guide===sel.value))
 document.addEventListener('click',e=>{
   const l=e.target.closest('a')
   if(l&&!l.hasAttribute('download')){
    const h=l.getAttribute('href')
    const t=docs.find(t=>t.dataset.guide===h)
    if(t){e.preventDefault();show(t);return}
    if(dialog.open&&h.startsWith('#'))dialog.close()
   }
   const x=e.target.closest('[data-subhead]')
   if(x)node(x.dataset.subhead).scrollIntoView({behavior:'instant',block:'start'})
 })
})()


;
'use strict';
// The WebGL viewer consumes and releases one attribute or index block at a
// time. No base64, giant string or full-size CPU copy of the ship is needed.
const TaihoMesh = (() => {
 async function open(source,signal,onProgress){
    if(!source)throw Error('未有呢個模型。')
    let response=typeof source==='string'?await fetch(source,{signal}):source
    if(!response.ok||!response.body)throw Error('讀唔到模型，請檢查連線再試。')
    let received=0
    const tally=new TransformStream({transform(slice,ctrl){
      received+=slice.length
      if(onProgress)onProgress(received)
      ctrl.enqueue(slice)
    }})
    const reader=response.body.pipeThrough(tally).pipeThrough(new DecompressionStream('gzip')).getReader()
    let chunk=null,pos=0
    function check(){
      if(signal?.aborted)throw new DOMException('closed','AbortError')
    }
    const invalid='模型資料不完整，請重新載入。'
    async function take(n){
      check()
      if(!Number.isSafeInteger(n)||n<1||n>40*1024*1024)throw Error(invalid)
      const dest=new Uint8Array(n)
      let at=0
      while(at<n){
        if(!chunk||pos>=chunk.length){
          const {done,value}=await reader.read()
          if(done)throw Error(invalid)
          chunk=value;pos=0
        }
        const len=Math.min(n-at,chunk.length-pos)
        dest.set(chunk.subarray(pos,pos+len),at)
        pos+=len;at+=len
      }
      check()
      return dest
    }
    const headSize=new DataView((await take(4)).buffer).getUint32(0,true)
    if(headSize>2000000)throw Error(invalid)
    const data=JSON.parse(new TextDecoder().decode(await take(headSize)))
    let decoded=0
    async function vertices(n){
      const src=await take(n*16),dst=new Uint8Array(n*16)
      for(let i=0;i<16;i++){
         for(let j=0,p=n*i,q=i;j<n;j++,p++,q+=16)dst[q]=src[p]
      }
      const uv=new Uint16Array(dst.buffer)
      for(let i=8;i<uv.length;i+=8){
        uv[i]+=uv[i-8];uv[i+1]+=uv[i-7];uv[i+2]+=uv[i-6]
      }
      decoded+=dst.byteLength
      return dst
    }
    async function indices(n){
      const src=await take(n*4),dst=new Uint32Array(n)
      let last=0
      for(let j=0;j<n;j++){
        last=(last+(src[j]|src[j+n]<<8|src[j+2*n]<<16|src[j+3*n]<<24))>>>0
        dst[j]=last
      }
      decoded+=dst.byteLength
      return dst
    }
    async function finish(){
      check()
      if(decoded!==data.bytes||pos!==chunk.length||!(await reader.read()).done)throw Error(invalid)
      chunk=null;reader.releaseLock()
    }
    return {data,vertices,indices,finish,check}
 }
 return {open}
})()
if(typeof module!=='undefined'&&module.exports)module.exports=TaihoMesh


;'use strict';
(() => {
const $=id=>document.getElementById(id)
const catalog=JSON.parse($('archive').textContent),dialog=$('inspection'),canvas=$('modelCanvas')
const msg=t=>{$('mmessage').textContent=t}
// Extra controls for the hosted edition. Called in the scope of the viewer.
let network=null,reading=null,timer=0
const modelIndex=catalog.meshes
const hasModel=key=>Object.prototype.hasOwnProperty.call(modelIndex,key)
function variant(v){
 const pick=document.querySelector('#atlas [data-version="'+v+'"]')
 if(pick&&pick.getAttribute('aria-pressed')!=='true')pick.click()
}
function route(key,locate,v){
 const url=new URL(location.href)
 url.hash=''
 url.search=''
 url.searchParams.set('model',key)
 if(locate)url.searchParams.set('view',locate)
 if(v==='Upgraded')url.searchParams.set('wing','upgraded')
 return url
}
function sceneURL(){
 const point=live?.spot??reading.locate
 return route(reading.key,point==='S0'?null:point,reading.v)
}
function syncSceneURL(){
 if(!dialog.open||!live||dialog.classList.contains('busy'))return
 const target=sceneURL()
 if(location.href!==target.href)history.replaceState(history.state,'',target)
}
function readSceneURL(){
 const query=new URLSearchParams(location.search)
 const key=query.get('model')
 if(!key||!hasModel(key)||!/^(?:Ship|IslandCut|LongCut|Deck\d|F_[\w-]+|\d{3}|N\d|T1)$/.test(key))return false
 const v=key.startsWith('F_')?catalog.aircraft[key.slice(2)].v:query.get('wing')==='upgraded'?'Upgraded':'1944'
 variant(v)
 const flag=query.get('view')
 const spot=flag&&/^[\w-]{1,32}$/.test(flag)?flag:null
 open(key,spot)
 return true
}
function setMenu(key,v){
 const menu=$('visit3D'),wing=$('airSelect')
 wing.value=v
 const sets=[
  ['主艦',[['Ship','全艦外觀'],['LongCut','艦體縱剖'],['IslandCut','艦橋縱剖'],['T1','九八式高角炮']]],
  ['甲板',Array.from({length:10},(_,i)=>['Deck'+(9-i),'D'+(9-i)+' '+catalog.cams[v]['D'+(9-i)][1].split('•')[0].trim()])],
  ['艙內生活',['025','016','022','015','050','101','267'].map(k=>[k,k+' '+catalog.rooms.find(x=>x.code===k).name])],
  ['艦載機',Object.entries(catalog.aircraft).filter(([,p])=>p.v===v).map(([k,p])=>['F_'+k,p.name+(k.endsWith('_F')?' · 摺翼':'')])],
  ['裝具',['N1','N3','N4','N5','N6','N7','N8'].map(k=>[k,catalog.shots[k][1]])]
 ]
 menu.replaceChildren()
 for(const [name,items] of sets){
   const g=document.createElement('optgroup')
   g.label=name
   for(const [id,label] of items)if(hasModel(id))g.append(new Option(label,id))
   menu.append(g)
 }
 if(!Array.from(menu.options).some(x=>x.value===key))menu.prepend(new Option($('mname').textContent,key))
 menu.value=key
}
function abortLoading(){
 if(network)network.abort()
 network=null
 dialog.classList.remove('busy')
}
function startLoading(key,locate,v,id){
 abortLoading()
 network=new AbortController()
 reading={key,locate,v,id}
 // Keep one history entry for the viewer. Changing scenes updates that entry.
 if(!dialog.open&&!new URL(location.href).searchParams.has('model')){
   history.pushState({taihoDialog:true},'',sceneURL())
 }
 dialog.classList.add('busy')
 $('shareScene').disabled=true
 $('shareScene').textContent='複製連結'
 $('copyFallback').hidden=true
 setMenu(key,v)
}
async function load(key){
 const [name,bytes]=modelIndex[key]||[]
 if(!name)throw Error('搵唔到呢個模型。')
 const {id}=reading,signal=network.signal
 const label=key.startsWith('Park_')||key.startsWith('CutAir')?'載入艦載機':'載入 3D 模型'
 const info=document.createElement('span'),bar=document.createElement('span'),fill=document.createElement('i')
 bar.className='bar';bar.append(fill)
 $('mmessage').replaceChildren(info,bar)
 let last=-2
 const report=n=>{
    if(id!==job||signal.aborted)return
    const value=Math.min(100,Math.round(100*n/bytes))
    if(value===last)return
    last=value
    const size=bytes<1e6?Math.ceil(bytes/1000)+' KB':(bytes/1e6).toFixed(1)+' MB'
    info.textContent=value===100?'整理模型…':label+'　'+value+'% · '+size
    fill.style.width=value+'%'
 }
 report(0)
 return await TaihoMesh.open(name,signal,report)
}
function failure(error,key,locate){
 if(error.name==='AbortError')return
 clean();abortLoading()
 const message=error.message||''
 msg(/WebGL|[一-鿿]/.test(message)?message:'連線中斷，暫時未能載入呢個模型。')
 const retry=document.createElement('button')
 retry.type='button';retry.className='retry';retry.textContent='重新載入'
 retry.onclick=()=>open(key,locate)
 $('mmessage').append(retry)
}
function installWebTools(){
 $('visit3D').onchange=e=>open(e.target.value)
 $('airSelect').onchange=e=>{
    const v=e.target.value
    let key=reading.key,spot=live?.spot||reading.locate
    if(key.startsWith('F_')&&catalog.aircraft[key.slice(2)]?.v!==v){
       key=v==='1944'?'F_A6M5':'F_A7M2';spot=null
    }
    variant(v);open(key,spot,true)
 }
 $('shareScene').onclick=async()=>{
   if(!live||!reading)return
   const input=$('copyFallback'),button=$('shareScene')
   const link=sceneURL().href
   clearTimeout(timer)
   try{
     await navigator.clipboard.writeText(link)
     button.textContent='已複製'
     timer=setTimeout(()=>button.textContent='複製連結',2000)
   }catch{
     input.value=link;input.hidden=false;input.focus();input.select()
   }
 }
 const full=$('screenMode')
 full.hidden=!(document.fullscreenEnabled&&dialog.requestFullscreen)
 // A modal dialog cannot be a fullscreen element. Fullscreen the document
 // instead to preserve the dialog's top-layer position, then resize the GPU area.
 let ownsFull=false
 full.onclick=async()=>{
   try{
     if(document.fullscreenElement){await document.exitFullscreen();ownsFull=false}
     else{await document.documentElement.requestFullscreen();ownsFull=true}
   }catch{full.hidden=true}
 }
 document.addEventListener('fullscreenchange',()=>{
    const active=!!document.fullscreenElement
    if(!active)ownsFull=false
    full.textContent=active?'退出全屏':'全屏'
    dialog.classList.toggle('wideview',active)
    if(live)refresh()
 })
 dialog.addEventListener('close',()=>{
   if(dialog.open)return
   abortLoading()
   if(ownsFull&&document.fullscreenElement)document.exitFullscreen().catch(()=>{})
   const url=new URL(location.href)
   if(!url.searchParams.has('model'))return
   if(history.state?.taihoDialog){
     history.back()
     return
   }
   url.searchParams.delete('model')
   url.searchParams.delete('view')
   history.replaceState(history.state,'',url)
 })
 window.addEventListener('popstate',()=>{
   if(!readSceneURL()&&dialog.open)dialog.close()
 })
 readSceneURL()
}

const rad=x=>x*Math.PI/180,limit=(x,a,b)=>Math.max(a,Math.min(b,x))
const scale=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),abs=a=>a.map(Math.abs)
function basis(az,el){
 const a=rad(az),b=rad(el),c=Math.cos(a),s=Math.sin(a),h=Math.cos(b),v=Math.sin(b)
 return [[-s,c,0],[-c*v,-s*v,h],[c*h,s*h,v]]
}
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in vec4 aMat;
layout(location=4) in vec4 row0;
layout(location=5) in vec4 row1;
layout(location=6) in vec4 row2;
uniform vec3 uLo,uSpan,uOrigin,uRight,uUp,uForward;
uniform vec2 uPan;
out vec3 vNormal,vBase,vLocal;
out vec4 vMat;
void main(){
  vec4 raw=vec4(aPos*uSpan+uLo,1.);
  vec3 p=vec3(dot(raw,row0),dot(raw,row1),dot(raw,row2))-uOrigin;
  vLocal=p;
  vNormal=vec3(dot(aNormal,row0.xyz),dot(aNormal,row1.xyz),dot(aNormal,row2.xyz));
  vBase=aColor;
  vMat=aMat;
  gl_Position=vec4(vec2(dot(p,uRight),dot(p,uUp))+uPan,-dot(p,uForward),1.);
}`
const depth=`#version 300 es
precision highp float;
in vec3 vLocal;
uniform float uTop;
uniform vec2 uFront;
void main(){
 if(vLocal.z>uTop && vLocal.y*uFront.x<uFront.y)discard;
}`
const fragment=`#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vNormal,vBase,vLocal;
in vec4 vMat;
uniform sampler2DShadow uShadow;
uniform vec3 uSun,uEye,uLR,uLU,uLF;
uniform float uTop,uTexel,uFill;
uniform vec2 uFront;
out vec4 color;
float shade(vec3 n,float facing){
 vec3 s=vec3(dot(vLocal,uLR),dot(vLocal,uLU),-dot(vLocal,uLF))*.5+.5;
 float offset=uTexel*(.29+1.35*(1.-max(facing,.0)));
 float light=0.;
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)
  light+=texture(uShadow,vec3(s.xy+vec2(float(x),float(y))*(uTexel*.88),s.z-offset));
 return light/9.;
}
void main(){
 if(vLocal.z>uTop && vLocal.y*uFront.x<uFront.y)discard;
 vec3 n=normalize(vNormal);
 if(dot(n,uEye)<-.001)n=-n;
 vec3 base=pow(max(vBase,vec3(.015)),vec3(2.2));
 float metal=vMat.x,rough=max(.12,vMat.y);
 float ndl=dot(n,uSun);
 float sky=n.z*.5+.5;
 float ao=shade(n,ndl);
 vec3 ambient=mix(vec3(.34,.305,.284),vec3(.575,.648,.71),sky);
 vec3 key=vec3(1.05,1.,.907)*max(ndl,0.)*ao;
 vec3 fill=vec3(.255,.283,.328)*max(0.,dot(n,normalize(uEye+vec3(.15,.1,.13))));
 vec3 back=vec3(.115,.107,.095)*max(0.,dot(n,vec3(-uSun.x,-uSun.y,.29)));
 vec3 dif=ambient*mix(.67,1.,ao)+key+fill+back;
 vec3 light=normalize(uSun+uEye);
 float spec=pow(max(0.,dot(light,n)),mix(148.,5.,rough))*ao;
 float edge=pow(1.-max(0.,dot(n,uEye)),4.);
 vec3 c=base*dif*uFill;
 c+=spec*mix(vec3(.086),base*.7,metal)*max(.1,1.-rough);
 c+=.085*edge*mix(vec3(.42,.49,.54),base,metal);
 c+=base*vMat.w*.91;
 if(vMat.z<.94)c=mix(c,vec3(.25,.4,.49),.18+.37*edge);
 c=pow(max(vec3(0.),c/(vec3(1.)+.2*c)),vec3(.454545));
 color=vec4(c,1.);
}`
let job=0,gl,flat,lit,depthTex,depthFbo,shadowSize=2048
let live=null,request=0,draws=[],layer={},state={},shadowDirty=true
function compile(type,s){
 const sh=gl.createShader(type)
 gl.shaderSource(sh,s);gl.compileShader(sh)
 if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
 return sh
}
function program(fs){
 const p=gl.createProgram(),v=compile(gl.VERTEX_SHADER,vertex),f=compile(gl.FRAGMENT_SHADER,fs)
 gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p)
 gl.deleteShader(v);gl.deleteShader(f)
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
 const u={}
 for(const s of ['uLo','uSpan','uOrigin','uRight','uUp','uForward','uPan','uSun','uEye','uTop','uFront','uLR','uLU','uLF','uTexel','uFill','uShadow'])u[s]=gl.getUniformLocation(p,s)
 return {p,...u}
}
function init(){
 if(gl&&flat&&lit&&!gl.isContextLost())return
 if(typeof DecompressionStream==='undefined')throw Error('呢個瀏覽器未能解壓 3D 網格。可先睇圖版，或者更新瀏覽器再試。')
 gl=canvas.getContext('webgl2',{antialias:true,depth:true,alpha:true,premultipliedAlpha:false,powerPreference:'high-performance'})
 if(!gl)throw Error('呢個瀏覽器未能開啟 WebGL 2。可以先睇圖版。')
 flat=program(depth);lit=program(fragment)
 shadowSize=Math.min(2048,gl.getParameter(gl.MAX_TEXTURE_SIZE))
 depthTex=gl.createTexture()
 gl.bindTexture(gl.TEXTURE_2D,depthTex)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,shadowSize,shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null)
 for(const [key,val] of [
  [gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],
  [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],
  [gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL]
 ])gl.texParameteri(gl.TEXTURE_2D,key,val)
 depthFbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,depthFbo)
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depthTex,0)
 gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('未能建立 3D 陰影。')
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.enable(gl.DEPTH_TEST)
 gl.disable(gl.CULL_FACE)
 gl.depthFunc(gl.LEQUAL)
 gl.clearColor(0,0,0,0)
}
function clean(){
 candidate=null;hideHint()
 if(request){cancelAnimationFrame(request);request=0}
 for(const d of draws){
   gl.deleteVertexArray(d.vao)
   d.buffers.forEach(b=>gl.deleteBuffer(b))
 }
 if(gl){gl.bindVertexArray(null);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)}
 draws=[];live=null;layer={};shadowDirty=true
}
function buffer(target,data){
 const v=gl.createBuffer()
 gl.bindBuffer(target,v);gl.bufferData(target,data,gl.STATIC_DRAW);return v
}
function attrib(id,n,type,stride,offset,norm=false){
 gl.enableVertexAttribArray(id)
 gl.vertexAttribPointer(id,n,type,norm,stride,offset)
}

async function upload(packet){
 for(const [g,n,t,lo,span,mats] of packet.data.calls){
   const verts=await packet.vertices(n)
   const idx=await packet.indices(t*3)
   packet.check()
   const vao=gl.createVertexArray()
   gl.bindVertexArray(vao)
   const v=buffer(gl.ARRAY_BUFFER,verts)
   attrib(0,3,gl.UNSIGNED_SHORT,16,0,true)
   attrib(1,3,gl.BYTE,16,6,true)
   attrib(2,3,gl.UNSIGNED_BYTE,16,9,true)
   attrib(3,4,gl.UNSIGNED_BYTE,16,12,true)
   const e=buffer(gl.ELEMENT_ARRAY_BUFFER,idx)
   const transform=buffer(gl.ARRAY_BUFFER,new Float32Array(mats.flat()))
   for(let x=0;x<3;x++){attrib(x+4,4,gl.FLOAT,48,16*x);gl.vertexAttribDivisor(x+4,1)}
   draws.push({vao,buffers:[v,e,transform],n:t*3,g,lo,span,count:mats.length})
   gl.bindVertexArray(null)
 }
 await packet.finish()
 packet.check()
}
function enable(d,a,b,c,pan){
 gl.useProgram(d.p)
 gl.uniform3fv(d.uOrigin,live.origin);gl.uniform2fv(d.uFront,live.front)
 gl.uniform3fv(d.uRight,a);gl.uniform3fv(d.uUp,b);gl.uniform3fv(d.uForward,c);gl.uniform2fv(d.uPan,pan)
}
function paint(d){
 let count=0
 for(const b of draws){
    const single=live.seat&&!layer.context
    if(single&&b.g!=='item'||layer[b.g]===false)continue
    gl.uniform1f(d.uTop,b.g==='wall'&&layer.cut?live.low:999)
    gl.uniform3fv(d.uLo,b.lo);gl.uniform3fv(d.uSpan,b.span)
    gl.bindVertexArray(b.vao)
    const start=single?live.seat[1]*12:0
    const indices=single?live.seat[2]*3:b.n
    gl.drawElementsInstanced(gl.TRIANGLES,indices,gl.UNSIGNED_INT,start,b.count)
    count+=indices*b.count/3
 }
 gl.bindVertexArray(null)
 return count
}
function overviewPose(type){
 const portrait=canvas.clientHeight>1.23*canvas.clientWidth
 if(type==='deck')return portrait?[-14,68]:[-72,47]
 return portrait?[-14,57]:[-68,20]
}
// Fit once when opening a subject or explicitly framing a new location.
// Keep the physical scale independent of the camera orientation, even if
// the viewport, browser chrome or drawing-buffer pixel ratio changes.
function fitView(pose,close=!!live.focusOff){
 const [az,el]=pose,[right,up]=basis(az,el)
 const dims=canvas.getBoundingClientRect()
 const width=Math.max(1,dims.width),height=Math.max(1,dims.height)
 const area=close?live.focusHalf:live.half
 const halfH=Math.max(.16*Math.hypot(...area),
   dot(abs(up),area)*(live.seat&&width/height<.86?1.41:1.21),
   dot(abs(right),area)*1.1*height/width)
 state={az,el,close,pan:[0,0],zoom:1,pxPerMetre:height/(2*halfH)}
}
function frame(){
 request=0
 if(!live||!dialog.open||gl.isContextLost()||dialog.classList.contains('busy'))return
 const dim=canvas.getBoundingClientRect()
 if(dim.width<=0||dim.height<=0)return
 const dpr=Math.min(window.devicePixelRatio||1,2,Math.sqrt((navigator.maxTouchPoints>0?1850000:3700000)/(dim.width*dim.height)))
 const w=Math.max(1,Math.round(dim.width*dpr)),h=Math.max(1,Math.round(dim.height*dpr))
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 const [lr,lu,sun]=live.sun,[right,up,eye]=basis(state.az,state.el)
 const r=live.radius,inv=1/(1.057*r)
 const sx=scale(lr,inv),sy=scale(lu,inv),sf=scale(sun,inv)
 if(shadowDirty){
   gl.bindTexture(gl.TEXTURE_2D,null)
   gl.bindFramebuffer(gl.FRAMEBUFFER,depthFbo)
   gl.viewport(0,0,shadowSize,shadowSize)
   gl.clear(gl.DEPTH_BUFFER_BIT)
   gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.,2.)
   enable(flat,sx,sy,sf,[0,0]);paint(flat)
   gl.disable(gl.POLYGON_OFFSET_FILL)
   shadowDirty=false
 }
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h)
 gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
 const px=state.pxPerMetre*state.zoom
 const R=scale(right,2*px/dim.width),U=scale(up,2*px/dim.height)
 const pan=state.close?sub(state.pan,[dot(live.focusOff,R),dot(live.focusOff,U)]):state.pan
 enable(lit,R,U,scale(eye,inv),pan)
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,depthTex)
 gl.uniform1i(lit.uShadow,0);gl.uniform1f(lit.uTexel,1/shadowSize)
 gl.uniform1f(lit.uFill,layer.fill?1.48:1.)
 gl.uniform3fv(lit.uEye,eye);gl.uniform3fv(lit.uSun,sun)
 gl.uniform3fv(lit.uLR,sx);gl.uniform3fv(lit.uLU,sy);gl.uniform3fv(lit.uLF,sf)
 const n=paint(lit)
 deckFrame(R,U,eye,pan,dim)
 $('mstat').textContent=n.toLocaleString('en-US')+' 三角面'
}
function refresh(dirty=false){
 if(dirty)shadowDirty=true
 if(!request)request=requestAnimationFrame(frame)
}


// Resolve a screen-space ray against the local room and parking envelopes.
// This only projects navigation hints; no extra mesh requests or GPU readbacks.
const deckHint=$('deckHint'),deckLine=$('deckLine')
let candidate=null
function hideHint(){
 deckHint.hidden=true
 deckLine.removeAttribute('points')
 canvas.style.cursor=''
}
function stationBox(item){
 const r=item,air=!!r.serial
 const yaw=rad(r.yaw||0),c=Math.cos(yaw),s=Math.sin(yaw)
 const middle=air?add(r.xyz,[0,0,r.h*.48]):[(r.x[0]+r.x[1])*.5,(r.y[0]+r.y[1])*.5,r.z+r.h*.5]
 const extent=air?catalog.aircraft[r.k].parked.slice(0,2):[Math.abs(r.x[1]-r.x[0]),Math.abs(r.y[1]-r.y[0])]
 const half=[extent[0]*.5,extent[1]*.5,r.h*(air ? .43 : .5)]
 const axes=[[c,s,0],[-s,c,0],[0,0,1]]
 const edges=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([a,b])=>{
   const offset=add(scale(axes[0],a*half[0]),scale(axes[1],b*half[1]))
   return add(sub(middle,live.origin),add(offset,[0,0,half[2]*(air ? -.87 : .95)]))
 })
 return {r,air,middle,half,axes,edges}
}
function intersectStation(box,point,eye){
 const v=sub(point,box.middle)
 let start=-Infinity,end=Infinity
 for(let i=0;i<3;i++){
   const e=box.half[i],x=dot(v,box.axes[i]),s=dot(eye,box.axes[i])
   if(Math.abs(s)<1e-8){
     if(Math.abs(x)>e)return null
     continue
   }
   const a=(-e-x)/s,b=(e-x)/s
   start=Math.max(start,Math.min(a,b))
   end=Math.min(end,Math.max(a,b))
   if(end<start)return null
 }
 return end
}
function visibleBox(box){
 return box&&(box.air?layer.plane!==false:(layer.partitions!==false||layer.furniture!==false))
}
function underPointer(e){
 if(!live?.deckScreen||!live?.boxes||dialog.classList.contains('busy'))return null
 const {R,U,eye,pan}=live.deckScreen
 if(eye[2]<.08)return null
 const [x,y]=sub(norm(e.clientX,e.clientY),pan)
 const pt=add(live.origin,add(scale(R,x/dot(R,R)),scale(U,y/dot(U,U))))
 let found=null,front=-Infinity
 for(const box of live.boxes){
   if(!visibleBox(box))continue
   const at=intersectStation(box,pt,eye)
   if(at!==null&&at>front){front=at;found=box}
 }
 return found
}
function outlineStation(box){
 if(!visibleBox(box)||!live?.deckScreen){
   deckLine.removeAttribute('points')
   return
 }
 const {R,U,pan,w,h}=live.deckScreen
 const points=box.edges.map(p=>[(1+dot(p,R)+pan[0])*w/2,(1-dot(p,U)-pan[1])*h/2].map(n=>n.toFixed(1)).join(',')).join(' ')
 deckLine.setAttribute('points',points)
}
function deckCursor(e){
 if(!live?.boxes)return
 if(candidate&&candidate.id===e.pointerId){
   // A tap can select a station, a drag can only rotate or pan.
   const drift=Math.hypot(candidate.x-e.clientX,candidate.y-e.clientY)
   if(drift<=(e.pointerType==='mouse' ? .5 : 6))return true
   candidate=null
 }
 if(e.pointerType!=='mouse'||e.buttons||pts.size)return
 const box=underPointer(e)
 if(!box){
   hideHint()
   outlineStation(live.chosen)
   return
 }
 const {r}=box
 canvas.style.cursor='pointer'
 outlineStation(box)
 deckHint.textContent=r.code+'　'+r.name+(r.serial?'　'+r.serial:'')
 deckHint.hidden=false
 const rect=canvas.getBoundingClientRect()
 const x=e.clientX-rect.left,y=e.clientY-rect.top
 deckHint.style.left=limit(x+13,6,rect.width-deckHint.offsetWidth-6)+'px'
 deckHint.style.top=(y<54?y+18:y-deckHint.offsetHeight-10)+'px'
}
function deckPress(e){
 candidate=null
 if(!live?.boxes)return
 hideHint()
 if(pts.size||!e.isPrimary||e.button!==0||e.shiftKey||e.ctrlKey)return
 candidate={x:e.clientX,y:e.clientY,id:e.pointerId}
}
function deckRelease(e){
 const from=candidate
 candidate=null
 if(!from||from.id!==e.pointerId||Math.hypot(from.x-e.clientX,from.y-e.clientY)>6)return
 const box=underPointer(e)
 if(box&&(box!==live.chosen||!state.close))chooseStation(box.r.code)
}
function deckFrame(R,U,eye,pan,dim){
 if(!live.boxes)return
 live.deckScreen={R,U,eye,pan,w:dim.width,h:dim.height}
 hideHint()
 outlineStation(live.chosen)
}
function chooseStation(code){
 if(!live?.boxes)return
 const dirty=Object.keys(layer).some(k=>['plane','partitions','furniture'].includes(k)&&layer[k]===false)
 const box=live.boxes.find(b=>b.r.code===code)
 live.chosen=box
 live.spot=box?.r.code||''
 reading.locate=live.spot
 $('mspots').value=live.spot
 if(box){
   const r=box.r
   live.focusOff=sub(box.middle,live.origin)
   live.focusHalf=box.air?[7.7,8.2,2.9]:[box.half[0]*1.17+1.65,box.half[1]*1.13+1.45,box.half[2]*1.2+.6]
   live.pose=box.air?[-63,42]:r.side==='右舷'?[107,57]:[-73,57]
   if(box.air)layer.plane=true
   else if(!visibleBox(box)){layer.partitions=true;layer.furniture=true}
 }else{
   delete live.focusOff
   delete live.focusHalf
   live.pose=overviewPose('deck')
 }
 fitView(live.pose)
 hideHint()
 toggles()
 refresh(dirty)
}
function populateDeck(first){
 const d=Number(live.key.slice(-1))
 const rooms=catalog.rooms.filter(r=>r.d===d)
 const planes=catalog.park[live.variant].filter(r=>r.d===d)
 if(!rooms.length&&!planes.length){toggles();return}
 const places=rooms.length?(planes.length?'艙房或機位':'艙房'):'機位'
 live.boxes=[...rooms,...planes].map(stationBox)
 live.codes=['',...live.boxes.map(box=>box.r.code)]
 const list=$('mspots')
 list.replaceChildren(new Option('全層　／　揀'+places,''))
 for(const [name,items]of [['艙房',rooms],['停放機群',planes]]){
    if(!items.length)continue
    const group=document.createElement('optgroup')
    group.label=name+'　'+items.length
    for(const r of items)group.append(new Option(r.code+'　'+r.name+'　'+(r.serial||r.side),r.code))
    list.append(group)
 }
 $('mstations').hidden=false
 $('mcaption').textContent=navigator.maxTouchPoints>0?'輕觸揀'+places+'　·　雙指縮放':'點甲板揀'+places+'　·　拖曳旋轉　·　滾輪縮放'
 chooseStation(first)
}
function extraNavigation(){
 const guide=$('mguide')
 const link=(text,action,primary=false)=>{
    const b=document.createElement('button')
    b.type='button'
    b.textContent=text
    if(primary)b.className='enter'
    b.onclick=action
    guide.append(b)
 }
 if(live.chosen){
   const r=live.chosen.r
   link(r.serial?'睇單機 ↗':'入艙 ↗',()=>r.serial?open('F_'+r.k,r.code):open(r.code),true)
 }else if(live.type==='room'&&!live.seat){
   const r=catalog.rooms.find(r=>r.code===live.key)
   if(r)link('睇所在甲板',()=>open('Deck'+r.d,r.code))
 }else if(live.type==='plane'){
   const planes=catalog.park[live.variant].filter(p=>'F_'+p.k===live.key)
   const q=planes.find(p=>p.code===reading.locate)||planes[0]
   if(q){
     if(reading.locate)live.spot=q.code
     link('睇機位 '+q.code,()=>open('Deck'+q.d,q.code))
   }
 }else if(live.key==='Deck8'){
   link('10 cm 高角炮 ↗',()=>open('T1'))
 }
}


const label={context:'睇埋四周',br1:'飛行甲板層',br2:'下部',br3:'上部',br4:'羅針',br5:'防空',brM:'桅杆',brF:'煙囪',shell:'艦殼',flight:'飛行甲板',engines:'機關',cabins:'艙室',partitions:'艙壁',furniture:'裝具',hangar:'機庫構件',armor:'防護板',shaft:'軸舵',watertight:'隔壁',turbines:'主機',boilers:'缶室',wall:'艙壁',cut:'剖開入口',roof:'天井橫樑',hood:'防盾',display:'舷台',canopy:'座艙玻璃',plane:'甲板機群',weapon:'兵裝',bridge:'艦島',rigging:'艤裝',fill:'補光'}
function furnitureSpot(code){
 const n=Number(code.slice(1)),s=live.seats[n-1]
 if(n&&!s)return
 live.spot=code
 live.seat=s
 if(s){
    live.focusHalf=scale(sub(s[3][1],s[3][0]),.525)
    live.focusOff=sub(scale(add(s[3][1],s[3][0]),.5),live.origin)
    live.pose=[s[4]+(live.focusHalf[2]>.35?-34:29),live.focusHalf[2]>.35?21:27]
 }else{
    live.pose=live.wholePose
    delete live.focusHalf;delete live.focusOff
    layer.context=false
 }
 $('mspots').value=code
 fitView(live.pose)
 toggles()
 refresh(true)
}
function seatOptions(first){
 const sel=$('mspots')
 sel.replaceChildren(new Option('全室　／　揀坐具','S0'))
 live.codes=['S0']
 live.seats.forEach((r,i)=>{
    const key='S'+(i+1)
    live.codes.push(key)
    sel.append(new Option(String(i+1).padStart(2,'0')+'　'+r[0],key))
 })
 $('mstations').hidden=false
 furnitureSpot(live.codes.includes(first)?first:'S0')
}
function viewpoint(code){
 if(live?.boxes){chooseStation(code);return}
 if(live?.seats){furnitureSpot(code);return}
 if(!live||!live.views?.[code])return
 const q=live.views[code],w=q.width
 live.spot=code
 live.pose=[q.az,q.el]
 // Fit focus in both landscape and portrait. Keep the orbit centre on the
 // selected compartment when a user rotates, whatever the display ratio.
 if(code==='X1'||code==='I4'){
    delete live.focusHalf
    delete live.focusOff
 }else{
    live.focusHalf=[.482*w,Math.min(8.2,.183*w),.239*w]
    live.focusOff=sub(q.target,live.origin)
 }
 $('mspots').value=code
 fitView(live.pose)
 toggles()
 refresh()
}
function viewpoints(first){
 const sel=$('mspots')
 sel.replaceChildren()
 live.codes=Object.keys(live.views).sort((a,b)=>+a.slice(1)- +b.slice(1))
 const labels=catalog.cams[live.variant]
 for(const code of live.codes){
    const label=labels[code][1].split(/[|•]/)[0].trim()
    sel.append(new Option(code+'　'+label,code))
 }
 $('mstations').hidden=false
 viewpoint(live.views[first]?first:live.codes[0])
}
$('mspots').onchange=e=>viewpoint(e.target.value)
for(const b of $('mstations').querySelectorAll('[data-step3]')){
 b.onclick=()=>{
   if(!live?.codes)return
   const k=live.codes
   viewpoint(k[(k.indexOf(live.spot)+Number(b.dataset.step3)+k.length)%k.length])
 }
}
function toggles(){
 const opts=['plane','partitions','furniture','hangar','armor','shaft','watertight','turbines','boilers','weapon'].filter(k=>draws.some(d=>d.g===k))
 const a={section:['plane','shell','flight','cabins','hangar','engines','bridge','weapon'],island:['br1','br2','br3','br4','br5','brF','brM'],deck:opts,room:live.seat?['context',...(layer.context?['wall','cut','roof']:[])]:['wall','cut','roof'],object:[],mount:['hood','display'],plane:['canopy'],ship:['plane','weapon','bridge','rigging']}[live.type]
 $('mguide').innerHTML=live.seat?'<button data-view="return">返回全室</button>':live.focusOff&&!live.views?'<button data-view="close" aria-pressed="'+!!state.close+'">定位</button><button data-view="wide" aria-pressed="'+!state.close+'">全層</button>':''
 extraNavigation()
 syncSceneURL()
 $('mlayers').innerHTML=[...a,'fill'].map(k=>`<button data-layer3="${k}" aria-pressed="${layer[k]!==false}">${k==='plane'&&live.type==='section'?'機群':k==='plane'&&['Deck5','Deck7'].includes(live.key)?'機庫機群':label[k]}</button>`).join('')
}
function description(k){
 const v=document.querySelector('[data-version][aria-pressed=true]').dataset.version
 const path=''
 if(k==='LongCut')return ['艦體縱剖　／　'+(v==='1944'?'1944 對照':'假想升級'),path,0,v]
 if(k==='IslandCut')return ['艦橋縱剖　／　五層',path,0,v]
 if(k.startsWith('Deck'))return [k.slice(-1)+'　'+catalog.cams[v]['D'+k.slice(-1)][1].split('•')[0].trim()+'　／　分層',path,0,v]
 const model=k.startsWith('F_')?catalog.aircraft[k.slice(2)]:null
 if(model)return [model.name+'　／　'+k.slice(2),null,0,v]
 const r=catalog.rooms.find(r=>r.code===k)
 if(r)return [r.deck+'　'+r.code+'　'+r.name,path,r.side==='右舷'?1:0,v]
 if(k==='Ship')return ['大鳳　／　'+(v==='1944'?'1944 對照':'假想升級')+'　·　外觀',path,0,v]
 const title=catalog.shots[k]?.[1]||k
 return [title,'',0,v]
}
async function open(key,locate,keepView=false){
 const previous=keepView&&live?.key===key&&!dialog.classList.contains('busy')?
   {state,layer,spot:live.spot}:null
 const id=++job
 const [title,file,rev,v]=description(key)
 clean()
 $('mname').textContent=key.startsWith('Deck')?'D'+title:title
 $('mstations').hidden=true
 $('mstat').textContent=''
 startLoading(key,locate,v,id)
 $('mlayers').replaceChildren();$('mguide').replaceChildren()
 $('mcaption').textContent=navigator.maxTouchPoints>0?'單指旋轉　·　雙指縮放或平移':'拖曳旋轉　·　滾輪縮放　·　Shift 加拖曳平移'
 msg('讀取模型…')
 if(!dialog.open)dialog.showModal()
 $('mclose').focus({preventScroll:true})
 try{
    init()
    const pack=await load(key)
    if(job!==id||!dialog.open)return
    const {type,b}=pack.data
    const pose=type==='section'||type==='island'?[90,6]:type==='deck'||type==='ship'?overviewPose(type):type==='room'?[rev?113:-67,51]:type==='mount'?[-51,28]:type==='plane'?[-53,24]:key==='N1'?[-34,16]:[-67,21]
    const focus=(key==='N7'?null:pack.data.focus)||b
    const half=scale(sub(focus[1],focus[0]),.5)
    const origin=scale(add(focus[1],focus[0]),.5)
    const room=type==='room'?catalog.rooms.find(t=>t.code===key):null
    const side=rev?-1:1,front=room?[side,(room.y[0]-origin[1])*side+.16]:[1,0]
    const radius=Math.hypot(...b[0].map((x,i)=>Math.max(Math.abs(x-origin[i]),Math.abs(b[1][i]-origin[i]))))
    live={key,type,views:pack.data.views,variant:v,half,origin,radius,pose,front,low:.695-half[2],sun:basis(pose[0]-39,type==='room'?61:47)}
    layer={cut:!!room,roof:false,fill:false,context:false}
    if(room&&catalog.seatviews?.[key]?.length){
      live.seats=catalog.seatviews[key]
      live.wholePose=pose
    }
    fitView(live.pose)
    await upload(pack)
    if(job!==id||!dialog.open)return
    if(type==='ship'||type==='section'||['Deck9','Deck7','Deck5'].includes(key)){
      msg('載入停放機群…')
      const park=await load(type==='section'?'CutAir_'+v:'Park_'+(['Deck7','Deck5'].includes(key)?'D'+key.slice(-1)+'_':'')+v)
      if(job!==id||!dialog.open)return
      await upload(park)
      if(job!==id||!dialog.open)return
    }
    msg('')
    dialog.classList.remove('busy')
    $('shareScene').disabled=false
    shadowDirty=true
    if(live.type==='deck')populateDeck(locate)
    else if(live.views)viewpoints(locate)
    else if(live.seats)seatOptions(locate)
    else toggles()
    if(previous&&previous.spot===live.spot){
      state=previous.state
      layer=previous.layer
      toggles()
    }
    if(request){cancelAnimationFrame(request);request=0}
    frame()
    if(gl.getError()!==gl.NO_ERROR)throw Error('3D 圖像未能完整繪製。可以先睇圖版。')
 }catch(e){if(job===id)failure(e,key,locate)}
}
$('mclose').onclick=()=>dialog.close()
dialog.addEventListener('close',()=>{if(!dialog.open){job++;clean();pts.clear()}})
function moveZoom(f,x=0,y=0){
 const v=state.zoom
 state.zoom=limit(v*f,.18,live.type==='ship'||live.type==='deck'||live.views?110:30)
 state.pan=add([x,y],scale(sub(state.pan,[x,y]),state.zoom/v))
}
function tool(k){
 if(!live)return
 if(k==='return'&&live.seats){furnitureSpot('S0');return}
 if(k==='out'||k==='in')moveZoom(k==='in'?1.38:1/1.38)
 else if(k==='top'||k==='front'||k==='side'){
  // These controls change only the direction of view. In particular they
  // must not cancel a manual zoom or a pan to inspect a detail.
  const local=live.type==='room'||live.type==='object'
  if(k==='top'){state.az=-90;state.el=90}
  else{
    state.el=0
    if(k==='front')state.az=live.seat?live.seat[4]:local?-90:0
    else state.az=live.seat?live.seat[4]-90:live.views?90:local?0:-90
  }
 }else if(k==='home'||k==='close'||k==='wide'){
  const close=!!live.focusOff&&k!=='wide'
  const overview=!close&&(live.type==='deck'||live.type==='ship')
  fitView(overview?overviewPose(live.type):live.pose,close)
  toggles()
 }
 refresh()
}
dialog.onclick=e=>{
 if(!live)return
 const k=e.target.dataset.layer3
 if(k){
   layer[k]=layer[k]===false
   if(k==='cut'&&layer.cut){layer.wall=true;layer.roof=false}
   if(k==='wall'&&!layer.wall){layer.cut=false;layer.roof=false}
   if(k==='roof'&&layer.roof){layer.wall=true;layer.cut=false}
   toggles();refresh(true)
 }else if(e.target.dataset.view)tool(e.target.dataset.view)
}
const pts=new Map()
let movedSincePress=false,lastMovedRelease=false
const norm=(x,y)=>{
 const b=canvas.getBoundingClientRect()
 return [(x-b.left)*2/b.width-1,1-(y-b.top)*2/b.height]
}
canvas.addEventListener('pointerdown',e=>{
 if(!live)return
 e.preventDefault()
 movedSincePress=pts.size>0
 deckPress(e)
 canvas.setPointerCapture(e.pointerId)
 pts.set(e.pointerId,[e.clientX,e.clientY])
})
canvas.addEventListener('pointermove',e=>{
 if(deckCursor(e))return
 if(!pts.has(e.pointerId)||!live)return
 e.preventDefault()
 const [x,y]=pts.get(e.pointerId),dx=e.clientX-x,dy=e.clientY-y
 if(dx||dy)movedSincePress=true
 if(pts.size>1){
  const [,p]=[...pts].find(([id])=>id!==e.pointerId)
  const a=Math.hypot(x-p[0],y-p[1])
  const b=Math.hypot(e.clientX-p[0],e.clientY-p[1])
  if(a>4)moveZoom(b/a,...norm((x+p[0])/2,(y+p[1])/2))
  state.pan=add(state.pan,[dx/canvas.clientWidth,-dy/canvas.clientHeight])
 }else if(e.shiftKey||e.buttons===2||e.buttons===4){
  state.pan=add(state.pan,[2*dx/canvas.clientWidth,-2*dy/canvas.clientHeight])
 }else{
  state.az-=dx*.34
  state.el=limit(state.el+dy*.34,-90,90)
 }
 pts.set(e.pointerId,[e.clientX,e.clientY])
 refresh()
})
canvas.addEventListener('pointerup',e=>{
 deckRelease(e)
 lastMovedRelease=movedSincePress
 pts.delete(e.pointerId)
})
canvas.addEventListener('lostpointercapture',e=>pts.delete(e.pointerId))
canvas.addEventListener('pointerleave',()=>{if(live?.boxes){hideHint();outlineStation(live.chosen)}})
canvas.addEventListener('pointercancel',e=>{candidate=null;pts.delete(e.pointerId)})
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onwheel=e=>{
 if(!live)return
 e.preventDefault()
 moveZoom(Math.exp(-limit(e.deltaY,-220,220)*.0017),...norm(e.clientX,e.clientY))
 refresh()
}
canvas.ondblclick=()=>{if(!lastMovedRelease)tool('home')}
dialog.addEventListener('keydown',e=>{
 if(!live||e.target.closest('select,input,#mstations')||dialog.classList.contains('busy'))return
 if(e.key==='ArrowLeft')state.az-=10
 else if(e.key==='ArrowRight')state.az+=10
 else if(e.key==='ArrowUp')state.el=limit(state.el+10,-90,90)
 else if(e.key==='ArrowDown')state.el=limit(state.el-10,-90,90)
 else if(e.key==='+'||e.key==='=')tool('in')
 else if(e.key==='-')tool('out')
 else if(e.key==='0')tool('home')
 else return
 e.preventDefault();refresh()
})
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();job++;abortLoading();clean();msg('顯示卡已中斷。可以重新打開檢視，或者睇圖版。')})
canvas.addEventListener('webglcontextrestored',()=>{flat=lit=null})
window.addEventListener('resize',()=>{if(live)refresh()})
if(typeof ResizeObserver==='function'){
 const sizeObserver=new ResizeObserver(()=>{if(live&&dialog.open)refresh()})
 sizeObserver.observe(canvas)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-model]')
 if(b&&!dialog.open)open(b.dataset.model,b.dataset.focus)
})
installWebTools()
})()
