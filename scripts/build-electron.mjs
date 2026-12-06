import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('dist-electron');
fs.mkdirSync(outDir, { recursive: true });

await Promise.all([
  build({
    entryPoints: ['src/main/index.ts'],
    outfile: 'dist-electron/main.cjs',
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron', 'ws'],
    sourcemap: false
  }),
  build({
    entryPoints: ['src/preload/index.ts'],
    outfile: 'dist-electron/preload.cjs',
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    sourcemap: false
  }),
  build({
    entryPoints: ['src/core/workflowCompiler.ts'],
    outfile: 'dist-electron/workflowCompiler.cjs',
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    sourcemap: false
  }),
  build({
    entryPoints: ['src/mcp/stdioBridge.ts'],
    outfile: 'dist-electron/mcp-stdio.cjs',
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    sourcemap: false
  })
]);

const forgeSrc = path.resolve('src/renderer/data/promptForgeData.json');
if (fs.existsSync(forgeSrc)) {
  fs.copyFileSync(forgeSrc, path.join(outDir, 'promptForgeData.json'));
}

console.log('Electron bundles built successfully.');
