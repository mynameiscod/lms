/**
 * The two WhatsApp templates the one-click Send uses outside the 24-hour reply window. Created on
 * Admin → WhatsApp Templates (which submits them to Meta), then assigned under "Where used".
 * Both UTILITY: they answer what the lead asked for on the call, with no offer in them.
 */
export interface TemplateDraft {
  use: string;
  name: string;
  category: 'UTILITY';
  header: string;
  body: string;
  footer: string;
  samples: [string, string];
  note: string;
}

export const RESOURCE_TEMPLATES: TemplateDraft[] = [
  {
    use: 'CRM — send a PDF to a lead (brochure, placements)',
    name: 'lead_resource_pdf',
    category: 'UTILITY',
    header: 'Document (PDF). Upload the placement PDF as the sample. Each send attaches the PDF the counsellor picked.',
    body: 'Hi {{1}}, as discussed on our call, here is the {{2}} from CodeBegun.\n\nHave a look, and reply here if you have any questions. Our team is happy to help.',
    footer: 'CodeBegun · Software Training & Career Solutions',
    samples: ['Ravi', 'Java Full Stack with AI brochure'],
    note: 'One message per PDF.',
  },
  {
    use: 'CRM — send links to a lead (location, Instagram, YouTube…)',
    name: 'lead_resource_links',
    category: 'UTILITY',
    header: 'None',
    body: 'Hi {{1}}, as requested on our call, here are the details from CodeBegun: {{2}}\n\nReply here if you need anything else.',
    footer: 'CodeBegun · Software Training & Career Solutions',
    samples: ['Ravi', 'Location: 102, SM Reddy Complex, Madhapur, Hyderabad https://maps.app.goo.gl/iv65x7VPQWjdM1jE6 · Instagram: https://www.instagram.com/codebegun/'],
    note: 'Every link the counsellor picked goes in {{2}}, on one line.',
  },
];
