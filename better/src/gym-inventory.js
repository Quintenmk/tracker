import {CHEST_STACK_IDS} from "./chest-press.js";
import {chestStackName} from "./terms.js";
import { GYM_ROOMS, GYM_STATIONS, stationForExercise } from "./gym-layout.js";
import { h } from "./dom.js";
import { t } from "./i18n.js";

const stations = new Set(GYM_STATIONS.map(s => s.id));
const amount = value => Number.isFinite(value) && value > 0 && value <= 2000
  && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
const unique = values => new Set(values).size === values.length;
const idPattern = /^gym-[\w-]{1,70}$/;

function validKit(kit) {
  return kit && ["kg","lb"].includes(kit.unit) && amount(kit.bar) && Array.isArray(kit.plates)
    && kit.plates.length > 0 && kit.plates.length <= 20 && kit.plates.every(plate =>
      plate && amount(plate.mass) && Number.isInteger(plate.pairs) && plate.pairs >= 1 && plate.pairs <= 50)
    && unique(kit.plates.map(plate=>plate.mass));
}

export function validGymInventory(inventory) {
  return inventory && Array.isArray(inventory.gyms) && inventory.gyms.length <= 50
    && inventory.gyms.every(gym => gym && typeof gym.id === "string" && idPattern.test(gym.id)
      && typeof gym.name === "string" && gym.name === gym.name.trim() && gym.name.length > 0 && gym.name.length <= 80
      && Array.isArray(gym.stations) && unique(gym.stations) && gym.stations.every(id => stations.has(id))
      && (gym.retired===undefined || typeof gym.retired==="boolean")
      && (gym.chestStackId===undefined || CHEST_STACK_IDS.includes(gym.chestStackId))
      && (gym.barKit == null || validKit(gym.barKit)))
    && unique(inventory.gyms.filter(gym=>!gym.retired).map(gym=>gym.id))
    && (inventory.activeId === null || inventory.gyms.some(gym=>!gym.retired && gym.id === inventory.activeId));
}

export function activeGymInventory(state) {
  return state.gymInventory?.gyms.find(gym=>!gym.retired && gym.id === state.gymInventory.activeId) ?? null;
}

export function copyGym(state,id) {
  const inventory=state.gymInventory;
  const gym=inventory?.gyms.find(row=>row.id===id && !row.retired);
  if (!gym || inventory.gyms.length>=50) throw new RangeError(t("Check the gym inventory (up to 50 gyms).","请检查健身房清单（最多 50 个）。"));
  const duplicate=structuredClone(gym);
  duplicate.id="gym-"+crypto.randomUUID();
  const suffix=t(" (copy)","（副本）");
  duplicate.name=gym.name.slice(0,80-suffix.length).replace(/[\uD800-\uDBFF]$/,"").trimEnd()+suffix;
  inventory.gyms.push(duplicate);
  inventory.activeId=duplicate.id;
}

export function setGymRetired(state,id,retired) {
  const inventory=state.gymInventory;
  const gym=inventory?.gyms.find(row=>row.id===id);
  if (!gym) throw new RangeError(t("Gym unavailable.","该健身房不可用。"));
  if (retired) {
    gym.retired=true;
    if (inventory.activeId===gym.id) inventory.activeId=null;
  } else delete gym.retired;
}

export function unavailableStations(state,plan) {
  const gym=activeGymInventory(state);
  if (!gym) return [];
  return [...new Set(plan.items.map(item=>stationForExercise(item.catalogId)).filter(station=>!gym.stations.includes(station.id)))];
}

// Each transition adds available pairs of one size in hundredths of the selected unit.
export function plateLoadout(kit, total) {
  if (!validKit(kit) || !amount(total) || total < kit.bar) return null;
  const perSide = (Math.round(total*100)-Math.round(kit.bar*100))/2;
  if (!Number.isInteger(perSide)) return null;
  const plates = [...kit.plates].sort((a,b)=>b.mass-a.mass);
  const reached = new Map([[0,null]]);
  for (const {mass,pairs} of plates) {
    const step = Math.round(mass*100);
    for (const start of [...reached.keys()]) {
      for (let count=1;count<=pairs && start+step*count<=perSide;count++) {
        const next = start+step*count;
        if (!reached.has(next)) reached.set(next,{start,mass,count});
      }
    }
    if (reached.has(perSide)) break;
  }
  if (!reached.has(perSide)) return null;
  const result = [];
  for (let cursor=perSide;cursor>0;) {
    const {start,mass,count} = reached.get(cursor);
    result.unshift({mass,count});
    cursor=start;
  }
  return result;
}

const button = (text,onClick) => h("button",{type:"button",onClick},text);
const field = (label,input) => h("label",{className:"field"},h("span",{},label),input);
const decimal = value => h("input",{type:"number",inputMode:"decimal",min:0.01,max:2000,step:0.01,value:value ?? ""});

function calculator(kit) {
  const target = decimal();
  const output = h("p",{role:"status"});
  target.addEventListener("input",() => {
    const result = plateLoadout(kit,target.valueAsNumber);
    output.textContent = !target.value ? "" : result === null
      ? t("This total cannot be made with the listed bar and pairs.","使用已列出的杠铃杆和杠铃片无法配出此重量。")
      : result.length ? t("On each side","每侧") + " · " + result.map(p=>p.count+" × "+p.mass+" "+kit.unit).join(" + ")
        : t("Bar only","仅杠铃杆");
  });
  return h("details",{},h("summary",{},t("Plate calculator","杠铃片计算器")),h("p",{},t("Bar","杠铃杆")+" · "+kit.bar+" "+kit.unit),
    field(t("Target barbell total","目标杠铃总重量")+" ("+kit.unit+")",target),output);
}

