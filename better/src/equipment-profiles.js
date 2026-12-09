import { GYM_STATIONS } from "./gym-layout.js";

// A profile describes one installation. Printed kg/lb pairs are independent
// readings of the same label. The arrays never represent suggested loads.
const ultraGuide = "https://images.jhtassets.com/c41fbb0fce0fe4e571fcaf9a1f33bb2c41d17ec9/#page=5";
const versaGuide = "https://images.jhtassets.com/619af21a4ceff0b90c69bdcc0f1c353d547c0f94/#page=2";
const aura10Source = "https://s3-us-west-2.amazonaws.com/files-hydra/Johnson/Part%20Pictures/006620-D%20.jpg";
const aura15Source = "https://s3-us-west-2.amazonaws.com/files-hydra/Johnson/Part%20Pictures/006611-E%20.jpg";
const accessoryBook = "https://johnsonjapan.com/wp-content/uploads/2026/02/2025_ACCESSORIES.pdf";
const rackSource = "https://cpo.matrixfitness.com/products/strength/magnum/mega-full-power-rack-8-tall-w-acc-refurbished/";
const kgLb = (kg, lb) => ({kg, lb});
const series = (first, last, step) => Array.from({length: (last - first) / step + 1}, (_, i) => first + i * step);
const noTrim = [kgLb(0, 0)];
const smallDial = [...noTrim, kgLb(1.1, 2.5), kgLb(2.3, 5), kgLb(3.4, 7.5)];
const largeDial = [...noTrim, kgLb(2.3, 5), kgLb(4.5, 10), kgLb(6.8, 15)];
const d1 = {kg: [4.5,9,14,18,23,27,32,36,41,45,50,54,59,63,68,72,77,81,86,90,95,99,104,108], lb: series(10,240,10)};
const d2 = {kg: [4.5,9,14,18,23,29,36,43,50,57,63,70,77,84,90,97,104], lb: [10,20,30,40,50,...series(65,230,15)]};
const d3 = {kg: [...d1.kg.slice(0,10),54,63,72,81,90,99,108,117,126,135], lb: [...series(10,100,10),...series(120,300,20)]};
const d4 = {kg: series(9,180,9), lb: series(20,400,20)};
const aura10 = {kg: [4.5,9,14,18,23,27,32,36,41,45,50,54,59,64,68,73,77,82,86,91], lb: series(10,200,10)};
const aura15 = {kg: [4.5,11,18,25,32,39,45,52,59,66,73,79,86,93,100,107,113,120,127,134], lb: series(10,295,15)};
const plateKg = [1.25,2.5,5,10,15,20,25];

function profile(id, model, kind, basis, note, source, details = {}) {
  return {id, model, kind, basis, kg: [], lb: [], addOns: [], note, source, ...details};
}

function stack(id, model, decal, capLb, addOns, note, source, details = {}) {
  const rows = decal.lb.indexOf(capLb) + 1;
  return profile(id, model, "stack", "machine setting", note, source,
    {kg: decal.kg.slice(0, rows), lb: decal.lb.slice(0, rows), addOns, ...details});
}

function ultra(code, fullLb, baseLb, decal = d1) {
  return [["", fullLb], ["B", baseLb], ["BH", fullLb]].map(([suffix, capLb]) => {
    const model = code + suffix;
    const dial = suffix ? noTrim : decal === d4 ? largeDial : smallDial;
    const note = suffix
      ? ["Base configuration. Match the plate labels and use the main pin.", "基础款。核对配重片刻度，使用主插销。"]
      : ["Match the pin label, then select the finer setting on the dial.", "核对插销刻度，再选择微调旋钮的档位。"];
    return stack(model.toLowerCase(), "Matrix Ultra " + model, decal, capLb, dial, note, ultraGuide);
  });
}

function versa(code, standardId, heavyId) {
  const note = ["Match the installed stack. Engage the 5 lb / 2.3 kg add-on only if fitted and used.",
    "核对现场配重塔。仅在器械配有并使用微调块时，加上 5 lb / 2.3 kg。"];
  return [[standardId, "Standard", d1, 160], [heavyId, "Heavy", d2, 230]].map(([id, trim, decal, cap]) =>
    stack(id, "Matrix Versa " + code + " · " + trim + " " + cap + " lb", decal, cap,
      [...noTrim, kgLb(2.3,5)], note, versaGuide));
}

