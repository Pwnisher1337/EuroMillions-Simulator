import fs from 'node:fs';
import path from 'node:path';
import wabtFactory from 'wabt';

const root = process.cwd();
const watPath = path.join(root, 'src', 'engine', 'kernel.wat');
const wasmPath = path.join(root, 'src', 'engine', 'kernel.wasm');
const tsPath = path.join(root, 'src', 'engine', 'kernelBytes.ts');

const wabt = await wabtFactory();
const watSource = fs.readFileSync(watPath, 'utf8');
const mod = wabt.parseWat('kernel.wat', watSource, {
  mutable_globals: true,
  sat_float_to_int: true,
  sign_extension: true,
  bulk_memory: true,
});
mod.validate();

const { buffer } = mod.toBinary({ log: false, write_debug_names: false });
mod.destroy();

const bytes = new Uint8Array(buffer);
fs.writeFileSync(wasmPath, bytes);

// Emit compact Uint8Array module so Vite bundles cleanly across main thread & Web Workers
const byteList = Array.from(bytes).join(',');
const tsOut =
  `// Auto-generated from src/engine/kernel.wat via scripts/build-wasm.mjs\n` +
  `export const KERNEL_WASM_BYTES = new Uint8Array([${byteList}]);\n`;
fs.writeFileSync(tsPath, tsOut, 'utf8');

console.log(`Built kernel.wasm (${bytes.length} bytes) and kernelBytes.ts`);
