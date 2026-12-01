import { LibModule } from '../types';
import { toolsTopics } from './m10ToolsTopics';

export const tools: LibModule = {
  code: 'TOOLS',
  title: 'Tools: Git, GitHub, JUnit & Postman',
  description: 'The tools every project uses: version control with Git, collaboration on GitHub, unit tests with JUnit and Mockito, and API testing with Postman.',
  topics: toolsTopics,
};
