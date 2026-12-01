import { LibModule } from '../types';
import { springA } from './m09SpringA';
import { springB } from './m09SpringB';

export const spring: LibModule = {
  code: 'SPRING',
  title: 'Spring & Spring Boot',
  description: 'Enterprise Java with Spring: IoC and dependency injection, configuration and AOP, Spring AI, Spring Boot, REST APIs, validation, Spring Data JPA and JWT security.',
  topics: [...springA, ...springB],
};
