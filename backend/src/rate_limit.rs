use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const MAX_TRACKED_BUCKETS: usize = 4096;

pub struct AuthRateLimiter {
    max_requests: usize,
    window: Duration,
    buckets: Mutex<HashMap<String, VecDeque<Instant>>>,
}

impl AuthRateLimiter {
    pub fn new(max_requests: usize, window_secs: u64) -> Self {
        Self {
            max_requests,
            window: Duration::from_secs(window_secs),
            buckets: Mutex::new(HashMap::new()),
        }
    }

    /// Returns Ok(()) if request is allowed, or Err(retry_after_secs) if rate limited.
    pub fn check(&self, key: &str) -> Result<(), u64> {
        let now = Instant::now();
        let mut buckets = self.buckets.lock().unwrap_or_else(|e| e.into_inner());

        if !buckets.contains_key(key) && buckets.len() >= MAX_TRACKED_BUCKETS {
            buckets.retain(|_, times| {
                while let Some(&front) = times.front() {
                    if now.duration_since(front) >= self.window {
                        times.pop_front();
                    } else {
                        break;
                    }
                }
                !times.is_empty()
            });

            // Hard memory bound: if still at capacity, evict the bucket with oldest activity.
            if buckets.len() >= MAX_TRACKED_BUCKETS
                && let Some(oldest_key) = buckets
                    .iter()
                    .min_by_key(|(_, times)| times.back().copied().unwrap_or(now))
                    .map(|(k, _)| k.clone())
            {
                buckets.remove(&oldest_key);
            }
        }

        let entry = buckets.entry(key.to_string()).or_default();
        while let Some(&front) = entry.front() {
            if now.duration_since(front) >= self.window {
                entry.pop_front();
            } else {
                break;
            }
        }

        if entry.len() >= self.max_requests {
            let retry_after = entry
                .front()
                .map(|&oldest| {
                    let elapsed = now.duration_since(oldest);
                    self.window.saturating_sub(elapsed).as_secs().max(1)
                })
                .unwrap_or(1);
            return Err(retry_after);
        }

        entry.push_back(now);
        Ok(())
    }
}
