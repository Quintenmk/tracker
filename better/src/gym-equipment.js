// Floor models in metres. The room painter positions each station; all the
// contact points, grips, pedals and adjustment pins here are local geometry.
const FRAME = ["#565c5d", "#343a3b", "#232829"];
const ALLOY = ["#d0d1cb", "#919898", "#5a6465"];
const RUBBER = ["#394442", "#202a2b", "#142120"];
const PAD = ["#414748", "#292e2f", "#1b2021"];
const WOOD = ["#b8a182", "#92785a", "#715c47"];
const STRIPE = ["#e6a76c", "#c07a42", "#875538"];
const tube = ["#424c50", "#a9b0af", "#e1e4dc", "#929a9a", "#546065"];
const frame = ["#202629", "#43494c", "#717779", "#353c40"];
const chrome = ["#616c73", "#c5d2d3", "#f0f3e8", "#9aa7a7", "#687576"];
const grip = ["#15201e", "#45504b", "#263430"];
const cable = ["#2b3630", "#879083"];
const pin = ["#9f6039", "#ffd29a", "#c7834c"];
const lit = ["#e8b26a", "#ffe4ab", "#d18b4b"];
const sides = [-1, 1];
const yellow = ["#9a6814", "#e7ae31", "#ffe29a"];

// The selector face is the shared reference point for the mesh, camera and hit targets.
const towers = {
  "chest-press":[.55,-.56,1.66], "pec-deck":[.63,-.52,1.80],
  "incline-press-machine":[.58,-.59,1.76], "shoulder-press-machine":[.57,-.56,1.65],
  "lat-pulldown":[0,-.72,2.13], "seated-row":[0,-.74,2.05],
  "assisted-pull-up":[.54,-.48,1.91], cable:[.94,-.32,2.19],
  "preacher-curl":[.57,-.48,1.54], "leg-extension":[.61,-.54,1.54],
  "leg-curl":[.61,-.54,1.54], "lying-leg-curl":[.58,-.54,1.48],
  "hip-abduction":[.61,-.54,1.55], "leg-press":[.65,-.48,1.64], "calf-machine":[.64,-.47,1.53]
};

const isSelector = setup => ["selector","stack","assistance"].includes(setup?.kind);
const isPlateLoaded = setup => ["plates","plate","barbell"].includes(setup?.kind);
function selectorRows(setup) {
  return isSelector(setup) && Array.isArray(setup.rows) && setup.rows.length <= 40 ? setup.rows : [];
}

export function equipmentAnchor(model, setup, index) {
  const tower = towers[model];
  if (tower && !isPlateLoaded(setup) && (!["leg-press","calf-machine"].includes(model) || isSelector(setup))) {
    const [right,z,height]=tower;
    const x=model==="cable" && setup?.supportsSecondStack && setup.focusStack===2 ? -right : right;
    const count=selectorRows(setup).length;
    const pitch=Math.min(.062,(height-.64)/Math.max(count,1));
    const y=Number.isFinite(index) && count ? .23+(count-index-.5)*pitch : height*.49;
    return {point:[x,y,z+.168],pitch};
  }
  const points={
    treadmill:[0,1.22,-.69], bike:[0,1.21,-.4], elliptical:[0,1.30,-.46],
    rower:[.15,.59,-.65], "stair-climber":[0,1.50,-.43],
    "t-bar-row":[0,.56,.63], "leg-press":[.63,.93,-.21], "calf-machine":[.42,.66,-.08],
    "hip-thrust-machine":[.57,.48,.13], "incline-press-machine":[.52,.83,-.25], dumbbells:[.12,.91,-.1],
    "adjustable-bench":[.42,.24,.35], "barbell-bench":[.79,1.24,-.31],
    "squat-rack":[.79,1.48,.54], "lifting-platform":[.76,.28,.29],
    box:[.29,.49,.25],"jump-lane":[-.54,.08,0],mat:[.46,.17,.13]
  };
  return {point:points[model] ?? [0,.9,0],pitch:0};
}

// Transform only the moving assembly. All points stay local to the station.
function pivot(p, y, z, angle) {
  const c=Math.cos(angle), s=Math.sin(angle);
  const turn=([x,h,d])=>[x,y+(h-y)*c-(d-z)*s,z+(h-y)*s+(d-z)*c];
  return {
    ...p,
    rod:(a,b,width,colours)=>p.rod(turn(a),turn(b),width,colours),
    box:(centre,size,material,tilt=0)=>p.box(turn(centre),size,material,tilt+angle),
    plane:(points,colour)=>p.plane(points.map(turn),colour),
  };
}

function lightGrip(p, a, b, width=.065) {
  const centre=a.map((v,i)=>(v+b[i])/2);
  const reach=point=>centre.map((v,i)=>v+(point[i]-v)*p.amount);
  beam(p,reach(a),reach(b),width*(.65+.35*p.amount),lit);
}

function beam(p, a, b, diameter = .075, material = tube) {
  p.rod(a, b, diameter, material);
}

// Tilts about X so the backrests and consoles have the same silhouette from
// either side. An inset, clipped-corner surface gives the pads a sewn edge.
function cushion(p, x, y, z, width, length, tilt = 0, thickness = .1) {
  p.box([x, y, z], [width, thickness, length], PAD, tilt);
  const w = width * .475, l = length * .475, edge = Math.min(w, l) * .16;
  const contour = [[-w + edge,-l],[w - edge,-l],[w,-l + edge],[w,l - edge],
    [w - edge,l],[-w + edge,l],[-w,l - edge],[-w,-l + edge]];
  const top = thickness * .511, sin = Math.sin(tilt), cos = Math.cos(tilt);
  p.plane(contour.map(([dx, dz]) => [x + dx, y + top * cos - dz * sin, z + dz * cos + top * sin]), "#474c4e");
}

function floorRails(p, halfWidth, rear, front) {
  for (const s of sides) {
    p.box([s * halfWidth, .075, (rear + front) / 2], [.095, .09, front - rear], ALLOY);
    for (const z of [rear, front]) p.box([s * halfWidth, .052, z], [.135, .085, .135], RUBBER);
  }
  beam(p, [-halfWidth,.085,rear + .12], [halfWidth,.085,rear + .12], .085, frame);
}

const circle = (count, i) => 2 * Math.PI * i / count;

// Cylinders turn about the X axis, as do the pulley wheels, bicycle hubs
// and weight plates. The collars use the same axle as the plate.
function wheel(p, x, y, z, radius, width, {colour = "#414c48", hub = true, open = false, facets = 12, spin = 0} = {}) {
  const face = (dx, r) => Array.from({length:facets}, (_, i) =>
    [x + dx, y + Math.cos(circle(facets, i)) * r, z + Math.sin(circle(facets, i)) * r]);
  const left = face(-width / 2, radius), right = face(width / 2, radius);
  for (let i = 0; i < facets; i++) {
    const j = (i + 1) % facets;
    p.plane([left[i], left[j], right[j], right[i]], left[i][1] > y ? "#56615a" : "#283530");
  }
  for (const s of sides) {
    const rim = s < 0 ? left : right;
    if (open) {
      const inner = face(s * width / 2, radius * .85);
      for (let i = 0; i < facets; i++) {
        const j = (i + 1) % facets;
        p.plane([rim[i], rim[j], inner[j], inner[i]], colour);
      }
      if (s > 0) for (let i = 0; i < facets; i += 2) {
        const angle=circle(facets,i)+spin;
        beam(p,[x,y,z],[x+width/2,y+radius*.85*Math.cos(angle),z+radius*.85*Math.sin(angle)],.009,chrome);
      }
    } else {
      p.plane(rim, colour);
      if (hub) p.plane(face(s * (width / 2 + .002), radius * .32), "#94a196");
    }
  }
}

