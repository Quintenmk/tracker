import {itemAlias} from "./coach-binding.js";
import { additiveOptions, coachCatalogue, coachSessions, coachingRecord } from "./coach-context.js";
export { coachSessions } from "./coach-context.js";
import { activeLanguage, t } from "./i18n.js";
import { exerciseCatalog } from "./programs.js";
import { term } from "./terms.js";
import { validateWorkoutItems } from "./workouts.js";

const format = "tracker-next-workout-v1";
const fields = ["catalogId", "sets", "restS", "repsMin", "repsMax", "targetLoad", "distanceM", "durationS", "inclinePct"];
const exactFields = (value, allowed) => value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).every(key => allowed.includes(key));

// Keep rep ranges and weight/unit/basis together when accepting or reverting a proposal.
const coachTargetGroups = [["sets"], ["repsMin","repsMax"], ["restS"], ["targetLoad"], ["distanceM"], ["durationS"], ["inclinePct"]];

export function compareCoachTargets(session, items, catalogue, mapping=[]) {
  const remaining = [...(session?.snapshot.exercises ?? [])];
  const source=session?.snapshot.exercises ?? [];
  const reserved=new Set(mapping.filter(Boolean));
  const rows = items.map((proposed,position) => {
    const entry = catalogue.get(proposed.catalogId);
    const assignment=mapping[position];
    const index = remaining.findIndex(ex => {
      const alias=itemAlias(source.indexOf(ex));
      if(assignment) return assignment===alias;
      if(reserved.has(alias)) return false;
      if (ex.catalogKey && ex.catalogKey !== entry.key) return false;
      if (ex.catalogId) return ex.catalogId === entry.id;
      return ex.name === entry.name && (ex.variableId === entry.id || ex.id === entry.id);
    });
    if (index < 0) return {proposed};
    const [original] = remaining.splice(index,1);
    const baseline = {sets:original.sets.length, repsMin:original.reps?.min ?? null, repsMax:original.reps?.max ?? null,
      restS:original.restS?.min, distanceM:original.distanceM, durationS:original.durationS, inclinePct:original.inclinePct};
    if (baseline.durationS == null && original.kind === "hold" && original.target?.unit === "s" && original.target.value != null)
      baseline.durationS = original.target.value;
    if (original.target?.value != null && ["lb","kg"].includes(original.target.unit)) {
      const {value,unit,basis} = original.target;
      baseline.targetLoad = {value,unit,basis};
    }
    const changes = [];
    const replaced=original.catalogId ? original.catalogId!==entry.id || (original.catalogKey??null)!==(entry.key??null) :
      original.name!==entry.name;
    if(replaced) return {proposed,original,baseline,changes,replaced};
    for (const keys of coachTargetGroups) {
      const restRange = keys[0] === "restS" && original.restS?.max !== baseline.restS;
      if (!restRange && keys.every(key => JSON.stringify(baseline[key]) === JSON.stringify(proposed[key]))) continue;
      const previous = {...proposed};
      for (const key of keys) {
        if (baseline[key] === undefined) delete previous[key];
        else previous[key] = baseline[key];
      }
      let reusable = !restRange && (keys[0] !== "restS" || Number.isFinite(baseline.restS));
      if (reusable) {
        try { validateWorkoutItems([{...previous,id:"item-preview"}],[entry]); }
        catch { reusable = false; }
      }
      changes.push({keys,reusable});
    }
    return {proposed,original,baseline,changes};
  });
  return {rows,omitted:remaining};
}

export function existingCoachPlan(state, plan) {
  const signature = items => JSON.stringify(items.map(item => [...fields, "loadStepKg"].map(key =>
    key === "targetLoad" && item.targetLoad ? [item.targetLoad.value,item.targetLoad.unit,item.targetLoad.basis] : item[key] ?? null)));
  const desired = signature(plan.items);
  return state.workouts?.find(workout => !workout.archived && workout.name === plan.name && signature(workout.items) === desired);
}

function metricAllowed(entry, key) {
  if (key === "durationS") return entry.kind === "hold" || entry.metrics?.includes("elapsedS");
  return entry.metrics?.includes(key);
}

