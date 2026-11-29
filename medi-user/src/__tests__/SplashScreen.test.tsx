import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import SplashScreen from '../components/SplashScreen';

describe('SplashScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('renders accessible splash overlay using exact /logo.png slices', () => {
    render(<SplashScreen />);

    const status = screen.getByRole('status', { name: 'Loading MediQuee' });
    expect(status).toBeInTheDocument();

    const logoImg = screen.getByAltText('MediQuee Logo');
    const titleImg = screen.getByAltText('MediQuee - Healthcare at Your Doorstep');
    expect(logoImg).toHaveAttribute('src', '/logo.png');
    expect(titleImg).toHaveAttribute('src', '/logo.png');
  });

  test('fades out after duration and calls onComplete after fade transition', () => {
    const onComplete = vi.fn();
    render(<SplashScreen duration={1500} onComplete={onComplete} />);

    const status = screen.getByRole('status', { name: 'Loading MediQuee' });
    expect(status.className).toContain('opacity-100');

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(status.className).toContain('opacity-0');
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status', { name: 'Loading MediQuee' })).not.toBeInTheDocument();
  });
});
