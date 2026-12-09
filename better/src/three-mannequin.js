import * as T from "./three.js";
import { GLTFLoader } from "./chest-stack-asset.js";
import { MUSCLE_PROFILES } from "./muscle-profiles.js";
import { exercisePose } from "./demo-poses.js";

const source = (await new GLTFLoader().loadAsync(new URL("../assets/gym/mannequin.glb", import.meta.url).href)).scene;
export const stationBlock = source.getObjectByName("EquipmentBlock").geometry;
export const stationTube = source.getObjectByName("EquipmentTube").geometry;
const v = (x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const sideNames=["L","R"];
const axis=v(0,1,0), right=v(1,0,0);
const primary=0xe78247, secondary=0x5ab6a7, shell=0xdde5de;

// Two-link inverse kinematics retain limb lengths through each stroke. The pole
// controls where the elbow/knee folds when both solutions reach the same grip.
function limb(start, target, pole, first, second) {
  const direction=target.clone().sub(start);
  const distance=T.MathUtils.clamp(direction.length(),Math.abs(first-second)+.0001,first+second-.0001);
  direction.normalize();
  const along=(first*first-second*second+distance*distance)/(2*distance);
  const bend=pole.clone().sub(start);
  bend.addScaledVector(direction,-bend.dot(direction));
  if(bend.lengthSq()<.0001) bend.copy(right).addScaledVector(direction,-direction.x);
  const joint=start.clone().addScaledVector(direction,along).addScaledVector(bend.normalize(),Math.sqrt(Math.max(0,first*first-along*along)));
  return [joint,start.clone().addScaledVector(direction,distance)];
}

export function mannequin() {
  const group=new T.Group(), body=new T.Group(), props=new T.Group();
  group.add(body);body.add(props);
  const parts={}, materials=new Map();
  for (const original of source.children) {
    if (original.name.startsWith("Equipment")) continue;
    const piece=original.clone();
    piece.traverse(node=>{
      if (!node.isMesh) return;
      const key=node.material.name;
      if (!materials.has(key)) materials.set(key,node.material.clone());
      node.material=materials.get(key);
    });
    parts[piece.name]=piece;body.add(piece);
  }
  const propMaterials=[
    new T.MeshStandardMaterial({color:0xb1b5b0,metalness:.65,roughness:.36}),
    new T.MeshStandardMaterial({color:0x344442,roughness:.64})
  ];
  const tool=(material)=>{const mesh=new T.Mesh(stationTube,propMaterials[material]);props.add(mesh);return mesh;};
  // Two dumbbell handles plus four heads, or one bar with two discs.
  const implements3d=Array.from({length:12},(_,i)=>tool(i<4?0:1));
  function rod(index,a,b,diameter) {
    const mesh=implements3d[index], delta=b.clone().sub(a);
    mesh.visible=true;mesh.position.copy(a).lerp(b,.5);
    mesh.scale.set(diameter,delta.length(),diameter);
    mesh.quaternion.setFromUnitVectors(axis,delta.normalize());
  }
  function weight(index,point,width,diameter) {
    rod(index,point.clone().addScaledVector(right,-width/2),point.clone().addScaledVector(right,width/2),diameter);
  }
  function setProps(type,hands,hip) {
    implements3d.forEach(m=>m.visible=false);
    if(!type)return;
    if(type==="bells"||type==="one-bell"||type==="goblet") {
      const grips=type==="goblet"?[hands[0].clone().lerp(hands[1],.5)]:type==="one-bell"?[hands[1]]:hands;
      grips.forEach((g,i)=>{
        const direction=type==="goblet"?axis:right;
        const lo=g.clone().addScaledVector(direction,-.105),hi=g.clone().addScaledVector(direction,.105);
        rod(i,lo,hi,.028);
        rod(4+i*2,lo.clone().addScaledVector(direction,-.032),lo.clone().addScaledVector(direction,.032),.125);
        rod(5+i*2,hi.clone().addScaledVector(direction,-.032),hi.clone().addScaledVector(direction,.032),.125);
      });
    }else if(type==="band")rod(4,hands[0],hands[1],.018);
    else if(type==="wheel"){
      const m=hands[0].clone().lerp(hands[1],.5);
      weight(0,m,.32,.034);weight(4,m,.085,.24);
    }else{
      const m=type==="hip-bar"?hip.clone().add(v(0,.1,.02)):hands[0].clone().lerp(hands[1],.5);
      if(type==="hex"){
        const loop=[[-.48,-.25],[.48,-.25],[.63,0],[.48,.25],[-.48,.25],[-.63,0]].map(([x,z])=>m.clone().add(v(x,0,z)));
        loop.forEach((a,i)=>rod(i,a,loop[(i+1)%loop.length],.035));
      }else if(type==="ez"){
        const path=[[-.63,0],[-.30,0],[-.17,.045],[.17,-.045],[.30,0],[.63,0]].map(([x,z])=>m.clone().add(v(x,0,z)));
        for(let i=0;i<5;i++)rod(i,path[i],path[i+1],.028);
      }else weight(0,m,1.52,.029);
      for (let i=0;i<2;i++)weight(10+i,m.clone().addScaledVector(right,(i?1:-1)*.65),.058,.29);
    }
  }
  function bone(id,from,to) {
    const piece=parts[id], y=from.clone().sub(to).normalize();
    const x=right.clone().addScaledVector(y,-right.dot(y));
    if(x.lengthSq()<.0001)x.set(0,0,1).cross(y);
    x.normalize();
    piece.position.copy(from);
    piece.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,x.clone().cross(y)));
  }
  const contacts={hands:[],feet:[]};
  let lastId;
  function render(id,amount,cycle=0,grips) {
    const pose=exercisePose(id,amount,cycle);group.visible=!!pose;
    if(!pose)return;
    const profile=MUSCLE_PROFILES[id];
    if(lastId!==id) {
      for (const [region,mat] of materials) {
        if(region==="joint")continue;
        const role=keys=>keys?.includes(region)||["anteriorDeltoid","posteriorDeltoid","lateralDeltoid"].includes(region)&&keys?.includes("deltoids");
        mat.color.setHex(role(profile?.primary)?primary:role(profile?.secondary)?secondary:shell);
      }
      lastId=id;
    }
    group.rotation.y=pose.yaw;
    const hip=v(...pose.hip), lean=pose.lean, spine=v(0,Math.cos(lean),Math.sin(lean));
    parts.Pelvis.position.copy(hip).add(v(0,-.091,0));parts.Pelvis.rotation.x=lean*.36;
    const waist=hip.clone().addScaledVector(spine,.025);
    const top=waist.clone().addScaledVector(spine,.49);
    for (const [name,point,angle] of [["Torso",waist,lean],["Neck",top,lean],["Head",top.clone().addScaledVector(spine,.065),lean*.87]]) {
      parts[name].position.copy(point);parts[name].rotation.x=angle;
    }
    const hands=[];
    sideNames.forEach((label,i)=>{
      const s=i?1:-1;
      const shoulder=waist.clone().addScaledVector(spine,.443).add(v(s*.184,0,0));
      const target=grips ? grips[i].clone().applyAxisAngle(axis,-pose.yaw) : v(...pose.hands[i]);
      const pole=pose.elbows?v(...pose.elbows[i]):shoulder.clone().add(v(s*.28,-.35,-.18));
      // An authored grip marks the palm centre. Solve to that point and put
      // the wrist back along the forearm, so both hands retain contact.
      const [elbow,tip]=limb(shoulder,target,pole,.30,grips ? .265*1.09 : .265);
      const palm=grips ? elbow.clone().lerp(tip,1/1.09) : tip;
      bone("Arm"+label,shoulder,elbow);bone("Forearm"+label,elbow,palm);
      parts["Hand"+label].position.copy(palm);parts["Hand"+label].quaternion.copy(parts["Forearm"+label].quaternion);
      hands.push(palm.clone().lerp(elbow,-.09));
      contacts.hands[i]=hands[i].clone().applyAxisAngle(axis,pose.yaw).toArray();
      const socket=hip.clone().add(v(s*.092,0,0)),foot=v(...pose.feet[i]);
      const kneePole=socket.clone().add(v(s*.09,-.19,1));
      const [knee,ankle]=limb(socket,foot,kneePole,.43,.415);
      bone("Thigh"+label,socket,knee);bone("Shin"+label,knee,ankle);
      parts["Foot"+label].position.copy(ankle);parts["Foot"+label].rotation.x=pose.toe;
      contacts.feet[i]=ankle.clone().applyAxisAngle(axis,pose.yaw).toArray();
    });
    setProps(pose.prop,hands,hip);
  }
  return {group,render,contacts,dispose(){materials.forEach(m=>m.dispose());propMaterials.forEach(m=>m.dispose());}};
}
