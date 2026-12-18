import { GYM_ROOMS, GYM_STATIONS } from "./gym-layout.js";
import { drawGymEquipment, equipmentAnchor } from "./gym-equipment.js";
import { stationPresentation } from "./gym-motion.js";
import { t } from "./i18n.js";

// Renderer state describes only the camera and equipment, never the workout.
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map(v => v * k);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
const unit = a => mul(a, 1 / Math.hypot(...a));
const up = [0, 1, 0];

const stackX = .48, stackZ = -.42, plateFace = stackZ + .112;
const stackPitch = count => Math.min(.045, .78 / Math.max(1, count));
const stackY = (index, count) => .16 + (count - index - .5) * stackPitch(count);

const stationsById = new Map(GYM_STATIONS.map(s => [s.id,s]));
const roomsById = new Map(GYM_ROOMS.map(r => [r.id,r]));
const chest = stationsById.get("chest-press");
const versaStack = setup => ["reference","versa-standard","versa-heavy"].includes(setup?.profileId);
const focusedRow = setup => setup?.supportsSecondStack && setup.focusStack===2 ? setup.secondRowIndex : setup?.rowIndex;

function sceneLocation(options) {
  const requestedRoom = roomsById.get(options.roomId ?? options.zoneId);
  let station = stationsById.get(options.stationId);
  if (!station && (!requestedRoom || options.view !== "floor")) {
    station = !requestedRoom || requestedRoom.id === chest.room ? chest : requestedRoom.stations[0];
  }
  return {station, room: roomsById.get(station?.room) ?? requestedRoom ?? GYM_ROOMS[0]};
}

function overviewCamera(room,width,height,orbit) {
  const narrow=width<height;
  const zs=room.stations.map(s=>s.z);
  const tz=(Math.min(...zs)+Math.max(...zs))/2;
  // Look along the rows in portrait so the stations spread vertically.
  // Fit their projected footprints instead of shrinking the entire building.
  const angle=(narrow ? 1.24 : .54)+orbit;
  const distance=20, elevation=narrow ? 17 : 10;
  const length=Math.hypot(distance,elevation);
  const sin=Math.sin(angle), cos=Math.cos(angle);
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for (const s of room.stations) {
    const height=s === chest ? 1.61 : modelAt(s).height;
    for (const dx of [-1.32,1.32]) for (const dz of [-1.38,1.38]) for (const y of [-.9,height-.9]) {
      const x=s.x+dx,z=s.z+dz-tz,forward=x*sin+z*cos;
      const depth=length-(distance*forward+elevation*y)/length;
      const px=distance*(x*cos-z*sin)/depth;
      const py=distance*(elevation*forward-distance*y)/(length*depth);
      left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);
    }
  }
  const scale=Math.min(width*.93/(right-left),height*(narrow?.51:.70)/(bottom-top));
  return [0,.9,tz,angle,distance,elevation,scale,
    .5-(left+right)*scale/(2*width),(narrow?.38:.46)-(top+bottom)*scale/(2*height)];
}

function cameraFor(view, width, height, count, row, orbit, {room,station}, motion, options) {
  const narrow = width < height;
  const x = station?.x ?? 0, z = station?.z ?? 0;
  const centre = !station ? 1.10 : station === chest ? .80 : Math.max(.19,modelAt(station).height*.49);
  const rise = centre < .65 ? .65 : 0;
  if(options.demo) {
    const low=["floor","bridge"].includes(options.demoFamily);
    const hang=options.demoFamily==="hang";
    const bench=["adjustable-bench","barbell-bench"].includes(station?.model);
    const subjectZ=station?.model==="dumbbells"?.46:0;
    const cableFly=["pec-cable","cable-rear-delt"].includes(options.exerciseId);
    const face=options.exerciseId==="cable-rear-delt" ? Math.PI : 0;
    const angle=face+(options.demoView==="side" ? Math.PI/2 : (cableFly ? .21 : bench ? 1.0 : .61)+(options.demoView==="rear" ? Math.PI : 0));
    if(cableFly) {
      const side=options.demoView==="side";
      return [x,1.15,z+.20,angle+orbit,6.6,.64,Math.min(width*(side?.40:.22),height*.35),.5,.51];
    }
    return [x,low?.52:hang?1.25:bench?.77:.92,z+subjectZ,angle+orbit,5.4,.57,
      Math.min(width*.40,height*(low?.63:hang?.35:.44)),.5,.48];
  }
  if(options.chestDock && view==="station") {
    return [x+.05,.80,z,.24+orbit,4.7,.74,Math.min(width*.60,height*.51),.5,.51];
  }
  if(options.chestDock && view==="stack") {
    const scale=Math.min(width/.38,68/stackPitch(count));
    return [x+stackX,stackY(row,count),z+plateFace,0,1.8,0,scale,.5,.5];
  }
  if (view === "floor" && !station) return overviewCamera(room,width,height,orbit);
  if (view === "station" && station && options.equipmentFocus && options.equipmentSetup) {
    const setup=options.equipmentSetup;
    const {point,pitch}=station===chest && versaStack(setup) ?
      {point:[stackX,stackY(row,count),plateFace],pitch:stackPitch(count)} : equipmentAnchor(station.model,setup,row);
    if (pitch && setup.rows?.length) {
      return [x+point[0],point[1],z+point[2],.018,2,.014,Math.max(49,Math.min(69,height*.067))/pitch,.50,.40];
    }
    return [x+point[0],point[1],z+point[2],.39+orbit,3.8,.69,Math.min(width*.92,height*.52),.49,.38];
  }
  // Target, camera azimuth/distance/elevation, pixels per world metre and film centre.
  switch (view) {
    case "lobby": return [x,centre+.08,z-.2, .37+orbit, 8.8,1.15+rise, Math.min(width*.26,height*.18), narrow?.5:.31, narrow?.245:.49];
    case "floor": return [x,centre,z, .43+orbit, 7.8,1.7+rise, Math.min(width*.255,height*.18), .5,.43];
    case "stack": return [x+stackX,stackY(row,count),z+plateFace, .025, 1.8,.015,
      Math.max(49,Math.min(69,height*.067))/stackPitch(count), .50,.42];
    default: {
      const target = motion && motion.family !== "neutral" ? motion.framing : [.04,centre,-.04];
      return station === chest
      ? [x,centre,z, -.42+orbit, 4.7,.98, Math.min(width*.58,height*.36), narrow?.50:.43,.41]
      : [x+target[0],target[1],z+target[2], .56+orbit, 6.05,1.07+rise, Math.min(width*.405,height*.245), narrow?.50:.46,.42];
    }
  }
}

function inside(x, y, polygon) {
  let contained = false;
  for (let i=0, j=polygon.length-1; i<polygon.length; j=i++) {
    const [ax,ay] = polygon[i], [bx,by] = polygon[j];
    if ((ay > y) !== (by > y) && x < (bx-ax)*(y-ay)/(by-ay)+ax) contained = !contained;
  }
  return contained;
}

