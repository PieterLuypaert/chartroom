export const MODELS = [
  { id: null, label: "Default" },
  { id: "claude-opus-5-5", label: "Opus 5.5" },
  { id: "claude-opus-5", label: "Opus 5" },
  { id: "claude-opus-4-8", label: "Opus 4.8" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5" },
  { id: "claude-sonnet-5", label: "Sonnet 5" },
  { id: "claude-sonnet-4-6", label: "Sonnet 4.6" },
];

export const isModelName = (name) => name === null || MODELS.some((one) => one.id === name) || /^claude-[a-z0-9][a-z0-9.-]*$/.test(name ?? "");

// A claude CLI alias such as "sonnet" names the latest version of that model.
export const modelLabel = (name) => MODELS.find((one) => one.id === (name ?? null))?.label ?? (/^[a-z]+$/.test(name) ? name[0].toUpperCase() + name.slice(1) : name);
