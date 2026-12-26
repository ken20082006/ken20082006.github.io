'use strict';
const $=id=>document.getElementById(id);
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
const vertex="#version 300 es\nprecision highp float;\nlayout(location=0) in vec3 position;\nlayout(location=1) in vec3 normal;\nlayout(location=2) in vec2 uv;\nuniform mat3 view;\nuniform vec2 span,anchor;\nuniform vec3 center;\nuniform float distanceTo;\nuniform bool depthOnly;\nuniform mat3 sun;\nout vec3 P,N,lightPos;\nout vec2 U;\nvoid main(){\n    P=position*20.; N=normal; U=uv;\n    vec3 coords=sun*(P-vec3(.16,-.04,-.16));\n    coords*=vec3(.483,.483,-.46);\n    lightPos=coords*.5+.5;\n    if(depthOnly) {gl_Position=vec4(coords,1.);return;}\n    vec3 xyz=view*(P-center);\n    float w=distanceTo-xyz.z;\n    gl_Position=vec4(xyz.xy*distanceTo*2./span+anchor*w,1.5714285714*w-10.2857142857,w);\n}\n",frag="#version 300 es\nprecision highp float;\nprecision highp sampler2DShadow;\nuniform sampler2D mapTex;\nuniform sampler2DShadow shade;\nuniform vec3 tint,eye,sunDir;\nuniform int kind, section;\nuniform bool mapped;\nin vec3 P,N,lightPos;\nin vec2 U;\nout vec4 pixel;\nfloat ss(float lo,float hi,float x){return smoothstep(lo,hi,x);}\nfloat glint(vec3 r, vec3 unitDir,float a){return pow(max(dot(r,normalize(unitDir)),0.),a);}\nfloat soft(vec3 p,float bias,float s){\n    float v=0.;\n    for(int j=-2;j<=2;j++){\n        for(int i=-2;i<=2;i++){\n            vec2 off=vec2(i,j)*s;\n            v+=texture(shade,vec3(p.xy+off,p.z-bias));\n        }\n    }\n    return v*.04;\n}\nvec3 linearToDisplay(vec3 x){\n    x=max(vec3(0.),x);\n    x=mix(x,vec3(.80)+.2*(1.-exp(-5.*(x-.8))),step(vec3(.8),x));\n    return mix(12.92*x,1.055*pow(x,vec3(1./2.4))-.055,step(vec3(.0031308),x));\n}\nvoid main(){\n    float opacity=1.;\n    vec3 n=normalize(N);\n    vec3 v=normalize(eye-P);\n    vec3 albedo=tint;\n    if(mapped)albedo*=texture(mapTex,U).rgb;\n    float f=max(dot(v,n),0.);\n    vec3 r=reflect(-v,n);\n    float nl=dot(n,sunDir);\n    float lambert=smoothstep(-.38,1.16,nl);\n    float rim=pow(1.-f,3.5);\n    vec3 fillDir=normalize(vec3(.72,.28,.4));\n    float fill=.5+.5*dot(n,fillDir);\n    float sh=soft(lightPos,.0014+.0035*(1.-max(nl,0.)),kind==1?.0035:.00155);\n    float br=ss(-.71,.87,n.y);\n    vec3 key=vec3(1.,.916,.833);\n    vec3 ambient=mix(vec3(.115,.083,.07),vec3(.308,.318,.351),br);\n    ambient+=vec3(.132,.123,.118)*fill;\n    vec3 radiance=albedo*(ambient+lambert*key*(.23+.604*sh));\n    if(kind==20){\n        vec3 ta=dFdy(P)*dFdx(U.x)-dFdx(P)*dFdy(U.x);\n        float len=length(ta);\n        vec3 t=len>.00000001?ta/len:vec3(0,1,0);\n        float h=dot(normalize(v+vec3(-.39,.84,.32)),t);\n        float silk=pow(max(0.,1.-h*h),54.);\n        float edge=glint(r,vec3(-.38,.923,.18),6.);\n        vec3 bounce=vec3(.226,.200,.18)+vec3(.18,.2,.23)*br+vec3(.165,.144,.128)*fill;\n        radiance=albedo*(bounce+key*(.232+.529*sh)*lambert);\n        radiance+=vec3(1.,.965,.87)*(.032+sh*.89)*(.325*silk*(.15+.85*max(0.,nl))+.142*edge);\n        radiance+=vec3(.188,.223,.241)*rim*(.36+.64*br);\n        bool side=section==4||section==5;\n        if(section>=3){\n          float cord=texture(mapTex,U).r-.66;\n          float along=U.y+.085*cord+.018*sin(159.8*U.x);\n          float across=smoothstep(0.,.10,min(U.x,1.-U.x)+cord*.046);\n          if(side){\n            opacity=(1.-ss(.747,.997,along))*across;\n            radiance*=.82;\n          }\n          if(section==3)opacity=1.-ss(.911,.995,along);\n          if(section==6)opacity=(1.-ss(.928,1.056,along))*ss(-.009,.052,min(U.x,1.-U.x));\n          if(section==7)opacity=1.-ss(.922,.999,along);\n          if(section==6||section==7)radiance*=mix(.42,.92,ss(-.61,.52,n.y));\n          if(opacity<.055)discard;\n        }\n    }else if(kind==4){\n        radiance=albedo*(vec3(.476,.423,.369)+lambert*(.068+.388*sh));\n        radiance+=.009*vec3(1.,.84,.64);\n        vec3 s=normalize(vec3(-.59,.036,.83));\n        vec2 c=vec2(dot(r,normalize(cross(s,vec3(0.,1.,0.)))),dot(r,vec3(0.,1.,0.))-.036);\n        float card=1.-ss(.71,1.0,max(abs(c.x+.32*c.y)/.236,abs(c.y-.075*c.x)/.108));\n        radiance+=vec3(1.,.91,.76)*(.109*card*ss(.93,.96,dot(r,s))+.048*glint(r,s,13.));\n        radiance+=vec3(1.,.981,.90)*(.72*glint(r,vec3(-.58,.541,.61),236.)+.88*glint(r,vec3(-.24,.676,.61),931.)+.13*glint(r,vec3(.244,.811,.471),30.));\n        radiance+=vec3(.062,.053,.041)*rim;\n        radiance+=vec3(.045,.021,.000)*ss(.058,.36,albedo.r)*ss(.048,.296,albedo.r-albedo.b);\n    }else if(kind<=3){\n        float broad=soft(lightPos,.003+.004*(1.-max(0.,nl)),.007);\n        float wax=.64*broad+.36*sh;\n        float d=max(0.,(nl+.26)/1.26);\n        radiance=albedo*(.94*ambient+d*key*(.202+.77*wax));\n        radiance*=1.-.103*ss(-.45,.07,P.y)*(1.-wax);\n        radiance+=albedo*vec3(.038,.014,.008)*(1.-wax);\n        radiance+=.028*glint(r,sunDir,11.)*wax+vec3(.108,.073,.059)*rim;\n    }else if(kind==14){\n        radiance=vec3(1.,.932,.819)*(.54+.29*f);\n    }else if(kind==13){\n        radiance+=vec3(.132,.103,.08);\n    }else{\n        radiance+=.015*glint(r,sunDir,16.);\n    }\n    pixel=vec4(linearToDisplay(radiance),opacity);\n}\n";
const strandVertex="#version 300 es\nprecision highp float;\nlayout(location=0) in vec3 point;\nlayout(location=1) in vec2 radiusSeed;\nlayout(location=2) in vec4 direction;\nlayout(location=3) in vec3 n;\nlayout(location=4) in float s;\nuniform mat3 view,sun;\nuniform vec2 span,anchor;\nuniform vec3 center,eye,sunDir;\nuniform float distanceTo,width;\nout vec3 dye,shine,lightPos;\nout float coverage;\nfloat lobe(vec3 axis,vec3 h,float p){\n  float a=dot(axis,normalize(h));\n  return pow(max(0.,1.-a*a),p);\n}\nvoid main(){\n  float seed=radiusSeed.y, kind=round(127.*direction.w);\n  bool bangs=kind==3., side=kind==4.||kind==5.;\n  vec3 pos=point*2.000061;\n  vec3 t=normalize(direction.xyz), normal=normalize(n);\n  vec3 xyz=view*(pos-center);\n  vec3 cameraT=view*t;\n  float w=distanceTo-xyz.z;\n  vec2 d=normalize(cameraT.xy*w+xyz.xy*cameraT.z+1.e-7);\n  float fac=(gl_VertexID&1)==0?-1.:1.;\n  float rr=radiusSeed.x*.00154545;\n  float px=span.x*w/(distanceTo*width);\n  float rad=rr*(side?mix(3.69,2.18,smoothstep(.738,.942,s)):(kind==6.?2.81:1.94));\n  float halfwidth=max(rad,px*(side?.462:.367));\n  float end=1.-.814*smoothstep(kind==5.?.902:.865,1.,s);\n  float floorAlpha=side?mix(.942,.174,smoothstep(.656,1.,s)):mix(.962,.33,smoothstep(.77,1.,s));\n  if(kind==5.)floorAlpha+=.223*smoothstep(.73,.92,s);\n  if(side&&seed>.86)floorAlpha+=.154*smoothstep(.614,.83,s);\n  coverage=clamp((rad/halfwidth)*1.44,min(.992,floorAlpha),1.)*end;\n  xyz.xy+=vec2(-d.y,d.x)*halfwidth*fac;\n  gl_Position=vec4(xyz.xy*distanceTo*2./span+anchor*w,1.5714285714*w-10.2857142857,w);\n  lightPos=(sun*(pos-vec3(.16,-.04,-.16)))*vec3(.2415,.2415,-.23)+.5;\n  vec3 v=normalize(eye-pos);\n  float nl=dot(normal,sunDir);\n  float height=smoothstep(-.28,1.05,pos.y);\n  float rim=pow(1.-max(0.,dot(v,normal)),3.);\n  float bottom=smoothstep(.74,1.,s);\n  float sheen=lobe(t,v+normalize(vec3(-.345,.79,.47)),53.);\n  float panel=lobe(t,v+normalize(vec3(.64,.65,.365)),97.);\n  float shineEdge=lobe(t,v+normalize(vec3(.175,-.73,.65)),28.);\n  float hairLight=clamp(.21+.574*height+.13*nl+.12*rim,0.,1.);\n  if(side)hairLight+=.166*bottom-.14*(1.-smoothstep(-.2,.7,pos.z))*smoothstep(.39,.89,s);\n  if(kind==6.)hairLight-=.205*(1.-smoothstep(-.81,-.17,pos.y));\n  if(bangs)hairLight-=.30*smoothstep(.61,.975,s);\n  if(kind==6.)hairLight-=.078*bottom;\n  dye=mix(vec3(.553,.468,.411),vec3(.947,.899,.825),hairLight);\n  dye+=(seed-.52)*(.086+.043*bottom)+.02*sin(8.*s+seed*6.);\n  dye+=rim*vec3(.044,.068,.084);\n  if(side&&kind==5.)dye+=vec3(.025,.024,.013)*bottom;\n  shine=vec3(1.,.972,.89)*((.122*sheen+.082*panel)*(.34+.66*max(nl,0.))+.042*rim);\n  if(side)shine+=vec3(.82,.906,.985)*(.038*bottom+.105*shineEdge+.214*smoothstep(.831,.983,seed)*bottom);\n}\n",strandFragment="#version 300 es\nprecision highp float;\nprecision highp sampler2DShadow;\nuniform sampler2DShadow shade;\nin vec3 dye,shine,lightPos;\nin float coverage;\nout vec4 pixel;\nvoid main(){\n  float soft=texture(shade,vec3(lightPos.xy,lightPos.z-.004));\n  vec3 c=(.856+.144*soft)*dye+(.63+.37*soft)*shine;\n  c=mix(c,vec3(.88)+.12*(1.-exp(-8.333*(c-.88))),step(vec3(.88),c));\n  pixel=vec4(c,coverage);\n}\n";
const canvas=$('stage'),tabs=['model','photo'];
const cameraViews={
  portrait:[10.089825,7.45672,23.95148,8.1257388,3.401,0,0,0,-.079,.119],
  front:[0,1.3,0,13.4,3.331,.182,-.096,-.102,0,.026],
  side:[-81.5,8,2.25,8,3.21,0,-.11,-.087,0,0],
  back:[180,3,0,12,3.29,.165,-.125,-.151,0,0],
  close:[10.089825,7.45672,-.54852,8.1257388,2.286,0,0,0,.054,.414]
};
const views=Array.from(document.querySelectorAll('nav button'));
let current='model', selected='portrait', pose=[...cameraViews.portrait];
let dirty=false,ready=false,spin=false,hideHair=false,shadowDue=true;
let tween=null,prior=0,drawer=null,viewSize=600,offsetY=0;
const pressed=(el,b)=>el.setAttribute('aria-pressed',String(b));
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function basis(a,e,r){
  const rad=Math.PI/180; a*=rad; e*=rad; r*=rad;
  const ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e),cr=Math.cos(r),sr=Math.sin(r);
  const x=[ca,0,-sa],y=[-sa*se,ce,-ca*se],z=[sa*ce,se,ca*ce];
  const columns=[];
  for(let i=0;i<3;i++)columns.push(x[i]*cr+y[i]*sr,-x[i]*sr+y[i]*cr,z[i]);
  return {z,columns};
}
let loaded=0,displayed=-1;
const pendingBytes=25484764;
function progress(n){
  loaded+=n;
  const pct=Math.min(100,Math.floor(loaded/pendingBytes*100));
  if(displayed===pct)return;
  displayed=pct;
  $('wait').style.setProperty('--loaded',pct+'%');
  $('wait').textContent=pct===100?'準備畫面中…':'載入頭模　'+pct+'%';
}
async function loadBytes(url){
  const response=await fetch(url,{credentials:'omit'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const size=Number(response.headers.get('content-length'));
  if(!response.body||!size||size>pendingBytes||response.headers.has('content-encoding')){
    const data=new Uint8Array(await response.arrayBuffer());
    progress(data.byteLength);return data;
  }
  const data=new Uint8Array(size),reader=response.body.getReader();
  let begin=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    if(begin+value.byteLength>size)throw Error('Size mismatch');
    data.set(value,begin);
    begin+=value.byteLength;progress(value.byteLength);
  }
  if(begin!==size)throw Error('Incomplete asset');
  return data;
}

async function readGLB(){
  const raw=await loadBytes("Amber.glb?v=5ff4ce09eb");
  const h=new DataView(raw.buffer),n=h.getUint32(12,true);
  if(h.getUint32(0,true)!==0x46546c67||h.getUint32(8,true)!==raw.length)throw Error('Missing Amber GLB');
  const data=JSON.parse(new TextDecoder().decode(raw.subarray(20,20+n)));
  return [data,raw.subarray(28+n)];
}
async function init(){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:false});
  if(!gl)throw Error('WebGL 2');
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0,0,0,0);
  function program(src,names,vertexSource=vertex){
    const p=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,src]]){
      const s=gl.createShader(type);
      gl.shaderSource(s,source);
      gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s);gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const u={p};
    for(const k of names.split(' '))u[k]=gl.getUniformLocation(p,k);
    return u;
  }
  const scene=program(frag,'view sun span anchor center distanceTo depthOnly mapTex shade tint eye sunDir kind mapped section');
  const depth=program('#version 300 es\nprecision highp float;\nvoid main(){}','sun depthOnly');
  const fibres=program(strandFragment,'view sun span anchor center distanceTo shade eye sunDir width',strandVertex);
  async function readFibres(){
    const bytes=await loadBytes('silk.bin?v=96d9563f6f');
    const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let offset=0;
    function number(){const n=dv.getUint32(offset,true);offset+=4;return n;}
    const groups=number(),strips=[];
    if(groups!==5)throw Error('Hair sections');
    for(let j=0;j<groups;j++){
      const count=number(),length=number(),total=count*length;
      if(count<2||length<3||length>100||total*16>bytes.length-offset)throw Error('Hair data bounds');
      const source=new Uint32Array(bytes.buffer,bytes.byteOffset+offset,total*4);
      offset+=total*16;
      const pairs=new Uint32Array(total*8);
      for(let i=0;i<source.length;i+=4){
        for(let a=0;a<4;a++)pairs[i*2+a]=pairs[i*2+4+a]=source[i+a];
      }
      const indexBuffer=new Uint32Array(count*(2*length+1));
      for(let k=0,idx=0,b=0;k<count;k++){
        for(let v=0;v<2*length;v++)indexBuffer[b++]=idx++;
        indexBuffer[b++]=0xffffffff;
      }
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,pairs,gl.STATIC_DRAW);
      for(const [id,n,type,start] of [[0,3,gl.SHORT,0],[1,2,gl.UNSIGNED_BYTE,6],[2,4,gl.BYTE,8],[3,3,gl.BYTE,12],[4,1,gl.UNSIGNED_BYTE,15]]){
        gl.enableVertexAttribArray(id);gl.vertexAttribPointer(id,n,type,true,16,start);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indexBuffer,gl.STATIC_DRAW);
      strips.push({vao,count:indexBuffer.length});
    }
    gl.bindVertexArray(null);return strips;
  }
  const [[asset,bin],strips]=await Promise.all([readGLB(),readFibres().catch(e=>{console.warn(e);return [];})]);
  const white=gl.createTexture(),T=gl.TEXTURE_2D;
  gl.bindTexture(T,white);
  gl.texImage2D(T,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  const ext=gl.getExtension('EXT_texture_filter_anisotropic');
  const textures=await Promise.all(asset.images.map(async im=>{
    const b=asset.bufferViews[im.bufferView],start=b.byteOffset||0;
    const blob=new Blob([bin.subarray(start,start+b.byteLength)],{type:im.mimeType});
    const url=URL.createObjectURL(blob);
    const bitmap=await new Promise((res,rej)=>{
      const picture=new Image();
      picture.onload=()=>res(picture);picture.onerror=()=>rej(Error('Texture'));
      picture.src=url;
    });
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
    const tex=gl.createTexture();gl.bindTexture(T,tex);
    gl.texImage2D(T,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
    gl.generateMipmap(T);gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    if(ext)gl.texParameterf(T,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    URL.revokeObjectURL(url);return tex;
  }));
  const cache=new Map();
  function bind(id,target){
    const a=asset.accessors[id], b=asset.bufferViews[a.bufferView];
    let buf=cache.get(a.bufferView);
    if(!buf){
      buf=gl.createBuffer();cache.set(a.bufferView,buf);
      gl.bindBuffer(target,buf);
      gl.bufferData(target,bin,gl.STATIC_DRAW,b.byteOffset||0,b.byteLength);
    }else gl.bindBuffer(target,buf);
    return {count:a.count,type:a.componentType,offset:a.byteOffset||0,stride:b.byteStride||0};
  }
  const objects=[];
  for(const mesh of asset.meshes)for(const p of mesh.primitives){
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    for(const [index,k,size] of [[0,'POSITION',3],[1,'NORMAL',3],[2,'TEXCOORD_0',2]]){
      if(p.attributes[k]==null)continue;
      const a=bind(p.attributes[k],gl.ARRAY_BUFFER);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,size,a.type,false,a.stride,a.offset);
    }
    const idx=bind(p.indices,gl.ELEMENT_ARRAY_BUFFER);
    const mat=asset.materials[p.material], kind=parseInt(mat.name,10);
    const pm=mat.pbrMetallicRoughness||{},tex=pm.baseColorTexture;
    const rgb=(pm.baseColorFactor||[1,1,1,1]).slice(0,3);
    const sampled=kind===20&&/Locks/.test(mesh.name);
    const section=kind===20&&!sampled?parseInt(mesh.name,10)||0:0;
    objects.push({vao,kind,idx,sampled,section,tex:tex?textures[asset.textures[tex.index].source]:white,rgb});
  }
  gl.bindVertexArray(null);
  const light=basis(-34,49,0),D=Math.min(2048,gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const shadow=gl.createTexture();
  gl.bindTexture(T,shadow);gl.texStorage2D(T,1,gl.DEPTH_COMPONENT24,D,D);
  gl.texParameteri(T,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(T,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
  gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindTexture(T,null);
  const fb=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,T,shadow,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Depth target');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  function drawList(lit){
    for(const o of objects){
      if((hideHair&&o.kind===20)||(lit&&strips.length&&o.sampled))continue;
      if(lit){
        gl.uniform1i(scene.kind,o.kind);gl.uniform3fv(scene.tint,o.rgb);
        gl.uniform1i(scene.section,strips.length?o.section:0);
        if(o.section&&strips.length){
          gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        }else gl.disable(gl.BLEND);
        gl.uniform1i(scene.mapped,o.tex===white?0:1);
        gl.bindTexture(T,o.tex);
      }
      gl.bindVertexArray(o.vao);
      gl.drawElements(gl.TRIANGLES,o.idx.count,o.idx.type,o.idx.offset);
    }
    gl.bindVertexArray(null);
  }
  return function draw(){
    if(shadowDue){
      gl.useProgram(depth.p);gl.uniformMatrix3fv(depth.sun,false,light.columns);gl.uniform1i(depth.depthOnly,1);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(T,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.viewport(0,0,D,D);gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);
      drawList(false);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);shadowDue=false;
    }
    gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const [az,el,roll,d,s,cx,cy,cz,x,y]=pose;
    const cam=basis(az,el,roll),ctr=[cx,cy,cz];
    gl.useProgram(scene.p);
    gl.uniformMatrix3fv(scene.view,false,cam.columns);gl.uniformMatrix3fv(scene.sun,false,light.columns);
    gl.uniform2f(scene.span,s*w/viewSize,s*h/viewSize);gl.uniform2f(scene.anchor,x*viewSize/w,(y*viewSize+offsetY)/h);
    gl.uniform3fv(scene.center,ctr);gl.uniform1f(scene.distanceTo,d);gl.uniform1i(scene.depthOnly,0);
    gl.uniform1i(scene.mapTex,0);gl.uniform1i(scene.shade,1);
    gl.uniform3fv(scene.eye,ctr.map((c,i)=>c+cam.z[i]*d));gl.uniform3fv(scene.sunDir,light.z);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(T,shadow);gl.activeTexture(gl.TEXTURE0);
    drawList(true);gl.disable(gl.BLEND);
    if(!hideHair&&strips.length){
      gl.useProgram(fibres.p);
      gl.uniformMatrix3fv(fibres.view,false,cam.columns);gl.uniformMatrix3fv(fibres.sun,false,light.columns);
      gl.uniform2f(fibres.span,s*w/viewSize,s*h/viewSize);gl.uniform2f(fibres.anchor,x*viewSize/w,(y*viewSize+offsetY)/h);
      gl.uniform3fv(fibres.center,ctr);gl.uniform1f(fibres.distanceTo,d);gl.uniform1f(fibres.width,canvas.width);
      gl.uniform3fv(fibres.eye,ctr.map((c,i)=>c+cam.z[i]*d));gl.uniform3fv(fibres.sunDir,light.z);
      gl.uniform1i(fibres.shade,1);
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      for(const strip of strips){
        gl.bindVertexArray(strip.vao);
        gl.drawElements(gl.TRIANGLE_STRIP,strip.count,gl.UNSIGNED_INT,0);
      }
      gl.bindVertexArray(null);gl.disable(gl.BLEND);
    }
  };
}
function repaint(){
  if(!dirty&&ready&&current==='model'){
    dirty=true;requestAnimationFrame(frame);
  }
}
function frame(t){
  dirty=false;
  if(current!=='model')return;
  if(tween){
    let k=clamp((t-tween.t)/tween.duration,0,1);
    const f=k*k*(3-2*k);
    pose=tween.from.map((v,i)=>v+(tween.to[i]-v)*f);
    if(k>=1)tween=null;
  }else if(spin)pose[0]+=Math.min(100,Math.max(0,t-prior))*.014;
  prior=t;
  $('azimuth').textContent=String((Math.round(pose[0])%360+360)%360).padStart(3,'0')+'°';
  drawer();
  if(tween||spin)repaint();
}
function resize(){
  const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;
  const dpr=Math.min(devicePixelRatio||1,2.5,Math.sqrt(3850000/(w*h)));
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const portraitPhone=w<=720&&h>w,narrow=w<=1010&&h>w*.88;
  viewSize=portraitPhone?Math.min(w*1.08,h-205):Math.min(w*.992,h*(h<541?.825:(narrow?.88:.908)));
  viewSize=Math.max(100,viewSize);offsetY=portraitPhone?64:25;
  repaint();
}
function setView(key){
  selected=key;for(const el of views)pressed(el,key===el.dataset.view);
}
function shift(next,snap=false){
  const desired=next.slice();
  desired[0]=pose[0]+((next[0]-pose[0]+180)%360+360)%360-180;
  if(snap||!ready||reduced.matches){pose=desired;tween=null;}
  else tween={from:pose.slice(),to:desired,t:performance.now(),duration:clamp(355+Math.abs(pose[0]-desired[0])*1.35,355,630)};
  repaint();
}
function setSpin(active){
  spin=active;pressed($('spin'),active);
  if(active){
    setView(null);
    shift([pose[0],6.2,0,13,hideHair?2.96:3.79,hideHair?0:.27,-.113,-.17,0,0]);
    prior=performance.now();
  }
}
function preset(key,snap=false){
  setSpin(false);setView(key);shift(cameraViews[key],snap);
}
function hair(hidden){
  hideHair=hidden;shadowDue=true;pressed($('hair'),hidden);
  $('slash').style.display=hidden?'':'none';
  const label=hidden?'顯示頭髮':'隱藏頭髮';
  $('hair').title=label+'　H';$('hair').setAttribute('aria-label',label);
  repaint();
}
function reset(){hair(false);preset('portrait');}
function interrupt(){
  tween=null;setSpin(false);setView(null);$('hint').classList.add('gone');
}
function turn(dx,dy){
  const r=pose[2]*Math.PI/180;
  pose[0]-=dx*Math.cos(r)+dy*Math.sin(r);
  pose[1]=clamp(pose[1]+dy*Math.cos(r)-dx*Math.sin(r),-89.9,89.9);repaint();
}
function pan(dx,dy){
  pose[8]+=2*dx/viewSize;pose[9]-=2*dy/viewSize;repaint();
}
function zoom(scale,x=canvas.clientWidth*.5,y=(canvas.clientHeight-offsetY)*.5){
  const next=clamp(pose[4]*scale,.535,5.35),k=pose[4]/next;
  const a=(2*x-canvas.clientWidth)/viewSize,b=(canvas.clientHeight-offsetY-2*y)/viewSize;
  pose[8]=k*pose[8]+a*(1-k);pose[9]=k*pose[9]+b*(1-k);
  pose[4]=next;repaint();
}
function connect(){
  for(const el of views)el.onclick=()=>preset(el.dataset.view);
  $('home').onclick=reset;
  $('spin').onclick=()=>setSpin(!spin);
  $('hair').onclick=()=>hair(!hideHair);
  $('plus').onclick=()=>{interrupt();zoom(.801);};
  $('minus').onclick=()=>{interrupt();zoom(1/.801);};
  const pts=new Map();
  function pair(){
    const a=Array.from(pts.values()),b=a[1]||a[0];
    return [(a[0].x+b.x)*.5,(a[0].y+b.y)*.5,Math.max(1,Math.hypot(a[0].x-b.x,a[0].y-b.y))];
  }
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(pts.size>=2)return;
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.button!==0||e.shiftKey});
    if(spin)setSpin(false);
  };
  canvas.onpointermove=e=>{
    const p=pts.get(e.pointerId);if(!p)return;
    const a=pair();
    p.x=e.clientX;p.y=e.clientY;
    const b=pair(),dx=b[0]-a[0],dy=b[1]-a[1];
    if(!dx&&!dy&&a[2]===b[2])return;
    interrupt();
    if(pts.size>1){zoom(a[2]/b[2],a[0],a[1]);pan(dx,dy);}
    else if(p.pan)pan(dx,dy);
    else {const k=clamp(pose[4]/3.08,.48,1.17)*174/viewSize;turn(dx*k,dy*k);}
  };
  canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>pts.delete(e.pointerId);
  canvas.onwheel=e=>{
    e.preventDefault();interrupt();
    const d=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?700:1);
    zoom(Math.exp(clamp(d*(e.ctrlKey?.008:.00118),-.26,.26)),e.clientX,e.clientY);
  };
  canvas.ondblclick=()=>preset(pose[4]>2.53?'close':'portrait');
  if(navigator.maxTouchPoints&&matchMedia('(pointer:coarse)').matches)$('hint').textContent='單指旋轉　雙指縮放或平移';
  setTimeout(()=>$('hint').classList.add('gone'),8400);
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||current!=='model')return;
    const key=e.key.toLowerCase();
    const arrows={arrowleft:[-8,0],arrowright:[8,0],arrowup:[0,-6],arrowdown:[0,6]};
    if(Object.hasOwn(arrows,key)){interrupt();turn(...arrows[key]);}
    else if('012345'.includes(key)&&key.length===1)key==='0'?reset():preset(views[Number(key)-1].dataset.view);
    else if(key==='h')hair(!hideHair);
    else if(key==='r')setSpin(!spin);
    else if(key==='='||key==='+')$('plus').click();
    else if(key==='-')$('minus').click();
    else if(key==='escape')reset();
    else return;
    e.preventDefault();
  });
}
function showImage(){if(!$('poster').hasAttribute('src'))$('poster').src='portrait.png?v=317e41fff9';}
function tab(key){
  if(key==='model'&&$('model').disabled)key='photo';
  for(const id of tabs)pressed($(id),id===key);
  current=key;
  $('still').hidden=key!=='photo';

  $('tools').hidden=key!=='model';
  canvas.tabIndex=key==='model'?0:-1;
  if(key==='photo')showImage('poster','portraitImage');

  if(key!=='model')setSpin(false);
  else repaint();
}
function portraitMode(){
  const el=$('poster');
  let start,ox=.5,oy=.5;
  function magnify(z,x=.5,y=.5){
    const k=Math.min(innerWidth,innerHeight);
    ox=clamp(x,.013,.987);oy=clamp(y,.013,.987);
    const scale=Math.max(2.22,Math.min(innerWidth/innerHeight,innerHeight/innerWidth)*2.6);
    const dx=(.5-ox)*(scale-1)*k,dy=(.5-oy)*(scale-1)*k;
    el.style.transform=z?'translate('+dx+'px,'+dy+'px) scale('+scale+')':'';
    el.classList.toggle('expanded',z);
    if(!$('model').disabled)$('caption').textContent=z?'拖動睇細節　·　點圖還原':'Blender 髮絲渲染　·　點圖放大';
  }
  el.onpointerdown=e=>{
    el.setPointerCapture(e.pointerId);
    start={x:e.clientX,y:e.clientY,ox,oy,zoom:el.classList.contains('expanded'),drag:false};
  };
  el.onpointermove=e=>{
    if(!start||!start.zoom)return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if((dx*dx+dy*dy)>16)start.drag=true;
    if(start.drag){
      const k=Math.min(innerWidth,innerHeight)*1.35;
      magnify(true,start.ox-dx/k,start.oy-dy/k);
    }
  };
  el.onpointerup=e=>{
    if(start&&!start.drag){
      const k=Math.min(innerWidth,innerHeight);
      magnify(!start.zoom,.5+(e.clientX-innerWidth*.5)/k,.5+(e.clientY-innerHeight*.5)/k);
    }
    start=null;
  };
  el.onpointercancel=()=>start=null;
  window.addEventListener('resize',()=>magnify(false));
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&current==='photo')magnify(false);
  });
}
function fail(e){
  console.error(e);ready=false;
  $('model').disabled=true;$('model').title='需要 WebGL 2';
  $('wait').hidden=true;
  $('caption').textContent='3D 未能載入　·　目前顯示 Blender 渲染';
  if(current==='model')tab('photo');
}
function route(){
  const hash=location.hash.slice(1);
  const key=Object.hasOwn(cameraViews,hash)?hash:'portrait';
  preset(key,true);
  if(hash==='bare') {preset('front',true);hair(true);}
  tab(tabs.includes(hash)?hash:'model');
}
for(const id of tabs)$(id).onclick=()=>tab(id);
resize();connect();portraitMode();route();
window.addEventListener('hashchange',route);
window.addEventListener('resize',resize);
canvas.addEventListener('webglcontextlost',fail);
init().then(draw=>{
  drawer=draw;ready=true;
  $('wait').hidden=true;
  if(current==='model')frame(performance.now());
}).catch(fail);

