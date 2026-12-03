import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CourseEditor, missingForPublish } from './CourseEditor';
import type { WcCourse } from '../../api';

jest.mock('../../api', () => ({ websiteSectionsApi: { uploadBrochure: jest.fn() }, websiteContentApi: { upload: jest.fn() } }));

const course = (over: Partial<WcCourse> = {}): WcCourse => ({
  id: '1', key: 'java_full_stack', name: 'Java', active: true, published: false, title: 'Java Full Stack', tagline: '', tags: [], duration: '', mode: '',
  seatsText: '', fee: '', oldFee: '', badge: '', pageUrl: '', brochureUrl: '', tools: [], modules: [], projects: [], timeline: [], faqs: [],
  nextBatch: null, history: [], imageUrl: '', codingLevel: '', seoTitle: '', seoDescription: '', highlights: [], careerRoles: [], missing: [], ...over,
});

it('lists what is missing before publishing, the same way the server does', () => {
  expect(missingForPublish(course())).toEqual(['tagline', 'skill chips (tags)', 'duration', 'mode', 'seats', 'fee', 'course page link', 'tools', 'curriculum modules', 'projects', 'FAQs']);
  const full = course({
    tagline: 't', tags: ['Java'], duration: '145 Days', mode: 'Online', seatsText: '27', fee: '₹1', pageUrl: '/courses/java', tools: ['Git'],
    modules: [{ title: 'Core', days: '', topics: [] }], projects: [{ title: 'P', description: '', tags: [] }], faqs: [{ q: 'Q', a: 'A' }],
  });
  expect(missingForPublish(full)).toEqual(['topics for module 1 (Core)']);
});

it('shows the six tabs plus the timeline, and refuses a non-PDF before uploading', () => {
  const { websiteSectionsApi } = jest.requireMock('../../api');
  render(<MemoryRouter><CourseEditor form={course()} setForm={() => undefined} saving={false} onCancel={() => undefined} onSave={() => undefined} onError={() => undefined} /></MemoryRouter>);
  for (const t of ['Basics', 'Fees & Batch', 'Curriculum (0)', 'Placement timeline (0)', 'Projects (0)', 'FAQs (0)', 'SEO & Image']) expect(screen.getByRole('tab', { name: t })).toBeInTheDocument();
  const input = document.querySelector('.wct-brochure input[type=file]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(['x'], 'brochure.docx', { type: 'application/msword' })] } });
  expect(screen.getByRole('alert')).toHaveTextContent('Only PDF files can be uploaded. Your current brochure is unchanged.');
  expect(websiteSectionsApi.uploadBrochure).not.toHaveBeenCalled();
});
