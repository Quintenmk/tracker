import { h } from "./dom.js";
import { t } from "./i18n.js";
import { equipmentGroups } from "./muscle-catalogue.js";
import { stationForExercise } from "./gym-layout.js";
import { MUSCLES, MUSCLE_PROFILES, EVIDENCE, hasMuscleProfile, rankedAlternatives } from "./muscle-profiles.js";
import { exerciseCatalog } from "./programs.js";
import { term } from "./terms.js";

export { hasMuscleProfile };

const names = new Map(exerciseCatalog({}).map(entry => [entry.id, entry.name]));
export const catalogueExerciseName = id => term(names.get(id));
export const muscleNames = (ids, compact = false) => ids.map(id => {
  const muscle = MUSCLES[id];
  return t(...(compact && muscle.shortName ? muscle.shortName : muscle.name));
}).join(t(", ", "、"));
export const primaryMuscleNames = id => hasMuscleProfile(id) ? muscleNames(MUSCLE_PROFILES[id].primary) : "";
const button = (label, onClick, attrs = {}) => h("button", {type: "button", onClick, ...attrs}, label);

function svg(tag, attributes = {}, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

// Original bilateral schematics. Each visible region has an equivalent labeled button.
const silhouette = "M43 32 Q36 37 26 38 Q16 39 13 54 L8 76 1 101 Q0 105 5 106 Q10 107 12 102 L23 78 28 62 Q29 74 34 85 L32 104 Q50 112 68 104 L66 85 Q71 74 72 62 L77 78 88 102 Q90 107 95 106 Q100 105 99 101 L92 76 87 54 Q84 39 74 38 Q64 37 57 32 L57 27 43 27 Z";
const leg = "M33 95 Q26 107 29 125 L34 145 Q31 158 35 174 L36 188 32 194 Q31 198 43 196 L44 174 47 153 48 132 51 115 50 99 Z";
const mirrored = "translate(100 0) scale(-1 1)";
const rear = new Set(["triceps", "posteriorDeltoid", "traps", "middleBack", "lats", "lowerBack", "glutes", "hamstrings", "calves"]);
const lowerBody = new Set(["glutes", "quadriceps", "hamstrings", "abductors", "adductors", "hipFlexors", "calves"]);
const regions = {
  chest: "M49 44 Q39 40 28 43 L24 50 Q27 58 34 61 Q41 63 48 59 Z",
  anteriorDeltoid: "M27 41 Q17 40 15 51 L14 57 Q18 57 24 51 Z",
  lateralDeltoid: "M20 42 Q15 44 14 49 L12 58 16 59 Q21 54 21 49 Z",
  posteriorDeltoid: "M29 40 Q18 39 15 50 L16 55 Q25 55 31 45 Z",
  deltoids: "M27 40 Q16 39 13 52 L13 59 20 57 28 46 Z",
  triceps: "M15 55 Q20 59 25 57 Q26 66 20 73 L15 78 Q11 70 15 55 Z",
  biceps: "M18 56 L25 53 Q27 62 22 69 L16 76 Q13 67 18 56 Z",
  forearms: "M13 75 Q17 77 19 75 L13 89 6 101 4 100 8 83 Z",
  traps: "M44 32 L49 35 49 55 35 46 27 41 Q38 38 44 32 Z",
  middleBack: "M47 54 L33 46 31 54 38 66 48 67 Z",
  lats: "M29 55 L36 63 46 69 44 84 36 79 31 68 Z",
  lowerBack: "M45 73 L49 69 49 94 37 99 36 89 Z",
  abdominals: "M48 63 L39 63 36 71 38 88 45 97 48 98 Z",
  glutes: "M47 94 L36 94 Q29 99 29 110 Q34 119 44 115 L49 108 Z",
  hipFlexors: "M34 95 L46 100 48 108 43 112 38 103 Z",
  quadriceps: "M32 110 Q39 113 42 110 L44 123 41 140 37 145 Q32 136 31 125 Z",
  hamstrings: "M31 117 Q38 121 46 116 L45 132 40 145 35 142 32 130 Z",
  calves: "M35 149 Q40 152 45 147 L44 160 39 179 36 176 33 162 Z",
  adductors: "M45 111 L49 111 47 131 43 141 43 130 Z",
  abductors: "M33 97 Q29 100 28 110 L30 122 34 115 35 104 Z"
};
function muscleMap(profile) {
  const detail = h("p", {className: "muscle-explanation", role: "status"});
  const controls = [];
  function select(id) {
    for (const [key, control] of controls) control.setAttribute("aria-pressed", String(key === id));
    detail.textContent = t(...MUSCLES[id].action);
  }
  const legend = h("div", {className: "muscle-legend"});
  const muscles = [...profile.primary, ...profile.secondary];
  const fullBody = muscles.some(id => lowerBody.has(id));
  const map = svg("svg", {viewBox: fullBody ? "0 0 232 220" : "0 0 232 131", class: "muscle-drawing", role: "group",
    "aria-label": t("Muscle diagram, front and back", "肌肉图，正面和背面")});
  for (const [back, offset] of [[false, 6], [true, 126]]) {
    const body = svg("g", {transform: "translate(" + offset + " 0)"},
      ...(fullBody ? [svg("path", {class: "muscle-body", d: leg}),
        svg("path", {class: "muscle-body", d: leg, transform: mirrored})] : []),
      svg("path", {class: "muscle-body", d: silhouette}),
      svg("ellipse", {class: "muscle-body", cx: 50, cy: 17, rx: 12, ry: 15}),
      svg("text", {class: "muscle-view", x: 50, y: fullBody ? 215 : 126, "text-anchor": "middle"},
        back ? t("Back", "背面") : t("Front", "正面")));
    for (const id of muscles) {
      if (back !== rear.has(id)) continue;
      const primary = profile.primary.includes(id);
      const role = primary ? t("Primary", "主要") : t("Supporting", "辅助");
      const label = role + " · " + t(...MUSCLES[id].name);
      const group = svg("g", {class: "muscle-region " + (primary ? "primary" : "support"),
        role: "button", tabindex: "0", "aria-label": label},
        svg("path", {d: regions[id]}), svg("path", {d: regions[id], transform: mirrored}));
      group.addEventListener("click", () => select(id));
      group.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select(id);
        }
      });
      body.append(group);
      const key = button(label, () => select(id), {className: "muscle-key " + (primary ? "primary" : "support")});
      controls.push([id, group], [id, key]);
      legend.append(key);
    }
    map.append(body);
  }
  select(profile.primary[0]);
  return h("div", {className: "muscle-atlas"}, map, legend, detail);
}

