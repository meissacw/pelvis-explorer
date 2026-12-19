import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Catalog } from '../../src/data/catalog';
import type { ContentFile, StructuresFile } from '../../src/data/contract';

const app = resolve(import.meta.dirname, '../..');
/** Unit tests always run on the dev mock so ids are stable. */
export const structures = JSON.parse(readFileSync(resolve(app, 'dev-mock/structures.json'), 'utf8')) as StructuresFile;
const enPath = resolve(app, '../content/en.json');
export const content = existsSync(enPath) ? (JSON.parse(readFileSync(enPath, 'utf8')) as ContentFile) : null;
export const cat = new Catalog(structures, content);
