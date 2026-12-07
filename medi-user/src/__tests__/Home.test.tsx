import { render, screen, fireEvent } from './test-utils';
import { expect, test, describe } from 'vitest';
import Home from '../pages/Home';
import { BrowserRouter } from 'react-router-dom';
import React from 'react';

// Wrapper for isolated components
const renderHome = () => render(<Home />);

describe('Home Component', () => {
  test('renders top booking carousel and confirms emergency tile is removed', () => {
    renderHome();
    // 4 Booking carousel slides in top banner
    expect(screen.getAllByText('Book Now').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Book Video Consultation')).toBeInTheDocument();
    expect(screen.getByText('Book Lab Test')).toBeInTheDocument();
    expect(screen.getByText('Book Home Sample Collection')).toBeInTheDocument();

    // Emergency tile should be completely removed from Home
    expect(screen.queryByText('Emergency')).not.toBeInTheDocument();
    expect(screen.queryByText(/Immediate ambulance dispatch/i)).not.toBeInTheDocument();
  });

  test('renders quick services with correct links', () => {
    renderHome();
    expect(screen.getByText('Quick Services')).toBeInTheDocument();
    
    // Check links
    expect(screen.getByText('OP Booking').closest('a')).toHaveAttribute('href', '/specialties?type=hospital-op');
    expect(screen.getByText('Video Consultation').closest('a')).toHaveAttribute('href', '/specialties?type=doctor');
    expect(screen.getByText('Insurances').closest('a')).toHaveAttribute('href', '/services/insurance');
    expect(screen.getByText('Home Nursing').closest('a')).toHaveAttribute('href', '/services/home-nursing');
    expect(screen.getByText('Lab Tests').closest('a')).toHaveAttribute('href', '/services/lab-tests');
    expect(screen.getByText('Home Sample').closest('a')).toHaveAttribute('href', '/services/home-sample');
  });

  test('renders Consult Top Specialists section', () => {
    renderHome();
    expect(screen.getByText('Consult Top Specialists')).toBeInTheDocument();
    expect(screen.getByText('Cardiology')).toBeInTheDocument();
    expect(screen.getByText('Dermatology')).toBeInTheDocument();
    expect(screen.getByText('Pediatrics')).toBeInTheDocument();

    const viewAllLinks = screen.getAllByText(/View All/i);
    const viewAllLink = viewAllLinks.find(el => el.closest('a')?.getAttribute('href') === '/specialties?type=doctor')?.closest('a');
    expect(viewAllLink).toHaveAttribute('href', '/specialties?type=doctor');

    const cardioLink = screen.getByText('Cardiology').closest('a');
    expect(cardioLink).toHaveAttribute('href', '/specialties?type=doctor&category=Cardiology');
  });

  test('renders Browse Departments section replacing emergency tile', () => {
    renderHome();
    expect(screen.getByText('Browse Departments')).toBeInTheDocument();
    expect(screen.queryByText('Emergency')).not.toBeInTheDocument();
  });

  test('toggles FAQ items', () => {
    renderHome();
    expect(screen.getByText('Frequently Asked Questions')).toBeInTheDocument();
    
    const firstQ = screen.getByText('How do I book a video consultation?');
    expect(firstQ).toBeInTheDocument();
    
    // initially answer should not be present
    const answerText = 'Choose Video Consultation, select a doctor, choose an available slot and confirm your consultation.';
    expect(screen.queryByText(answerText)).not.toBeInTheDocument();
    
    // Click to expand
    fireEvent.click(firstQ);
    expect(screen.getByText(answerText)).toBeInTheDocument();
    
    // Click to collapse
    fireEvent.click(firstQ);
    expect(screen.queryByText(answerText)).not.toBeInTheDocument();
  });

  test('renders desktop-only floating AI button on home page linking to /ai', () => {
    renderHome();
    const aiButton = screen.getByRole('link', { name: /Chat with MediAI Assistant/i });
    expect(aiButton).toHaveAttribute('href', '/ai');
    expect(aiButton).toHaveClass('hidden', 'md:flex', 'fixed', 'bottom-6', 'right-6');
    expect(aiButton.querySelector('.rounded-full')).toBeInTheDocument();
  });


});