export function renderGymInventory(state,save) {
  const inventory = state.gymInventory ?? {gyms:[],activeId:null};
  const active = activeGymInventory(state);
  const form = h("div");
  const select = h("select",{onChange:event=>{
    const id=event.target.value || null;
    save(next=>{ if (next.gymInventory) next.gymInventory.activeId=id; });
  }},h("option",{value:""},t("All stations","所有训练站")),inventory.gyms.map(gym=>
    h("option",{value:gym.id,selected:gym.id===active?.id},gym.name)));
  function edit(gym) {
    const name = h("input",{type:"text",maxLength:80,value:gym?.name ?? ""});
    const notice=h("p",{role:"status"});
    const checks=new Map();
    const rooms=GYM_ROOMS.map(room=>h("fieldset",{},h("legend",{},t(room.name,room.zh)),room.stations.map(station=>{
      const input=h("input",{type:"checkbox",checked:gym?.stations.includes(station.id),"data-inventory-station":station.id});
      checks.set(station.id,input);
      return h("label",{className:"checkbox-field"},input,t(station.name,station.zh));
    })));
    const kit=gym?.barKit;
    const units=h("select",{},["kg","lb"].map(unit=>h("option",{value:unit,selected:kit?.unit===unit},unit)));
    const bar=decimal(kit?.bar);
    const plates=h("div");
    const rows=new Map();
    function addPlate(plate) {
      const mass=decimal(plate?.mass);
      const pairs=h("input",{type:"number",min:1,max:50,step:1,inputMode:"numeric",value:plate?.pairs ?? ""});
      const row=h("div",{className:"card"},field(t("Plate weight","单片重量"),mass),field(t("Available pairs","可用对数"),pairs),
        button(t("Remove plate size","移除此规格"),()=>{rows.delete(row);row.remove();}));
      rows.set(row,{mass,pairs});
      plates.append(row);
    }
    for (const plate of kit?.plates ?? []) addPlate(plate);
    const kitSection=h("details",{open:Boolean(kit)},h("summary",{},t("Bar and plate inventory (optional)","杠铃杆及杠铃片清单（可选）")),
      field(t("Plate unit","杠铃片单位"),units),field(t("Empty bar weight","空杆重量"),bar),plates,
      button(t("Add plate size","添加杠铃片规格"),()=>addPlate()));
    form.replaceChildren(field(t("Gym name","健身房名称"),name),...rooms,kitSection,notice,
      button(t("Save and use gym","保存并使用此健身房"),()=>{
        const record={id:gym?.id ?? "gym-"+crypto.randomUUID(),name:name.value.trim(),
          stations:[...checks].filter(([,input])=>input.checked).map(([id])=>id)};
        if (gym?.chestStackId) record.chestStackId=gym.chestStackId;
        if (!record.name) {notice.textContent=t("Enter a gym name.","请输入健身房名称。");name.focus();return;}
        if (bar.value || rows.size) {
          record.barKit={unit:units.value,bar:bar.valueAsNumber,plates:[...rows.values()].map(({mass,pairs})=>({mass:mass.valueAsNumber,pairs:pairs.valueAsNumber}))};
          if (!validKit(record.barKit)) {
            notice.textContent=t("Enter the empty bar weight and each distinct plate weight with its number of pairs.","请输入空杆重量，并填写每种杠铃片的不同重量及对数。");return;
          }
        }
        save(next=>{
          const all=next.gymInventory ?? {gyms:[],activeId:null};
          const updated={activeId:record.id,gyms:gym ? all.gyms.map(old=>old.id===gym.id ? record : old) : [...all.gyms,record]};
          if (!validGymInventory(updated)) throw new RangeError(t("Check the gym inventory (up to 50 gyms).","请检查健身房清单（最多 50 个）。"));
          next.gymInventory=updated;
        });
      }),button(t("Cancel","取消"),()=>form.replaceChildren()));
    name.focus();
  }
  return h("section",{className:"card","data-gyms":""},h("h2",{},t("My gyms","我的健身房")),
    inventory.gyms.length>0 && field(t("Current gym","当前健身房"),select),
    active && h("p",{},t("Available stations","可用训练站")+" · "+active.stations.length),
    active?.chestStackId && h("div",{},h("p",{},t("Chest press for new workouts","新训练的推胸机设置")+" · "+chestStackName(active.chestStackId)),
      button(t("Forget gym setup","清除此健身房的设置"),()=>save(next=>{
        const gym=next.gymInventory?.gyms.find(row=>row.id===active.id);
        if (gym) delete gym.chestStackId;
      }))),
    active?.barKit ? calculator(active.barKit) : h("p",{className:"muted"},t("For plate calculations, choose a gym and save its empty bar weight and available plate pairs.",
      "如需计算杠铃片，请选择健身房并保存空杆重量和可用杠铃片对数。")),
    h("div",{className:"buttons"},
      button(t("Add gym","添加健身房"),()=>edit(null)),active && button(t("Edit gym","编辑健身房"),()=>edit(active)),
      active && inventory.gyms.length<50 && button(t("Copy gym","复制健身房"),()=>save(next=>copyGym(next,active.id))),
      active && button(t("Retire gym","停用健身房"),()=>save(next=>setGymRetired(next,active.id,true)))),
    form,inventory.gyms.some(gym=>gym.retired) && h("details",{},h("summary",{},t("Retired gyms","已停用的健身房")),
      inventory.gyms.filter(gym=>gym.retired).map(gym=>button(t("Restore gym","恢复健身房")+" · "+gym.name,
        ()=>save(next=>setGymRetired(next,gym.id,false))))));
}
