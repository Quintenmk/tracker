import { h } from "./dom.js";
import { t } from "./i18n.js";
import { equipmentLoad, equipmentProfiles } from "./equipment-profiles.js";
import { plateLoad, setEquipmentPin, supportsSecondStack, switchPinUnit, validEquipmentSelection } from "./equipment-selection.js";

const field = (label, input) => h("label", {className:"field"}, h("span", {}, label), input);
const option = (value, label) => h("option", {value}, label);
const button = (label, onClick) => h("button", {type:"button", onClick}, label);
function choice(label, name, items, current, onChange) {
  const select = h("select", {"data-equipment-field":name, onChange: e => onChange(e.currentTarget.value)},
    items.map(([value, text]) => option(value, text)));
  select.value = String(current ?? "");
  return field(label, select);
}
function inputNumber(label, name, current, change, signed = false) {
  const input = h("input", {type:"number", step:"any", min:signed ? undefined : "0",
    inputMode:"decimal", "data-equipment-field":name, value:current ?? "",
    onChange() {
      if (!input.reportValidity()) return;
      change(input.value === "" ? undefined : input.valueAsNumber);
    }});
  return field(label, input);
}

// Both the 3D pin and the accessible picker issue the same selection operation.
// Editing this view only prepares equipment. Its caller owns confirmation and workout storage.
export function renderEquipmentControl({stationId, exerciseId, selection, unit = "kg", onChange}) {
  const profiles = equipmentProfiles(stationId, exerciseId);
  if (!profiles.length) return null;
  let current = validEquipmentSelection(stationId, exerciseId, selection) ? structuredClone(selection) : null;
  const details = h("details", {className:"equipment-adjust", "data-equipment-control":"", "data-control-key":stationId + "/" + exerciseId});
  const previous = document.querySelector("[data-equipment-control][open]");
  details.open = previous?.dataset.controlKey === details.dataset.controlKey;
  details.dataset.focusStack = details.open ? previous.dataset.focusStack ?? "1" : "1";
  const summary = h("summary");
  const controls = h("div", {className:"equipment-inputs"});
  details.append(summary, controls);
  details.addEventListener("toggle", () => {
    if (details.isConnected) details.dispatchEvent(new CustomEvent("equipment-focus", {bubbles:true, detail:{open:details.open}}));
  });
  const selected = () => profiles.find(p => p.id === current?.profileId);
  function focusTower(stack) {
    if (!supportsSecondStack(selected(),exerciseId) || ![1,2].includes(stack)) return;
    details.dataset.focusStack = String(stack);
    details.dispatchEvent(new CustomEvent("equipment-stack-focus",{bubbles:true,detail:{stack}}));
  }
  details.focusStack = stack => {
    if (!supportsSecondStack(selected(),exerciseId) || ![1,2].includes(stack)) return;
    const field = controls.querySelector('[data-equipment-field="' + (stack === 2 ? "second-row" : "row") + '"]');
    if (document.activeElement === field) focusTower(stack);
    else field?.focus({preventScroll:true});
  };
  controls.addEventListener("focusin",event => {
    const name = event.target.dataset?.equipmentField;
    if (name === "row" || name === "second-row") focusTower(name === "second-row" ? 2 : 1);
  });
  function update(next) {
    if (next && !validEquipmentSelection(stationId, exerciseId, next)) return;
    current = next;
    const field = controls.contains(document.activeElement) && document.activeElement?.dataset.equipmentField;
    paint();
    if (field) controls.querySelector('[data-equipment-field="' + field + '"]')?.focus({preventScroll:true});
    onChange(next && structuredClone(next));
  }
  // A typed correction can withdraw a staged pin without selecting another
  // row. Refresh the visual control without emitting a second edit.
  details.syncSelection=next=>{
    if (JSON.stringify(current)===JSON.stringify(next ?? null)) return;
    current=next && validEquipmentSelection(stationId,exerciseId,next) ? structuredClone(next) : null;
    paint();
  };
  function change(key, value) {
    const next = {...current};
    if (value === undefined) delete next[key];
    else next[key] = value;
    update(next);
  }
  function base(profileId, nextUnit = current?.unit ?? unit) {
    return {profileId, unit:nextUnit === "lb" ? "lb" : "kg",
      ...(current?.profileId === profileId && current.heightCm != null ? {heightCm:current.heightCm} : {})};
  }
  function pickRow(row, stack = 1, trim = 0) {
    const next = setEquipmentPin(selected(),exerciseId,current,row,stack,trim);
    if (next) update(next);
  }
  details.pickRow = (row, stack = 1) => {
    if (Number.isInteger(row)) pickRow(row,stack,stack === 1 ? current?.addOnIndex ?? 0 : 0);
  };
  function platesChanged(plates, bar) {
    const next = {...base(current.profileId), plates, ...(bar === undefined ? {} : {bar})};
    const value = plateLoad(next, selected().kind);
    if (value !== undefined) next.value = value;
    update(next);
  }
  function showPlates(p) {
    const barbell = p.kind === "barbell";
    const u = current.unit;
    const direct = inputNumber(barbell ? t("Total including bar","含杆总重") + " (" + u + ")" :
      t("Total plates added","所加杠铃片总重") + " (" + u + ")", "value",current.value,value => {
        update({...base(p.id), ...(value === undefined ? {} : {value})});
      });
    const breakdown = h("details", {className:"plate-breakdown"}, h("summary", {},t("Load individual plates","逐片添加杠铃片")),
      h("p",{className:"muted"},t("Count every plate on both sides. The drawing is illustrative. This records the total, without assigning sleeves.",
        "请计入两侧所有杠铃片。图示仅供参考。记录总数，不分配到两侧。")));
    function add(mark) {
      if (!Number.isFinite(mark) || mark <= 0) return;
      const plates = structuredClone(current.plates ?? []);
      const same = plates.find(item => item.value === mark);
      if (same) same.count++;
      else plates.push({value:mark,count:1});
      platesChanged(plates,current.bar);
    }
    const custom = h("input",{type:"number",step:"any",min:"0",inputMode:"decimal","data-equipment-field":"plate-size"});
    if (barbell) breakdown.append(inputNumber(t("Marked empty bar","空杆标重") + " (" + u + ")", "bar", current.bar,
      value => platesChanged(current.plates ?? [], value)));
    if (u === "kg" && p.plateKg?.length) breakdown.append(h("div",{className:"plate-sizes"},p.plateKg.map(mark =>
      button("+" + mark + " kg",() => add(mark)))));
    breakdown.append(field(t("Other plate marking","其他杠铃片标重") + " (" + u + ")",custom),
      button(t("Add one plate","添加一片"),() => {if(custom.reportValidity()) add(custom.valueAsNumber);}));
    for (const {value,count} of current.plates ?? []) {
      breakdown.append(h("div",{className:"plate-count"},h("span",{},count + " × " + value + " " + u),
        button(t("Remove one","移除一片"),() => platesChanged(current.plates.map(p => p.value === value ? {...p,count:p.count-1} : p)
          .filter(p => p.count > 0), current.bar))));
    }
    if (current.plates) breakdown.append(h("p",{className:"muted"},current.value == null
      ? t("Enter the empty bar weight to calculate the total.","输入空杆重量以计算总重。")
      : t("Selected total","已选总重") + " · " + current.value + " " + u));
    return [direct,breakdown];
  }
  function paint() {
    const preservePlates = controls.querySelector(".plate-breakdown")?.open;
    const p = selected();
    summary.textContent = t("Equipment setup","器械设置") + (p ? " · " + p.model : "");
    const model = choice(t("Machine or equipment","器械型号"),"profile",
      [["",t("Choose your equipment","选择你的器械")],...profiles.map(p => [p.id,p.model])],current?.profileId,
      id => update(id ? base(id) : null));
    controls.replaceChildren(model);
    if (!p) return;
    const u = current.unit;
    if (["stack","dumbbells","barbell","plates","manual"].includes(p.kind)) {
      const both = !["stack","dumbbells"].includes(p.kind) || (p.kg?.length && p.lb?.length);
      if (both) controls.append(choice(t("Markings","刻度单位"),"unit",[["kg","kg"],["lb","lb"]],u,nextUnit => {
        if (["stack","dumbbells"].includes(p.kind)) {
          const next = switchPinUnit(p,current,nextUnit);
          if (next) update(next);
          else paint();
        } else update(base(p.id,nextUnit));
      }));
      else if (!p[u]?.length && p[u === "kg" ? "lb" : "kg"]?.length) {
        controls.append(button(t("Use available markings","使用器械刻度") + " (" + (u === "kg" ? "lb" : "kg") + ")",
          () => update(base(p.id,u === "kg" ? "lb" : "kg"))));
      }
    }
    if (["stack","dumbbells"].includes(p.kind) && p[u]?.length) {
      const dual = supportsSecondStack(p,exerciseId);
      const basis = dual ? t("Stack 1","配重塔 1") : p.kind === "dumbbells" ? t("Per dumbbell","每只哑铃") :
        stationId === "assisted-pull-up" ? t("Assistance pin","辅助配重插销") : t("Weight pin","配重插销");
      const other=u==="lb"?"kg":"lb";
      const markings = [["",t("Choose a marking","选择刻度")],...p[u].map((n,i) =>
        [i,n+" "+u+(p.kind==="stack" && p[other]?.[i]!=null ? " / "+p[other][i]+" "+other : "")])];
      controls.append(choice(basis,"row",markings,current.row,n => pickRow(n === "" ? null : Number(n))));
      if (dual) controls.append(choice(t("Stack 2","配重塔 2"),"second-row",markings,current.secondStack?.row,
        n => pickRow(n === "" ? null : Number(n),2)));
      if (current.row != null && p.addOns?.length > 1) {
        const choices = p.addOns.flatMap((addon,i) => equipmentLoad(p,u,current.row,i) == null ? [] : [[i,"+" + addon[u] + " " + u]]);
        controls.append(choice(t("Fine adjustment","微调配重"),"trim",choices,current.addOnIndex ?? 0,n => pickRow(current.row,1,Number(n))));
      }
      if (dual) controls.append(h("output",{className:"equipment-reading","data-tower-reading":""},
        [current.value,current.secondStack?.value].map((value,index)=>t("Stack ","配重塔 ")+(index+1)+" · "+
          (value==null?t("Not recorded","未记录"):value+" "+u)).join(" / ")));
      if (!dual && current.value != null) controls.append(h("output",{className:"equipment-reading"},current.value+" "+u));
    }
    if (["plates","barbell"].includes(p.kind)) controls.append(...showPlates(p));
    if (p.kind === "manual") controls.append(inputNumber(t("Marked weight","标注重量")+" ("+u+")","value",current.value,n=>change("value",n)));
    if (p.kind === "level") controls.append(choice(t("Console level","控制台阻力等级"),"level",
      [["",t("Choose level","选择等级")],...p.levels.map(n => [n,n])],current.level,
      n => change("level",n === "" ? undefined : Number(n))));
    if (p.heightsCm?.length) controls.append(choice(t("Box face","跳箱高度"),"height",
      [["",t("Choose height","选择高度")],...p.heightsCm.map((cm,i) => [cm,cm+" cm"+(p.heightsIn?.[i] ? " / "+p.heightsIn[i]+" in" : "")])],
      current.heightCm,n=>change("heightCm",n === "" ? undefined : Number(n))));
    if (p.kind === "treadmill") {
      controls.append(inputNumber(t("Speed (km/h)","速度（公里/小时）"),"speed",current.speedKmh,n=>change("speedKmh",n)),
        inputNumber(t("Incline (%)","坡度（%）"),"incline",current.inclinePct,n=>change("inclinePct",n),true));
    }
    if (p.startingResistance?.[u] != null) controls.append(h("p",{className:"muted"},
      t("Starting resistance","器械起始阻力")+" · "+p.startingResistance[u]+" "+u));
    if (p.note) controls.append(h("p",{className:"equipment-note"},t(...p.note)));
    if (preservePlates && controls.querySelector(".plate-breakdown")) controls.querySelector(".plate-breakdown").open=true;
  }
  paint();
  return details;
}