function renderer(canvas, pose) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return null;
  const density = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(width * density);
  const h = Math.round(height * density);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
  const target = pose.slice(0,3);
  const [, , ,angle,distance,elevation,scale,frameX,frameY] = pose;
  const camera = add(target, [distance * Math.sin(angle), elevation, distance * Math.cos(angle)]);
  const forward = unit(sub(target, camera));
  const right = unit(cross(forward, up));
  const vertical = cross(right, forward);
  const focal = distance * scale;
  let items = [];
  let targetHit;
  const hits = [];
  function project(p) {
    const v = sub(p, camera);
    const depth = dot(v, forward);
    return [width * frameX + focal * dot(v, right) / depth,
      height * frameY - focal * dot(v, vertical) / depth, depth];
  }
  function shape(points, fill, line = null, lineWidth = .55) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }
  function plane(vertices, fill, line) {
    const near = .15;
    let points = vertices.map(project);
    if (points.some(p => p[2] < near)) {
      const clipped = [];
      for (let i=0; i<vertices.length; i++) {
        const j=(i+1)%vertices.length, a=points[i][2], b=points[j][2];
        if (a >= near) clipped.push(points[i]);
        if ((a >= near) !== (b >= near)) clipped.push(project(add(vertices[i],mul(sub(vertices[j],vertices[i]),(near-a)/(b-a)))));
      }
      if (clipped.length < 3) return;
      points = clipped;
    }
    if (points.every(p=>p[0] < -1) || points.every(p=>p[0] > width+1) ||
        points.every(p=>p[1] < -1) || points.every(p=>p[1] > height+1)) return;
    const hit = targetHit;
    items.push({ depth: points.reduce((d, p) => d + p[2], 0) / points.length,
      draw() {
        shape(points, fill, line);
        if (hit) hits.push({hit, sample: [points.reduce((s,p)=>s+p[0],0)/points.length,points.reduce((s,p)=>s+p[1],0)/points.length], contains:(x,y) => inside(x,y,points)});
      } });
  }
  function rod(a, b, diameter, colors) {
    const p = project(a), q = project(b);
    if (Math.min(p[2], q[2]) < .1) return;
    const depth = (p[2] + q[2]) / 2;
    const thick = focal * diameter / depth;
    if (Math.max(p[0],q[0]) < -thick || Math.min(p[0],q[0]) > width+thick ||
        Math.max(p[1],q[1]) < -thick || Math.min(p[1],q[1]) > height+thick) return;
    const hit = targetHit;
    items.push({ depth, draw() {
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (length < .01) return;
      if (hit) hits.push({hit, sample:[(p[0]+q[0])/2,(p[1]+q[1])/2], contains(x,y) {
        const dx = q[0]-p[0], dy = q[1]-p[1];
        const t = Math.min(1,Math.max(0,((x-p[0])*dx+(y-p[1])*dy)/(length*length)));
        return Math.hypot(x-p[0]-t*dx,y-p[1]-t*dy) < Math.max(5,thick/2);
      }});
      const nx = (q[1] - p[1]) / length * thick / 2;
      const ny = (p[0] - q[0]) / length * thick / 2;
      const gradient = ctx.createLinearGradient(p[0]-nx, p[1]-ny, p[0]+nx, p[1]+ny);
      colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.lineWidth = Math.max(.5, thick);
      ctx.lineCap = "round";
      ctx.strokeStyle = gradient;
      ctx.stroke();
    } });
  }
  function flush() {
    items.sort((a, b) => b.depth - a.depth).forEach(item => item.draw());
    items = [];
  }
  function decal(value,origin,size,color) {
    const [x,y,depth]=project(origin);
    if (depth<=.15 || size*focal/depth<3 || x< -width || x>width || y<0 || y>height+40) return;
    items.push({depth:depth-.008,draw:()=>lettering({ctx,project},value,origin,[size,0,0],[0,size,0],color)});
  }
  return { ctx, width, height, plane, rod, decal, flush, project, hits, eye:camera,
    pick(kind,index,stationId,stack) { targetHit = kind ? {kind,index,stationId,stack} : null; } };
}

// Each material has a top, front and side value. Faces are ordered in camera
// space, including the tilted pads and the metal parts that cross in front.
const black = ["#384243", "#202b2c", "#151d1e"];
const steel = ["#aab7b4", "#738380", "#495956"];
const plate = ["#80867c", "#343b3c", "#242e30"];
const chrome = ["#4c6463", "#9aa9a6", "#f0f3e7", "#84928c", "#394845"];
const tube = ["#35484c", "#738385", "#dce1ce", "#899084", "#404e50"];
const darkTube = ["#152121", "#354243", "#62706d", "#394642", "#1a2526"];
const rubber = ["#142224", "#263636", "#3c4b4c", "#263536", "#142121"];
const amber = ["#ad642f", "#ffc270", "#ffedb9", "#f7ad4a", "#97541f"];

function box(g, center, size, material, tilt = 0) {
  const [x, y, z] = center;
  const [rx, ry, rz] = size.map(v => v / 2);
  const point = (dx, dy, dz) => [x + dx, y + dy * Math.cos(tilt) - dz * Math.sin(tilt),
    z + dy * Math.sin(tilt) + dz * Math.cos(tilt)];
  const a = point(-rx, ry, -rz), b = point(rx, ry, -rz);
  const c = point(rx, ry, rz), d = point(-rx, ry, rz);
  const e = point(rx, -ry, -rz), f = point(rx, -ry, rz), j = point(-rx, -ry, rz);
  const k = point(-rx,-ry,-rz);
  const [dx,dy,dz]=sub(g.eye,center);
  g.plane(dx >= 0 ? [b,e,f,c] : [a,k,j,d],material[2]);
  g.plane(dz*Math.cos(tilt)-dy*Math.sin(tilt) >= 0 ? [c,f,j,d] : [b,e,k,a],material[1]);
  g.plane(dy*Math.cos(tilt)+dz*Math.sin(tilt) >= 0 ? [a,b,c,d] : [k,e,f,j],material[0]);
}

function cushion(g, center, width, length, thickness, tilt, taper=0) {
  const v = [0,Math.sin(tilt),Math.cos(tilt)];
  const n = [0,Math.cos(tilt),-Math.sin(tilt)];
  function ring(w, l, elevation) {
    const r = Math.min(w,l)*.16;
    const points = [];
    for (const [x,z,start] of [[1,1,0],[-1,1,90],[-1,-1,180],[1,-1,270]]) {
      for (let j = 0; j <= 4; j++) {
        const theta = (start+j*22.5)*Math.PI/180;
        const p = add(center,[(x*(w/2-r)+r*Math.cos(theta))*(z<0?1-taper:1),0,0]);
        points.push(add(add(p, mul(v,z*(l/2-r)+r*Math.sin(theta))), mul(n,elevation)));
      }
    }
    return points;
  }
  const bottom = ring(width*.96,length*.97,-thickness/2);
  const edge = ring(width,length,thickness*.18);
  const surface = ring(width*.93,length*.94,thickness/2);
  for (let i=0; i<edge.length; i++) {
    const j = (i+1)%edge.length;
    g.plane([bottom[i],bottom[j],edge[j],edge[i]], "#191c1e");
    g.plane([edge[i],edge[j],surface[j],surface[i]], i < 10 ? "#383d3d" : "#555a58");
  }
  const top = g.project(surface[2]), foot = g.project(surface[Math.floor(surface.length/2)]);
  const sheen = g.ctx.createLinearGradient(top[0],top[1],foot[0],foot[1]+.01);
  sheen.addColorStop(0,"#4d5150");
  sheen.addColorStop(.18,"#414545");
  sheen.addColorStop(.77,"#2e3132");
  sheen.addColorStop(1,"#222628");
  g.plane(surface,sheen);
  const seam = ring(width*.88, length*.90, thickness*.505);
  for (let i = 0; i < seam.length; i++) {
    g.rod(seam[i],seam[(i+1)%seam.length],.0025, ["#414745","#535956"]);
  }
}

// Print on a surface using the same projected basis as the metal under it.
function lettering(g, text, origin, across, upward, color, weight=650, tracking=0) {
  const [p,q,r] = [origin,add(origin,across),add(origin,upward)].map(g.project);
  if ([p,q,r].some(point => point[2] <= .15)) return;
  const ctx = g.ctx;
  ctx.save();
  ctx.transform((q[0]-p[0])/100,(q[1]-p[1])/100,(p[0]-r[0])/100,(p[1]-r[1])/100,p[0],p[1]);
  ctx.font = weight+" 100px system-ui, sans-serif";
  ctx.fillStyle = color;
  if (!tracking) ctx.fillText(text,0,0);
  else {
    let advance=0;
    for (const char of text) {
      ctx.fillText(char,advance,0);
      advance += ctx.measureText(char).width + tracking;
    }
  }
  ctx.restore();
}

const roomFinishes = {
  machines: ["#4c5853", "#293934", "#9aa99b"],
  "free-weights": ["#5d584c", "#343831", "#bc9a71"],
  "lower-body": ["#4d5455", "#2c3638", "#9ba9b5"],
  functional: ["#405e50", "#243d32", "#a0b38b"],
  cardio: ["#505954", "#293a35", "#cca06a"],
  track: ["#69836b", "#435d4b", "#dfc8a4"],
};

