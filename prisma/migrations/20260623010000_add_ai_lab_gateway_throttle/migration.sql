-- Add AI Lab gateway breaker scope for persistent circuit breaker tracking.
ALTER TYPE "SecurityThrottleScope" ADD VALUE IF NOT EXISTS 'AI_LAB_GATEWAY';
