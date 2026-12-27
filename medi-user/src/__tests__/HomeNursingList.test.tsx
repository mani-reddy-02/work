import { render, screen, fireEvent, waitFor } from './test-utils';
import { expect, test, describe, vi, beforeEach } from 'vitest';
import HomeNursingList from '../pages/HomeNursingList';
import { homeNursingApi } from '../lib/homeNursingApi';
import { paymentApi } from '../services/paymentService';
import * as scrollUtils from '../utils/scroll';
import React from 'react';

const mockServiceList = [
  {
    id: 'srv-1',
    name: 'General Nursing Care',
    code: 'GNC',
    category: 'General Care',
    description: 'Professional nursing care at home including vitals and medication.',
    duration: '12 Hours',
    basePrice: 1200,
    price: '₹1,200',
    numericPrice: 1200,
    requirements: 'Prescription',
    iconUrl: null,
    availableProvidersCount: 2,
  },
];

const mockHospitalList = [
  {
    hospitalId: 'hosp-1',
    hospitalName: 'Apollo Care Hospital',
    city: 'Hyderabad',
    area: 'Jubilee Hills',
    address: 'Road No 36, Jubilee Hills',
    phone: '9876543210',
    logoUrl: null,
    offeredPrice: '₹1,200',
    numericPrice: 1200,
    duration: '12 Hours',
    nurses: [{ id: 'nurse-1', name: 'Nurse Priya', designation: 'Senior RN' }],
  },
];

