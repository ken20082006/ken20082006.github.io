(()=>{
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
;
'use strict';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const sat=x=>clamp(x,0,1);
const lerp=(a,b,f)=>a+(b-a)*f;
const rad=a=>a*Math.PI/180;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const travel=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const S=20,X=-132,Y=-24;
const gx=x=>Math.floor((x-X)*S),gy=y=>Math.floor((y-Y)*S);
const px=i=>X+(i+.5)/S,py=j=>Y+(j+.5)/S;
const cell=(d,i,j)=>({d,x:px(i),y:py(j)});
function flightDeck(x,y){
 const off=1.9*(1-sat((x-30)/45));
 return 12.43-.1*((y-off)/15)**2-.24*sat((-111-x)/16.2)**2-.095*sat((x-120)/10.3)**2;
}
class ShipPlan{
 constructor(bytes){
  const len=new DataView(bytes.buffer,bytes.byteOffset,4).getUint32(0,true);
  const cfg=JSON.parse(new TextDecoder().decode(bytes.subarray(4,4+len)));
  if(cfg.version!==4||cfg.grid[0]!==S||cfg.grid[1]!==X||cfg.grid[2]!==Y)throw Error('航行圖版本唔一致');
  this.cfg=cfg;
  this.layers=cfg.slabs.map((a,d)=>{
   if(!a)return null;
   const [l,b,w,h,p]=a,t=p+4+len;
   const raw=bytes.subarray(t,t+w*h);
   if(raw.length!==w*h)throw Error('甲板資料唔完整');
   return {d,l,b,w,h,raw,stairs:[],doors:cfg.doors.filter(o=>o[0]===d),rooms:[],
      at(i,j){return i>=l&&j>=b&&i<l+w&&j<b+h?raw[(j-b)*w+i-l]:0}};
  });
  this.spots=cfg.spots.map(([id,title,d,i,j])=>({...cell(d,i,j),id,title,side:'',spot:true,outside:cfg.outside[id]}));
  this.rooms=cfg.rooms.map(([id,title,d,i,j,side,x0,x1,y0,y1,grade,fit])=>{
   const r={...cell(d,i,j),id,title,side,x0,x1,y0,y1,grade,fit};
   this.layers[d].rooms.push(r);return r
  });
  this.targets=[...this.spots,...this.rooms];
  this.stairs=cfg.stairs.map((s,id)=>{
   const t={...s,id,leftDeck:s.reverse?s.hi:s.lo,rightDeck:s.reverse?s.lo:s.hi,left:X+s.a/S,right:X+s.bline/S,
     min:Y+s.gate[0]/S,max:Y+s.gate[1]/S,mid:Y+(s.gate[0]+s.gate[1])/(2*S)};
   for(const d of [s.lo,s.hi])this.layers[d].stairs.push(t);
   return t
  });
  this.starts=cfg.spots[0];
  this.z=cfg.z;
 }
 at(d,x,y){return this.layers[d].at(gx(x),gy(y))}
 can(d,x,y){return !!(this.at(d,x,y)&4)}
 floor(d,x,y){
  if(d===9)return flightDeck(x,y);
  if(d===8){
   const [gun,stern]=this.cfg.platforms;
   if(x< -120)return stern;
   if(Math.abs(y)>12)for(const [u,s,a,b] of this.cfg.aprons){
    if(Math.abs(u-x)<3.33&&s*y>a)return lerp(this.z[8],gun,sat((s*y-a)/(b-a)))
   }
  }
  return this.z[d]
 }
 room(d,x,y){
  for(const q of this.layers[d].rooms)if(q.x0<=x&&x<=q.x1&&q.y0<=y&&y<=q.y1)return q;
  return null
 }
 locate(p){
  if(p.stair)return p.stair.name;
  const r=this.room(p.d,p.x,p.y);
  if(r)return r.id+'　'+r.title;
  if(p.d===8){
   if(p.x< -120){
    if(p.x< -125&&Math.abs(p.y)>1.69)return (p.y>0?'左':'右')+'舷艦艉機銃台';
    return '艦艉防空砲台'
   }
   for(const t of this.spots){
    if(!t.outside||t.d!==8||!(/^(ha|aa)-/.test(t.id)))continue;
    const [x,y]=t.outside[0];
    if(Math.hypot(x-p.x,y-p.y)<(t.id.startsWith('ha')?3.41:2.67))return t.title
   }
  }
  if(p.d===7&&p.x< -105.7)return p.x< -119.4?'艦艉繫泊區':'艦艉短艇甲板';
  if((p.d===7||p.d===8)&&p.x<83&&p.x> -105.7&&Math.abs(p.y)>11.22&&!(p.y<0&&p.x> -6&&p.x<40.5)){
   return (p.y>0?'左':'右')+'舷'+(p.d===8?'高角砲通道':'露天通道')
  }
  if(p.d===9&&p.y<-11.8&&p.x>19&&p.x<39.5)return p.x<23.6?'艦橋梯間':p.x<31.1?'搭乘員待機室':'艦橋底部';
  if(p.d===11&&p.x>27.96)return '操舵室';
  if(p.d===11&&p.x>23.33)return p.y>-14.76?'作戰室':'海圖室';
  if((p.d===5||p.d===7)&&p.x>-95&&p.x<82&&Math.abs(p.y)<8.63)return p.d===5?'下層機庫':'上層機庫';
  if(p.d===9)return p.x>77?'艦艏段':p.x< -89?'艦艉段':p.x< -8?'艦載機停放區':p.y< -6?'右舷通道':p.y>7?'左舷通道':'起降區';
  return p.d>=10?this.cfg.levels[p.d]:(p.x< -40?'艦艉':p.x>40?'艦艏':'中央')+'通路'
 }
}
class Walker{
 constructor(plan,start=plan.spots[0]){
  this.plan=plan;
  this.d=start.d;this.x=start.x;this.y=start.y;
  if(!plan.can(this.d,this.x,this.y))throw Error('起步位受阻');
  this.yaw=rad(177.5);this.pitch=rad(1.6);this.stair=null;
  this.z=this.plan.floor(this.d,this.x,this.y);
  this.distance=0;this.progress=0;this.crossings=0
 }
 look(dx,dy){
  this.yaw=wrap(this.yaw+dx);
  this.pitch=clamp(this.pitch+dy,rad(-84),rad(84))
 }
 // An axis sweep handles wall slides. Each substep is < 1/3 cell; no diagonal
 // jump between disjoint cells, even when a slow device drops frames.
 walk(dx,dy){
  if(!Number.isFinite(dx)||!Number.isFinite(dy)||(!dx&&!dy))return 0;
  const amount=Math.hypot(dx,dy),n=Math.ceil(amount/.014),ax=dx/n,ay=dy/n;
  const x=this.x,y=this.y,z=this.z;
  for(let step=0;step<n;step++){
   if(ax)this.moveX(ax);
   if(ay)this.moveY(ay)
  }
  const s=this.stair;
  if(s){
   const run=s.reverse?s.x1-this.x:this.x-s.x0;
   const t=sat((run+.084)/(s.x1-s.x0-.018));
   this.progress=t;
   this.d=t<.5?s.lo:s.hi;
   this.z=lerp(s.b,s.z,t);
   if(s.hi===9)this.z+=sat((t-.68)/.32)*(flightDeck(this.x,this.y)-s.z);
   if(s.lo===9)this.z+=sat((.32-t)/.32)*(flightDeck(this.x,this.y)-s.b)
  }else{
   this.progress=0;
   this.z=this.plan.floor(this.d,this.x,this.y)
  }
  const length=Math.hypot(this.x-x,this.y-y,this.z-z);
  this.distance+=length;return length
 }
 moveY(dy){
  const s=this.stair;
  const v=this.y+dy;
  if(s)this.y=clamp(v,s.min+.0001,s.max-.0001);
  else if(this.plan.can(this.d,this.x,v))this.y=v
 }
 moveX(dx){
  const s=this.stair,nx=this.x+dx,y=this.y;
  if(s){
   if(nx>=s.left&&nx<s.right){this.x=nx;return}
   const d=nx<s.left?s.leftDeck:s.rightDeck;
   if(this.plan.can(d,nx,y)){
    this.x=nx;this.d=d;this.stair=null;
    if(d!==this.entry)this.crossings++
   }
   return
  }
  if(this.plan.can(this.d,nx,y)){this.x=nx;return}
  for(const t of this.plan.layers[this.d].stairs){
   if(y<t.min||y>=t.max)continue;
   const fromLeft=this.d===t.leftDeck&&dx>0&&this.x<t.left&&nx>=t.left;
   const fromRight=this.d===t.rightDeck&&dx<0&&this.x>=t.right&&nx<t.right;
   if(fromLeft||fromRight){
    this.stair=t;this.entry=this.d;this.x=nx;return
   }
  }
 }
 speedScale(){
  const t=this.stair;
  if(!t)return this.d===8&&this.z>this.plan.cfg.platforms[0]+.001&&this.z<this.plan.z[8]-.001&&this.x> -120 ? .68 : 1;
  return .88/Math.hypot(1,(t.z-t.b)/(t.x1-t.x0-.018))
 }
}
;
// Split reachable cells into rectangles with shared, fully passable borders.
// Every route below is verified again against the fine 5 cm collision field.
class RouteGraph{
 constructor(plan){
  this.plan=plan;this.nodes=[];this.rows=[];this.target=null;
  const nodes=this.nodes,block=30;
  for(const layer of plan.layers){
   if(!layer)continue;
   const {d,l,b,w,h,raw}=layer,all=this.rows[d]=[];
   let last=[];
   for(let j=b,off=0;j<b+h;j++,off+=w){
    const row=[];let pi=0,west=null;
    for(let i=l;i<l+w;){
     if(!(raw[off+i-l]&4)){i++;continue}
     const x=i,lim=Math.min(l+w,i+block-i%block);
     do{i++}while(i<lim&&(raw[off+i-l]&4));
     while(pi<last.length&&last[pi].r<=x)pi++;
     const old=last[pi];
     let n;
     if(j%block&&old&&old.l===x&&old.r===i){
      n=old;n.t++;
     }else{
      n={id:nodes.length,d,l:x,b:j,r:i,t:j+1,links:[],dist:Infinity,to:null};
      nodes.push(n);
      for(let o=pi;o<last.length&&last[o].l<i;o++){
       const u=last[o],col=Math.floor((Math.max(x,u.l)+Math.min(i,u.r)-1)*.5);
       this.connect(u,n,cell(d,col,j-1),cell(d,col,j))
      }
     }
     if(west&&west.r===x&&(n.b===j||west.b===j)){
      // Defer the centre of the vertical border until both rectangles end.
      const edge=this.connect(west,n,cell(d,x-1,j),cell(d,x,j));
      edge.wall=true
     }
     row.push(n);west=n
    }
    all[j-b]=row;last=row
   }
  }
  for(const n of nodes){
   n.x=X+(n.l+n.r)/(2*S);n.y=Y+(n.b+n.t)/(2*S);
   for(const e of n.links)if(e.wall){
    const to=e.n;
    e.a.y=e.b.y=py(Math.floor((Math.max(n.b,to.b)+Math.min(n.t,to.t)-1)/2))
   }
  }
  for(const s of plan.stairs){
   const v=Math.floor((s.gate[0]+s.gate[1]-1)/2);
   const a=cell(s.leftDeck,s.a-1,v),b=cell(s.rightDeck,s.bline,v);
   const p=this.find(a),q=this.find(b);
   if(!p||!q)throw Error('樓梯連接失效');
   this.connect(p,q,a,b,s)
  }
  for(const n of nodes)for(const e of n.links){
   const m=e.n;
   e.cost=travel(n,e.a)+travel(m,e.b)+(e.stair?Math.hypot(travel(e.a,e.b),e.stair.z-e.stair.b)*1.28:.05)
  }
 }
 connect(p,q,a,b,stair=null){
  const e={n:q,a,b,stair},r={n:p,a:b,b:a,stair};
  e.rev=r;r.rev=e;p.links.push(e);q.links.push(r);return e
 }
 find(p){
  const i=gx(p.x),j=gy(p.y),row=this.rows[p.d][j-this.plan.layers[p.d].b];
  if(!row)return null;
  let a=0,b=row.length;
  while(a<b){
   const k=(a+b)>>1,o=row[k];
   if(i<o.l)b=k;
   else if(i>=o.r)a=k+1;
   else return o
  }
  return null
 }
 setTarget(dest){
  const end=this.find(dest);
  if(!end)throw Error('冇可用嘅目的地');
  this.target=dest;this.end=end;
  for(const n of this.nodes){n.dist=Infinity;n.to=null}
  // Reverse Dijkstra, one field for the whole trip. Real-time reroutes only
  // follow its outgoing edges. No pathfinding cost while looking around.
  end.dist=0;
  const heap=[[0,end]];
  const push=(key,n)=>{
   let j=heap.length;
   while(j>0){
    const k=(j-1)>>1;
    if(heap[k][0]<=key)break;
    heap[j]=heap[k];j=k
   }
   heap[j]=[key,n]
  };
  while(heap.length){
   const [dist,n]=heap[0],h=heap.pop(),L=heap.length;
   if(L){
    let j=0;
    for(;;){
     let i=2*j+1;
     if(i>=L)break;
     if(i+1<L&&heap[i+1][0]<heap[i][0])i++;
     if(heap[i][0]>=h[0])break;
     heap[j]=heap[i];j=i
    }
    heap[j]=h
   }
   if(dist>n.dist)continue;
   for(const e of n.links){
    const q=e.n,v=dist+e.cost;
    if(v>=q.dist)continue;
    q.dist=v;q.to=e.rev;push(v,q)
   }
  }
 }
 line(a,b){
  if(a.d!==b.d)return false;
  const m=this.plan.layers[a.d];
  let i=gx(a.x),j=gy(a.y),u=gx(b.x),v=gy(b.y);
  const x=(a.x-X)*S,y=(a.y-Y)*S,dx=(b.x-a.x)*S,dy=(b.y-a.y)*S;
  const sx=dx>0?1:-1,sy=dy>0?1:-1;
  const stepx=dx?1/Math.abs(dx):Infinity,stepy=dy?1/Math.abs(dy):Infinity;
  let tx=dx?((sx>0?i+1:i)-x)/dx:Infinity,ty=dy?((sy>0?j+1:j)-y)/dy:Infinity;
  const tol=.016/Math.max(.000001,travel(a,b));
  while(i!==u||j!==v){
   // A corner within a single motion substep must be clear on both sides.
   if(i!==u&&j!==v&&Math.abs(tx-ty)<tol&&(!(m.at(i+sx,j)&4)||!(m.at(i,j+sy)&4)))return false;
   if(i===u||(j!==v&&ty<tx)){j+=sy;ty+=stepy}
   else{i+=sx;tx+=stepx}
   if(!(m.at(i,j)&4))return false
  }
  return true
 }
 route(pos){
  if(!this.target)return [];
  const start={x:pos.x,y:pos.y,d:pos.d},path=[start];
  let n;
  if(pos.stair){
   const t=pos.stair;
   const a={x:px(t.a-1),y:pos.y,d:t.leftDeck},b={x:px(t.bline),y:pos.y,d:t.rightDeck};
   const p=this.find(a),q=this.find(b),length=Math.hypot(b.x-a.x,t.z-t.b);
   const u=sat((pos.x-a.x)/(b.x-a.x));
   const down=p.dist+u*length<q.dist+(1-u)*length;
   path.push({...down?a:b,ramp:t});n=down?p:q
  }else n=this.find(start);
  if(!n||n.dist===Infinity)return [];
  let points=[path[path.length-1]];
  const commit=()=>{
   let j=0;
   while(j<points.length-1){
    let k=points.length-1;
    while(k>j+1&&!this.line(points[j],points[k]))k--;
    if(travel(points[j],points[k])>1e-7)path.push(points[k]);j=k
   }
   points=[]
  };
  while(n.to){
   const e=n.to;
   points.push(e.a);
   if(e.stair){
    commit();
    const next={...e.b,ramp:e.stair};
    path.push(next);points.push(next)
   }else points.push(e.b);
   n=e.n
  }
  points.push(this.target);commit();
  return path
 }
}
function pathDistance(path){
 let d=0;
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],t=b.ramp;
  const run=travel(a,b);
  d+=t?Math.hypot(run,(t.z-t.b)*Math.min(1,run/(t.right-t.left))):run
 }
 return d
}
// Optional held guide. Uses the very same walker for each centimetre. A turn,
// reversal or release cannot instantaneously move the visitor between decks.
const wellViews=new Map([
 ['fore-lift',[Math.PI,rad(-18)]],['aft-lift',[0,rad(-18)]],
 ['fore-pit',[Math.PI,rad(-26)]],['aft-pit',[0,rad(-26)]]
]);
class Guide{
 constructor(plan,walker){
  this.plan=plan;this.walker=walker;this.graph=null;this.target=null;
  this.path=[];this.length=0;this.arrived=false;this.held=false
 }
 select(dest){
  this.target=dest;this.held=false;this.arrived=false;this.path=[];this.length=0;
  if(dest){
   if(!this.graph)this.graph=new RouteGraph(this.plan);
   this.graph.setTarget(dest);
   this.replan()
  }
 }
 replan(){
  if(!this.target)return;
  this.path=this.graph.route(this.walker);this.trim()
 }
 trim(){
  const p=this.walker;
  if(this.path.length)this.path[0]={x:p.x,y:p.y,d:p.d};
  this.length=pathDistance(this.path);
  const t=this.target;
  const inside=t&&(t.spot||t.id==='157'||t.id==='158'||(p.x>=t.x0&&p.x<=t.x1&&p.y>=t.y0&&p.y<=t.y1));
  const radius=t?.outside&&this.held ? .085 : .34;
  this.arrived=!!inside&&!p.stair&&p.d===t.d&&this.length<radius&&travel(p,t)<radius&&this.graph.line(p,t);
  if(this.arrived)this.held=false
 }
 follow(dt,speed=2.6){
  const p=this.walker;
  if(!this.target||!this.path.length||this.arrived)return;
  let moved=0;
  while(dt>.000001&&this.path.length>1){
   let b=this.path[1];
   const l=travel(p,b);
   if(l<.00001){
    if(p.stair||p.d!==b.d){this.replan();break}
    this.path.shift();continue
   }
   // Approach the last metre at walking pace. The same collision sweep
   // runs up to the final centimetre and controls stop on release.
   const ease=this.target.outside&&p.d===this.target.d&&!p.stair ? .35+.65*sat(travel(p,this.target)/1.25) : 1;
   const rate=speed*p.speedScale()*ease;
   const seconds=Math.min(dt,l/rate);
   const portion=Math.min(1,seconds*rate/l);
   const a=Math.atan2(b.y-p.y,b.x-p.x);
   let az=a,el=b.ramp?(b.d===b.ramp.lo?-.76:.39):-.11;
   // The final approach runs sideways along the coaming. Only while the
   // guide is held, look into the well at the end instead of at the wall.
   let view=wellViews.get(this.target.id);
   if(this.target.outside){
    const [x,y,h]=this.target.outside[0];
    view=[Math.atan2(y-p.y,x-p.x),rad(h)]
   }
   if(this.target.outside&&b.ramp&&b.d===this.target.d&&travel(b,this.target)<1.36){
    // Level the horizon over the final few treads if the viewpoint is
    // immediately beyond the landing.
    const u=sat((1.4-l)/1.1);
    el=lerp(el,view[1],u*u*(3-2*u))
   }
   if(view&&this.target.d===p.d&&!p.stair&&!b.ramp){
    const t=sat((3.3-travel(p,this.target))/2.05),u=t*t*(3-2*t);
    az+=wrap(view[0]-az)*u;
    el=lerp(el,view[1],u)
   }
   p.look(wrap(az-p.yaw)*(1-Math.exp(-7*seconds)),(el-p.pitch)*(1-Math.exp(-4*seconds)));
   const gain=p.walk((b.x-p.x)*portion,(b.y-p.y)*portion);
   moved+=gain;dt-=seconds;
   if(gain<.0000001){this.replan();break}
  }
  this.trim();return moved
 }
}
;
'use strict';
const VERTEX=`#version 300 es
precision highp float;
layout(location=0) in vec3 aPoint;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in vec4 aProps;
uniform vec4 uRows[60];
uniform vec3 uBase,uSpan;
uniform mat4 uVP;
uniform bool uAir;
out vec3 ws,nrm,albedo;
out vec4 props;
void main(){
 vec3 p=uBase+aPoint*uSpan;
 if(uAir){
    int i=gl_InstanceID*3;
    vec4 aA=uRows[i],aB=uRows[i+1],aC=uRows[i+2];
    vec4 q=vec4(p,1.);
    ws=vec3(dot(aA,q),dot(aB,q),dot(aC,q));
    nrm=vec3(dot(aA.xyz,aNormal),dot(aB.xyz,aNormal),dot(aC.xyz,aNormal));
 }else{ws=p;nrm=aNormal;}
 albedo=aColor;
 props=aProps;
 gl_Position=uVP*vec4(ws,1.);
}`;
const SHADOW=`#version 300 es
precision highp float;
void main(){}`;
const NOISE=`
float hash(vec2 p){
 vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 a+=dot(a,a.yzx+33.33);
 return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
 vec2 i=floor(p),t=fract(p);
 t=t*t*(3.-2.*t);
 return mix(mix(hash(i),hash(i+vec2(1,0)),t.x),mix(hash(i+vec2(0,1)),hash(i+1.),t.x),t.y);
}
`;
const SURFACE=`#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uEye,uSun;
uniform mat4 uShadow;
uniform sampler2DShadow uMap;
uniform bool uAir;
uniform vec3 uBulbs[12];
uniform float uTexel;
in vec3 ws,nrm,albedo;
in vec4 props;
out vec4 frag;
${NOISE}
float sunlight(vec3 n,float nl){
 vec4 q=uShadow*vec4(ws+n*.018,1.);
 float fade=smoothstep(.8,.99,max(abs(q.x),abs(q.y)));
 if(fade>=1.||abs(q.z)>1.)return 1.;
 vec3 s=q.xyz*.5+.5;
 s.z-=.000085+.00021*(1.-nl);
 vec2 h=vec2(.83,.35)*uTexel;
 float a=texture(uMap,s+vec3(h,0.))+texture(uMap,s-vec3(h,0.));
 h=vec2(h.y,-h.x);
 a+=texture(uMap,s+vec3(h,0.))+texture(uMap,s-vec3(h,0.));
 return mix(a*.25,1.,fade);
}
vec3 skyReflection(vec3 d){
 float u=smoothstep(-.36,.28,d.z);
 return mix(vec3(.12,.15,.16),mix(vec3(.91,.92,.94),vec3(.24,.49,.77),max(d.z,0.)),u);
}
void main(){
 vec3 v=uEye-ws;float dist=length(v);v/=max(dist,.000001);
 vec3 n=normalize(nrm+vec3(0.,0.,1.e-7));
 if(dot(n,v)<0.)n=-n;
 float nv=clamp(dot(n,v),0.,1.);
 vec3 base=albedo*albedo;
 int material=uAir?0:int(props.z*255.+.5);
 bool boards=material>=22&&material<34;
 float rough=clamp(props.y,.12,.95);
 float metal=props.x;
 float daylight=smoothstep(11.75,12.22,ws.z);
 // The bridge contains open windows above the deck. Distinguish the inside
 // of the house from its weather faces and the open command platform.
 float house=step(20.02,ws.x)*step(ws.x,(ws.z<14.67?39.01:31.96))
             *step(-17.59,ws.y)*step(ws.y,-11.92)*step(ws.z,21.861);
 float weather=max(daylight*(1.-house),smoothstep(13.72,15.37,abs(ws.y))*smoothstep(5.7,9.4,ws.z)*(1.-house));
 float fade=1.-smoothstep(13.,46.,dist);
 if(boards){
   vec2 coord=ws.xy;
   float a=noise(coord*vec2(.49,17.8)),b=noise(coord*vec2(3.3,120.)+a);
   float grain=.5+(noise(coord*vec2(11.,295.))-.5)*max(0.,1.-dist*.12);
   base*=.93+.20*(a-.5)+.16*(b-.5)*fade+.14*(grain-.5);
   base*=vec3(1.04,1.,.955);
   rough=.77;
 }else if(fade>.01){
   vec2 uv=ws.xy+ws.z*vec2(.731,1.477);
   float wear=noise(uv*4.3)+noise(uv*21.6)-1.;
   base*=1.+wear*fade*(uAir?.023:.055);
 }
 float nl=max(0.,dot(n,uSun)),vis=0.;
 if(weather>.01&&nl>0.)vis=sunlight(n,nl);
 float sun=vis*nl;
 float rim=pow(1.-nv,4.);
 vec3 sky=vec3(.40,.54,.70)*(.63+.37*n.z);
 vec3 bounce=vec3(.288,.206,.139)*(.65-.39*n.z);
 vec3 direct=vec3(1.34,1.17,.956)*sun;
 vec3 outer=(sky+bounce+direct+vec3(.091,.114,.142)*nv);
 vec3 inner=vec3(.433,.443,.432)+vec3(.103,.14,.184)*(.5+.5*n.z)+.147*nv;
 float highlight=0.;
 if(weather<.999){
    // Warm, local pools of light centred on the model's existing pendant lamps.
    vec3 incident=vec3(0.);
    for(int i=0;i<12;i++){
      vec3 a=uBulbs[i]-ws;
      float rr=dot(a,a);
      float level=smoothstep(-.38,.04,a.z)*(1.-smoothstep(2.6,3.34,a.z));
      float w=level*(1.-smoothstep(5.,23.,rr))/(1.+rr*.69);
      vec3 l=a*inversesqrt(rr+.005);
      float face=clamp(dot(n,l),0.,1.);
      incident+=vec3(1.19,1.033,.777)*(face+.14)*w;
      highlight+=pow(max(0.,dot(n,normalize(l+v))),32.)*w;
    }
    inner+=min(incident,vec3(1.25,1.137,1.01));
    inner*=mix(1.,1.17,house);
 }
 vec3 light=mix(inner,outer,weather);
 vec3 col=base*light*(1.-metal*.16);
 vec3 h=normalize(uSun+v);
 float phong=pow(max(0.,dot(n,h)),mix(178.,10.,rough));
 vec3 spec=mix(vec3(.068),albedo,metal*.7);
 col+=spec*(phong*vis*weather*1.28+min(1.,highlight)*(1.-weather)*.55)*(1.32-rough);
 vec3 refl=reflect(-v,n);
 vec3 env=mix(vec3(.49,.45,.375),skyReflection(refl),weather);
 col+=env*(.012+.25*rim)*(1.-rough)*(.4+metal*.6);
 col+=base*props.w*2.1+props.w*vec3(.54,.41,.22);
 if(uAir&&props.z<.97){
    col=mix(col,skyReflection(refl),.19+.52*rim);
 }
 if(!uAir&&material==10)col+=env*(.09+rim*.28);
 float fog=1.-exp(-dist*mix(.0036,.00205,weather));
 vec3 mist=mix(vec3(.304,.345,.36),vec3(.728,.829,.904),weather);
 col=mix(col,mist,fog*min(1.,dist*.026));
 col*=1.09;
 col=col/(vec3(1.)+.21*max(vec3(0.),col-.05));
 bool windowGlass=material==64;
 bool canopy=uAir&&props.z<.97;
 if(windowGlass||canopy){
  vec3 glass=mix(vec3(.119,.278,.316),skyReflection(refl),.32+rim*.41);
  vec3 color=mix(glass,col,.19);
  frag=vec4(sqrt(clamp(color,0.,1.)),(windowGlass?.146:.209)+rim*.42);
 }else frag=vec4(sqrt(clamp(col,0.,1.)),1.);
}`;
const QUAD=`#version 300 es
precision highp float;
out vec2 uv;
void main(){
 vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
 uv=p;gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const POST_SOURCE=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uColor,uDepth,uContact;
uniform vec2 uTangent,uPixel,uLinear;
uniform vec3 uRight,uUp,uForward,uEye,uSun;
uniform int uSamples;
uniform float uTime;
in vec2 uv;
out vec4 frag;
${NOISE}
float clouds(vec2 p){
 mat2 rot=mat2(1.67,1.25,-1.25,1.67);
 float a=.54*noise(p);p=rot*p+5.3;
 a+=.26*noise(p);p=rot*p+1.3;
 return a+.135*noise(p)+.066*noise(rot*p+8.);
}
vec3 sky(vec3 d){
 float e=max(0.,d.z);
 float light=max(dot(uSun,d),0.);
 vec3 c=mix(vec3(.867,.914,.934),vec3(.211,.489,.748),sqrt(e));
 c+=vec3(.264,.188,.104)*pow(light,7.);
 vec2 q=d.xy*(1.63/(e+.16));
 float density=clouds(q+vec2(1.07,2.21));
 c=mix(c,vec3(.995,.977,.926),smoothstep(.481,.756,density)*smoothstep(.005,.136,e)*.82);
 c+=vec3(.77,.678,.463)*(pow(light,216.)+smoothstep(.99990,.99996,light));
 return c;
}
vec3 background(){
 vec2 d=(uv*2.-1.)*uTangent;
 vec3 ray=normalize(uForward+d.x*uRight+d.y*uUp);
 if(ray.z>-.0001||uEye.z<0.)return sky(ray);
 float t=-uEye.z/ray.z;
 vec2 p=uEye.xy+ray.xy*t;
 vec2 w=vec2(.83,.45);
 float a=dot(p,w)*.8+uTime*.92;
 vec2 c=p*vec2(.27,.83)+vec2(.0,uTime*.31);
 float l=noise(c)+.6*noise(c*2.49+5.3)+.16*noise(c*7.3+4.3);
 float rip=sin(a+l*2.)*.41+sin(a*2.4+l)*.26+(l-.91)*1.9;
 float decay=1.-smoothstep(63.,660.,t);
 vec3 normal=normalize(vec3(rip*.105*decay,(l-.818)*.28*decay,1.));
 vec3 r=reflect(ray,normal);
 float fres=.085+.68*pow(1.-max(0.,dot(normal,-ray)),4.);
 vec3 deep=mix(vec3(.047,.226,.317),vec3(.128,.398,.474),.56+.25*rip*decay);
 vec3 ocean=mix(deep,vec3(.495,.733,.852),fres);
 ocean+=vec3(1.,.89,.68)*pow(max(dot(r,uSun),0.),180.)*.7;
 ocean+=.076*rip*decay;
 return mix(ocean,vec3(.837,.896,.923),smoothstep(270.,2650.,t));
}
float depth(vec2 p){
 return uLinear.y/(uLinear.x-texture(uDepth,p).r);
}
vec3 eyePos(vec2 p){
 vec2 sampleAt=(floor(p/uPixel)+.5)*uPixel;
 return vec3((sampleAt*2.-1.)*uTangent,1.)*depth(sampleAt);
}
float ambient(vec3 p,vec3 normal){
 if(uSamples==0||p.z>58.)return 1.;
 float rad=clamp(.29/(max(p.z,.14)*uTangent.y),.002,.19);
 float sum=0.;
 vec2 dir=vec2(.839,.544);
 float rot=hash(gl_FragCoord.xy)*6.2831853;
 dir=vec2(cos(rot),sin(rot));
 for(int i=0;i<14;i++){
    if(i>=uSamples)break;
    float f=(float(i)+.8)/float(uSamples);
    vec2 at=uv+dir*vec2(uPixel.x/uPixel.y,1.)*max(rad*f*f,1.7*uPixel.y);
    vec3 delta=eyePos(at)-p;
    float rr=dot(delta,delta);
    float a=max(0.,dot(normal,delta)*inversesqrt(.00007+rr)-.089);
    sum+=a*max(0.,1.-rr*1.62);
    dir=mat2(-.7373689,.6754903,-.6754903,-.7373689)*dir;
 }
 return 1.-min(.49,sum*(1.45/float(uSamples)))*(1.-smoothstep(22.,58.,p.z));
}
float value(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 antiAlias(){
 vec3 m=texture(uColor,uv).rgb;
 vec2 a=uPixel*.81;
 vec3 nw=texture(uColor,uv+vec2(-a.x,a.y)).rgb,se=texture(uColor,uv+vec2(a.x,-a.y)).rgb;
 vec3 ne=texture(uColor,uv+a).rgb,sw=texture(uColor,uv-a).rgb;
 float l=value(m),x=value(nw),y=value(ne),z=value(sw),w=value(se);
 float lo=min(l,min(min(x,y),min(z,w))),hi=max(l,max(max(x,y),max(z,w)));
 if(hi-lo<max(.075,hi*.14))return m;
 vec2 dir=vec2((x+y)-(z+w),(x+z)-(y+w));
 dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+.032+.025*(x+y+z+w)),-5.,5.)*uPixel;
 vec3 mid=.5*(texture(uColor,uv-dir*.1667).rgb+texture(uColor,uv+dir*.1667).rgb);
 vec3 outer=.5*mid+.25*(texture(uColor,uv-dir*.5).rgb+texture(uColor,uv+dir*.5).rgb);
 float t=value(outer);
 return mix(m,t<lo||t>hi?mid:outer,.67);
}
void main(){
 #ifdef AO
 vec3 p=eyePos(uv);
 vec3 n=normalize(cross(dFdx(p),dFdy(p)));
 if(dot(n,p)>0.)n=-n;
 float occ=ambient(p,n);
 frag=vec4(occ,occ,occ,1.);
 #else
 vec3 c;
 if(texture(uDepth,uv).r>.999999)c=background();
 else{
  c=antiAlias();
  if(uSamples>0){
   vec2 off=uPixel*vec2(1.61,1.61);
   float a=texture(uContact,uv).r*.36;
   a+=.16*(texture(uContact,uv+off).r+texture(uContact,uv-off).r+texture(uContact,uv+vec2(-off.x,off.y)).r+texture(uContact,uv+vec2(off.x,-off.y)).r);
   c*=1.-min(.47,(1.-a)*1.066);
  }
 }
 c*=1.011-.153*dot(uv-.5,uv-.5);
 c+=vec3(.92,.97,1.09)*(hash(gl_FragCoord.xy)-.5)*.008;
 frag=vec4(c,1.);
 #endif
}`;
const COMPOSITE=POST_SOURCE;
const AMBIENT=POST_SOURCE.replace('#version 300 es','#version 300 es\n#define AO');
;
'use strict';
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function normal3(v){const mag=Math.hypot(...v)||1;return v.map(x=>x/mag)}
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function vectors(az,el){
 const s=Math.sin(az),c=Math.cos(az),v=Math.sin(el),h=Math.cos(el);
 return [[s,-c,0],[-c*v,-s*v,h],[c*h,s*h,v]]
}
function matrixView(eye,r,u,f,tx,ty,near,far,persp=true){
 const a=persp?(near+far)/(far-near):1/far,b=persp?-2*near*far/(far-near):0;
 const result=new Float32Array(16);
 for(let i=0;i<3;i++){
  result[i*4]=r[i]/tx;result[i*4+1]=u[i]/ty;result[i*4+2]=f[i]*a;result[i*4+3]=persp?f[i]:0
 }
 result[12]=-dot3(eye,r)/tx;result[13]=-dot3(eye,u)/ty;
 result[14]=b-a*dot3(eye,f);result[15]=persp?-dot3(eye,f):1;
 return result
}
function bounds(p){
 const x0=p[0],y0=p[1],z0=p[2],x1=p[3],y1=p[4],z1=p[5];
 return {x:(x0+x1)*.5,y:(y0+y1)*.5,z:(z0+z1)*.5,w:(x1-x0)*.5,h:(y1-y0)*.5,k:(z1-z0)*.5}
}
function instanceBox(lo,span,m){
 const [a,b,c]=span.map((x,i)=>lo[i]+x*.5),half=[],box=[];
 for(let i=0;i<3;i++){
    const v=4*i,pos=a*m[v]+b*m[v+1]+c*m[v+2]+m[v+3];
    let q=.5*(Math.abs(m[v])*span[0]+Math.abs(m[v+1])*span[1]+Math.abs(m[v+2])*span[2]);
    box[i]=pos-q;box[i+3]=pos+q
 }
 return {...bounds(box),matrix:m}
}
function planes(matrix){
 const p=[];
 for(let i=0;i<3;i++)for(let s of [-1,1]){
   const v=[3,7,11,15].map(j=>matrix[j]+s*matrix[j-3+i]);
   p.push([...v,Math.abs(v[0]),Math.abs(v[1]),Math.abs(v[2])])
 }
 return p
}
function test(box,p){
 for(let i=0;i<6;i++){
   const a=p[i];
   if(box.x*a[0]+box.y*a[1]+box.z*a[2]+a[3]+box.w*a[4]+box.h*a[5]+box.k*a[6]<-.02)return false
 }
 return true
}
function boxDistance(b,e){
 const x=Math.max(0,Math.abs(e[0]-b.x)-b.w),y=Math.max(0,Math.abs(e[1]-b.y)-b.h),z=Math.max(0,Math.abs(e[2]-b.z)-b.k);
 return x*x+y*y+z*z
}
function linkProgram(gl,vertex,fragment){
 const p=gl.createProgram();
 for(const [kind,src]of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const s=gl.createShader(kind);
    gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(p,s);gl.deleteShader(s)
 }
 gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 const out={p};
 for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
   let name=gl.getActiveUniform(p,i).name;
   out[name.replace(/\[0\]$/,'')]=gl.getUniformLocation(p,name)
 }
 return out
}
// Bounding rectangles of the two open upper-hangar apertures. The thin volume
// straddles D7 plating. Both views, D7 down and D5 up, share the same portals.
const LIFT_PORTALS=[bounds([-97.86,-7.16,6.68,-83.64,7.16,6.92]),
                    bounds([67.89,-6.97,6.68,82.11,6.97,6.92])];