function barbell(p, y, z, end = 1.08) {
  beam(p, [-end,y,z], [end,y,z], .041, chrome);
  for (const s of sides) {
    p.pickPart?.("equipment");
    beam(p,[s*(end-.34),y,z],[s*end,y,z],.057,chrome);
    wheel(p,s*(end-.34),y,z,.047,.03);
    p.pickPart?.("machine");
    beam(p,[s*.18,y,z],[s*.38,y,z],.042,tube);
  }
}

function ezBar(p,y,z) {
  const gripPoints=[[-.62,0],[-.34,0],[-.23,.07],[-.13,.025],[.13,.025],[.23,.07],[.34,0],[.62,0]];
  gripPoints.slice(1).forEach(([x,offset],i)=>beam(p,[gripPoints[i][0],y,z+gripPoints[i][1]],[x,y,z+offset],.036,chrome));
  p.pickPart?.("equipment");
  for (const s of sides) beam(p,[s*.50,y,z],[s*.69,y,z],.055,chrome);
  p.pickPart?.("machine");
}

function dumbbell(p, x, y, z, length = .32, radius = .075) {
  beam(p, [x - length / 2,y,z], [x + length / 2,y,z], .03, chrome);
  for (const s of sides) wheel(p, x + s * length * .34, y, z, radius, length * .23,
    {facets:6, colour:"#283634", hub:false});
}

function stack(p, x = towers[p.model][0]) {
  const [,z,height]=towers[p.model];
  const secondary=p.model==="cable" && x<0;
  const working = !secondary || p.setup?.supportsSecondStack;
  const side=secondary ? 2 : 1;
  const rows=working ? selectorRows(p.setup) : [];
  const index=secondary ? p.setup?.secondRowIndex : p.setup?.rowIndex;
  const chosen=Number.isInteger(index) && index>=0 && index<rows.length ? index : -1;
  const adjustment=secondary ? p.adjust?.second : p.adjust;
  const {pitch}=equipmentAnchor(p.model,p.setup,0);
  const yAt=i=>.23+(rows.length-i-.5)*pitch;
  const lift=p.amount*.078;
  const aura=["lat-pulldown","seated-row","assisted-pull-up","cable"].includes(p.model);
  p.pickPart?.(working ? "equipment" : "machine",undefined,side);
  p.box([x,.13,z],[.50,.16,.38],FRAME);
  p.box([x,height*.51,z-.107],[.45,height-.18,.13],FRAME);
  for (const sign of sides) {
    const edge=x+sign*.22;
    beam(p,[edge,.17,z+.105],[edge,height-.075,z+.105],aura?.052:.080,aura?chrome:tube);
    beam(p,[edge,.17,z-.12],[edge,height-.085,z-.12],.06,tube);
    p.plane([[edge,.16,z-.10],[edge,height-.10,z-.10],[edge,height-.09,z+.105],[edge,.16,z+.105]],sign<0?"#41494a":"#535a5a");
    beam(p,[x+sign*.094,.20,z],[x+sign*.094,height-.12,z],.024,chrome);
  }
  p.box([x,height-.06,z],[.50,.10,.37],FRAME);
  beam(p,[x-.19,height-.008,z+.08],[x+.19,height-.008,z+.08],.043,chrome);
  // An opaque window represents a machine whose fitted plate labels are unknown.
  if (!rows.length) {
    p.box([x,height*.44,z+.045],[.34,height*.52,.14],RUBBER);
  } else {
    rows.forEach((value,i)=>{
      const y=yAt(i)+(i<=chosen?lift:0);
      if (p.focused) p.pickPart?.("equipment-row",i,side);
      p.box([x,y,z+.051],[.35,pitch*.90,.218],RUBBER);
      p.box([x,y,z+.164],[.024,pitch*.42,.009],FRAME);
      if (p.focused) {
        p.label?.(value+" "+(p.setup.unit??""),[x-.155,y-pitch*.19,z+.168],pitch*.43,"#e5e3d8");
        if (p.setup.pairedRows?.[i]!=null) p.label?.(p.setup.pairedRows[i]+" "+(p.setup.unit==="kg"?"lb":"kg"),[x+.046,y-pitch*.19,z+.168],pitch*.43,"#ccd2cc");
      }
    });
    p.pickPart?.("equipment",undefined,side);
  }
  if (chosen>=0) {
    const y=yAt(adjustment?.row ?? chosen)+lift, face=z+.168;
    const out=adjustment?.offset ?? 0;
    if (adjustment?.previous!=null && adjustment.previous!==chosen) {
      p.box([x,yAt(adjustment.previous),face+.004],[.036,pitch*.47,.005],ALLOY);
    }
    beam(p,[x,y,face+out],[x,y,face+.075+out],.022,chrome);
    beam(p,[x,y,face+.07+out],[x,y,face+.11+out],.049,yellow);
    beam(p,[x,y,face+.09+out],[x-.13,y-.08,face+.06],.010,cable);
    beam(p,[x-.13,y-.08,face+.06],[x-.155,.20,face+.04],.010,cable);
  }
  const plaqueY=height-.25;
  p.box([x,plaqueY,z+.13],[.34,.23,.055],RUBBER);
  p.label?.("MATRIX",[x-.135,plaqueY+.018,z+.164],.034,"#eeeae1");
  if(p.setup?.model && working) p.label?.(p.setup.model,[x-.139,plaqueY-.018,z+.164],.019,"#d4d7cc");
  if (p.setup?.trimCount>1 && working) {
    const detent=Math.max(0,p.adjust?.trimIndex ?? p.setup.trimIndex ?? 0)/(p.setup.trimCount-1);
    if(p.setup.profileId?.startsWith("g7-")) {
      const angle=Math.PI*(.78-1.56*detent);
      beam(p,[x,plaqueY-.055,z+.165],[x,plaqueY-.055,z+.192],.097,grip);
      beam(p,[x,plaqueY-.055,z+.195],[x+.037*Math.sin(angle),plaqueY-.055+.037*Math.cos(angle),z+.196],.011,yellow);
    } else {
      beam(p,[x-.065,plaqueY-.053,z+.167],[x+.065,plaqueY-.053,z+.167],.02,chrome);
      beam(p,[x-.065+.13*detent,plaqueY-.053,z+.167],[x-.065+.13*detent,plaqueY-.053,z+.206],.042,yellow);
    }
  }
  p.pickPart?.("machine");
}

function adjustedPlates(p,x,y,z,individualHorn=false) {
  const plates=p.setup?.plates;
  if (!Array.isArray(plates) || !plates.length) return;
  // Only one-horn machines identify which horn carries these plates. For
  // two-sided equipment, show the reported denominations together on a stand.
  const valid=plates.filter(a=>Number.isFinite(a.value) && a.value>0 && Number.isInteger(a.count) && a.count>0);
  const visible=valid.slice(0,8);
  if (!visible.length) return;
  const level=individualHorn ? y : .34, depth=individualHorn ? z : 1.04;
  const span=Math.min(.35,1.1/visible.length);
  const start=individualHorn ? x : .72-span*(visible.length-1)/2;
  if (!individualHorn) {
    for (const end of [start-.15,start+(visible.length-1)*span+.15]) {
      beam(p,[end,.052,depth-.22],[end,.052,depth+.26],.052,grip);
      beam(p,[end,.064,depth-.15],[end,level,depth-.15],.045,chrome);
    }
    beam(p,[start-.15,level,depth-.15],[start+(visible.length-1)*span+.15,level,depth-.15],.045,tube);
  }
  p.pickPart?.("equipment");
  let at=start;
  for (const [index,group] of visible.entries()) {
    const quantity=Math.min(individualHorn?20:5,group.count);
    // The stand faces the aisle. Each peg holds one recorded denomination,
    // independent of which working sleeve it was loaded onto.
    const groupX=start+index*span;
    const transform=([a,b,c])=>[groupX+.26*a-.966*c,level+b,depth+.966*a+.26*c];
    const tray={rod:(a,b,w,material)=>p.rod(transform(a),transform(b),w,material),
      plane:(vertices,material)=>p.plane(vertices.map(transform),material)};
    if(!individualHorn) beam(tray,[-.14,0,0],[.24,0,0],.042,chrome);
    for(let i=0;i<quantity;i++) {
      const position=(individualHorn ? at : -.038+i*.052) + .13*(p.adjust?.exchange ?? 0);
      const face=individualHorn ? p : tray, h=individualHorn?level:0, z=individualHorn?depth:0;
      const radius=.138+.072*Math.min(1,group.value/20);
      wheel(face,position,h,z,radius,.038,{facets:16,colour:"#687074"});
      wheel(face,position+.016,h,z,radius*.92,.020,{facets:16,colour:"#373d3f"});
      // Recesses in the cast hand grips and the steel bore catch the light.
      for (let j=0;j<3;j++) {
        const angle=circle(3,j);
        const a=[position+.028,h+radius*.67*Math.cos(angle-.28),z+radius*.67*Math.sin(angle-.28)];
        const b=[position+.028,h+radius*.67*Math.cos(angle+.28),z+radius*.67*Math.sin(angle+.28)];
        beam(face,a,b,.027,grip);
      }
      if(individualHorn) at+=.045;
    }
    if (!individualHorn) {
      p.box([groupX,.107,depth+.16],[.27,.079,.03],FRAME);
      p.label?.(group.count+"×"+group.value+" "+(p.setup.unit??""),[groupX-.117,.090,depth+.179],.047,"#fff0c8");
    }
  }
  p.pickPart?.("machine");
}

