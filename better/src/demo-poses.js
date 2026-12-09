// Illustrative poses in metres, independent of set entry and progression.
// Variations sharing equipment still choose their own grip, posture and path.
const motions = new Map();
function group(family, ids) {
  for (const id of ids.split(" ")) motions.set(id, family);
}
group("press","chest-press incline-machine db-bench incline-press db-floor-press flat-bench incline-barbell close-grip-bench");
group("overhead","machine-shoulder shoulder-press arnold-press standing-press");
group("fly","pec-fly pec-cable db-fly rear-delt cable-rear-delt band-pull-apart");
group("row","seated-row single-cable-row lat-pulldown t-bar-row barbell-row row chest-row face-pull straight-arm-pulldown");
group("curl","db-curl hammer-curl concentration-curl preacher-curl cable-curl ez-curl");
group("triceps","pushdown overhead-triceps triceps-extension lying-triceps cable-kickback");
group("raise","lateral-raise single-cable-lateral shrug");
group("squat","back-squat front-squat goblet-squat bodyweight-squat sit-to-stand");
group("hinge","rdl deadlift sumo-deadlift trap-bar-deadlift single-leg-rdl");
group("lunge","walking-lunge reverse-lunge split-squat step-up");
group("calf","calf-raise seated-calf db-calf bodyweight-calf");
group("leg-machine","leg-extension leg-curl seated-leg-curl prone-leg-curl leg-press hip-abduction");
group("bridge","hip-thrust-machine hip-thrust glute-bridge");
group("hang","dead-hang flexed-hang scapular negatives strict chin-up hanging-knee fitness-pull-ups neutral-pull-up band-assisted pull-up-assistance dip");
group("floor","push-up incline-push-up decline-push-up knee-push-up front-plank inverted-row ab-wheel crunch cable-crunch");
group("jump","box fitness-long-jump");
group("stride","treadmill-warm-up treadmill-400m treadmill-3x400m treadmill-4x400m 1000m-run treadmill-easy-20 treadmill-walk treadmill-cool-down treadmill-run fitness-1000m track-3x400m track-4x400m outdoor-easy-20 track-run outdoor-run fitness-50m");
group("cycle","stationary-bike outdoor-cycling elliptical stair-climb indoor-rowing");

export const demoFamily = id => motions.get(id);
const pair = fn => [-1,1].map(fn);
const radians = d => d * Math.PI / 180;
const mix = (lo,hi,t) => lo+(hi-lo)*t;
const wave = n => Math.sin(n*Math.PI*2);

