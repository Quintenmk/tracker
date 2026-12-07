import * as T from "./three.js";

// Coordinates match the Versa tower, camera and press-arm pivots on the gym floor.
export function chestRenderer(host) {
  const renderer = new T.WebGLRenderer({alpha:true, antialias:true, powerPreference:"low-power"});
  const canvas = renderer.domElement;
  canvas.style.cssText = "position:absolute;inset:0;pointer-events:none";
  host.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const ray = new T.Raycaster(), model = new T.Group(), frame = new T.Group();
  scene.add(model, new T.HemisphereLight(0xfff4da, 0x879995, 2));
  model.add(frame);
  const light = new T.DirectionalLight(0xfff4dc, 2.8);
  light.position.set(-2,4,3);
  scene.add(light);
  const box = new T.BoxGeometry(), cylinder = new T.CylinderGeometry(1,1,1,20);
  const materials = new Map(), textures = [];
  function material(color) {
    if (!materials.has(color)) materials.set(color,new T.MeshStandardMaterial({
      color, roughness:color===steel ? .32 : .68, metalness:color===steel ? .62 : .1
    }));
    return materials.get(color);
  }
  const steel=0xa7b0b0, graphite=0x323838, rubber=0x202827, yellow=0xffbc28;
  function mesh(parent, geometry, color, pos, size, kind) {
    const m=new T.Mesh(geometry,material(color));
    m.position.set(...pos); m.scale.set(...size); m.userData.kind=kind;
    parent.add(m); return m;
  }
  function bar(parent,a,b,r,color,kind="machine") {
    const v=new T.Vector3(...a), delta=new T.Vector3(...b).sub(v);
    const m=mesh(parent,cylinder,color,v.addScaledVector(delta,.5).toArray(),[r,delta.length(),r],kind);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    return m;
  }
  // Rounded bonded pads share a beveled perimeter under the station lighting.
  const padShape=new T.Shape();
  padShape.moveTo(-.38,-.47); padShape.lineTo(.38,-.47);
  padShape.quadraticCurveTo(.47,-.47,.47,-.36); padShape.lineTo(.47,.36);
  padShape.quadraticCurveTo(.47,.47,.36,.47); padShape.lineTo(-.36,.47);
  padShape.quadraticCurveTo(-.47,.47,-.47,.36); padShape.lineTo(-.47,-.36);
  padShape.quadraticCurveTo(-.47,-.47,-.38,-.47);
  const pad=new T.ExtrudeGeometry(padShape,{depth:.8,bevelThickness:.1,bevelSize:.025,bevelSegments:3});
  pad.center();
  const seatX=-.23;
  for (const z of [-.48,.46]) bar(frame,[-.57,.07,z],[z<0?.69:.11,.07,z],.045,steel);
  bar(frame,[seatX,.07,.5],[seatX,.07,-.5],.045,steel);
  bar(frame,[seatX,.07,-.3],[seatX,.42,.18],.05,steel);
  bar(frame,[seatX,.09,-.18],[seatX,1.3,-.31],.04,steel);
  bar(frame,[seatX,.81,-.29],[.45,.81,-.52],.04,steel);
  for(const [y,z,w,h,d,tilt] of [[.43,.16,.37,.09,.38,0],[.83,-.16,.35,.64,.10,-.22],[1.26,-.26,.27,.19,.09,-.22]]) {
    const seat=y===.43;
    mesh(frame,pad,rubber,[seatX,y,z],seat ? [w,d,h] : [w,h,d],"machine").rotation.x=seat ? -Math.PI/2 : tilt;
  }
  const arms=[];
  for(const side of [-1,1]) {
    const x=seatX+side*.32, arm=new T.Group();
    frame.add(arm); arms.push(arm); arm.position.set(x,.13,.46);
    bar(frame,[x,.07,-.48],[x,.13,.46],.04,steel);
    bar(arm,[0,0,0],[side*.04,.49,-.30],.037,steel);
    bar(arm,[side*.04,.49,-.30],[side*.04,.92,-.32],.034,steel);
    bar(arm,[side*.04,.90,-.32],[-side*.14,.90,-.24],.035,rubber);
  }
  for(const x of [.27,.69]) bar(model,[x,.09,-.48],[x,1.53,-.48],.035,steel,"stack");
  for(const x of [.39,.57]) bar(model,[x,.09,-.42],[x,1.53,-.42],.012,steel,"stack");
  for(const y of [.08,1.55]) mesh(model,box,graphite,[.48,y,-.42],[.5,.1,.34],"stack");
  const pin=mesh(model,cylinder,yellow,[.48,0,-.28],[.024,.08,.024],"stack");
  pin.rotation.x=Math.PI/2;
  const addon=mesh(model,box,yellow,[.48,0,-.30],[.13,.027,.055],"addon");
  const plates=new T.Group(); model.add(plates);
  let signature, detail, configured, locked, floor;
  function clearRows() {
    for(const row of plates.children) row.material[4].dispose();
    plates.clear();
    textures.splice(0).forEach(t=>t.dispose());
  }
  function buildRows(weights,paired,unit,count,pitch) {
    clearRows();
    for(let i=0;i<count;i++) {
      const label=document.createElement("canvas"); label.width=512; label.height=64;
      const ctx=label.getContext("2d");
      ctx.fillStyle="#333a39"; ctx.fillRect(0,0,512,64);
      ctx.fillStyle="#eff1e9"; ctx.font="bold 34px system-ui"; ctx.textBaseline="middle";
      if(paired?.[i]!=null) ctx.fillText(paired[i]+" "+(unit==="kg"?"lb":"kg"),12,32);
      if(weights?.[i]!=null) ctx.fillText(weights[i]+" "+unit,288,32);
      ctx.fillStyle="#111716"; ctx.beginPath(); ctx.arc(256,32,12,0,Math.PI*2); ctx.fill();
      const map=new T.CanvasTexture(label); map.colorSpace=T.SRGBColorSpace; textures.push(map);
      const side=material(graphite), face=new T.MeshBasicMaterial({map});
      const row=new T.Mesh(box,[side,side,side,side,face,side]);
      row.scale.set(.35,pitch*.90,.222); row.position.set(.48,0,-.42);
      row.userData={kind:"plate",index:i}; plates.add(row);
    }
  }
  function render(options,pose,station,width,height) {
    const setup=options.equipmentSetup;
    floor=options.view==="floor";
    configured=!!setup; locked=["active","confirm"].includes(options.phase);
    detail=options.view==="stack" || !!options.equipmentFocus;
    const weights=setup?.rows ?? options.weights, paired=setup?.pairedRows ?? options.pairedWeights;
    const count=weights?.length || options.plateCount || 16, unit=setup?.unit ?? options.unit;
    const key=JSON.stringify([count,weights,paired,unit]), pitch=Math.min(.045,.78/count);
    if(key!==signature) {buildRows(weights,paired,unit,count,pitch); signature=key;}
    const index=configured ? setup.rowIndex : options.plateIndex, position=options.armPosition ?? 0;
    const y=i=>.16+(count-i-.5)*pitch;
    const motion=configured ? options.adjustment : options.pinMotion;
    plates.children.forEach((plate,i)=>plate.position.y=y(i)+(index!=null && i<=index ? position*.065 : 0));
    pin.visible=Number.isInteger(index) && index>=0;
    pin.position.set(.48,y(motion?.row ?? index ?? 0)+position*.065,-.276+(motion?.offset ?? 0));
    addon.visible=configured ? setup.trimCount>1 : !!options.hasAddOn;
    addon.position.set((setup?.trimIndex || options.addOnActive) ? .55 : .41,y(0)+.07,-.29);
    arms.forEach(arm=>arm.rotation.x=position*.26);
    frame.visible=!detail;
    model.position.set(station.x,0,station.z);
    const [x,t,z,angle,distance,elevation,scale,fx,fy]=pose;
    camera.position.set(x+distance*Math.sin(angle),t+elevation,z+distance*Math.cos(angle));
    camera.lookAt(x,t,z); camera.aspect=width/height;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(height/(2*distance*scale)));
    camera.setViewOffset(width,height,(.5-fx)*width,(.5-fy)*height,width,height);
    if(canvas.clientWidth && (canvas.width!==Math.floor(width*renderer.getPixelRatio()) || canvas.height!==Math.floor(height*renderer.getPixelRatio()))) renderer.setSize(width,height,false);
    renderer.render(scene,camera);
  }
  function hit(x,y) {
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(x-rect.left)/rect.width-1,y:1-2*(y-rect.top)/rect.height},camera);
    const mesh=ray.intersectObjects(model.children,true).find(({object})=>object.visible && object.parent.visible && (frame.visible || !arms.includes(object.parent)))?.object;
    if(!mesh || (!frame.visible && arms.includes(mesh.parent))) return null;
    if(floor) return {kind:"machine",stationId:"chest-press"};
    let {kind,index}=mesh.userData;
    if(mesh===pin && detail) {kind="plate"; index=plates.children.reduce((best,p,i,a)=>Math.abs(p.position.y-pin.position.y)<Math.abs(a[best].position.y-pin.position.y)?i:best,0);}
    if(kind==="plate" && !detail) kind="stack";
    if(configured && kind!=="machine") kind=kind==="plate"?"equipment-row":"equipment";
    if(locked) kind="machine";
    return {kind,index,stationId:"chest-press"};
  }
  function screenPoint(kind,index,visible=()=>true) {
    const rect=canvas.getBoundingClientRect();
    let result=null;
    model.traverseVisible(mesh=>{
      if(result || !mesh.isMesh) return;
      const p=mesh.getWorldPosition(new T.Vector3()).project(camera);
      const x=rect.left+(p.x+1)*rect.width/2, y=rect.top+(1-p.y)*rect.height/2;
      if(x<rect.left || x>=rect.right || y<rect.top || y>=rect.bottom) return;
      const picked=hit(x,y);
      if(picked?.kind===kind && (typeof index!=="number" || picked.index===index) && visible(x,y)) result={x,y};
    });
    return result;
  }
  function dispose() {
    clearRows(); materials.forEach(m=>m.dispose()); box.dispose(); cylinder.dispose(); pad.dispose();
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
  }
  return {render,hit,screenPoint,dispose,canvas};
}
