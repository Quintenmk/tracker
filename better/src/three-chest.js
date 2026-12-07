import * as T from "./three.js";

// Coordinates match the Versa tower, camera and press-arm pivots on the gym floor.
export function chestRenderer(host) {
  const renderer = new T.WebGLRenderer({alpha:true, antialias:true, powerPreference:"low-power"});
  const canvas = renderer.domElement;
  canvas.style.cssText = "position:absolute;inset:0;pointer-events:none";
  host.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const ray = new T.Raycaster(), model = new T.Group(), frame = new T.Group();
  scene.add(model, new T.HemisphereLight(0xfff4da, 0x879995, 2));
  model.add(frame);
  const light = new T.DirectionalLight(0xfff4dc, 2.8);
  light.position.set(-2,4,3);
  scene.add(light);
  const box = new T.BoxGeometry(), cylinder = new T.CylinderGeometry(1,1,1,20);
  const knob=new T.SphereGeometry(1,20,12);
  const railPath=new T.CatmullRomCurve3([
    [0,0,0],[.008,.15,-.13],[.036,.36,-.23],[.046,.59,-.31],[.045,.90,-.32]
  ].map(p=>new T.Vector3(...p)));
  const armTube=new T.TubeGeometry(railPath,24,.035,12,false);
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
  padShape.quadraticCurveTo(.47,-.47,.47,-.36); padShape.lineTo(.405,.35);
  padShape.quadraticCurveTo(.395,.47,.29,.47); padShape.lineTo(-.29,.47);
  padShape.quadraticCurveTo(-.395,.47,-.405,.35); padShape.lineTo(-.47,-.36);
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
    mesh(arm,armTube,steel,[0,0,0],[side,1,1],"machine");
    bar(frame,[x-.052,.13,.46],[x+.052,.13,.46],.059,graphite);
    bar(frame,[x-.058,.13,.46],[x+.058,.13,.46],.034,steel);
    const gripX=side*.045;
    bar(arm,[gripX,.80,-.32],[gripX,1.02,-.32],.032,steel);
    bar(arm,[gripX,.93,-.32],[gripX,1.035,-.32],.035,rubber);
    mesh(arm,knob,yellow,[gripX,1.04,-.32],[.031,.016,.031],"machine");
    bar(arm,[gripX,.89,-.32],[-side*.15,.91,-.24],.025,steel);
    bar(arm,[side*.005,.895,-.30],[-side*.15,.91,-.24],.032,rubber);
  }
  mesh(model,box,graphite,[.48,.81,-.565],[.45,1.45,.08],"stack");
  for(const x of [.256,.704]) {
    mesh(model,box,graphite,[x,.81,-.435],[.047,1.46,.28],"stack");
    bar(model,[x,.11,-.303],[x,1.53,-.303],.024,steel,"stack");
  }
  for(const x of [.27,.69]) bar(model,[x,.09,-.48],[x,1.53,-.48],.035,steel,"stack");
  for(const x of [.39,.57]) bar(model,[x,.09,-.42],[x,1.53,-.42],.012,steel,"stack");
  for(const y of [.08,1.55]) mesh(model,box,graphite,[.48,y,-.42],[.5,.1,.34],"stack");
  const pin=mesh(model,cylinder,yellow,[.48,0,-.28],[.024,.08,.024],"stack");
  pin.rotation.x=Math.PI/2;
  const cap=mesh(model,knob,yellow,[0,0,0],[.022,.022,.016],"stack");
  const cable=[];
  for(let i=0;i<16;i++) cable.push(mesh(model,cylinder,rubber,[0,0,0],[.003,1,.003],"stack"));
  const up=new T.Vector3(0,1,0), a=new T.Vector3(), b=new T.Vector3(), delta=new T.Vector3();
  function placeCable() {
    a.set(.31,.14,-.27);
    cable.forEach((link,i)=>{
      const t=(i+1)/cable.length;
      b.set(.31+.17*t,.14+(pin.position.y-.14)*t-.085*Math.sin(Math.PI*t),
        -.27+(cap.position.z+.27)*t+.038*Math.sin(Math.PI*t));
      delta.subVectors(b,a);
      link.position.copy(a).lerp(b,.5);
      link.scale.y=delta.length();
      link.quaternion.setFromUnitVectors(up,delta.normalize());
      a.copy(b);
    });
  }
  const addon=mesh(model,box,yellow,[.48,0,-.30],[.13,.027,.055],"addon");
  const plates=new T.Group(); model.add(plates);
  // Screen-space lettering stays sharp at phone resolution in the front-on selector.
  const decals=document.createElement("div");
  decals.className="chest-decals"; host.append(decals);
  const corners=[new T.Vector3(),new T.Vector3()];
  function placeDecal(plate,index,selected,width,height,pitch) {
    const [left,right]=corners;
    left.set(-.174,pitch*.45,.112).add(plate.position).add(model.position).project(camera);
    right.set(.174,-pitch*.45,.112).add(plate.position).add(model.position).project(camera);
    const el=decals.children[index], w=(right.x-left.x)*width/2, h=(left.y-right.y)*height/2;
    const snap=n=>Math.round(n*devicePixelRatio)/devicePixelRatio;
    el.style.left=snap((1+left.x)*width/2)+"px";
    el.style.top=snap((1-left.y)*height/2)+"px";
    el.style.width=snap(w)+"px";
    el.style.height=snap(h)+"px";
    el.style.fontSize=Math.max(1,Math.floor(Math.min(h*.78,w*.079,26)))+"px";
    el.classList.toggle("selected",selected);
  }
  const bore=document.createElement("canvas"); bore.width=384; bore.height=48;
  const ink=bore.getContext("2d"); ink.fillStyle="#353b38"; ink.fillRect(0,0,384,48);
  ink.fillStyle="#161b19"; ink.strokeStyle="#969d91"; ink.lineWidth=1.5;
  ink.beginPath(); ink.arc(192,24,8.5,0,Math.PI*2); ink.fill(); ink.stroke();
  const bareFace=new T.CanvasTexture(bore); bareFace.colorSpace=T.SRGBColorSpace;
  let signature, detail, configured, locked, floor;
  function clearRows() {
    for(const row of plates.children) row.material[4].dispose();
    plates.clear(); decals.replaceChildren();
    textures.splice(0).forEach(t=>t.dispose());
  }
  function loadLabel(value,unit) {
    const group=document.createElement("span");
    if(value!=null) {
      const suffix=document.createElement("small");
      suffix.textContent=unit;
      group.append(String(value),document.createTextNode(" "),suffix);
    }
    return group;
  }
  function buildRows(weights,paired,unit,count,pitch) {
    clearRows();
    for(let i=0;i<count;i++) {
      const decal=document.createElement("div");
      const otherUnit=unit==="kg"?"lb":"kg";
      decal.append(loadLabel(paired?.[i],otherUnit),loadLabel(weights?.[i],unit));
      decals.append(decal);
      const label=document.createElement("canvas"); label.width=768; label.height=96;
      const ctx=label.getContext("2d");
      ctx.fillStyle="#333a39"; ctx.fillRect(0,0,768,96);
      ctx.fillStyle="#59605e"; ctx.fillRect(0,0,768,3);
      ctx.fillStyle="#eff1e9"; ctx.font="650 61px system-ui"; ctx.textBaseline="middle";
      if(paired?.[i]!=null) ctx.fillText(paired[i]+" "+(unit==="kg"?"lb":"kg"),22,51);
      if(weights?.[i]!=null) ctx.fillText(weights[i]+" "+unit,425,51);
      ctx.fillStyle="#111716"; ctx.beginPath(); ctx.arc(384,48,17,0,Math.PI*2); ctx.fill(); ctx.strokeStyle="#90968c"; ctx.lineWidth=3; ctx.stroke();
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
    plates.children.forEach((plate,i)=>{
      plate.position.y=y(i)+(index!=null && i<=index ? position*.065 : 0);
      plate.material[4].color.setHex(i===index ? 0xffc653 : 0xffffff);
    });
    pin.visible=Number.isInteger(index) && index>=0;
    pin.position.set(.48,y(motion?.row ?? index ?? 0)+position*.065,-.276+(motion?.offset ?? 0));
    cap.visible=pin.visible;
    cap.position.copy(pin.position); cap.position.z+=.043;
    cable.forEach(link=>link.visible=pin.visible);
    if(pin.visible) placeCable();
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
    // Keep the same crisp lettering as the selector camera pulls back.
    const nearSelector=!floor && !configured && Math.abs(angle)<.10 && Math.abs(elevation)<.16;
    decals.hidden=!(nearSelector || detail && Math.abs(angle)<.04 && Math.abs(elevation)<.03);
    // At room scale a glyph can be only two pixels high, even on a sharp display.
    // Use the physical plate face until lettering has enough screen space.
    camera.updateMatrixWorld();
    plates.children.forEach((plate,i)=>{
      const center=corners[0].copy(plate.position).add(model.position).applyMatrix4(camera.matrixWorldInverse);
      const screenHeight=height*.5*camera.projectionMatrix.elements[5]*plate.scale.y/-center.z;
      plate.material[4].map=decals.hidden && !options.chestDock && screenHeight>=16 ? textures[i] : bareFace;
    });
    renderer.render(scene,camera);
    if(!decals.hidden) plates.children.forEach((plate,i)=>placeDecal(plate,i,i===index,width,height,pitch));
  }
  function hit(x,y) {
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(x-rect.left)/rect.width-1,y:1-2*(y-rect.top)/rect.height},camera);
    // Include the seams in a plate's touch area. The tether cannot intercept a row tap.
    if(detail && !locked && plates.children.length) {
      const front=plates.children[0].getWorldPosition(new T.Vector3());
      front.z+=.111;
      const point=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-front.z),new T.Vector3());
      const pitch=plates.children[0].scale.y/.90;
      if(point && Math.abs(point.x-front.x)<=.18) {
        const index=Math.round((front.y-point.y)/pitch);
        if(index>=0 && index<plates.children.length) return {kind:configured?"equipment-row":"plate",index,stationId:"chest-press"};
      }
    }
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
    clearRows(); bareFace.dispose(); materials.forEach(m=>m.dispose()); box.dispose(); cylinder.dispose(); pad.dispose(); knob.dispose(); armTube.dispose();
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); decals.remove();
  }
  return {render,hit,screenPoint,dispose,canvas,decals};
}