function adjustableBench(p, tilt = -.50, x = 0, z = 0) {
  for (const end of [-.50,.49]) {
    beam(p,[x-.31,.06,z + end],[x+.31,.06,z + end],.095,frame);
    beam(p,[x,.07,z + end],[x,.38,z + end * .65],.08,tube);
  }
  beam(p,[x,.32,z-.51],[x,.37,z+.53],.09,frame);
  // The head end rises away from the exerciser's knees.
  const angle = Math.abs(tilt);
  const pivotZ = z + .14;
  const rail=pivot(p,.42,pivotZ,angle);
  beam(rail,[x,.42,pivotZ],[x,.42,z-.68],.062,tube);
  beam(p,[x,.14,z-.49],[x,.44+.29*Math.sin(angle),pivotZ-.43*Math.cos(angle)],.052,chrome);
  for(const s of sides) {
    wheel(p,x+s*.23,.47,pivotZ,.055,.048,{facets:8});
    wheel(p,x+s*.28,.08,z-.54,.064,.045,{facets:8});
  }
  cushion(p,x,.49 + .44 * Math.sin(angle),pivotZ - .44 * Math.cos(angle),.39,.89,angle);
  cushion(p,x,.475,z+.39,.40,.39,-.06);
}

function seat(p, x = 0, z = 0, backTilt = 1.38) {
  beam(p,[x,.10,z],[x,.50,z],.115,frame);
  cushion(p,x,.55,z+.08,.45,.48);
  cushion(p,x,1.00,z-.23,.42,.90,backTilt);
  beam(p,[x+.06,.35,z],[x+.22,.35,z+.025],.035,yellow);
}

function seatMachine(p, mode) {
  const inclination = mode === "incline";
  floorRails(p,.48,-.77,.60);
  const plates = inclination && isPlateLoaded(p.setup);
  if (!plates) stack(p);
  seat(p,-.07,-.04,inclination ? 1.06 : 1.39);
  beam(p,[-.07,.15,-.54],[-.07,1.52,-.65],.105,frame);
  const overhead = mode === "shoulder" || mode === "fly";
  const hinge = overhead ? 1.81 : plates ? .88 : .57;
  if(mode==="chest") {
    p.box([-.07,.13,.43],[.63,.085,.31],RUBBER,-.13);
    for(let i=0;i<6;i++) p.box([-.07,.176,.32+i*.042],[.55,.012,.014],FRAME,-.13);
  }
  beam(p,[-.54,hinge,-.57],[.47,hinge,-.57],.075,chrome);
  beam(p,[-.07,1.48,-.65],[-.07,hinge,-.57],.09,frame);
  for (const s of sides) {
    const x = -.07 + s * .49;
    if (mode === "fly") {
      const angle = p.family === "reverse-fly" ? (1-p.amount)*.65 : p.amount*.65;
      const endX=x+s*(.18*Math.cos(angle)-.63*Math.sin(angle));
      const endZ=-.55+.63*Math.cos(angle)+.18*Math.sin(angle);
      beam(p,[x,hinge,-.55],[endX,1.66,endZ],.077,tube);
      beam(p,[endX,1.66,endZ],[endX,1.08,endZ+.06],.056,grip);
      wheel(p,x,hinge,-.55,.091,.054,{facets:10});
      beam(p,[endX,1.24,endZ+.044],[endX-s*.10,1.24,endZ+.044],.04,chrome);
      beam(p,[endX-s*.10,1.12,endZ+.044],[endX-s*.10,1.37,endZ+.044],.054,grip);
    } else {
      const y = mode === "shoulder" ? 1.49 : inclination ? 1.33 : 1.09;
      const lever=pivot(p,hinge,-.56,p.amount*(overhead?-.42:.3));
      // The press arms converge in the horizontal plane about separate hubs.
      const yaw=mode==="chest" || plates ? s*p.amount*.17 : 0;
      const inward=([a,b,c])=>[x+(a-x)*Math.cos(yaw)-(c+.56)*Math.sin(yaw),b,
        -.56+(a-x)*Math.sin(yaw)+(c+.56)*Math.cos(yaw)];
      const arm={...lever,rod:(a,b,width,colors)=>lever.rod(inward(a),inward(b),width,colors)};
      beam(arm,[x,hinge,-.56],[x + s * .07,y,.12],.09,tube);
      beam(arm,[x + s * .07,y,.12],[x - s * .17,y,.22],.053,grip);
      wheel(p,x,hinge,-.56,.075,.07,{facets:10});
      if (plates) {
        p.pickPart?.("equipment");
        beam(arm,[x,.91,-.45],[x+s*.37,.91,-.45],.055,chrome);
        p.pickPart?.("machine");
        beam(p,[x,.12,-.60],[x,.88,-.55],.094,tube);
      } else if (overhead) beam(arm,[x-.10*s,y,.21],[x-.10*s,y,.38],.051,grip);
    }
  }
  if(plates) adjustedPlates(p);
}

function pullupRig(p, assisted = false) {
  floorRails(p,.70,-.47,.60);
  for (const s of sides) {
    const x = s * .70;
    p.box([x,1.21,-.21],[.095,2.31,.10],FRAME);
    beam(p,[x,.12,.43],[x,.63,-.21],.07,tube);
    beam(p,[x,1.92,-.21],[x,2.28,.19],.06,tube);
    beam(p,[x,2.32,-.21],[x,2.28,.19],.08,frame);
    beam(p,[s*.25,2.30,-.20],[s*.25,2.28,.19],.048,grip);
  }
  beam(p,[-.76,2.32,-.21],[.76,2.32,-.21],.075,tube);
  beam(p,[-.77,2.28,.19],[.77,2.28,.19],.051,grip);
  if (assisted) {
    stack(p);
    const pad=pivot(p,.32,-.34,p.amount*.3);
    beam(pad,[.44,.32,-.34],[0,.92,.16],.10,tube);
    cushion(pad,0,.98,.15,.46,.54);
    for (const s of sides) {
      p.box([s*.53,.36,.33],[.27,.09,.38],RUBBER);
      beam(p,[s*.46,1.25,-.2],[s*.46,1.25,.36],.068,grip);
    }
  } else {
    // The loop at one side is available for band-assisted work.
    if(!p.family || p.family==="hanging-band") {
      const end=1.37-p.amount*.28;
      for (const x of [-.48,-.38]) beam(p,[x,2.29,.17],[x,end,.13],.021,pin);
      beam(p,[-.48,end,.13],[-.38,end,.13],.022,pin);
    }
    if (p.amount>0 && p.family==="neutral-grip") {
      for (const s of sides) lightGrip(p,[s*.25,2.30,-.10],[s*.25,2.28,.07]);
    } else if (p.amount>0 && p.family==="bar-grip") {
      for (const s of sides) lightGrip(p,[s*.36,2.28,.19],[s*.19,2.28,.19]);
    }
  }
}

