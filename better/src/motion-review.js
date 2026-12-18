// Review input: outputs/council/animation.md. Keep stable exercise IDs, never sheet numbers.
export const motionReviewVersion = 2;
export const motionReviews = Object.freeze([
  ["arnold-press", "adjustable-bench", "B"],
  ["chest-row", "adjustable-bench", "B"],
  ["concentration-curl", "adjustable-bench", "B"],
  ["db-bench", "adjustable-bench", "C"],
  ["db-fly", "adjustable-bench", "C"],
  ["decline-push-up", "adjustable-bench", "A"],
  ["incline-press", "adjustable-bench", "B"],
  ["incline-push-up", "adjustable-bench", "A"],
  ["row", "adjustable-bench", "B"],
  ["shoulder-press", "adjustable-bench", "C"],
  ["sit-to-stand", "adjustable-bench", "B"],
  ["split-squat", "adjustable-bench", "A"],
  ["pull-up-assistance", "assisted-pull-up", "A"],
  ["close-grip-bench", "barbell-bench", "A"],
  ["flat-bench", "barbell-bench", "A"],
  ["hip-thrust", "barbell-bench", "A"],
  ["incline-barbell", "barbell-bench", "A"],
  ["lying-triceps", "barbell-bench", "B"],
  ["stationary-bike", "bike", "A"],
  ["box", "box", "A"],
  ["step-up", "box", "A"],
  ["cable-crunch", "cable", "A"],
  ["cable-curl", "cable", "A"],
  ["cable-kickback", "cable", "A"],
  ["cable-rear-delt", "cable", "B"],
  ["face-pull", "cable", "A"],
  ["pec-cable", "cable", "B"],
  ["pushdown", "cable", "A"],
  ["single-cable-lateral", "cable", "B"],
  ["straight-arm-pulldown", "cable", "A"],
  ["triceps-extension", "cable", "B"],
  ["calf-raise", "calf-machine", "A"],
  ["seated-calf", "calf-machine", "A"],
  ["chest-press", "chest-press", "C"],
  ["dip", "dip-bars", "B"],
  ["db-calf", "dumbbells", "B"],
  ["db-curl", "dumbbells", "B"],
  ["goblet-squat", "dumbbells", "C"],
  ["hammer-curl", "dumbbells", "A"],
  ["lateral-raise", "dumbbells", "B"],
  ["overhead-triceps", "dumbbells", "B"],
  ["reverse-lunge", "dumbbells", "A"],
  ["shrug", "dumbbells", "A"],
  ["single-leg-rdl", "dumbbells", "A"],
  ["walking-lunge", "dumbbells", "A"],
  ["elliptical", "elliptical", "A"],
  ["hip-abduction", "hip-abduction", "B"],
  ["hip-thrust-machine", "hip-thrust-machine", "A"],
  ["incline-machine", "incline-press-machine", "A"],
  ["fitness-long-jump", "jump-lane", "A"],
  ["lat-pulldown", "lat-pulldown", "A"],
  ["leg-curl", "leg-curl", "A"],
  ["seated-leg-curl", "leg-curl", "A"],
  ["leg-extension", "leg-extension", "A"],
  ["leg-press", "leg-press", "A"],
  ["barbell-row", "lifting-platform", "A"],
  ["deadlift", "lifting-platform", "B"],
  ["ez-curl", "lifting-platform", "A"],
  ["rdl", "lifting-platform", "A"],
  ["sumo-deadlift", "lifting-platform", "B"],
  ["trap-bar-deadlift", "lifting-platform", "A"],
  ["prone-leg-curl", "lying-leg-curl", "A"],
  ["ab-wheel", "mat", "A"],
  ["band-pull-apart", "mat", "B"],
  ["bodyweight-calf", "mat", "B"],
  ["bodyweight-squat", "mat", "B"],
  ["crunch", "mat", "A"],
  ["db-floor-press", "mat", "B"],
  ["front-plank", "mat", "A"],
  ["glute-bridge", "mat", "A"],
  ["knee-push-up", "mat", "A"],
  ["push-up", "mat", "B"],
  ["outdoor-cycling", "outdoor-bike", "A"],
  ["pec-fly", "pec-deck", "A"],
  ["rear-delt", "pec-deck", "A"],
  ["preacher-curl", "preacher-curl", "A"],
  ["band-assisted", "pull-up-bar", "A"],
  ["chin-up", "pull-up-bar", "B"],
  ["dead-hang", "pull-up-bar", "C"],
  ["fitness-pull-ups", "pull-up-bar", "B"],
  ["flexed-hang", "pull-up-bar", "B"],
  ["hanging-knee", "pull-up-bar", "C"],
  ["negatives", "pull-up-bar", "A"],
  ["neutral-pull-up", "pull-up-bar", "B"],
  ["scapular", "pull-up-bar", "A"],
  ["strict", "pull-up-bar", "B"],
  ["indoor-rowing", "rower", "A"],
  ["seated-row", "seated-row", "A"],
  ["single-cable-row", "seated-row", "A"],
  ["machine-shoulder", "shoulder-press-machine", "A"],
  ["back-squat", "squat-rack", "B"],
  ["front-squat", "squat-rack", "B"],
  ["inverted-row", "squat-rack", "A"],
  ["standing-press", "squat-rack", "B"],
  ["stair-climb", "stair-climber", "A"],
  ["t-bar-row", "t-bar-row", "A"],
  ["fitness-50m", "track", "B"],
  ["outdoor-easy-20", "track", "B"],
  ["outdoor-run", "track", "B"],
  ["track-3x400m", "track", "B"],
  ["track-4x400m", "track", "B"],
  ["track-run", "track", "B"],
  ["1000m-run", "treadmill", "A"],
  ["fitness-1000m", "treadmill", "A"],
  ["treadmill-3x400m", "treadmill", "A"],
  ["treadmill-400m", "treadmill", "A"],
  ["treadmill-4x400m", "treadmill", "A"],
  ["treadmill-cool-down", "treadmill", "A"],
  ["treadmill-easy-20", "treadmill", "A"],
  ["treadmill-run", "treadmill", "A"],
  ["treadmill-walk", "treadmill", "A"],
  ["treadmill-warm-up", "treadmill", "A"],
].map(([exerciseId,stationId,grade])=>Object.freeze({exerciseId,stationId,grade})));

