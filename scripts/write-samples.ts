// Writes the sample scenes as importable project files to public/samples/. Run with: npm run samples
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { projectJson, fileSlug } from '../src/io/files';
import { sampleScenes } from '../src/model/samples';

const out = fileURLToPath(new URL('../public/samples/', import.meta.url));
mkdirSync(out, { recursive: true });
for (const scene of sampleScenes()) {
  writeFileSync(`${out}${fileSlug(scene.name)}.json`, projectJson(scene));
  console.log(`wrote public/samples/${fileSlug(scene.name)}.json`);
}
