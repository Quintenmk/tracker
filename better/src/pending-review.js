import { addressFor, discardEntry } from "./set-entry.js";
import { h } from "./dom.js";
import { t } from "./i18n.js";
import { chestStackName, term } from "./terms.js";
import { equipmentMeasurement } from "./equipment-selection.js";
import { stationForExercise } from "./gym-layout.js";
import { exerciseName, setLine } from "./format.js";
import { effectiveExercise } from "./exercise-swaps.js";
import { changeLiveEffort, liveExerciseId } from "./live-effort.js";
import { discardChestSet } from "./chest-press.js";
import { fieldLabels } from "./live-station.js";
import { PendingSetError, pendingSets } from "./pending-sets.js";

export function resolveEntry(session, item, discard) {
  const entry = pendingSets(session).find(row => row.source === item.source && row.setId === item.setId);
  if (!entry || JSON.stringify(entry) !== JSON.stringify(item)) throw new PendingSetError();
  const {source,index,setIndex,exerciseId,setId,recorded,orphan,duplicate} = entry;
  const plan = session.snapshot.exercises[index];
  if (!discard) {
    if (recorded && source!=="entry" || orphan || duplicate) throw new PendingSetError();
    session.cursor = {view:"exercise",exerciseId,setIndex,...(source==="entry" && {layout:"list"}),...(source === "live" && {equipmentConsole:true})};
    return;
  }
  if (source==="entry") {
    if (!discardEntry(session,addressFor(session,exerciseId,setId))) throw new PendingSetError();
    return;
  }
  // Old, inconsistent drafts have no writable station slot. Only remove the
  // explicitly reviewed UI copy. A recorded set and its timer always win.
  if (recorded || orphan) {
    if (source === "live") delete session.ui.liveEffort;
    else delete session.ui.chestPress[setId];
    return;
  }
  const ok = source === "live" ? changeLiveEffort(session,exerciseId,setId,"discard")
    : discardChestSet(session,plan,plan.sets[setIndex]);
  if (!ok) throw new PendingSetError();
}

function values(item,plan) {
  const {raw,unit} = item;
  const {load,reps,reason,...fields} = raw.fields ?? {load:raw.weight,reps:raw.reps};
  const basis = "loadBasis" in raw ? raw.loadBasis : plan?.target?.basis;
  const weight = load && [load,term(unit),basis && term(basis)].filter(Boolean).join(" ");
  const parts = [weight && reps ? weight + " × " + reps : weight || reps && t(reps+" reps",reps+" 次")];
  for (const [key,value] of Object.entries(fields)) {
    if (!value) continue;
    const label = fieldLabels[key] ? t(...fieldLabels[key]) : term(key);
    const side = key.endsWith("Load") && key.slice(0,-4);
    parts.push(label + " " + value + (side ? " " + term(raw.sideUnits?.[side] ?? unit) : ""));
  }
  for (const [key,label] of [["valid",t("Valid","有效")],["formBreak",t("Form break","动作变形")]]) {
    if (raw[key] != null) parts.push(label + " " + (raw[key] ? t("Yes","是") : t("No","否")));
  }
  if (item.source === "chest" && item.setup) parts.push(chestStackName(item.setup.id));
  if (raw.unitChosen && !weight) parts.push(term(unit));
  if (raw.equipmentSelection && plan) {
    const station = stationForExercise(plan,{venue:raw.venue});
    const setup = equipmentMeasurement(station.id,liveExerciseId(plan),raw.equipmentSelection);
    parts.push(setup?.model ?? raw.equipmentSelection.profileId);
    if (!weight && setup?.value != null) parts.push(setup.value+" "+term(setup.unit));
    if (setup?.level != null) parts.push(t("Level ","阻力等级 ")+setup.level);
  }
  if (raw.interrupted) parts.push(t("Stopped early","提前结束"));
  for (const [i,rep] of (raw.negatives ?? []).entries()) {
    const form = rep.clean == null ? "" : rep.clean ? t("clean","标准") : t("form break","动作变形");
    parts.push([t("Rep ","第 ")+(i+1),rep.lowering && rep.lowering+" "+term("s"),form].filter(Boolean).join(" "));
  }
  for (const flag of raw.landingFlags ?? []) parts.push(t("Jump ","跳跃 ")+flag.jump+" "+
    (flag.kind === "hard" ? t("hard landing","落地过重") : t("unstable landing","落地不稳")));
  for (const [side,why] of Object.entries(raw.omittedSides ?? {}))
    parts.push((side==="left"?t("Left skipped","跳过左侧"):t("Right skipped","跳过右侧"))+(why?" · "+why:""));
  if (raw.uncertain) parts.push(t("Time uncertain","时间不确定"));
  if (raw.chestPin) parts.push(t("Pin row ","插销位置 ") + (raw.chestPin.row+1) + (raw.chestPin.addOn ? t(" + add-on"," + 附加配重") : ""));
  if (raw.pinRow != null) parts.push(t("Pin row ","插销位置 ") + (raw.pinRow+1) + (raw.addOn ? t(" + add-on"," + 附加配重") : ""));
  if (raw.equipmentSelection?.secondStack) parts.push(t("Second stack","第二个配重塔") + " " +
    [raw.equipmentSelection.secondStack.value,term(raw.equipmentSelection.unit)].join(" "));
  return [...parts,raw.venue && term(raw.venue),reason].filter(Boolean).join(" · ");
}