function dipBars(p) {
  floorRails(p,.34,-.53,.61);
  for (const s of sides) {
    const x = s*.34;
    p.box([x,1.03,-.39],[.085,1.92,.1],ALLOY);
    p.box([x,1.16,-.30],[.115,.21,.12],FRAME);
    beam(p,[x,.98,-.28],[x,1.17,.15],.059,tube);
    beam(p,[x,1.17,-.26],[x+s*.09,1.17,.54],.069,grip);
    if(p.amount>0) lightGrip(p,[x+s*.04,1.17,.10],[x+s*.066,1.17,.3],.076);
  }
}

function cableCross(p) {
  for (const s of sides) {
    const x = .94 * s;
    p.box([x,.09,-.10],[.38,.14,.95],FRAME);
    stack(p,x);
    beam(p,[x,.16,.10],[x,2.17,.10],.050,chrome);
    const active=p.family==="dual-cable" || s>0;
    const low=active && p.family==="low-cable";
    const outlet = low ? .32 : active && p.family === "high-cable" ? 1.94 : 1.50;
    const travel=active?p.amount:0;
    p.box([x,outlet,.11],[.14,.20,.14],ALLOY);
    wheel(p,x,outlet,.18,.079,.055,{facets:10});
    beam(p,[x+s*.063,outlet,.15],[x+s*.12,outlet,.16],.029,yellow);
    const contact=p.demonstrating && active && p.contacts?.hands?.[s<0?0:1];
    const hand = contact?contact[0]:x - s * (.13 + travel * .22);
    const y = contact?contact[1]+.14:outlet + (low ? .10 : -.30) + travel * (low ? .28 : -.13);
    const z = contact?contact[2]:.31 + travel * .17;
    beam(p,[x,outlet,.16],[hand,y,z],.021,cable);
    beam(p,[hand,y,z],[hand - s * .09,y-.14,z],.021,chrome);
    beam(p,[hand,y,z],[hand + s * .09,y-.14,z],.021,chrome);
    beam(p,[hand - .09,y-.14,z],[hand + .09,y-.14,z],.042,grip);
  }
  beam(p,[-.94,2.21,-.31],[.94,2.21,-.31],.12,frame);
  beam(p,[-.88,2.19,.10],[.88,2.19,.10],.068,tube);
  for(const s of sides) beam(p,[s*.44,2.19,.08],[s*.71,2.13,.14],.052,grip);
}

function cableSeats(p, high) {
  floorRails(p,.43,-.82,.85);
  stack(p);
  if (high) {
    beam(p,[0,.15,-.43],[0,2.08,-.43],.10,frame);
    beam(p,[0,2.08,-.43],[0,2.03,.22],.09,tube);
    wheel(p,0,2.04,.18,.083,.045,{facets:10});
    const y=1.78-p.amount*.34;
    beam(p,[0,2.02,.22],[0,y,.22],.021,cable);
    beam(p,[-.36,y,.22],[.36,y,.22],.05,chrome);
    for (const s of sides) beam(p,[s*.36,y,.22],[s*.62,y-.13,.23],.055,grip);
    cushion(p,0,.55,.31,.44,.53);
    beam(p,[0,.09,.32],[0,.50,.32],.115,frame);
    beam(p,[-.29,.77,.03],[.29,.77,.03],.15,grip);
    beam(p,[0,.22,-.40],[0,.76,.03],.08,tube);
  } else {
    beam(p,[0,.34,-.47],[0,.25,.85],.115,frame);
    beam(p,[0,.11,.64],[0,.35,.60],.09,tube);
    cushion(p,0,.40,.47,.47,.76);
    for (const s of sides) p.box([s*.22,.28,-.15],[.19,.09,.33],RUBBER,.70);
    for (const s of sides) {
      const z=.02+(p.exerciseId==="single-cable-row" && s<0 ? 0 : p.amount*.34);
      wheel(p,s*.15,.38,-.50,.071,.04,{facets:10});
      beam(p,[s*.15,.37,-.48],[s*.15,.39,z],.018,cable);
      beam(p,[s*.15,.39,z],[s*.25,.40,z+.09],.022,chrome);
      beam(p,[s*.15,.39,z],[s*.06,.40,z+.09],.022,chrome);
      beam(p,[s*.06,.40,z+.09],[s*.25,.40,z+.09],.038,grip);
    }
  }
}

function preacher(p) {
  floorRails(p,.40,-.66,.62);
  stack(p);
  beam(p,[0,.09,.38],[0,.49,.32],.11,frame);
  cushion(p,0,.53,.35,.41,.42);
  beam(p,[0,.09,-.05],[0,.85,-.03],.11,tube);
  cushion(p,0,.95,-.05,.72,.56,-.63);
  for (const s of sides) {
    const arm=pivot(p,.82,-.29,p.amount*.6);
    beam(arm,[s*.34,.82,-.29],[s*.31,1.04,-.43],.061,tube);
    beam(arm,[s*.31,1.04,-.43],[s*.16,1.05,-.42],.048,grip);
  }
}

function tbar(p) {
  floorRails(p,.46,-.79,.75);
  const lever=pivot(p,.12,-.70,-p.amount*.24);
  beam(lever,[0,.12,-.70],[0,.52,.56],.09,frame);
  p.pickPart?.("equipment");
  beam(lever,[0,.52,.51],[.39,.52,.51],.054,chrome);
  p.pickPart?.("machine");
  adjustedPlates(lever,.06,.52,.51,true);
  beam(lever,[-.50,.65,.14],[.50,.65,.14],.052,chrome);
  for (const s of sides) {
    beam(lever,[s*.43,.65,.14],[s*.43,.77,.31],.052,grip);
    p.box([s*.30,.22,-.48],[.22,.07,.45],RUBBER,-.15);
  }
}

function dumbbellRack(p) {
  for (const s of sides) {
    const x = s * .85;
    beam(p,[x,.07,-.38],[x,.07,.45],.102,frame);
    beam(p,[x,.09,.35],[x,1.02,-.28],.078,tube);
    beam(p,[x,.08,-.29],[x,1.02,-.28],.078,frame);
  }
  const rows=p.setup?.rows ?? [];
  const chosen=rows.indexOf(p.setup?.value);
  const previous=rows.indexOf(p.adjust?.previousValue);
  const start=Math.max(0,Math.min(rows.length-10, chosen-4));
  for (const [tier,[y,z]] of [[.52,.11],[.94,-.20]].entries()) {
    p.box([0,y,z],[2.12,.065,.30],FRAME);
    for (let pair=0;pair<5;pair++) {
      const index=start+tier*5+pair;
      if(rows.length && index>=rows.length) break;
      const x=(pair-2)*.40;
      for (const side of sides) {
        const bellX=x+side*.093;
        const selected=(chosen>=0 ? index===chosen : !rows.length && index===7) && (p.family==="rack-pair" || side>0);
        if(selected && p.demonstrating)continue;
        const lift=selected ? p.amount : 0;
        const returning=index===previous && previous!==chosen && (p.family==="rack-pair" || side>0);
        const travel=p.adjust?.progress ?? 1;
        const swap=selected && chosen>=0 ? .064*Math.max(0,travel-.38)/.62+.095*Math.sin(Math.PI*Math.max(0,travel-.38)/.62)
          : returning ? .064*Math.max(0,1-travel/.48) : 0;
        beam(p,[bellX-.061,y+.035,z-.04],[bellX,y+.025,z],.024,frame);
        beam(p,[bellX,y+.025,z],[bellX+.061,y+.035,z-.04],.024,frame);
        p.pickPart?.(p.focused && rows.length ? "equipment-row" : "equipment",index);
        const map=([a,b,c])=>[bellX+c,y+.105+b+.28*lift+swap,z+a+.28*lift];
        dumbbell({rod:(a,b,w,material)=>p.rod(map(a),map(b),w,material),
          plane:(vertices,material)=>p.plane(vertices.map(map),material)},0,0,0,.28,.066+tier*.008);
        p.pickPart?.("machine");
      }
      if(rows[index]!=null) p.label?.(String(rows[index]),[x-.042,y-.021,z+.156],.030,"#f1ede0");
    }
  }
  if(rows.length && chosen<0 && p.amount>0) lightGrip(p,[-.29,.94,-.039],[.29,.94,-.039],.036);
}