function plates(code, start, source, details = {}) {
  return profile(code.toLowerCase(), "Matrix Magnum " + code, "plates", "added plates",
    ["Enter the total marked weight of the plates you added. Empty-machine resistance is shown separately.",
      "输入实际加装的杠铃片总重量。器械起始阻力单独显示。"],
    source, {plateKg, plateSource: accessoryBook + "#page=4", startingResistance: start, ...details});
}

function dumbbells(basis, details = {}) {
  return [
    ["hex-2kg", "Hex · 2–50 kg", 2, 50],
    ["hex-2-5kg", "Hex · 2.5–25 kg", 2.5, 25],
    ["studio-1kg", "Studio · 1–10 kg", 1, 10],
  ].map(([id, name, step, max]) => profile(id, "Matrix " + name, "dumbbells", basis,
    ["Choose the marking on one dumbbell.", "选择单只哑铃上的重量刻度。"],
    accessoryBook + "#page=9", {kg: series(step, max, step), ...details}));
}

function barbell(id, model, source) {
  return profile(id, model, "barbell", "barbell total",
    ["Enter the marked bar mass plus all loaded plates.", "输入杠铃杆与全部杠铃片的总重量。"],
    source, {plateKg, plateSource: accessoryBook + "#page=4"});
}

function body(id, model, source, note = ["Use the selected grip or support. Record the reps or hold you complete.", "选择握法或支撑方式，记录完成的次数或时长。"]) {
  return profile(id, model, "bodyweight", null, note, source);
}

function level(id, model, max, source) {
  return profile(id, "Matrix " + model, "level", null,
    ["Record the numbered level on the console.", "记录控制台上显示的档位。"], source, {levels: series(1,max,1)});
}

const plateCalf = plates("MG-PL76", kgLb(30.4,67), "https://images-direct.jhtassets.com/2677161aa419afe46aff06cd4d83a6e7e99fdaa6/original/named/MagnumStandingCalf%2B54515%2Beng%2Bro%2BProductSellSheet.pdf#page=1");
const seatedCalf = [plates("MG-PL77", kgLb(11.3,25), "https://images.jhtassets.com/075ec6d464b758226abde879500d20511d4e767d/original/named/MagnumSeatedCalf%2B54892%2B54892%2Beng%2Bza%2BProductSellSheet.pdf#page=1"), ...ultra("G7-S77",400,300,d4)];
const boxHeights = {heightsIn: [20,24,30], heightsCm: [50.8,60.96,76.2], heightSource: accessoryBook + "#page=28"};
const box = profile("mac-tri-box-202430", "Matrix MAC-TRI-BOX-202430", "height", null,
  ["Turn the box to the marked face: 20, 24 or 30 inches.", "将跳箱翻至标有 20、24 或 30 英寸的一面。"], boxHeights.heightSource, boxHeights);
