// Herdr stops a script that runs longer than about 50 ms in a render.
const SLICE_MS = 20;

export function sliceClock(sliceMs = SLICE_MS) {
  let start = Date.now();
  return { isDue: () => Date.now() - start >= sliceMs, restart: () => (start = Date.now()) };
}

export function straight(steps) {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export async function inSlices(steps, pause) {
  let step = steps.next();
  while (!step.done) {
    await pause();
    step = steps.next();
  }
  return step.value;
}
