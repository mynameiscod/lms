import { LibModule } from '../types';
import { javascriptA } from './m02JavascriptA';
import { javascriptB } from './m02JavascriptB';
import { javascriptC } from './m02JavascriptC';

export const javascript: LibModule = {
  code: 'JAVASCRIPT',
  title: 'JavaScript',
  description: 'The JavaScript language: values and types, operators, conditions, strings, loops, functions, arrays, objects, errors, classes and promises.',
  topics: [...javascriptA, ...javascriptB, ...javascriptC],
};