function benchRack(p) {
  adjustableBench(p,p.family === "incline-bar" ? .58 : 0,0,.21);
  floorRails(p,.59,-.76,.17);
  for (const s of sides) {
    p.box([s*.59,.78,-.44],[.075,1.46,.08],ALLOY);
    beam(p,[s*.59,1.22,-.44],[s*.59,1.22,-.31],.059,frame);
    beam(p,[s*.59,.14,-.69],[s*.59,.72,-.44],.072,frame);
  }
  if(p.demonstrating)return;
  if(p.family==="hip-bar") barbell(p,.33+p.amount*.19,.68);
  else if(p.family==="ez-bar") ezBar(p,1.12+p.amount*.15,-.14+p.amount*.15);
  else barbell(p,1.26+p.amount*.10,-.32+p.amount*.22);
  adjustedPlates(p);
}

function freeBench(p) {
  const upright = p.family === "upright-pair";
  const incline = p.family === "incline-pair" || !p.family;
  adjustableBench(p, upright ? 1.27 : incline ? .50 : 0);
  if(p.demonstrating)return;
  if (p.family==="bench-contact") {
    if(p.amount>0) lightGrip(p,[-.17,.54,.52],[.17,.54,.52]);
    return;
  }
  const pair=p.family && p.family!=="bench-single" && p.family!=="neutral";
  p.pickPart?.("equipment");
  for (const s of pair?sides:[1]) dumbbell(p,s*.51,.10+.48*p.amount+.09*(p.adjust?.exchange??0),.46-.22*p.amount,.36,.10);
  p.pickPart?.("machine");
}

function squatRack(p) {
  floorRails(p,.68,-.70,.69);
  for (const s of sides) {
    const x = s*.68;
    for (const z of [-.52,.47]) p.box([x,1.13,z],[.09,2.14,.10],FRAME);
    for (const y of [.80,2.15]) beam(p,[x,y,-.52],[x,y,.47],.067,tube);
    beam(p,[x,1.46,.49],[x,1.46,.59],.060,chrome);
    for (let i=0;i<13;i++) p.box([x,.48 + i*.10,.523],[.028,.027,.008],RUBBER);
    p.box([x,.81,-.02],[.078,.075,.94],FRAME);
  }
  beam(p,[-.69,2.15,-.52],[.69,2.15,-.52],.096,frame);
  beam(p,[-.68,2.16,.47],[.68,2.16,.47],.054,chrome);
  if (p.family==="fixed-rack-bar") {
    beam(p,[-.76,.91,.47],[.76,.91,.47],.05,chrome);
    if(p.amount>0) for(const s of sides) lightGrip(p,[s*.25,.91,.47],[s*.39,.91,.47]);
  } else if(!p.demonstrating)barbell(p,1.50+p.amount*.09,.57+p.amount*.20);
  adjustedPlates(p);
}

function platform(p) {
  p.box([0,.045,0],[2.28,.085,1.88],RUBBER);
  p.box([0,.092,0],[1.20,.015,1.83],WOOD);
  for (const x of [-.35,0,.35]) beam(p,[x,.102,-.88],[x,.102,.88],.008,frame);
  if(p.demonstrating)return;
  if(p.family==="ez-bar") ezBar(p,.14+.28*p.amount,.32);
  else if(p.family!=="trap-bar") barbell(p,.14+(p.family==="platform-bar"?p.amount*.27:0),.32,1.08);
  // Hex bar staged at the back edge of the platform.
  const outline = [[-.74,.12,-.55],[-.40,.12,-.81],[.40,.12,-.81],[.74,.12,-.55],
    [.40,.12,-.28],[-.40,.12,-.28]];
  const h=p.family==="trap-bar"?p.amount*.32:0;
  const loop=outline.map(([x,y,z])=>[x,y+h,z]);
  loop.forEach((v,i) => beam(p,v,loop[(i+1)%loop.length],.04,chrome));
  for (const s of sides) {
    if(p.family==="trap-bar") p.pickPart?.("equipment");
    beam(p,[s*.74,.12+h,-.55],[s*1.03,.12+h,-.55],.044,chrome);
    p.pickPart?.("machine");
    beam(p,[s*.44,.12+h,-.72],[s*.44,.12+h,-.37],.044,grip);
  }
  adjustedPlates(p);
}

function seatedLegPress(p, calfExtension) {
  floorRails(p,.49,-.91,.96);
  stack(p);
  const sled=calfExtension ? .05*p.amount : .24*p.amount;
  for(const s of sides) {
    beam(p,[s*.31,.22,-.37],[s*.31,.43,.82],.068,chrome);
    beam(p,[s*.30,.16,-.71],[s*.30,.65,-.64],.097,tube);
    beam(p,[s*.32,.32,.11+sled],[s*.32,.65,.26+sled],.05,grip);
  }
  cushion(p,0,.47+.10*sled,.20+sled,.48,.48,-.13);
  cushion(p,0,.83+.10*sled,.51+sled,.43,.83,-1.16);
  p.box([0,.66,-.61],[.64,.075,calfExtension?.20:.56],RUBBER,.98);
  beam(p,[0,.15,-.71],[0,.65,-.62],.104,frame);
}

function legPress(p) {
  if (isSelector(p.setup)) return seatedLegPress(p,false);
  floorRails(p,.51,-1.00,1.07);
  // Inclined sled with plates on its axles, boot platform and reclining seat.
  for (const s of sides) {
    const x = s*.48;
    beam(p,[x,.15,.78],[x,1.45,-.74],.086,chrome);
    beam(p,[x,.13,-.87],[x,1.45,-.74],.096,frame);
    beam(p,[x,.13,-.87],[x,.81,-.01],.08,tube);
  }
  cushion(p,0,.41,.38,.53,.46,-.30);
  cushion(p,0,.64,.76,.47,.77,-.88);
  cushion(p,0,.93,1.005,.34,.19,-.88,.085);
  const h=p.amount*.19,z=-p.amount*.22;
  const yPad=.94+h,zPad=-.23+z;
  const platform=pivot(p,yPad,zPad,.85);
  platform.box([0,yPad,zPad],[.83,.085,.66],FRAME);
  const outline=[[-.37,-.35],[.37,-.35],[.45,-.22],[.45,.19],[.31,.34],[-.31,.34],[-.45,.19],[-.45,-.22]];
  platform.plane(outline.map(([x,z])=>[x,yPad+.047,zPad+z]),"#454a4b");
  for(let i=0;i<9;i++) {
    const z=zPad-.27+i*.068,w=i===0||i===8?.35:.41;
    beam(platform,[-w,yPad+.053,z],[w,yPad+.053,z],.014,grip);
  }
  beam(platform,[-.34,yPad+.071,zPad-.34],[.34,yPad+.071,zPad-.34],.028,chrome);
  beam(p,[-.78,.91+h,-.25+z],[.78,.91+h,-.25+z],.060,chrome);
  for (const s of sides) {
    p.pickPart?.("equipment");
    beam(p,[s*.49,.91+h,-.25+z],[s*.80,.91+h,-.25+z],.055,chrome);
    p.pickPart?.("machine");
    for(const level of [.41,1.18]) beam(p,[s*.48,level,-.80],[s*.78,level,-.80],.049,chrome);
    p.box([s*.47,.55,.31],[.12,.12,.15],RUBBER,-.71);
    beam(p,[s*.27,.42,.44],[s*.34,.58,.34],.052,grip);
  }
  adjustedPlates(p);
}

