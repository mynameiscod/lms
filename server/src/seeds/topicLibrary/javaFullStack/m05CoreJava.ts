import { LibModule } from '../types';
import { coreJavaA } from './m05CoreJavaA';
import { coreJavaB } from './m05CoreJavaB';
import { coreJavaC } from './m05CoreJavaC';
import { coreJavaD } from './m05CoreJavaD';
import { coreJavaE } from './m05CoreJavaE';

export const coreJava: LibModule = {
  code: 'CORE_JAVA',
  title: 'Core Java',
  description: 'Java from the JVM up: types, operators, strings, control flow, methods, OOP, arrays, collections, streams, exceptions, multithreading, enums and file handling.',
  topics: [...coreJavaA, ...coreJavaB, ...coreJavaC, ...coreJavaD, ...coreJavaE],
};
