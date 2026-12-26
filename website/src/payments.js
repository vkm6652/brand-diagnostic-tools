'use strict';

function paymentStatus() {
  const liveKeys = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  return {
    provider: 'razorpay',
    liveConfigured: liveKeys,
    liveCheckout: false,
    mode: 'stub',
    message: liveKeys
      ? 'Razorpay keys are present, but live checkout is still stubbed in this version. Use the labelled test unlock to finish locally.'
      : 'Live Razorpay is not configured. Use the labelled test unlock to finish this flow locally without keys.'
  };
}

function createTestUnlock() {
  return {
    ok: true,
    paymentRef: `test-unlock-${Date.now()}`,
    mode: 'test'
  };
}

module.exports = {
  paymentStatus,
  createTestUnlock
};