function legDeveloper(p, kind) {
  const prone = kind === "prone";
  floorRails(p,.41,-.86,.85);
  stack(p);
  if (prone) {
    beam(p,[0,.12,-.69],[0,.62,-.48],.098,frame);
    beam(p,[0,.12,.43],[0,.71,.24],.098,frame);
    cushion(p,0,.70,-.31,.48,.77,-.22);
    cushion(p,0,.72,.29,.45,.45,.18);
    for(const s of sides) {
      cushion(p,s*.24,.73,-.60,.14,.24,-.14,.07);
      beam(p,[s*.25,.55,-.62],[s*.25,.75,-.78],.044,grip);
    }
  } else seat(p,0,-.17);
  const y = prone ? .74 : .53;
  const rollerY = kind === "extension" ? .25 : prone ? .80 : .46;
  const arm=pivot(p,y,.22,(kind === "curl" ? .55 : -.55)*p.amount);
  beam(arm,[.31,y,.22],[.31,rollerY,.70],.075,tube);
  wheel(p,.32,y,.22,.12,.075);
  beam(arm,[-.27,rollerY,.70],[.29,rollerY,.70],.14,grip);
  if (kind === "curl") beam(p,[-.28,.73,.19],[.28,.73,.19],.13,grip);
}

function calf(p) {
  if(isSelector(p.setup)) return seatedLegPress(p,true);
  floorRails(p,.41,-.74,.67);
  beam(p,[0,.12,-.53],[0,.55,-.48],.11,frame);
  const standing=p.setup?.profileId==="mg-pl76" || p.setup?.profileId!=="mg-pl77" && p.family==="standing-calf";
  if(!standing) cushion(p,0,.60,-.45,.49,.43);
  p.box([0,.18,.50],[.66,.15,.27],RUBBER);
  const lever=pivot(p,.16,-.51,-p.amount*.14);
  const height=standing?1.38:.84;
  for (const s of sides) {
    const x = s*.20;
    beam(lever,[x,.16,-.51],[x,height,.14],.075,tube);
    beam(lever,[x,height,.14],[x,height,-.06],.17,grip);
    beam(lever,[x,height+.02,.13],[x,height+.20,.20],.047,grip);
  }
  p.pickPart?.("equipment");
  beam(lever,[-.47,.60,-.12],[.57,.60,-.12],.051,chrome);
  p.pickPart?.("machine");
  if(standing) {
    beam(p,[0,.17,-.55],[0,1.49,-.52],.096,chrome);
    for(const s of sides) {
      beam(lever,[s*.19,1.40,-.41],[s*.19,1.40,.23],.078,tube);
      cushion(lever,s*.19,1.35,.17,.13,.34,.06,.085);
    }
    adjustedPlates(p);
  } else {
    beam(p,[.28,.19,.04],[.28,.56,.18],.040,chrome);
    beam(p,[.28,.56,.18],[.28,.65,.13],.047,yellow);
    adjustedPlates(lever,.33,.60,-.12,true);
  }
}

function hipAbduction(p) {
  floorRails(p,.43,-.73,.63);
  stack(p);
  seat(p,0,-.23);
  for (const s of sides) {
    const spread=.18*p.amount;
    beam(p,[s*.12,.32,-.02],[s*(.40+spread),.36,.47-spread*.5],.077,tube);
    cushion(p,s*(.31+spread*.7),.53,.25-spread*.35,.15,.38,.04,.18);
    p.box([s*(.41+spread),.37,.48-spread*.5],[.19,.065,.25],RUBBER);
    beam(p,[s*.26,.48,-.22],[s*.30,.66,-.16],.045,grip);
  }
}

function hipThrust(p) {
  floorRails(p,.59,-.71,.89);
  const lever=pivot(p,.23,-.52,-p.amount*.24);
  for (const s of sides) {
    beam(p,[s*.41,.12,-.57],[s*.41,.72,-.48],.085,tube);
    beam(lever,[s*.49,.23,-.52],[s*.49,.46,.12],.09,frame);
  }
  cushion(p,0,.75,-.49,.78,.38,.73);
  p.box([0,.20,.61],[.82,.095,.46],RUBBER,-.24);
  p.pickPart?.("equipment");
  beam(lever,[-.72,.47,.12],[.72,.47,.12],.056,chrome);
  p.pickPart?.("machine");
  beam(lever,[-.34,.47,.12],[.34,.47,.12],.17,grip);
  cushion(lever,0,.51,.08,.56,.22,-.08);
  const catchArm=pivot(p,.20,-.26,.20*p.amount);
  beam(catchArm,[.43,.20,-.26],[.43,.51,.11],.052,chrome);
  beam(catchArm,[.43,.51,.11],[.43,.61,.09],.045,yellow);
  adjustedPlates(p);
}

function plyoBox(p) {
  const measured=Number.isFinite(p.setup?.heightCm) && p.setup.heightCm>0;
  const h=measured ? Math.min(1.70,(p.adjust?.heightCm ?? p.setup.heightCm)/100) : .61;
  const width=h>.69 ? .61 : .762, depth=h<.56 ? .61 : .508;
  const front=depth/2+.011,side=width/2-.022;
  p.pickPart?.("equipment");
  p.box([0,h/2,0],[width,h,depth],PAD);
  p.box([0,h-.006,0],[width+.008,.016,depth+.008],RUBBER);
  for(const s of sides) {
    beam(p,[s*side,.025,front],[s*side,h-.019,front],.012,chrome);
    beam(p,[s*side,h-.01,-front],[s*side,h-.01,front],.012,chrome);
  }
  p.box([0,h*.72,front],[.16,.037,.009],RUBBER);
  p.label?.("PLYO",[-side+.038,.079,front+.004],.044,"#e1e3df");
  if(measured) p.label?.(Math.round(p.setup.heightCm*10)/10+" cm",[-side+.038,h*.43,front+.006],.075,"#eee9df");
  p.pickPart?.("machine");
  if(p.family==="box-surface" && p.amount>0) lightGrip(p,[-side,h+.012,front],[side,h+.012,front]);
  if(p.family==="box-dumbbell" && !p.demonstrating) {
    p.pickPart?.("equipment");
    for (const s of sides) dumbbell(p,s*(side+.21),.10+p.amount*.46+.07*(p.adjust?.exchange??0),.21,.30,.087);
    p.pickPart?.("machine");
  }
}

function mat(p) {
  p.box([0,.028,0],[.91,.055,1.92],PAD);
  for (let i = 0; i < 20; i++) beam(p,[-.42,.057,-.81+i*.086],[.42,.057,-.81+i*.086],.006,frame);
  beam(p,[-.43,.10,-.91],[.43,.10,-.91],.128,grip);
  if(p.demonstrating)return;
  if(!p.family || p.family==="ab-wheel") {
    const z=.03+.34*p.amount;
    for(const s of sides) wheel(p,-.51+s*.032,.15,z,.14,.045,{facets:12,colour:"#343a3b"});
    beam(p,[-.72,.15,z],[-.30,.15,z],.042,grip);
  }
  if(p.family==="floor-band"){
    const span=.24+.23*p.amount;
    for (const s of sides) beam(p,[-span,.47,.13],[span,.47,.13+s*.022],.020,pin);
  } else if(p.family==="floor-pair") {
    p.pickPart?.("equipment");
    for(const s of sides) dumbbell(p,s*.38,.15+.30*p.amount+.09*(p.adjust?.exchange??0),.23,.34,.09);
    p.pickPart?.("machine");
  }
  if(p.family==="mat-surface" && p.amount>0) lightGrip(p,[-.37,.07,.87],[.37,.07,.87]);
}

