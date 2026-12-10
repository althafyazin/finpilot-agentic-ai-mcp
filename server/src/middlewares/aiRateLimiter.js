/**
 * Sliding-Window Rate Limiter Middleware for AI Endpoints (Phase 16).
 *
 * Prevents API abuse, credential brute-forcing, and runaway LLM token costs by
 * tracking request quotas per authenticated userId and per client IP address.
 */

const DEFAULT_WINDOW_MS = 60 * 1000; // 1 minute
const DEFAULT_MAX_REQUESTS = 20;     // 20 requests per minute

/**
 * Factory creating an isolated rate-limiter middleware instance.
 *
 * @param {Object} [options]
 * @param {number} [options.windowMs=60000] - Window size in milliseconds
 * @param {number} [options.maxRequests=20] - Max requests per window per key
 * @returns {Function} Express middleware
 */
function createAiRateLimiter(options = {}) {
  const windowMs = options.windowMs || DEFAULT_WINDOW_MS;
  const maxRequests = options.maxRequests || DEFAULT_MAX_REQUESTS;
  const hits = new Map();

  // Periodic cleanup to avoid unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of hits.entries()) {
      const recent = timestamps.filter((ts) => now - ts < windowMs);
      if (recent.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, recent);
      }
    }
  }, windowMs);
  if (cleanupTimer.unref) cleanupTimer.unref();

  const middleware = (req, res, next) => {
    const now = Date.now();
    const userKey = req.user?._id ? `user:${String(req.user._id)}` : null;
    const ipKey = `ip:${req.ip || req.connection?.remoteAddress || 'unknown'}`;

    const keysToCheck = userKey ? [userKey, ipKey] : [ipKey];

    let minRemaining = maxRequests;
    let oldestTs = now;

    for (const key of keysToCheck) {
      const timestamps = (hits.get(key) || []).filter((ts) => now - ts < windowMs);

      if (timestamps.length >= maxRequests) {
        const retryAfterSec = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000));
        res.setHeader('RateLimit-Limit', String(maxRequests));
        res.setHeader('RateLimit-Remaining', '0');
        res.setHeader('Retry-After', String(retryAfterSec));

        return res.status(429).json({
          success: false,
          message: `Too many AI requests. Rate limit of ${maxRequests} requests per ${Math.round(windowMs / 1000)}s exceeded. Try again in ${retryAfterSec}s.`,
        });
      }

      if (timestamps.length > 0 && timestamps[0] < oldestTs) {
        oldestTs = timestamps[0];
      }

      const remainingAfterThis = maxRequests - (timestamps.length + 1);
      if (remainingAfterThis < minRemaining) {
        minRemaining = remainingAfterThis;
      }

      timestamps.push(now);
      hits.set(key, timestamps);
    }

    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, minRemaining)));
    next();
  };

  middleware.resetStore = () => hits.clear();
  return middleware;
}

module.exports = {
  createAiRateLimiter,
  aiRateLimiter: createAiRateLimiter(),
};
