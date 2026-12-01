import { LibModule } from '../types';
import { dynamicJsA } from './m03DynamicJsA';
import { dynamicJsB } from './m03DynamicJsB';

export const dynamicJs: LibModule = {
  code: 'DYNAMIC_JS',
  title: 'Dynamic JavaScript',
  description: 'Make pages respond: the DOM, events, timers, HTTP and fetch, forms, modules and npm.',
  topics: [...dynamicJsA, ...dynamicJsB],
};