describe('HomeNursingList Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.setItem('mediquee_token', 'valid-test-token');
    vi.spyOn(homeNursingApi, 'getServices').mockResolvedValue({
      success: true,
      data: mockServiceList as any,
    });
    vi.spyOn(homeNursingApi, 'getCategories').mockResolvedValue({
      success: true,
      data: ['All Services', 'General Care'],
    });
    vi.spyOn(homeNursingApi, 'getServiceProviders').mockResolvedValue({
      success: true,
      data: mockHospitalList as any,
    });
    vi.spyOn(homeNursingApi, 'createBooking').mockResolvedValue({
      success: true,
      data: {
        id: 'booking-1',
        bookingNumber: 'MQ-HN-12345',
        status: 'CONFIRMED',
      } as any,
    });
  });

  test('renders page and services', async () => {
    const scrollSpy = vi.spyOn(scrollUtils, 'scrollToTop');
    render(<HomeNursingList />);
    expect(screen.getByText('Home Nursing')).toBeInTheDocument();

    const serviceButtons = await screen.findAllByText('Select Service');
    expect(serviceButtons.length).toBeGreaterThan(0);

    fireEvent.click(serviceButtons[0]);
    await waitFor(() => {
      expect(screen.getByText('Select Hospital / Nurse')).toBeInTheDocument();
    });
    expect(scrollSpy).toHaveBeenCalled();
  });

  test('booking submits address details and initiates PayU directly without Complete Payment screen', async () => {
    const payuSpy = vi.spyOn(paymentApi, 'initiatePayment').mockResolvedValue(undefined as any);
    render(<HomeNursingList />);

    // Select first service
    const serviceButtons = await screen.findAllByText('Select Service');
    fireEvent.click(serviceButtons[0]);

    // Should now be on HOSPITALS view
    await waitFor(() => {
      expect(screen.getByText('Select Hospital / Nurse')).toBeInTheDocument();
    });

    // Select first hospital
    const hospitalSelectButtons = screen.getAllByText('Select');
    fireEvent.click(hospitalSelectButtons[0]);

    // Should now be on FORM view with Address Setting open
    expect(screen.getByText('Patient Details & Date')).toBeInTheDocument();
    expect(screen.getByText('Service Address Setting')).toBeInTheDocument();

    // Fill form and address fields
    fireEvent.change(screen.getByPlaceholderText('Enter patient name'), { target: { value: 'Test Patient' } });
    fireEvent.change(screen.getByPlaceholderText('Enter phone number'), { target: { value: '1234567890' } });
    fireEvent.change(screen.getByPlaceholderText('Enter full address'), { target: { value: '123 Main St' } });
    fireEvent.change(screen.getByPlaceholderText('Enter city'), { target: { value: 'Tirupati' } });
    fireEvent.change(screen.getByPlaceholderText('6-digit pincode'), { target: { value: '517501' } });

    const submitBtn = screen.getByText('Proceed to Summary');
    const form = submitBtn.closest('form');
    if (form) {
      fireEvent.submit(form);
    } else {
      fireEvent.click(submitBtn);
    }

    // Should be on SUMMARY view with updated care location
    expect(await screen.findByText('Review Your Booking')).toBeInTheDocument();
    expect(screen.getByText(/Tirupati - 517501/)).toBeInTheDocument();

    // Proceed directly to Online Payment without intermediate payment screen
    const payuBtn = screen.getByRole('button', { name: /Confirm & Pay Online/i });
    fireEvent.click(payuBtn);

    expect(screen.queryByText('Complete Payment')).not.toBeInTheDocument();
    expect(screen.queryByText('Booking Confirmed')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(payuSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceType: 'HOME_NURSING',
          bookingId: 'booking-1',
        })
      );
    });
  });

  test('allows booking Home Nursing with Pay at Hospital without redirecting to online gateway', async () => {
    const createSpy = vi.spyOn(homeNursingApi, 'createBooking').mockResolvedValue({
      success: true,
      data: {
        id: 'booking-pah-1',
        bookingNumber: 'MQ-HN-PAH1',
        status: 'CONFIRMED',
        paymentStatus: 'PENDING',
        paymentMethod: 'PAY_AT_HOSPITAL',
        totalAmount: 1200,
      } as any,
    });
    const payuSpy = vi.spyOn(paymentApi, 'initiatePayment').mockResolvedValue(undefined as any);

    render(<HomeNursingList />);

    const serviceButtons = await screen.findAllByText('Select Service');
    fireEvent.click(serviceButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('Select Hospital / Nurse')).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByText('Select')[0]);

    fireEvent.change(screen.getByPlaceholderText('Enter patient name'), { target: { value: 'John Doe' } });
    fireEvent.change(screen.getByPlaceholderText('Enter phone number'), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByPlaceholderText('Enter full address'), { target: { value: 'Road No 10, Banjara Hills' } });

    const submitBtn = screen.getByText('Proceed to Summary');
    const form = submitBtn.closest('form');
    if (form) fireEvent.submit(form);
    else fireEvent.click(submitBtn);

    expect(await screen.findByText('Review Your Booking')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Pay at Hospital/i }));

    const confirmBtn = await screen.findByRole('button', { name: /Confirm Booking \(Pay at Hospital/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ paymentMethod: 'PAY_AT_HOSPITAL' }));
      expect(payuSpy).not.toHaveBeenCalled();
      expect(screen.getByText('Booking Confirmed')).toBeInTheDocument();
      expect(screen.getByText('Pay at Hospital (Cash / UPI)')).toBeInTheDocument();
    });
  });

  test('stays on review screen and displays error banner when backend booking fails', async () => {
    vi.spyOn(homeNursingApi, 'createBooking').mockResolvedValue({
      success: false,
      error: 'Hospital provider has no nurses available for this slot',
    });

    render(<HomeNursingList />);

    const serviceButtons = await screen.findAllByText('Select Service');
    fireEvent.click(serviceButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('Select Hospital / Nurse')).toBeInTheDocument();
    });

    const hospitalSelectButtons = screen.getAllByText('Select');
    fireEvent.click(hospitalSelectButtons[0]);

    fireEvent.change(screen.getByPlaceholderText('Enter patient name'), { target: { value: 'Test Patient' } });
    fireEvent.change(screen.getByPlaceholderText('Enter phone number'), { target: { value: '1234567890' } });
    fireEvent.change(screen.getByPlaceholderText('Enter full address'), { target: { value: '123 Main St' } });

    const submitBtn = screen.getByText('Proceed to Summary');
    const form = submitBtn.closest('form');
    if (form) fireEvent.submit(form);
    else fireEvent.click(submitBtn);

    const payuBtn = await screen.findByRole('button', { name: /Confirm & Pay Online/i });
    fireEvent.click(payuBtn);

    await waitFor(() => {
      expect(screen.getByText(/Hospital provider has no nurses available for this slot/i)).toBeInTheDocument();
    });

    // Confirm that fake booking was NOT shown
    expect(screen.queryByText('Booking Confirmed')).not.toBeInTheDocument();
    expect(screen.queryByText(/MQ-HN-001/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/mock-hn-/i)).not.toBeInTheDocument();
  });
});
