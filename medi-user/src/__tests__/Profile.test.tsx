import { render, screen, fireEvent, waitFor } from './test-utils';
import { expect, test, describe, vi, beforeEach } from 'vitest';
import Profile from '../pages/Profile';
import { profileApi } from '../lib/profileApi';
import React from 'react';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('Profile Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockReset();
    localStorage.setItem('mediquee_token', 'test-jwt-token');
    localStorage.setItem('mediquee_is_logged_in', 'true');
    vi.spyOn(profileApi, 'getProfile').mockResolvedValue({
      success: true,
      data: { name: 'Ravi Teja', email: 'ravi@example.com', phone: '8331045500' },
    });
  });

  test('renders profile sections including Delete Account', async () => {
    render(<Profile />);

    await waitFor(() => {
      expect(screen.getByText('Personal Information')).toBeInTheDocument();
    });
    expect(screen.getByText('My Addresses')).toBeInTheDocument();
    expect(screen.getByText('Language & Appearance')).toBeInTheDocument();
    expect(screen.getByText('Help & Support')).toBeInTheDocument();
    expect(screen.getByText('Logout')).toBeInTheDocument();
    expect(screen.getByText('Delete Account')).toBeInTheDocument();
  });

  test('shows confirmation alert explaining permanent data erasure when clicking Delete Account and deletes on confirm', async () => {
    const deleteSpy = vi.spyOn(profileApi, 'deleteAccount').mockResolvedValueOnce({
      success: true,
      message: 'Your account and all associated data have been permanently deleted.',
    });

    render(<Profile />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Delete Account/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Delete Account/i }));

    // Confirmation alert is visible with clear warning
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText('Delete Account Permanently?')).toBeInTheDocument();
    expect(screen.getByText(/completely erase all of your data from our database/i)).toBeInTheDocument();

    // Cancel closes without calling API
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(deleteSpy).not.toHaveBeenCalled();

    // Re-open and confirm deletion
    fireEvent.click(screen.getByRole('button', { name: /Delete Account/i }));
    fireEvent.click(screen.getByRole('button', { name: /Okay, Delete All Data/i }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/login');
    });
    expect(localStorage.getItem('mediquee_token')).toBeNull();
  });
});
