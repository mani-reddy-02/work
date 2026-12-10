import { render, screen, waitFor } from './test-utils';
import { describe, expect, test, vi, beforeEach } from 'vitest';
import React from 'react';
import Specialties from '../pages/Specialties';
import { opAppointmentApi } from '../lib/opAppointmentApi';
import { setGlobalManualLocation } from '../lib/uiStore';

describe('Specialties Sexual Diseases Section', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/specialties?type=hospital-op');
    setGlobalManualLocation('Tirupati, Andhra Pradesh', 13.6288, 79.4192, 'Tirupati');
  });

  test('renders Sexual Diseases section strictly above Categorical Diseases for OP and Video Consultation', async () => {
    const fetchSpy = vi.spyOn(opAppointmentApi, 'fetchDiseases').mockResolvedValue({
      success: true,
      data: {
        total: 3,
        conditions: [],
        general: [{ id: 'g1', name: 'Fever', specialtyId: 's1', specialtyName: 'General Medicine' }],
        advanced: [],
        sexual: [
          { id: 'sx1', name: 'Male Infertility', specialtyId: 's2', specialtyName: 'Andrology' },
          { id: 'sx2', name: 'Low Testosterone', specialtyId: 's2', specialtyName: 'Andrology' },
        ],
        categorical: [
          { id: 's1', name: 'General Medicine', description: 'Primary care', conditions: [] },
        ],
      },
    });

    const { unmount } = render(<Specialties />, {
      initialEntries: ['/specialties?type=hospital-op'],
    });

    const sexualHeading = await screen.findByRole('heading', { name: /Sexual Diseases/i });
    const categoricalHeading = await screen.findByRole('heading', { name: /Categorical Diseases/i });
    expect(sexualHeading).toBeInTheDocument();
    expect(screen.getByText('Male Infertility')).toBeInTheDocument();
    expect(screen.getByText('Low Testosterone')).toBeInTheDocument();
    // Sexual Diseases heading must appear BEFORE Categorical Diseases in DOM order
    expect(
      sexualHeading.compareDocumentPosition(categoricalHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    expect(fetchSpy).toHaveBeenCalledWith(
      undefined,
      'op',
      expect.objectContaining({ lat: 13.6288, lng: 79.4192, nearbyOnly: true })
    );

    unmount();

    // Verify Video Consultation applies the same location-filtered Sexual Diseases section
    render(<Specialties />, {
      initialEntries: ['/specialties?type=doctor'],
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sexual Diseases/i })).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenLastCalledWith(
      undefined,
      'video',
      expect.objectContaining({ lat: 13.6288, lng: 79.4192, nearbyOnly: true })
    );
  });

  test('hides Sexual Diseases section when location has no active sexual disease specialists', async () => {
    vi.spyOn(opAppointmentApi, 'fetchDiseases').mockResolvedValue({
      success: true,
      data: {
        total: 1,
        conditions: [],
        general: [{ id: 'g1', name: 'Fever', specialtyId: 's1', specialtyName: 'General Medicine' }],
        advanced: [],
        sexual: [],
        categorical: [
          { id: 's1', name: 'General Medicine', description: 'Primary care', conditions: [] },
        ],
      },
    });

    render(<Specialties />);
    expect(await screen.findByRole('heading', { name: /Categorical Diseases/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Sexual Diseases/i })).not.toBeInTheDocument();
  });
});
