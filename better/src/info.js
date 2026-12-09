import { h } from "./dom.js";
import { isBetterEdition, t } from "./i18n.js";
import { SCORE_ROWS } from "./model.js";
import { SEARCH_NAMES } from "./programs.js";

const headings = [
  ["Score", "分数"],
  ["1000 m time", "1000 米跑用时"],
  ["1000 m speed (km/h)", "1000 米跑速度（公里/小时）"],
  ["Pull-ups (reps)", "引体向上（次）"],
  ["Standing long jump (cm)", "立定跳远（厘米）"],
  ["50 m sprint (s)", "50 米跑（秒）"]
];

function minutesAndSeconds(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function scoreStandardRows() {
  return SCORE_ROWS.map(([score, runSeconds, pullUps, jumpCm, sprintSeconds]) => [
    String(score),
    minutesAndSeconds(runSeconds),
    (3600 / runSeconds).toFixed(1),
    pullUps == null ? "—" : String(pullUps),
    String(jumpCm),
    sprintSeconds.toFixed(1)
  ]);
}

export function renderInformation() {
  return h("div", {},
    h("h1", {}, t("Information", "参考资料")),
    h("section", { className: "card" },
      h("h2", {}, t("Fitness test benchmarks", "体能测试评分标准")),
      h("p", {}, t("The table shows university fitness benchmarks for men in years 1–2. Choose a reference standard in Settings if you want to score your test results.",
        "下表为大学一、二年级男生的体质测试评分标准。如需计算测试得分，可在「设置」中选择参考标准。")),
      h("p", {}, t("Scores use the highest listed threshold reached for each event. Faster times, more pull-ups and longer jumps earn higher scores.",
        "每项按达到的最高分数线计分。跑得更快、引体向上次数更多或跳得更远，分数就更高。")),
      h("p", { className: "muted" }, t("90–100 Excellent · 80–85 Good · 60–78 Pass · Below 60 Fail",
        "90–100 分优秀 · 80–85 分良好 · 60–78 分及格 · 低于 60 分不及格")),
      h("div", { className: "progress-table", tabIndex: 0, role: "region", "aria-label": t("Fitness benchmark table", "体能测试评分表") },
        h("table", {},
          h("caption", {}, t("Men’s university fitness benchmarks, years 1–2", "大学一、二年级男生体能测试评分表")),
          h("thead", {}, h("tr", {}, headings.map(([english, chinese]) => h("th", { scope: "col" }, t(english, chinese))))),
          h("tbody", {}, scoreStandardRows().map(([score, ...measurements]) =>
            h("tr", {}, h("th", { scope: "row" }, score), measurements.map(value => h("td", {}, value))))))),
      h("p", { className: "hint" }, t("The 1000 m speed is the equivalent average over 1 km. A dash marks a score without a listed pull-up threshold.",
        "1000 米跑速度为跑完 1 公里的平均速度。破折号表示该分数没有对应的引体向上次数。"))),
    isBetterEdition() && h("details", {className:"card"}, h("summary",{},t("Exercise search name credits","动作搜索别名来源")),
      h("p",{},t("These English search names come from wger. Each group uses its source licence. The Chinese search terms were written for Tracker.",
        "下列英文搜索别名来自 wger，各组沿用其来源许可。中文搜索词由 Tracker 编写。")),
      h("ul",{},Object.values(SEARCH_NAMES).map(source => h("li",{},
        source.names.join(", ") + " · " + source.authors + " · ",
        h("a",{href:"https://wger.de/api/v2/exerciseinfo/"+source.record+"/",target:"_blank",rel:"noopener noreferrer"},
          "wger #" + source.translation)," · ",
        h("a",{href:"https://creativecommons.org/licenses/by-sa/"+source.license+"/",target:"_blank",rel:"noopener noreferrer"},
          "CC BY-SA " + source.license))))));
}