const inclineBench = barbell("mg-a79", "Matrix Magnum MG-A79", "https://us.matrixfitness.com/eng/strength/free-weights/mg-a79-olympic-incline-bench");
const flatBench = barbell("mg-a78", "Matrix Magnum MG-A78", "https://images.jhtassets.com/uploads/MG-A78.jpg");
const squat = barbell("mg-mr47-04", "Matrix Magnum MG-MR47-04", rackSource);
const benchSupport = body("mg-a82", "Matrix Magnum MG-A82", "https://world.matrixfitness.com/eng/strength/free-weights/mg-a82-multi-adjustable-bench-lp");
const band = ["Record the band you used in the notes. Assistance varies with stretch.", "在备注中记录使用的弹力带。助力随拉伸程度变化。"];
const fixedBar = body("mg-mr47-grips", "Matrix Magnum MG-MR47-04", rackSource);
const bandBar = body("mg-mr47-band", "Matrix Magnum MG-MR47-04 · band", rackSource, band);
const floor = body("floor-mat", "Training mat", accessoryBook);
const matBand = body("resistance-band", "Resistance band", accessoryBook, ["Record the band and repetitions.", "记录弹力带与次数。"]);
const wheel = body("ab-wheel", "Ab wheel", accessoryBook, ["Record each controlled rollout.", "记录实际完成的健腹轮次数。"]);
const benchBodyIds = new Set(["incline-push-up","decline-push-up","sit-to-stand"]);
const singleDbIds = new Set(["goblet-squat","overhead-triceps","single-leg-rdl","concentration-curl"]);
const platformSource = "https://us.matrixfitness.com/eng/strength/racks-and-platforms/mg-plat-platforms";
const platformBars = {
  straight: barbell("mg-plat", "Matrix Magnum MG-PLAT", platformSource),
  ez: barbell("mg-plat-ez", "Matrix Magnum MG-PLAT · EZ bar", platformSource),
  trap: barbell("mg-plat-trap", "Matrix Magnum MG-PLAT · trap bar", platformSource),
};
const latPlain = stack("g3-s30", "Matrix Aura G3-S30 · 006611-E", aura15, 295, noTrim,
  ["Read the label on the main pin.", "读取主插销所在的配重片刻度。"],
  "https://www.jhta.com.au/wp-content/uploads/2021/03/G3-S30-Owners-Manual-1.pdf", {decalSource: aura15Source});
const latSliders = stack("g3-s30-sliders", "Matrix Aura G3-S30 · 2 × 5 lb", aura15, 295, [...noTrim, kgLb(2.3,5), kgLb(4.6,10)],
  ["For the twin-slider trim, record any sliders actually engaged.", "此款配有两个微调块，记录实际使用的微调块。"],
  "https://images-direct.jhtassets.com/d90e081f784196e3c244d01be75f900ffe11942e/original/named/AuraLatPulldown%2B84821%2Beng%2Bau%2B.pdf", {decalSource: aura15Source, maxCombined: kgLb(134,295)});