export function muscleEvidence(ids) {
  return h("details", {className: "muscle-sources"},
    h("summary", {}, t("Evidence and sources", "依据和来源")),
    h("ul", {}, [...new Set(ids)].map(id => {
      const source = EVIDENCE[id];
      return h("li", {}, t(...source.finding), " ",
        h("a", {href: source.url, target: "_blank", rel: "noopener noreferrer"}, t(...source.title)));
    })));
}

function profileCard(id, label, open) {
  const profile = MUSCLE_PROFILES[id];
  return h("section", {className: "muscle-profile"},
    h("span", {className: "eyebrow"}, label), h("h3", {}, catalogueExerciseName(id)),
    h("small", {className: "muted"}, t(...profile.setup)), h("p", {}, t(...profile.difference)),
    h("details", {open}, h("summary", {}, t("Muscles targeted", "目标肌群")), muscleMap(profile)));
}

function sharedMuscles(match) {
  return h("dl", {className: "muscle-overlap"},
    h("dt", {}, t("Shared primary", "共同主要肌群")), h("dd", {}, muscleNames(match.sharedPrimary)),
    h("dt", {}, t("Shared supporting", "共同辅助肌群")),
    h("dd", {}, match.sharedSecondary.length ? muscleNames(match.sharedSecondary) : t("None listed", "暂无共同记录")));
}

