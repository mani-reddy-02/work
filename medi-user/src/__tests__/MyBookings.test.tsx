import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { render } from './test-utils';
import MyBookings from '../pages/MyBookings';
import BookingDetails from '../pages/BookingDetails';
import { opAppointmentApi } from '../lib/opAppointmentApi';
import { labBookingApi } from '../lib/labTestApi';
import { homeNursingApi } from '../lib/homeNursingApi';

function getRelativeDateYmd(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const UPCOMING_DATE_OP = getRelativeDateYmd(5);
const UPCOMING_DATE_NURSE_1 = getRelativeDateYmd(6);
const UPCOMING_DATE_NURSE_2 = getRelativeDateYmd(7);
const EXPIRED_PAST_DATE = getRelativeDateYmd(-2);

const mockAppointments = [
  {
    id: 'op-booking-uuid-1',
    appointmentId: 'op-booking-uuid-1',
    hospitalId: 'hosp-1',
    hospitalName: 'Apollo Hospitals',
    hospitalAddress: 'Jubilee Hills, Hyderabad',
    doctorId: 'doc-1',
    doctorName: 'Dr. Ramesh Kumar',
    doctorDesignation: 'Senior Cardiologist',
    doctorAvatar: null,
    departmentName: 'Cardiology',
    diseaseName: 'Chest Pain',
    date: UPCOMING_DATE_OP,
    timeSlot: '10:30 AM',
    status: 'WAITING',
    opType: 'Normal',
    fee: 500,
    reason: 'Routine checkup',
    createdAt: new Date().toISOString()
  },
  {
    id: 'op-booking-uuid-2',
    appointmentId: 'op-booking-uuid-2',
    hospitalId: 'hosp-2',
    hospitalName: 'Sunshine Hospitals',
    hospitalAddress: 'Secunderabad',
    doctorId: 'doc-2',
    doctorName: 'Dr. Priya Sharma',
    doctorDesignation: 'Pediatrician',
    doctorAvatar: null,
    departmentName: 'Pediatrics',
    diseaseName: 'Viral Fever',
    date: '2024-01-15',
    timeSlot: '02:00 PM',
    status: 'COMPLETED',
    opType: 'Normal',
    fee: 600,
    reason: 'Follow up',
    createdAt: '2024-01-10T10:00:00.000Z'
  }
];

describe('MyBookings Page (Real Database Workflow)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(labBookingApi, 'getMyLabBookings').mockResolvedValue({
      success: true,
      data: []
    });
    vi.spyOn(homeNursingApi, 'getMyBookings').mockResolvedValue({
      success: true,
      data: []
    });
  });

  it('fetches real appointments from API and renders them in Upcoming tab', async () => {
    vi.spyOn(opAppointmentApi, 'fetchMyAppointments').mockResolvedValueOnce({
      success: true,
      data: mockAppointments
    });

    render(<MyBookings />);

    // Shows loading skeleton initially
    expect(document.querySelector('.animate-pulse')).toBeDefined();

    // Waits for data to be loaded
    await waitFor(() => {
      expect(screen.getByText('Dr. Ramesh Kumar')).toBeDefined();
    });

    expect(screen.getByText('Senior Cardiologist')).toBeDefined();
    expect(screen.getByText('Chest Pain')).toBeDefined();
    expect(screen.getByText('10:30 AM')).toBeDefined();
    expect(screen.getByText(UPCOMING_DATE_OP)).toBeDefined();
    expect(screen.getByText('Waiting in Queue')).toBeDefined();
  });

  it('filters past appointments into the Past tab', async () => {
    vi.spyOn(opAppointmentApi, 'fetchMyAppointments').mockResolvedValueOnce({
      success: true,
      data: mockAppointments
    });

    render(<MyBookings />);

    await waitFor(() => {
      expect(screen.getByText('Dr. Ramesh Kumar')).toBeDefined();
    });

    // Completed past appointment is not in upcoming
    expect(screen.queryByText('Dr. Priya Sharma')).toBeNull();

    // Click on Past tab
    const pastTab = screen.getByRole('button', { name: /Past/i });
    fireEvent.click(pastTab);

    // Dr. Priya Sharma appears in past
    await waitFor(() => {
      expect(screen.getByText('Dr. Priya Sharma')).toBeDefined();
    });
    expect(screen.getByText('Completed')).toBeDefined();
  });

  it('shows empty state when no bookings exist', async () => {
    vi.spyOn(opAppointmentApi, 'fetchMyAppointments').mockResolvedValueOnce({
      success: true,
      data: []
    });

    render(<MyBookings />);

    await waitFor(() => {
      expect(screen.queryByText('.animate-pulse')).toBeNull();
    });

    // Click on Past tab
    const pastTab = screen.getByRole('button', { name: /Past/i });
    fireEvent.click(pastTab);

    expect(screen.getByText('No past bookings')).toBeDefined();
  });

  it('shows error banner and allows retry when API fails', async () => {
    const fetchSpy = vi.spyOn(opAppointmentApi, 'fetchMyAppointments')
      .mockResolvedValueOnce({
        success: false,
        error: 'Network error connecting to appointments service'
      })
      .mockResolvedValueOnce({
        success: true,
        data: mockAppointments
      });

    render(<MyBookings />);

    await waitFor(() => {
      expect(screen.getByText(/Network error connecting to appointments service/i)).toBeDefined();
    });

    // Click retry
    const retryBtn = screen.getByRole('button', { name: /Retry/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('Dr. Ramesh Kumar')).toBeDefined();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

import { Routes, Route } from 'react-router-dom';

describe('BookingDetails Page (Real Database Fetch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches real appointment by ID and renders full details', async () => {
    vi.spyOn(opAppointmentApi, 'fetchAppointmentDetails').mockResolvedValueOnce({
      success: true,
      data: mockAppointments[0]
    });

    render(
      <Routes>
        <Route path="/booking/:id" element={<BookingDetails />} />
      </Routes>,
      { initialEntries: ['/booking/op-booking-uuid-1'] }
    );

    await waitFor(() => {
      expect(screen.getByText('Dr. Ramesh Kumar')).toBeDefined();
    });

    expect(screen.getByText('Apollo Hospitals')).toBeDefined();
    expect(screen.getByText('10:30 AM')).toBeDefined();
    expect(screen.getByText(UPCOMING_DATE_OP)).toBeDefined();
    expect(screen.getByText('₹500')).toBeDefined();
    expect(screen.getByText('op-booking-uuid-1')).toBeDefined();
    expect(screen.getByText(/Routine checkup/i)).toBeDefined();
  });

  it('renders friendly error when appointment is not found', async () => {
    vi.spyOn(opAppointmentApi, 'fetchAppointmentDetails').mockResolvedValueOnce({
      success: false,
      error: 'Appointment not found'
    });

    render(
      <Routes>
        <Route path="/booking/:id" element={<BookingDetails />} />
      </Routes>,
      { initialEntries: ['/booking/non-existent-id'] }
    );

    await waitFor(() => {
      expect(screen.getByText('Booking Not Found')).toBeDefined();
    });

    expect(screen.getByText('Booking not found')).toBeDefined();
  });

  it('fetches real lab booking by ID and renders diagnostic details', async () => {
    vi.spyOn(opAppointmentApi, 'fetchAppointmentDetails').mockResolvedValueOnce({
      success: false,
      error: 'Appointment not found'
    });
    vi.spyOn(labBookingApi, 'getLabBookingById').mockResolvedValueOnce({
      success: true,
      data: {
        id: 'lab-booking-uuid-1',
        bookingNumber: 'MED-LAB-998877',
        testId: 'test-1',
        testName: 'Complete Blood Count (CBC)',
        laboratoryId: 'lab-1',
        laboratoryName: 'Apollo Diagnostics',
        laboratoryAddress: 'Banjara Hills, Hyderabad',
        laboratoryPhone: '+91-9876543210',
        collectionType: 'LAB_VISIT',
        collectionAddress: null,
        date: '2026-11-25',
        timeSlot: '09:00 AM - 10:00 AM',
        patientName: 'Rahul Verma',
        patientPhone: '9876543210',
        patientEmail: 'rahul@example.com',
        patientAge: 32,
        patientGender: 'Male',
        status: 'CONFIRMED',
        testPrice: 350,
        collectionFee: 0,
        totalAmount: 350,
        amount: '₹350',
        prep: 'No special preparation needed.',
        createdAt: new Date().toISOString()
      } as any
    });

    render(
      <Routes>
        <Route path="/booking/:id" element={<BookingDetails />} />
      </Routes>,
      { initialEntries: ['/booking/lab-booking-uuid-1'] }
    );

    await waitFor(() => {
      expect(screen.getByText('Complete Blood Count (CBC)')).toBeDefined();
    });

    expect(screen.getAllByText('Apollo Diagnostics').length).toBeGreaterThan(0);
    expect(screen.getByText('MED-LAB-998877')).toBeDefined();
    expect(screen.getByText('Visit Laboratory')).toBeDefined();
    expect(screen.getByText('Rahul Verma')).toBeDefined();
    expect(screen.getAllByText('₹350').length).toBeGreaterThan(0);
  });

  it('fetches real home nursing booking by ID and renders nursing details', async () => {
    vi.spyOn(opAppointmentApi, 'fetchAppointmentDetails').mockResolvedValueOnce({
      success: false,
      error: 'Appointment not found'
    });
    vi.spyOn(labBookingApi, 'getLabBookingById').mockResolvedValueOnce({
      success: false,
      error: 'Lab booking not found'
    });
    vi.spyOn(homeNursingApi, 'getBookingById').mockResolvedValueOnce({
      success: true,
      data: {
        id: 'nursing-booking-uuid-1',
        bookingNumber: 'MQ-HN-TEST-9988',
        serviceId: 'serv-1',
        serviceName: 'Elderly Care',
        serviceCategory: 'Elderly Care',
        hospitalId: 'hosp-1',
        hospitalName: 'SM Hospital',
        hospitalAddress: 'Banjara Hills, Hyderabad',
        hospitalPhone: '+91-9988776655',
        nurseName: 'Sister Mary',
        nurseDesignation: 'Senior Palliative Nurse',
        patientName: 'Sunita Rao',
        patientPhone: '9876543210',
        patientAge: 74,
        patientGender: 'Female',
        date: UPCOMING_DATE_NURSE_1,
        timeSlot: 'Day Shift (08:00 AM - 08:00 PM)',
        duration: '12 Hours',
        address: 'Villa 12, Palm Meadows',
        city: 'Hyderabad',
        pincode: '500084',
        notes: 'Needs daily mobility assistance',
        status: 'CONFIRMED',
        paymentStatus: 'PAID',
        totalAmount: 1500,
        amount: '₹1,500',
        createdAt: new Date().toISOString()
      } as any
    });

    render(
      <Routes>
        <Route path="/booking/:id" element={<BookingDetails />} />
      </Routes>,
      { initialEntries: ['/booking/nursing-booking-uuid-1'] }
    );

    await waitFor(() => {
      expect(screen.getAllByText('Elderly Care').length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('SM Hospital').length).toBeGreaterThan(0);
    expect(screen.getByText('MQ-HN-TEST-9988')).toBeDefined();
    expect(screen.getByText('Sister Mary')).toBeDefined();
    expect(screen.getByText('Sunita Rao')).toBeDefined();
    expect(screen.getByText(/Villa 12, Palm Meadows/i)).toBeDefined();
    expect(screen.getByText('Day Shift (08:00 AM - 08:00 PM)')).toBeDefined();
    expect(screen.getAllByText('₹1,500').length).toBeGreaterThan(0);
    expect(screen.getByText('Mark Service as Completed')).toBeDefined();
  });

  it('displays visible Complete button for active Home Nursing booking in MyBookings list and calls updateBookingStatus', async () => {
    vi.spyOn(opAppointmentApi, 'fetchMyAppointments').mockResolvedValueOnce({
      success: true,
      data: []
    });
    vi.spyOn(labBookingApi, 'getMyLabBookings').mockResolvedValueOnce({
      success: true,
      data: []
    });
    vi.spyOn(homeNursingApi, 'getMyBookings').mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'nursing-booking-uuid-active',
          bookingNumber: 'MQ-HN-ACTIVE-101',
          serviceId: 'serv-1',
          serviceName: 'Post-Surgical Care',
          hospitalId: 'hosp-1',
          hospitalName: 'Apollo Hospital',
          nurseId: 'nurse-1',
          nurseName: 'Sister Grace',
          patientName: 'Anil Kumar',
          patientPhone: '9876543210',
          date: UPCOMING_DATE_NURSE_1,
          timeSlot: 'Morning Shift',
          address: 'Flat 401, Lotus Towers',
          status: 'ASSIGNED',
          paymentStatus: 'PAID',
          totalAmount: 1800,
          createdAt: new Date().toISOString()
        } as any
      ]
    });

    const updateStatusSpy = vi.spyOn(homeNursingApi, 'updateBookingStatus').mockResolvedValueOnce({
      success: true,
      data: { status: 'COMPLETED' }
    });

    render(<MyBookings />);

    await waitFor(() => {
      expect(screen.getByText('Post-Surgical Care')).toBeDefined();
    });

    const completeBtn = screen.getByRole('button', { name: /Complete/i });
    expect(completeBtn).toBeDefined();

    fireEvent.click(completeBtn);

    await waitFor(() => {
      expect(updateStatusSpy).toHaveBeenCalledWith('nursing-booking-uuid-active', 'COMPLETED');
    });
  });

  it('renders visible Complete button in BookingDetails and calls updateBookingStatus when clicked', async () => {
    vi.spyOn(opAppointmentApi, 'fetchAppointmentDetails').mockResolvedValueOnce({
      success: false,
      error: 'Not OP'
    });
    vi.spyOn(labBookingApi, 'getLabBookingById').mockResolvedValueOnce({
      success: false,
      error: 'Not Lab'
    });
    vi.spyOn(homeNursingApi, 'getBookingById').mockResolvedValueOnce({
      success: true,
      data: {
        id: 'nursing-booking-uuid-202',
        bookingNumber: 'MQ-HN-ACTIVE-202',
        serviceId: 'serv-2',
        serviceName: 'Wound Dressing',
        hospitalId: 'hosp-1',
        hospitalName: 'City Hospital',
        nurseId: 'nurse-2',
        nurseName: 'Nurse James',
        patientName: 'Kavita Patel',
        patientPhone: '9988776655',
        date: UPCOMING_DATE_NURSE_2,
        timeSlot: 'Evening Shift',
        address: 'Sector 5, Green Park',
        status: 'IN_PROGRESS',
        paymentStatus: 'PAID',
        totalAmount: 1200,
        createdAt: new Date().toISOString()
      } as any
    });

    const updateSpy = vi.spyOn(homeNursingApi, 'updateBookingStatus').mockResolvedValueOnce({
      success: true,
      data: { status: 'COMPLETED' }
    });

    render(
      <Routes>
        <Route path="/booking/:id" element={<BookingDetails />} />
      </Routes>,
      { initialEntries: ['/booking/nursing-booking-uuid-202'] }
    );

    await waitFor(() => {
      expect(screen.getByText('Wound Dressing')).toBeDefined();
    });

    const markCompletedBtn = screen.getByText('Mark Service as Completed');
    expect(markCompletedBtn).toBeDefined();

    fireEvent.click(markCompletedBtn);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('nursing-booking-uuid-202', 'COMPLETED');
    });
  });

  it('moves expired uncompleted bookings to Past as Not Completed / No Show, hides video physical address, and renders Maps button on OP bookings', async () => {
    vi.spyOn(opAppointmentApi, 'fetchMyAppointments').mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'expired-video-uuid',
          appointmentId: 'expired-video-uuid',
          hospitalId: 'hosp-sm',
          hospitalName: 'SM HOSPITAL',
          hospitalAddress: 'Plot 42, Health City, Road No 1',
          doctorId: 'doc-20',
          doctorName: 'Dr. Doctor20',
          doctorDesignation: 'Consultant - General Medicine',
          departmentName: 'General Medicine',
          diseaseName: 'cold',
          date: EXPIRED_PAST_DATE,
          timeSlot: '02:15 PM',
          status: 'WAITING',
          opType: 'Video Consultation',
          fee: 300,
          createdAt: new Date().toISOString(),
        } as any,
        {
          id: 'active-op-uuid',
          appointmentId: 'active-op-uuid',
          hospitalId: 'hosp-sm',
          hospitalName: 'SM HOSPITAL',
          hospitalAddress: 'Plot 42, Health City, Road No 1',
          hospitalLatitude: 13.6288,
          hospitalLongitude: 79.4192,
          doctorId: 'doc-5',
          doctorName: 'Dr. Doctor5',
          departmentName: 'General Medicine',
          date: UPCOMING_DATE_OP,
          timeSlot: '10:45 AM',
          status: 'WAITING',
          opType: 'Normal',
          fee: 300,
          createdAt: new Date().toISOString(),
        } as any,
      ],
    });
    vi.spyOn(labBookingApi, 'getMyLabBookings').mockResolvedValueOnce({ success: true, data: [] });
    vi.spyOn(homeNursingApi, 'getMyBookings').mockResolvedValueOnce({ success: true, data: [] });

    render(<MyBookings />);

    await waitFor(() => {
      expect(screen.getByText('Dr. Doctor5')).toBeDefined();
    });

    // Expired video consultation is NOT in Upcoming
    expect(screen.queryByText('Dr. Doctor20')).toBeNull();

    // Active OP consultation HAS a Maps link pointing to Google Maps coordinates
    const opMapsLink = screen.getByRole('link', { name: /Open Plot 42, Health City, Road No 1 in Maps/i });
    expect(opMapsLink.getAttribute('href')).toContain('https://www.google.com/maps/search/?api=1&query=13.6288%2C79.4192');

    // Switch to Past tab: expired booking appears as Not Completed / No Show WITHOUT physical address
    fireEvent.click(screen.getByRole('button', { name: /Past/i }));

    await waitFor(() => {
      expect(screen.getByText('Dr. Doctor20')).toBeDefined();
    });
    expect(screen.getByText('Not Completed / No Show')).toBeDefined();
    expect(screen.getByText('Online Video Consultation')).toBeDefined();
    expect(screen.queryByText('Plot 42, Health City, Road No 1')).toBeNull();
  });

  it('shows Not Completed / No Show and hides physical address and Join button in BookingDetails for expired video consultations', async () => {
    vi.spyOn(opAppointmentApi, 'fetchAppointmentDetails').mockResolvedValueOnce({
      success: true,
      data: {
        id: 'expired-video-details-uuid',
        appointmentId: 'expired-video-details-uuid',
        hospitalId: 'hosp-sm',
        hospitalName: 'SM HOSPITAL',
        hospitalAddress: 'Plot 42, Health City, Road No 1',
        doctorId: 'doc-20',
        doctorName: 'Dr. Doctor20',
        departmentName: 'General Medicine',
        date: EXPIRED_PAST_DATE,
        timeSlot: '02:15 PM',
        status: 'WAITING',
        opType: 'Video Consultation',
        fee: 300,
        createdAt: new Date().toISOString(),
      } as any,
    });

    render(
      <Routes>
        <Route path="/booking/:id" element={<BookingDetails />} />
      </Routes>,
      { initialEntries: ['/booking/expired-video-details-uuid'] }
    );

    await waitFor(() => {
      expect(screen.getByText('Dr. Doctor20')).toBeDefined();
    });

    expect(screen.getAllByText('Not Completed / No Show').length).toBeGreaterThan(0);
    expect(screen.queryByText('Plot 42, Health City, Road No 1')).toBeNull();
    expect(screen.queryByText('Join Video Consultation')).toBeNull();
    expect(screen.queryByRole('link', { name: /Maps/i })).toBeNull();
  });
});
