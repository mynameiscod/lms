import { LibTrack } from '../types';
import { htmlCss } from './m01HtmlCss';
import { javascript } from './m02Javascript';
import { dynamicJs } from './m03DynamicJs';
import { react } from './m04React';
import { coreJava } from './m05CoreJava';
import { databases } from './m06Databases';
import { advancedJava } from './m07AdvancedJava';
import { hibernate } from './m08Hibernate';
import { spring } from './m09Spring';
import { tools } from './m10Tools';

/**
 * Java Full Stack with AI — the CodeBegun curriculum (145 days), one quiz and one assignment per topic.
 * Modules follow the course roadmap: HTML & CSS → JavaScript → Dynamic JavaScript → React → Core Java
 * → Databases → Advanced Java → Hibernate → Spring & Spring Boot → Tools.
 */
export const javaFullStack: LibTrack = {
  code: 'JFS',
  title: 'Java Full Stack',
  icon: '☕',
  description: 'HTML, CSS, JavaScript and React on the front end; Core Java, SQL, JDBC, Hibernate, Spring Boot and REST APIs on the back end — a quiz and an assignment for every topic.',
  audience: 'all',
  assets: 'jfs',
  modules: [
    htmlCss,
    javascript,
    dynamicJs,
    react,
    coreJava,
    databases,
    advancedJava,
    hibernate,
    spring,
    tools,
  ],
};