const stations = {
  "pec-deck": ultra("G7-S22",300,200,d3),
  "chest-press": [
    stack("reference", "Matrix · 006620-D", aura10, 200, noTrim,
      ["Match the 20-hole decal: 140 lb / 64 kg, 160 lb / 73 kg and 200 lb / 91 kg on the bottom row.", "请核对 20 孔贴纸：140 磅对应 64 公斤，160 磅对应 73 公斤，最下方是 200 磅 / 91 公斤。"], aura10Source,
      {decalCode:"006620-D", frameCodes:[]}),
    ...versa("VS-S13","versa-standard","versa-heavy").map(item => item.id === "versa-standard"
      ? {...item, decalCode:"D1", frameCodes:["VS-S13"]}
      : {...item, decalCode:"D2", frameCodes:["VS-S13H","VS-S13P"]}),
    ...ultra("G7-S13",240,160)],
  "incline-press-machine": [...versa("VS-S131","vs-s131-standard","vs-s131-heavy"),
    plates("MG-PL14", kgLb(5.4,12), "https://images.jhtassets.com/c63a9559e36f7254af87a5ab2fd523232303a483/original/named/MagnumInclineBenchPress%2B54513%2Beng%2Bus%2BProductSellSheet.pdf", {maxTraining: kgLb(245,540)})],
  "shoulder-press-machine": ultra("G7-S23",200,120),
  "lat-pulldown": [latPlain, latSliders],
  "seated-row": [stack("g3-ms53","Matrix Aura G3-MS53 · 006611-E",aura15,295,noTrim,
    ["Read the stack marking. This low row has a 1:1 pulley ratio.", "记录配重塔刻度，此低位划船模块的滑轮比为 1:1。"],
    "https://images.jhtassets.com/eaef05f947369d883db927a096e8392e83763deb/original/named/AuraLowRow%2B72983%2Beng%2Bus%2BProductSellSheet.pdf", {decalSource: aura15Source, basis: "cable stack", ratio: "1:1"})],
  "preacher-curl": ultra("G7-S40",200,150),
  "t-bar-row": [plates("MG-PL35",kgLb(20.4,45),"https://www.fitnesshealth-iq.com/storage/files/1/Magnum/MG-PL35/MagnumTBarRow%2B95447%2Beng%2Bworld%2BProductSellSheet.pdf",{maxTraining: kgLb(143,315)})],
  "leg-press": [plates("MG-PL70",kgLb(75.7,167),"https://images.jhtassets.com/32df4450949ad589469e5bc62c2c161149245505/original/named/Magnum45DegreeLegPress%2B78164%2Beng%2Bus%2BProductSellSheet.pdf#page=1"), ...ultra("G7-S70",400,300,d4)],
  "leg-extension": ultra("G7-S71",240,160),
  "leg-curl": ultra("G7-S72",200,150),
  "lying-leg-curl": ultra("G7-S73",200,150),
  "hip-abduction": ultra("G7-S75",200,150),
  "hip-thrust-machine": [plates("MG-PL78",kgLb(22.7,50),"https://images.jhtassets.com/54ffb471b4c3dd70904b78fc5bfda2140dba54d2/original/named/MagnumGluteTrainer%2B72368%2Beng%2Bus%2BProductSellSheet.pdf#page=1",{maxTraining: kgLb(102,225)})],
  "assisted-pull-up": [
    stack("g3-s60p","Matrix Aura G3-S60P · 006620-D",aura10,200,noTrim,
      ["Higher pin markings provide more assistance.", "所选配重越大，提供的助力越大。"],
      "https://www.hydrafitnessexchange.com/equipment/matrixcommercial-g3-s60p-g3gm21-2008/16917",
      {decalSource: aura10Source, basis: "assistance"}),
    profile("g3-s60-au","Matrix Aura G3-S60 · AU 68 kg","manual","assistance",
      ["The Australian model lists a 68 kg stack. Enter the assistance printed at your pin.", "澳版标明配重塔为 68 kg。输入插销所在位置标示的实际助力。"],
      "https://images.jhtassets.com/d19fe4c0f50e8c919c52d968a71a4e2ae328e524/original/named/AuraDipChinAssist%2B419%2Beng%2Bau%2BProductSellSheet.pdf", {stackCapacity: {kg:68}})],
  cable: [stack("g3-ms20p","Matrix Aura G3-MS20P · 006620-D",aura10,200,noTrim,
    ["Record the selected stack marking. Each side has its own stack and a 1:2 pulley ratio.", "记录所选配重塔的刻度。两侧配重独立，滑轮比为 1:2。"],
    "https://matrixfitness.gr/wp-content/uploads/2026/01/edit-MX25_BROCHURE_INT-strength-digital-sngl_v1-web-compressed-compressed.pdf#page=71",
    {basis:"cable stack", ratio:"1:2", stacks:2, decalSource: aura10Source})],
  "dip-bars": [body("mg-mr47-dip", "Matrix Magnum MG-MR47-04 · dip bars", rackSource)],
  treadmill: [profile("t5x","Matrix T5x","treadmill",null,
    ["Enter the speed and incline you set on the treadmill.", "输入实际设定的跑步机速度和坡度。"],
    "https://www.jhta.com.au/wp-content/uploads/2021/03/T5xGT-Console-Owners-Guide.pdf#page=4")],
  bike: [level("u-es-led","Endurance U-ES-LED",30,"https://images.jhtassets.com/da2ac503d132ab4f65ddb629d45ea103bc17127f/original/named/EnduranceUprightCycle%2BLed%2B75535%2B75540%2Beng%2Bca%2BProductSellSheetlargeprint.pdf")],
  elliptical: [level("e-es-touch","Endurance E-ES-TOUCH",30,"https://images.jhtassets.com/78fa666ffe856fcbb1b5325035fbb630b69552fb/original/named/EnduranceElliptical%2B75531%2B75537%2Beng%2Buk%2BProductSellSheet.pdf")],
  rower: [level("rxp","RXP",10,"https://images.jhtassets.com/ebf134d7e7536793bc9b134c81c820a7ce2046d4/original/named/RxpRower%2B69885%2Beng%2Bau%2BProductSellSheet.pdf")],
  "stair-climber": [level("c-es-led","Endurance C-ES-LED",25,"https://images.jhtassets.com/e58f9b9804a70e65a851cd52027308f1923b2907/original/named/EnduranceClimbmill%2BLed%2B75532%2B75540%2Beng%2Bworld%2BProductSellSheet.pdf")],
  track: [profile("running-lane","Running lane","venue",null,["Record measured distance and time.", "记录实测距离和时间。"], "https://commons.wikimedia.org/wiki/File%3AStarting_line_%28Unsplash%29.jpg")],
  "jump-lane": [profile("jump-mat","Standing long jump mat","venue",null,["Record the measured landing mark.", "记录实测落地距离。"], "https://irp.cdn-website.com/98fab5e8/files/uploaded/Dublin_Spraoi_Competition_Booklet_v0.2_Feb_25.pdf#page=11")],
  "outdoor-bike": [profile("domane-al-2","Trek Domane AL 2 Gen 4","venue",null,["Record your outdoor ride.", "记录户外骑行。"], "https://www.trekbikes.com/us/en_US/bikes/road-bikes/performance-road-bikes/domane/domane-al/domane-al-2-gen-4/a/5301354/")],
};

