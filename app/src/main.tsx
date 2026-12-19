import { render } from 'preact';
import { structures, content, buildMode } from 'virtual:pelvis-data';
import { Catalog } from './data/catalog';
import { setCatalog } from './state/actions';
import { App } from './ui/App';
import './styles.css';

const cat = new Catalog(structures, content);
setCatalog(cat);
render(<App cat={cat} />, document.getElementById('app')!);

// PWA: service worker only in the hosted build (file:// cannot use one)
if (buildMode === 'hosted' && 'serviceWorker' in navigator && location.protocol.startsWith('http') && !location.search.includes('nosw')) {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => { /* dev */ });
}
