const el=id=>document.getElementById(id);
const all=s=>[...document.querySelectorAll(s)];
const room=el("scene"), help=el("state"), cover=el("cover"), strip=el("bar");
const $=s=>document.querySelector(s);
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
function select(kind,value){all("[data-"+kind+"]").forEach(e=>e.setAttribute("aria-pressed",String(e.dataset[kind]===value)))}
function state(name,on){el(name).setAttribute("aria-pressed",String(on))}
function on(name){return el(name).getAttribute("aria-pressed")==="true"}
let play=!reduced;
let recent=0,pose="idle",expression="smile",age=0,poseTime=0,drag=false;
let interactive=false,renderSoon=true,whenMoved=0;
let yaw=0,elev=.021,dist=1.995,aim=.865,slide=0;
let TY=yaw,TE=elev,TD=dist,TA=aim,TS=slide,aspect=1,lastRatio=1;
const orbit=()=>state("spin",false);
const wake=()=>{renderSoon=true};
const photos=el("photos"),film=$(".screen video"),still=$(".screen img");
function shot(id){
  select("shot",id);
  const video=id==="turn";
  film.hidden=!video;
  still.hidden=video;
  if(video){
    if(!film.getAttribute("src"))film.src="app/turn.mp4";
    film.play().catch(()=>{});
  }else{film.pause();still.src="app/"+id+".webp"}
}
all("[data-shot]").forEach(b=>b.onclick=()=>shot(b.dataset.shot));
all("[data-open]").forEach(b=>b.onclick=()=>{
  const box=el(b.dataset.open);
  box.showModal();
  if(box===photos)shot("turn");
});
photos.onclose=()=>{film.pause();wake()};
el("about").onclose=wake;
all("dialog").forEach(box=>box.onclick=e=>{
  if(e.target!==box)return;
  const r=box.getBoundingClientRect();if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)box.close();
});
function tabs(key){
  select("page",key);
  all("#panel section").forEach(s=>s.hidden=s.id!==key)
}
all("[data-page]").forEach(b=>b.onclick=()=>tabs(b.dataset.page));
el("theme").onclick=()=>{state("theme",document.body.classList.toggle("light"));wake()};
function speed(){return +el("tempo").value}
function setSlider(k,value){
  const input=el(k);input.value=value;
  $('output[for="'+k+'"]').textContent=k==="tempo"? +input.value+"×":k==="turn"?input.value+"°":Math.round(+input.value*100)+"%";
  wake();
}
all("input[type=range]").forEach(n=>n.oninput=()=>setSlider(n.id,n.value));
function playing(now){
  play=now;
  $("#playback use").setAttribute("href",now?"#pause":"#play");
  el("playback").setAttribute("aria-label",now?"暫停":"播放");wake()
}
playing(play);
el("playback").onclick=()=>playing(!play);
for(const id of ["spin","follow","blink","bones","flow"])el(id).onclick=()=>{
  state(id,!on(id));wake()
};
function facePreset(next){
  expression=next;select("expression",next);
  setSlider("mouth",({happy:.38,surprise:.76})[next]||0);
}
function posePreset(next){
  pose=next;select("pose",next);poseTime=0;
  if(next!=="rest")playing(true);
  wake()
}
all("[data-expression]").forEach(b=>b.onclick=()=>facePreset(b.dataset.expression));
all("[data-pose]").forEach(b=>b.onclick=()=>posePreset(b.dataset.pose));
const shots={
  full:[0,.021,1.995,.865,0],
  face:[.124,.005,.607,1.455,0],
  side:[Math.PI/2,.012,1.996,.86,-.175],
  back:[Math.PI,.023,1.995,.865,0],
  nape:[Math.PI*179/180,-Math.PI*42/180,.363,1.448,-.0009],
  ornament:[-.37,.08,.857,.917,0]
};
function cameraTo(k){
  let s=shots[k];orbit();select("view",k);
  TY=s[0]+Math.round((yaw-s[0])/(2*Math.PI))*2*Math.PI;
  [TE,TD,TA,TS]=s.slice(1);
  if(reduced){yaw=TY;elev=TE;dist=TD;aim=TA;slide=TS}
  wake()
}
all("[data-view]").forEach(b=>b.onclick=()=>cameraTo(b.dataset.view));
function reset(){
  for(const k of ["bones","follow","spin"])state(k,false);
  state("blink",true);state("flow",true);
  setSlider("tempo",1);setSlider("tail",.7);setSlider("turn",0);
  facePreset("smile");posePreset("idle");playing(!reduced);cameraTo("full");tabs("action");
}
el("resetAll").onclick=reset;
const startView=new URLSearchParams(location.search).get("view");
if(Object.hasOwn(shots,startView)){
  cameraTo(startView);
  yaw=TY;elev=TE;dist=TD;aim=TA;slide=TS;
}
const pointers=new Map();
let gesture=null,gazeX=0,gazeY=0;
function start(){
  const [a,b]=[...pointers.values()];if(!a){gesture=null;return}
  gesture={x:b?(a.x+b.x)/2:a.x,y:b?(a.y+b.y)/2:a.y,gap:b?Math.hypot(a.x-b.x,a.y-b.y):0,rotate:!b&&!a.shift,yaw:TY,pitch:TE,d:TD,h:TA,c:TS}
}
room.addEventListener("pointerdown",e=>{
  if(e.target.closest("button")||!interactive)return;
  room.setPointerCapture(e.pointerId);drag=true;orbit();
  room.classList.add("drag");pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,shift:e.shiftKey||e.button===2});start()
});
room.addEventListener("pointermove",e=>{
  const r=room.getBoundingClientRect();
  gazeX=clamp((e.clientX-r.left)/r.width*2-1,-1,1);
  gazeY=clamp(1-(e.clientY-r.top)/r.height*2,-1,1);
  if(on("follow"))wake();
  if(!pointers.has(e.pointerId)||!gesture)return;
  const p=pointers.get(e.pointerId);p.x=e.clientX;p.y=e.clientY;
  const [a,b]=[...pointers.values()];let x=a.x,y=a.y;
  if(b){x=(x+b.x)/2;y=(y+b.y)/2;TD=clamp(gesture.d*gesture.gap/Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),.25,3.4)}
  const dx=x-gesture.x,dy=y-gesture.y;
  if(gesture.rotate){
    TY=gesture.yaw-dx*4.8/Math.min(900,r.width);
    TE=clamp(gesture.pitch+dy*2.25/r.height,-.93,1.15);
  }else{TA=clamp(gesture.h+dy*TD/r.height,-.2,1.94);TS=clamp(gesture.c-dx*TD/r.height,-.88,.88)}
  select("view","");wake();
});
function stopPointer(e){pointers.delete(e.pointerId);start();drag=!!pointers.size;if(!drag)room.classList.remove("drag")}
for(const name of ["pointerup","pointercancel","lostpointercapture"])room.addEventListener(name,stopPointer);
room.oncontextmenu=e=>e.preventDefault();
room.onpointerleave=()=>{gazeX=gazeY=0;wake()};
room.addEventListener("wheel",e=>{
  e.preventDefault();
  const r=room.getBoundingClientRect(),old=TD;
  TD=clamp(TD*Math.exp(e.deltaY*.001),.25,3.4);
  TA=clamp(TA+(.5-(e.clientY-r.top)/r.height)*(old-TD),-.2,1.95);
  select("view","");wake()
},{passive:false});
room.onkeydown=e=>{
  switch(e.key){
    case "ArrowRight":TY+=.23;break;case "ArrowLeft":TY-=.23;break;
    case "ArrowUp":TE=clamp(TE+.13,-.93,1.15);break;case "ArrowDown":TE=clamp(TE-.13,-.93,1.15);break;
    case "+":case "=":TD=Math.max(.25,TD*.86);break;case "-":TD=Math.min(3.4,TD/.86);break;
    case "Home":cameraTo("full");return;case " ":playing(!play);e.preventDefault();return;default:return
  }
  orbit();select("view","");wake();e.preventDefault()
};
function progress(t,message){strip.style.width=(100*t).toFixed(0)+"%";help.textContent=message}
async function readModel(){
  const res=await fetch("app/gemini-7f616c37da53.bin");
  if(!res.ok)throw Error("model "+res.status);
  const length=Number(res.headers.get("content-length"))||9073824;
  let count=0,pieces=[],rd=res.body.getReader();
  while(true){
    const {value,done}=await rd.read();if(done)break;
    count+=value.byteLength;pieces.push(value);
    const f=Math.min(1,count/length);progress(f*.8,"載入 3D 模型　"+Math.round(f*100)+"%");
  }
  const blob=new Blob(pieces);
  const signature=new Uint8Array(await blob.slice(0,2).arrayBuffer());
  const data=signature[0]===31&&signature[1]===139?
    await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer():await blob.arrayBuffer();
  const dv=new DataView(data);
  const size=dv.getUint32(4,true);
  if(dv.getUint32(0,false)!==0x47454d32||size>250000)throw Error("mesh header");
  const h=JSON.parse(new TextDecoder().decode(new Uint8Array(data,8,size)));
  return {data,start:size+8,h}
}
function unpack({data,start},g){
  const n=g.count;
  function stream(T,offset,arity,decode=false){
    const raw=new T(data,start+offset,n*arity),out=new T(n*arity);
    for(let j=0;j<arity;j++){
      let prev=0;
      for(let i=0,k=n*j;i<n;i++){
        const z=raw[k+i];prev=decode?(prev+z)&65535:z;
        out[i*arity+j]=prev
      }
    }
    return out;
  }
  const q=stream(Uint16Array,g.position,3,true);
  const p=new Float32Array(q.length);
  for(let i=0;i<p.length;i++)p[i]=g.lo[i%3]+g.span[i%3]*(q[i]/65535);
  const idx=new Uint32Array(g.indices);
  const raw=new Int32Array(data,start+g.faces,g.indices);
  let acc=0;for(let t=0;t<idx.length;t++)idx[t]=acc+=raw[t];
  const morph=[];
  for(const [key,m] of Object.entries(g.morph)){
    morph.push({key,idx:new Uint32Array(data,start+m.index,m.count).slice(),d:new Int16Array(data,start+m.d,m.count*3).slice(),k:m.scale,last:0});
  }
  return {p,idx,morph,color:stream(Uint8Array,g.color,3),normal:stream(Int8Array,g.normal,3),j:stream(Uint8Array,g.joints,4),w:stream(Uint8Array,g.weights,4),uv:g.uv===undefined?null:stream(Uint16Array,g.uv,2,true)}
}
const vertex=`
  #include <common>
  #include <skinning_pars_vertex>
  attribute vec3 paint;
  varying vec3 worldN;
  varying vec3 colour;
  varying vec2 coords;
  void main(){
    #include <skinbase_vertex>
    mat4 skin=bindMatrixInverse*(skinWeight.x*boneMatX+skinWeight.y*boneMatY+skinWeight.z*boneMatZ+skinWeight.w*boneMatW)*bindMatrix;
    vec4 p=skin*vec4(position,1.);
    worldN=normalize(normalMatrix*mat3(skin)*normal);
    colour=paint;
    coords=uv;
    gl_Position=projectionMatrix*modelViewMatrix*p;
  }`;
