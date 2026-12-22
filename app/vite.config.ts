import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';

const root = import.meta.dirname;
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

/**
 * virtual:pelvis-data — picks the real model (app/public/models, written by Track A) or the dev mock,
 * and bundles structures.json + content/*.json. The GLB is a hashed asset URL in the hosted build and an
 * inlined base64 data URL in the single-file build.
 */
function pelvisData(single: boolean): Plugin {
  const realDir = resolve(root, 'public/models');
  const mockDir = resolve(root, 'dev-mock');
  const contentDir = resolve(root, '../content');
  const ID = 'virtual:pelvis-data';
  const RID = '\0' + ID;
  const pick = () => {
    const forceMock = process.env.VITE_MOCK === '1';
    const real = !forceMock && existsSync(resolve(realDir, 'pelvis.glb')) && existsSync(resolve(realDir, 'structures.json'));
    return { dir: real ? realDir : mockDir, mock: !real };
  };
  const readJson = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8') : 'null');
  return {
    name: 'pelvis-data',
    resolveId(id) { return id === ID ? RID : null; },
    load(id) {
      if (id !== RID) return null;
      const { dir, mock } = pick();
      const files = ['en.json', 'tours.en.json', 'quiz.en.json'].map((f) => resolve(contentDir, f));
      for (const f of [...files, resolve(dir, 'structures.json'), resolve(dir, 'pelvis.glb')]) if (existsSync(f)) this.addWatchFile(f);
      const glbPath = resolve(dir, 'pelvis.glb').replace(/\\/g, '/');
      const structuresPath = resolve(dir, 'structures.json').replace(/\\/g, '/');
      console.log(`[pelvis-data] model: ${mock ? 'DEV MOCK' : 'real'} (${dir}); content: ${existsSync(files[0]) ? 'yes' : 'missing'}`);
      return [
        `import structures from ${JSON.stringify(structuresPath)};`,
        single
          ? `const glb = ${JSON.stringify('data:model/gltf-binary;base64,' + readFileSync(glbPath).toString('base64'))};`
          : `import glb from ${JSON.stringify(glbPath + '?url')};`,
        `export { structures, glb };`,
        `export const content = ${readJson(files[0])};`,
        `export const tours = ${readJson(files[1])};`,
        `export const quiz = ${readJson(files[2])};`,
        `export const isMock = ${mock};`,
        `export const buildMode = ${JSON.stringify(single ? 'single' : 'hosted')};`,
      ].join('\n');
    },
  };
}

/** Single-file build: stub the PWA register module and rename index.html → pelvis-explorer.html. */
function singleExtras(): Plugin {
  return {
    name: 'single-extras',
    resolveId(id) { return id === 'virtual:pwa-register' ? '\0pwa-stub' : null; },
    load(id) { return id === '\0pwa-stub' ? 'export function registerSW() {}' : null; },
    closeBundle() {
      const from = resolve(root, 'dist-single/index.html');
      if (existsSync(from)) renameSync(from, resolve(root, 'dist-single/pelvis-explorer.html'));
    },
  };
}

export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    publicDir: single ? false : 'static',
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    plugins: [
      preact(),
      pelvisData(single),
      single
        ? [singleExtras(), viteSingleFile({ removeViteModuleLoader: true })]
        : VitePWA({
            registerType: 'autoUpdate',
            injectRegister: false,
            includeAssets: ['icons/*.png', 'icons/*.svg'],
            manifest: {
              name: 'Pelvis Explorer',
              short_name: 'Pelvis 3D',
              description: 'Free 3D learning tool: explore the anatomy of the female pelvis.',
              start_url: './',
              scope: './',
              display: 'standalone',
              orientation: 'any',
              background_color: '#1C1D22',
              theme_color: '#1C1D22',
              categories: ['education', 'medical'],
              icons: [
                { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,glb,png,webp,svg,webmanifest}'],
              maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
              navigateFallback: 'index.html',
              cleanupOutdatedCaches: true,
            },
          }),
    ],
    build: {
      outDir: single ? 'dist-single' : 'dist',
      emptyOutDir: true,
      target: 'es2020',
      assetsInlineLimit: single ? 100_000_000 : 0,
      chunkSizeWarningLimit: 1200,
      reportCompressedSize: true,
    },
    server: { port: 5173 },
    preview: { port: 4173 },
  };
});