const members = new Map(GYM_STATIONS.map(s => [s.id, s.exerciseIds]));

export function equipmentProfiles(stationId, exerciseId) {
  const exercises = members.get(stationId);
  if (!exercises) return [];
  if (exerciseId && !exercises.includes(exerciseId) && !(stationId === "track" && exerciseId === "fitness-1000m")) return [];
  const basis = singleDbIds.has(exerciseId) ? "single dumbbell" : "per hand";
  switch (stationId) {
    case "dumbbells": return dumbbells(basis);
    case "adjustable-bench":
      if (!exerciseId) return [...dumbbells(basis), benchSupport];
      return benchBodyIds.has(exerciseId) ? [benchSupport] : dumbbells(basis, {supportModel: benchSupport.model});
    case "calf-machine":
      if (!exerciseId) return [plateCalf,...seatedCalf];
      return exerciseId === "seated-calf" ? seatedCalf : [plateCalf];
    case "barbell-bench":
      if (!exerciseId) return [flatBench,inclineBench];
      return exerciseId === "incline-barbell" ? [inclineBench] : [flatBench];
    case "squat-rack":
      if (!exerciseId) return [squat,fixedBar];
      return exerciseId === "inverted-row" ? [fixedBar] : [squat];
    case "lifting-platform":
      if (!exerciseId) return Object.values(platformBars);
      if (exerciseId === "ez-curl") return [platformBars.ez];
      return [exerciseId === "trap-bar-deadlift" ? platformBars.trap : platformBars.straight];
    case "pull-up-bar":
      if (!exerciseId) return [fixedBar,bandBar];
      return exerciseId === "band-assisted" ? [bandBar] : [fixedBar];
    case "box":
      if (!exerciseId) return [box,...dumbbells(basis, boxHeights)];
      return exerciseId === "step-up" ? dumbbells(basis, boxHeights) : [box];
    case "mat":
      if (!exerciseId) return [floor,matBand,wheel,...dumbbells(basis)];
      if (exerciseId === "db-floor-press") return dumbbells(basis);
      if (exerciseId === "band-pull-apart") return [matBand];
      return exerciseId === "ab-wheel" ? [wheel] : [floor];
    default: return stations[stationId];
  }
}

export function equipmentProfile(stationId, exerciseId, profileId) {
  return equipmentProfiles(stationId, exerciseId).find(item => item.id === profileId) ?? null;
}

export function equipmentLoad(profile, unit, row, addOnIndex = 0) {
  if (!profile || !["kg","lb"].includes(unit) || !Number.isInteger(row) || row < 0 ||
      !Number.isInteger(addOnIndex) || addOnIndex < 0) return null;
  const label = profile[unit]?.[row];
  if (!Number.isFinite(label)) return null;
  if (profile.kind === "dumbbells") return addOnIndex === 0 ? label : null;
  if (profile.kind !== "stack") return null;
  const trim = profile.addOns[addOnIndex];
  if (!trim) return null;
  const result = Math.round((label + trim[unit]) * 100) / 100;
  if (profile.maxCombined && ["kg","lb"].some(u => profile[u][row] + trim[u] > profile.maxCombined[u])) return null;
  return result;
}
