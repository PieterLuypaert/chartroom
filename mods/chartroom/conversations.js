function firstOf(byId, one) {
  const seen = new Set();
  let first = one;
  while (byId.has(first.follows) && !seen.has(first.id)) {
    seen.add(first.id);
    first = byId.get(first.follows);
  }
  return first.id;
}

export function conversationsOf(asks) {
  const byId = new Map(asks.map((one) => [one.id, one]));
  const found = new Map();
  for (const one of asks) {
    const first = firstOf(byId, one);
    found.set(first, [...(found.get(first) ?? []), one]);
  }
  return [...found].map(([id, all]) => ({ id, asks: all.sort((a, b) => Number(a.id) - Number(b.id)) }));
}

export function answerToReplyTo(asks) {
  if (asks.some((one) => one.status === "asking")) return null;
  return asks.filter((one) => one.status === "done").at(-1) ?? null;
}
