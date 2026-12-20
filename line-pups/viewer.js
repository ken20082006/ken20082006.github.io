'use strict';
// The poses share one mesh topology. Index and position deltas are stored in
// byte planes so that gzip can compress them without changing the geometry.
function decodeSurface(bytes,{triangles,dogs}){
  if(bytes.length!==triangles*2)throw Error('Incomplete topology');
  const out=new Uint16Array(triangles);
  for(const [,offset,count] of dogs.flat()){
    const start=offset>>1;
    for(let i=start,p=0;i<start+count;i++){
      const zz=bytes[i]|(bytes[i+triangles]<<8);
      p=(p+((zz>>>1)^-(zz&1)))&65535;
      out[i]=p;
    }
  }
  return out;
}
function decodeVertices(bytes,{vertices:n}){
  if(bytes.length!==n*13)throw Error('Incomplete geometry');
  const out=new Uint8Array(n*16);
  for(let c=0;c<6;c+=2){
    for(let i=0,prev=0;i<n;i++){
      const zz=bytes[c*n+i]|(bytes[(c+1)*n+i]<<8);
      prev=(prev+((zz>>>1)^-(zz&1)))&65535;
      out[16*i+c]=prev;
      out[16*i+c+1]=prev>>>8;
    }
  }
  // Normals and occlusion. Outline directions use the surface normal as base.
  for(let c=6;c<10;c++)for(let i=0,p=0;i<n;i++){
    p=(p+bytes[c*n+i])&255;
    out[16*i+c]=p;
  }
  for(let c=10;c<13;c++)for(let i=0;i<n;i++){
    out[16*i+c]=out[16*i+c-4]+bytes[c*n+i];
  }
  return out;
}
const $=s=>document.querySelector(s), root=$('main'), board=$('#gl'),label=$('#status'), plane=$('#ground').getContext('2d');
const assets=JSON.parse($('#shapes').textContent),loaded=[],todo=[];
const rad=Math.PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let gl,program,U={},angle=0,elev=9.2,zoom=1,pick=0,pose=0,ink=false,bag=true,request=null,failure=false;
const touch=new Map(),stamps=['結伴出行','拖住手','挨埋坐'];
const gallery=$('#gallery'),cover=$('#fallback');
const photos=[
  ['friendship','結伴出行','小白同小金毛孭住彼此造型嘅斜孭袋'],
  ['views','四面圖','小白同小金毛嘅正面、斜面、側面同背面'],
  ['classic','企定定','兩隻小狗除低袋仔，並排企定'],
  ['together','拖住手','小白眨眼，小金毛吐舌，兩隻拖住手抬腳'],
  ['cuddle','挨埋坐','小金毛側住頭挨住扁嘴嘅小白']
];
const slideBtns=[...document.querySelectorAll('#shots button')];
let picture=0,swipe=null;
function photoForPose(){return pose===0?(bag?0:2):pose+2}
function showPhoto(i){
 picture=(i+photos.length)%photos.length;
 const [file,title,alt]=photos[picture];
 $('#slideTitle').textContent=title;
 $('#slideNum').textContent=(picture+1)+' / '+photos.length;
 $('#slidePic').src='./album/'+file+'.jpg';
 $('#slidePic').alt=alt;
 slideBtns.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===picture)));
}
$('#albumOpen').onclick=()=>{showPhoto(photoForPose()); gallery.showModal()};
$('#closeAlbum').onclick=()=>gallery.close();
$('#prev').onclick=()=>showPhoto(picture-1);
$('#next').onclick=()=>showPhoto(picture+1);
slideBtns.forEach((b,i)=>b.onclick=()=>showPhoto(i));
gallery.addEventListener('click',e=>{
 if(e.target!==gallery)return;
 const r=gallery.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)gallery.close();
});
gallery.addEventListener('keydown',e=>{
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   e.preventDefault();showPhoto(picture+(e.key==='ArrowLeft'?-1:1));
 }
});
$('#slidePic').addEventListener('touchstart',e=>{
 swipe=e.touches.length===1?e.touches[0].clientX:null;
},{passive:true});
$('#slidePic').addEventListener('touchend',e=>{
 if(swipe===null)return;
 const dx=e.changedTouches[0].clientX-swipe;
 if(Math.abs(dx)>46)showPhoto(picture+(dx<0?1:-1));
 swipe=null;
},{passive:true});
function flatPose(){
 const [file,,alt]=photos[photoForPose()];
 cover.src='./album/'+file+'.jpg';cover.alt=alt;
}
function problem(error){
 if(failure)return;
 failure=true;
 document.body.classList.remove('waiting');
 document.body.classList.add('flat');
 flatPose();
 label.hidden=false;
 label.textContent='靜態預覽 · 可以揀姿勢或打開相簿';
 console.warn('3D preview unavailable',error);
}
function shader(kind,text){
 const s=gl.createShader(kind);gl.shaderSource(s,text);gl.compileShader(s);
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s
}
const vert=`#version 300 es
precision highp float;
layout(location=0) in vec3 xyz;
layout(location=1) in vec3 normal;
layout(location=2) in float ao;
layout(location=3) in vec3 push;
uniform vec3 rightV,upV,frontV,origin;
uniform vec2 sizeV;
uniform float width;
uniform float pan;
uniform float rise;
out vec3 nrm;
out float ambient;
out float height;
void main(){
 vec3 v=xyz/8192.;
 vec3 p=v-origin+width*push;
 vec2 a=vec2(dot(p,rightV)+pan,dot(p,upV));
 gl_Position=vec4(a*sizeV+vec2(0.,rise),-dot(p,frontV)*.17,1.);
 vec3 N=mix(normal,push,.54);
 nrm=vec3(dot(N,rightV),dot(N,upV),dot(N,frontV));
 ambient=ao;
 height=v.z;
}`;
const frag=`#version 300 es
precision highp float;
in vec3 nrm;
in float ambient,height;
uniform vec3 tint;
uniform float width;
uniform float pen;
out vec4 color;
void main(){
 vec3 n=normalize(nrm);
 if(width>0.){
   if(n.z>.027)discard;
   color=vec4(.100,.053,.087,1.);return;
 }
 if(pen>.5){
   float p1=pow(max(0.,dot(n,normalize(vec3(-.22,.40,1.)))),26.);
   float p2=pow(max(0.,dot(n,normalize(vec3(.48,.24,1.)))),21.);
   float edge=pow(1.-max(0.,n.z),3.);
   color=vec4(tint*.78+vec3(.238*p1+.092*p2+.035*edge),1.);return;
 }
 float key=clamp(dot(n,normalize(vec3(-.34,.85,.83))),-.23,1.);
 float fill=clamp(dot(n,normalize(vec3(.88,.27,.6))),0.,1.);
 float rim=smoothstep(.02,.98,1.-max(n.z,0.))*max(n.y*.48+.5,0.);
 float spec=pow(max(0.,dot(n,normalize(vec3(-.4,.46,1.)))),12.);
 vec3 light=vec3(.84,.833,.839)+vec3(.153,.144,.137)*key
           +vec3(.049,.053,.061)*fill+vec3(.061,.058,.060)*rim;
 float floorFactor=mix(.78,1.,smoothstep(0.,.156,height));
 vec3 look=tint*light*ambient*floorFactor+spec*vec3(.022,.019,.016);
 color=vec4(clamp(look,0.,1.),1.);
}`;
function init(){
 gl=board.getContext('webgl2',{alpha:true,antialias:true,depth:true,powerPreference:'low-power',preserveDrawingBuffer:true});
 if(!gl||!window.DecompressionStream)throw Error('WebGL 2 / gzip');
 program=gl.createProgram();
 gl.attachShader(program,shader(gl.VERTEX_SHADER,vert));
 gl.attachShader(program,shader(gl.FRAGMENT_SHADER,frag));gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 for(const name of ['rightV','upV','frontV','origin','sizeV','width','tint','pen','pan','rise'])U[name]=gl.getUniformLocation(program,name);
 gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.depthFunc(gl.LEQUAL);
}
let sharedTopology;
async function unpack(name){
 const response=await fetch('./models/'+name+'.bin');
 if(!response.ok)throw Error('Unable to read model '+response.status);
 const bytes=new Uint8Array(await response.arrayBuffer());
 // Some servers transparently decode gzip. Accept either representation.
 if(bytes[0]!==31||bytes[1]!==139)return bytes;
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function surface(){
 const index=decodeSurface(await unpack('surface'),assets);
 const gpuIndex=gl.createBuffer();
 gl.bindVertexArray(null);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gpuIndex);
 gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,index,gl.STATIC_DRAW);
 return gpuIndex;
}
async function prepare(k){
 if(loaded[k])return;
 if(todo[k])return todo[k];
 const a=assets.poses[k];
 return todo[k]=(async()=>{
  const [index,bytes]=await Promise.all([sharedTopology||=surface(),unpack(a.name)]);
  const vertices=decodeVertices(bytes,assets);
  const vertex=gl.createBuffer();
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER,vertex);
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  loaded[k]=assets.dogs.map((dog,i)=>({center:a.centers[i],objects:dog.map(([vo,io,count,col,w,black,wear])=>{
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,vertex);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
    for(const [attr,dim,kind,normalized,offset] of [[0,3,gl.SHORT,false,0],[1,3,gl.BYTE,true,6],[2,1,gl.UNSIGNED_BYTE,true,9],[3,3,gl.BYTE,true,10]]){
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr,dim,kind,normalized,16,vo+offset);
    }
    gl.bindVertexArray(null);return {vao,count,io,type:gl.UNSIGNED_SHORT,col,w,black,wear}
  })}));
  if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL input');
 })();
}
function schedule(){if(request===null&&!failure)request=requestAnimationFrame(()=>{request=null;try{paint()}catch(e){problem(e)}})}
async function load(){
 const k=pose;
 if(failure){flatPose();return}
 if(!loaded[k]){
   label.textContent=loaded.some(Boolean)?'載入姿勢中…':'載入 3D 模型中…';label.hidden=false;
   board.setAttribute('aria-busy','true');
 }
 await prepare(k);
 if(pose===k&&!failure){
   document.body.classList.remove('waiting');
   label.hidden=true;
   board.setAttribute('aria-busy','false');
   schedule();
 }
}
function paint(){
 if(!loaded[pose])return;
 const rect=root.getBoundingClientRect(),w=Math.round(rect.width),h=Math.round(rect.height);
 const dpi=Math.min(2.25,Math.max(1.28,window.devicePixelRatio||1),3080/w,2260/h);
 const W=Math.round(w*dpi),H=Math.round(h*dpi);
 if(board.width!==W||board.height!==H){board.width=plane.canvas.width=W;board.height=plane.canvas.height=H;gl.viewport(0,0,W,H)}
 gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);plane.clearRect(0,0,W,H);
 const a=angle*rad,b=elev*rad,c=Math.cos(a),s=Math.sin(a),p=Math.sin(b),q=Math.cos(b);
 const right=[c,s,0],up=[-s*p,c*p,q],front=[s*q,-c*q,p];
 const small=w<670, mini=h<395;
 const margin=mini?27:(small?91:62),rise=mini?0:(small?.05:0);
 const itemW=pick?(small?2.09:2.23):(small?3.97:4.17);
 const px=Math.min((W-(small?12:32)*dpi)/itemW,Math.max(H-2*margin*dpi,H*.53)/(pose===2?1.97:(pose===0?2.112:2.15)))*zoom;
 const zv=pose===2?.927:1.002;
 gl.uniform3fv(U.rightV,right);gl.uniform3fv(U.upV,up);gl.uniform3fv(U.frontV,front);
 gl.uniform2f(U.sizeV,2*px/W,2*px/H);gl.uniform1f(U.rise,rise);
 // Side-by-side inspection keeps both silhouettes visible in a profile view.
 const spread=pick?0:(pose===2?.888:1.045);
 function shadow(x,y,rx,ry,opacity,offset){
    if(p<-.035)return;
    const sx=W/2+px*(offset+c*x+s*y);
    const sy=H/2-(-p*s*x+p*c*y-q*(zv+(ink?.02:0.)))*px-rise*H/2;
    plane.save();plane.translate(sx,sy);
    plane.scale(px*rx,px*ry*Math.max(.112,p));
    const grd=plane.createRadialGradient(0,0,0,0,0,1);
    grd.addColorStop(0,'rgba(54,38,42,'+opacity+')');
    grd.addColorStop(.5,'rgba(58,46,48,'+opacity*.34+')');
    grd.addColorStop(1,'rgba(68,56,65,0)');
    plane.fillStyle=grd;plane.fillRect(-1,-1,2,2);plane.restore();
 }
 const chosen=loaded[pose].map((dog,i)=>({dog,i})).filter(d=>!pick||d.i===pick-1);
 for(const {dog,i} of chosen){
   const center=dog.center;
   const sign=i?1:-1;
   const offset=pick?0:sign*(Math.abs(center[0])+(spread-Math.abs(center[0]))*Math.abs(s));
   const top=pose===2;const dist=pick?0:center[1]*(1.-Math.abs(s));
   shadow(0,dist,.95,.87,.246,offset);
   if(top)shadow(.03,dist-.18,.73,.77,.31,offset);
   else for(const u of [-1,1]){
     const lifted=pose===1&&u===sign,step=pose===1;
     shadow(.338*u,dist+(step?(.06*u*-sign-.072):-.046),.398,.451,lifted?.075:.38,offset)
   }
 }
 for(const outline of (ink?[false,true]:[false])){
   gl.cullFace(outline?gl.FRONT:gl.BACK);
   for(const {dog,i} of chosen){
     const center=dog.center,sign=i?1:-1;
     const offset=pick?0:sign*(Math.abs(center[0])+(spread-Math.abs(center[0]))*Math.abs(s));
     gl.uniform1f(U.pan,offset);
     gl.uniform3f(U.origin,center[0],pick?center[1]:center[1]*Math.abs(s),zv);
     for(const o of dog.objects){
       if((!bag&&o.wear)||(outline&&o.w===0))continue;
       gl.uniform1f(U.width,outline?o.w:0);gl.uniform1f(U.pen,o.black?1:0);
       gl.uniform3fv(U.tint,o.col);gl.bindVertexArray(o.vao);
       gl.drawElements(gl.TRIANGLES,o.count,o.type,o.io)
     }
   }
 }
 gl.bindVertexArray(null);
 for(const t of $('#views').querySelectorAll('button')){
   t.setAttribute('aria-pressed',String(Math.abs((angle-Number(t.dataset.angle))%360)<.01));
 }
 board.dataset.pose=String(pose);
 board.dataset.ready='yes'
}
function caption(){
 const other=['企定定','抬腳','坐低'];
 const who=pick===1?'小白':pick===2?'小金毛':'';
 $('#title').textContent=who?who+' · '+other[pose]:stamps[pose];
 root.classList.toggle('warm',pose===2);
 $('#bag').setAttribute('aria-pressed',String(bag));$('#bagtext').textContent=bag?'孭袋':'無袋';
 $('output').value=Math.round(zoom*100)+'%';
 $('#ink').setAttribute('aria-pressed',String(ink));$('#inktext').textContent=ink?'有描邊':'無描邊';
 for (const [key,sel] of [[pose,'#poses'],[pick,'#who']])for(const button of $(sel).querySelectorAll('button'))button.setAttribute('aria-pressed',String(Number(button.dataset.id)===key));
 board.setAttribute('aria-label',$('#title').textContent+'嘅 3D 模型。用方向鍵旋轉，加減鍵縮放，Home 鍵還原。')
}
function frame(){caption();schedule()}
function reset(){angle=0;elev=9.2;zoom=1;frame()}
function magnify(f){zoom=clamp(zoom*f,.55,2.45);frame()}
function orbit(dx,dy){angle=(angle-dx*.42)%360;elev=clamp(elev+dy*.34,-68,80);schedule()}
function pairDistance(){const [a,b]=[...touch.values()];return Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))}
board.addEventListener('pointerdown',e=>{e.preventDefault();board.setPointerCapture(e.pointerId);touch.set(e.pointerId,[e.clientX,e.clientY])});
board.addEventListener('pointermove',e=>{
 const old=touch.get(e.pointerId);if(!old)return;
 const d=touch.size===2?pairDistance():0;touch.set(e.pointerId,[e.clientX,e.clientY]);
 if(touch.size===1)orbit(e.clientX-old[0],e.clientY-old[1]);else if(d>2)magnify(pairDistance()/d)
});
for(const event of ['pointerup','lostpointercapture','pointercancel'])board.addEventListener(event,e=>touch.delete(e.pointerId));
board.addEventListener('dblclick',reset);
board.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-.0015*clamp(e.deltaY,-250,250)))},{passive:false});
board.addEventListener('keydown',e=>{
 const cmds={ArrowLeft:()=>orbit(25,0),ArrowRight:()=>orbit(-25,0),ArrowUp:()=>orbit(0,20),ArrowDown:()=>orbit(0,-20),Home:reset,'+':()=>magnify(1.13),'=':()=>magnify(1.13),'-':()=>magnify(1/1.13)};
 if(Object.hasOwn(cmds,e.key)){e.preventDefault();cmds[e.key]()}
});
$('#bag').onclick=()=>{bag=!bag;frame()};$('#ink').onclick=()=>{ink=!ink;frame()};$('#reset').onclick=reset;$('#in').onclick=()=>magnify(1.15);$('#out').onclick=()=>magnify(1/1.15);
for(const t of $('#views').querySelectorAll('button'))t.onclick=()=>{angle=Number(t.dataset.angle);elev=angle===36?10:1.5;frame()};
for(const t of $('#poses').querySelectorAll('button'))t.onclick=()=>{pose=Number(t.dataset.id);bag=pose===0;caption();load().catch(problem)};
for(const t of $('#who').querySelectorAll('button'))t.onclick=()=>{pick=Number(t.dataset.id);zoom=1;frame()};
board.addEventListener('webglcontextlost',e=>{e.preventDefault();problem('WebGL paused')});
window.addEventListener('resize',schedule);
if(window.ResizeObserver)new ResizeObserver(schedule).observe(root);
(async()=>{
 init();caption();await load();

})().catch(problem);
