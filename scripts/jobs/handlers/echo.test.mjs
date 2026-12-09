// echo.test: the job engine's own probe. Writes a JSON output listing its inputs' sizes and the given text.
// params: text (string), sleep_ms (simulated work, checked for cancellation), fail_times (fail retryably this many attempts).
export async function run(job, ctx) {
  const { text = '', sleep_ms = 0, fail_times = 0 } = job.params;
  if (job.attempts <= fail_times) throw Object.assign(new Error(`planned failure on attempt ${job.attempts}`), { retryable: true, code: 'planned' });
  const sizes = [];
  for (const id of job.inputs) sizes.push({ id, bytes: (await ctx.input(id)).length });
  const steps = 5;
  for (let i = 1; i <= steps; i++) {
    if (ctx.cancelled()) return [];
    await new Promise(r => setTimeout(r, sleep_ms / steps));
    await ctx.progress(i / steps, `step ${i}/${steps}`);
    if (ctx.cancelled()) return [];
  }
  const bytes = new TextEncoder().encode(JSON.stringify({ text, inputs: sizes }));
  return [await ctx.output({ mime: 'application/json', kind: 'json', bytes })];
}
