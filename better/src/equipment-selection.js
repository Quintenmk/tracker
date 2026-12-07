import { equipmentLoad, equipmentProfile } from "./equipment-profiles.js";

const dimensions = {
  stack:["row","addOnIndex","value"], dumbbells:["row","value"],
  plates:["value","plates"], barbell:["value","bar","plates"],
  manual:["value"], level:["level"], height:["heightCm"],
  treadmill:["speedKmh","inclinePct"], bodyweight:[], venue:[]
};
const nonnegative = n => Number.isFinite(n) && n >= 0;
const rounded = n => Number(n.toFixed(5));

export function supportsSecondStack(profile, exerciseId) {
  return profile?.stacks === 2 && ["pec-cable", "cable-rear-delt"].includes(exerciseId);
}

export function isDualCableSetup(exerciseId, selection) {
  return supportsSecondStack(equipmentProfile("cable",exerciseId,selection?.profileId),exerciseId);
}

// Keep each independent pin at its actual position when reading the other
// column of the printed decal. A missing pin stays missing.
export function switchPinUnit(profile, selection, unit) {
  if (!["kg","lb"].includes(unit) || !profile?.[unit]?.length) return null;
  const next = {...selection, unit};
  if (selection.row != null) {
    next.value = equipmentLoad(profile,unit,selection.row,selection.addOnIndex ?? 0);
    if (next.value == null) return null;
  }
  if (selection.secondStack) {
    const row = selection.secondStack.row;
    const value = equipmentLoad(profile,unit,row);
    if (value == null) return null;
    next.secondStack = {row,value};
  }
  return next;
}

export function setEquipmentPin(profile, exerciseId, selection, row, stack = 1, trim = 0) {
  if (!["dumbbells","stack"].includes(profile?.kind) ||
      !(stack === 1 || stack === 2 && supportsSecondStack(profile,exerciseId))) return null;
  if (stack === 2 && trim !== 0) return null;
  const next = {...selection};
  if (stack === 2) delete next.secondStack;
  else {
    delete next.row;
    delete next.value;
    delete next.addOnIndex;
  }
  if (row === null) return next;
  const value = equipmentLoad(profile,selection.unit,row,trim);
  if (value === null) return null;
  if (stack === 2) next.secondStack = {row,value};
  else {
    next.row = row;
    next.value = value;
    if (trim) next.addOnIndex = trim;
  }
  return next;
}

export function plateLoad(selection, kind) {
  if (!selection.plates || (kind === "barbell" && selection.bar == null)) return undefined;
  const added = selection.plates.reduce((sum, p) => sum + p.value * p.count, 0);
  return rounded((kind === "barbell" ? selection.bar : 0) + added);
}

export function validEquipmentSelection(stationId, exerciseId, selection) {
  if (!selection || typeof selection !== "object" || Array.isArray(selection)) return false;
  const profile = equipmentProfile(stationId, exerciseId, selection.profileId);
  if (!profile || !["kg","lb"].includes(selection.unit)) return false;
  const allowed = [...dimensions[profile.kind], ...(profile.heightsCm ? ["heightCm"] : []),
    ...(supportsSecondStack(profile,exerciseId) ? ["secondStack"] : [])];
  if (Object.keys(selection).some(key => !["unit","profileId",...allowed].includes(key))) return false;
  const {row, addOnIndex, value, plates, bar, level, heightCm, speedKmh, inclinePct} = selection;
  if (Object.hasOwn(selection,"secondStack")) {
    const second = selection.secondStack;
    if (!second || typeof second !== "object" || Array.isArray(second) || !Number.isInteger(second.row) ||
        !nonnegative(second.value) || Object.keys(second).some(k => k !== "row" && k !== "value") ||
        equipmentLoad(profile,selection.unit,second.row) !== second.value) return false;
  }
  if (value !== undefined && !nonnegative(value)) return false;
  if (row !== undefined || addOnIndex !== undefined || (value !== undefined && ["stack","dumbbells"].includes(profile.kind))) {
    if (!Number.isInteger(row) || row < 0 || !Number.isInteger(addOnIndex ?? 0)) return false;
    const label = equipmentLoad(profile, selection.unit, row, addOnIndex ?? 0);
    if (label == null || value !== label) return false;
  }
  if (bar !== undefined && !nonnegative(bar)) return false;
  if (plates !== undefined) {
    if (!Array.isArray(plates) || !plates.every(p => p && Object.keys(p).every(k => k === "count" || k === "value") &&
        Number.isFinite(p.value) && p.value > 0 && Number.isSafeInteger(p.count) && p.count > 0) ||
        new Set(plates.map(p => p.value)).size !== plates.length) return false;
    if (value !== plateLoad(selection, profile.kind)) return false;
  }
  if (bar !== undefined && plates === undefined) return false;
  if (level !== undefined && !profile.levels?.includes(level)) return false;
  if (heightCm !== undefined && !profile.heightsCm?.includes(heightCm)) return false;
  return (speedKmh === undefined || nonnegative(speedKmh)) &&
    (inclinePct === undefined || Number.isFinite(inclinePct));
}

export function equipmentMeasurement(stationId, exerciseId, selection) {
  if (!validEquipmentSelection(stationId, exerciseId, selection)) return null;
  const profile = equipmentProfile(stationId, exerciseId, selection.profileId);
  return {model:profile.model, kind:profile.kind, basis:profile.basis, ...structuredClone(selection),
    ...(supportsSecondStack(profile,exerciseId) ? {supportsSecondStack:true} : {})};
}

export function equipmentSceneSetup(stationId, exerciseId, selection) {
  const measured = equipmentMeasurement(stationId, exerciseId, selection);
  if (!measured) return null;
  const profile = equipmentProfile(stationId, exerciseId, measured.profileId);
  const kind = {stack:stationId === "assisted-pull-up" ? "assistance" : "selector",
    plates:"plate", dumbbells:"dumbbell", level:"cardio", treadmill:"cardio"}[measured.kind] ?? measured.kind;
  return {...measured, kind, rows:profile[measured.unit] ?? [], rowIndex:measured.row ?? null,
    secondRowIndex:measured.secondStack?.row ?? null, secondValue:measured.secondStack?.value ?? null,
    pairedRows:profile[measured.unit === "kg" ? "lb" : "kg"] ?? [],
    trimIndex:measured.addOnIndex ?? 0, trimCount:profile.addOns?.length ?? 0};
}
