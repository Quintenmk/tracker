import { motionPermission, reviewedScene } from "./motion-review.js";
import * as T from "./three.js";
import { drawGymEquipment } from "./gym-equipment.js";
import { mannequin, stationBlock, stationTube } from "./three-mannequin.js";

// Keep one reusable GPU batch per primitive. The same authored coordinates
// drive live controls, the Blender station collection and the moving hardware.
export function gymRenderer(host) {
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const canvas=renderer.domElement;
  canvas.className="gym-equipment-canvas";canvas.style.cssText="position:absolute;inset:0;pointer-events:none";
  host.append(canvas);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),model=new T.Group();
  scene.add(model,new T.HemisphereLight(0xfff6df,0x829491,2.1));
  const key=new T.DirectionalLight(0xfff5dc,2);key.position.set(-2,4,3);
  const rim=new T.DirectionalLight(0xccf3f5,1.1);rim.position.set(1,2,-3);scene.add(key,rim);
  const actor=mannequin();model.add(actor.group);
  let crossover, crossoverRequested=false, disposed=false;
  const material=new T.MeshStandardMaterial({roughness:.46,metalness:.28});
  const triangleMaterial=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.61,metalness:.17});
  const block=new T.InstancedMesh(stationBlock,material,1400),tube=new T.InstancedMesh(stationTube,material,1800);
  for (const batch of [block,tube]) {
    batch.frustumCulled=false;batch.instanceMatrix.setUsage(T.DynamicDrawUsage);model.add(batch);
  }
  const triangles=new T.BufferGeometry(), surfaces=new T.Mesh(triangles,triangleMaterial);
  surfaces.frustumCulled=false;model.add(surfaces);
  const maxVertices=32000;
  const positions=new T.BufferAttribute(new Float32Array(maxVertices*3),3).setUsage(T.DynamicDrawUsage);
  const normals=new T.BufferAttribute(new Float32Array(maxVertices*3),3).setUsage(T.DynamicDrawUsage);
  const colors=new T.BufferAttribute(new Float32Array(maxVertices*3),3).setUsage(T.DynamicDrawUsage);
  triangles.setAttribute("position",positions);triangles.setAttribute("normal",normals);triangles.setAttribute("color",colors);
  const a=new T.Vector3(), b=new T.Vector3(), normal=new T.Vector3(), up=new T.Vector3(0,1,0);
  const item=new T.Object3D(), offset=new T.Vector3(), palette=new Map();
  const lettering=new Map(), labels=new T.Group();model.add(labels);
  function color(value) {
    const swatch=Array.isArray(value)?value[Math.floor(value.length/2)]:value;
    if(!palette.has(swatch))palette.set(swatch,new T.Color(swatch));
    return palette.get(swatch);
  }
  function instance(batch,swatch) {
    if(batch.count>=batch.instanceMatrix.count)return;
    item.updateMatrix();batch.setMatrixAt(batch.count,item.matrix);
    batch.setColorAt(batch.count++,color(swatch));
  }
  function labelRaster(text,swatch) {
    const key=text+"|"+swatch;
    if(lettering.has(key))return lettering.get(key);
    const c=document.createElement("canvas");
    const ctx=c.getContext("2d");ctx.font="600 48px system-ui";
    c.width=Math.ceil(ctx.measureText(text).width)+6;c.height=62;
    ctx.font="600 48px system-ui";ctx.fillStyle=swatch;ctx.textBaseline="bottom";ctx.fillText(text,2,56);
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    const mat=new T.SpriteMaterial({map,transparent:true,depthWrite:false});
    const raster={map,mat,aspect:c.width/c.height};lettering.set(key,raster);return raster;
  }
  let vertex=0, labelIndex=0, previous;
  const painter={
    rod(start,end,width,swatch) {
      a.fromArray(start);b.fromArray(end);
      item.position.copy(a).lerp(b,.5).add(offset);b.sub(a);
      item.scale.set(width,b.length(),width);item.quaternion.setFromUnitVectors(up,b.normalize());instance(tube,swatch);
    },
    box(centre,size,swatch,tilt=0) {
      item.position.fromArray(centre).add(offset);item.scale.fromArray(size);item.rotation.set(tilt,0,0);instance(block,swatch);
    },
    plane(points,swatch) {
      if(points.length<3)return;
      const shade=color(swatch);
      normal.subVectors(a.fromArray(points[1]),b.fromArray(points[0]));
      normal.cross(a.fromArray(points[2]).sub(b)).normalize();
      for(let i=1;i<points.length-1;i++) {
        if(vertex+3>maxVertices)return;
        for(const point of [points[0],points[i],points[i+1]]) {
          positions.setXYZ(vertex,point[0]+offset.x,point[1],point[2]+offset.z);normals.setXYZ(vertex,normal.x,normal.y,normal.z);
          colors.setXYZ(vertex++,shade.r,shade.g,shade.b);
        }
      }
    },
    label(text,point,size,swatch) {
      const raster=labelRaster(String(text),swatch);
      const sprite=labels.children[labelIndex++] ?? new T.Sprite();
      if(!sprite.parent){sprite.material.dispose();labels.add(sprite);}
      sprite.visible=true;sprite.material=raster.mat;sprite.center.set(0,.15);
      sprite.position.fromArray(point).add(offset);sprite.scale.set(size*raster.aspect*1.35,size*1.35,1);
    }
  };
  function render(options,pose,station,width,height,stations,chestModel) {
    const candidate={...options,stationId:station?.id};
    const useCrossover=motionPermission(candidate,"authored-cable").still;
    if(useCrossover && !crossoverRequested) {
      crossoverRequested=true;
      import("./three-crossover.js").then(({crossoverPreview})=>{
        if(disposed)return;
        crossover=crossoverPreview();model.add(crossover.group);
        previous=undefined;host.redraw();
      }).catch(()=>{ if(!disposed) host.redraw(); });
    }
    if(crossover)crossover.group.visible=Boolean(useCrossover);
    const authored=Boolean(useCrossover && crossover);
    options=reviewedScene(candidate,authored?"authored-cable":"three-gym");
    const {armPosition:amount=0,beltTravel=0}=options;
    const showActor=options.demo;
    const signature=JSON.stringify([stations.map(s=>s.id),station?.id,options.exerciseId,options.motion?.family,amount,beltTravel,
      options.equipmentSetup,options.equipmentFocus,options.adjustment,options.inclinePct,options.effortLabel,Boolean(showActor),authored]);
    if(signature!==previous) {
      previous=signature;tube.count=0;block.count=0;vertex=0;labelIndex=0;
      const grips=authored ? crossover.sample(options.exerciseId,amount) : null;
      actor.render(showActor?options.exerciseId:null,amount,beltTravel,grips);
      if(station)actor.group.position.set(station.x,0,station.z);
      if(authored)crossover.group.position.copy(actor.group.position);
      for (const place of stations) {
        if(place.id==="chest-press" && chestModel)continue;
        if(place===station && authored)continue;
        const focused=options.view==="station" && place===station;
        offset.set(place.x,0,place.z);
        drawGymEquipment(painter,place.model,focused?{...options,amount,demonstrating:showActor,contacts:actor.contacts}:{});
      }
      for(const batch of [tube,block]) {batch.instanceMatrix.needsUpdate=true;if(batch.instanceColor)batch.instanceColor.needsUpdate=true;}
      for(const attribute of [positions,normals,colors]) {
        attribute.clearUpdateRanges();attribute.addUpdateRange(0,vertex*3);attribute.needsUpdate=true;
      }
      triangles.setDrawRange(0,vertex);
      labels.children.slice(labelIndex).forEach(label=>label.visible=false);
    }
    const [x,y,z,angle,distance,elevation,scale,fx,fy]=pose;
    camera.position.set(x+distance*Math.sin(angle),y+elevation,z+distance*Math.cos(angle));
    camera.lookAt(x,y,z);camera.aspect=width/height;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(height/(2*distance*scale)));
    camera.setViewOffset(width,height,(.5-fx)*width,(.5-fy)*height,width,height);
    if(canvas.width!==Math.floor(width*renderer.getPixelRatio()) || canvas.height!==Math.floor(height*renderer.getPixelRatio()))renderer.setSize(width,height,false);
    const parent=chestModel?.parent;
    if(parent)scene.add(chestModel);
    try {renderer.render(scene,camera);} finally {if(parent)parent.add(chestModel);}
    canvas.dataset.demonstrating=actor.group.visible?options.exerciseId:"";
    if(authored)canvas.dataset.authoredClip=options.exerciseId;
    else delete canvas.dataset.authoredClip;
  }
  return {canvas,render,dispose(){
    disposed=true;crossover?.dispose();
    actor.dispose();block.dispose();tube.dispose();triangles.dispose();material.dispose();triangleMaterial.dispose();
    lettering.forEach(({map,mat})=>{map.dispose();mat.dispose();});
    renderer.dispose();renderer.forceContextLoss();canvas.remove();
  }};
}
