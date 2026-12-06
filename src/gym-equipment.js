// Floor models in metres. The room painter positions each station; all the
// contact points, grips, pedals and adjustment pins here are local geometry.
const FRAME = ["#516260", "#283737", "#162524"];
const ALLOY = ["#b6beb2", "#768480", "#4b5d58"];
const RUBBER = ["#394442", "#202a2b", "#142120"];
const PAD = ["#476461", "#284342", "#1a3534"];
const WOOD = ["#b8a182", "#92785a", "#715c47"];
const STRIPE = ["#e6a76c", "#c07a42", "#875538"];
const tube = ["#384946", "#8d9a91", "#bdc4b8", "#61736d"];
const frame = ["#1e2d2c", "#40534e", "#64756c", "#2d3e3a"];
const chrome = ["#647168", "#e0e6d9", "#859489"];
const grip = ["#15201e", "#45504b", "#263430"];
const cable = ["#2b3630", "#879083"];
const pin = ["#9f6039", "#ffd29a", "#c7834c"];
const lit = ["#e8b26a", "#ffe4ab", "#d18b4b"];
const sides = [-1, 1];

// Transform only the moving assembly. All points stay local to the station.
function pivot(p, y, z, angle) {
  const c=Math.cos(angle), s=Math.sin(angle);
  const turn=([x,h,d])=>[x,y+(h-y)*c-(d-z)*s,z+(h-y)*s+(d-z)*c];
  return {
    rod:(a,b,width,colours)=>p.rod(turn(a),turn(b),width,colours),
    box:(centre,size,material,tilt=0)=>p.box(turn(centre),size,material,tilt+angle),
    plane:(points,colour)=>p.plane(points.map(turn),colour),
  };
}

function lightGrip(p, a, b) { beam(p,a,b,.065,lit); }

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
  p.plane(contour.map(([dx, dz]) => [x + dx, y + top * cos - dz * sin, z + dz * cos + top * sin]), "#4c6a65");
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
function wheel(p, x, y, z, radius, width, {colour = "#414c48", hub = true, open = false, facets = 12} = {}) {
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
      if (s > 0) for (let i = 0; i < facets; i += 2) beam(p, [x, y, z], inner[i], .009, chrome);
    } else {
      p.plane(rim, colour);
      if (hub) p.plane(face(s * (width / 2 + .002), radius * .32), "#94a196");
    }
  }
}

function barbell(p, y, z, end = 1.08, radius = .22) {
  beam(p, [-end,y,z], [end,y,z], .041, chrome);
  for (const s of sides) {
    wheel(p, s * (end - .20), y, z, radius, .085);
    wheel(p, s * (end - .115), y, z, radius * .89, .058, {colour:"#53645b"});
  }
}

function ezBar(p,y,z) {
  const gripPoints=[[-.62,0],[-.34,0],[-.23,.07],[-.13,.025],[.13,.025],[.23,.07],[.34,0],[.62,0]];
  gripPoints.slice(1).forEach(([x,offset],i)=>beam(p,[gripPoints[i][0],y,z+gripPoints[i][1]],[x,y,z+offset],.036,chrome));
  for (const s of sides) wheel(p,s*.54,y,z,.135,.06);
}

function dumbbell(p, x, y, z, length = .32, radius = .075) {
  beam(p, [x - length / 2,y,z], [x + length / 2,y,z], .03, chrome);
  for (const s of sides) wheel(p, x + s * length * .34, y, z, radius, length * .23,
    {facets:6, colour:"#283634", hub:false});
}

function stack(p, x = .57, z = -.51, height = 1.65) {
  const bottom = .16, span = height - bottom;
  p.box([x,.11,z], [.38,.16,.34], FRAME);
  for (const s of sides) beam(p, [x + s * .155,bottom,z], [x + s * .155,height,z], .03, chrome);
  p.box([x,bottom + span * .32,z], [.31,span * .62,.25], RUBBER);
  for (let i = 1; i < 8; i++) {
    const y = bottom + i * span * .077;
    beam(p, [x-.145,y,z+.128], [x+.145,y,z+.128], .01, frame);
  }
  const setting = bottom + 4 * span * .077;
  beam(p,[x,setting,z + .125],[x,setting,z + .20],.037,pin);
  p.box([x,height,z], [.4,.11,.34], FRAME);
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
  cushion(p,x,.49 + .44 * Math.sin(angle),pivotZ - .44 * Math.cos(angle),.39,.89,angle);
  cushion(p,x,.475,z+.39,.40,.39,-.06);
}

