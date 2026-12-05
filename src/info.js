import { h } from "./dom.js";
import { SCORE_ROWS } from "./model.js";

const headings = ["Score", "1000 m time", "1000 m speed (km/h)", "Pull-ups (reps)", "Standing long jump (cm)", "50 m sprint (s)"];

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
    h("h1", {}, "Information"),
    h("section", { className: "card" },
      h("h2", {}, "Fitness test benchmarks"),
      h("p", {}, "The training plan uses university fitness benchmarks for men in years 1–2. Anyone can use Tracker and leave the score standard unset."),
      h("p", {}, "Scores use the highest listed threshold reached for each event. Faster times, more pull-ups and longer jumps earn higher scores."),
      h("p", { className: "muted" }, "90–100 Excellent · 80–85 Good · 60–78 Pass · Below 60 Fail"),
      h("div", { className: "progress-table", tabIndex: 0, role: "region", "aria-label": "Fitness benchmark table" },
        h("table", {},
          h("caption", {}, "Men’s university fitness benchmarks, years 1–2"),
          h("thead", {}, h("tr", {}, headings.map(heading => h("th", { scope: "col" }, heading)))),
          h("tbody", {}, scoreStandardRows().map(([score, ...measurements]) =>
            h("tr", {}, h("th", { scope: "row" }, score), measurements.map(value => h("td", {}, value))))))),
      h("p", { className: "hint" }, "The 1000 m speed is the equivalent average over 1 km. A dash marks a score without a listed pull-up threshold.")));
}
