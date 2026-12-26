// DeepSeek 40K · web preview. The rig and the idle track are shared with the portrait gallery.
const el = query => document.querySelector(query)
const all = query => [...document.querySelectorAll(query)]
const pressed = (button, on) => button.setAttribute('aria-pressed', String(on))
const item = {"file":"xiii-7dc65263e38b.bin","sha":"3923edf81fd568ad0c0787409cd8a7618353e40602558031127a23fd8c320e5e","raw":47328476,"bytes":19005978}
const poses = {file:'../../luna/app/poses-40a26d214035.bin', raw:331020, sha:'5618d98256641fc6f0c5b1d4d1ac15ace0ccaefb651e70785e75b8258bb903b8'}
const progress = el('progress')
const note = el('#progress')
const mount = el('#space')
const reduced = matchMedia('(prefers-reduced-motion:reduce)')
const tab = name => {
  for(const b of all('[data-tab]')) pressed(b, b.dataset.tab === name)
  for(const group of all('.groups section')) group.classList.toggle('selected', group.id === name)
}
for(const b of all('[data-tab]')) b.onclick = () => tab(b.dataset.tab)
el('#about').onclick = () => el('dialog').showModal()
el('#retry').onclick = () => location.reload()
el('#focus').onclick = () => {
  const full = document.body.classList.toggle('focus')
  const b = el('#focus')
  pressed(b, full)
  b.setAttribute('aria-label', b.title = full ? '顯示選項' : '放大預覽')
  b.querySelector('use').setAttribute('href', full ? '#shrink' : '#expand')
}
window.addEventListener('keydown', ev => {
  if(ev.key === 'Escape' && document.body.classList.contains('focus') && !el('dialog').open) el('#focus').click()
})
function fail(e) {
  console.error(e)
  document.body.dataset.ready = 'error'
  el('#loader').hidden = false
  el('#retry').hidden = false
  progress.hidden = true
  note.textContent = e.message === 'webgl' ? '請開啟 WebGL 2 或換個瀏覽器' : '未能載入 3D 模型'
}
async function readFile({file,raw,bytes,sha}) {
  const res = await fetch(file)
  if(!res.ok) throw Error(file+' '+res.status)
  let n = 0
  const input = bytes ? res.body.pipeThrough(new TransformStream({
    transform(chunk,out) {
      out.enqueue(chunk)
      n += chunk.byteLength
      progress.value = Math.min(85, 85*n/bytes)
      note.textContent = '載入裝甲模型　'+Math.round(progress.value)+'%'
    }
  })) : res.body
  const stream = input.pipeThrough(new DecompressionStream('gzip'))
  const bin = await new Response(stream).arrayBuffer()
  if(bin.byteLength !== raw) throw Error('Incomplete model')
  const checksum = new Uint8Array(await crypto.subtle.digest('SHA-256',bin))
  if(Array.from(checksum,x=>x.toString(16).padStart(2,'0')).join('') !== sha) throw Error('File checksum mismatch')
  return bin
}
// Target, yaw, pitch, minimum height and minimum width are in the model's coordinates.
const presets = {
  front:  [[.06,1.265,0], 15,3,3.19,1.95],
  head:   [[0,2.02,.035], 2,3,.61,.54],
  breast: [[0,1.63,.15], -18,4,1.38,1.47],
  side:   [[0,1.265,-.18], 90,3,3.19,1.82],
  back:   [[0,1.68,-.2], 165,8,2.04,1.79],
  tail:   [[.43,1.05,-.4], 139,10,1.47,1.42]
}
async function init(){
  const [T,buf,keys] = await Promise.all([import('./engine-46ca29b7e60e.js'),readFile(item),readFile(poses)])
  note.textContent = '準備鏡頭同表情'
  progress.value = 90
  const loader = new T.GLTFLoader().register(parser => new T.VRMLoaderPlugin(parser))
  const gltf = await loader.parseAsync(buf,'')
  const model = gltf.userData.vrm
  if(!model) throw Error('Missing VRM')
  let renderer
  try { renderer = new T.WebGLRenderer({alpha:true,antialias:true}) } catch { throw Error('webgl') }
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.AgXToneMapping
  renderer.toneMappingExposure = 1.45
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label','肥魚極限戰士 3D 預覽')
  canvas.addEventListener('webglcontextlost',()=>fail(Error('WebGL context lost')))
  mount.append(canvas)
  const scene = new T.Scene()
  scene.add(new T.HemisphereLight(0xf4f7ff,0xc5c4d8,1.6))
  for(const [color,power,x,y,z] of [[0xffecdb,2.95,-3,4.3,4],[0xdfeaff,.9,3,1,2],[0xa9d4ff,3.45,4,3,-4],[0xffc279,1.85,-4,2,-3]]) {
    const light = new T.DirectionalLight(color,power)
    light.position.set(x,y,z)
    scene.add(light)
  }
  scene.add(model.scene)
  // Preserve the painted face colours under the metallic armour's studio lights.
  const shaded = new Set()
  model.scene.traverse(o=>{
    if(!o.isMesh) return
    o.frustumCulled = false
    for(const mat of [o.material].flat()){
      if(shaded.has(mat) || !mat.name.startsWith('Feiyu') || !mat.map || !mat.emissive) continue
      shaded.add(mat)
      const eye = mat.name.includes('Iris')
      const hair = mat.name.includes('Hair')
      mat.toneMapped = false
      mat.roughness = hair ? .78 : 1
      mat.emissiveMap = mat.map
      const paint = eye ? .86 : hair ? .34 : .58
      mat.emissive.setRGB(paint,paint,paint)
      mat.color.multiplyScalar(eye ? .085 : hair ? .54 : .31)
    }
  })
  scene.updateMatrixWorld(true)
  model.update(0)
  scene.updateMatrixWorld(true)
  const parts = {}
  for(const [id,num] of Object.entries({halo:'25',pack:'24',vows:'26'})){
    const index = gltf.parser.json.nodes.findIndex(n=>n.name?.startsWith(num+' |'))
    if(index < 0) throw Error('Missing part '+id)
    parts[id] = await gltf.parser.getDependency('node',index)
  }
  const avatar = {
    humanoid:model.humanoid, scene:model.scene, lookAt:model.lookAt,
    expressionManager:model.expressionManager, update: t => model.update(t),
    springBoneManager:model.springBoneManager || {joints:[]}
  }
  avatar.lookAt.autoUpdate = false
  // The shared pose data contains five tracks for the winged character.
  // Keep the extra transforms outside this avatar and its skeleton.
  const detached = new T.Group(), map = new Map()
  for(const name of ['Wing.L.Shoulder','Wing.R.Shoulder','Wing.L.Elbow','Wing.R.Elbow','Scale.Anchor']){
    const aux = new T.Object3D()
    detached.add(aux)
    map.set(name,aux)
  }
  const rig = T.createRig({avatar,map},{},new Int16Array(keys))
  const camera = new T.OrthographicCamera(-1,1,1,-1,.01,40)
  const orbit = new T.OrbitControls(camera,canvas)
  orbit.minZoom = .55
  orbit.maxZoom = 7
  orbit.autoRotateSpeed = 1.35
  orbit.screenSpacePanning = true
  orbit.maxPolarAngle = Math.PI * .91
  orbit.minPolarAngle = Math.PI * .08
  const phase = 1.05
  let elapsed = phase, playing = !reduced.matches, dirty = true
  let angle = '', expression = 'auto', halo = true
  const setDirty = () => { dirty = true }
  orbit.addEventListener('change',setDirty)
  const contact = document.createElement('canvas')
  contact.width = contact.height = 128
  const ctx = contact.getContext('2d')
  const v = ctx.createRadialGradient(64,64,0,64,64,64)
  v.addColorStop(0,'rgba(1,4,11,0.8)')
  v.addColorStop(.53,'rgba(0,5,14,0.44)')
  v.addColorStop(1,'rgba(0,4,12,0)')
  ctx.fillStyle = v
  ctx.fillRect(0,0,128,128)
  const mat = new T.MeshBasicMaterial({map:new T.CanvasTexture(contact),transparent:true,depthWrite:false})
  const floor = new T.Mesh(new T.PlaneGeometry(2.16,1.45),mat)
  floor.rotation.x = -Math.PI/2
  floor.position.set(0,-.035,0)
  scene.add(floor)
  function resize(){
    const w = Math.max(1,mount.clientWidth), h = Math.max(1,mount.clientHeight)
    const ratio = w/h
    const [, , , height, width] = presets[angle]
    const full = angle === 'front' || angle === 'side'
    const margin = full && h < 810 ? Math.max(1,Math.min(1.2, .835*h / Math.max(1,h-118))) : 1
    const span = Math.max(width/ratio, height*margin)
    camera.left = -ratio*span/2
    camera.right = -camera.left
    camera.top = span/2
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(2100000/(w*h))))
    renderer.setSize(w,h,false)
    dirty = true
  }
  function setCamera(name){
    angle = name
    const [center,yaw,pitch] = presets[angle]
    const radians = T.MathUtils.degToRad
    const direction = new T.Vector3(0,0,6).applyEuler(new T.Euler(-radians(pitch),radians(yaw),0,'YXZ'))
    orbit.target.fromArray(center)
    camera.zoom = 1
    camera.position.copy(orbit.target).add(direction)
    camera.lookAt(orbit.target)
    floor.visible = name === 'front' || name === 'side'
    orbit.update()
    resize()
    for(const b of all('[data-camera]')) pressed(b,b.dataset.camera === angle)
  }
  function setExpression(name){
    expression = name
    for(const b of all('[data-expression]')) pressed(b,b.dataset.expression === name)
    dirty = true
  }
  function setSpin(on){
    orbit.autoRotate = on
    pressed(el('#spin'),on)
    dirty = true
  }
  function setPlay(on){
    playing = on
    const b = el('#play')
    pressed(b,on)
    b.querySelector('span').textContent = on ? '暫停' : '播放'
    b.querySelector('use').setAttribute('href',on?'#hold':'#go')
    dirty = true
  }
  function setParts(){
    parts.halo.visible = halo && parts.pack.visible
    el('[data-part=halo]').disabled = !parts.pack.visible
    for(const b of all('[data-part]')) pressed(b,parts[b.dataset.part].visible)
    dirty = true
  }
  function saveView(){
    const u = new URL(location.href)
    u.hash = angle === 'front' ? '' : angle
    if(expression === 'auto') u.searchParams.delete('e')
    else u.searchParams.set('e',expression)
    history.replaceState(null,'',u)
  }
  function readView(){
    const name = location.hash.slice(1), expr = new URLSearchParams(location.search).get('e')
    setCamera(name === 'face' ? 'head' : Object.hasOwn(presets,name) ? name : 'front')
    setExpression(all('[data-expression]').some(b => b.dataset.expression === expr) ? expr : 'auto')
  }
  el('#play').onclick = ()=>setPlay(!playing)
  el('#spin').onclick = ()=>setSpin(!orbit.autoRotate)
  orbit.addEventListener('start',()=>setSpin(false))
  el('#reset').onclick = ()=>{
    elapsed = phase
    halo = parts.pack.visible = parts.vows.visible = true
    setParts()
    setSpin(false)
    setPlay(!reduced.matches)
    setCamera('front')
    setExpression('auto')
    saveView()
    tab('camera')
  }
  for(const b of all('[data-camera]')) b.onclick = ()=>{
    setSpin(false)
    setCamera(b.dataset.camera)
    saveView()
  }
  for(const b of all('[data-expression]')) b.onclick = ()=>{
    setExpression(b.dataset.expression)
    saveView()
  }
  for(const b of all('[data-part]')) b.onclick = ()=>{
    const name = b.dataset.part
    if(name === 'halo') halo = !halo
    else parts[name].visible = !parts[name].visible
    setParts()
  }
  window.addEventListener('hashchange', readView)
  readView()
  setParts()
  setPlay(playing)
  const watcher = new ResizeObserver(resize)
  watcher.observe(mount)
  const length = T.trackLength('Idle')
  let previous = performance.now()
  function paint(dt){
    if(playing) elapsed = (elapsed+dt)%length
    if(orbit.autoRotate) orbit.update(dt)
    rig.step('Idle',elapsed,expression,dt)
    scene.updateMatrixWorld(true)
    renderer.render(scene,camera)
    dirty = false
  }
  function frame(now){
    const dt = Math.min(.06,Math.max(0,(now-previous)/1000))
    previous = now
    if(!document.hidden && (dirty || playing || orbit.autoRotate)) paint(dt)
    requestAnimationFrame(frame)
  }
  paint(0)
  progress.value = 100
  el('#loader').hidden = true
  document.body.dataset.ready = 'true'
  requestAnimationFrame(frame)
}
init().catch(fail)
