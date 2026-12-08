import { h } from "./dom.js";
import { t } from "./i18n.js";
import { MUSCLES, MUSCLE_PROFILES, EVIDENCE, hasMuscleProfile, rankedAlternatives } from "./muscle-profiles.js";
import { exerciseCatalog } from "./programs.js";
import { term } from "./terms.js";

export { hasMuscleProfile };

const names = new Map(exerciseCatalog({}).map(entry => [entry.id, entry.name]));
const exerciseName = id => term(names.get(id));
const muscleNames = ids => ids.map(id => t(...MUSCLES[id].name)).join(t(", ", "、"));
const button = (label, onClick, attrs = {}) => h("button", {type: "button", onClick, ...attrs}, label);

function svg(tag, attributes = {}, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

// Each drawing is an original schematic of the upper body, in front and back views.
// The same muscle IDs drive the drawing, its text controls, and the ranking.
const silhouette = "M43 32 Q36 37 26 38 Q16 39 13 54 L8 76 1 101 Q0 105 5 106 Q10 107 12 102 L23 78 28 62 Q29 74 34 85 L32 104 Q50 112 68 104 L66 85 Q71 74 72 62 L77 78 88 102 Q90 107 95 106 Q100 105 99 101 L92 76 87 54 Q84 39 74 38 Q64 37 57 32 L57 27 43 27 Z";
const regions = {
  chest: "M49 44 Q39 40 28 43 L24 50 Q27 58 34 61 Q41 63 48 59 Z",
  anteriorDeltoid: "M27 41 Q17 40 15 51 L14 57 Q18 57 24 51 Z",
  triceps: "M15 54 Q20 58 25 57 Q26 66 20 73 L15 78 Q11 70 15 54 Z"
};
function muscleMap(profile) {
  const detail = h("p", {className: "muscle-explanation", role: "status"});
  const controls = [];
  function select(id) {
    for (const [key, control] of controls) control.setAttribute("aria-pressed", String(key === id));
    detail.textContent = t(...MUSCLES[id].action);
  }
  const legend = h("div", {className: "muscle-legend"});
  const map = svg("svg", {viewBox: "0 0 232 131", class: "muscle-drawing", role: "group",
    "aria-label": t("Muscle diagram, front and back of the upper body", "上半身肌肉图，正面和背面")});
  for (const [back, offset] of [[false, 6], [true, 126]]) {
    const body = svg("g", {transform: "translate(" + offset + " 0)"},
      svg("path", {class: "muscle-body", d: silhouette}),
      svg("ellipse", {class: "muscle-body", cx: 50, cy: 17, rx: 12, ry: 15}),
      svg("text", {class: "muscle-view", x: 50, y: 126, "text-anchor": "middle"},
        back ? t("Back", "背面") : t("Front", "正面")));
    for (const id of [...profile.primary, ...profile.secondary]) {
      if (back !== (id === "triceps")) continue;
      const primary = profile.primary.includes(id);
      const role = primary ? t("Primary", "主要") : t("Supporting", "辅助");
      const label = role + " · " + t(...MUSCLES[id].name);
      const group = svg("g", {class: "muscle-region " + (primary ? "primary" : "support"),
        role: "button", tabindex: "0", "aria-label": label},
        svg("path", {d: regions[id]}), svg("path", {d: regions[id], transform: "translate(100 0) scale(-1 1)"}));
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

function sources(ids) {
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
    h("span", {className: "eyebrow"}, label), h("h3", {}, exerciseName(id)),
    h("small", {className: "muted"}, t(...profile.setup)), h("p", {}, t(...profile.difference)),
    h("details", {open}, h("summary", {}, t("Muscles targeted", "目标肌群")), muscleMap(profile)));
}

function sharedMuscles(match) {
  return h("dl", {className: "muscle-overlap"},
    h("dt", {}, t("Shared primary", "共同主要肌群")), h("dd", {}, muscleNames(match.sharedPrimary)),
    h("dt", {}, t("Shared supporting", "共同辅助肌群")),
    h("dd", {}, match.sharedSecondary.length ? muscleNames(match.sharedSecondary) : t("None listed", "暂无共同记录")));
}

// Opening, filtering, comparing, and closing are read-only. Only the explicit
// action on a candidate invokes the context-specific plan or session callback.
export function showSimilarWorkouts(id, {onChoose, actionLabel} = {}) {
  if (!hasMuscleProfile(id)) return;
  const profile = MUSCLE_PROFILES[id];
  const title = h("h2", {id: "similar-workouts-title"}, t("Similar workouts", "相似动作"));
  const content = h("div", {className: "similar-content"});
  const footer = h("div", {className: "similar-footer"});
  const dialog = h("dialog", {className: "similar-dialog", "aria-labelledby": title.id,
    onClose: event => event.currentTarget.remove()},
    h("div", {className: "similar-header"}, title, button(t("Close", "关闭"), () => dialog.close())), content, footer);
  const candidates = h("ul", {className: "similar-list"});
  const feedback = h("p", {className: "muted", role: "status"});
  const filter = h("select", {id: "similar-equipment", onChange: renderCandidates},
    h("option", {value: ""}, t("Any equipment", "全部器材")),
    h("option", {value: "dumbbells"}, t("Dumbbells", "哑铃")),
    h("option", {value: "machine"}, t("Machine", "器械")));

  function renderCandidates() {
    const matches = rankedAlternatives(id, filter.value);
    candidates.replaceChildren(...matches.map(match => h("li", {},
      h("button", {type: "button", className: "similar-candidate", "data-candidate": match.id,
        onClick: () => compare(match)},
        h("strong", {}, exerciseName(match.id)), h("span", {"aria-hidden": "true"}, "›"),
        h("small", {}, t(...MUSCLE_PROFILES[match.id].setup))),
      sharedMuscles(match))));
    feedback.textContent = matches.length ? "" : t("No reviewed matches with this equipment.", "这种器材暂无已核实的相似动作。");
  }
  function browse(previous) {
    renderCandidates();
    content.replaceChildren(
      h("p", {className: "similar-origin"}, t("Compared with ", "对比动作："), h("strong", {}, exerciseName(id))),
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
      sources([...profile.sources, ...other.sources]));
    footer.replaceChildren();
    if (onChoose) footer.append(button(actionLabel || t("Use this exercise", "使用此动作"), () => {
      dialog.close();
      onChoose(match.id);
    }, {className: "primary full"}));
    content.scrollTop = 0;
    back.focus();
  }
  browse();
  document.body.append(dialog);
  dialog.showModal();
}