function seat(p, x = 0, z = 0, backTilt = 1.38) {
  beam(p,[x,.10,z],[x,.50,z],.115,frame);
  cushion(p,x,.55,z+.08,.45,.48);
  cushion(p,x,1.00,z-.23,.42,.90,backTilt);
}

function seatMachine(p, mode) {
  const inclination = mode === "incline";
  floorRails(p,.48,-.77,.60);
  stack(p,.55,-.56,mode === "fly" ? 1.92 : 1.68);
  seat(p,-.07,-.04,inclination ? 1.06 : 1.39);
  beam(p,[-.07,.15,-.54],[-.07,1.52,-.65],.105,frame);
  const overhead = mode === "shoulder" || mode === "fly";
  const hinge = overhead ? 1.81 : .57;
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
    } else {
      const y = mode === "shoulder" ? 1.49 : inclination ? 1.33 : 1.09;
      const arm=pivot(p,hinge,-.56,p.amount*(overhead?-.42:.3));
      beam(arm,[x,hinge,-.56],[x + s * .07,y,.12],.09,tube);
      beam(arm,[x + s * .07,y,.12],[x - s * .17,y,.22],.053,grip);
    }
  }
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
    stack(p,.51,-.47,1.75);
    const pad=pivot(p,.32,-.34,p.amount*.3);
    beam(pad,[.44,.32,-.34],[0,.92,.16],.10,tube);
    cushion(pad,0,.98,.15,.46,.54);
    for (const s of sides) {
      p.box([s*.53,.36,.33],[.27,.09,.38],RUBBER);
      beam(p,[s*.46,1.25,-.2],[s*.46,1.25,.36],.068,grip);
    }
  } else {
    // The loop at one side is available for band-assisted work.
    const end=1.37-(p.family==="hanging-band"?p.amount*.28:0);
    for (const x of [-.48,-.38]) beam(p,[x,2.29,.17],[x,end,.13],.021,pin);
    beam(p,[-.48,end,.13],[-.38,end,.13],.022,pin);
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
    for (const z of [-.38,.42]) beam(p,[x,.10,z],[x,1.16,z],.079,tube);
    beam(p,[x,1.17,-.46],[x,1.17,.54],.069,grip);
    if(p.amount>0) beam(p,[x,1.17,.10],[x,1.17,.3],.076,lit);
  }
}

function cableCross(p) {
  for (const s of sides) {
    const x = .94 * s;
    p.box([x,.09,-.10],[.38,.14,.95],FRAME);
    stack(p,x,-.32,2.19);
    beam(p,[x,.16,.10],[x,2.17,.10],.050,chrome);
    const active=p.family==="dual-cable" || s>0;
    const low=active && p.family==="low-cable";
    const outlet = low ? .32 : active && p.family === "high-cable" ? 1.94 : 1.50;
    const travel=active?p.amount:0;
    p.box([x,outlet,.11],[.14,.20,.14],ALLOY);
    const hand = x - s * (.13 + travel * .22);
    const y = outlet + (low ? .10 : -.30) + travel * (low ? .28 : -.13);
    const z = .31 + travel * .17;
    beam(p,[x,outlet,.16],[hand,y,z],.021,cable);
    beam(p,[hand,y,z],[hand - s * .09,y-.14,z],.021,chrome);
    beam(p,[hand,y,z],[hand + s * .09,y-.14,z],.021,chrome);
    beam(p,[hand - .09,y-.14,z],[hand + .09,y-.14,z],.042,grip);
  }
  beam(p,[-.94,2.21,-.31],[.94,2.21,-.31],.12,frame);
  beam(p,[-.88,2.19,.10],[.88,2.19,.10],.068,tube);
}

function cableSeats(p, high) {
  floorRails(p,.43,-.82,.85);
  stack(p,0,-.68,high ? 2.03 : 1.46);
  if (high) {
    beam(p,[0,.15,-.43],[0,2.08,-.43],.10,frame);
    beam(p,[0,2.08,-.43],[0,2.03,.22],.09,tube);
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
    const z=.01+p.amount*.34;
    beam(p,[0,.37,-.59],[0,.39,z],.021,cable);
    for (const s of sides) beam(p,[s*.13,.40,z+.09],[0,.39,z],.033,chrome);
    beam(p,[-.13,.40,z+.09],[.13,.40,z+.09],.039,grip);
  }
}