function studio(g,room) {
  const {ctx, width, height, plane, rod, flush} = g;
  if (room.id === "track") return athleticsGround(g);
  const [tile, nearTile, accent] = roomFinishes[room.id];
  const ambient = ctx.createLinearGradient(0, 0, width * .8, height);
  ambient.addColorStop(0, "#a29e8e");
  ambient.addColorStop(.58, "#7b837e");
  ambient.addColorStop(1, "#52615b");
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, width, height);
  // Tall metal-framed windows and poured concrete sections on the end wall.
  const wallZ = -5.15;
  const overhead=g.eye[1]>4.35;
  if (overhead) {
    // From above roof level the near walls and roof are cut away. Beyond
    // the glazing, paving and planted strips continue into the distance.
    plane([[-90,-.16,-70],[90,-.16,-70],[90,-.16,50],[-90,-.16,50]],"#8d998b");
    flush();
    for (let x=-34;x<32;x+=5.5) {
      plane([[x,-.15,-45],[x+5,-.15,-45],[x+5,-.15,22],[x,-.15,22]],"#a8afa1");
    }
    for(let i=0;i<8;i++){
      const x=-29+i*6.4;
      box(g,[x,1.03,-14-i%2*4.2],[4.3,2.4,6],["#9fa798","#899588","#7b897d"]);
    }
    flush();
  } else plane([[-12,4.35,wallZ],[12,4.35,wallZ],[12,4.35,10],[-12,4.35,10]], "#96978b");
  plane([[-9,-.04,wallZ],[-9,-.04,8],[-9,4.35,8],[-9,4.35,wallZ]], "#777b73");
  plane([[-12,-.04,wallZ],[12,-.04,wallZ],[12,4.35,wallZ],[-12,4.35,wallZ]], "#55615a");
  flush();
  for (let x = -10; x < 9; x += 2.2) {
    const upper=g.project([x,3.55,wallZ]), lower=g.project([x,.88,wallZ]);
    const sky = ctx.createLinearGradient(upper[0],upper[1],lower[0],lower[1]+.01);
    sky.addColorStop(0, "#92afb6");
    sky.addColorStop(.55, "#c2d0c8");
    sky.addColorStop(1, "#f5e1b5");
    plane([[x,.9,wallZ+.01],[x+2.10,.9,wallZ+.01],[x+2.10,3.55,wallZ+.01],[x,3.55,wallZ+.01]], sky);
  }
  flush();
  // Etched wordmark on the concrete lintel above the glazing.
  lettering(g,"TRACKER",[-6.85,3.72,wallZ+.07],[.44,0,0],[0,.43,0],"#e7e4d7",780,12);
  const title=t(room.name,room.zh).toLocaleUpperCase();
  lettering(g,title,[-1.60,3.76,wallZ+.07],[.34,0,0],[0,.30,0],"#e5e6d9",620,8);
  // Soft, distant rooftops visible only through the lower row of windows.
  for (let i=0; i<18; i++) {
    const x = -10+i*1.1;
    const y = 1.0 + (.5+.5*Math.sin(i*2.7))*.45;
    plane([[x,.9,wallZ+.025],[x+1.07,.9,wallZ+.025],[x+1.07,y,wallZ+.025],[x,y,wallZ+.025]], "#a3b2a7");
    // Glazing picks up faint vertical reflections of the neighbouring frames.
    plane([[x+.32,.94,wallZ+.03],[x+.42,.94,wallZ+.03],[x+.83,3.55,wallZ+.03],[x+.73,3.55,wallZ+.03]],
      "rgba(246,244,218,.08)");
    for (let j=0;j<4;j++) {
      const left=x+.06+j*.24;
      plane([[left,y-.12,wallZ+.035],[left+.13,y-.12,wallZ+.035],[left+.13,y-.07,wallZ+.035],[left,y-.07,wallZ+.035]],
        "rgba(72,101,100,.12)");
    }
  }
  flush();
  for (let x = -10; x < 9; x += 1.1) {
    rod([x,.88,wallZ+.06], [x,3.58,wallZ+.06], .036, darkTube);
  }
  plane([[-11,.61,wallZ+.035],[11,.61,wallZ+.035],[11,.74,wallZ+.035],[-11,.74,wallZ+.035]],accent);
  for (const y of [.85, 2.18, 3.58]) {
    rod([-10,y,wallZ+.07], [10,y,wallZ+.07], .07, darkTube);
  }
  for (let x = -8; x < 9; x += 4.4) {
    box(g,[x,1.98,wallZ+.24],[.24,3.96,.29],["#687773","#525e58","#404d49"]);
  }
  // Ceiling joists and light bars sit above the equipment.
  if (overhead) {
    box(g,[0,4.35,wallZ],[24,.085,.29],steel);
    box(g,[-9,4.35,1.33],[.29,.085,13],steel);
  } else {
    for (let x = -10; x < 9; x += 2.9) {
      rod([x,4.14,-4.3],[x,4.14,9.3],.135,darkTube);
      rod([x+.09,4.04,-3.15],[x+.09,4.04,4.7],.052,["#b9b9a2","#fff6d8"]);
    }
  }
  // Warm suspended linear fixtures over the free-weight bays.
  for (const x of [-7.2,-4.6,-1.7,1.3]) {
    const z = -3.2;
    for (const end of [x,x+1.5]) rod([end,3.7,z],[end,2.52,z],.018,darkTube);
    box(g,[x+.75,2.51,z],[1.73,.075,.09],black);
    box(g,[x+.75,2.49,z+.050],[1.68,.024,.021],["#fff3cf","#e0d4ad","#7d8074"]);
  }
  flush();
  const flooring = ctx.createLinearGradient(0, height*.33, 0, height);
  flooring.addColorStop(0,tile);
  flooring.addColorStop(1,nearTile);
  plane([[-20,-.04,wallZ],[20,-.04,wallZ],[20,-.04,24],[-20,-.04,24]], flooring);
  flush();
  // Daylight bands follow the floor plane into the room.
  for (let x = -11; x < 8; x += 2.2) {
    plane([[x,-.035,-4.1],[x+1.86,-.035,-4.1],[x+4.4,-.035,2.4],[x+2.54,-.035,2.4]], "rgba(255,215,145,.14)");
  }
  flush();
  for (let x = -9; x < 9; x += 1.32) {
    for (let z=-4.35;z<9;z+=1.32) {
      const tone = Math.sin(x*9.15+z*2.35) > .3 ? "rgba(161,170,155,.034)" : "rgba(12,21,19,.025)";
      plane([[x,-.03,z],[x+1.31,-.03,z],[x+1.31,-.03,z+1.31],[x,-.03,z+1.31]],tone);
      rod([x,-.028,z],[x,-.028,z+1.32],.008,["#344238","#536052"]);
      rod([x,-.028,z],[x+1.32,-.028,z],.008,["#344238","#535f53"]);
    }
  }
  flush();
}

// The outdoor exercises occupy a separate athletics area, with the infield,
// oval and bleachers visible beyond the three usable stations.
function athleticsGround(g) {
  const {ctx,width,height,plane,rod,flush}=g;
  const sky=ctx.createLinearGradient(0,0,0,height*.72);
  sky.addColorStop(0,"#88a8b7");
  sky.addColorStop(.68,"#dbe1cf");
  sky.addColorStop(1,"#e5d7b4");
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,width,height);
  plane([[-65,-.05,-42],[65,-.05,-42],[65,-.05,35],[-65,-.05,35]],"#657d5d");
  flush();
  for (let x=-34;x<35;x+=3.8) {
    const crown=3+Math.cos(x)*.64;
    const points=Array.from({length:16},(_,i) => {
      const t=i*Math.PI/8;
      return [x+3.1*Math.cos(t),crown+1.9*Math.sin(t),-21];
    });
    rod([x,.08,-21],[x,crown,-21],.28,darkTube);
    plane(points,"#526b5b");
  }
  for (let row=0;row<5;row++) {
    box(g,[0,.24+row*.34,-9.6-row*.55],[19,.35,.72],["#bdc1b2","#879388","#65796e"]);
    rod([-9.7,.45+row*.34,-9.28-row*.55],[9.7,.45+row*.34,-9.28-row*.55],.035,steel);
  }
  flush();
  plane([[-35,-.035,-7.3],[35,-.035,-7.3],[35,-.035,-3.15],[-35,-.035,-3.15]],"#9c6553");
  flush();
  for(let i=0;i<5;i++){
    const z=-7.26+i*1.01;
    plane([[-35,-.029,z],[35,-.029,z],[35,-.029,z+.033],[-35,-.029,z+.033]],"#e6dcc3");
  }
  for(let x=-18;x<18;x+=2.6) {
    plane([[x,-.033,-3.1],[x+1.3,-.033,-3.1],[x+1.3,-.033,16],[x,-.033,16]],"rgba(218,215,155,.047)");
  }
  flush();
}

function floorShadow(g, x, z, rx, rz, color) {
  const points = Array.from({length: 40}, (_, i) => {
    const t = i * Math.PI / 20;
    return [x + Math.cos(t)*rx, -.015, z + Math.sin(t)*rz];
  });
  g.plane(points, color);
}

// Front of the Versa tower, seen from the aisle. Keep the row positions in
// one coordinate system for picking, camera framing and the printed decals.
function disc(g, x, y, z, radius, colour) {
  g.plane(Array.from({length:12}, (_, i) => {
    const angle=i*Math.PI/6;
    return [x+radius*Math.cos(angle),y+radius*Math.sin(angle),z];
  }),colour);
}

