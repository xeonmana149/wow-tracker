// Server only. unstable_cache under a fixed name (2026-12-22). Next files
// an answer under the function's own source text, which changes whenever a
// release compiles it differently: every such release threw the saved
// Warcraft Logs answers away, and with the hour's points spent the raid
// rankings had nothing to show. Change the name when the shape of the
// answer changes, or old answers will be read as the new shape.

import { unstable_cache } from "next/cache";

export function stableCache<A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R>, seconds: number): (...args: A) => Promise<R> {
  const call = (...args: A) => fn(...args);
  call.toString = () => name;
  return unstable_cache(call, [name], { revalidate: seconds });
}