export function formatCoachRequest(state, session, language = activeLanguage(), scope = "selected", options = {}) {
  const {gym,minutes,alternatives=false,goal="",extras=[]} = options;
  const tr = (en, zh) => t(en, zh, language);
  const sessions = coachSessions(state, session, scope);
  const catalogue = coachCatalogue(state,sessions,options);
  if (!catalogue.length) return tr("No exercises match. Choose the full catalogue, review custom names or turn off the gym filter.",
    "无匹配动作。请选择全部内置动作、核对自定义名称或关闭健身房筛选。");
  const illustration=catalogue.find(entry=>entry.id==="db-bench") ?? catalogue[0];
  const item={catalogId:illustration.id,sets:3,restS:90};
  if (illustration.repsMin!=null) Object.assign(item,{repsMin:8,repsMax:10});
  const example = {format, name: tr("Next workout", "下次训练"), items:[item]};
  const choices=alternatives?[example,{...example,name:tr("Short option","简短方案"),items:[{...item,sets:2}]}]:[example];
  const specific=!!options.token && !!session;
  const aliases=(session?.snapshot.exercises ?? []).map((ex,i)=>({
    alias:itemAlias(i),id:ex.catalogId??ex.variableId??ex.id
  }));
  const mapped=aliases.find(a=>a.id===illustration.id)?.alias ?? "new";
  const sample=specific?{format:"tracker-feedback-v2",request:options.token,advice:tr("General advice","整体建议"),
    options:choices.map(plan=>({plan,map:[{item:1,source:mapped}],reasons:[{item:1,source:mapped,field:"restS",
      text:tr("Explain the proposed rest here.","在此说明建议休息时间的理由。")}]}))}:
    alternatives?{format:"tracker-workout-choices-v1",plans:choices}:example;
  const guide = [
    ...sessions.flatMap((item,index) => [index ? tr("Earlier workout","以往训练") : tr("Selected workout","本次选中的训练"),
      coachingRecord(item,language,options)]),
    sessions.length ? null : tr("Workout history · No finished sessions selected.", "训练历史 · 尚无选中的已完成训练。"),
    ...additiveOptions(state,session,language).filter(item=>extras.includes(item.id)).map(item=>item.label),
    goal.trim() && tr("My goal","我的目标")+" · "+goal,
    Number.isInteger(minutes) && minutes>=1 && minutes<=1440 ? tr("Available training time","可用训练时间")+" · "+minutes+" "+tr("minutes","分钟") : null,
    specific && options.bilingual ? tr("Give advice and reasons in English and Simplified Chinese.","请用英语和简体中文给出建议和理由。") :
      tr("Reply in English.","请使用简体中文回复。"),
    tr("Review my recorded workouts and propose my next workout. Treat missing measurements as unknown. Keep planned targets separate from performed results.",
      "请根据我的实际训练记录拟定下一次训练。缺失的测量值视为未知，区分计划目标和已完成的成绩。"),
    alternatives ? tr("Return two choices in one fenced JSON block: your regular proposal and a shorter alternative. Each choice uses the workout format below and a distinct name.",
      "在一个 JSON 代码块中提供两个不同名称的选项：常规训练和较短方案。每个选项采用下方的训练格式。") :
      tr("You may include advice. Put exactly one workout proposal in a fenced JSON block.","可以附上建议，请在一个 JSON 代码块中放入一个训练提案。"),
    ...(specific ? [
      tr("Give a short, readable reason for each proposed change based on the recorded sets. State any uncertainty. Use the same request reference in your reply.",
        "请根据记录的组次，简短说明每个更改的理由。不确定时请说明。回复中请使用相同的请求索引。"),
      tr("Selected workout in order","所选训练的动作顺序")+" · "+aliases.map((row,i)=>row.alias+" = "+(i+1)+
        (catalogue.some(item=>item.id===row.id)?" ("+row.id+")":"")).join(", "),
      tr("Map every item position starting at 1 to an original alias (once per option) or new. Reasons must use the same position and alias. Fields can be sets, repsMin for the whole range, targetLoad, restS, distanceM, durationS, inclinePct, add, replace or reorder. For remove only, use the omitted source position and its alias.",
        "从 1 开始，将每一项对应到原动作代号（每个方案内限用一次）或 new。理由须使用对应的位置和代号。字段可以是 sets、repsMin（次数范围）、targetLoad、restS、distanceM、durationS、inclinePct、add、replace 或 reorder。仅对 remove 使用省略动作的原位置与代号。")
    ]:[]),
    JSON.stringify(sample),
    gym ? tr("Use only exercises from the station-filtered catalogue below.","仅使用下方按可用训练站筛选后的目录中的动作。") : null,
    tr("Use an existing catalogId in each item. Include sets (1–50) and restS (0–3600 seconds). When reps are listed, include both repsMin and repsMax (1–500). For holds, cardio and tests use only the supported fields shown below. Order items as they should be performed. Up to 40 items.",
      "每个训练项目使用下表已有的 catalogId，填写 sets（1–50 组）和 restS（0–3600 秒）。有次数要求时填写 repsMin 和 repsMax（1–500 次）。静力动作、有氧和测试仅使用表中支持的字段。按训练顺序排列，最多 40 项。"),
    tr('A proposed weight may use targetLoad, e.g. {"value":16,"unit":"kg","basis":"per hand"}. Use kg or lb and the exact listed basis; assistance uses kg. Omit a weight if unknown. The example numbers illustrate the format.',
      '可选的建议重量用 targetLoad，例如 {"value":16,"unit":"kg","basis":"per hand"}。单位使用 kg 或 lb，basis 必须照抄下表；辅助重量使用 kg。不确定重量时省略。示例数字仅用于说明格式。'),
    tr("Exercise catalogue · ID | exercise | target fields", "动作目录 · ID | 动作 | 目标字段"),
    ...catalogue.map(entry => {
      const options = [entry.repsMin != null ? "repsMin,repsMax" : null,
        ...["distanceM", "durationS", "inclinePct"].filter(key => metricAllowed(entry, key)),
        entry.load?.[0] === "kg" ? "targetLoad (" + entry.load[1] + ")" : null].filter(Boolean);
      return entry.id + " | " + term(entry.name, language) + " | " + options.join(", ");
    }),
  ];
  return guide.filter(Boolean).join("\n");
}

