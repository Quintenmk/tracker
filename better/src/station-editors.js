import { h } from "./dom.js";
import { t } from "./i18n.js";
import { term } from "./terms.js";

export function stationDialog(opener, title, content) {
  const heading = h("h2", {}, title);
  const close = h("button", {type:"button", onClick:() => dialog.close()}, t("Close","关闭"));
  const dialog = h("dialog", {className:"station-dialog", "aria-label":title, onClose() {
    dialog.remove();
    if (opener.isConnected) opener.focus({preventScroll:true});
  }}, h("div", {className:"station-sheet-heading"}, heading, close), content);
  (opener.closest("#app") ?? document.body).append(dialog);
  dialog.showModal();
  return dialog;
}

export function previewExerciseButton(catalogId, attributes = {}) {
  const button = h("button", {type:"button", ...attributes, onClick:async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      const {exerciseDemo} = await import("./exercise-demo.js");
      if (button.isConnected) stationDialog(button, t("Exercise preview","动作预览"), exerciseDemo(catalogId));
    } finally { button.disabled = false; }
  }}, t("Exercise preview","动作预览"));
  return button;
}

export function repTargetButton(plan, set, actions) {
  const reps = plan.reps;
  const value = reps.min === reps.max ? String(reps.min) : reps.min + "–" + reps.max;
  const title = t("Target reps","目标次数");
  const button = h("button", {type:"button", className:"station-target", "data-action":"target-reps", onClick() {
    const input = h("input", {type:"number", inputMode:"numeric", min:1, step:1, required:true,
      value:reps.min === reps.max ? reps.min : "", placeholder:value});
    const commit = count => {
      dialog.close();
      actions.setTargetReps(plan.id,set.id,count);
    };
    const form = h("form", {onSubmit(event) {event.preventDefault(); if (form.reportValidity()) commit(input.valueAsNumber);}},
      h("label", {className:"field"}, title, input),
      h("div", {className:"buttons"},
        h("button", {type:"button", onClick:() => commit(null)},t("Use planned target","使用计划目标")),
        h("button", {type:"submit", className:"primary"},t("Save target","保存目标"))));
    const dialog = stationDialog(button,title,form);
    input.focus();
  }}, h("small", {}, title), h("strong", {}, value));
  return button;
}

export function weightTargetButton(plan, set, actions, preferredUnit) {
  const {value,basis} = plan.target;
  const unit = plan.target.unit ?? preferredUnit;
  const title = t("Target weight","目标重量");
  const button = h("button",{type:"button",className:"station-target","data-action":"target-weight",onClick() {
    const input = h("input",{type:"number",min:0,step:"any",inputMode:"decimal",value:value ?? ""});
    const units = h("select",{}, ["kg","lb"].map(id => h("option",{value:id,selected:id === unit},term(id))));
    const form = h("form",{onSubmit(event) {
      event.preventDefault();
      if (!form.reportValidity()) return;
      dialog.close();
      actions.setTargetWeight(plan.id,set.id,input.value === "" ? null : input.valueAsNumber,units.value,basis);
    }}, h("div",{className:"field-grid"},
      h("label",{className:"field"},title,input), h("label",{className:"field"},t("Unit","单位"),units)),
      basis && h("p",{},term(basis)), h("button",{type:"submit",className:"primary full"},t("Save target","保存目标")));
    const dialog = stationDialog(button,title,form);
    input.focus();
  }}, h("small",{},title),h("strong",{},[value ?? "—",term(unit),basis && term(basis)].filter(x => x != null).join(" ")));
  return button;
}
