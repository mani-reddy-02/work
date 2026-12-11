import { render, screen, fireEvent, waitFor, act } from './test-utils';
import { expect, test, describe, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import ProfilePreferences from '../pages/ProfilePreferences';
import Translator from '../components/Translator';
import TranslatableText from '../components/TranslatableText';
import { usePreferences, syncPreferredLanguageFromUser } from '../lib/PreferencesContext';
import { clearSessionTranslationCache } from '../lib/translationService';
import { profileApi } from '../lib/profileApi';
import enLocale from '../locales/en.json';
import teLocale from '../locales/te.json';

const LanguageHarness = () => {
  const { language, setLanguage } = usePreferences();
  return (
    <div>
      <span data-testid="active-lang" data-no-translate="true">{language}</span>
      <button type="button" onClick={() => setLanguage('en')}>
        Switch EN
      </button>
      <button type="button" onClick={() => setLanguage('te')}>
        Switch TE
      </button>
      <span>Home</span>
      <span>My Bookings</span>
      <div data-no-translate="true">Paracetamol 500mg BD</div>
    </div>
  );
};

describe('Translation & Localization Architecture', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    clearSessionTranslationCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  test('defaults to English when no preference is stored and has JSON dictionary coverage', () => {
    render(
      <>
        <Translator />
        <LanguageHarness />
      </>
    );

    expect(screen.getByTestId('active-lang').textContent).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(enLocale['My Bookings']).toBe('My Bookings');
    expect(teLocale['My Bookings']).toBe('నా బుకింగ్‌లు');
  });

  test('switches between English and Telugu immediately without logout, persists across reload, and syncs to backend', async () => {
    localStorage.setItem('mediquee_token', 'mock-patient-jwt');
    const updateSpy = vi
      .spyOn(profileApi, 'updateProfile')
      .mockResolvedValue({ success: true, data: { preferredLanguage: 'te' } as any });

    const { unmount } = render(
      <>
        <Translator />
        <ProfilePreferences />
        <LanguageHarness />
      </>
    );

    fireEvent.click(screen.getByRole('button', { name: /Telugu/i }));

    await waitFor(() => {
      expect(screen.getByTestId('active-lang').textContent).toBe('te');
      expect(document.documentElement.lang).toBe('te');
      expect(updateSpy).toHaveBeenCalledWith({ preferredLanguage: 'te' });
    });

    // Token remains intact (no logout) and static strings localize while clinical block stays untouched
    expect(localStorage.getItem('mediquee_token')).toBe('mock-patient-jwt');
    expect(JSON.parse(localStorage.getItem('mediquee_preferences') || '{}').language).toBe('te');
    expect(screen.getByText('నా బుకింగ్‌లు')).toBeInTheDocument();
    expect(screen.getByText('Paracetamol 500mg BD')).toBeInTheDocument();

    // Simulate reload: unmount and mount fresh
    unmount();
    render(
      <>
        <Translator />
        <LanguageHarness />
      </>
    );
    expect(screen.getByTestId('active-lang').textContent).toBe('te');
    expect(screen.getByText('నా బుకింగ్‌లు')).toBeInTheDocument();
  });

  test('restores backend preferredLanguage on login event', async () => {
    render(<LanguageHarness />);
    expect(screen.getByTestId('active-lang').textContent).toBe('en');

    act(() => {
      syncPreferredLanguageFromUser('te');
    });

    await waitFor(() => {
      expect(screen.getByTestId('active-lang').textContent).toBe('te');
    });
  });

  test('translates dynamic text via backend API with loading state and original-text toggle', async () => {
    localStorage.setItem('mediquee_token', 'mock-patient-jwt');
    localStorage.setItem('mediquee_preferences', JSON.stringify({ language: 'te', fontSize: 'medium' }));

    let resolveFetch!: (value: any) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );
    globalThis.fetch = fetchMock as any;

    render(
      <TranslatableText
        text="Experienced cardiologist specializing in preventive heart care."
        scope="public"
      />
    );

    await waitFor(() => {
      expect(screen.getByText('అనువదిస్తోంది...')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      resolveFetch({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            translations: [
              {
                originalText: 'Experienced cardiologist specializing in preventive heart care.',
                translatedText: 'నివారణ గుండె సంరక్షణలో నిపుణుడైన అనుభవజ్ఞుడైన కార్డియాలజిస్ట్.',
                cached: false,
              },
            ],
          },
        }),
      });
    });

    await waitFor(() => {
      expect(
        screen.getByText('నివారణ గుండె సంరక్షణలో నిపుణుడైన అనుభవజ్ఞుడైన కార్డియాలజిస్ట్.')
      ).toBeInTheDocument();
    });
    expect(screen.getByText('యాంత్రిక అనువాదం')).toBeInTheDocument();

    // Toggle to inspect original English text and back
    fireEvent.click(screen.getByRole('button', { name: 'అసలు చూడండి' }));
    expect(
      screen.getByText('Experienced cardiologist specializing in preventive heart care.')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'అనువాదం చూడండి' }));
    expect(
      screen.getByText('నివారణ గుండె సంరక్షణలో నిపుణుడైన అనుభవజ్ఞుడైన కార్డియాలజిస్ట్.')
    ).toBeInTheDocument();
  });

  test('gracefully falls back to original text when backend translation API errors', async () => {
    localStorage.setItem('mediquee_token', 'mock-patient-jwt');
    localStorage.setItem('mediquee_preferences', JSON.stringify({ language: 'te', fontSize: 'medium' }));

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({
        success: false,
        error: { code: 'TRANSLATION_NOT_CONFIGURED', message: 'Translation unavailable' },
      }),
    }) as any;

    render(
      <TranslatableText
        text="Multi-specialty hospital with 24/7 emergency ICU."
        scope="public"
      />
    );

    await waitFor(() => {
      expect(screen.queryByText('అనువదిస్తోంది...')).not.toBeInTheDocument();
    });
    expect(
      screen.getByText('Multi-specialty hospital with 24/7 emergency ICU.')
    ).toBeInTheDocument();
  });
});
