import { h } from "./dom.js";
import { isBetterEdition, t } from "./i18n.js";
import { chestStackDescription, chestStackName, term } from "./terms.js";
import { chestSetupGuide } from "./chest-how-to.js";
import { stationPreviousSets, stationReferenceControls } from "./station-references.js";
import { previewExerciseButton, repTargetButton, stationDialog } from "./station-editors.js";
import { setSessionTarget } from "./exercise-swaps.js";
import { adjustTimer, clockText, primeTimerAudio, remainingSeconds, skipTimer, watchTimer } from "./timer.js";
import { gymScene } from "./gym-scene.js";
import {
  CHEST_STACK_IDS, pinValue, chestStackProfile, chestStackWeights, canChooseChestStack, setChestPin,
  chestSetState, chestWeightValue, chestRepValue, setChestWeight, setChestReps,
  startChestSet, finishChestSet, saveChestSet, discardChestSet
} from "./chest-press.js";

function command(id, label, action, className = "") {
  return h("button", {type: "button", className, "data-action": id, onClick() {
    primeTimerAudio();
    action();
  }}, label);
}

function setLabel(index, total) {
  return t(`Set ${index + 1} of ${total}`, `第 ${index + 1} 组，共 ${total} 组`);
}

function timerBoard(timer, actions, nextCue, showRestCue) {
  const time = h("strong", {className: "station-clock", "data-station-timer": "", role: "timer", "aria-live": "off"});
  const caption = h("span", {className: "station-kicker", role: "status"});
  const progress = h("span", {className: "station-timer-fill"});
  const operate = transform => actions.update(draft => {
    if (draft.timer?.kind === "rest" && draft.timer.key === timer.key && draft.timer.startedAt === timer.startedAt) {
      draft.timer = transform(draft.timer);
    }
  });
  const controls = h("div", {className: "station-timer-controls"},
    command("less-rest", t("−15 s", "−15 秒"), () => operate(current => adjustTimer(current, -15))),
    command("more-rest", t("+15 s", "+15 秒"), () => operate(current => adjustTimer(current, 15))),
    command("skip-rest", t("Skip rest", "跳过休息"), () => operate(current => skipTimer(current))));
  const board = h("section", {className: "station-rest-board", "aria-label": t("Rest timer", "组间休息计时")},
    h("div", {className: "station-rest-reading"}, caption, time),
    h("div", {className: "station-timer-track", "aria-hidden": "true"}, progress), controls);
  watchTimer(timer, seconds => {
    showRestCue(seconds <= 10);
    if (nextCue) nextCue.hidden = seconds > 10;
    const reading = clockText(seconds);
    if (time.textContent !== reading) time.textContent = reading;
    const label = seconds ? t("Rest timer", "组间休息") : timer.skippedAt != null ? t("Rest skipped", "已跳过休息") : t("Rest complete", "休息结束");
    if (caption.textContent !== label) caption.textContent = label;
    progress.style.width = Math.min(100, seconds / Math.max(timer.plannedSeconds, (timer.endsAt - timer.startedAt) / 1000) * 100) + "%";
    controls.hidden = !seconds;
  });
  return board;
}

function numberInput(label, value, attr, apply, integer = false) {
  return h("input", {type: "text", inputMode: integer ? "numeric" : "decimal", autoComplete: "off",
    "aria-label": label, [attr]: "", value, placeholder: "—", onInput(event) { apply(event.currentTarget.value); }});
}

function field(title, control) {
  return h("label", {className: "station-field"}, h("span", {className: "station-kicker"}, title), control);
}

function metric(title, value) {
  return h("div", {className: "station-metric"}, h("span", {className: "station-kicker"}, title), h("strong", {}, value));
}

