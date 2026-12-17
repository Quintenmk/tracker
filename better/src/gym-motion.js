import { reviewedScene } from "./motion-review.js";
import {GYM_STATIONS} from "./gym-layout.js";

// These are illustrative setup poses. Their displacement never represents a
// measured rep, distance, weight, duration or exercise result.
const assignments = new Map();
const stationsByExercise = new Map(GYM_STATIONS.flatMap(s=>s.exerciseIds.map(id=>[id,s.id])));
function profile(ids, family, framing, adjust, start, finish) {
  const motion = Object.freeze({family, framing:Object.freeze(framing), adjust, start, finish,
    reduced:"Show the selected position immediately and keep the camera still."});
  for (const id of ids.split(" ")) {
    if (assignments.has(id)) throw new Error("Duplicate gym motion for " + id);
    assignments.set(id, motion);
  }
  return motion;
}

profile("chest-press", "press", [0,.9,.03], "Frame the selected weight row and add-on.", "Pivot the independent chest press arms.", "Seat the selected plates and return the arms.");
profile("incline-machine machine-shoulder", "press", [0,1.22,0], "Frame the press handles and seat angle.", "Lift the arms together about their pivots.", "Ease the arms onto the stops.");
profile("pec-fly", "fly", [0,1.35,.1], "Frame both handgrips.", "Bring the arms inward.", "Open the arms to their start position.");
profile("rear-delt", "reverse-fly", [0,1.35,.1], "Frame the forward grip position.", "Open the arms outward.", "Bring the arms back together.");
profile("pushdown triceps-extension face-pull straight-arm-pulldown cable-crunch", "high-cable", [0,1.25,0], "Set the high cable outlet.", "Tension the attachment below the pulley.", "Return the handle toward the outlet.");
profile("cable-curl single-cable-lateral cable-kickback", "low-cable", [0,.65,.1], "Set the low cable outlet.", "Lift the single attachment from the low pulley.", "Release cable tension.");
profile("pec-cable cable-rear-delt", "dual-cable", [0,1.17,.1], "Frame both pulleys at chest height.", "Bring the two cable ends under tension.", "Return both handles.");
profile("lat-pulldown", "pulldown", [0,1.44,.15], "Frame the wide bar.", "Draw the linked bar down.", "Let the bar rise.");
profile("seated-row single-cable-row", "low-row", [0,.6,.1], "Frame the low cable outlet.", "Draw the handle along the bench.", "Return it toward the footplate.");
profile("preacher-curl", "curl-lever", [0,.95,-.1], "Frame the elbow pad and handles.", "Rotate the handles around the elbow pivot.", "Settle the curl levers.");
profile("t-bar-row", "landmine", [0,.57,.15], "Frame the loaded end of the bar.", "Lift the end about the floor pivot.", "Lower the working end.");
profile("dead-hang flexed-hang scapular negatives strict chin-up hanging-knee fitness-pull-ups", "bar-grip", [0,2.1,0], "Frame the fixed overhead bar.", "Light the hand contact points.", "Clear the grip cue.");
profile("neutral-pull-up", "neutral-grip", [0,2.1,0], "Frame the parallel grips.", "Light the two parallel hand contact points.", "Clear the grip cue.");
profile("band-assisted", "hanging-band", [-.35,1.65,.14], "Frame the band loop on the bar.", "Stretch the hanging loop.", "Let it return to its resting length.");
profile("pull-up-assistance", "assistance", [0,1.2,.1], "Frame the moving knee support.", "Lower the knee pad on its support.", "Raise the assistance platform.");
profile("dip", "dip-grip", [0,1.1,.1], "Frame the two fixed rails.", "Light the handholds.", "Clear the handhold cue.");
profile("lateral-raise db-curl hammer-curl shrug walking-lunge reverse-lunge db-calf", "rack-pair", [0,.85,.05], "Frame a pair of bells.", "Lift the pair clear of its cradles.", "Return it to the rack.");
profile("goblet-squat single-leg-rdl overhead-triceps", "rack-single", [0,.85,.05], "Frame one bell.", "Lift one bell from its cradle.", "Return the bell.");
profile("incline-press chest-row", "incline-pair", [0,.8,0], "Frame the inclined bench and two dumbbells.", "Bring the pair into position.", "Lower the pair.");
profile("shoulder-press arnold-press", "upright-pair", [0,.86,0], "Frame the upright backrest.", "Raise the pair beside the seat.", "Lower the pair.");
profile("db-bench db-fly", "flat-pair", [0,.68,0], "Frame a flat bench.", "Raise the dumbbells beside the bench.", "Lower the pair.");
profile("split-squat", "bench-lunge", [0,.6,.4], "Frame the bench edge and dumbbells.", "Raise the pair beside the bench.", "Lower the pair.");
profile("row concentration-curl", "bench-single", [0,.70,.2], "Frame one dumbbell beside the bench.", "Raise that bell beside the pad.", "Lower it.");
profile("incline-push-up decline-push-up sit-to-stand", "bench-contact", [0,.5,.18], "Frame the bench contact surface.", "Light the edge of the pad.", "Clear the pad cue.");
profile("flat-bench close-grip-bench", "bench-bar", [0,.9,-.14], "Frame the uprights and bar.", "Clear the bar from the hooks.", "Return it to the hooks.");
profile("incline-barbell", "incline-bar", [0,.95,-.14], "Frame the incline bench and bar.", "Clear the bar from the hooks.", "Return it to the hooks.");
profile("lying-triceps ez-curl", "ez-bar", [0,.6,.16], "Frame the bent grips.", "Lift the EZ bar.", "Set it down.");
profile("hip-thrust", "hip-bar", [0,.5,.52], "Frame the bench edge and bar.", "Lift the bar in front of the bench.", "Lower the bar.");
profile("back-squat front-squat standing-press", "rack-bar", [0,1.3,.25], "Frame the loaded rack bar.", "Lift the bar off the J-hooks.", "Return it to the hooks.");
profile("inverted-row", "fixed-rack-bar", [0,.95,.48], "Frame the fixed bar across the rack.", "Light the two grip positions.", "Clear the grip cue.");
profile("rdl barbell-row deadlift sumo-deadlift", "platform-bar", [0,.44,.25], "Frame the straight bar.", "Lift it off the platform.", "Return it to the floor.");
profile("trap-bar-deadlift", "trap-bar", [0,.38,-.4], "Frame the hex bar.", "Lift the frame by both handles.", "Set the frame down.");
profile("leg-press", "sled", [0,.85,-.2], "Frame the carriage on the rails.", "Raise the sled along the rails.", "Lower it to the stops.");
profile("leg-extension leg-curl seated-leg-curl prone-leg-curl", "leg-roller", [0,.57,.37], "Frame the working leg roller.", "Swing it about the machine’s knee pivot.", "Return the roller.");
profile("calf-raise", "standing-calf", [0,1.15,.12], "Frame the standing yoke and step.", "Raise the shoulder pads with the lever.", "Return the yoke to rest.");
profile("seated-calf", "seated-calf", [0,.76,.14], "Frame the seated thigh pads.", "Raise the pad lever.", "Lower it to the catch.");
profile("hip-abduction", "hip-pads", [0,.56,.25], "Frame the paired outer pads.", "Open the knee pads.", "Close the pads.");
profile("hip-thrust-machine", "hip-lever", [0,.65,.18], "Frame the floating pad.", "Lift the padded lever.", "Return the lever to its catch.");
profile("box", "box-surface", [0,.6,0], "Frame the landing surface.", "Light the edge of the box.", "Clear the landing cue.");
profile("step-up", "box-dumbbell", [.23,.52,.2], "Frame the dumbbell and step.", "Raise the bell beside the box.", "Set it down.");
profile("push-up glute-bridge crunch knee-push-up bodyweight-squat bodyweight-calf front-plank", "mat-surface", [0,.20,0], "Frame the exercise mat.", "Light the working surface.", "Clear the surface cue.");
profile("db-floor-press", "floor-pair", [0,.28,.14], "Frame two dumbbells.", "Raise both dumbbells above the mat.", "Lower the pair.");
profile("band-pull-apart", "floor-band", [0,.48,.12], "Frame the band.", "Extend the band between its endpoints.", "Relax the band.");
profile("ab-wheel", "ab-wheel", [-.4,.22,.07], "Frame the wheel and handles.", "Roll the wheel forward.", "Return the wheel.");
profile("treadmill-warm-up treadmill-400m treadmill-3x400m treadmill-4x400m 1000m-run treadmill-easy-20 treadmill-walk treadmill-cool-down treadmill-run fitness-1000m", "belt", [0,.9,-.42], "Frame the deck and console.", "Move the belt markings.", "Let the belt settle.");
profile("stationary-bike outdoor-cycling", "crank", [0,.65,0], "Frame the crank and pedals.", "Turn the crank into riding position.", "Let the crank settle.");
profile("elliptical", "stride", [0,.72,0], "Frame the linked pedals and handles.", "Move opposite pedals through a short stride.", "Return the handles and pedals.");
profile("indoor-rowing", "slide", [0,.50,0], "Frame the rail and handle.", "Slide the seat and draw the handle.", "Return the handle and seat.");
profile("stair-climb", "steps", [0,.8,0], "Frame the stair loop.", "Advance the treads.", "Settle the treads.");
const lane = profile("track-3x400m track-4x400m outdoor-easy-20 track-run outdoor-run fitness-50m", "start-line", [0,.25,.4], "Frame the start line.", "Illuminate the start line.", "Clear the start signal.");
profile("fitness-long-jump", "takeoff-line", [0,.24,.5], "Frame the takeoff line.", "Illuminate the takeoff strip.", "Clear the cue without placing a landing marker.");
const neutral = Object.freeze({family:"neutral",framing:null,adjust:"Use the assigned station.", start:"Highlight the station.",finish:"Clear the highlight.",reduced:"Static station highlight."});

// Equipment families also select the physical implement and frame its controls.
// Their existence alone grants no permission to play a movement.
export function stationPresentation(options,stationId) {
  const scene=reviewedScene({...options,stationId});
  return {scene, motion:scene.view==="station" && stationId && scene.exerciseId ?
    motionForExercise(scene.exerciseId,stationId) : null};
}

export function motionForExercise(exerciseId, stationId) {
  if ((exerciseId === "fitness-1000m" || exerciseId === "1000m-run") && stationId === "track") return lane;
  if (stationId && stationsByExercise.get(exerciseId)!==stationId) return neutral;
  return assignments.get(exerciseId) ?? neutral;
}
