export async function git(dir, args, { input = "", env = {} } = {}) {
  const run = Bun.spawn(["git", "-C", dir, ...args], { stdin: new Blob([input]), stdout: "pipe", stderr: "pipe", env: { ...process.env, ...env } });
  const [raw, err, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  return { ok: code === 0, raw, out: raw.trim(), err: err.trim() };
}
