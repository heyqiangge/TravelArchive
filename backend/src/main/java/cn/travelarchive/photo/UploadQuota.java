package cn.travelarchive.photo;

import cn.travelarchive.common.ApiException;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Single-instance, per-account sliding window. A batch counts once per file. */
@Component
class UploadQuota {
    private static final long WINDOW = Duration.ofMinutes(1).toNanos();
    private final Map<Long, ArrayDeque<Long>> attempts = new HashMap<>();
    private final int limit;
    private long lastSweep = System.nanoTime();

    UploadQuota(UploadPolicy policy) {
        limit = policy.maxPerMinute();
    }

    synchronized void reserve(long userId, int count, long now) {
        if (now - lastSweep >= WINDOW) {
            attempts.values().removeIf(queue -> queue.isEmpty() || now - queue.getLast() >= WINDOW);
            lastSweep = now;
        }
        var times = attempts.computeIfAbsent(userId, ignored -> new ArrayDeque<>());
        while (!times.isEmpty() && now - times.getFirst() >= WINDOW) times.removeFirst();
        if (count > limit - times.size()) {
            throw new ApiException(429, "UPLOAD_RATE_LIMIT", "每分钟最多上传 " + limit + " 张照片，请稍后重试");
        }
        for (int i = 0; i < count; i++) times.addLast(now);
    }
}
