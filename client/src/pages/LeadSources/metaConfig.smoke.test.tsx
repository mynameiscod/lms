import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LeadSourcesPage from './index';

const mockUpdateSource = jest.fn();
beforeEach(() => { mockUpdateSource.mockReset(); mockUpdateSource.mockResolvedValue({ success: true }); });
const mockCard = (over: any = {}) => ({ isConnected: false, config: {}, autoActions: {}, stats: { lastLeadAt: null, leadsThisMonth: 0, leadsTotal: 0 }, ...over });
jest.mock('../../api/index', () => ({
  leadSourceConfigApi: {
    getSources: async () => ({ data: {
      metaAds: mockCard({ isConnected: true, sync: { webhookStatus: 'needs_attention', webhookError: 'App ID and App Secret are needed.' },
        config: { pageAccessToken: 'EAAB●●●●abcd', appId: '', appSecret: 'abc●●●●xyz', pageId: '107247129050029', verifyToken: 'real-server-token', webhookUrl: 'https://platform.codebegun.com/api/v1/meta-leads/webhook' } }),
      whatsApp: mockCard(), websiteForm: mockCard(), googleSheet: mockCard(), walkin: mockCard(), referral: mockCard(), googleAds: mockCard(), thirdParty: [],
    } }),
    updateSource: (...a: any[]) => mockUpdateSource(...a),
    testConnection: async () => ({ success: true, message: '' }), addThirdPartySource: async () => ({}), removeThirdPartySource: async () => ({}),
  },
  metaLeadsApi: { setupWebhook: async () => ({ success: true, message: 'ok' }), syncLeads: async () => ({ success: true, message: '' }) },
}));
jest.mock('../../components/common/LinesTextarea', () => () => null);


async function openMeta() {
  render(<MemoryRouter><LeadSourcesPage /></MemoryRouter>);
  await screen.findAllByText('Meta Lead Ads');
  const btns = screen.getAllByRole('button', { name: /configure/i });
  fireEvent.click(btns[0]);
  return screen.findByRole('heading', { name: 'Configure Meta Lead Ads' });
}

it('will not save Meta settings with a blank App ID', async () => {
  await openMeta();
  fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
  expect(await screen.findByText('Type the App ID.')).toBeInTheDocument();
  expect(mockUpdateSource).not.toHaveBeenCalled();
});

it('saves once the App ID is typed, trimmed', async () => {
  await openMeta();
  fireEvent.change(screen.getByLabelText(/App ID/), { target: { value: ' 1130584002527752 ' } });
  fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
  await waitFor(() => expect(mockUpdateSource).toHaveBeenCalled());
  expect(mockUpdateSource.mock.calls[0][1].config.appId).toBe('1130584002527752');
});

it('shows the real verify token, the webhook state and a set-up button', async () => {
  await openMeta();
  expect(screen.getByText('real-server-token')).toBeInTheDocument();
  expect(screen.getByText('Instant delivery off')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /set up webhook/i })).toBeInTheDocument();
  const dialogHelp = screen.getByRole('button', { name: /help/i });
  fireEvent.click(dialogHelp);
  expect(within(document.body).getByText('How to connect')).toBeInTheDocument();
});