function preacher(p) {
  floorRails(p,.40,-.66,.62);
  stack(p,.52,-.30,1.24);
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
  wheel(lever,0,.52,.48,.23,.15);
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
  for (const [y,z] of [[.52,.11],[.94,-.20]]) {
    p.box([0,y,z],[1.84,.065,.30],FRAME);
    for (const x of [-.65,-.22,.22,.65]) {
      const selected=y>.8 && (x===.22 || p.family==="rack-pair" && x===-.22);
      const lift=selected?p.amount:0;
      dumbbell(p,x,y+.095+.16*lift,z+.35*lift,.34,y > .8 ? .074 : .093);
    }
  }
}

function benchRack(p) {
  adjustableBench(p,p.family === "incline-bar" ? .58 : 0,0,.21);
  floorRails(p,.59,-.76,.17);
  for (const s of sides) {
    p.box([s*.59,.78,-.44],[.075,1.46,.08],ALLOY);
    beam(p,[s*.59,1.22,-.44],[s*.59,1.22,-.31],.059,frame);
    beam(p,[s*.59,.14,-.69],[s*.59,.72,-.44],.072,frame);
  }
  if(p.family==="hip-bar") barbell(p,.33+p.amount*.19,.68);
  else if(p.family==="ez-bar") ezBar(p,1.12+p.amount*.15,-.14+p.amount*.15);
  else barbell(p,1.26+p.amount*.10,-.32+p.amount*.22);
}

function freeBench(p) {
  const upright = p.family === "upright-pair";
  const incline = p.family === "incline-pair" || !p.family;
  adjustableBench(p, upright ? 1.27 : incline ? .50 : 0);
  if (p.family==="bench-contact") {
    if(p.amount>0) lightGrip(p,[-.17,.54,.52],[.17,.54,.52]);
    return;
  }
  const pair=p.family && p.family!=="bench-single" && p.family!=="neutral";
  for (const s of pair?sides:[1]) dumbbell(p,s*.51,.10+.48*p.amount,.46-.22*p.amount,.36,.10);
}

function squatRack(p) {
  floorRails(p,.68,-.70,.69);
  for (const s of sides) {
    const x = s*.68;
    for (const z of [-.52,.47]) p.box([x,1.13,z],[.09,2.14,.10],FRAME);
    for (const y of [.80,2.15]) beam(p,[x,y,-.52],[x,y,.47],.067,tube);
    beam(p,[x,1.46,.49],[x,1.46,.59],.060,chrome);
    for (let i=0;i<5;i++) p.box([x,1.02 + i*.12,.522],[.025,.032,.01],ALLOY);
  }
  beam(p,[-.69,2.15,-.52],[.69,2.15,-.52],.096,frame);
  beam(p,[-.68,2.16,.47],[.68,2.16,.47],.054,chrome);
  if (p.family==="fixed-rack-bar") {
    beam(p,[-.76,.91,.47],[.76,.91,.47],.05,chrome);
    if(p.amount>0) for(const s of sides) lightGrip(p,[s*.25,.91,.47],[s*.39,.91,.47]);
  } else barbell(p,1.50+p.amount*.09,.57+p.amount*.20);
}

function platform(p) {
  p.box([0,.045,0],[2.28,.085,1.88],RUBBER);
  p.box([0,.092,0],[1.20,.015,1.83],WOOD);
  for (const x of [-.35,0,.35]) beam(p,[x,.102,-.88],[x,.102,.88],.008,frame);
  if(p.family==="ez-bar") ezBar(p,.25+.28*p.amount,.32);
  else barbell(p,.33+(p.family==="platform-bar"?p.amount*.27:0),.32,1.08,.24);
  // Hex bar staged at the back edge of the platform.
  const outline = [[-.74,.12,-.55],[-.40,.12,-.81],[.40,.12,-.81],[.74,.12,-.55],
    [.40,.12,-.28],[-.40,.12,-.28]];
  const h=p.family==="trap-bar"?p.amount*.32:0;
  const loop=outline.map(([x,y,z])=>[x,y+h,z]);
  loop.forEach((v,i) => beam(p,v,loop[(i+1)%loop.length],.04,chrome));
  for (const s of sides) {
    beam(p,[s*.74,.12+h,-.55],[s*1.03,.12+h,-.55],.044,chrome);
    beam(p,[s*.44,.12+h,-.72],[s*.44,.12+h,-.37],.044,grip);
  }
}