function press(g, {plateIndex, plateCount, phase, pinMotion, armPosition, view, weights,
  pairedWeights, unit:loadUnit="kg", hasAddOn, addOnActive, highlight=true}) {
  const {rod, flush} = g;
  const detail = view === "stack";
  const stackHit = view === "floor" ? "machine" : "stack";
  const steelTube = ["#6e7777","#b7bebe","#e5e9e5","#bcc4c4","#7b8584"];
  const graphite = ["#5d6161","#3c4142","#282d2e"];
  const yellow = ["#b77a0c","#f5b932","#ffe292","#d58f16"];
  const count = Math.min(32,Number.isSafeInteger(plateCount) && plateCount>0 ? plateCount : 16);
  const selected = Number.isSafeInteger(plateIndex) && plateIndex>=0 && plateIndex<count ? plateIndex : -1;
  const extension = armPosition ?? (phase === "active" ? 1 : 0);
  const pitch = stackPitch(count);
  const level = index => stackY(index,count) + (index<=selected ? extension*.065 : 0);

  if (!detail) {
    for (let ring=0;ring<7;ring++) {
      floorShadow(g,.03,-.01,1.08-ring*.072,.90-ring*.052,"rgba(4,11,13,.065)");
    }
    flush();
  }
  g.pick(stackHit);
  box(g,[stackX,.075,stackZ],[.49,.11,.34],graphite);
  box(g,[stackX,.82,stackZ-.098],[.46,1.46,.11],graphite);
  for (const side of [-1,1]) {
    const x=stackX+side*.211;
    box(g,[x,.832,stackZ],[.066,1.48,.29],steel);
    rod([x,.11,stackZ+.137],[x,1.55,stackZ+.137],.052,steelTube);
    rod([x-side*.039,.13,stackZ+.123],[x-side*.039,1.51,stackZ+.123],.018,darkTube);
    rod([stackX+side*.093,.13,stackZ],[stackX+side*.093,1.54,stackZ],.021,chrome);
  }
  box(g,[stackX,1.548,stackZ],[.49,.088,.32],graphite);
  rod([stackX-.207,1.583,stackZ-.07],[stackX+.207,1.583,stackZ-.07],.055,steelTube);
  rod([stackX,stackY(0,count),stackZ],[stackX,1.52,stackZ],.014,rubber);
  const screenZ=stackZ+.165;
  box(g,[stackX,1.536,screenZ],[.295,.07,.012],black);
  if (highlight && view !== "lobby") rod([stackX-.135,1.505,screenZ+.009],[stackX+.135,1.505,screenZ+.009],.004,yellow);

  // The pin secures the chosen plate and all plates above it. The cutaway
  // during adjustment removes the near press arm from the selector sightline.
  for (let i=0;i<count;i++) {
    const y=level(i);
    g.pick(detail?"plate":stackHit,i);
    box(g,[stackX,y,stackZ],[.346,pitch*.90,.222],plate);
    box(g,[stackX,y,plateFace],[.323,pitch*.69,.004],graphite);
    disc(g,stackX,y,plateFace+.003,pitch*.195,"#989993");
    disc(g,stackX,y,plateFace+.004,pitch*.155,"#11181a");
    if (pinMotion?.previous === i && i !== selected) {
      disc(g,stackX,y,plateFace+.005,pitch*.24,"rgba(255,215,145,.65)");
      disc(g,stackX,y,plateFace+.006,pitch*.19,"#242b2c");
    }
  }
  if (selected>=0) {
    const y=pinMotion ? stackY(pinMotion.row,count)+extension*.065 : level(selected);
    const tip=plateFace+.008+(pinMotion?.offset??0);
    g.pick(detail?"plate":stackHit,selected);
    rod([stackX,y,tip-.008],[stackX,y,tip+.068],.014,chrome);
    rod([stackX,y,tip+.045],[stackX,y,tip+.077],.033,yellow);
    disc(g,stackX,y,tip+.079,.016,"#f7bf44");
    // Tether hangs from its eyelet and follows the handle as it pulls out.
    let last=[stackX-.158,.155,plateFace+.035];
    for(let i=1;i<=13;i++) {
      const t=i/13;
      const next=[stackX-.158*(1-t),.155+(y-.155)*t-.064*Math.sin(t*Math.PI),
        plateFace+.035+(tip+.058-plateFace-.035)*t+.027*Math.sin(t*Math.PI)];
      rod(last,next,.005,darkTube);last=next;
    }
  }
  if (hasAddOn) {
    g.pick(detail?"addon":stackHit);
    const y=stackY(0,count)+.070;
    box(g,[stackX,y,plateFace],[.24,.043,.045],black);
    const knobX=stackX+(addOnActive ? .077 : -.077);
    rod([knobX,y,plateFace+.026],[knobX,y,plateFace+.055],.035,yellow);
  }

  if (!detail) {
    g.pick("machine");
    // VS-S13: two independent rising press arms pivot near the floor.
    // The seat is clear overhead and the split headrest follows its recline.
    const seatX=-.23;
    rod([seatX-.34,.075,-.48],[stackX+.20,.075,-.48],.080,steelTube);
    rod([seatX-.34,.075,.47],[seatX+.34,.075,.47],.076,steelTube);
    rod([seatX,.076,-.50],[seatX,.076,.52],.093,steelTube);
    for(const z of [-.50,.50]) for (const side of [-1,1])
      box(g,[seatX+side*.32,.037,z],[.096,.050,.118],black);
    rod([seatX,.075,-.26],[seatX,.36,.15],.083,steelTube);
    rod([seatX,.22,.11],[seatX,.38,.17],.086,darkTube);
    rod([seatX,.36,-.015],[seatX,.39,.27],.086,darkTube);
    rod([seatX,.088,-.18],[seatX,1.115,-.34],.069,steelTube);
    rod([seatX,.82,-.33],[stackX-.18,.82,stackZ-.06],.08,steelTube);
    cushion(g,[seatX,.426,.16],.355,.345,.098,-.035,.10);
    cushion(g,[seatX,.832,-.165],.34,.66,.095,-1.34,.18);
    cushion(g,[seatX,1.261,-.265],.257,.185,.092,-1.34,.14);
    rod([seatX-.09,.347,.115],[seatX-.205,.342,.143],.024,chrome);
    rod([seatX-.170,.345,.137],[seatX-.207,.342,.143],.035,rubber);
    for (const side of [-1,1]) {
      const x=seatX+side*.322;
      const pivot=[x,.13,.46], axis=unit([1,0,side*.17]);
      const angle=extension*.26;
      function arm(y,z,dx=0) {
        const offset=[side*dx,y-pivot[1],z-pivot[2]];
        return add(pivot,add(add(mul(offset,Math.cos(angle)),mul(cross(axis,offset),Math.sin(angle))),
          mul(axis,dot(axis,offset)*(1-Math.cos(angle)))));
      }
      rod([x,.078,-.48],pivot,.077,steelTube);
      rod([x-.05,.13,.46],[x+.05,.13,.46],.119,darkTube);
      rod([x-.063,.13,.46],[x+.063,.13,.46],.064,chrome);
      const points=[[.14,.46],[.28,.315],[.46,.208,.027],[.61,.156,.044],[.79,.138,.047],[1.04,.138,.047]];
      for(let i=1;i<points.length;i++) rod(arm(...points[i-1]),arm(...points[i]),.066,steelTube);
      rod(arm(.82,.138,.047),arm(.99,.138,.047),.076,chrome);
      rod(arm(1.015,.138,.047),arm(1.067,.138,.047),.065,rubber);
      rod(arm(1.066,.138,.047),arm(1.078,.138,.047),.065,yellow);
      rod(arm(.971,.138,.045),arm(.971,.201,-.115),.030,chrome);
      rod(arm(.971,.157,-.012),arm(.971,.203,-.121),.047,rubber);
      rod([seatX,.19,-.27],arm(.27,.327),.009,darkTube);
    }
  }
  flush();
  g.pick(null);
  if (detail && weights?.length) {
    const paired=pairedWeights?.length === weights.length;
    for (let i=0;i<Math.min(count,weights.length);i++) {
      const y=level(i)-pitch*.19, size=pitch*.45;
      const ink=i===selected?"#ffe59c":"#f2f1e7";
      const metricColumn = paired && loadUnit==="kg";
      lettering(g,String(weights[i])+" "+loadUnit,[stackX+(metricColumn ? .032 : -.144),y,plateFace+.006],
        [size,0,0],[0,size,0],ink);
      if (paired) lettering(g,String(pairedWeights[i])+" "+(metricColumn?"lb":"kg"),
        [stackX+(metricColumn ? -.144 : .032),y,plateFace+.006],[size,0,0],[0,size,0],"#dce2dc");
    }
  }
  if (!detail) lettering(g,"CHEST PRESS",[stackX-.12,1.523,screenZ+.011],[.032,0,0],[0,.032,0],"#d2d6c9");
}

