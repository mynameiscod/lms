import { LibModule } from '../types';
import { databaseTopics } from './m06DatabaseTopics';

export const databases: LibModule = {
  code: 'DATABASES',
  title: 'Introduction to Databases',
  description: 'Relational databases and SQL: design and the ER model, ACID, CREATE/INSERT/SELECT/UPDATE/DELETE, joins, subqueries, indexes and views.',
  topics: databaseTopics,
};
