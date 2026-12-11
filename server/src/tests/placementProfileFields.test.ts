import { placementCheck, placementMissing, isLinkedInProfile, isGitHubProfile, DEFAULT_REQUIRED_FIELDS } from '../utils/placementReadiness';

describe('placement-ready profile checks', () => {
  it('LinkedIn and GitHub must be profile links', () => {
    for (const ok of ['linkedin.com/in/ravi-k', 'https://www.linkedin.com/in/ravi/', 'https://in.linkedin.com/in/ravi']) expect(isLinkedInProfile(ok)).toBe(true);
    for (const bad of ['na', 'linkedin.com', 'https://www.linkedin.com/feed/', 'https://linkedin.com/company/x', 'https://notlinkedin.com/in/x']) expect(isLinkedInProfile(bad)).toBe(false);
    for (const ok of ['github.com/ravi-k', 'https://github.com/ravi', 'https://github.com/ravi/project']) expect(isGitHubProfile(ok)).toBe(true);
    for (const bad of ['github.com', 'https://github.com/', 'https://github.com/features', 'na', 'https://gitlab.com/ravi']) expect(isGitHubProfile(bad)).toBe(false);
  });

  it('defaults: resume, LinkedIn and GitHub required; portfolio and parent mobile not', () => {
    expect(DEFAULT_REQUIRED_FIELDS).toEqual(expect.arrayContaining(['resume', 'linkedIn', 'github', 'tenthPercent', 'graduationPercent']));
    expect(DEFAULT_REQUIRED_FIELDS).not.toContain('portfolio');
    expect(DEFAULT_REQUIRED_FIELDS).not.toContain('parentMobile');
  });

  it('fields the form never shows for this qualification count as done', () => {
    const twelfthPass = { education: { highestQualification: '12th Standard', intermediate: { percentage: 80 } } };
    for (const k of ['college', 'graduationYear', 'graduationPercent', 'branch'] as const) expect(placementCheck(twelfthPass, k)).toBe(true);
    expect(placementCheck({ education: { highestQualification: '10th Standard' } }, 'twelfthPercent')).toBe(true);
    // B.Com has no branch list; B.Tech does.
    expect(placementCheck({ education: { highestQualification: 'B.Com' } }, 'branch')).toBe(true);
    expect(placementCheck({ education: { highestQualification: 'B.Tech/B.E.' } }, 'branch')).toBe(false);
    // A diploma instead of 12th: the diploma % stands in for the 12th %.
    expect(placementCheck({ education: { highestQualification: 'Diploma', degree: { percentage: 78 } } }, 'twelfthPercent')).toBe(true);
    // No qualification picked yet: the degree fields are still needed.
    expect(placementMissing({ education: {} }, ['degree', 'college']).flatMap((m) => m.fields)).toEqual(['Highest qualification', 'College']);
  });
});