function liftDistance(p,opening){
 return Math.max(0,Math.abs(p.x-opening.x)-opening.w,Math.abs(p.y-opening.y)-opening.h)
}
class Renderer{
 constructor(canvas,lights){
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,preserveDrawingBuffer:false,depth:false,powerPreference:'high-performance'});
  if(!gl)throw Error('呢個瀏覽器未能使用 WebGL 2。請開啟硬件加速再試。');
  this.canvas=canvas;this.gl=gl;
  this.sun=normal3([.47,-.54,.765]);
  this.lights=lights;
  this.surface=linkProgram(gl,VERTEX,SURFACE);
  this.depth=linkProgram(gl,VERTEX,SHADOW);
  this.post=linkProgram(gl,QUAD,COMPOSITE);this.ambient=linkProgram(gl,QUAD,AMBIENT);
  this.groups=new Map();
  this.lampValues=new Float32Array(36);
  this.shadowPos=null;this.lampPos=null;
  this.portable=matchMedia('(pointer:coarse)').matches||Math.min(innerWidth,innerHeight)<530;
  this.ssize=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),this.portable?1536:2048);
  this.quadVAO=gl.createVertexArray();
  this.dirtyShadow=true;
  this.createShadow();
  this.mode='auto';
  this.speed=this.portable?.91:1.18;
  this.ao=this.portable?8:12;
  this.resize();
  this.metrics={frames:0,triangles:0,calls:0};
  this.bufferBytes=0
 }
 texture(depth,w,h,shadow=false){
   const gl=this.gl,t=gl.createTexture();
   gl.bindTexture(gl.TEXTURE_2D,t);
   gl.texStorage2D(gl.TEXTURE_2D,1,depth?gl.DEPTH_COMPONENT24:gl.RGBA8,w,h);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,depth&&!shadow?gl.NEAREST:gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,depth&&!shadow?gl.NEAREST:gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
   if(shadow){
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
   }
   return t
 }
 frameBuffer(depth,color){
  const gl=this.gl,f=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
  if(color)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
  else{gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE)}
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('顯示記憶體不足');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);return f
 }
 createShadow(){
  this.map=this.texture(true,this.ssize,this.ssize,true);
  this.mapFB=this.frameBuffer(this.map,null);
  this.shadowMatrix=new Float32Array(16);
 }
 quality(name){
  this.mode=name;
  if(name==='fast'){this.speed=.76;this.ao=0}
  if(name==='fine'){this.speed=1.48;this.ao=14}
  if(name==='auto'){this.speed=this.portable?.91:1.18;this.ao=this.portable?8:12}
  this.dirtyShadow=true;
  this.resize()
 }
 resize(){
  const gl=this.gl,c=this.canvas;
  this.width=Math.max(1,c.clientWidth);
  this.height=Math.max(1,c.clientHeight);
  const max=this.mode==='fine'?3900000:this.portable?1110000:2250000;
  const scale=Math.min(this.speed*Math.min(1.65,window.devicePixelRatio||1),Math.sqrt(max/(this.width*this.height)));
  const w=Math.max(1,Math.round(scale*this.width)),h=Math.max(1,Math.round(scale*this.height));
  if(this.w===w&&this.h===h)return;
  c.width=this.w=w;c.height=this.h=h;
  const aspect=this.width/this.height;
  this.ty=Math.min(Math.tan(rad(39)),Math.tan(rad(31))*Math.max(1,Math.pow(1.45/aspect,.26)));
  this.tx=aspect*this.ty;
  if(this.frame){
    gl.deleteFramebuffer(this.frame);gl.deleteTexture(this.tex);gl.deleteTexture(this.zbuffer);gl.deleteFramebuffer(this.occlusion);gl.deleteTexture(this.aoMap)
  }
  this.tex=this.texture(false,w,h);this.zbuffer=this.texture(true,w,h);
  this.frame=this.frameBuffer(this.zbuffer,this.tex);
  this.aw=Math.ceil(w*.59);this.ah=Math.ceil(h*.59);
  this.aoMap=this.texture(false,this.aw,this.ah);
  this.occlusion=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.occlusion);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.aoMap,0);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
 }
 bindTexture(i,tex){
  const gl=this.gl;gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex)
 }
 async ingest(key,reader,air,lod){
   const gl=this.gl,group={air,key,draws:[],bytes:0};
   function attribute(slot,n,type,norm,stride,off){
    gl.enableVertexAttribArray(slot);gl.vertexAttribPointer(slot,n,type,norm,stride,off)
   }
   const make=(kind,data,mode=gl.STATIC_DRAW)=>{
    const handle=gl.createBuffer();gl.bindBuffer(kind,handle);gl.bufferData(kind,data,mode);return handle
   };
   try{
    let last=performance.now();
    for(const [tag,n,t,lo,span,trans] of reader.data.calls){
      const v=await reader.vertices(n);
      let tri=await reader.indices(t*3),levels=null,glazed=false;
      if(air){
        const sets=[tri];
        for(const count of lod.data.levels[group.draws.length])sets.push(count?await lod.indices(count):null);
        let offset=0;
        levels=[];
        const joined=new Uint32Array(sets.reduce((n,ar)=>n+(ar?.length||0),0));
        for(const arr of sets){
          if(!arr){levels.push(levels[0]);continue}
          const start=offset;
          for(let j=0;j<arr.length;j+=3)if(v[arr[j]*16+14]>250){
             joined[offset++]=arr[j];joined[offset++]=arr[j+1];joined[offset++]=arr[j+2]
          }
          const split=offset;
          if(split!==start+arr.length){
            glazed=true;
            for(let j=0;j<arr.length;j+=3)if(v[arr[j]*16+14]<=250){
             joined[offset++]=arr[j];joined[offset++]=arr[j+1];joined[offset++]=arr[j+2]
            }
          }
          levels.push([start,split-start,split,offset-split])
        }
        tri=joined
      }
      reader.check();
      if(gl.isContextLost())throw Error('圖像裝置重設');
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const vb=make(gl.ARRAY_BUFFER,v),ib=make(gl.ELEMENT_ARRAY_BUFFER,tri);
      attribute(0,3,gl.UNSIGNED_SHORT,true,16,0);
      attribute(1,3,gl.BYTE,true,16,6);
      attribute(2,3,gl.UNSIGNED_BYTE,true,16,9);
      attribute(3,4,gl.UNSIGNED_BYTE,true,16,12);
      let mb=null,matrices=null,entries;
      if(air){
        matrices=new Float32Array(trans.length*12);
        if(trans.length>20)throw Error('機隊分組過大');
        entries=trans.map(m=>instanceBox(lo,span,m))
      }else{
        let first=0;
        entries=trans.map(v=>{
          const box={...bounds(v),first,count:v[6]*3,max:v[7],offset:v[8],coarse:v[9]};
          first+=box.count;
          return box
        });
        if(first>t*3||entries.some(e=>e.coarse&&e.offset+e.coarse>t*3))throw Error('網格檢查未通過')
      }
      group.draws.push({vao,vb,ib,mb,lo,span,t,entries,matrices,levels,glazed});
      group.bytes+=v.byteLength+tri.byteLength;
      gl.bindVertexArray(null);
      if(performance.now()-last>30){await new Promise(r=>setTimeout(r,0));last=performance.now()}
    }
    await reader.finish();if(lod)await lod.finish();
    if(this.groups.has(key))this.drop(key);
    this.groups.set(key,group);this.bufferBytes+=group.bytes;
    if([40,0,'p9'].includes(key))this.dirtyShadow=true
   }catch(e){
    this.clearGroup(group);throw e
   }
 }
 clearGroup(g){
   const gl=this.gl;
   for(const d of g.draws){
    gl.deleteVertexArray(d.vao);gl.deleteBuffer(d.vb);gl.deleteBuffer(d.ib);
    if(d.mb)gl.deleteBuffer(d.mb)
   }
 }
 drop(key){
  const g=this.groups.get(key);if(!g)return;
  this.clearGroup(g);this.groups.delete(key);this.bufferBytes-=g.bytes
 }
 lightList(eye){
  if(this.lampPos&&Math.hypot(...eye.map((x,i)=>x-this.lampPos[i]))<.36)return;
  const [x,y,z]=eye;
  const near=[];
  for(const p of this.lights){
    const dz=p[2]-z;
    if(dz< -1.36||dz>5.05)continue;
    const dx=p[0]-x,dy=p[1]-y;
    let rr=dx*dx+dy*dy+(dz-.74)**2*4;
    if(rr<155)near.push({rr,p})
  }
  near.sort((a,b)=>a.rr-b.rr);
  for(let j=0;j<12;j++)this.lampValues.set(near[j]?.p||[0,0,-80],j*3);
  this.lampPos=eye
 }

 drawScene(program,matrix,eye,shadow,p,glass=false){
  const gl=this.gl,frustum=planes(matrix),[x,y,z]=eye;
  const limit=this.mode==='fast'?.58:1;
  const across=!shadow&&(p.d===5||p.d===7)&&LIFT_PORTALS.some(b=>liftDistance(p,b)<23&&test(b,frustum));
  const maxZ=across?12.59:p.stair?z+6.8:z<10?z+5.98:41;
  const minZ=across?1.02:p.stair?z-7.1:z>12?4.4:z-6.1;
  const inset=z<12.21||(x>19.8&&x<32.1&&y< -11.8&&z<21.85);
  const horizon=inset?(p.d<5?43:p.d===5||p.d===7?147:92):310;
  let calls=0,triangles=0;
  gl.uniformMatrix4fv(program.uVP,false,matrix);
  for(const [key,g]of this.groups){
   if(!g.air&&((key===41)!==glass))continue;
   const structure=key===42;
   if(shadow&&key!==0&&key!==30&&key!==40&&!structure&&key!=='p9')continue;
   if(!shadow&&typeof key==='string'){
    if(key==='p9'&&z<10.36)continue;
    if(key==='p7'&&(z>13.39||(z<4.85&&!across)))continue;
    if(key==='p5'&&((z>8.05&&!across)||z<-.93))continue
   }
   gl.uniform1i(program.uAir,Number(g.air));
   for(const q of g.draws){
    let ready=false;
    if(g.air){
     if(glass&&!q.glazed)continue;
     const a=shadow?11:this.mode==='fine'?26:this.mode==='fast'?10:17;
     const range=a*2.58;
     for(let level=0;level<3;level++){
      const pair=q.levels[level],count=pair[glass?3:1],from=pair[glass?2:0];
      if(!count)continue;
      let n=0;
      for(const e of q.entries){
        const distance=boxDistance(e,eye);
        if((distance<a*a?0:distance<range*range?1:2)!==level||!test(e,frustum))continue;
        q.matrices.set(e.matrix,12*n);n++
      }
      if(!n)continue;
      if(!ready){
       gl.bindVertexArray(q.vao);
       gl.uniform3fv(program.uBase,q.lo);gl.uniform3fv(program.uSpan,q.span);
       ready=true
      }
      gl.uniform4fv(program.uRows,q.matrices,0,n*12);
      gl.drawElementsInstanced(gl.TRIANGLES,count,gl.UNSIGNED_INT,from*4,n);
      triangles+=count*n/3;calls++
     }
     continue
    }
    let from=-1,n=0;
    for(let j=0;j<=q.entries.length;j++){
     const b=q.entries[j];
     let offset=-1,len=0;
     // Deck plates and well bottoms are occluders even several storeys away.
     // Test them against the frustum, never the detail-level cutoffs.
     if(b&&(shadow?b.z+b.k>=8.95:structure||b.z+b.k>=minZ&&b.z-b.k<=maxZ)){
       const d2=boxDistance(b,eye),end=structure?410:shadow?b.max:Math.min(b.max*limit,horizon);
       const under=!structure&&p.d>=9&&!p.stair&&b.z+b.k<11.78&&Math.abs(y)<11.6&&Math.abs(b.y)+b.h<12.6&&d2>65;
       if(!under&&d2<=end*end&&test(b,frustum)){
        const far=b.coarse&&d2>(shadow?175:this.mode==='fast'?215:this.mode==='fine'?1350:525);
        offset=far?b.offset:b.first;len=far?b.coarse:b.count;
        if(from<0||from+n===offset){if(from<0)from=offset;n+=len;continue}
       }
     }
     if(n===0)continue;
     if(!ready){
      gl.uniform3fv(program.uBase,q.lo);gl.uniform3fv(program.uSpan,q.span);
      gl.bindVertexArray(q.vao);ready=true
     }
     gl.drawElements(gl.TRIANGLES,n,gl.UNSIGNED_INT,from*4);
     triangles+=n/3;calls++;from=offset;n=len
    }
   }
  }
  if(!shadow){this.metrics.triangles=(glass?this.metrics.triangles:0)+triangles;this.metrics.calls=(glass?this.metrics.calls:0)+calls}
  gl.bindVertexArray(null)
 }
 shadow(eye,p){
  const gl=this.gl,s=this.sun;
  const right=normal3([s[2],0,-s[0]]),up=cross3(s,right);
  const origin=[eye[0],eye[1]*.56,13.2];
  this.shadowMatrix=matrixView(origin,right,up,s.map(q=>-q),48,37,0,78,false);
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.mapFB);
  gl.viewport(0,0,this.ssize,this.ssize);
  gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(this.depth.p);
  gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.41,3.6);
  this.drawScene(this.depth,this.shadowMatrix,eye,true,p);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  this.shadowPos=eye;this.dirtyShadow=false
 }
 render(p,time){
  const gl=this.gl;
  if(gl.isContextLost())return;
  const eye=[p.x,p.y,p.z+1.567],a=this.surface,b=this.post;
  const [r,u,f]=vectors(p.yaw,p.pitch);
  const near=.077,far=409;
  const matrix=matrixView(eye,r,u,f,this.tx,this.ty,near,far);
  this.eye=eye;this.basis=[r,u,f];
  gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
  gl.depthMask(true);gl.depthFunc(gl.LESS);
  if(!this.shadowPos||(eye[2]>10&&(this.dirtyShadow||Math.hypot(eye[0]-this.shadowPos[0],eye[1]-this.shadowPos[1])>6.3)))this.shadow(eye,p);
  this.lightList(eye);
  gl.bindFramebuffer(gl.FRAMEBUFFER,this.frame);gl.viewport(0,0,this.w,this.h);
  gl.clearColor(.75,.847,.901,1.);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.useProgram(a.p);
  gl.uniform3fv(a.uSun,this.sun);gl.uniform3fv(a.uEye,eye);
  gl.uniform3fv(a.uBulbs,this.lampValues);
  gl.uniformMatrix4fv(a.uShadow,false,this.shadowMatrix);
  gl.uniform1f(a.uTexel,1/this.ssize);
  this.bindTexture(2,this.map);gl.uniform1i(a.uMap,2);
  this.drawScene(a,matrix,eye,false,p);
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
  this.drawScene(a,matrix,eye,false,p,true);
  gl.depthMask(true);gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.DEPTH_TEST);
  this.bindTexture(0,this.tex);this.bindTexture(1,this.zbuffer);
  if(this.ao){
    const q=this.ambient;gl.useProgram(q.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.occlusion);gl.viewport(0,0,this.aw,this.ah);
    gl.uniform1i(q.uDepth,1);gl.uniform1i(q.uSamples,this.ao);
    gl.uniform2f(q.uPixel,1/this.w,1/this.h);
    gl.uniform2f(q.uTangent,this.tx,this.ty);gl.uniform2f(q.uLinear,far/(far-near),far*near/(far-near));
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.w,this.h)
  }
  gl.useProgram(b.p);
  this.bindTexture(3,this.aoMap);gl.uniform1i(b.uContact,3);
  gl.uniform1i(b.uColor,0);gl.uniform1i(b.uDepth,1);
  gl.uniform1i(b.uSamples,this.ao);gl.uniform1f(b.uTime,time);
  gl.uniform2f(b.uPixel,1/this.w,1/this.h);
  gl.uniform2f(b.uTangent,this.tx,this.ty);
  gl.uniform2f(b.uLinear,far/(far-near),far*near/(far-near));
  gl.uniform3fv(b.uRight,r);gl.uniform3fv(b.uUp,u);gl.uniform3fv(b.uForward,f);
  gl.uniform3fv(b.uEye,eye);gl.uniform3fv(b.uSun,this.sun);
  gl.bindVertexArray(this.quadVAO);
  gl.drawArrays(gl.TRIANGLES,0,3);gl.bindVertexArray(null);
  this.metrics.frames++;
 }
 project(x,y,z){
  if(!this.eye)return;
  const q=[x-this.eye[0],y-this.eye[1],z-this.eye[2]],f=dot3(q,this.basis[2]);
  if(f<.1)return;
  const vx=dot3(q,this.basis[0])/(f*this.tx),vy=dot3(q,this.basis[1])/(f*this.ty);
  if(Math.abs(vx)>.94||Math.abs(vy)>.95)return;
  return [(vx+1)*.5*this.width,(1-vy)*.5*this.height,f]
 }
}
;
'use strict';
const here=new URL(location.href);
const offline=document.body.hasAttribute('data-packed');
const activeWing=here.searchParams.get('wing')==='1944'?'1944':'Upgraded';
const library=JSON.parse(document.getElementById('sailing').textContent);
const bundle=library.wings[activeWing];
const resolveKey=k=>bundle[k]||library.assets[k];
async function fetchAsset(id){
 const [file]=resolveKey(id);
 if(offline){
  const el=document.getElementById('file-'+file);
  if(!el)throw Error('離線檔唔完整，請重新解壓。');
  const data=el.textContent.trim();
  if(Uint8Array.fromBase64)return new Response(Uint8Array.fromBase64(data));
  const bytes=atob(data),v=new Uint8Array(bytes.length);
  for(let i=0;i<v.length;i++)v[i]=bytes.charCodeAt(i);
  return new Response(v)
 }
 const response=await fetch(file);
 if(!response.ok||!response.body)throw Error('讀唔到艦體資料，請檢查連線。');
 return response
}
async function loadPlan(){
 const res=await fetchAsset('nav');
 const raw=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const data=new ShipPlan(new Uint8Array(raw));
 if(data.cfg.wing!==activeWing)throw Error('機隊同通行圖唔一致。');
 return data
}
class Loading{
 constructor(renderer,plan,update=()=>{}){
  this.r=renderer;this.plan=plan;
  this.update=update;this.jobs=new Map();this.lock=new Set();this.desired=new Set();
  this.retry=new Map();this.fault=false;this.last='';
  this.tally=new Map();
 }
 async read(key){
  if(this.r.groups.has(key))return;
  if(this.jobs.has(key))return this.jobs.get(key);
  const ready=(async()=>{
    for(let i=0;i<3;i++){
     try{
      this.tally.set(key,0);
      const air=typeof key==='string';
      const [response,lod]=await Promise.all([fetchAsset(key),air?fetchAsset('l'+key[1]).then(resp=>TaihoMesh.open(resp)):null]);
      const packet=await TaihoMesh.open(response,null,n=>{
        this.tally.set(key,Math.min(n,resolveKey(key)[1]));
        this.update()
      });
      await this.r.ingest(key,packet,air,lod);
      this.tally.set(key,resolveKey(key)[1]);
      this.update();
      return
     }catch(e){
      if(i===2||offline||this.r.gl.isContextLost())throw e;
      await new Promise(r=>setTimeout(r,350*(i+1)))
     }
    }
  })();
  this.jobs.set(key,ready);
  try{return await ready}finally{this.jobs.delete(key)}
 }
 progress(){
  let done=0,total=0;
  for(const k of this.lock){
   const size=resolveKey(k)[1];total+=size;
   done+=this.r.groups.has(k)?size:(this.tally.get(k)||0)*.89
  }
  return [done,total]
 }
 needs(p){
  const mandatory=new Set([0,42]),near=new Set(),facing=new Set();
  const add=(d,x,list,margin)=>{
   const area=d>=9?40:d>=7?30:d>=5?20:10;
   list.add(area);
   if(area===40){list.add(41);list.add('p9');return}
   if(area>=20)list.add(area===30?'p7':'p5');
   if(x+margin< -144||x-margin>=144)return;
   const j=clamp(Math.floor((x+144-margin)/36),0,7);
   const k=clamp(Math.floor((x+144+margin)/36),0,7);
   for(let i=j;i<=k;i++)list.add(area+1+i)
  };
  add(p.d,p.x,mandatory,10);
  add(p.d,p.x,near,27);
  if(p.d>=9){mandatory.add(30);near.add(40)}
  if(p.d===8||(p.d===7&&(p.x< -99||Math.abs(p.y)>10.12))){
    mandatory.add(40);mandatory.add(41);near.add('p9')
  }
  // Cross-storey lines of sight also exist far from any stair. Start streaming
  // the opposite hangar before reaching the shaft, independent of look angle.
  if(p.d===5||p.d===7){
    for(const well of LIFT_PORTALS){
      const distance=liftDistance(p,well);
      const other=p.d===7?5:7;
      if(distance<24)add(other,well.x,mandatory,13);
      else if(distance<38)add(other,well.x,near,13)
    }
  }
  const levels=p.stair?[p.stair.lo,p.stair.hi]:[p.d];
  for(const d of levels){
    for(const s of this.plan.layers[d].stairs){
     const dist=Math.hypot(p.x-.5*(s.left+s.right),p.y-s.y);
     if(dist>15)continue;
     const other=d===s.hi?s.lo:s.hi;
     if(dist<3.6||s===p.stair)add(other,p.x,mandatory,10);
     add(other,p.x,facing,19)
    }
  }
  if(p.stair)for(const d of levels)add(d,p.x,mandatory,10);
  this.lock=mandatory;
  this.desired=new Set([...mandatory,...near,...facing])
 }
 ready(){
   for(const k of this.lock)if(!this.r.groups.has(k))return false;
   return true
 }
 async start(p){
   this.needs(p);const q=Array.from(this.lock);
   const cycle=async()=>{while(q.length)await this.read(q.shift())};
   await Promise.all([cycle(),cycle(),cycle()]);
   this.prune()
 }
 tick(p,fail){
   const loc=[p.d,Math.floor(p.x*2),Math.floor(p.y*2),p.stair?.id].join('/');
   if(loc!==this.last){
    this.last=loc;this.needs(p);
    this.prune()
   }
   if(this.fault)return false;
   for(const k of this.desired){
    if(this.jobs.size>=2)break;
    if(!this.r.groups.has(k)&&!this.jobs.has(k)){
     this.read(k).then(()=>this.prune()).catch(e=>{this.fault=true;fail(e)})
    }
   }
   return this.ready()
 }
 prune(){
  // Drop only unneeded GPU buffers. Browser HTTP cache retains the compressed tiles.
  const r=this.r,limit=(r.portable?171:252)*1024*1024;
  for(const k of r.groups.keys()){
   if(r.bufferBytes<=limit)break;
   if(!this.desired.has(k))r.drop(k)
  }
 }
}
;
'use strict';
const $=id=>document.getElementById(id);
const icon=id=>'<svg class="ic" aria-hidden="true"><use href="#ic-'+id+'"/></svg>';
function pixelCanvas(canvas){
 const ratio=Math.min(devicePixelRatio||1,2);
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return null;
 const cw=Math.round(w*ratio),ch=Math.round(h*ratio);
 if(canvas.width!==cw)canvas.width=cw;
 if(canvas.height!==ch)canvas.height=ch;
 const g=canvas.getContext('2d');
 g.setTransform(cw/w,0,0,ch/h,0,0);g.clearRect(0,0,w,h);
 return [g,w,h]
}
const setText=(id,t)=>{const el=$(id);if(el.textContent!==t)el.textContent=t};
function toast(t,ms=2350){
 const el=$('notice');clearTimeout(toast.job);
 el.hidden=!t;el.textContent=t;
 if(t&&ms)toast.job=setTimeout(()=>el.hidden=true,ms)
}
function stageName(dest){return dest.spot?dest.title:dest.id+'　'+dest.title}
class Instruments{
 constructor(p,r,guide){
  this.p=p;this.r=r;this.guide=guide;this.plan=p.plan;
  this.patch=document.createElement('canvas');
  this.patch.width=this.patch.height=704;
  this.lastTurn=null;this.savedArea='';this.lastInfo='';
  this.navStart=0;
 }
 drawCompass(){
   const p=this.p,result=pixelCanvas($('bearing'));if(!result)return;
   const [g,w,h]=result,mid=w/2;
   const bearing=-p.yaw*180/Math.PI;
   const unit=w<125?1.34:w<200?1.84:2.54;
   g.shadowColor='#051d2f';g.shadowBlur=3.5;
   g.fillStyle='#fffdf3';g.textAlign='center';g.textBaseline='middle';
   g.font='bold '+(w<135?12:13)+'px "Microsoft JhengHei",sans-serif';
   const dir=['艦艏','右舷','艦艉','左舷'];
   for(let t=Math.floor(bearing/5)*5-75;t<bearing+77;t+=5){
     const x=mid+(t-bearing)*unit;if(x<0||x>w)continue;
     g.globalAlpha=clamp((mid-Math.abs(mid-x))*.043,0,1);
     const tick=t%30===0?9:t%15===0?6:3;
     g.fillRect(Math.round(x)-.5,27-tick,1.25,tick);
     if(t%90===0)g.fillText(dir[((t/90)%4+4)%4],x,41);
     else if(t%30===0&&w>145){
       g.save();g.font='12px Georgia,serif';g.fillText(((t%360+360)%360)+'°',x,40);g.restore()
     }
   }
   g.globalAlpha=1;g.fillStyle='#ffdb99';g.beginPath();
   g.moveTo(mid,16);g.lineTo(mid-5,8);g.lineTo(mid+5,8);g.closePath();g.fill()
 }
 mapRaster(d,x,y){
   const i=gx(x),j=gy(y),N=this.patch.width;
   if(this.patchDeck===d&&Math.abs(this.cx-i)<78&&Math.abs(this.cy-j)<78)return;
   this.patchDeck=d;this.cx=i;this.cy=j;
   const g=this.patch.getContext('2d'),im=g.createImageData(N,N),out=new Uint32Array(im.data.buffer);
   const layer=this.plan.layers[d];
   for(let v=0;v<N;v++){
    const y=j+(N>>1)-v-1;
    if(y<layer.b||y>=layer.b+layer.h)continue;
    const start=(y-layer.b)*layer.w+i-(N>>1)-layer.l;
    const left=Math.max(0,(N>>1)+layer.l-i),right=Math.min(N,(N>>1)+layer.l+layer.w-i);
    for(let u=left;u<right;u++){
      const k=layer.raw[start+u];
      out[v*N+u]=(k&24)?0xff385764:(k&32)?0xff9ab8b9:(k&2)?0xff799293:(k&4)?0xff435a36:(k&1)?0xff3a4e34:0
    }
   }
   g.putImageData(im,0,0)
 }
 chart(){
  const setup=pixelCanvas($('chart'));if(!setup)return;
  const [g,w,h]=setup,p=this.p,d=p.d;
  const scale=w/(d>=10?11.6:d===9?22:17),s=scale/S;
  const cy=h*.555,cx=w*.5;
  this.mapRaster(d,p.x,p.y);
  g.fillStyle='#102935';g.fillRect(0,0,w,h);
  g.save();
  g.translate(cx,cy);
  g.rotate(p.yaw-Math.PI/2);
  const shiftX=(this.cx-(p.x-X)*S)*s,shiftY=((p.y-Y)*S-this.cy)*s;
  g.globalAlpha=.96;
  g.drawImage(this.patch,shiftX-this.patch.width*s/2,shiftY-this.patch.height*s/2,this.patch.width*s,this.patch.height*s);
  g.globalAlpha=1;
  g.lineWidth=.55;g.strokeStyle='#ecf4ec22';g.beginPath();
  const u0=Math.floor(p.x/5)*5,v0=Math.floor(p.y/5)*5;
  for(let t=-3;t<=3;t++){
   const a=(u0+5*t-p.x)*scale,b=(p.y-v0-5*t)*scale;
   g.moveTo(a,-w);g.lineTo(a,w);g.moveTo(-w,b);g.lineTo(w,b)
  }
  g.stroke();
  const screen=q=>[(q.x-p.x)*scale,(p.y-q.y)*scale];
  const layer=this.plan.layers[d];
  for(const t of layer.stairs){
   if(Math.abs(t.x0-p.x)>16||Math.abs(t.y-p.y)>15)continue;
   const x=(t.x0-p.x)*scale,y=(p.y-t.y)*scale,l=(t.x1-t.x0)*scale;
   g.fillStyle='#122938';g.strokeStyle='#f2c47b';g.lineWidth=1.1;
   const height=Math.max(7.8,.94*scale);
   g.fillRect(x,y-height/2,l,height);
   g.strokeRect(x,y-height/2,l,height);
   g.beginPath();
   for(let k=1;k<6;k++){g.moveTo(x+k*l/6,y-height*.45);g.lineTo(x+k*l/6,y+height*.45)}
   g.stroke();
   const end=d===t.leftDeck?x-2:x+l+2;
   g.lineWidth=2;g.strokeStyle='#fff3bb';g.beginPath();g.moveTo(end,y-height*.46);g.lineTo(end,y+height*.46);g.stroke()
  }
  for(const [,x,y,axis,width]of layer.doors){
    if(Math.abs(x-p.x)>16||Math.abs(y-p.y)>15)continue;
    const [u,v]=screen({x,y});
    g.fillStyle='#65d9be';
    const a=axis==='x'?2:width*scale,b=axis==='x'?width*scale:2;
    g.fillRect(u-a/2,v-b/2,a,b)
  }
  if(this.guide.target){
    let last;
    g.beginPath();g.moveTo(0,0);
    for(const q of this.guide.path.slice(1)){
     g.lineTo(...screen(q));last=q;if(q.d!==p.d||q.ramp)break
    }
    g.lineCap='round';g.lineJoin='round';g.lineWidth=5;g.strokeStyle='#06203099';g.stroke();
    g.lineWidth=2.3;g.strokeStyle='#ffcd80';g.stroke();
    if(last){
     g.beginPath();g.arc(...screen(last),4,0,Math.PI*2);g.fillStyle='#ffcb7a';g.fill();
     g.lineWidth=1.4;g.strokeStyle='#fff7df';g.stroke()
    }
  }
  g.restore();
  const gradient=g.createRadialGradient(cx,cy,3,cx,cy,h*.46);
  gradient.addColorStop(0,'#e5ecdf52');gradient.addColorStop(1,'#e5ecdf00');
  g.fillStyle=gradient;g.beginPath();g.moveTo(cx,cy);
  const f=Math.atan(this.r.tx);
  g.arc(cx,cy,h*.46,-Math.PI/2-f,-Math.PI/2+f);g.closePath();g.fill();
  g.lineJoin='round';g.strokeStyle='#102634';g.lineWidth=2.5;
  g.beginPath();g.moveTo(cx,cy-10);g.lineTo(cx+6.7,cy+7);g.lineTo(cx,cy+4);g.lineTo(cx-6.7,cy+7);g.closePath();
  g.stroke();g.fillStyle='#fff5d7';g.fill()
 }
 breadcrumbs(){
  const path=this.guide.path,plan=this.plan,p=this.p,r=this.r;
  const data=pixelCanvas($('trail'));
  if(!data||!this.guide.target||this.guide.arrived||!r.eye||path.length<2)return;
  const [g,w,h]=data;
  let done=0,next=.97;
  if(p.stair)return;
  for(let k=1;k<path.length&&done<8;k++){
    const b=path[k],a=path[k-1],dist=travel(a,b);
    if(b.ramp||b.d!==p.d)break;
    if(dist<.0001)continue;
    const dx=(b.x-a.x)/dist,dy=(b.y-a.y)/dist;
    while(next<done+dist&&next<8.2){
      let j=next-done;next+=1.28;
      const x=a.x+dx*j,y=a.y+dy*j,z=plan.floor(p.d,x,y)+.19;
      if(k>1&&!this.guide.graph.line(p,{x,y,d:p.d}))return;
      const screen=(long,side)=>r.project(x+long*dx-side*dy,y+long*dy+side*dx,z);
      const triangle=[screen(-.09,.14),screen(.135,0),screen(-.09,-.14)];
      if(triangle.some(q=>!q||q[1]>h*.902))continue;
      const point=triangle[1];
      g.beginPath();g.lineJoin='round';g.lineCap='round';
      triangle.forEach(([u,v],i)=>{if(i===0)g.moveTo(u,v);else g.lineTo(u,v)});
      g.lineWidth=clamp(h*.032/point[2],2,7);g.strokeStyle='#101e288a';g.stroke();
      g.lineWidth=Math.max(1.6,g.lineWidth*.61);g.strokeStyle='#ffdd93';g.stroke()
    }
    done+=dist
  }
  const q=path[1],angle=wrap(Math.atan2(q.y-p.y,q.x-p.x)-p.yaw);
  if(Math.abs(angle)>Math.atan(r.tx)*.97){
   const x=angle>0?35:w-35,y=h*.56;
   g.save();g.translate(x,y);g.rotate(-angle);
   g.fillStyle='#102a37ca';g.beginPath();g.arc(0,0,18,0,Math.PI*2);g.fill();
   g.fillStyle='#ffda96';g.beginPath();g.moveTo(0,-11);g.lineTo(-7,8);g.lineTo(0,4);g.lineTo(7,8);g.closePath();g.fill();g.restore()
  }
 }
 portal(){
  const p=this.p,guide=this.guide;
  let msg='',type='steps';
  if(p.stair){
   const s=p.stair;
   msg=s.name+'　D'+s.lo+' ↔ D'+s.hi
  }else{
   let distance=4.3;
   const layer=this.plan.layers[p.d];
   for(const s of layer.stairs){
    const up=s.lo===p.d;
    const x=px(p.d===s.leftDeck?s.a-1:s.bline),y=s.mid;
    const l=Math.hypot(x-p.x,y-p.y);
    // At the lip point to the actual flight, not the cell under the visitor.
    // Otherwise a landing behind the viewer can obscure the view ahead.
    const aim=lerp(x,(s.x0+s.x1)*.5,sat(1-l/1.25));
    const turn=Math.abs(wrap(Math.atan2(y-p.y,aim-p.x)-p.yaw));
    if(l>distance||turn>1.05)continue;
    if(l>1&&guide.graph&&!guide.graph.line(p,{d:p.d,x,y}))continue;
    msg=s.name+'　'+(up?'上 D'+s.hi:'落 D'+s.lo);
    distance=l
   }
   if(!msg){
     for(const [,x,y,axis,width,name] of layer.doors){
      const l=Math.hypot(x-p.x,y-p.y);
      if(l>2.08||l>distance||Math.abs(wrap(Math.atan2(y-p.y,x-p.x)-p.yaw))>.67)continue;
      msg=name;distance=l;type='go'
     }
   }
  }
  if(this.lastInfo!==msg){
   this.lastInfo=msg;$('tooltip').hidden=!msg;
   $('tooltip').replaceChildren();
   if(msg){$('tooltip').innerHTML=icon(type);$('tooltip').append(document.createTextNode(msg))}
  }
 }
 update(force=false){
  if($('hud').hidden)return;
  const p=this.p,t=this.guide.target;
  this.drawCompass();this.chart();this.portal();
  this.breadcrumbs();
  setText('deck','D'+p.d);
  setText('level',this.plan.cfg.levels[p.d]);
  const name=this.plan.locate(p);
  setText('location',name===this.plan.cfg.levels[p.d]?'艦島　／　右舷':name);
  $('routeCard').hidden=!t;
  $('follow').hidden=!t||this.guide.arrived;
  if(!t)return;
  const reached=this.guide.arrived;
  setText('routeTitle',stageName(t));
  const gate=this.guide.path.find(q=>q.ramp);
  const dist=this.guide.length;
  const m=dist>10?Math.round(dist):dist.toFixed(1);
  const desc=gate?(gate.d>gate.ramp.lo?'上 D':'落 D')+gate.d+'　'+gate.ramp.name:'D'+t.d+'　'+this.plan.cfg.levels[t.d];
  setText('routeNote',reached?'已到達　·　D'+t.d:m+' m　·　'+desc);
  $('routeIcon').setAttribute('href',reached?'#ic-check':gate?'#ic-steps':'#ic-route');
  $('travelled').style.width=(reached?100:Math.round(100*sat(1-dist/Math.max(this.navStart,.01))))+'%';
  $('follow').classList.toggle('on',this.guide.held);
  setText('followText',this.guide.held?'放手停低':'按住帶路')
 }
}
;
'use strict';
const wingNames={Upgraded:'假想升級','1944':'1944 對照'};
const mobile=matchMedia('(pointer:coarse)').matches;
function playURL(wing){
 const q=new URL(here.href);
 q.searchParams.set('wing',wing==='1944'?'1944':'upgraded');
 q.searchParams.delete('to');q.hash='';return q.href
}
function trouble(error){
 console.error(error);
 $('loading').hidden=false;$('hud').hidden=true;
 setText('status',/^[\u3000-\u9fff]/.test(error?.message||'')?error.message:'未能載入行艦畫面，請重新載入，或者試用支援 WebGL 2 嘅瀏覽器。');
 setText('percent','');$('errorOptions').hidden=false;
 $('loading').querySelector('.track').hidden=true
}
function setting(key,value){
 try{
   if(value!==undefined)localStorage.setItem('taiho-walk-'+key,String(value));
   return localStorage.getItem('taiho-walk-'+key)
 }catch{return null}
}
class Cruise{
 constructor(r,plan,loader){
  this.r=r;this.plan=plan;this.loader=loader;
  this.v=r.canvas;
  this.p=new Walker(plan);
  this.guide=new Guide(plan,this.p);
  this.ui=new Instruments(this.p,r,this.guide);
  this.pressed=new Set();this.drag=null;this.stick=null;this.axes=[0,0];
  this.rate=clamp(Number(setting('look'))||100,25,200);
  this.changed=true;this.force=true;this.last=0;this.lastMap=0;this.lastFrame=0;
  this.started=0;this.helpUntil=0;this.paused=false;this.problem=false;
  this.fence=null;this.raf=0;
  this.area='featured';this.travelMark=-1;this.waiting=false;
  this.bind();this.configure();
  this.frame=t=>this.animate(t);
 }
 configure(){
  const plan=this.plan;
  for(let d=13;d>=1;d--){
    const item=new Option('D'+d+'　'+plan.cfg.levels[d],String(d));
    $('layer').add(item)
  }
  setText('wingLabel',wingNames[activeWing]);
  $('wings').title=wingNames[activeWing]+'　·　切換機隊';
  const edition=setting('quality');
  this.setQuality(['fast','auto','fine'].includes(edition)?edition:'auto',false);
  $('rate').value=this.rate;setText('rateValue',this.rate+'%');
  const a=$('ifWing'),h=$('histWing');
  a.href=playURL('Upgraded');h.href=playURL('1944');
  const current=activeWing==='1944'?h:a;
  current.setAttribute('aria-current','true');
  current.onclick=e=>{e.preventDefault();$('fleet').close()};
  const to=$('toAtlas');
  const url=new URL(to.href);
  url.searchParams.set('wing',activeWing==='1944'?'1944':'upgraded');
  to.href=url.href
  if(!document.fullscreenEnabled)$('full').hidden=true;
  if(!this.v.requestPointerLock||mobile)$('lock').hidden=true;
  if(mobile)$('hideTools').hidden=true;
  for(const dialog of document.querySelectorAll('dialog')){
    dialog.querySelector('.close').onclick=()=>dialog.close();
    dialog.addEventListener('click',e=>{
       const b=dialog.getBoundingClientRect();
       if(e.target===dialog&&(e.clientX<b.x||e.clientX>b.right||e.clientY<b.y||e.clientY>b.bottom))dialog.close()
    });
    dialog.addEventListener('close',()=>{
     this.paused=false;this.last=0;this.force=true;this.changed=true;this.v.focus({preventScroll:true})
    })
  }
 }
 setQuality(value,persist=true){
  this.r.quality(value);
  for(const it of document.querySelectorAll('[data-quality]'))it.setAttribute('aria-pressed',String(it.dataset.quality===value));
  if(persist)setting('quality',value);
  this.force=this.changed=true
 }
 show(id){
  if(this.paused||this.problem)return;
  this.stop();this.paused=true;
  if(document.pointerLockElement)document.exitPointerLock();
  if(id==='places'){
    $('term').value='';this.area='featured';this.results();
    $('clearRoute').hidden=!this.guide.target
  }
  const dlg=$(id);dlg.showModal();
  if(id==='places'&&!mobile)$('term').focus({preventScroll:true})
 }
 results(){
  const norm=s=>s.toLowerCase().replace(/\s+/g,'').replace(/昇降/g,'升降').replace(/炮/g,'砲').replace(/艦尾/g,'艦艉').replace(/機槍/g,'機銃').replace(/舷側/g,'側舷').replace(/公分/g,'厘米');
  const plan=this.plan,query=norm($('term').value);
  const area=this.area;
  const match=dest=>{
    if(!query)return true;
    const code=dest.id;
    // A search for the gun itself shouldn't list every space on D8.
    const deck=dest.d===8&&query.includes('高角砲')&&!query.includes('甲板')?'':plan.cfg.levels[dest.d];
    const label=norm('D'+dest.d+deck+' '+code+' '+dest.title+dest.side+(dest.outside?.[1]||''));
    return label.includes(query)||(/^\d{1,3}$/.test(query)&&code===query.padStart(3,'0'))
  };
  const defaultIds=['compass','up','low','starboard-walk','port-walk','stern-battery','view-ha-01','ha-01','aa-01','boats','roof','helm','fore-lift','aft-lift','fore-pit','aft-pit','016','025','015','park','island','starboard','port','deck','bow','stern','nav','gallery','lower-mid','workshops','first','second','lowest'];
  let list;
  if(area==='featured'&&!query){
   list=defaultIds.map(id=>plan.targets.find(q=>q.id===id)).filter(Boolean)
  }else{
   const d=area==='here'?this.p.d:Number(area);
   list=plan.targets.filter(q=>(area!=='outboard'||q.outside)&&(!d||q.d===d)&&match(q));
   if(/^\d{1,3}$/.test(query))list.sort((a,b)=>Number(b.id===query.padStart(3,'0'))-Number(a.id===query.padStart(3,'0')))
  }
  $('featured').setAttribute('aria-pressed',String(area==='featured'&&!query));
  $('outboard').setAttribute('aria-pressed',String(area==='outboard'));
  $('thisDeck').setAttribute('aria-pressed',String(area==='here'));
  $('layer').value=Number(area)?area:'all';
  $('layer').classList.toggle('chosen',!!Number(area)||area==='all');
  const root=$('results');
  root.replaceChildren();
  const frag=document.createDocumentFragment();
  for(const dest of list){
    const item=document.createElement('button');
    item.dataset.destination=dest.id;
    item.classList.toggle('selected',dest.id===this.guide.target?.id);
    item.innerHTML='<b></b><div><span></span><small></small></div>'+icon(dest.id===this.guide.target?.id?'check':'next');
    item.querySelector('b').textContent='D'+dest.d;
    item.querySelector('span').textContent=stageName(dest);
    const current=dest.d===this.p.d&&travel(dest,this.p)<.47;
    const info=[plan.cfg.levels[dest.d],dest.side,dest.id==='157'||dest.id==='158'?'櫃前通道':'',current?'目前位置':''].filter(Boolean);
    item.querySelector('small').textContent=info.join('　·　');
    frag.appendChild(item)
  }
  if(!list.length){
    const note=document.createElement('p');
    note.textContent='搵唔到相符嘅地點。可以試下輸入艙號，或者揀全部甲板。';
    frag.appendChild(note)
  }
  root.appendChild(frag);root.scrollTop=0;
  setText('resultCount',list.length+' 個地點')
 }
 choose(dest){
  this.stop();
  this.guide.select(dest);
  this.travelMark=this.p.distance;this.hintOff();
  this.ui.navStart=this.guide.length;
  this.force=true;this.changed=true;
  if($('places').open)$('places').close();
  if(dest&&!this.guide.arrived)toast(mobile?'按住「帶路」就會沿路行':'撳住 F 沿路行，放手就停',2650)
 }
 toggleHud(){
  if($('settings').open)$('settings').close();
  $('hud').hidden=!$('hud').hidden;
  $('showTools').hidden=!$('hud').hidden;
  $('trail').hidden=$('hud').hidden;
  this.hintOff();this.changed=this.force=true
 }
 hintOff(){
   $('keys').classList.add('fade');
   clearTimeout(this.helpUntil)
 }
 turn(x,y){
  if(this.paused||this.problem||this.guide.held||!x&&!y)return;
  const speed=this.rate*.01*(this.drag?.touch ? .0053 : .00335);
  this.p.look(-speed*x,-speed*y);
  this.changed=true;this.hintOff()
 }
 follow(value){
   if(value&&(!this.guide.target||this.guide.arrived||this.paused))return;
   if(value){
    this.guide.replan();
    this.pressed.clear();
    this.stopStick();
    clearTimeout(toast.job);$('notice').hidden=true;
   }
   this.guide.held=value;this.force=true
 }
 stopStick(){
   this.stick=null;this.axes=[0,0];
   $('stick').classList.remove('active');
   $('stick').querySelector('i').style.transform=''
 }
 stop(){
   this.pressed.clear();this.drag=null;this.stopStick();
   this.v.classList.remove('panning');
   this.follow(false);this.last=0
 }
 bind(){
   const v=this.v,stick=$('stick');
   $('radar').onclick=$('target').onclick=()=>this.show('places');
   $('wings').onclick=()=>this.show('fleet');
   $('help').onclick=()=>this.show('settings');
   $('endRoute').onclick=$('clearRoute').onclick=()=>this.choose(null);
   $('hideTools').onclick=$('showTools').onclick=()=>this.toggleHud();
   $('featured').onclick=()=>{this.area='featured';$('term').value='';this.results()};
   $('outboard').onclick=()=>{this.area='outboard';$('term').value='';this.results()};
   $('thisDeck').onclick=()=>{this.area='here';$('term').value='';this.results()};
   $('layer').onchange=()=>{this.area=$('layer').value;this.results()};
   $('term').oninput=()=>{if(this.area==='featured'&&$('term').value)this.area='all';this.results()};
   $('term').onkeydown=e=>{
    if(e.key==='Enter'){$('results').querySelector('button')?.click();e.preventDefault()}
   };
   $('results').onclick=e=>{
    const b=e.target.closest('button[data-destination]');
    if(b)this.choose(this.plan.targets.find(q=>q.id===b.dataset.destination))
   };
   $('rate').oninput=()=>{
    this.rate=Number($('rate').value);setting('look',this.rate);
    setText('rateValue',this.rate+'%')
   };
   $('quality').onclick=e=>{if(e.target.dataset.quality)this.setQuality(e.target.dataset.quality)};
   $('full').onclick=async()=>{
    try{
     if(document.fullscreenElement)await document.exitFullscreen();
     else await document.documentElement.requestFullscreen()
    }catch{toast('呢個瀏覽器暫時開唔到全螢幕')}
   };
   document.addEventListener('fullscreenchange',()=>{
    $('full').querySelector('use').setAttribute('href',document.fullscreenElement?'#ic-restore':'#ic-full');
    $('full').setAttribute('aria-label',document.fullscreenElement?'離開全螢幕':'全螢幕');
    this.resize()
   });
   $('lock').onclick=async()=>{
    try{
     if(document.pointerLockElement)document.exitPointerLock();
     else await v.requestPointerLock()
    }catch{toast('可以按住畫面拖動環視')}
   };
   document.addEventListener('pointerlockchange',()=>{
    const active=document.pointerLockElement===v;
    this.stop();$('lock').classList.toggle('on',active);
    if(active)toast('滑鼠環視　·　Esc 釋放')
   });
   document.addEventListener('pointerlockerror',()=>toast('可以按住畫面拖動環視'));
   document.addEventListener('mousemove',e=>{if(document.pointerLockElement===v)this.turn(e.movementX,e.movementY)});
   const lookStart=e=>{
    if(this.paused||this.drag||document.pointerLockElement||e.pointerType==='mouse'&&e.button!==0)return;
    e.preventDefault();
    v.focus({preventScroll:true});
    this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType!=='mouse'};
    v.setPointerCapture(e.pointerId);v.classList.add('panning')
   };
   v.addEventListener('pointerdown',lookStart);
   v.addEventListener('pointermove',e=>{
     const d=this.drag;
     if(!d||d.id!==e.pointerId||document.pointerLockElement)return;
     this.turn(e.clientX-d.x,e.clientY-d.y);d.x=e.clientX;d.y=e.clientY
   });
   const stopLook=e=>{if(e.pointerId===this.drag?.id){this.drag=null;v.classList.remove('panning')}};
   for(const type of ['pointerup','pointercancel','lostpointercapture'])v.addEventListener(type,stopLook);
   v.addEventListener('contextmenu',e=>e.preventDefault());
   const axes=e=>{
     if(e.pointerId!==this.stick)return;
     const box=stick.getBoundingClientRect();
     const dx=e.clientX-box.left-box.width*.5,dy=e.clientY-box.top-box.height*.5;
     const length=Math.max(.001,Math.hypot(dx,dy)),radius=box.width*.342;
     const amount=clamp((length/radius-.115)/.885,0,1);
     this.axes=[amount*dx/length,-amount*dy/length];
     const q=Math.min(1,radius/length);
     stick.querySelector('i').style.transform='translate(calc(-50% + '+(q*dx)+'px),calc(-50% + '+(q*dy)+'px))'
   };
   stick.addEventListener('pointerdown',e=>{
     e.preventDefault();this.follow(false);this.stick=e.pointerId;
     stick.setPointerCapture(e.pointerId);stick.classList.add('active');this.hintOff();axes(e)
   });
   stick.addEventListener('pointermove',axes);
   for(const name of ['lostpointercapture','pointerup','pointercancel'])stick.addEventListener(name,e=>{if(e.pointerId===this.stick)this.stopStick()});
   const button=$('follow');
   button.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();button.setPointerCapture(e.pointerId);this.follow(true)
   });
   for(const name of ['lostpointercapture','pointerup','pointercancel'])button.addEventListener(name,()=>this.follow(false));
   button.addEventListener('contextmenu',e=>e.preventDefault());
   window.addEventListener('keydown',e=>{
    if(this.paused||this.problem||e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return;
    const key=e.code;
    if(key==='KeyM'){if(!e.repeat)this.show('places');return}
    if(key==='KeyH'){if(!e.repeat)this.toggleHud();return}
    if(key==='KeyF'||(e.target===button&&key==='Space')){
     e.preventDefault();if(!e.repeat)this.follow(true);return
    }
    if(key==='Escape'){this.stop();return}
    if(!['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','KeyQ','KeyE'].includes(key))return;
    e.preventDefault();this.follow(false);this.hintOff();this.pressed.add(key)
   });
   window.addEventListener('keyup',e=>{
    this.pressed.delete(e.code);
    if(e.code==='KeyF'||e.code==='Space')this.follow(false)
   });
   window.addEventListener('resize',()=>this.resize());
   window.addEventListener('blur',()=>this.stop());
   document.addEventListener('visibilitychange',()=>{this.stop();this.force=this.changed=true});
   v.addEventListener('webglcontextlost',e=>{e.preventDefault();this.fail(new Error('圖像裝置中斷，請重新載入。'))});
   window.addEventListener('pagehide',()=>this.stop())
 }
 resize(){this.r.resize();this.force=this.changed=true}
 fail(e){
  this.problem=true;this.stop();trouble(e)
 }
 step(dt){
  const p=this.p,d=this.guide,prev=p.distance,angle=p.yaw,was=p.stair,deck=p.d;
  if(d.held){
    const length=d.follow(dt,p.d===9&&!p.stair?3.32:2.23);
    if(length<.000005&&!d.arrived&&!d.path.length){this.follow(false);toast('請行到梯口或者通道再試。')}
  }else{
    const had=x=>this.pressed.has(x);
    const turn=Number(had('ArrowLeft')||had('KeyQ'))-Number(had('ArrowRight')||had('KeyE'));
    p.look(turn*dt*1.75,0);
    let right=Number(had('KeyD'))-Number(had('KeyA'))+this.axes[0];
    let fwd=Number(had('KeyW')||had('ArrowUp'))-Number(had('KeyS')||had('ArrowDown'))+this.axes[1];
    if(fwd||right){
      const normal=Math.max(1,Math.hypot(fwd,right));
      const speed=(had('ShiftLeft')||had('ShiftRight')?3.56:this.stick!==null?2.27:1.76)*p.speedScale()*dt/normal;
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
      p.walk((fwd*c+right*s)*speed,(fwd*s-right*c)*speed);
      if(d.target){
       if(p.distance-this.travelMark>.185||was!==p.stair||deck!==p.d||!d.path.length){
         this.travelMark=p.distance;d.replan()
       }else d.trim()
      }
    }
  }
  if(p.distance!==prev||angle!==p.yaw||was!==p.stair||p.d!==deck)this.changed=true
 }
 animate(now){
  if(this.problem)return;
  this.raf=requestAnimationFrame(this.frame);
  if(this.paused||document.hidden){this.last=0;return}
  const dt=this.last?Math.min(.16,(now-this.last)*.001):.016;
  this.last=now;
  if(!this.loader.tick(this.p,e=>this.fail(e))){
    if(!this.waiting){this.waiting=true;toast('載入下一層甲板…',0)}
  }else{
    if(this.waiting){this.waiting=false;toast('');this.changed=this.force=true}
    this.step(dt)
  }
  const gl=this.r.gl;
  let available=true;
  if(this.fence){
    const result=gl.clientWaitSync(this.fence,0,0);
    if(result===gl.TIMEOUT_EXPIRED)available=false;
    else{gl.deleteSync(this.fence);this.fence=null}
  }
  const waves=this.p.d>=9&&now-this.lastFrame>235&&(this.p.pitch<-.20||Math.abs(this.p.y)>10||this.p.d>=12);
  const redrawn=available&&(waves||this.changed||this.force);
  if(redrawn){
    this.r.render(this.p,now*.001);
    this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
    this.lastFrame=now;this.changed=false
  }
  if(this.force||((redrawn||this.changed)&&now-this.lastMap>33)){
    this.ui.update();this.lastMap=now;this.force=false
  }
 }
 start(){
  this.r.render(this.p,0);
  $('loading').hidden=true;$('hud').hidden=false;
  this.v.focus({preventScroll:true});
  this.ui.update();
  this.helpUntil=setTimeout(()=>this.hintOff(),10500);
  const id=here.searchParams.get('to');
  const place=this.plan.targets.find(q=>q.id===id);
  if(place)this.choose(place);
  this.frame(performance.now())
 }
}
async function launch(){
 $('retry').onclick=()=>location.reload();
 if(!('DecompressionStream'in window))throw Error('請用支援解壓同 WebGL 2 嘅瀏覽器。');
 const r=new Renderer($('view'),library.lamps),plan=await loadPlan();
 setText('status','準備飛行甲板同艦載機');
 let loader=new Loading(r,plan,()=>{
   const [m,total]=loader.progress(),v=Math.round(m/Math.max(1,total)*95);
   $('progress').style.width=(5+v)+'%';
   setText('percent',Math.min(99,5+v)+'%')
 });
 const cruise=new Cruise(r,plan,loader);
 await loader.start(cruise.p);
 setText('status','準備出發');
 setText('percent','100%');
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 cruise.start()
}
launch().catch(trouble);
})();