function consoleScreen(p, x, y, z, width) {
  const treadmill=p.model==="treadmill";
  const height = width * (treadmill?.69:.66), tilt = -.31;
  const toFace = (dx, dy) => [x+dx, y+dy*Math.cos(tilt)-.071*Math.sin(tilt), z+dy*Math.sin(tilt)+.071*Math.cos(tilt)];
  p.pickPart?.("equipment");
  p.box([x,y,z],[width,height,.13],FRAME,tilt);
  const face = (left,bottom,right,top,colour) => p.plane(
    [[left,bottom],[right,bottom],[right,top],[left,top]].map(([u,v]) => toFace(width*u,height*v)),colour);
  const key=(u,v,r,color)=>p.plane(Array.from({length:10},(_,i)=>
    toFace(width*(u+r*Math.cos(circle(10,i))),height*v+width*r*Math.sin(circle(10,i)))),color);
  face(-.46,-.44,.46,.44,"#242b2d");
  if(treadmill) {
    face(-.36,.25,.36,.38,"#192222");
    face(-.36,-.21,-.19,.08,"#122a1b");
    for(let i=0;i<4;i++) for(let j=0;j<3;j++) key(.20+j*.066,.048-i*.072,.021,"#808680");
    for(let i=0;i<3;i++) for(let j=0;j<2;j++) key(-.10+j*.13,.04-i*.105,.025,"#767b76");
    for(const offset of [-.26,0,.26]) for(const sign of sides) key(offset+sign*.042,.165,.027,offset?"#efb437":"#b9bdb6");
    for(const [u,color] of [[-.15,"#efbb43"],[0,"#60b986"],[.15,"#d25847"]]) key(u,-.34,.045,color);
    if(Number.isFinite(p.setup?.speedKmh)) p.label?.(String(p.setup.speedKmh),toFace(width*.19,height*.28),width*.05,"#79ea87");
    if(Number.isFinite(p.setup?.inclinePct)) p.label?.(p.setup.inclinePct+"%",toFace(-width*.31,height*.28),width*.05,"#79ea87");
    if(p.effortLabel) p.label?.(p.effortLabel,toFace(-width*.345,-height*.066),
      width*Math.min(.034,.32/Math.max(1,Array.from(p.effortLabel).length)),"#9eeda0");
    p.label?.("MATRIX",toFace(-width*.073,-height*.45),width*.031,"#d2d3cb");
  } else {
    face(-.40,-.04,.40,.36,"#192b2d");
    for(let i=0;i<3;i++) key(-.19+i*.19,-.24,.043,i===1?"#63a687":"#b5b9b1");
    if(Number.isFinite(p.setup?.level)) p.label?.("L "+Math.round(p.setup.level),toFace(-width*.29,height*.073),width*.085,"#c4e6ab");
  }
  p.pickPart?.("machine");
}

function treadmill(p) {
  const deck=pivot(p,.17,1.02,Math.atan(p.inclinePct/100));
  deck.box([0,.17,0],[1.00,.24,2.13],FRAME);
  deck.box([0,.30,.05],[.75,.026,1.81],RUBBER);
  const travel=p.beltTravel ?? p.amount*.5;
  for(let i=0;i<10;i++) deck.box([0,.318,-.78+i*.165+(travel%1)*.165],[.68,.005,.009],FRAME);
  for (const s of sides) {
    deck.box([s*.45,.314,.01],[.094,.045,2.00],ALLOY);
    beam(p,[s*.44,.33,-.60],[s*.44,1.21,-.78],.09,tube);
    beam(p,[s*.44,1.14,-.73],[s*.44,.99,-.14],.067,grip);
  }
  deck.box([0,.37,-.81],[.91,.16,.45],FRAME,-.13);
  consoleScreen(p,0,1.24,-.78,.83);
}

function track(p, jump) {
  const top = jump ? ["#4c5852","#343d39","#293734"] : ["#b56b4b","#915642","#674236"];
  const distance=Number.isFinite(p.setup?.distanceCm) && p.setup.distanceCm>=0 ? (p.adjust?.distanceCm ?? p.setup.distanceCm)/100 : null;
  const length=jump ? Math.max(3.55,Math.min(5.5,(distance??0)+.56)) : 2.65;
  const centre=jump ? 1.15-length/2 : 0;
  p.box([0,.034,centre],[1.65,.055,length],top);
  for (const x of [-.67,.67]) p.box([x,.065,centre],[.025,.008,length-.06],ALLOY);
  if (jump) {
    p.box([0,.068,.88],[1.47,.012,.12],STRIPE);
    if(p.amount>0) lightGrip(p,[-.69,.081,.88],[.69,.081,.88],.040);
    for (let i=0;i<(length-.34)*10;i++) p.box([-.57 + (i % 5 === 0 ? .05 : 0),.068,.88-i*.10],
      [i % 5 === 0 ? .18 : .08,.01,.015],ALLOY);
    if(distance!==null && distance<length-.28) p.box([0,.071,.88-distance],[1.19,.012,.035],lit);
  } else {
    p.box([0,.068,0],[.025,.008,2.59],ALLOY);
    p.box([0,.068,.84],[1.38,.009,.040],ALLOY);
    if(p.amount>0) lightGrip(p,[-.65,.081,.84],[.65,.081,.84],.035);
    // Two pairs of starting blocks and a lane marker identify the track.
    for (const x of [-.35,.35]) {
      p.box([x,.09,.63],[.05,.045,.36],ALLOY);
      for (const s of sides) p.box([x + s*.075,.13,.64 + s*.07],[.10,.12,.17],FRAME,.42);
      p.box([x-.20,.15,.68],[.14,.20,.065],STRIPE,.12);
      p.label?.(x<0?"1":"2",[x-.231,.108,.723],.11,"#fff1d2");
    }
  }
  const cone = (x,z) => {
    p.box([x,.077,z],[.20,.045,.20],STRIPE);
    const b = .08, h = .32, y = .095;
    const base = [[x-b,y,z-b],[x+b,y,z-b],[x+b,y,z+b],[x-b,y,z+b]];
    for (let i=0;i<4;i++) p.plane([base[i],base[(i+1)%4],[x,h,z]],i%2 ? "#c9814b" : "#eca16a");
  };
  cone(.78,.97);
  cone(-.78,-1.05);
}

function bike(p, outdoor) {
  const radius = outdoor ? .35 : .28, axle = outdoor ? .36 : .38;
  if (outdoor) {
    for (const z of [-.57,.57]) wheel(p,0,axle,z,radius,.045,{open:true,colour:"#2e3b37",facets:20,
      spin:(p.beltTravel??p.amount*.45)*Math.PI});
    for (const s of sides) {
      beam(p,[s*.045,axle,-.57],[0,.91,-.38],.034,tube);
      beam(p,[s*.06,axle,.57],[0,.45,.08],.034,tube);
      beam(p,[s*.06,axle,.57],[0,.91,.22],.030,tube);
    }
    beam(p,[-.04,.45,.09],[-.22,.04,.26],.019,frame);
    wheel(p,.07,.45,.08,.102,.017,{facets:12,open:true});
    for(let i=0;i<4;i++) wheel(p,.033+i*.008,axle,.57,.046+i*.009,.009,{facets:10,hub:false});
    for(const s of sides) beam(p,[.07,.45+s*.098,.08],[.07,axle+s*.062,.57],.010,cable);
  } else {
    for (const z of [-.54,.56]) {
      beam(p,[-.37,.08,z],[.37,.08,z],.085,frame);
      beam(p,[0,.09,z],[0,.32,z*.55],.09,tube);
    }
    beam(p,[0,.19,-.56],[0,.21,.56],.09,frame);
    wheel(p,0,.39,-.32,radius,.15,{colour:"#728078"});
    p.box([0,.38,.01],[.20,.16,.68],FRAME);
  }
  beam(p,[0,.45,.08],[0,.86,-.38],outdoor ? .068 : .096,tube);
  beam(p,[0,.86,-.38],[0,.91,.22],outdoor ? .047 : .09,frame);
  beam(p,[0,.45,.08],[0,1.01,.26],outdoor ? .052 : .08,tube);
  cushion(p,0,1.02,.27,.25,.34,-.03,.064);
  beam(p,[0,.86,-.38],[0,1.12,-.47],.053,chrome);
  beam(p,[-.28,1.12,-.47],[.28,1.12,-.47],.048,grip);
  if (!outdoor) {
    for(const s of sides) beam(p,[s*.22,1.12,-.47],[s*.21,1.27,-.55],.05,grip);
    consoleScreen(p,0,1.23,-.48,.29);
  } else for(const s of sides) {
    const x=s*.24;
    beam(p,[x,1.12,-.47],[x,1.07,-.57],.037,grip);
    beam(p,[x,1.07,-.57],[x,.97,-.55],.037,grip);
    beam(p,[x,.97,-.55],[x,.96,-.44],.037,grip);
  }
  for (const s of sides) {
    const angle=.55+(p.beltTravel??p.amount*.45)*Math.PI*2;
    const y=.43+s*.14*Math.cos(angle),z=.09+s*.14*Math.sin(angle);
    beam(p,[s*.08,.43,.09],[s*.12,y,z],.029,chrome);
    p.box([s*.17,y,z],[.15,.038,.12],RUBBER);
  }
}