// Keep the tap target named for the exercise. Its description is read separately
// by assistive technology and is visible before a single tap commits the swap.
export function swapScope(rows) {
  const numbers=rows.map(({slot})=>slot.ordinal);
  const range=numbers.length>1 && numbers.at(-1)-numbers[0]===numbers.length-1
    ? numbers[0]+"–"+numbers.at(-1) : numbers.join(", ");
  return t("Use for "+(numbers.length===1?"set ":"sets ")+range+" today","仅本次第 "+range+" 组使用");
}

export function swapDetails(preview) {
  const {rows}=preview;
  const lines=rows.map(({slot,next})=>{
    const numbers=(min,max)=>min===max ? String(min) : min+"–"+max;
    const reps=next.reps && numbers(next.reps.min,next.reps.max)+
      (next.sideUnit ? t(" reps per "+next.sideUnit,next.sideUnit==="arm"?" 次／每臂":" 次／每腿") : t(" reps"," 次"));
    const rest=next.restS && t("rest ","休息 ")+numbers(next.restS.min,next.restS.max)+t(" s"," 秒");
    const target=next.target;
    return {slot,text:[reps,target?.value!=null && target.value+" "+term(target.unit),rest].filter(Boolean).join(" · ")};
  });
  const targets=lines.every(line=>line.text===lines[0].text) ? [lines[0].text] :
    lines.map(({slot,text})=>t("Set ","第 ")+slot.ordinal+t(" · "," 组 · ")+text);
  return h("span",{className:"swap-terms"},h("strong",{},swapScope(rows)),targets.map(text=>h("small",{},text)),
    rows.some(row=>row.clearsLoad) && h("small",{},t("The old load, step and machine settings will be cleared.",
      "将清除原来的重量、增量和器械设置。")));
}

export function floorSwapDescription(match, descriptionId, basis,preview) {
  const profile = MUSCLE_PROFILES[match.id];
  const supporting = match.sharedSecondary.length ? muscleNames(match.sharedSecondary, true) : t("None listed", "暂无共同记录");
  return h("span", {id:descriptionId, className:"floor-swap-description"},
    preview && swapDetails(preview),
    h("small", {}, t("Shared primary", "共同主要肌群") + " · " + muscleNames(match.sharedPrimary, true)),
    h("small", {}, t("Shared supporting", "共同辅助肌群") + " · " + supporting),
    h("small", {}, t(...profile.difference)),
    basis && h("small", {}, t("Load", "重量基准") + " · " + term(basis)));
}

// Keep the order supplied by muscle overlap while narrowing to usable stations.
export function floorMatches(matches, stations, equipment) {
  return matches.filter(({id}) => (!stations || stations.includes(stationForExercise(id).id)) &&
    (!equipment || MUSCLE_PROFILES[id].equipment === equipment));
}

export function floorAlternatives(matches, inventory, renderOption) {
  const list = h("div");
  const message = h("p", {role:"status", hidden:true});
  const groups = new Set(matches.map(({id}) => MUSCLE_PROFILES[id].equipment));
  const where = inventory && h("select", {onChange:refresh},
    h("option", {value:"gym"},inventory.name), h("option", {value:"all"},t("All stations","全部站点")));
  const places=[...new Set(matches.map(({id})=>stationForExercise(id)))];
  const station=places.length>1 && h("select",{onChange:refresh},
    h("option",{value:""},t("Any station","任意站点")),
    places.map(place=>h("option",{value:place.id},t(place.name,place.zh))));
  const equipment = groups.size > 1 && h("select", {onChange:refresh},
    h("option", {value:""},t("Any equipment","全部器材")),
    Object.entries(equipmentGroups).filter(([id]) => groups.has(id)).map(([id,label]) => h("option",{value:id},t(...label))));
  function refresh() {
    const allowed=where?.value==="gym" ? inventory.stations : null;
    const filtered=floorMatches(matches,allowed,equipment?.value)
      .filter(({id})=>!station?.value || stationForExercise(id).id===station.value);
    list.replaceChildren(...filtered.map(renderOption));
    message.hidden = filtered.length > 0;
    message.textContent = filtered.length ? "" : t("No compatible exercises match these filters.","这些筛选条件下没有可替换的动作。");
  }
  refresh();
  return h("details", {className:"floor-similar"}, h("summary", {}, t("Similar exercises","相似动作")),
    (where || equipment || station) && h("div",{className:"floor-swap-filters"},
      station && h("label",{},t("Station","站点"),station),
      where && h("label",{},t("Stations","站点"),where),
      equipment && h("label",{},t("Equipment","器材"),equipment)),message,list);
}