export function renderChestStation(session, exercise, unfinished, actions) {
  const sets = exercise.sets;
  const index = unfinished?.exerciseId === exercise.id ? unfinished.setIndex : Math.min(session.cursor.setIndex ?? 0, sets.length - 1);
  const set = sets[index];
  const results = session.actual.exercises.find(item => item.exerciseId === exercise.id).sets;
  const raw=session.ui?.setEntries?.[set.id];
  const priorResult=results.find(item=>item.ordinal===set.ordinal-1 && item.exercise===exercise.name && item.load?.basis===exercise.target?.basis);
  const state = actions.quick ? {phase:"ready",unit:raw?.unit ?? (exercise.target?.value!=null ? exercise.target.unit : priorResult?.load?.unit ?? actions.preferredLoadUnit),
    weight:raw?.fields.load ?? "",reps:raw?.fields.reps ?? "",pinRow:raw?.chestPin?.row,addOn:raw?.chestPin?.addOn} :
    chestSetState(session, exercise, set, actions.preferredLoadUnit);
  const result = results.find(item => item.plannedSetId === set.id);
  const nextIndex = sets.findIndex(slot => !results.some(actual => actual.plannedSetId === slot.id));
  const finished = state.phase === "saved";
  const phase = finished ? (nextIndex < 0 ? "complete" : "rest") : state.phase;
  const ready = phase === "ready";
  const active = phase === "active";
  const confirming = phase === "confirm";
  const docked=isBetterEdition();
  let view = "station";
  let unit = state.unit;
  let weight = state.weight;
  let reps = state.reps;
  let profile = chestStackProfile(session, exercise);
  let weights = chestStackWeights(profile, unit, chestWeightValue(weight));
  let pinRow = state.pinRow ?? null;
  let addOn = Boolean(state.addOn);
  const otherUnit = () => unit === "kg" ? "lb" : "kg";
  const selectedRow = () => pinRow ?? (profile.id === "custom-step" ? weights.indexOf(chestWeightValue(weight)) : -1);
  const sceneState = () => {
    const index = selectedRow();
    return {chestDock:docked, view: docked || view === "stack" && profile.id === "manual" ? "station" : view, exerciseId:"chest-press", phase, weights, unit,
      profileId: profile.id, pairedWeights: profile[otherUnit()], hasAddOn: Boolean(profile.addOn),
      nextStationId: actions.nextStationId ?? null,
      addOnActive: addOn, plateCount: weights.length, plateIndex: index < 0 ? null : index};
  };
  const scene = gymScene(sceneState());
  const station = h("section", {className: "chest-station", "data-station": "chest-press", "data-phase": phase, "data-view": view}, scene);
  const update = fn => actions.update(draft => fn(draft, exercise, set));
  const target = exercise.reps;
  const repRange = !target ? "—" : target.min === target.max ? String(target.min) : target.min + "–" + target.max;
  const targetText = t(repRange + " reps", repRange + " 次");
  const plateLabel = () => chestWeightValue(weight) == null ? "—" : weight + " " + term(unit);

  const hud = h("header", {className: "station-heading"},
    command("overview", [h("span", {"aria-hidden":"true"}, "‹"), docked ? t("Gym", "健身房") : t("Gym floor", "健身房")], actions.overview, "station-back"),
    h("h1", {}, t("Chest press", "器械推胸")),
    h("div", {className: "station-set-count"}, setLabel(index, sets.length),
      h("span", {className: "station-progress", "aria-hidden":"true"}, sets.map(slot => {
        const saved = results.find(actual => actual.plannedSetId === slot.id);
        return h("i", {className: saved?.status === "skipped" ? "skipped" : saved ? "logged" : slot.id === set.id ? "current" : ""});
      }))));
  // The scene receives pointer input everywhere except the controls themselves.
  const markers = h("div", {className: "station-markers"});
  const deck = h("div", {className: "station-deck"});
  const console = h("div", {className: "station-console"});
  const tools = h("div", {className:"station-tools"});
  const options = h("div", {className: "station-option-menu"}, docked ? [] : stationReferenceControls("chest-press", actions));
  if (active || confirming) {
    const discard=command("discard-set",t("Discard this attempt","放弃本次尝试"),()=>{
      if (!docked) return update(discardChestSet);
      const confirm=command("confirm-discard",t("Confirm discard","确认放弃"),()=>{
        dialog.close();
        actions.update(draft=>discardChestSet(draft,exercise,set),{reconfirm:true});
      });
      const dialog=stationDialog(discard,t("Discard this attempt?","放弃本次尝试？"),confirm);
    });
    options.append(discard);
  }
  else if (!docked) options.append(command("edit-sets", t("Edit sets", "编辑各组"), actions.editSets));
  if (!docked && ready && actions.alternateEquipment) options.append(command("alternate-equipment",
    t("Choose another chest press", "选择其他推胸机"), actions.alternateEquipment));
  if (!docked && actions.copyExercise && session.snapshot.workout && results.length) options.append(
    command("copy-exercise", t("Copy exercise for Claude", "复制这项训练给 Claude"), () => actions.copyExercise(exercise.id)));
  if (actions.wrapUp && nextIndex >= 0) options.append(command("wrap-up", t("Finish exercise here", "在此结束动作"), actions.wrapUp));
  tools.append(options);
  const previous = stationPreviousSets("chest-press", actions.previousExercise);
  if (actions.previousExercise && docked) {
    const history = command("previous-sets",t("Last time","上次记录"),() => stationDialog(history,t("Last time","上次记录"),previous));
    options.append(history);
  } else if (previous && !docked) tools.append(previous);
  const sessionControls = h("div", {className:"workout-session-actions"},
    actions.pause && command("pause-workout", t("Pause workout", "暂停训练"), actions.pause),
    command("stop-workout", t("Stop workout", "停止训练"), actions.finish));
  const timer = session.timer;
  const showRest = !actions.quick && timer?.kind === "rest" && (timer.key === set.id || (ready && remainingSeconds(timer) > 0));
  const nextCue = showRest && phase === "rest" && nextIndex >= 0
    ? h("span", {className:"station-up-next", hidden:true}, t(`Next · Chest press · Set ${nextIndex + 1}`, `下一组 · 推胸 · 第 ${nextIndex + 1} 组`)) : null;
  if (nextCue) markers.append(nextCue);
  const rest = showRest ? timerBoard(timer, actions, nextCue, nearEnd => {
    const restCue = !!actions.nextStationId && nearEnd;
    if (scene.options.restCue !== restCue) scene.updateScene({restCue});
  }) : null;
  if (!rest) watchTimer(timer, () => {});
  if (rest) deck.append(rest);
  if (docked) {
    if (options.childElementCount) deck.append(tools);
    deck.append(console);
  } else deck.append(console, tools, sessionControls);
  station.append(hud, h("div", {className:"station-interface"}, markers, deck));

  const primary = (id, label, fn) => command(id, label, fn, "station-primary");
  const anchor = (type, button) => {
    button.classList.add("station-marker", "marker-" + type);
    markers.append(button);
    // Keep the readable tag beside the physical part throughout the camera move.
    const place = () => {
      if (view !== "station") return;
      let pt = scene.screenPoint?.(type);
      if(docked && scene.projection && scene.location.station) {
        const {x,z}=scene.location.station;
        const world=type==="stack" ? [x+.48,.68,z-.30] : [x-.23,.88,z-.11];
        const [px,py]=scene.projection.project(world);
        const bounds=scene.getBoundingClientRect();
        pt={x:bounds.left+px,y:bounds.top+py};
      }
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
      const rect = markers.getBoundingClientRect();
      button.style.setProperty("--point-x", (pt.x - rect.left) + "px");
      button.style.setProperty("--point-y", (pt.y - rect.top) + "px");
    };
    scene.addEventListener("gym-frame", place);
    requestAnimationFrame(place);
  };

  if (ready || confirming) {
    const editor=actions.quick?.((value,chosenUnit,pin)=>{
      weight=value;unit=chosenUnit;pinRow=pin?.row ?? null;addOn=!!pin?.addOn;refreshWeight();
    });
    const anotherSet = ready && unfinished && unfinished.exerciseId !== exercise.id;
    const start = () => {
      if (anotherSet || view !== "station") return;
      if (chestWeightValue(weight) === null) { showStack(true); return; }
      const time = Date.now(), chosenUnit = unit;
      const selected = chestWeightValue(weight);
      update((draft, ex, slot) => {
        // Starting explicitly accepts the displayed weight for this set, including
        // a suggested pin from a previous set. Keep its physical row and basis.
        if (docked && (ex.target?.value !== selected || ex.target?.unit !== chosenUnit)) {
          if (pinRow != null) setChestPin(draft,ex,slot,pinRow,addOn,chosenUnit);
          setSessionTarget(draft,ex.id,slot.id,{target:{value:selected,unit:chosenUnit,basis:ex.target?.basis}});
        }
        startChestSet(draft,ex,slot,chosenUnit,time);
      });
    };
    const action = ready ? command("start-set", docked ? t("Start exercise","开始动作") : t("Start set", "开始本组"), start, docked ? "station-primary" : "")
      : primary("save-set", t("Save set", "保存本组"), () => update(saveChestSet));
    function validate() {
      action.disabled = ((!ready || !docked) && chestWeightValue(weight) === null) || (confirming && chestRepValue(reps) === null);
    }
    const selectedWeight = h("span", {}, plateLabel());
    const measured = docked ? command("target-weight",[h("small",{},actions.quick?t("Working load","本组重量"):t("Target weight","目标重量")), selectedWeight],
      () => showStack(true),"station-target") : metric(t("Selected weight", "选定重量"), selectedWeight);
    const targetMetric = docked && target && actions.setTargetReps ? repTargetButton(exercise,set,actions) : metric(t("Target", "目标"), targetText);
    const overview = h("div", {className: "station-workset"}, targetMetric, measured);
    if (!docked && exercise.target?.value != null) targetMetric.append(h("small", {}, exercise.target.value + " " + term(exercise.target.unit)));
    const close = command("close-stack", t("Back to machine", "返回器械"), () => showStack(false), "station-primary");
    const open = command("open-stack", "", () => showStack(true));
    const exact = numberInput(t("Weight", "重量"), weight, "data-station-weight", raw => editWeight(raw));
    const units = h("select", {"aria-label": t("Weight unit", "重量单位"), onChange(event) {
      const newUnit = event.currentTarget.value;
      if (newUnit === unit) return;
      unit = newUnit;
      if (pinRow != null) selectRow(pinRow, addOn);
      else editWeight(confirming ? weight : "");
    }}, ["kg", "lb"].map(value => h("option", {value, selected: value === unit}, term(value))));
    const rack = h("div", {className: "station-rack", role: "group", "aria-label": t("Weight stack", "配重片")});
    const list = h("details", {"data-plate-list": "", className:"station-plate-list"},
      h("summary", {}, t("Choose from list", "从列表选择")), rack);
    const profileIds = exercise.loadStepKg > 0 ? [...CHEST_STACK_IDS, "custom-step"] : CHEST_STACK_IDS;
    const setup = h("select", {"data-stack-profile": "", "aria-label": t("Chest press setup", "推胸机设置"),
      onChange: async event => {
        const id = event.currentTarget.value;
        station.inert = true;
        setup.disabled = true;
        try {
          await actions.selectChestStack(exercise.id, id, (latest,settings) => {
            if (!station.isConnected) return;
            session = latest;
            editor?.setProfile?.(latest,settings);
            exercise = session.snapshot.exercises.find(item => item.id === exercise.id);
            profile = chestStackProfile(session, exercise);
            rememberNotice.textContent="";
            const draft = actions.quick ? {weight:"",unit} : chestSetState(session, exercise, set, unit);
            weight = draft.weight;
            unit = draft.unit;
            pinRow = draft.pinRow ?? null;
            addOn = Boolean(draft.addOn);
            refreshWeight();
            list.open = profile.id !== "manual" && scene.classList.contains("gym-no-canvas");
          });
        } finally {
          station.inert = false;
          setup.disabled = !canChooseChestStack(session, exercise);
          setup.value = profile.id;
          if (station.isConnected && !setup.disabled) setup.focus({preventScroll:true});
        }
      }}, profileIds.map(id => h("option", {value: id}, chestStackName(id))));
    setup.value = profile.id;
    setup.disabled = !canChooseChestStack(session, exercise);
    const setupLabel = field(t("Machine setup", "器械设置"), setup);
    const fixedSetup = h("p", {className: "station-fitted-profile"}, chestStackName(profile.id));
    const description = h("p", {id:"chest-stack-description", className:"station-stack-description"});
    setup.setAttribute("aria-describedby", description.id);
    const hint = h("p", {className: "station-pin-hint"},
      t("Tap a plate to move the pin. Swipe to reach more plates.", "点按配重片移动插销，上下滑动查看更多重量。"));
    const addonLabel = h("span");
    const addon = h("input", {type:"checkbox", "data-stack-addon":"", onChange() { toggleAddOn(addon.checked); }});
    const fine = h("label", {className:"station-addon"}, addon, addonLabel);
    const guide = docked && h("div");
    const rememberNotice=h("small",{role:"status"});
    const remember=docked && command("remember-setup",actions.gymInventory ?
      t("Remember for this gym","为此健身房记住设置")+" · "+actions.gymInventory.name :
      t("Remember as device default","保存为设备默认设置"),async()=>{
        remember.disabled=true;
        const chosen=profile.id;
        try {
          await actions.rememberChestStack(exercise.id,chosen,actions.gymInventory?.id ?? null,(latest,settings)=>{
            session=latest;
            editor?.setProfile?.(latest,settings);
            rememberNotice.textContent=t("Saved for future starts","已保存，适用于未来的训练")+" · "+chestStackName(chosen);
          });
        } finally {remember.disabled=false;}
      });
    const exactOnly=docked && editor && command("separate-machine",t("Different machine · exact entry","其他器械 · 手动输入"),()=>{
      editWeight("");
      exact.focus();
    });
    const scope=h("small",{className:"muted"});
    const currentMarking=h("output",{"data-both-markings":""});
    const selector = h("section", {className: "station-weight-editor", hidden: true},
      !docked && h("div", {className: "station-sheet-heading"}, h("h2", {}, t("Select weight", "选择重量")), close),
      setupLabel, fixedSetup, docked && scope, description, !docked && hint, fine,currentMarking,exactOnly,
      h("div", {className: "station-load-control"}, field(t("Exact weight", "准确重量"), exact), field(t("Unit", "单位"), units)),
      docked && h("small",{},t("Record the marking on your machine, including a fitted add-on. Exact entry stores only the entered weight and unit.",
        "按器械标记记录重量，包括实际安装的附加配重。手动输入仅记录所填重量和单位。")),
      remember,rememberNotice,guide, !docked && list);
    const zoomRack = h("div", {className:"zoom-rack", role:"group", "aria-label":t("Weight plates","配重片")});
    const setupTitle = t("Machine setup / exact weight","器械设置 / 准确重量");
    const setupButton = command("weight-settings", setupTitle, () => {
      selector.hidden = false;
      const dialog = stationDialog(setupButton,setupTitle,selector);
      dialog.addEventListener("close", () => {selector.hidden = true;}, {once:true});
    });
    const zoom = docked && h("dialog", {className:"plate-dialog", "aria-label":t("Select weight","选择重量"),
      onCancel(event) {
        event.preventDefault();
        showStack(false);
      }},
      h("div", {className:"station-sheet-heading"}, h("h2", {},t("Select weight","选择重量")), close),
      zoomRack, setupButton);
    if (zoom) station.append(zoom);
    let rowsKey;
    function updateZoomRack() {
      if (!docked) return;
      zoomRack.hidden = !weights.length;
      const key = [profile.id,unit,...weights].join("/");
      if (rowsKey !== key) {
        rowsKey = key;
        zoomRack.replaceChildren(...weights.map((value,i) => {
          const paired = profile.kg?.length && profile.lb?.length;
          const engraving = (amount, engravingUnit) => h("span",{className:"plate-marking"},amount," ",h("small",{},term(engravingUnit)));
          return h("button",{type:"button",className:"zoom-plate","data-zoom-weight":value,
            "aria-label": paired ? profile.lb[i] + " " + term("lb") + " / " + profile.kg[i] + " " + term("kg") : value + " " + term(unit),
            onClick:() => pin(value)},
            paired ? engraving(profile.lb[i],"lb") : h("span"), h("i",{className:"pin-hole","aria-hidden":"true"}),
            engraving(paired ? profile.kg[i] : value,paired ? "kg" : unit));
        }));
      }
      Array.from(zoomRack.children).forEach((button,i) => button.setAttribute("aria-pressed",String(i === selectedRow())));
    }

    function showStack(visible) {
      if (!ready || actions.quick && result) return;
      if (docked) {
        if (visible && !zoom.open) {
          view = "stack";
          station.dataset.view = view;
          zoom.showModal();
          const selected = zoomRack.querySelector('[aria-pressed="true"]');
          selected?.scrollIntoView({block:"center"});
          if (profile.id === "manual") setupButton.click();
        } else if (!visible && zoom.open) {
          // A native close event is queued. The next activation can arrive first.
          view = "station";
          station.dataset.view = view;
          zoom.close();
        }
        return;
      }
      view = visible ? "stack" : "station";
      station.dataset.view = view;
      selector.hidden = !visible;
      overview.hidden = visible;
      tools.hidden = visible;
      sessionControls.hidden = visible;
      if (rest) rest.hidden = visible;
      markers.hidden = visible;
      list.open = visible && profile.id !== "manual" && scene.classList.contains("gym-no-canvas");
      scene.updateScene(sceneState());
      if (!visible) (action.disabled ? open : action).focus({preventScroll:true});
      else close.focus({preventScroll:true});
    }
    function refreshWeight() {
      const numeric = chestWeightValue(weight);
      weights = chestStackWeights(profile, unit, numeric);
      units.value = unit;
      if (exact.value !== weight) exact.value = weight;
      addon.checked = addOn;
      addon.disabled = pinRow == null;
      fine.hidden = !profile.addOn;
      if (profile.addOn) addonLabel.textContent = t("Add-on weight", "附加配重") + " (+" + profile.addOn[unit] + " " + term(unit) + ")";
      open.textContent = profile.id === "manual" ? t("Enter weight", "输入重量") : t("Move pin", "调整插销");
      setupLabel.hidden = !canChooseChestStack(session, exercise) || !!editor?.hasEntry?.();
      fixedSetup.hidden = !setupLabel.hidden;
      fixedSetup.textContent = chestStackName(profile.id);
      if (remember) remember.hidden=profile.id==="custom-step";
      if (exactOnly) exactOnly.hidden=!results.length || profile.id==="manual";
      scope.textContent=results.length ? t("Earlier pins keep this setup. Use exact entry on a different machine. Its model will stay unknown.",
        "之前的插销记录保留此设置。更换器械时请手动输入，新器械型号将保持未知。") :
        t("For this exercise only. Remember separately for future workouts.","仅用于本次动作。可另行保存为未来训练的设置。");
      currentMarking.textContent=pinRow!=null ? ["lb","kg"].map(key=>
        Number((profile[key][pinRow]+(addOn ? profile.addOn[key] : 0)).toFixed(2))+" "+term(key)).join(" / ") : "";
      description.textContent = chestStackDescription(profile.id);
      if (guide && guide.dataset.profile !== profile.id) {
        const content = chestSetupGuide(profile.id);
        guide.replaceChildren(...(content ? [content] : []));
        guide.dataset.profile = profile.id;
        guide.hidden = !content;
      }
      list.hidden = hint.hidden = profile.id === "manual";
      selectedWeight.textContent = plateLabel();
      fillList();
      updateZoomRack();
      validate();
      scene.updateScene(sceneState());
    }
    function editWeight(raw) {
      weight = raw;
      pinRow = null;
      addOn = false;
      const chosenUnit = unit;
      if (editor) {
        editor.chooseWeight?.(weight,chosenUnit);
        refreshWeight();
        return;
      }
      actions.update(draft => {
        if (!setChestWeight(draft,exercise,set,raw,chosenUnit) || !docked || !ready) return;
        const value = chestWeightValue(raw);
        if (!raw.trim() || value != null) setSessionTarget(draft,exercise.id,set.id,
          {target:value == null ? null : {value,unit:chosenUnit,basis:exercise.target?.basis}});
      }, {refresh:false});
      refreshWeight();
    }
    function selectRow(index, useAddOn) {
      if (profile.id === "custom-step") { editWeight(String(weights[index])); return; }
      const row = profile[unit]?.[index];
      if (row == null) return;
      pinRow = index;
      addOn = Boolean(useAddOn && profile.addOn);
      weight = String(pinValue(profile,index,addOn,unit));
      const chosenUnit = unit, withAddOn = addOn;
      if (editor) {
        editor.chooseWeight?.(weight,chosenUnit,index,withAddOn);
        refreshWeight();
        return;
      }
      const chosenWeight = chestWeightValue(weight);
      actions.update(draft => {
        if (setChestPin(draft,exercise,set,index,withAddOn,chosenUnit) && docked && ready)
          setSessionTarget(draft,exercise.id,set.id,{target:{value:chosenWeight,unit:chosenUnit,basis:exercise.target?.basis}});
      }, {refresh:false});
      refreshWeight();
    }
    function toggleAddOn(on) {
      if (view === "stack" && profile.addOn && pinRow != null) selectRow(pinRow, on);
    }
    function pin(value) {
      if (view !== "stack" || !weights.includes(value)) return;
      selectRow(weights.indexOf(value), addOn);
      navigator.vibrate?.(12);
      if (!docked) showStack(false);
    }
    function fillList() {
      rack.replaceChildren(...weights.map((value, i) => h("button", {type:"button", "data-pin-weight": value,
        "aria-pressed":String(i === selectedRow()), onClick: () => pin(value)}, value + " " + term(unit))));
    }
    if (ready) {
      refreshWeight();
      list.addEventListener("toggle", () => {
        const selected = rack.querySelector('[aria-pressed="true"]');
        if (list.open && selected) rack.scrollTop = selected.offsetTop - rack.clientHeight / 2;
      });
      if (anotherSet) {
        console.append(primary("resume-set", t("Resume unfinished chest press set", "继续尚未完成的推胸组"),
          () => actions.update(draft => { draft.cursor = {view:"exercise", exerciseId:unfinished.exerciseId, setIndex:unfinished.setIndex}; })));
      } else {
        anchor("stack", open);
        const machine = docked ? previewExerciseButton("chest-press", {"data-action":"preview"}) : action;
        anchor("machine", machine);
        scene.addEventListener("gym-machine", () => { if (docked) machine.click(); else { primeTimerAudio(); start(); } });
        scene.addEventListener("gym-stack", () => showStack(true));
        scene.addEventListener("gym-addon", () => toggleAddOn(!addOn));
        scene.addEventListener("gym-plate", event => pin(weights[event.detail?.index]));
        if (editor) {
          if (result) { open.hidden=true;measured.disabled=true;targetMetric.disabled=true; }
          if (!result) console.append(overview);
          console.append(editor.root);
        }
        else if (docked) console.append(overview, action);
        else console.append(overview, selector);
      }
    } else {
      const repInput = numberInput(t("Reps completed", "实际次数"), reps, "data-station-reps", raw => {
        reps = raw;
        actions.update(draft => setChestReps(draft, exercise, set, raw), {refresh:false});
        validate();
      }, true);
      console.append(h("div", {className: "station-confirm"},
        h("h2", {}, state.interrupted?t("Stopped early","提前结束"):t("Log this set", "记录本组")),
        state.uncertain && h("p",{"data-uncertain":""},t("Elapsed time is uncertain. Enter measurements manually.","用时不确定。请手动输入测量结果。")),
        h("div", {className: "station-result-fields"}, field(t("Reps completed", "实际次数"), repInput),
          field(t("Weight used", "实际重量"), exact), field(t("Unit", "单位"), units)), action));
    }
    validate();
  } else if (active) {
    const finish = () => {
      const time = Date.now();
      update((draft, ex, slot) => finishChestSet(draft, ex, slot, time,actions.entrySettings));
    };
    const button = primary("finish-set", t("Finish set", "结束本组"), finish);
    if (docked) options.append(command("interrupt",t("Stop early","提前结束"),()=>{
      const now=Date.now();
      update((draft,ex,slot)=>finishChestSet(draft,ex,slot,now,{autoRest:actions.entrySettings?.autoRest,interrupted:true}));
    }));
    scene.addEventListener("gym-machine", () => { primeTimerAudio(); finish(); });
    console.append(h("div", {className:"station-workset"},
      metric(t("Target", "目标"), targetText), metric(t("Working weight", "训练重量"), plateLabel())), button);
  } else {
    const partial = result?.status !== "skipped" && (result?.load?.value == null || result?.reps == null);
    const caption = result?.status === "skipped" ? t("Set skipped", "本组已跳过")
      : partial ? t("Partial set", "本组记录不完整") : result?.status === "modified" ? t("Modified set saved", "已保存调整后的本组") : t("Set saved", "本组已保存");
    console.append(h("div", {className: "station-result"}, h("span", {className:"station-kicker"}, caption),
      !partial && result?.status !== "skipped" && h("strong", {},
        t(`${result.load.value} ${result.load.unit} × ${result.reps} reps`, `${result.load.value} ${term(result.load.unit)} × ${result.reps} 次`))));
    if (nextIndex >= 0) console.append(primary("next-set", t("Next set", "下一组"),
      () => actions.update(draft => { draft.cursor.setIndex = nextIndex; })));
    else console.append(primary("next-exercise", actions.nextExercise ? t("Next exercise", "下一个动作") :
      t("Review workout", "核对训练记录"), actions.nextExercise || actions.finish));
  }
  return station;
}
