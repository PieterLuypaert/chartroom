// Less than any fixed part: a variable part of a request only settles what is tied without it.
const VARIABLE = 0.01;
const segmentsOf = (path) => path.split("/").filter(Boolean).map((part) => (/^(:|\{|<|\[|\*)/.test(part) ? ":" : part.toLowerCase()));

export function endpointFor(request, routes) {
  const asked = segmentsOf(request.path);
  let best = null;
  for (const route of routes) {
    if (route.file === request.file || route.isMount) continue;
    if (request.m !== "ANY" && route.m !== "ANY" && request.m !== route.m) continue;
    const answered = segmentsOf(route.p);
    if (!answered.length || answered.length > asked.length + 1) continue;
    const fixed = suffixScore(asked, answered);
    if (!fixed) continue;
    const score = fixed + (answered.length === asked.length ? 0.5 : 0);
    if (!best || score > best.score) best = { route, score, isTied: false };
    else if (score === best.score && route.file !== best.route.file) best.isTied = true;
  }
  if (best) return best.isTied ? null : best.route;
  return mountFor(asked, request.file, routes);
}

function mountFor(asked, file, routes) {
  let best = null;
  for (const route of routes) {
    if (!route.isMount || route.file === file) continue;
    const mounted = segmentsOf(route.p);
    if (!mounted.length || mounted.length > asked.length || mounted.some((part, at) => part !== ":" && asked[at] !== ":" && part !== asked[at])) continue;
    if (!best || mounted.length > best.length) best = { route, length: mounted.length, isTied: false };
    else if (mounted.length === best.length && route.file !== best.route.file) best.isTied = true;
  }
  return best && !best.isTied ? best.route : null;
}

function suffixScore(asked, answered) {
  let fixed = 0;
  let variable = 0;
  for (let i = 1; i <= answered.length; i += 1) {
    const a = asked[asked.length - i];
    const b = answered[answered.length - i];
    if (a === undefined) return i === answered.length && fixed > 0 ? fixed + variable : 0;
    if (a === ":" && b === ":") variable += VARIABLE;
    if (a === ":" || b === ":") continue;
    if (a !== b) return 0;
    fixed += 1;
  }
  return fixed && fixed + variable;
}
