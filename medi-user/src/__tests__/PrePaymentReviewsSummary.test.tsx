import { render, screen, waitFor, fireEvent } from './test-utils';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import PrePaymentReviewsSummary from '../components/PrePaymentReviewsSummary';
import { reviewsApi } from '../lib/reviewsApi';

vi.mock('../lib/reviewsApi', () => ({
  reviewsApi: {
    getPublicReviews: vi.fn(),
  },
}));

describe('PrePaymentReviewsSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('renders average ratings and only reviews that include written feedback without patient labels', async () => {
    vi.mocked(reviewsApi.getPublicReviews).mockResolvedValue({
      success: true,
      data: {
        reviews: [
          {
            id: 'rev-1',
            rating: 5,
            categoryRatings: { communication: 5 },
            title: 'Very caring doctor',
            comment: 'Explained the diagnosis clearly and listened patiently.',
            isVerified: true,
            isAnonymous: false,
            displayName: 'Verified Patient',
            publishedAt: '2026-12-01T10:00:00.000Z',
            bookingType: 'OP_CONSULTATION',
            officialResponse: null,
          },
          {
            id: 'rev-2',
            rating: 4,
            categoryRatings: {},
            title: '',
            comment: '   ',
            isVerified: true,
            isAnonymous: false,
            displayName: 'Verified Patient',
            publishedAt: '2026-12-02T10:00:00.000Z',
            bookingType: 'OP_CONSULTATION',
            officialResponse: null,
          },
          {
            id: 'rev-3',
            rating: 5,
            categoryRatings: {},
            title: 'Short wait time',
            comment: 'Smooth OP check-in.',
            isVerified: true,
            isAnonymous: false,
            displayName: 'Verified Patient',
            publishedAt: '2026-12-03T10:00:00.000Z',
            bookingType: 'OP_CONSULTATION',
            officialResponse: null,
          },
          {
            id: 'rev-4',
            rating: 5,
            categoryRatings: {},
            title: 'Helpful staff',
            comment: 'Clear follow-up instructions.',
            isVerified: true,
            isAnonymous: false,
            displayName: 'Verified Patient',
            publishedAt: '2026-12-04T10:00:00.000Z',
            bookingType: 'OP_CONSULTATION',
            officialResponse: null,
          },
        ],
        pagination: { page: 1, limit: 10, totalCount: 4, totalPages: 1 },
        aggregate: {
          averageRating: 4.8,
          totalReviews: 4,
          distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 3 },
          categoryAverages: { communication: 5 },
          positiveCount: 4,
          neutralCount: 0,
          negativeCount: 0,
        },
      },
    });

    render(
      <PrePaymentReviewsSummary
        targetType="DOCTOR"
        targetId="doc-123"
        providerName="Dr. Sharma"
        rating={4.8}
        reviewCount={4}
        defaultVisibleCount={2}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Very caring doctor')).toBeInTheDocument();
    });

    // Average ratings shown
    expect(screen.getByText('4.8')).toBeInTheDocument();
    expect(screen.getByText(/communication:/i)).toBeInTheDocument();

    // Feedback cards shown (2 initially since rating-only rev-2 was filtered out before slicing)
    expect(
      screen.getByText('Explained the diagnosis clearly and listened patiently.')
    ).toBeInTheDocument();
    expect(screen.getByText('Short wait time')).toBeInTheDocument();

    // Rating-only review omitted, and no "Verified Patient" card labels
    expect(screen.queryByText(/Rated 4 out of 5 stars/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Verified Patient')).not.toBeInTheDocument();

    // Show more reveals the 3rd written feedback review
    expect(screen.queryByText('Helpful staff')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show More Reviews \(1 more\)/i }));
    expect(screen.getByText('Helpful staff')).toBeInTheDocument();
  });

  test('shows only average ratings when all reviews lack written feedback', async () => {
    vi.mocked(reviewsApi.getPublicReviews).mockResolvedValue({
      success: true,
      data: {
        reviews: [
          {
            id: 'rev-only-1',
            rating: 3,
            categoryRatings: { timeAndPunctuality: 3.5 },
            title: '',
            comment: '',
            isVerified: true,
            isAnonymous: false,
            displayName: 'Verified Patient',
            publishedAt: '2026-12-08T10:00:00.000Z',
            bookingType: 'OP_CONSULTATION',
            officialResponse: null,
          },
        ],
        pagination: { page: 1, limit: 10, totalCount: 1, totalPages: 1 },
        aggregate: {
          averageRating: 3.5,
          totalReviews: 1,
          distribution: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 },
          categoryAverages: { timeAndPunctuality: 3.5 },
          positiveCount: 0,
          neutralCount: 1,
          negativeCount: 0,
        },
      },
    });

    render(
      <PrePaymentReviewsSummary
        targetType="DOCTOR"
        targetId="doc-5"
        providerName="Doctor5"
        rating={3.5}
        reviewCount={1}
        defaultVisibleCount={2}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('3.5')).toBeInTheDocument();
    });

    expect(screen.queryByText('Verified Patient')).not.toBeInTheDocument();
    expect(screen.queryByText(/Rated \d+ out of 5 stars/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show More Reviews/i })).not.toBeInTheDocument();
  });
});
