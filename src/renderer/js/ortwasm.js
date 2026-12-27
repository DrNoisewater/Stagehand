/**
 * The listening engine's program (vendor/onnxruntime), kept squeezed on disk: 8 MB instead of 33. Used by the workers
 * that hear chords and the singer's line; opened once, in the worker, before the engine starts.
 */
export async function unsqueeze(bytes) {
  const b = new Uint8Array(bytes);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b.slice().buffer; // (already open)
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** gpu: the one that can use the graphics card (slower on the processor, so each has its own job). */
export async function engineProgram(gpu = false) {
  const res = await fetch(new URL(`../vendor/onnxruntime/ort-wasm-simd-threaded${gpu ? '.jsep' : ''}.wasm.gz`, import.meta.url));
  if (!res.ok) throw new Error(`The listening engine couldn’t be loaded (${res.status})`);
  return unsqueeze(await res.arrayBuffer());
}