const reviews = new Map(motionReviews.map(review=>[review.exerciseId,review]));
const textOnly = Object.freeze({cue:false, still:false, moving:false});
const examples = new Map();
// Permissions are deliberately narrow. Each model and route needs its own review.
// No generic athlete while an authored asset loads. Never animate a saved result.
function illustration(exerciseId,variant,renderer) {
  const {stationId,grade}=reviews.get(exerciseId);
  if (grade==="A") throw new Error("Unresolved movement review for "+exerciseId);
  examples.set(exerciseId,Object.freeze({exerciseId,stationId,variant,venue:"illustration",renderer,
    route:"preview",reviewVersion:motionReviewVersion,cue:false,still:true,moving:true}));
}
illustration("chest-press","press-v1","three");
illustration("pec-cable","g3-ms20-v1","authored-cable");
// Crossed cables and obscured hands need independent review before use.

export function previewExample(id) {
  return examples.get(id) ?? null;
}

export function motionPermission(options,renderer=options?.renderer) {
  const example=examples.get(options?.exerciseId);
  if (!example || !renderer || example.renderer!==renderer || options.equipmentFocus ||
      options.profileId || options.equipmentSetup || options.view!=="station" || !options.demo) return textOnly;
  for (const field of ["reviewVersion","stationId","variant","venue","route"]) {
    if (options[field]!==example[field]) return textOnly;
  }
  return example;
}

// Resolve before any draw, including Reduced Motion stills and canvas fallbacks.
// Keep the equipment selection and camera controls independent from the athlete.
export function reviewedScene(options,renderer) {
  const permission=motionPermission(options,renderer);
  if (!permission.still) return {...options,demo:false,motionCue:null,demoPose:0,demoFamily:null,
    armPosition:0,beltTravel:0,demonstrating:false};
  if (!permission.moving) return {...options,motionCue:null};
  return options;
}