export function pendingReview(session, entries, resolve, keep) {
  if (!entries.length) return null;
  const active = entries.find(item => item.phase !== "ready" && !item.orphan && !item.recorded);
  return h("section",{className:"stack","data-pending-review":""},
    h("h2",{},t("Review set drafts before finishing","结束训练前请核对本组草稿")),
    entries.map(item => {
      const original = session.snapshot.exercises[item.index];
      const plan = original && effectiveExercise(session,original,item.setId);
      const n = item.ordinal;
      const name = plan ? exerciseName(plan) : t("Unlinked entry","未关联的记录");
      const identity=[original && (item.index+1)+". "+name,!original && name,n && t("Set "+n,"第 "+n+" 组")].filter(Boolean).join(" · ");
      const description=values(item,plan);
      const summary = [identity,description || (item.source==="entry" && !item.recorded &&
        t("No values shown. Return to check settings or discard this draft.","未显示数值。返回检查设置或丢弃这份草稿。")),
        item.phase === "active" ? t("In progress","进行中") : t("Draft","草稿")].filter(Boolean).join(" · ");
      const conflict = item.orphan || item.recorded && item.source!=="entry" || item.duplicate;
      const discard = n ? t("Discard set "+n+" entry","丢弃第 "+n+" 组草稿") : t("Discard unlinked draft","丢弃未关联的草稿");
      return h("article",{className:"card stack","data-pending-set":item.source},
        h("strong",{},summary),
        conflict && h("p",{},t("Conflicting draft. Discarding it keeps all saved results.","草稿有冲突。丢弃草稿会保留所有已记录的结果。")),
        item.recorded && h("p",{},setLine(n,item.recorded,original,session.actual.exercises.find(row=>row.exerciseId===original.id),true)),
        item.duplicate && h("p",{},item.source === "chest" ? t("Chest press station","推胸训练区") : t("Exercise console","动作控制台")),
        !conflict && (!active || active === item) &&
          h("button",{type:"button",className:"primary full","aria-label":t("Return to set","返回本组")+" · "+identity,onClick:()=>resolve(item,false)},t("Return to set","返回本组")),
        h("details",{},h("summary",{"aria-label":discard+" · "+identity},discard),
          h("p",{},t("Remove only this draft? ","仅删除这份草稿？") + summary),
          h("button",{type:"button",className:"danger full","aria-label":t("Confirm discard","确认丢弃")+" · "+identity,onClick:()=>resolve(item,true)},t("Confirm discard","确认丢弃"))));
    }),
    h("button",{type:"button",onClick:keep},t("Keep workout open","保持训练进行中")));
}
