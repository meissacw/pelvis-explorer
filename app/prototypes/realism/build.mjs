// node prototypes/realism/build.mjs  (from app/) → prototypes/realism/realism-sample.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const d = import.meta.dirname;
const r = await build({ entryPoints: [`${d}/viewer.ts`], bundle: true, minify: true, format: 'esm', target: 'es2020', write: false, loader: { '.glb': 'dataurl' } });
const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
const html = readFileSync(`${d}/template.html`, 'utf8').replace('/*BUNDLE*/', () => js);
writeFileSync(`${d}/realism-sample.html`, html);
console.log((html.length / 1e6).toFixed(2), 'MB');