function legPress(p) {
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
  const h=p.amount*.19,z=-p.amount*.22;
  p.box([0,.94+h,-.23+z],[.80,.11,.62],RUBBER,-.62);
  beam(p,[-.78,.91+h,-.25+z],[.78,.91+h,-.25+z],.060,chrome);
  for (const s of sides) {
    wheel(p,s*.60,.91+h,-.25+z,.25,.10);
    wheel(p,s*.68,.91+h,-.25+z,.20,.052,{colour:"#516058"});
    beam(p,[s*.27,.42,.44],[s*.34,.58,.34],.052,grip);
  }
}

function legDeveloper(p, kind) {
  const prone = kind === "prone";
  floorRails(p,.41,-.86,.85);
  stack(p,.50,-.55,prone ? 1.15 : 1.42);
  if (prone) {
    beam(p,[0,.12,-.69],[0,.62,-.48],.098,frame);
    beam(p,[0,.12,.43],[0,.71,.24],.098,frame);
    cushion(p,0,.70,-.31,.48,.77,-.22);
    cushion(p,0,.72,.29,.45,.45,.18);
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
  floorRails(p,.41,-.74,.67);
  beam(p,[0,.12,-.53],[0,.55,-.48],.11,frame);
  const standing=p.family==="standing-calf";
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
  beam(lever,[-.47,.60,-.12],[.57,.60,-.12],.051,chrome);
  wheel(lever,.43,.60,-.12,.21,.08);
}

function hipAbduction(p) {
  floorRails(p,.43,-.73,.63);
  stack(p,.52,-.52,1.48);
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
  beam(lever,[-.72,.47,.12],[.72,.47,.12],.056,chrome);
  beam(lever,[-.34,.47,.12],[.34,.47,.12],.17,grip);
  for (const s of sides) wheel(lever,s*.58,.47,.12,.22,.082);
}

function plyoBox(p) {
  p.box([0,.32,0],[.80,.64,.72],WOOD);
  p.box([0,.648,0],[.82,.027,.74],RUBBER);
  p.box([0,.47,.363],[.21,.042,.012],FRAME);
  p.box([.404,.47,0],[.012,.042,.20],FRAME);
  const points = [[-.32,.18,.367],[-.20,.31,.367],[-.08,.18,.367]];
  for (let i = 1; i < points.length; i++) beam(p,points[i-1],points[i],.023,grip);
  if(p.family==="box-surface" && p.amount>0) lightGrip(p,[-.35,.67,.34],[.35,.67,.34]);
  dumbbell(p,.36,.10+(p.family==="box-dumbbell"?p.amount*.52:0),.53,.36,.10);
}

function mat(p) {
  p.box([0,.028,0],[.91,.055,1.92],PAD);
  for (let i = 0; i < 4; i++) beam(p,[-.42,.059,.67 + i*.055],[.42,.059,.67+i*.055],.012,frame);
  beam(p,[-.40,.13,-.79],[.40,.13,-.79],.18,frame);
  const wheelZ=.03+(p.family === "ab-wheel" ? .34*p.amount : 0);
  wheel(p,-.60,.16,wheelZ,.15,.07);
  beam(p,[-.81,.16,wheelZ],[-.40,.16,wheelZ],.048,grip);
  if(p.family==="floor-band"){
    const span=.24+.23*p.amount;
    for (const s of sides) beam(p,[-span,.47,.13],[span,.47,.13+s*.022],.020,pin);
  } else if(p.family==="floor-pair") {
    for(const s of sides) dumbbell(p,s*.38,.15+.30*p.amount,.23,.34,.09);
  } else dumbbell(p,.64,.09,.41,.34,.09);
  if(p.family==="mat-surface" && p.amount>0) lightGrip(p,[-.37,.07,.87],[.37,.07,.87]);
}

function consoleScreen(p, x, y, z, width) {
  const height = width * .50, tilt = -.31;
  const toFace = (dx, dy) => [x+dx, y+dy*Math.cos(tilt)-.071*Math.sin(tilt), z+dy*Math.sin(tilt)+.071*Math.cos(tilt)];
  p.box([x,y,z],[width,height,.13],FRAME,tilt);
  const face = (left,bottom,right,top,colour) => p.plane(
    [[left,bottom],[right,bottom],[right,top],[left,top]].map(([u,v]) => toFace(width*u,height*v)),colour);
  face(-.31,-.23,.31,.32,"#19342d");
  for (let i=0;i<4;i++) face(-.24 + i*.12,-.14,-.17 + i*.12,.02+i*.045,"#9cc7a3");
  face(-.11,-.39,.10,-.31,"#db9862");
}

function treadmill(p) {
  const deck=pivot(p,.17,1.02,Math.atan(p.inclinePct/100));
  deck.box([0,.17,0],[1.00,.24,2.13],FRAME);
  deck.box([0,.30,.05],[.75,.026,1.81],RUBBER);
  for(let i=0;i<6;i++) deck.box([0,.318,-.70+i*.27+p.amount*.20],[.68,.005,.014],FRAME);
  for (const s of sides) {
    deck.box([s*.45,.314,.01],[.094,.045,2.00],ALLOY);
    beam(p,[s*.44,.33,-.60],[s*.44,1.21,-.78],.09,tube);
    beam(p,[s*.44,1.14,-.73],[s*.44,.99,-.14],.067,grip);
  }
  deck.box([0,.37,-.81],[.91,.16,.45],FRAME,-.13);
  consoleScreen(p,0,1.24,-.78,.83);
}

function track(p, jump) {
  const top = jump ? ["#5d7269","#3c5049","#30453e"] : ["#a26a55","#69483f","#563e35"];
  p.box([0,.034,0],[1.65,.055,2.65],top);
  for (const x of [-.67,.67]) p.box([x,.065,0],[.025,.008,2.59],ALLOY);
  if (jump) {
    p.box([0,.068,.88],[1.47,.012,.12],p.amount>0?lit:STRIPE);
    for (let i=0;i<10;i++) p.box([-.57 + (i % 5 === 0 ? .07 : 0),.068,.66-i*.19],
      [i % 5 === 0 ? .20 : .08,.01,.021],ALLOY);
  } else {
    p.box([0,.068,0],[.025,.008,2.59],ALLOY);
    p.box([0,.068,.84],[1.38,.009,.040],p.amount>0?lit:ALLOY);
    // Two pairs of starting blocks and a lane marker identify the track.
    for (const x of [-.35,.35]) {
      p.box([x,.09,.63],[.05,.045,.36],ALLOY);
      for (const s of sides) p.box([x + s*.075,.13,.64 + s*.07],[.10,.12,.17],FRAME,.42);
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
    for (const z of [-.57,.57]) wheel(p,0,axle,z,radius,.045,{open:true,colour:"#2e3b37",facets:20});
    for (const s of sides) {
      beam(p,[s*.045,axle,-.57],[0,.91,-.38],.034,tube);
      beam(p,[s*.06,axle,.57],[0,.45,.08],.034,tube);
      beam(p,[s*.06,axle,.57],[0,.91,.22],.030,tube);
    }
    beam(p,[-.04,.45,.09],[-.22,.04,.26],.019,frame);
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
  if (!outdoor) consoleScreen(p,0,1.23,-.48,.29);
  for (const s of sides) {
    const angle=.55+1.6*p.amount;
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
  cushion(p,0,.36,.42+.28*p.amount,.33,.23,0,.075);
  for (const s of sides) p.box([s*.19,.28,-.32],[.15,.08,.33],RUBBER,.53);
  const handleZ=-.13+.44*p.amount;
  beam(p,[0,.57,-.63],[0,.44,handleZ],.021,cable);
  beam(p,[-.22,.44,handleZ],[.22,.44,handleZ],.049,grip);
  beam(p,[0,.74,-.70],[0,.93,-.53],.041,tube);
  consoleScreen(p,0,.96,-.51,.22);
}

function stairs(p) {
  floorRails(p,.43,-.69,.67);
  for (let i=0; i<4; i++) {
    const h = .19*(i+1)-.13*p.amount, z = .44-i*.24+.16*p.amount;
    p.box([0,h/2+.07,z],[.72,h,.25],FRAME);
    p.box([0,h+.075,z],[.75,.024,.24],RUBBER);
    p.box([0,h+.092,z+.097],[.73,.012,.026],ALLOY);
  }
  for (const s of sides) {
    const x = s*.43;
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

export function drawGymEquipment(p, type, {motion, amount = 0, inclinePct = 0} = {}) {
  const selected = motion && motion.family !== "neutral";
  equipmentModels[type]({...p,
    family: selected ? motion.family : undefined,
    amount: selected && Number.isFinite(amount) ? Math.min(1,Math.max(0,amount)) : 0,
    inclinePct: selected && Number.isFinite(inclinePct) ? inclinePct : 0
  });
}
