/**
 * Profile links saved without https:// opened as a page of the LMS (2026-12-09).
 */
import { normalizeExternalUrl, urlIsOn } from '../utils/externalUrl';
import StudentProfile from '../models/StudentProfile';
import User from '../models/User';

it.each([
  ['linkedin.com/in/ravi', 'https://linkedin.com/in/ravi'],
  ['www.github.com/ravi', 'https://www.github.com/ravi'],
  ['  https://github.com/ravi ', 'https://github.com/ravi'],
  ['http://ravi.dev', 'http://ravi.dev'],
  ['//linkedin.com/in/ravi', 'https://linkedin.com/in/ravi'],
  ['', ''],
])('%s → %s', (input, want) => expect(normalizeExternalUrl(input)).toBe(want));

it('checks the address, not just the text', () => {
  expect(urlIsOn('in.linkedin.com/in/ravi', 'linkedin.com')).toBe(true);
  expect(urlIsOn('linkedin.com.evil.io/x', 'linkedin.com')).toBe(false);
  expect(urlIsOn('github.com/ravi', 'github.com')).toBe(true);
});

it('the student profile and user save links with https://', () => {
  const p: any = new StudentProfile({ professionalProfiles: { linkedInUrl: 'linkedin.com/in/ravi', githubUrl: 'github.com/ravi', portfolioUrl: 'ravi.dev' } });
  expect(p.professionalProfiles.linkedInUrl).toBe('https://linkedin.com/in/ravi');
  expect(p.professionalProfiles.githubUrl).toBe('https://github.com/ravi');
  expect(p.professionalProfiles.portfolioUrl).toBe('https://ravi.dev');
  const u: any = new User({ linkedin: 'linkedin.com/in/ravi', github: '' });
  expect(u.linkedin).toBe('https://linkedin.com/in/ravi');
  expect(u.github).toBe(null);
});