let grain;
function materialGrain(ctx,width,height) {
  if (!grain) {
    const tile=document.createElement("canvas");
    tile.width=tile.height=96;
    const brush=tile.getContext("2d");
    const image=brush.createImageData(96,96);
    let seed=73;
    for (let i=0;i<image.data.length;i+=4) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const gray=seed>>>24;
      image.data.set([gray,gray,gray,7],i);
    }
    brush.putImageData(image,0,0);
    grain=tile;
  }
  ctx.fillStyle=ctx.createPattern(grain,"repeat");
  ctx.fillRect(0,0,width,height);
}

function stationPainter(scene,station,interactive) {
  const translate = ([x,y,z]) => [x+station.x,y,z+station.z];
  return {
    ctx:scene.ctx, flush:scene.flush, eye:sub(scene.eye,[station.x,0,station.z]),
    project:p => scene.project(translate(p)),
    plane:(points,color,line) => scene.plane(points.map(translate),color,line),
    rod:(a,b,width,colors) => scene.rod(translate(a),translate(b),width,colors),
    label:(value,point,size,color) => scene.decal(value,translate(point),size,color),
    pick:(kind,index,stack) => scene.pick(interactive && kind,index,station.id,stack),
  };
}

// Build static geometry once. Orbiting or resizing only projects the stored
// surfaces, including for large models such as the multi-tier dumbbell rack.
const equipmentMeshes=new Map();
function modelAt(station) {
  if (equipmentMeshes.has(station.id)) return equipmentMeshes.get(station.id);
  const commands=[];
  let height=0;
  function vertex([x,y,z]) {
    height=Math.max(height,y);
    return [station.x+x,y,station.z+z];
  }
  drawGymEquipment({
    plane(points,color) {
      const vertices=points.map(vertex);
      commands.push(g => g.plane(vertices,color));
    },
    rod(start,end,width,colors) {
      const a=vertex(start),b=vertex(end);
      commands.push(g => g.rod(a,b,width,colors));
    },
    box(centre,size,material,tilt=0) {
      const p=vertex(centre);
      height=Math.max(height,p[1]+(Math.abs(size[1]*Math.cos(tilt))+Math.abs(size[2]*Math.sin(tilt)))/2);
      commands.push(g => box(g,p,size,material,tilt));
    },
    label(value,point,size,color) {
      const position=vertex(point);
      commands.push(g=>g.decal(value,position,size,color));
    },
  },station.model);
  const mesh={height,paint:g => commands.forEach(command => command(g))};
  equipmentMeshes.set(station.id,mesh);
  return mesh;
}

function visibleStations(g,{station:selected,room},view) {
  if (view === "stack") return [selected];
  const focus=selected && g.project([selected.x,1.1,selected.z]);
  return room.stations.map(station => {
    const [x,y,depth]=g.project([station.x,1.1,station.z]);
    const edge=g.project([station.x+.9,1.1,station.z]);
    const margin=Math.max(16,Math.abs(x-edge[0])*2.8);
    if (station !== selected) {
      if (depth < .3 || x < -margin || x > g.width+margin || y < -margin || y > g.height+margin) return null;
      // Step into the aisle for a focused view. An adjacent bay between the
      // lens and the seat should not hide the machine or its controls.
      if (focus && depth < focus[2]-.5 && Math.abs(x-focus[0]) < margin*.90) return null;
    }
    return {station,depth};
  }).filter(Boolean).sort((a,b) => b.depth-a.depth).map(item => item.station);
}

function bayMarkings(g,station,selected,tappable) {
  // Flush metal guides mark the usable area. The amber corners identify the
  // selected station equally well on the weights floor and on the track.
  const w=1.38,d=1.42;
  if (tappable) {
    // On a phone the gaps between parallel bars can exceed their physical
    // grips in size. The marked floor is also a target, behind all hardware.
    const corners=[[-w,-d],[w,-d],[w,d],[-w,d]].map(([x,z]) => g.project([station.x+x,0,station.z+z]));
    if (corners.every(point=>point[2]>.15)) {
      g.hits.push({hit:{kind:"machine",stationId:station.id},contains:(x,y)=>inside(x,y,corners)});
    }
  }
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    const x=station.x+w*sx,z=station.z+d*sz;
    const line=selected ? amber : ["#777e72","#9c9b8b"];
    const width=selected ? .050 : .019;
    g.rod([x,.002,z],[x-.34*sx,.002,z],width,line);
    g.rod([x,.002,z],[x,.002,z-.27*sz],width,line);
  }
}

function floorRoute(g,from,to,progress) {
  // Follow the aisle, then turn into the destination bay.
  const start=from && from!==to ? [from.x,from.z+1.46] : [to.x-1.6,to.z+2.25];
  const end=[to.x,to.z+1.34];
  const aisle=Math.max(start[1],end[1]+.28);
  const points=[start,[start[0],aisle],[end[0],aisle],end];
  const legs=points.slice(1).map(([x,z],i)=>Math.hypot(x-points[i][0],z-points[i][1]));
  let remaining=legs.reduce((a,b)=>a+b,0)*progress;
  for(let i=0;i<legs.length && remaining>0;i++) {
    const length=legs[i];
    if(!length) continue;
    const [x,z]=points[i],dx=(points[i+1][0]-x)/length,dz=(points[i+1][1]-z)/length;
    const visible=Math.min(length,remaining);
    for(let d=0;d<visible;d+=.32) {
      const next=Math.min(visible,d+.18);
      g.rod([x+dx*d,.012,z+dz*d],[x+dx*next,.012,z+dz*next],.045,amber);
    }
    remaining-=length;
  }
}

function draw(canvas, options, pose, location) {
  const g = renderer(canvas, pose);
  if (!g) return;
  const stations=options.demo || options.equipmentFocus && options.view==="station" && location.station ? [location.station] : visibleStations(g,location,options.view);
  if(options.threeGym)options.threeGym.render(options,pose,location.station,g.width,g.height,stations,
    options.compositePress && options.threePress ? options.threePress.model : null);
  if(options.demo && (options.threeGym || options.threePress)) {
    g.ctx.clearRect(0,0,g.width,g.height);
    for(let i=0;i<5;i++)floorShadow(g,location.station.x,location.station.z,1.02-i*.10,.90-i*.09,"rgba(28,48,42,.041)");
    g.flush();
    return g;
  }
  studio(g,location.room);
  const next=stationsById.get(options.nextStationId);
  const previous=stationsById.get(options.fromStationId);
  const navigation=options.view==="floor" || options.view==="station" && options.restCue;
  if(navigation && next?.room===location.room.id) floorRoute(g,previous?.room===next.room ? previous : location.station,next,options.routeProgress);
  for (const station of stations) {
    const selected=station===location.station && (options.highlight || options.restCue) || station===next && navigation;
    if (options.view !== "stack") bayMarkings(g,station,selected && options.view !== "lobby",options.view === "floor");
    if(options.restCue && station===location.station) {
      const z=station.z+1.27;
      g.rod([station.x-.42,.015,z],[station.x+.42,.015,z],.05,amber);
    }
    if(station===location.station && options.motion?.family==="neutral" && options.armPosition>0) {
      const span=.42*options.armPosition;
      g.rod([station.x-span,.01,station.z+.88],[station.x+span,.01,station.z+.88],.045,amber);
    }
    if (station !== chest) {
      floorShadow(g,station.x+.09,station.z+.10,1.25,1.45,"rgba(14,24,21,.14)");
      floorShadow(g,station.x,station.z,.99,1.12,"rgba(12,21,19,.14)");
    }
  }
  g.flush();
  for (const station of stations) {
    const interactive=options.inspect || options.view === "floor" || station === location.station;
    const configured=station===location.station && options.view==="station" && !!options.equipmentSetup;
    if (station === chest && options.threePress) {
      if (options.compositePress) {
        // Composite at the station's depth so nearer machines also win pointer hits.
        if(!options.threeGym)g.ctx.drawImage(options.threePress.canvas,0,0,g.width,g.height);
        if(interactive) g.hits.push({hit:{kind:"machine",stationId:chest.id},contains(x,y) {
          const rect=canvas.getBoundingClientRect();
          return !!options.threePress.hit(x+rect.left,y+rect.top);
        }});
      }
      continue;
    }
    if (station === chest && (!configured || versaStack(options.equipmentSetup))) {
      const p=stationPainter(g,station,interactive);
      const focused=station === location.station && (options.view === "stack" || options.view === "station");
      const position=options.motion?.family==="neutral" ? 0 : options.armPosition;
      if(configured) {
        const setup=options.equipmentSetup;
        const pick=p.pick;
        p.pick=(kind,index)=>pick(kind==="plate" ? "equipment-row" : kind==="machine" ? kind : "equipment",index);
        if(options.phase==="active" || options.phase==="confirm") p.pick=()=>pick("machine");
        press(p,{...options,view:options.equipmentFocus?"stack":options.view,armPosition:position,
          weights:setup.rows,pairedWeights:setup.pairedRows,unit:setup.unit,hasAddOn:setup.trimCount>1,
          addOnActive:setup.trimIndex>0,plateIndex:setup.rowIndex,plateCount:setup.rows.length,pinMotion:options.adjustment});
      } else press(p,focused ? {...options,armPosition:position} : {view:"floor",highlight:station === location.station && options.highlight});
    } else {
      // The live hit regions retain their established controls when a focused
      // station is painted by WebGL. Measuring them requires projected faces.
      const onGpu=!!options.threeGym;
      if(onGpu){g.ctx.save();g.ctx.globalAlpha=0;}
      g.pick(interactive && "machine",undefined,station.id);
      if (station === location.station && options.view === "station" && (options.motion || configured)) {
        const painter=stationPainter(g,station,true);
        painter.box=(point,size,material,tilt) => box(painter,point,size,material,tilt);
        drawGymEquipment(painter,station.model,{...options,amount:options.armPosition});
      } else modelAt(station).paint(g);
      g.flush();
      g.pick(null);
      if(onGpu)g.ctx.restore();
    }
  }
  if (!matchMedia("(max-width:740px), (pointer:coarse) and (max-height:600px)").matches) {
    const shade = g.ctx.createRadialGradient(g.width*.50,g.height*.45,g.height*.3,
      g.width*.50,g.height*.45,Math.max(g.width*.72,g.height*.85));
    shade.addColorStop(0,"rgba(7,18,18,0)");
    shade.addColorStop(1,"rgba(7,18,18,.39)");
    g.ctx.fillStyle = shade;
    g.ctx.fillRect(0,0,g.width,g.height);
    const sun = g.ctx.createRadialGradient(g.width*.16,-g.height*.04,0,g.width*.16,-g.height*.04,g.height*1.1);
    sun.addColorStop(0,"rgba(255,221,158,.20)");
    sun.addColorStop(1,"rgba(255,221,158,0)");
    g.ctx.fillStyle = sun;
    g.ctx.fillRect(0,0,g.width,g.height);
  }
  materialGrain(g.ctx,g.width,g.height);
  return g;
}