function elliptical(p) {
  floorRails(p,.33,-.85,.89);
  wheel(p,0,.39,.45,.31,.19,{colour:"#586a60"});
  beam(p,[0,.14,-.58],[0,1.22,-.57],.108,frame);
  consoleScreen(p,0,1.32,-.57,.40);
  for (const s of sides) {
    const x = s*.27, stride = s*(.14-.31*p.amount);
    beam(p,[x,.36,.48],[x,.22,-.52+stride],.065,tube);
    p.box([x,.29,.02+stride],[.17,.07,.45],RUBBER);
    for(const offset of [-.073,.073]) beam(p,[x+offset,.337,-.18+stride],[x+offset,.337,.22+stride],.02,frame);
    beam(p,[x,.22,-.52+stride],[x,.96,-.41],.055,tube);
    beam(p,[x,.96,-.41],[x,1.53,-.42-stride],.058,grip);
  }
}

function rower(p) {
  for (const [z,w] of [[-.83,.75],[.98,.49]]) {
    beam(p,[-w/2,.08,z],[w/2,.08,z],.095,frame);
    beam(p,[0,.09,z],[0,.23,z],.076,tube);
  }
  p.box([0,.24,.08],[.14,.11,1.93],ALLOY);
  wheel(p,0,.53,-.70,.31,.20,{colour:"#485852",facets:16});
  for(let i=0;i<12;i++) {
    const angle=circle(12,i);
    beam(p,[.11,.53+.11*Math.cos(angle),-.70+.11*Math.sin(angle)],
      [.11,.53+.27*Math.cos(angle+.18),-.70+.27*Math.sin(angle+.18)],.012,frame);
  }
  p.pickPart?.("equipment");
  const damper=.75-(Number.isFinite(p.setup?.level) ? Math.min(1,(p.adjust?.level ?? p.setup.level)/10)*1.30 : 0);
  beam(p,[.14,.53,-.70],[.14,.53+.20*Math.sin(damper),-.70+.20*Math.cos(damper)],.031,yellow);
  p.pickPart?.("machine");
  cushion(p,0,.36,.42+.28*p.amount,.33,.23,0,.075);
  for (const s of sides) {
    p.box([s*.19,.28,-.32],[.15,.08,.33],RUBBER,.53);
    beam(p,[s*.19-.07,.34,-.32],[s*.19+.07,.34,-.32],.030,grip);
  }
  const handleZ=-.13+.44*p.amount;
  beam(p,[0,.57,-.63],[0,.44,handleZ],.021,cable);
  beam(p,[-.22,.44,handleZ],[.22,.44,handleZ],.049,grip);
  beam(p,[0,.74,-.70],[0,.93,-.53],.041,tube);
  consoleScreen(p,0,.96,-.51,.22);
}

function stairs(p) {
  floorRails(p,.43,-.69,.67);
  for (let i=0; i<4; i++) {
    const travel=p.beltTravel??p.amount*.67;
    const h = .19*(i+1)-.17*(travel%1), z = .44-i*.24+.22*(travel%1);
    p.box([0,h/2+.07,z],[.72,h,.25],FRAME);
    p.box([0,h+.075,z],[.75,.024,.24],RUBBER);
    p.box([0,h+.092,z+.097],[.73,.012,.026],ALLOY);
  }
  for (const s of sides) {
    const x = s*.43;
    p.plane([[x,.09,.57],[x,.17,.57],[x,.89,-.39],[x,.81,-.65],[x,.09,-.65]],s>0?"#494f50":"#393e40");
    beam(p,[x,.12,.54],[x,1.03,.51],.064,tube);
    beam(p,[x,1.03,.51],[x,1.48,-.43],.063,grip);
    beam(p,[x,.13,-.51],[x,1.48,-.43],.079,frame);
  }
  beam(p,[0,.69,-.48],[0,1.50,-.49],.096,frame);
  consoleScreen(p,0,1.55,-.49,.47);
}

// Model IDs deliberately name physical equipment: several movements can use
// the same bench, track, machine or cable crossover.
const equipmentModels = Object.freeze({
  "chest-press": p => seatMachine(p,"chest"),
  "incline-press-machine": p => seatMachine(p,"incline"),
  "pec-deck": p => seatMachine(p,"fly"),
  "shoulder-press-machine": p => seatMachine(p,"shoulder"),
  cable: cableCross,
  "lat-pulldown": p => cableSeats(p,true),
  "seated-row": p => cableSeats(p,false),
  "assisted-pull-up": p => pullupRig(p,true),
  "pull-up-bar": p => pullupRig(p),
  "dip-bars": dipBars,
  "preacher-curl": preacher,
  "t-bar-row": tbar,
  dumbbells: dumbbellRack,
  "adjustable-bench": freeBench,
  "barbell-bench": benchRack,
  "squat-rack": squatRack,
  "lifting-platform": platform,
  "leg-press": legPress,
  "leg-extension": p => legDeveloper(p,"extension"),
  "leg-curl": p => legDeveloper(p,"curl"),
  "lying-leg-curl": p => legDeveloper(p,"prone"),
  "calf-machine": calf,
  "hip-abduction": hipAbduction,
  "hip-thrust-machine": hipThrust,
  box: plyoBox,
  mat,
  treadmill,
  track: p => track(p,false),
  bike: p => bike(p,false),
  "outdoor-bike": p => bike(p,true),
  elliptical,
  rower,
  "stair-climber": stairs,
  "jump-lane": p => track(p,true),
});

export const GYM_MODEL_IDS = Object.freeze(Object.keys(equipmentModels));

export function drawGymEquipment(p, type, {motion, amount=0, inclinePct=0, equipmentSetup, equipmentFocus=false,
    adjustment, exerciseId, effortLabel, phase="ready", beltTravel, demonstrating=false, contacts} = {}) {
  const selected = motion && motion.family !== "neutral";
  const canAdjust=phase === "ready";
  const painter={...p,
    model:type, setup:equipmentSetup, focused:equipmentFocus, adjust:adjustment, exerciseId, effortLabel, beltTravel, demonstrating, contacts,
    pickPart: p.pick && ((kind,index,stack)=>p.pick(canAdjust ? kind : "machine",index,stack)),
    family: selected ? motion.family : undefined,
    amount: selected && Number.isFinite(amount) ? Math.min(1,Math.max(0,amount)) : 0,
    inclinePct: selected && Number.isFinite(inclinePct) ? inclinePct : 0
  };
  if(equipmentFocus && selectorRows(equipmentSetup).length && towers[type]) {
    stack(painter);
    if(type==="cable" && equipmentSetup.supportsSecondStack) stack(painter,-towers.cable[0]);
  }
  else equipmentModels[type](painter);
  if(equipmentFocus && canAdjust && !isSelector(equipmentSetup) && Number.isFinite(equipmentSetup?.value)) {
    const [x,y,z]=equipmentAnchor(type,equipmentSetup).point;
    p.label?.(equipmentSetup.value+" "+(equipmentSetup.unit??""),[x-.14,y+.18,z+.20],.057,"#ffe3a2");
  }
}
