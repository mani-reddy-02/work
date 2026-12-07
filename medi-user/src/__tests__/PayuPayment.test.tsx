import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import PaymentStatus from '../pages/PaymentStatus';
import { paymentApi } from '../services/paymentService';

describe('PayU Integration (paymentService & PaymentStatus)', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('initiatePayment submits a hidden PayU POST form when backend selects gateway=payu', async () => {
    vi.spyOn(paymentApi, 'createPaymentOrder').mockResolvedValueOnce({
      success: true,
      data: {
        gateway: 'payu',
        orderId: 'MQTEST123456',
        amount: 50000,
        amountInINR: 500,
        currency: 'INR',
        keyId: 'XLOVD0',
        serviceType: 'OP_BOOKING',
        bookingId: 'booking-1',
        description: 'OP Consultation - Dr. Rao',
        receipt: 'payu_op_1',
        payu: {
          actionUrl: 'https://test.payu.in/_payment',
          fields: {
            key: 'XLOVD0',
            txnid: 'MQTEST123456',
            amount: '500.00',
            hash: 'abc123',
          },
        },
      },
    });

    const submitSpy = vi.spyOn(paymentApi, 'submitPayuHostedForm').mockImplementation(() => {});
    const onFailure = vi.fn();

    await paymentApi.initiatePayment({
      serviceType: 'OP_BOOKING',
      bookingId: 'booking-1',
      patientName: 'Ravi Kumar',
      patientPhone: '9876543210',
      patientEmail: 'ravi@example.com',
      serviceName: 'OP Consultation - Dr. Rao',
      onSuccess: vi.fn(),
      onFailure,
    });

    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(submitSpy).toHaveBeenCalledWith('https://test.payu.in/_payment', {
      key: 'XLOVD0',
      txnid: 'MQTEST123456',
      amount: '500.00',
      hash: 'abc123',
    });
    expect(onFailure).not.toHaveBeenCalled();
  });

  test('PaymentStatus renders verified Booking Confirmed state for paid PayU transaction', async () => {
    vi.spyOn(paymentApi, 'getPaymentStatus').mockResolvedValueOnce({
      success: true,
      data: {
        orderId: 'MQTEST123456',
        paymentId: '403993715532000111',
        serviceType: 'OP_BOOKING',
        bookingId: 'booking-1',
        amount: 500,
        currency: 'INR',
        status: 'PAID',
        method: 'PAYU_UPI',
        metadata: { description: 'OP Consultation - Dr. Rao' },
      },
    });

    render(
      <MemoryRouter initialEntries={['/payment/status?gateway=payu&status=success&txnid=MQTEST123456']}>
        <PaymentStatus />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Booking Confirmed')).toBeInTheDocument();
    });
    expect(screen.getByText('OP Consultation - Dr. Rao')).toBeInTheDocument();
    expect(screen.getByText('₹500.00')).toBeInTheDocument();
    expect(screen.getByText('403993715532000111')).toBeInTheDocument();
  });

  test('PaymentStatus renders failure state and retry link when PayU payment fails', async () => {
    vi.spyOn(paymentApi, 'getPaymentStatus').mockResolvedValueOnce({
      success: true,
      data: {
        orderId: 'MQFAIL123',
        serviceType: 'HOME_SAMPLE',
        bookingId: 'lab-booking-9',
        amount: 799,
        currency: 'INR',
        status: 'FAILED',
        failureReason: 'Transaction declined by bank',
      },
    });

    render(
      <MemoryRouter initialEntries={['/payment/status?gateway=payu&status=failed&txnid=MQFAIL123']}>
        <PaymentStatus />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Payment Failed or Cancelled')).toBeInTheDocument();
    });
    expect(screen.getByText('Transaction declined by bank')).toBeInTheDocument();
    const retryLink = screen.getByRole('link', { name: /Try Booking Again/i });
    expect(retryLink).toHaveAttribute('href', '/services/home-sample');
  });
});