let departingCamera;
const limit = (value,min,max) => Math.min(max,Math.max(min,value));
// Never treat an interpolated position or superseded destination as seated.
export function nextSelectorTween(active,from,start) {
  return active || from==null ? null : {from,previous:from,start};
}

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const directSelector = options => document.documentElement.dataset.version === "better" &&
  (options.view === "stack" || options.equipmentFocus);

export function gymScene(options = {}) {
  // Define lazily so model and logger tools can also be imported without a DOM.
  if (!customElements.get("tracker-gym-scene")) {
    class GymScene extends HTMLElement {
      connectedCallback() {
        this.setAttribute("aria-hidden", "true");
        this.canvas ??= this.appendChild(document.createElement("canvas"));
        this.orbit ??= 0;
        if (!this.pose && !directSelector(this.options) && !this.options.demo && departingCamera && performance.now()-departingCamera.time < 450 &&
            this.location.room.id === departingCamera.roomId && this.options.view !== departingCamera.view && !reducedMotion()) {
          this.tween = {from:departingCamera.pose, start:performance.now()};
          this.dataset.cameraMoving = "true";
        }
        if (departingCamera?.stationId && this.location.station?.id === departingCamera.stationId &&
            performance.now()-departingCamera.time < 450 && !reducedMotion()) {
          this.armFrom = departingCamera.armPosition;
          this.armStart = performance.now();
        }
        this.observer = new ResizeObserver(() => this.redraw());
        this.observer.observe(this);
        this.listeners = new AbortController();
        const listen = (event, fn) => this.addEventListener(event, fn, {signal:this.listeners.signal});
        const syncVisibility=()=> {
          if (document.hidden) {
            if(this.options.demo) this.cueStart=this.pausedAt=null;
            cancelAnimationFrame(this.frame);
            this.frame=0;
          } else this.redraw();
        };
        document.addEventListener("visibilitychange",syncVisibility,{signal:this.listeners.signal});
        matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change",()=>{
          this.pinTween=this.pinMotion=this.setupTween=this.cueStart=this.pausedAt=null;
          this.options.motionCue=null;
          this.redraw();
        },{signal:this.listeners.signal});
        this.canvas.addEventListener("contextlost", () => this.canvasUnavailable(), {signal:this.listeners.signal});
        this.canvas.addEventListener("contextrestored", () => {
          this.classList.remove("gym-no-canvas");
          this.redraw();
        }, {signal:this.listeners.signal});
        let drag;
        listen("pointerdown", event => {
          if (!event.isPrimary || event.button !== 0) return;
          drag = {x:event.clientX, y:event.clientY, orbit:this.orbit, row:this.row, pointer:event.pointerId, moved:false};
          this.setPointerCapture(event.pointerId);
        });
        listen("pointermove", event => {
          if (drag?.pointer !== event.pointerId) {
            if (event.pointerType === "mouse") this.dataset.overTarget = String(!!this.hitTest(event.clientX,event.clientY));
            return;
          }
          const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
          if (Math.hypot(dx,dy)>7) drag.moved = true;
          if (!drag.moved) return;
          if (this.isScrollingStack) this.setRow(drag.row-dy / this.rowPixels);
          else if(this.options.demo)this.orbit=drag.orbit+dx/this.clientWidth*Math.PI;
          else if (this.options.phase !== "active" && !reducedMotion()) this.orbit = limit(drag.orbit+dx/this.clientWidth*1.35,-.52,.52);
          this.redraw();
        });
        listen("pointerup", event => {
          if (drag?.pointer !== event.pointerId) return;
          const tap = !drag.moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<=7;
          drag=null;
          if (!tap || this.dataset.cameraMoving === "true" && !this.options.inspect) return;
          const hit = this.hitTest(event.clientX,event.clientY);
          if (hit) this.dispatchEvent(new CustomEvent("gym-"+hit.kind,{bubbles:true,
            detail:{index:hit.index,stack:hit.stack,stationId:hit.stationId,roomId:this.location.room.id}}));
        });
        this.addEventListener("wheel", event => {
          if (!this.isScrollingStack || !event.deltaY) return;
          event.preventDefault();
          const pixels=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?this.clientHeight:1);
          this.setRow(this.row+pixels/this.rowPixels);
          this.redraw();
        }, {passive:false,signal:this.listeners.signal});
        listen("lostpointercapture", () => { drag = null; });
        try {
          if (!this.canvas.getContext("2d")) {
            this.canvasUnavailable();
            return;
          }
        } catch {
          this.canvasUnavailable();
          return;
        }
        this.classList.remove("gym-no-canvas");
        this.redraw();
      }
      setRenderer(name) {
        if (this.dataset.renderer === name) return;
        this.dataset.renderer = name;
        this.dispatchEvent(new Event("gym-renderer-change"));
      }
      canvasUnavailable() {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.classList.add("gym-no-canvas");
        this.tween = this.pose = this.projection = null;
        this.dataset.cameraMoving = "false";
        delete this.dataset.selectorPending;
        if (this.threeGym) this.threeGym.canvas.style.display = "none";
        if (this.threePress) {
          this.threePress.canvas.style.display = "none";
          this.threePress.decals.hidden = true;
        }
        this.setRenderer("unavailable");
      }
      get rowPixels() {
        if(this.options.chestDock) return Math.min(this.clientWidth/.38*stackPitch(this.plateCount),68);
        return Math.max(49,Math.min(69,this.clientHeight*.067)); }
      get isScrollingStack() {
        return this.options.view==="stack" || this.options.equipmentFocus && this.options.equipmentSetup?.rows?.length &&
          equipmentAnchor(this.location.station?.model,this.options.equipmentSetup).pitch>0;
      }
      get plateCount() { return limit(this.options.equipmentSetup?.rows?.length || this.options.plateCount || this.options.weights?.length || 14,1,40); }
      setRow(row) { this.row=limit(row,0,this.plateCount-1); }
      hitTest(clientX,clientY) {
        if (this.dataset.renderer === "three" && !this.compositePress) return this.threePress.hit(clientX,clientY);
        if (!this.projection || this.options.view === "lobby") return null;
        const rect=this.canvas.getBoundingClientRect();
        if (this.projection.width !== rect.width || this.projection.height !== rect.height) return null;
        const x=clientX-rect.left, y=clientY-rect.top;
        if (x<0 || x>rect.width || y<0 || y>rect.height) return null;
        const hits=this.projection.hits;
        for (let i=hits.length-1;i>=0;i--) {
          if (hits[i].contains(x,y)) return hits[i].hit;
        }
        return null;
      }
      screenPoint(kind,index,stack) {
        if(this.dataset.renderer==="three" && !this.compositePress) return this.threePress.screenPoint(kind,index);
        if (!this.projection) return null;
        const station=kind === "machine" && typeof index === "string" ? stationsById.get(index) : this.location.station;
        if (!station || station.room !== this.location.room.id) return null;
        if (this.dataset.renderer==="three" && station===chest && this.compositePress) {
          return this.threePress.screenPoint(kind,index,(x,y)=>this.hitTest(x,y)?.stationId===chest.id);
        }
        const rect=this.canvas.getBoundingClientRect();
        let world;
        if (kind.startsWith("equipment") || kind === "machine" && (station !== chest || this.options.equipmentSetup)) {
          // A mat has no upright frame, and the space between pull-up bars
          // is empty. Anchor labels and picking to a visible painted surface.
          const [sx,sy]=this.projection.project([station.x,modelAt(station).height*.49,station.z]);
          const candidates=this.projection.hits.filter(h => h.sample && h.hit.stationId === station.id && h.hit.kind === kind &&
            (kind!=="equipment-row" || index===h.hit.index) && (!stack || h.hit.stack===stack))
            .map(({sample:[x,y]}) => ({x,y,d:(x-sx)**2+(y-sy)**2}))
            .filter(({x,y}) => x>=0 && y>=0 && x<rect.width && y<rect.height)
            .sort((a,b) => a.d-b.d);
          for (const point of candidates) {
            const x=point.x+rect.left,y=point.y+rect.top;
            const hit=this.hitTest(x,y);
            if (hit?.stationId===station.id && hit.kind===kind && (kind!=="equipment-row" || hit.index===index) && (!stack || hit.stack===stack)) return {x,y};
          }
          return null;
        }
        if (kind === "machine") world = [-.23,.90,-.109];
        else if (kind === "stack") world=[stackX,.64,plateFace];
        else if (kind === "plate") world=[stackX-.06,stackY(index ?? 0,this.plateCount),plateFace+.005];
        else if (kind === "addon") world=[stackX,stackY(0,this.plateCount)+.070,plateFace+.025];
        else return null;
        const [x,y,depth]=this.projection.project([world[0]+station.x,world[1],world[2]+station.z]);
        return depth>0 ? {x:x+rect.left,y:y+rect.top} : null;
      }
      updateScene(options) {
        const prior=this.options?.view;
        const previous=this.location;
        const oldSetup=this.options?.equipmentSetup,oldFocus=this.options?.equipmentFocus,oldNext=this.options?.nextStationId;
        const oldRest=this.options?.restCue,oldFrom=this.options?.fromStationId;
        const oldRoute=this.options?.route;
        const oldPhase=this.options?.phase, oldCue=this.options?.motionCue, oldExercise=this.options?.exerciseId;
        const oldPin=this.options?.plateIndex;
        const newStack=Object.hasOwn(options,"profileId") && this.options?.profileId !== options.profileId;
        if (newStack || options.plateIndex === null) this.pinTween=null;
        if (!newStack && options.plateIndex >= 0 && options.plateIndex != null && previous && oldPin !== options.plateIndex && !reducedMotion()) {
          this.pinTween=nextSelectorTween(this.pinTween,oldPin,performance.now());
          this.pinMotion=null;
        }
        if(options.demoView && options.demoView!==this.options?.demoView) this.orbit=0;
        this.options = {view:"station", ...this.options, ...options};
        if ((oldRoute && oldRoute!==this.options.route) || (oldExercise && oldExercise!==this.options.exerciseId)) {
          this.options={...this.options,motionCue:null,demo:false,demoPose:0};
          this.cueStart=null;
        }
        this.location=sceneLocation(this.options);
        const {scene,motion}=stationPresentation(this.options,this.location.station?.id);
        this.options=scene;
        this.dataset.gymView=this.options.view;
        this.dataset.gymRoom=this.location.room.id;
        this.dataset.gymStation=this.location.station?.id ?? "";
        const setup=this.options.equipmentSetup;
        this.dataset.equipmentFocus=String(!!this.options.equipmentFocus);
        this.dataset.equipmentProfile=setup?.profileId ?? "";
        this.motion=motion;
        this.dataset.illustration=this.options.demo ? this.options.exerciseId : "";
        this.dataset.motionFamily=this.motion?.family ?? "neutral";
        const exerciseChanged=oldRoute!==this.options.route || prior !== this.options.view || previous?.station !== this.location.station ||
          previous?.room !== this.location.room || oldExercise !== this.options.exerciseId;
        const destinationChanged=exerciseChanged || !!oldFocus!==!!this.options.equipmentFocus ||
          !!this.options.equipmentFocus && (setup?.profileId!==oldSetup?.profileId || setup?.focusStack!==oldSetup?.focusStack);
        if (exerciseChanged) {
          this.cueStart=null;
          for (const canvas of this.querySelectorAll("canvas[data-demonstrating]")) {
            canvas.style.display="none";
            delete canvas.dataset.demonstrating;
          }
        }
        if (destinationChanged || setup?.profileId!==oldSetup?.profileId) this.setupTween=null;
        else if(setup && oldSetup && JSON.stringify(setup)!==JSON.stringify(oldSetup) && !reducedMotion()) {
          this.setupTween=nextSelectorTween(this.setupTween,oldSetup,performance.now());
        }
        if(destinationChanged || oldNext!==this.options.nextStationId || oldFrom!==this.options.fromStationId || oldRest!==this.options.restCue) this.routeStart=performance.now();
        if (destinationChanged) {
          this.tween=null;
          if (directSelector(this.options)) this.dataset.selectorPending = "true";
          if (this.pose && !this.options.demo && !directSelector(this.options) && !reducedMotion()) {
            if (previous?.room === this.location.room) this.tween={from:this.pose,start:performance.now()};
            else if (this.clientWidth && this.clientHeight && this.options.view === "station") {
              const from=overviewCamera(this.location.room,this.clientWidth,this.clientHeight,0);
              this.tween={from,start:performance.now()+140};
            }
          }
          this.projection=null;
          this.dataset.cameraMoving=String(!!this.tween);
          this.orbit=0;
          this.setRow(focusedRow(setup) ?? this.options.plateIndex ?? 3);
        } else if(this.options.equipmentFocus && focusedRow(setup)!==focusedRow(oldSetup) && Number.isInteger(focusedRow(setup)) && Math.abs(focusedRow(setup)-this.row)>2.5) {
          if(this.pose && !reducedMotion()) this.tween={from:this.pose,start:performance.now(),duration:490};
          this.setRow(focusedRow(setup));
        } else if (newStack) this.setRow(this.options.plateIndex ?? 3);
        else this.setRow(this.row ?? 3);
        if (oldPhase !== this.options.phase || exerciseChanged || this.options.motionCue == null) this.cueStart=null;
        if (this.options.view === "station" && this.options.motionCue != null && this.options.motionCue !== oldCue) {
          this.pausedAt=null;
          this.cueStart=performance.now();
        }
        if (oldPhase !== this.options.phase && !destinationChanged) {
          this.armFrom=this.armPosition;
          this.armStart=performance.now();
        } else if (destinationChanged) this.armFrom=null;
        if (this.isConnected && !this.classList.contains("gym-no-canvas")) this.redraw();
      }
      redraw() {
        if (this.frame || !this.isConnected || document.hidden || this.classList.contains("gym-no-canvas")) return;
        this.frame = requestAnimationFrame(now => {
          this.frame = 0;
          if (document.hidden || !this.clientWidth || !this.clientHeight) return;
          const still=reducedMotion();
          const pose=cameraFor(this.options.view,this.clientWidth,this.clientHeight,this.plateCount,this.row,this.orbit,this.location,this.motion,this.options);
          if (this.tween && !still) {
            const duration=this.tween.duration ?? (this.options.equipmentFocus ? 950 : 1050);
            const t=limit((now-this.tween.start)/duration,0,1);
            const blend=t*t*t*(t*(t*6-15)+10);
            if (t<1) {
              this.pose=pose.map((v,i) => this.tween.from[i]+(v-this.tween.from[i])*blend);
              this.redraw();
            } else {
              this.pose=pose;
              this.tween=null;
            }
          } else {
            this.pose=pose;
            this.tween=null;
          }
          this.dataset.cameraMoving=String(!!this.tween);
          const goal=this.options.demo && this.options.phase === "active" ? 1 : 0;
          const armTime=still || this.armFrom == null ? 1 : limit((now-this.armStart)/420,0,1);
          this.armPosition=goal+((this.armFrom ?? goal)-goal)*(1-armTime)**3;
          const easing=armTime<1 && this.armFrom!==goal;
          if (easing) this.redraw();
          let beltTravel=goal ? this.armPosition*.5 : .5+(1-this.armPosition)*.5;
          let state=goal ? "active" : "ready";
          if (easing) state="moving";
          if (this.cueStart != null) {
            const elapsed=limit(((this.pausedAt ?? now)-this.cueStart)/(this.options.demo?2500/(this.playRate || 1):1400),0,1);
            if (still) {
              this.armPosition=1;
              state="preview";
            } else if (elapsed < 1) {
              this.armPosition=["box-surface","takeoff-line"].includes(this.motion?.family) ? Math.min(1,elapsed/.80) : Math.sin(Math.PI*elapsed)**2;
              beltTravel=elapsed;
              state="moving";
              if(this.pausedAt==null) this.redraw();
            } else this.cueStart=null;
          }
          if(this.options.demo && this.cueStart==null) {
            this.armPosition=this.options.demoPose ?? 0;
            beltTravel=(this.options.demoPose ?? 0)*.33;
          }
          if (!this.options.demo) {
            this.armPosition=0;
            beltTravel=0;
            state="ready";
          }
          this.dataset.motionState=state;
          this.pinMotion=null;
          if (this.pinTween && !still && this.options.plateIndex != null) {
            const time=limit((now-this.pinTween.start)/440,0,1);
            const travel=limit((time-.2)/.6,0,1);
            this.pinMotion={row:this.pinTween.from+(this.options.plateIndex-this.pinTween.from)*travel*travel*(3-2*travel),
              previous:this.pinTween.previous,offset:.13*Math.min(time/.2,1,(1-time)/.2)};
            if (time<1) this.redraw();
            else this.pinTween=null;
          }
          const setup=this.options.equipmentSetup;
          let adjustment;
          if(this.setupTween && setup && !still) {
            const previous=this.setupTween.from;
            const time=limit((now-this.setupTween.start)/530,0,1);
            const travel=limit((time-.18)/.60,0,1),blend=travel*travel*(3-2*travel);
            const selectorMotion=(from,to)=>{
              const changed=from!==to;
              return {row:changed && Number.isInteger(from) && Number.isInteger(to) ? from+(to-from)*blend : to,
                previous:changed ? from : null,offset:changed ? .13*Math.min(time/.18,1,(1-time)/.22) : 0};
            };
            adjustment={
              ...selectorMotion(previous.rowIndex,setup.rowIndex),
              second:selectorMotion(previous.secondRowIndex,setup.secondRowIndex),
              previousValue:previous.value,progress:time,exchange:Math.sin(time*Math.PI)
            };
            for(const field of ["heightCm","distanceCm","level","trimIndex","inclinePct"]) {
              if(Number.isFinite(previous[field]) && Number.isFinite(setup[field])) adjustment[field]=previous[field]+(setup[field]-previous[field])*blend;
            }
            if(time<1) this.redraw();
            else this.setupTween=null;
          } else this.setupTween=null;
          const routeProgress=still ? 1 : limit((now-(this.routeStart ?? now))/660,0,1);
          if((this.options.view==="floor" || this.options.restCue) && this.options.nextStationId && routeProgress<1) this.redraw();
          const floorPress=!this.options.demo && this.location.room.id===chest.room && (["floor","lobby"].includes(this.options.view) || this.location.station!==chest);
          this.compositePress=floorPress;
          const focusedPress=this.location.station===chest && ["station","stack"].includes(this.options.view) && (!setup || versaStack(setup));
          const wantsThree=document.documentElement.dataset.version==="better" && (floorPress || focusedPress);
          const wantsGym=document.documentElement.dataset.version==="better" && !focusedPress;
          if(wantsGym && !this.threeGym && !this.gymPending && !this.gymFailed) {
            const path="./three-gym.js";
            this.gymPending=true;
            import(path).then(({gymRenderer})=>{
              if(!this.isConnected)return;
              this.threeGym=gymRenderer(this);
              this.threeGym.canvas.addEventListener("webglcontextlost",event=>{
                event.preventDefault();this.gymFailed=true;this.redraw();
              },{signal:this.listeners.signal});
              this.threeGym.canvas.addEventListener("webglcontextrestored",()=>{this.gymFailed=false;this.redraw();},{signal:this.listeners.signal});
            }).catch(()=>{this.gymFailed=true;}).finally(()=>{this.gymPending=false;this.redraw();});
          }
          if(wantsGym && this.gymPending && !this.gymFailed)return;
          let threeGym=!!(wantsGym && this.threeGym && !this.gymFailed);
          if(this.threeGym){
            this.threeGym.canvas.style.display=threeGym?"block":"none";
          }
          if (wantsThree && !this.threePress && !this.threePending && !this.threeFailed) {
            const modulePath="./three-chest.js"; // Published in the Better offline shell.
            this.threePending=true;
            import(modulePath).then(({chestRenderer})=>{
              if (!this.isConnected) return;
              this.threePress=chestRenderer(this);
              this.threePress.canvas.addEventListener("webglcontextlost",event=>{
                event.preventDefault();
                this.threeFailed=true;
                this.redraw();
              },{signal:this.listeners.signal});
              this.threePress.canvas.addEventListener("webglcontextrestored",()=>{
                this.threeFailed=false;
                this.redraw();
              },{signal:this.listeners.signal});
              this.redraw();
            }).catch(()=>{this.threeFailed=true;}).finally(()=>{this.threePending=false; this.redraw();});
          }
          // Keep the last frame during module startup; never paint a substitute press first.
          if(wantsThree && this.threePending && !this.threePress && !this.threeFailed) return;
          let threePress=!!(wantsThree && this.threePress && !this.threeFailed);
          if(this.threePress) {
            if(threePress) {
              try {
                this.threePress.canvas.style.display="block";
                this.threePress.canvas.style.visibility=floorPress ? "hidden" : "visible";
                const modelOptions=floorPress ? {view:"floor",...this.options.floorPress,geometryOnly:threeGym} :
                  {...this.options,adjustment,armPosition:this.armPosition,pinMotion:this.pinMotion};
                this.threePress.render(modelOptions,
                  this.pose,chest,this.clientWidth,this.clientHeight);
              } catch {this.threeFailed=true; threePress=false;}
            }
            this.threePress.canvas.style.display=threePress ? "block" : "none";
            if(!threePress) this.threePress.decals.hidden=true;
          }
          const paintOptions={...this.options,compositePress:floorPress,threeGym:threeGym?this.threeGym:null,threePress:threePress ? this.threePress : null,equipmentSetup:setup,adjustment,beltTravel,routeProgress,
            inclinePct:adjustment?.inclinePct ?? setup?.inclinePct ?? this.options.inclinePct,motion:this.motion,armPosition:this.armPosition,pinMotion:this.pinMotion};
          if (!threeGym && !threePress && this.options.demo) {
            this.cueStart=null;
            paintOptions.armPosition=paintOptions.beltTravel=0;
          }
          try{this.projection=draw(this.canvas,paintOptions,this.pose,this.location);}
          catch(error){if(!threeGym)throw error;this.gymFailed=true;this.threeGym.canvas.style.display="none";this.redraw();return;}
          this.setRenderer(threePress ? "three" : threeGym ? "three-gym" : "canvas");
          delete this.dataset.selectorPending;
          this.dispatchEvent(new CustomEvent("gym-frame"));
        });
      }
      disconnectedCallback() {
        if (this.pose && !this.options.demo) departingCamera={pose:this.pose,time:performance.now(),armPosition:this.armPosition,stationId:this.location.station?.id,view:this.options.view,roomId:this.location.room.id};
        this.cueStart=this.pausedAt=null;
        this.listeners?.abort();
        this.threePress?.dispose();
        this.threePress=null;
        this.threeGym?.dispose();this.threeGym=null;
        this.observer?.disconnect();
        cancelAnimationFrame(this.frame);
        this.frame = 0;
      }
    }
    customElements.define("tracker-gym-scene", GymScene);
  }
  const element = document.createElement("tracker-gym-scene");
  element.updateScene(options);
  return element;
}