// Opening, filtering, comparing, and closing are read-only. Only the explicit
// action on a candidate invokes the context-specific plan or session callback.
export function showSimilarWorkouts(id, {onChoose, actionLabel, canChoose,preview} = {}) {
  const profile=MUSCLE_PROFILES[id];
  if (!hasMuscleProfile(id)) return;
  const title = h("h2", {id: "similar-workouts-title"}, t("Similar exercises", "相似动作"));
  const content = h("div", {className: "similar-content"});
  const footer = h("div", {className: "similar-footer"});
  const dialog = h("dialog", {className: "similar-dialog", "aria-labelledby": title.id,
    onClose: event => event.currentTarget.remove()},
    h("div", {className: "similar-header"}, title, button(t("Close", "关闭"), () => dialog.close())), content, footer);
  const candidates = h("ul", {className: "similar-list"});
  const feedback = h("p", {className: "muted", role: "status"});
  const filter = h("select", {id: "similar-equipment", onChange: renderCandidates},
    h("option", {value: ""}, t("Any equipment", "全部器材")),
    ...Object.entries(equipmentGroups).map(([value, name]) => h("option", {value}, t(...name))));

  function renderCandidates() {
    const matches = rankedAlternatives(id, filter.value).filter(match => !canChoose || canChoose(match.id));
    candidates.replaceChildren(...matches.map(match => h("li", {},
      h("button", {type: "button", className: "similar-candidate", "data-candidate": match.id,
        onClick: () => compare(match)},
        h("strong", {}, catalogueExerciseName(match.id)), h("span", {"aria-hidden": "true"}, "›"),
        h("small", {}, t(...MUSCLE_PROFILES[match.id].setup))),
      sharedMuscles(match))));
    feedback.textContent = matches.length ? "" : t("No reviewed matches with this equipment.", "这种器材暂无已核实的相似动作。");
  }
  function browse(previous) {
    renderCandidates();
    content.replaceChildren(
      h("p", {className: "similar-origin"}, t("Compared with ", "对比动作："), h("strong", {}, catalogueExerciseName(id))),
      h("p", {className: "muted"}, t("Exercises with more shared primary muscles come first. Shared supporting muscles break ties.",
        "按共同主要肌群数量排序。数量相同时，优先显示共同辅助肌群较多的动作。")),
      h("div", {className: "field"}, h("label", {htmlFor: filter.id}, t("Equipment", "器材")), filter), feedback, candidates);
    footer.replaceChildren();
    content.scrollTop = 0;
    if (previous) candidates.querySelector('[data-candidate="' + previous + '"]')?.focus();
  }
  function compare(match) {
    const back = button(t("Back to alternatives", "返回相似动作列表"), () => browse(match.id));
    const other = MUSCLE_PROFILES[match.id];
    content.replaceChildren(back, sharedMuscles(match),
      profileCard(id, t("Comparing from", "当前动作"), false),
      profileCard(match.id, t("Alternative", "备选动作"), true),
      muscleEvidence([...profile.sources, ...other.sources]));
    footer.replaceChildren();
    const details=preview?.(match.id);
    if (details) footer.append(swapDetails(details));
    if (onChoose && (!preview || details)) footer.append(button(actionLabel || t("Use this exercise", "使用此动作"), () => {
      dialog.close();
      onChoose(match.id,details?.key);
    }, {className: "primary full"}));
    content.scrollTop = 0;
    back.focus();
  }
  browse();
  document.body.append(dialog);
  dialog.showModal();
}