export function exercisePose(id, progress=0, cycle=0) {
  const family = motions.get(id);
  if (!family) return null;
  const p=Math.max(0,Math.min(1,progress));
  const pose={family, hip:[0,.90,0], lean:0, yaw:0, floor:0, prop:null, toe:0,
    feet:null, hands:null, elbows:null, knees:null, grip:"pair", head:0};
  // These points are local to the athlete. Turning the rig turns its props too.
  const hip=(y,z=0,x=0)=>{pose.hip=[x,y,z];};
  const hand=(x,up,forward)=>[pose.hip[0]+x,pose.hip[1]+(.465+up)*Math.cos(pose.lean)-forward*Math.sin(pose.lean),
    pose.hip[2]+(.465+up)*Math.sin(pose.lean)+forward*Math.cos(pose.lean)];
  const hands=(width,up,forward)=>pose.hands=pair(s=>hand(s*width,up,forward));
  const feet=(width,y,z)=>pose.feet=pair(s=>[s*width,y,z]);
  const sit=(y=.63,z=.05,angle=-9)=>{hip(y,z);pose.lean=radians(angle);feet(.18,.065,z+.48);};
  const bench=(angle=0,floor=false)=>{hip(floor?.16:.58,.21);pose.lean=radians(angle-90);feet(.245,.063,.76);};
  const stand=(z=0)=>{hip(.885,z);feet(.18,.062,z+.02);};
  const singleArm=(rest=hand(-.235,-.50,.04))=>{pose.hands[0]=rest;};
  const facingAway=()=>{pose.yaw=Math.PI;};
  stand();
  switch (family) {
    case "press": {
      const machine=id==="chest-press" || id==="incline-machine";
      if (machine) {sit(id==="chest-press"?.55:.64,.02,id==="incline-machine"?-24:-11);pose.hip[0]=id==="chest-press"?-.23:-.07;}
      else bench(id.includes("incline")?30:0,id==="db-floor-press");
      const narrow=id==="close-grip-bench";
      hands(narrow?.115:mix(.34,.21,p),-.055+.06*p,.09+.49*p);
      if(id==="chest-press") {
        const a=.26*p;
        pose.hands=pair(s=>[-.23+s*.25,.13+.90*Math.cos(a)+.275*Math.sin(a),.46+.90*Math.sin(a)-.275*Math.cos(a)]);
        pose.feet=pair(s=>[-.23+s*.15,.065,.48]);
      }
      if (!machine) pose.prop=["flat-bench","incline-barbell","close-grip-bench"].includes(id)?"bar":"bells";
      break;
    }
    case "overhead":
      if(id==="standing-press") {stand(.28);pose.prop="bar";}
      else {sit(.61,.17,-9); if(id!=="machine-shoulder")pose.prop="bells";}
      hands(mix(id==="arnold-press"?.12:.29,.19,p),.015+.53*p,.14-.08*p);break;
    case "fly": {
      const rear=["rear-delt","cable-rear-delt","band-pull-apart"].includes(id);
      if(id==="db-fly") {bench();pose.prop="bells";}
      else if(id==="pec-fly"||id==="rear-delt") {sit();if(rear)facingAway();}
      else if(id==="pec-cable" || id==="cable-rear-delt") {
        const facing=id==="cable-rear-delt" ? -1 : 1;
        if(facing===-1)facingAway();
        hip(.87,facing*(facing===1?.45:.58));pose.lean=radians(facing===1?4:3);
        pose.feet=pair(s=>[s*.16,.062,pose.hip[2]+s*.18]);
      }else stand(.53);
      const angle=mix(76,8,rear?1-p:p)*Math.PI/180;
      hands(.08+.52*Math.sin(angle),-.045,.10+.45*Math.cos(angle));
      if(id==="band-pull-apart")pose.prop="band";
      break;
    }
    case "row": {
      const pulldown=id==="lat-pulldown", straight=id==="straight-arm-pulldown", toFace=id==="face-pull";
      if(pulldown||id.includes("seated")||id==="single-cable-row") {sit(pulldown?.63:.49,-.34,-5);facingAway();}
      else if(id==="chest-row"){bench(28);pose.lean=radians(59);hip(.71,.09);facingAway();pose.prop="bells";}
      else if(!straight&&!toFace){stand(id==="row"?.40:.22);hip(.79,.15);pose.lean=radians(58);pose.prop=id==="row"?"one-bell":id==="barbell-row"?"bar":null;}
      else {stand(-.46);facingAway();}
      if(pulldown) hands(mix(.37,.40,p),.50-.46*p,.17);
      else if(straight)hands(.17,.18-.68*p,.47-.35*p);
      else hands(toFace?.25:.19,toFace?.02+.08*p:-.11-.13*p,.56-.47*p);
      if(id==="row"||id==="single-cable-row") singleArm(hand(-.30,-.24,.39));
      break;
    }
    case "curl": {
      if(id==="concentration-curl"||id==="preacher-curl") {sit(.62,id==="preacher-curl"?-.36:.24);pose.lean=radians(16);if(id==="preacher-curl")facingAway();}
      else stand(id==="cable-curl"?.45:.74);
      hands(id==="hammer-curl"?.24:.28,-.48+.55*p,.09+.22*Math.sin(p*Math.PI*.85));
      if(id==="concentration-curl")singleArm(hand(-.25,-.32,.24));
      pose.prop=id==="ez-curl"?"ez":id==="concentration-curl"?"one-bell":["hammer-curl","db-curl"].includes(id)?"bells":null;
      break;
    }
    case "triceps":
      if(id==="lying-triceps"){bench();hands(.17,.14,.27+.30*p);pose.prop="ez";}
      else if(id==="overhead-triceps"||id==="triceps-extension"){
        stand(.72);hands(.075,.20+.34*p,-.15+.18*p);if(id==="overhead-triceps")pose.prop="goblet";}
      else if(id==="cable-kickback"){hip(.78,.45);pose.lean=radians(43);hands(.22,-.23,-.02-.36*p);singleArm();}
      else {stand(-.46);facingAway();hands(.13,-.09-.42*p,.30-.16*p);}
      break;
    case "raise": {
      stand(.72);
      if(id==="shrug"){hip(.885+.035*p,.72);hands(.24,-.51,0);pose.prop="bells";}
      else {
        const a=mix(6,84,p)*Math.PI/180;
        hands(.18+.49*Math.sin(a),-.50*Math.cos(a),.045);
        if(id==="single-cable-lateral")singleArm();else pose.prop="bells";
      }break;
    }
    case "squat": {
      const lift=id==="sit-to-stand"?p:1-p, z=id==="goblet-squat"?.78:.35;
      hip(.53+.355*lift,z-.14*(1-lift));pose.lean=radians(24-19*lift);feet(.22,.062,z+.075);
      if(id==="back-squat"){hands(.33,.04,-.075);pose.prop="bar";}
      else if(id==="front-squat"){hands(.18,.015,.11);pose.prop="bar";}
      else {hands(.08,-.12,.22);if(id==="goblet-squat")pose.prop="goblet";}
      break;
    }
    case "hinge": {
      const lower=id==="rdl"||id==="single-leg-rdl"?p:1-p;
      const single=id==="single-leg-rdl", z=single?.74:.18;
      hip(.895-.24*lower,z-.16*lower);pose.lean=radians(6+50*lower);
      feet(id==="sumo-deadlift"?.32:.17,id==="rdl"||single?.062:.14,z+.035);
      if(single)pose.feet[0]=[-.12,.08+.56*lower,z-.58*lower];
      pose.hands=pair(s=>[s*(id==="sumo-deadlift"?.11:.26),pose.hip[1]+.465*Math.cos(pose.lean)-.53,
        pose.hip[2]+.465*Math.sin(pose.lean)+.065]);
      pose.prop=single?"one-bell":id==="trap-bar-deadlift"?"hex":"bar";break;
    }
    case "lunge": {
      const step=id==="step-up",z=id==="walking-lunge"||id==="reverse-lunge"?.83:.40;
      if(step){hip(.75+.46*p,z-.25*p);pose.feet=[[-.13,.065+.49*p,z+.24-.17*p],[.13,.54,z-.20]];}
      else {hip(.89-.29*p,z);pose.feet=[[-.14,id==="split-squat"?.55:.07,z-.42],[.14,.065,z+.34]];}
      hands(.25,-.50,.04);pose.prop="bells";break;
    }
    case "calf":
      if(id==="seated-calf"){sit(.63,-.26);feet(.18,.25+.065*p,.48);hands(.18,-.34,.27);}
      else {const h=id==="calf-raise"?.20:0;hip(.885+h+.083*p,id==="db-calf"?.76:.17);feet(.15,.06+h+.06*p,pose.hip[2]);hands(.24,id==="calf-raise"?-.02:-.52,.07);}
      pose.toe=.32*p;if(id==="db-calf")pose.prop="bells";break;
    case "leg-machine": {
      if(id==="prone-leg-curl"){
        hip(.83,.02);pose.lean=radians(87);facingAway();feet(.15,.80+.36*p,-.77+.20*p);hands(.22,-.18,.25);
      }else if(id==="leg-press"){
        sit(.58,.42,-34);facingAway();feet(.20,.75+.27*p,.35+.27*p);hands(.23,-.47,.05);
      }else{
        sit(.64,-.10);const ext=id==="leg-extension";
        if(id==="hip-abduction")feet(.32+.20*p,.40,.48-.08*p);
        else feet(.16,ext?.22+.32*p:.47-.20*p,ext?.55+.19*p:.65-.23*p);
        hands(.24,-.41,.03);
      }break;
    }
    case "bridge": {
      const machine=id==="hip-thrust-machine", high=id!=="glute-bridge";
      hip((high?.43:.15)+.25*p,.15);pose.lean=radians(high?-46-24*p:-85+25*p);
      feet(.19,high&&machine?.16:.065,.63);hands(.19,-.27,.09);
      if(id==="hip-thrust")pose.prop="hip-bar";break;
    }
    case "hang": {
      const level=id==="flexed-hang"?.37:id==="dead-hang"||id==="hanging-knee"?0:
        id==="negatives"?.42*(1-p):id==="scapular"?.07*p:.43*p;
      const dip=id==="dip";
      hip(dip?1.12-.22*p:1.26+level,.18);
      pose.hands=pair(s=>[s*(dip?.36:id==="chin-up"?.16:id==="neutral-pull-up"?.25:.31),dip?1.17:2.28,.19]);
      pose.feet=pair(s=>[s*.10,pose.hip[1]-.74+(id==="hanging-knee"?.40*p:0),
        id==="hanging-knee"?.20+.37*p:.02]);break;
    }
    case "floor": {
      if(id==="crunch"||id==="cable-crunch"){
        if(id==="crunch"){hip(.16,.18);pose.lean=radians(-81+31*p);feet(.15,.068,.62);hands(.16,.08,.04);}
        else {hip(.49,.54);pose.lean=radians(4+45*p);feet(.16,.065,.19);hands(.13,.06,.10);}
      }else if(id==="ab-wheel"){
        hip(.52-.17*p,.05);pose.lean=radians(28+36*p);feet(.15,.065,-.54);
        pose.hands=pair(s=>[s*.12,.16,.50+.32*p]);pose.prop="wheel";
      }else{
        const reverse=id==="inverted-row", incl=id==="incline-push-up",decl=id==="decline-push-up";
        const plank=id==="front-plank",knee=id==="knee-push-up";
        hip(reverse?.55+.19*p:incl?.64-.10*p:decl?.70-.13*p:knee?.41-.10*p:.51-(plank?0:.14*p),.06);
        pose.lean=radians(reverse?-64:incl?64:decl?99:77);
        feet(.14,decl?.56:.069,reverse?.83:knee?-.47:-.71);
        pose.hands=pair(s=>[s*(plank?.15:.25),reverse?.91:incl?.55:.082,reverse?-.47:.59]);
        if(plank)pose.elbows=pair(s=>[s*.17,.08,.44]);
      }break;
    }
    case "jump": {
      const box=id==="box", air=Math.sin(Math.PI*p);
      hip(.64+.42*air+(box?.34*p:0),-.63+.86*p);
      feet(.18,.065+.30*air+(box?.48*p:0),-.61+.88*p);
      pose.lean=radians(27-18*air);hands(.24,-.31+.46*air,-.25+.56*air);break;
    }
    case "stride": {
      const walk=id.includes("walk")||id.includes("cool-down")||id.includes("warm-up");
      const deck=id.startsWith("treadmill")||id==="1000m-run"||id==="fitness-1000m"?.17:.065;
      hip(.86+deck+.024*Math.abs(wave(cycle)),.10);facingAway();pose.lean=radians(walk?4:9);
      pose.feet=pair(s=>[s*.1,.057+deck+.15*Math.max(0,s*wave(cycle+.25)),.10+s*(walk?.22:.34)*wave(cycle)]);
      pose.hands=pair(s=>hand(s*.19,-.22,.13-s*(walk?.16:.25)*wave(cycle)));break;
    }
    case "cycle":
      if(id==="indoor-rowing"){hip(.45,-.12-.39*p);facingAway();pose.lean=radians(28-43*p);feet(.17,.31,.36);hands(.16,-.21,.49-.32*p);}
      else if(id==="elliptical"||id==="stair-climb"){
        const stairs=id==="stair-climb";hip(stairs?1.40:1.19,.04);facingAway();
        pose.feet=pair(s=>[s*.21,(stairs?.56:.34)+s*(stairs?.12:.065)*wave(cycle),s*.17*wave(cycle+.18)]);
        pose.hands=pair(s=>hand(s*.25,-.06,.40+s*(stairs?0:.13)*wave(cycle)));
      }else{hip(1.09,-.26);facingAway();pose.lean=radians(id==="outdoor-cycling"?42:24);
        pose.feet=pair(s=>[s*.15,.49+s*.145*Math.cos(cycle*2*Math.PI),-.085+s*.145*wave(cycle)]);
        pose.hands=pair(s=>[s*.24,1.14,.47]);}
      break;
  }
  if(id==="incline-machine" || id==="machine-shoulder") {
    const overhead=id==="machine-shoulder",hinge=overhead?1.81:.57;
    const a=overhead?-.42*p:.30*p, dy=(overhead?1.49:1.33)-hinge, dz=.76;
    pose.hands=pair(s=>[-.07+s*.40,hinge+dy*Math.cos(a)-dz*Math.sin(a),-.56+dy*Math.sin(a)+dz*Math.cos(a)]);
  }else if(id==="lat-pulldown"){
    pose.hands=pair(s=>[s*.40,1.75-.34*p,-.22]);
  }else if(id==="preacher-curl"){
    const a=.60*p;
    pose.hands=pair(s=>[s*.23,.82+.23*Math.cos(a)+.13*Math.sin(a),.29-.23*Math.sin(a)+.13*Math.cos(a)]);
  }else if(id==="leg-extension"||id==="leg-curl"||id==="seated-leg-curl"){
    const ext=id==="leg-extension",a=(ext?-.55:.55)*p,dy=(ext?.25:.46)-.53;
    feet(.16,.53+dy*Math.cos(a)-.48*Math.sin(a),.22+dy*Math.sin(a)+.48*Math.cos(a));
  }
  if (!pose.hands) hands(.23,-.49,.07);
  return pose;
}
