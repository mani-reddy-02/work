import { render, screen, waitFor, fireEvent } from './test-utils';
import { describe, expect, test, beforeEach } from 'vitest';
import React from 'react';
import Translator from '../components/Translator';
import { translateTextToTelugu } from '../lib/translationLookup';
import { usePreferences } from '../lib/PreferencesContext';

const SampleHarness = () => {
  const { setLanguage } = usePreferences();
  return (
    <div>
      <button onClick={() => setLanguage('te')}>తెలుగు</button>
      <button onClick={() => setLanguage('en')}>EN</button>
      <h1>Hospital Appointments &amp; Doctor Consultations</h1>
      <p>Quick Services</p>
      <span>16 Total</span>
      <span>OP CONSULTATION</span>
      <span>WAITING IN QUEUE</span>
      <span>Date:</span>
      <span>9 Dec</span>
      <span>Location:</span>
      <span>Report Ready • Awaiting Completion</span>
      <span>100 km</span>
      <span>25 km (Default)</span>
      <span>Tirupati, Andhra Pradesh</span>
      <input placeholder="Search city or location..." />
    </div>
  );
};

describe('Translator & Telugu Lookup', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('translates exact, case-insensitive, punctuated, compound, numeric, and date strings', () => {
    expect(translateTextToTelugu('Hospital Appointments & Doctor Consultations')).toBe(
      'ఆసుపత్రి అపాయింట్‌మెంట్‌లు & డాక్టర్ కన్సల్టేషన్‌లు'
    );
    expect(translateTextToTelugu('OP CONSULTATION')).toBe('OP కన్సల్టేషన్');
    expect(translateTextToTelugu('WAITING IN QUEUE')).toBe('క్యూలో వేచి ఉన్నారు');
    expect(translateTextToTelugu('Date:')).toBe('తేదీ:');
    expect(translateTextToTelugu('Location:')).toBe('స్థానం:');
    expect(translateTextToTelugu('16 Total')).toBe('16 మొత్తం');
    expect(translateTextToTelugu('9 Dec')).toBe('9 డిసెం');
    expect(translateTextToTelugu('100 km')).toBe('100 కి.మీ');
    expect(translateTextToTelugu('25 km (Default)')).toBe('25 కి.మీ (డిఫాల్ట్)');
    expect(translateTextToTelugu('Report Ready • Awaiting Completion')).toBe(
      'రిపోర్ట్ సిద్ధం • పూర్తి చేయాల్సి ఉంది'
    );
    expect(translateTextToTelugu('Tirupati, Andhra Pradesh')).toBe('తిరుపతి, ఆంధ్రప్రదేశ్');
  });

  test('translates DOM text and placeholders on language toggle and restores on EN', async () => {
    render(
      <>
        <Translator />
        <SampleHarness />
      </>
    );

    const teBtn = screen.getByRole('button', { name: 'తెలుగు' });
    const enBtn = screen.getByRole('button', { name: 'EN' });

    fireEvent.click(teBtn);

    await waitFor(() => {
      expect(screen.getByText('త్వరిత సేవలు')).toBeInTheDocument();
      expect(screen.getByText('16 మొత్తం')).toBeInTheDocument();
      expect(screen.getByText('OP కన్సల్టేషన్')).toBeInTheDocument();
      expect(screen.getByText('క్యూలో వేచి ఉన్నారు')).toBeInTheDocument();
      expect(screen.getByText('తేదీ:')).toBeInTheDocument();
      expect(screen.getByText('9 డిసెం')).toBeInTheDocument();
      expect(screen.getByText('100 కి.మీ')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('నగరం లేదా ప్రాంతాన్ని శోధించండి...')).toBeInTheDocument();
    });

    fireEvent.click(enBtn);

    await waitFor(() => {
      expect(screen.getByText('Quick Services')).toBeInTheDocument();
      expect(screen.getByText('16 Total')).toBeInTheDocument();
      expect(screen.getByText('OP CONSULTATION')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('Search city or location...')).toBeInTheDocument();
    });
  });
});
