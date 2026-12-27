const key = (keys, words, works = true) => ({ keys, words, works: Boolean(works) });

export function keyColumns(s) {
  if (s.isHome) return [[{ title: "Keys", keys: [key(["↑", "↓"], "Pick a chart"), key(["↵"], "Open it"), ...(s.isTab ? [] : [key(["esc"], "Close")])] }]];
  return s.hasView ? chartColumns(s) : [[{ title: "Keys", keys: screenKeys(s) }]];
}

function screenKeys(s) {
  const close = s.isTab ? [] : [key(["esc"], "Close")];
  const others = [key(["h"], "Home"), key(["p"], "Pick a project"), ...(s.hasFullSize ? [key(["f"], "Full size")] : [])];
  if (s.isDrawing) return [key(["s"], "Stop the drawing"), ...others, ...(s.hasChart ? [key(["esc"], "See the chart")] : close)];
  if (s.isBig) return [key(["↵"], "Draw it"), ...others, key(["esc"], "Not now")];
  return [...(s.canDraw ? [key(["u"], s.isUnfinished ? "Go on from here" : "Draw the chart")] : []), ...others, ...close];
}

function chartColumns(s) {
  const around = { title: "Get around", keys: [
    key(["↑", "↓"], "Pick a card"),
    key(["↵"], "Go inside", s.canGoInside),
    key(["⌫"], "Up a level", s.isInside),
    key(["b"], "Back to where you were", s.canGoBack),
    key(["⇧B"], "Forward again", s.canGoForward),
    key(["/"], "Search the chart"),
    key(["p"], "Pick a project"),
    key(["h"], "Home"),
  ] };
  const card = { title: "The card you picked", keys: [
    key(["e"], "Explain it", s.canExplain),
    key(["i"], s.isImpactOn ? "Hide the impact" : "Show its impact", s.isImpactOn || s.hasCard),
    key(["o"], "Open the file", s.canOpenFile),
    key(["a"], "Ask your Claude", s.canAsk),
    key(["m"], "Choose the model", s.canAsk),
  ] };
  const view = { title: "The view", keys: [
    key(["−", "+"], "Zoom", s.hasZoom),
    key(["0"], "Fit the width or all of it", s.hasZoom),
    key(["c"], "Save as a picture", s.canSavePicture),
    key(["⇧C"], "Save as a web page", s.canSavePage),
    ...(s.hasChanges ? [key(["w"], s.areChangesOn ? "Hide what is new" : "Show what is new")] : []),
    key(["d"], s.areDetailsFolded ? "Show the details" : "Hide the details"),
    ...(s.hasFullSize ? [key(["f"], "Full size")] : []),
  ] };
  const chart = { title: "The chart", keys: [
    key(["u"], s.isOwn ? "Update it" : "Draw it", s.canDraw && !s.isDrawing),
    key(["⇧U"], s.isDrawnOver ? "See the drawing" : "Draw it again", s.isDrawnOver || s.canDrawAgain),
    key(["s"], "Stop the drawing", s.isDrawing),
    key(["esc"], s.isTab ? "Back" : "Back, then close", !s.isTab || s.isAskingAgain || s.isAskingPage || s.isImpactOn || s.isInside),
  ] };
  return [[around, view], [card, chart]];
}