const fragment=`
  precision highp float;
  varying vec3 colour;
  varying vec3 worldN;
  varying vec2 coords;
  uniform sampler2D atlas;
  uniform float lightMix;
  uniform float rim;
  uniform float spec;
  void main(){
    vec3 n=normalize(worldN)*(gl_FrontFacing?1.:-1.);
    vec3 c=colour;
    #ifdef HAIR_ATLAS
      c=mix(c,texture2D(atlas,coords).rgb,.9);
    #endif
    float k=dot(n,normalize(vec3(-.36,.64,.85)));
    float diffuse=.78+.195*smoothstep(-.32,.41,k)+.048*k;
    float edge=pow(1.-abs(n.z),2.);
    c*=mix(1.,diffuse,lightMix);
    c+=vec3(.66,.65,1.)*edge*rim*(1.-c*.67);
    c+=vec3(1.,.87,.81)*spec*pow(max(dot(n,normalize(vec3(-.24,.5,1.))),0.),43.);
    float contour=1.-smoothstep(.018,.18,abs(n.z));
    c=mix(c,c*vec3(.67,.56,.76),contour*lightMix*.78);
    gl_FragColor=vec4(clamp(c,0.,1.),1.);
  }`;
const styles={skin:[.61,.032,.021],face:[.24,.024,.011],iris:[0,0,0],expression:[.05,0,0],jewel:[.18,.09,.16],gold:[.36,.105,.2],silk:[.49,.134,.022],hair:[.47,.135,.026],fabric:[.85,.076,.039],boots:[.74,.072,.08]};
async function run(){
  const T=await import("./three.module.min.js");
  const canvas=document.createElement("canvas"),renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"high-performance"});
  let issue=null;
  renderer.debug.onShaderError=(gl,pr,vs,fs)=>{issue=gl.getProgramInfoLog(pr)||gl.getShaderInfoLog(vs)||gl.getShaderInfoLog(fs)||"material"};
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.02,30);
  const [raw,atlas]=await Promise.all([readModel(),new T.TextureLoader().loadAsync("app/silk.webp").catch(()=>null)]);
  if(atlas){atlas.colorSpace=T.NoColorSpace;atlas.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy())}
  progress(.84,"裝配骨架");
  const bones=[],anchor=[],byName={},group=new T.Group();
  scene.add(group);
  for(const [name,parent,pos] of raw.h.rig){
    const b=new T.Bone(),abs=new T.Vector3(...pos);
    b.position.copy(abs);b.name=name;
    if(parent<0)group.add(b);else{b.position.sub(anchor[parent]);bones[parent].add(b)}
    bones.push(b);anchor.push(abs);byName[name]=b;
  }
  scene.updateMatrixWorld(true);
  const skeleton=new T.Skeleton(bones),models=[],activeKeys=[];
  for(const g of raw.h.layers){
    const v=unpack(raw,g);
    const geo=new T.BufferGeometry();
    const attr=(key,array,size,normal=false)=>geo.setAttribute(key,new T.BufferAttribute(array,size,normal));
    attr("position",v.p,3);
    attr("normal",v.normal,3,true);
    attr("paint",v.color,3,true);
    attr("skinIndex",v.j,4);
    attr("skinWeight",v.w,4,true);
    if(v.uv)attr("uv",v.uv,2,true);
    geo.setIndex(new T.BufferAttribute(v.idx,1));
    if(v.morph.length){
      const buffer=geo.getAttribute("position");buffer.setUsage(T.DynamicDrawUsage);
      activeKeys.push({buffer,original:v.p.slice(),keys:v.morph})
    }
    const [l,r,s]=styles[g.id];
    const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,
      defines:v.uv&&atlas?{HAIR_ATLAS:1}:{},uniforms:{lightMix:{value:l},rim:{value:r},spec:{value:s},atlas:{value:atlas}},toneMapped:false
    });
    mat.name=g.id;
    const mesh=new T.SkinnedMesh(geo,mat);mesh.name=g.id;mesh.frustumCulled=false;
    mesh.bind(skeleton,new T.Matrix4());group.add(mesh);models.push(mesh);
  }
  const helper=new T.SkeletonHelper(bones[0]);
  helper.material.depthTest=false;helper.material.depthWrite=false;
  helper.material.transparent=true;helper.material.opacity=.98;
  helper.renderOrder=4;helper.visible=false;scene.add(helper);
  const joints=new T.BufferGeometry(),jointPosition=new Float32Array(bones.length*3);
  joints.setAttribute("position",new T.BufferAttribute(jointPosition,3));
  const dots=new T.Points(joints,new T.PointsMaterial({size:4.25,sizeAttenuation:false,color:0xffdeb8,depthTest:false,depthWrite:false,transparent:true}));
  dots.renderOrder=5;dots.frustumCulled=false;dots.visible=false;scene.add(dots);
  function morph(values){
    for(const v of activeKeys){
      if(!v.keys.some(k=>Math.abs((values[k.key]||0)-k.last)>1e-4))continue;
      const a=v.buffer.array;a.set(v.original);
      for(const m of v.keys){
        m.last=values[m.key]||0;if(m.last===0)continue;
        const amount=m.k*m.last;
        for(let j=0;j<m.idx.length;j++){
          const i=m.idx[j]*3;a[i]+=amount*m.d[3*j];a[i+1]+=amount*m.d[3*j+1];a[i+2]+=amount*m.d[3*j+2]
        }
      }
      v.buffer.needsUpdate=true;
    }
  }
  const deg=Math.PI/180;
  const motion={idle:1,tilt:0,wave:0,bow:0,stretch:0,rest:0};
  let blinking=0;
  function R(b,x=0,y=0,z=0){byName[b].rotation.set(x*deg,y*deg,z*deg,"YXZ")}
  function rotate(dt){
    const f=reduced?.99999:1-Math.exp(-dt*8);
    for(const k in motion)motion[k]+=(Number(k===pose)-motion[k])*f;
    const t=age,breath=Math.sin(t*1.86),sway=Math.sin(t*1.26),live=1-motion.rest;
    const bow=motion.bow*(.56-.44*Math.cos(poseTime*2.08)),tilt=motion.tilt*(.84+.16*sway);
    const wave=motion.wave,open=motion.stretch*(.84+.16*Math.sin(poseTime*2.26));
    const swing=on("flow")?live:0;
    const look=+el("turn").value;
    R("Spine",4*bow+.34*breath*live,1.3*sway*live,tilt*1.7);
    R("Chest",5*bow-.66*breath*live,-wave*4,1.5*tilt);
    R("Neck",3*bow,look*.26,tilt*3.5);
    R("Head",5*bow+tilt*2-.79*breath*live,look*.74+1.94*Math.sin(t*.87)*live-4.7*tilt,tilt*8.7+wave*3.9+live*1.06*sway);
    R("Hairpin",.9*swing*sway,0,-4.1*tilt+swing*2.46*Math.sin(2.03*t));
    R("Tail",1.85*breath*live,8.3*Math.sin(1.55*t)*live*+el("tail").value,0);
    R("Tail_end",0,6.7*Math.sin(1.55*t-.61)*live*+el("tail").value,7.8*Math.sin(1.55*t-1.02)*live*+el("tail").value);
    R("Hip_jewel",1.4*swing*sway,0,2.9*Math.cos(2.8*t)*swing);
    R("Clasp",1.2*breath*swing,0,1.8*Math.sin(t*2.1)*swing);
    for(const side of ["L","R"]){
      const k="."+side,d=side==="L"?1:-1,hi=side==="L"?wave:0;
      const wind=Math.sin(1.58*t+.41*d),echo=Math.sin(1.58*t-.61+.41*d);
      R("Clavicle"+k,0,0,d*(.39*breath*live+hi*4.3+open*3.1));
      R("Upper_arm"+k,-19*hi-6.4*open-3.7*bow,3*d*hi,d*(.66*breath*live+37*hi+24*open+2.7*bow));
      R("Forearm"+k,-14.6*hi-3.8*bow,hi*4.4,d*(57*hi+open*10.3+1.85*live));
      R("Cuff"+k,1.25*wind*swing,0,-d*(hi*4+1.4*open));
      R("Hand"+k,2.9*hi,hi*7.2,d*(hi*(6+16*Math.sin(6.9*poseTime))+open*6));
      for(const [i,n] of ["Thumb","Index","Middle","Ring","Little"].entries()){
        R(n+"1"+k,-live*(1+i*.58)+hi*1.4,0,hi*d*(2-i)*-2);
        R(n+"2"+k,-live*(2+i*.9)+2*hi,0,0);
        R(n+"3"+k,-live*2,0,0)
      }
      R("Ear"+k,1.1*breath*live,0,d*(Math.pow(Math.max(0,Math.cos(t*2.27+1.42*d)),17)*5+tilt*2)*live);
      R("Earring"+k,-2.2*bow,0,-6.9*tilt+2.4*wind*swing);
      R("Hair"+k,-1.9*bow,-.3*look+wind*2.56*swing,-6.4*tilt-2*wave+wind*1.65*swing);
      R("Ends"+k,2*wind*swing,3.4*echo*swing,3.2*echo*swing);
      R("Locks"+k,-2.9*bow,-.22*look,-4.1*tilt+1.59*echo*swing);
      R("Hip_drape"+k,wind*swing,1.42*echo*swing,1.3*wind*swing);
      R("Hip_silk"+k,1.48*echo*swing,.7*wind*swing,2.1*echo*swing);
      R("Star"+k,echo*swing,0,4.6*Math.sin(t*2.48+.44*d)*swing);
      R("Skirt"+k,.46*breath*swing,0,d*.65*wind*swing);
      R("Sleeve_jewel"+k,2.33*wind*swing,0,d*(-18*hi+5*echo*swing));
      R("Gaiter_chain"+k,echo*swing,0,d*2.4*wind*swing)
    }
    const phase=(t+.11)%4.26;
    blinking=on("blink")&&pose!=="rest"?Math.max(0,1-Math.abs(phase-2.8)/.116):0;
    const shut=expression==="closed"||expression==="happy";
    const gx=on("follow")?gazeX*.93:0,gy=on("follow")?gazeY*.85:0;
    const brow=expression==="surprise"?1:expression==="happy"?.4:0;
    morph({"Blink.L":shut||expression==="left"?1:blinking,"Blink.R":shut||expression==="right"?1:blinking,
      "Brow.Raise.L":brow,"Brow.Raise.R":brow,"Mouth.Open":+el("mouth").value,
      "Look.Left":Math.max(0,gx),"Look.Right":Math.max(0,-gx),"Look.Up":Math.max(0,gy),"Look.Down":Math.max(0,-gy)});
    if(on("bones")){
      group.updateMatrixWorld(true);
      bones.forEach((b,i)=>{const e=b.matrixWorld.elements;jointPosition[3*i]=e[12];jointPosition[3*i+1]=e[13];jointPosition[3*i+2]=e[14]});
      joints.attributes.position.needsUpdate=true
    }
    helper.visible=dots.visible=on("bones");
  }
  const floor=$(".floor");
  function view(dt){
    if(on("spin"))TY+=dt*.47;
    const q=reduced?1:1-Math.exp(-dt*(drag?36:10));
    yaw+=(TY-yaw)*q;elev+=(TE-elev)*q;dist+=(TD-dist)*q;aim+=(TA-aim)*q;slide+=(TS-slide)*q;
    const wf=Math.max(1.,.63/aspect);
    const h=dist*wf,w=h*aspect;
    const landscape=matchMedia("(min-aspect-ratio:9/8)").matches;
    const offsetX=landscape?w*.017:0;
    cam.top=h/2;cam.bottom=-h/2;cam.left=-w/2+offsetX;cam.right=w/2+offsetX;
    const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(elev);
    const focus=new T.Vector3(a*slide,aim,-b*slide);
    cam.position.copy(focus).add(new T.Vector3(b*c,Math.sin(elev),a*c).multiplyScalar(5));
    cam.lookAt(focus);cam.updateProjectionMatrix();
    floor.style.opacity=String(clamp(1-Math.abs(slide)*5.1-Math.abs(elev)*1.7,0,1));
    floor.style.top=(50+100*(aim-.008)/h)+"%";
  }
  function resize(){
    const w=room.clientWidth,h=Math.max(room.clientHeight,1);aspect=w/h;
    lastRatio=clamp(Math.min(devicePixelRatio||1,Math.sqrt(2300000/(w*h))),.66,2);
    renderer.setPixelRatio(lastRatio);renderer.setSize(w,h,false);wake()
  }
  progress(.94,"準備顯示");
  room.append(canvas);resize();
  const observer=new ResizeObserver(resize);observer.observe(room);
  rotate(.044);view(.044);
  renderer.render(scene,cam);
  if(issue)throw Error(issue);
  raw.data=null;interactive=true;
  cover.hidden=true;
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();fallback("顯示暫停，先睇試身圖或轉圈片")});
  canvas.addEventListener("webglcontextrestored",()=>{interactive=true;cover.hidden=true;wake()});
  let last=0,lastQuality=0,slow=0;
  function loop(now){
    requestAnimationFrame(loop);
    if(!interactive||document.hidden||photos.open||el("about").open)return;
    if(!renderSoon&&now-last<(drag?14:31))return;
    const gap=Math.abs(TY-yaw)+Math.abs(TE-elev)+Math.abs(TA-aim)+Math.abs(TD-dist)+Math.abs(TS-slide);
    if(!renderSoon&&!play&&!on("spin")&&gap<.001&&motion[pose]>.999)return;
    const dt=Math.max(.008,Math.min(.075,(now-last)*.001||.016));
    if(now-last>74&&last&&play)slow++;else slow=Math.max(0,slow-1);
    if(slow>11&&now-lastQuality>1800&&lastRatio>.94){
      lastRatio=Math.max(.9,lastRatio*.79);renderer.setPixelRatio(lastRatio);slow=0;lastQuality=now
    }
    last=now;renderSoon=false;
    if(play){age+=dt*speed();poseTime+=dt*speed()}
    rotate(dt);view(dt);renderer.render(scene,cam)
  }
  requestAnimationFrame(loop)
}
function fallback(text){
  interactive=false;cover.hidden=false;
  progress(1,text);
  $("#cover button").textContent="開轉圈片同試身圖";
  el("state").style.maxWidth="80%";
}
run().catch(e=>{console.error("Gemini",e);fallback("未能開啟即時 3D")});
