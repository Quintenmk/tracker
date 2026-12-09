import { h } from "./dom.js";
import { t } from "./i18n.js";
import { term } from "./terms.js";
import { exerciseCatalog } from "./programs.js";
import { GYM_ROOMS, stationForExercise } from "./gym-layout.js";
import { renderEquipmentControl } from "./equipment-control.js";
import { stationReferenceControls } from "./station-references.js";

const label = item => t(item.name, item.zh);
const nameOf = item => item.id.startsWith("custom-") ? item.name : term(item.name);

export function renderGymGuide(state, location, navigate, preview, adjust) {
  const room = GYM_ROOMS.find(item => item.id === location.roomId) ?? GYM_ROOMS[0];
  const station = room.stations.find(item => item.id === location.stationId);
  const catalog = exerciseCatalog(state);
  const stations = new Map(catalog.map(item => [item.id, stationForExercise(item)]));
  const goTo = (place, exerciseId) => navigate({roomId: place.room, stationId: place.id, exerciseId});
  const rooms = h("select", {"aria-label": t("Gym area", "训练区域"), "data-gym-rooms": "",
    onChange: event => navigate({roomId: event.target.value, stationId: null})},
    GYM_ROOMS.map(item => h("option", {value: item.id, selected: item === room}, label(item))));
  const list = h("div", {className: "gym-guide-results"});
  const search = h("input", {type: "search", placeholder: t("Search all exercises", "搜索所有动作"),
    "aria-label": t("Search all exercises", "搜索所有动作"), autocomplete: "off", onInput: updateList});
  function choice(place, title, detail, exerciseId) {
    return h("button", {type: "button", className: "gym-destination", "data-destination": place.id,
      onClick: () => goTo(place, exerciseId)}, h("span", {}, title), detail && h("small", {}, detail));
  }
  function updateList() {
    const normalize = value => value.toLocaleLowerCase().replace(/×/g, "x").replace(/[\s-]/g, "");
    const query = normalize(search.value);
    if (!query) {
      list.replaceChildren(...room.stations.map(place => choice(place, label(place))));
      return;
    }
    const matches = catalog.filter(item => [nameOf(item), item.name, ...(item.keywords ?? [])]
      .some(name => normalize(name).includes(query)));
    list.replaceChildren(...matches.map(item => {
      const place = stations.get(item.id);
      return choice(place, nameOf(item), label(place), item.id);
    }));
    if (!matches.length) list.append(h("p", {role: "status"}, t("No matching exercises", "未找到匹配的动作")));
  }
  updateList();
  const exercises = station ? catalog.filter(item => stations.get(item.id).id === station.id) : [];
  const picker = h("select", {"data-preview-exercise":"", "aria-label":t("Exercise to preview", "预览动作"),
    onChange:event => goTo(station, event.currentTarget.value)},
    exercises.map(item => h("option", {value:item.id, selected:item.id === location.exerciseId}, nameOf(item))));
  return h("section", {className: "floor-panel gym-guide", "aria-label": t("Explore gym", "探索训练场")},
    h("div", {className: "gym-guide-location"},
      h("span", {className: "floor-session"}, station ? label(room) : t("Gym floor", "训练场")),
      h("label", {className: "gym-room-picker"}, h("span", {"aria-hidden": "true"}, t("Change area", "切换区域")), rooms)),
    h("h1", {tabIndex: -1, "data-place-title": ""}, label(station ?? room)),
    station ? h("div", {className: "gym-place-actions"},
      h("button", {type: "button", "data-room-overview": "", onClick: () => navigate({roomId: room.id, stationId: null})},
        t("View whole area", "查看整个区域")),
      exercises.length > 1 && picker,
      exercises.length > 0 && stationReferenceControls(picker.value,{}),
      exercises.length > 0 && h("button", {type:"button", "data-preview-motion":"",
        onClick:() => preview(picker.value, true)}, t("Preview movement", "预览动作示范")),
      exercises.length > 0 && renderEquipmentControl({stationId:station.id, exerciseId:picker.value,
        unit:state.settings.loadUnit, selection:location.selection, onChange:selection => adjust(picker.value, selection)})) :
      h("p", {className: "gym-guide-hint"}, t("Tap a station to look closer.", "点按器械可近距离查看。")),
    h("details", {className: "gym-directory"}, h("summary", {}, t("Find a station", "查找训练站")),
      search, list));
}
