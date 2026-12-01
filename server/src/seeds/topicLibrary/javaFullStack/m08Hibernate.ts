import { LibModule } from '../types';
import { hibernateTopics } from './m08HibernateTopics';

export const hibernate: LibModule = {
  code: 'HIBERNATE',
  title: 'Hibernate',
  description: 'ORM with JPA and Hibernate: configuration, entities and their lifecycle, CRUD and transactions, relationships and HQL.',
  topics: hibernateTopics,
};
