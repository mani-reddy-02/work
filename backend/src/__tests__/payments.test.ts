import assert from 'assert';
import crypto from 'crypto';
import { PaymentsService } from '../modules/payments/payments.service';

async function runPaymentTests() {
  console.log('🧪 Starting Payments & Security Cryptographic Verification Tests...');
  const mockSecret = 'test_razorpay_secret_123456789';
  const originalSecret = process.env.RAZORPAY_KEY_SECRET;
  const originalWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

  process.env.RAZORPAY_KEY_SECRET = mockSecret;
  process.env.RAZORPAY_WEBHOOK_SECRET = mockSecret;

  try {
    // 1. Valid Signature Test
    const orderId = 'order_DAE9401284';
    const paymentId = 'pay_9148204812';
    const validSignature = crypto
      .createHmac('sha256', mockSecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const isValid = PaymentsService.verifySignature(orderId, paymentId, validSignature, mockSecret);
    assert.strictEqual(isValid, true, 'Valid signature must pass timingSafeEqual verification');
    console.log('✔ Passed: Valid Razorpay HMAC-SHA256 signature verification');

    // 2. Tampered Signature Test
    const forgedSignature = 'f'.repeat(64);
    const isForgedValid = PaymentsService.verifySignature(orderId, paymentId, forgedSignature, mockSecret);
    assert.strictEqual(isForgedValid, false, 'Forged signature must be rejected');
    console.log('✔ Passed: Forged signature rejection');

    // 3. Webhook Signature Test
    const rawPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_123456',
            order_id: 'order_123456',
            amount: 50000
          }
        }
      }
    });

    const validWebhookSig = crypto
      .createHmac('sha256', mockSecret)
      .update(rawPayload)
      .digest('hex');

    const isWebhookValid = PaymentsService.verifyWebhookSignature(rawPayload, validWebhookSig, mockSecret);
    assert.strictEqual(isWebhookValid, true, 'Valid webhook signature must pass');
    console.log('✔ Passed: Webhook payload cryptographic verification');

    // 4. Tampered Webhook Test
    const isTamperedWebhookValid = PaymentsService.verifyWebhookSignature(rawPayload, '0'.repeat(64), mockSecret);
    assert.strictEqual(isTamperedWebhookValid, false, 'Tampered webhook must be rejected');
    console.log('✔ Passed: Tampered webhook rejection');

    // 5. PayU Request SHA-512 Hash Generation Test
    const payuKey = 'XLOVD0';
    const payuSalt = 'test_payu_salt_123456';
    const reqFields = {
      key: payuKey,
      txnid: 'MQ123456789ABCDEF',
      amount: '500.00',
      productinfo: 'OP Consultation',
      firstname: 'Ravi',
      email: 'ravi@example.com',
      udf1: 'OP_BOOKING',
      udf2: 'booking-uuid-1',
      udf3: 'user-uuid-1',
      udf4: 'https://mediquee.in',
      udf5: '',
    };
    const expectedPayuReqHash = crypto
      .createHash('sha512')
      .update(
        `${reqFields.key}|${reqFields.txnid}|${reqFields.amount}|${reqFields.productinfo}|${reqFields.firstname}|${reqFields.email}|${reqFields.udf1}|${reqFields.udf2}|${reqFields.udf3}|${reqFields.udf4}|${reqFields.udf5}||||||${payuSalt}`,
        'utf8'
      )
      .digest('hex')
      .toLowerCase();
    const actualPayuReqHash = PaymentsService.generatePayuRequestHash(reqFields, payuSalt);
    assert.strictEqual(actualPayuReqHash, expectedPayuReqHash, 'PayU request SHA-512 hash must match official 17-part pipe formula');
    console.log('✔ Passed: PayU Hosted SHA-512 request hash generation');

    // 6. PayU Reverse SHA-512 Response Hash Verification (Standard + additional_charges)
    const payuCallbackPayload = {
      key: payuKey,
      txnid: reqFields.txnid,
      amount: reqFields.amount,
      productinfo: reqFields.productinfo,
      firstname: reqFields.firstname,
      email: reqFields.email,
      status: 'success',
      udf1: reqFields.udf1,
      udf2: reqFields.udf2,
      udf3: reqFields.udf3,
      udf4: reqFields.udf4,
      udf5: reqFields.udf5,
      hash: '',
    };
    payuCallbackPayload.hash = crypto
      .createHash('sha512')
      .update(
        `${payuSalt}|${payuCallbackPayload.status}||||||${payuCallbackPayload.udf5}|${payuCallbackPayload.udf4}|${payuCallbackPayload.udf3}|${payuCallbackPayload.udf2}|${payuCallbackPayload.udf1}|${payuCallbackPayload.email}|${payuCallbackPayload.firstname}|${payuCallbackPayload.productinfo}|${payuCallbackPayload.amount}|${payuCallbackPayload.txnid}|${payuCallbackPayload.key}`,
        'utf8'
      )
      .digest('hex')
      .toLowerCase();

    assert.strictEqual(
      PaymentsService.verifyPayuResponseHash(payuCallbackPayload, payuKey, payuSalt),
      true,
      'Valid PayU reverse SHA-512 hash must verify'
    );
    assert.strictEqual(
      PaymentsService.verifyPayuResponseHash({ ...payuCallbackPayload, amount: '1.00' }, payuKey, payuSalt),
      false,
      'Tampered PayU amount must fail reverse hash verification'
    );

    const payuWithCharges = {
      ...payuCallbackPayload,
      additional_charges: '10.00',
      hash: crypto
        .createHash('sha512')
        .update(
          `10.00|${payuSalt}|${payuCallbackPayload.status}||||||${payuCallbackPayload.udf5}|${payuCallbackPayload.udf4}|${payuCallbackPayload.udf3}|${payuCallbackPayload.udf2}|${payuCallbackPayload.udf1}|${payuCallbackPayload.email}|${payuCallbackPayload.firstname}|${payuCallbackPayload.productinfo}|${payuCallbackPayload.amount}|${payuCallbackPayload.txnid}|${payuCallbackPayload.key}`,
          'utf8'
        )
        .digest('hex')
        .toLowerCase(),
    };
    assert.strictEqual(
      PaymentsService.verifyPayuResponseHash(payuWithCharges, payuKey, payuSalt),
      true,
      'PayU reverse hash with additional_charges must verify'
    );
    console.log('✔ Passed: PayU Hosted reverse SHA-512 hash & tamper checks');

    // 7. Safe Frontend Origin Redirect Guard
    assert.strictEqual(
      PaymentsService.resolveSafeFrontendOrigin('https://mediquee.in'),
      'https://mediquee.in',
      'Trusted mediquee.in origin should be preserved'
    );
    const evilResolved = PaymentsService.resolveSafeFrontendOrigin('https://evil-phishing.example.com');
    assert.ok(!evilResolved.includes('evil-phishing'), 'Untrusted redirect origin must be blocked');
    console.log('✔ Passed: Open-redirect protection on PayU return URL');

    console.log('\n🎉 ALL Payment Security & Cryptographic Tests Passed Successfully!\n');
  } finally {
    process.env.RAZORPAY_KEY_SECRET = originalSecret;
    process.env.RAZORPAY_WEBHOOK_SECRET = originalWebhookSecret;
  }
}

runPaymentTests().catch(err => {
  console.error('❌ Payment test failed:', err);
  process.exit(1);
});
