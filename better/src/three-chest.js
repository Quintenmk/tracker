import { reviewedScene } from "./motion-review.js";
import * as T from "./three.js";
import { GLTFLoader } from "./chest-stack-asset.js";
import { mannequin } from "./three-mannequin.js";

// Load once from the bundled offline shell. Every station reuses this geometry.
const selector = (await new GLTFLoader().loadAsync(new URL("../assets/chest/selector.glb", import.meta.url).href)).scene;
const plateSource = selector.getObjectByName("Plate_01");
const platePitch = .039, plateFace = .111;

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
  const athlete=mannequin();
  scene.add(athlete.group);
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
  const materials = new Map(), printedFaces = [];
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
  function part(name, kind = "stack") {
    const object = selector.getObjectByName(name).clone();
    object.position.x += .48;
    object.position.z -= .42;
    object.traverse(child => { child.userData.kind = kind; });
    model.add(object);
    return object;
  }
  part("Housing");
  const pin = part("Selector_pin"), addon = part("Add_on", "addon");
  const tether = part("Tether"), eyelet = part("Tether_eyelet");
  const up = new T.Vector3(0,1,0), delta = new T.Vector3();
  function placeCable() {
    tether.position.copy(eyelet.position);
    tether.position.z += .009;
    delta.copy(pin.position).sub(tether.position);
    delta.z += .03;
    tether.scale.y = delta.length();
    tether.quaternion.setFromUnitVectors(up, delta.normalize());
  }
  const plates=new T.Group(); model.add(plates);
  // Screen-space lettering stays sharp at phone resolution in the front-on selector.
  const decals=document.createElement("div");
  decals.className="chest-decals"; host.append(decals);
  const corners=[new T.Vector3(),new T.Vector3()];
  function placeDecal(plate,index,width,height,pitch) {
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
  }
  const faceGeometry = new T.PlaneGeometry(.35,platePitch * .9);
  let signature, detail, configured, locked, floor;
  function clearRows() {
    plates.clear(); decals.replaceChildren();
    for (const face of printedFaces.splice(0)) {
      face.map.dispose();
      face.dispose();
    }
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
  function printedFace(lb,kg,i) {
      const original=selector.getObjectByName("Decal_"+String(i+1).padStart(2,"0"));
      if (original && original.userData.lb === lb && original.userData.kg === kg) {
        const face = original.clone();
        face.position.set(0,0,0);
        return face;
      }
      const label=document.createElement("canvas"); label.width=384; label.height=48;
      const ctx=label.getContext("2d");
      ctx.font="600 29px system-ui"; ctx.textBaseline="middle"; ctx.textAlign="center";
      for (const [value,suffix,x] of [[lb,"lb",92],[kg,"kg",292]]) {
        if (value==null) continue;
        ctx.fillStyle="#252b29"; ctx.fillRect(x-73,3,146,42);
        ctx.fillStyle="#f1f3ea"; ctx.fillText(value+" "+suffix,x,25);
      }
      const map=new T.CanvasTexture(label); map.colorSpace=T.SRGBColorSpace;
      const face=new T.Mesh(faceGeometry,new T.MeshBasicMaterial({map, transparent:true, depthWrite:false}));
      printedFaces.push(face.material);
      face.position.z=plateFace+.001;
      return face;
  }
  function buildRows(weights,paired,unit,count,pitch) {
    clearRows();
    for(let i=0;i<count;i++) {
      const decal=document.createElement("div");
      const lb = (unit==="lb" ? weights : paired)?.[i];
      const kg = (unit==="kg" ? weights : paired)?.[i];
      decal.append(loadLabel(lb,"lb"),loadLabel(kg,"kg"));
      decals.append(decal);
      const face=printedFace(lb,kg,i);
      const row=new T.Group(), body=plateSource.clone();
      body.position.set(0,0,0);
      row.add(body,face);
      row.scale.y=pitch/platePitch;
      row.position.set(.48,0,-.42);
      row.traverse(child=>{child.userData={kind:"plate",index:i};});
      plates.add(row);
    }
  }
  function render(options,pose,station,width,height) {
    options=reviewedScene({...options,stationId:station?.id},"three");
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
    });
    pin.visible=Number.isInteger(index) && index>=0;
    pin.position.set(.48,y(motion?.row ?? index ?? 0)+position*.065,-.42+plateFace+(motion?.offset ?? 0));
    eyelet.position.y=y(0)+(pin.visible ? position*.065 : 0);
    tether.visible=pin.visible;
    if(pin.visible) placeCable();
    addon.visible=configured ? setup.trimCount>1 : !!options.hasAddOn;
    addon.position.set((setup?.trimIndex || options.addOnActive) ? .55 : .41,y(0)+.07,-.29);
    arms.forEach(arm=>arm.rotation.x=position*.26);
    frame.visible=!detail;
    model.position.set(station.x,0,station.z);
    const showAthlete=!floor && !detail && options.demo;
    athlete.render(showAthlete?options.exerciseId:null,position,options.beltTravel);
    athlete.group.position.copy(model.position);
    canvas.dataset.demonstrating=showAthlete?options.exerciseId:"";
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
    plates.children.forEach(plate=>{
      const center=corners[0].copy(plate.position).add(model.position).applyMatrix4(camera.matrixWorldInverse);
      const screenHeight=height*.5*camera.projectionMatrix.elements[5]*pitch*.9/-center.z;
      plate.children[1].visible=decals.hidden && screenHeight>=8;
    });
    if(options.geometryOnly)model.updateMatrixWorld(true);
    else renderer.render(scene,camera);
    if(!decals.hidden) plates.children.forEach((plate,i)=>placeDecal(plate,i,width,height,pitch));
  }
  function hit(x,y) {
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(x-rect.left)/rect.width-1,y:1-2*(y-rect.top)/rect.height},camera);
    // Include the seams in a plate's touch area. The tether cannot intercept a row tap.
    if(detail && !locked && plates.children.length) {
      const front=plates.children[0].getWorldPosition(new T.Vector3());
      front.z+=.111;
      const point=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-front.z),new T.Vector3());
      const pitch=plates.children[0].scale.y*platePitch;
      if(point && Math.abs(point.x-front.x)<=.18) {
        const index=Math.round((front.y-point.y)/pitch);
        if(index>=0 && index<plates.children.length) return {kind:configured?"equipment-row":"plate",index,stationId:"chest-press"};
      }
    }
    const mesh=ray.intersectObjects(model.children,true).find(({object})=>object.visible && object.parent.visible && (frame.visible || !arms.includes(object.parent)))?.object;
    if(!mesh || (!frame.visible && arms.includes(mesh.parent))) return null;
    if(floor) return {kind:"machine",stationId:"chest-press"};
    let {kind,index}=mesh.userData;
    if((mesh===pin || mesh.parent===pin) && detail) {kind="plate"; index=plates.children.reduce((best,p,i,a)=>Math.abs(p.position.y-pin.position.y)<Math.abs(a[best].position.y-pin.position.y)?i:best,0);}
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
    clearRows(); faceGeometry.dispose(); materials.forEach(m=>m.dispose()); box.dispose(); cylinder.dispose(); pad.dispose(); knob.dispose(); armTube.dispose();
    athlete.dispose();renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); decals.remove();
  }
  return {render,hit,screenPoint,dispose,canvas,decals,model};
}
