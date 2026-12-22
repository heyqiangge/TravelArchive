package cn.travelarchive.photo;

import cn.travelarchive.common.ApiException;
import java.time.Duration;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class UploadQuotaTest {
    @Test
    void slidingWindowIsPerUserAndNeverPartiallyReservesARejectedBatch() {
        var quota = new UploadQuota(new UploadPolicy(1024, 2, 3, false));
        long first = System.nanoTime();
        long minute = Duration.ofMinutes(1).toNanos();
        quota.reserve(1, 2, first);
        quota.reserve(2, 2, first);
        assertThat(assertThrows(ApiException.class,
            () -> quota.reserve(1, 2, first + 1)).status).isEqualTo(429);
        quota.reserve(1, 1, first + 2);
        assertThrows(ApiException.class, () -> quota.reserve(1, 1, first + minute - 1));
        quota.reserve(1, 2, first + minute);
        assertThrows(ApiException.class, () -> quota.reserve(1, 1, first + minute + 1));
        quota.reserve(1, 1, first + minute + 2);
    }
}