// JSON.parse keeps only the last copy of a key. Walk string tokens first,
// keeping a separate key set for every object and comparing decoded names.
function checkKeys(json,fail) {
  const stack=[];
  for(const token of json.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]]/g)) {
    const raw=token[0];
    if(raw==="{" || raw==="[") {
      if(stack.length>=10) fail("The reply is nested too deeply. Use the supported workout format.","回复嵌套过深。请使用支持的训练格式。");
      stack.push(raw==="{"?new Set():null);
    } else if(raw==="}" || raw==="]") stack.pop();
    else if(stack.at(-1)) {
      let i=token.index+raw.length;
      while(i<json.length && /\s/.test(json[i])) i++;
      if(json[i]!==":") continue;
      const key=JSON.parse(raw);
      if(["__proto__","prototype","constructor"].includes(key) || stack.at(-1).has(key))
        fail("Remove duplicate or unsupported keys and paste the reply again.","请移除重复或不支持的字段，再次粘贴回复。");
      stack.at(-1).add(key);
    }
  }
}

export function readCoachReply(text,language) {
  const fail = (en, zh) => { throw new RangeError(t(en, zh, language)); };
  if (typeof text !== "string" || !text.trim() || text.length > 200000) {
    fail("Paste a reply with one workout proposal (up to 200,000 characters).", "请粘贴含一个训练提案的回复（最多 200,000 个字符）。");
  }
  const blocks = [...text.matchAll(/^`{3}(?:json)?[^\S\r\n]*\r?\n([\s\S]*?)^`{3}[^\S\r\n]*$/gim)];
  if (blocks.length > 1 || blocks.length===1 && /\{\s*(?:"|\})|\[\s*(?:\{|\])|^\s*`{3}/m.test(text.replace(blocks[0][0],""))) fail("Paste one workout proposal at a time.", "每次请粘贴一个训练提案。");
  let proposal;
  const json=(blocks[0]?.[1] ?? text).trim();
  try { proposal = JSON.parse(json); }
  catch { fail("Could not read the proposal. Paste its JSON or the reply containing the json block.", "无法读取提案。请粘贴 JSON 或含有 json 代码块的回复。"); }
  checkKeys(json,fail);
  return proposal;
}

export function parseCoachPlan(text, state, language = activeLanguage()) {
  return validateCoachProposal(readCoachReply(text,language),state,language);
}

export function parseCoachChoices(text,state,language=activeLanguage()) {
  const reply=readCoachReply(text,language);
  if (reply?.format!=="tracker-workout-choices-v1") return [validateCoachProposal(reply,state,language)];
  if (!exactFields(reply,["format","plans"]) || !Array.isArray(reply.plans) || reply.plans.length!==2)
    throw new RangeError(t("The choices format needs exactly two workout plans.","双选方案格式需要包含两个训练计划。",language));
  const plans=reply.plans.map(plan=>validateCoachProposal(plan,state,language));
  if (plans[0].name===plans[1].name) throw new RangeError(t("Give each option a different name.","请为两个选项设置不同的名称。",language));
  return plans;
}

export function validateCoachProposal(proposal,state,language) {
  const fail = (en, zh) => { throw new RangeError(t(en, zh, language)); };
  if (!exactFields(proposal, ["format", "name", "items"]) || proposal.format !== format ||
      typeof proposal.name !== "string" || !proposal.name.trim() || proposal.name.trim().length > 80 ||
      !Array.isArray(proposal.items) || proposal.items.length < 1 || proposal.items.length > 40) {
    fail("Use tracker-next-workout-v1, a name of 1–80 characters and 1–40 items.", "请使用 tracker-next-workout-v1 格式、1–80 字的名称和 1–40 个项目。");
  }
  const catalogue = exerciseCatalog(state);
  const entries = new Map(catalogue.map(item => [item.id, item]));
  const items = proposal.items.map((item, index) => {
    const n = index + 1;
    const entry = entries.get(item?.catalogId);
    if (!entry && typeof item?.catalogId === "string") {
      const id = item.catalogId.slice(0,100);
      fail(`Item ${n} uses unknown exercise “${id}”. Replace its catalogId with one from the request’s exercise catalogue.`,
        `第 ${n} 项的动作“${id}”无法识别。请使用请求中动作目录里的 catalogId。`);
    }
    if (!entry || !exactFields(item, fields) || !Object.hasOwn(item, "sets") || !Object.hasOwn(item, "restS")) {
      fail("Item " + n + " needs a known catalogue ID, sets, restS and supported target fields.",
        "第 " + n + " 项需要有效的目录 ID、sets、restS 和支持的目标字段。");
    }
    if (item.targetLoad !== undefined) {
      if (entry.load?.[0] !== "kg") fail(`Remove targetLoad from item ${n}. This exercise does not take a weight target.`,
        `请删除第 ${n} 项的 targetLoad。此动作不使用重量目标。`);
      const units = entry.load[1] === "assistance" ? ["kg"] : ["kg","lb"];
      if (!exactFields(item.targetLoad,["value","unit","basis"]) || !units.includes(item.targetLoad.unit) ||
          item.targetLoad.basis !== entry.load[1]) {
        fail(`Item ${n} needs a targetLoad with value, unit (${units.join(" / ")}) and basis "${entry.load[1]}". Omit targetLoad if unknown.`,
          `第 ${n} 项的 targetLoad 需要 value、unit（${units.join(" / ")}）和 basis "${entry.load[1]}"。未知重量可省略 targetLoad。`);
      }
    }
    if (!Number.isInteger(item.sets) || !Number.isInteger(item.restS) ||
        (entry.repsMin == null ? "repsMin" in item || "repsMax" in item : item.repsMin == null || item.repsMax == null) ||
        ["durationS", "distanceM", "inclinePct"].some(key => key in item && (!metricAllowed(entry, key) || item[key] == null))) {
      fail("Check the reps, unit and activity targets in item " + n + ".", "请检查第 " + n + " 项的次数、单位和活动目标。");
    }
    try {
      // Only a committed plan gets new local identities. Parsing and rechecking
      // private text must give the same targets after every restore.
      const [{id,...values}]=validateWorkoutItems([{...item,id:"item-preview-"+n}],catalogue);
      return values;
    }
    catch { fail("Check the numeric targets and load basis in item " + n + ".", "请检查第 " + n + " 项的目标数值和重量基准。"); }
  });
  return {name: proposal.name.trim(), items};
}
