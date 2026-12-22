package cn.travelarchive.photo;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public record UploadPolicy(long maxFileBytes, int maxBatch, int maxPerMinute, boolean demoEnabled) {
    public UploadPolicy(@Value("${UPLOAD_MAX_BYTES:10485760}") long maxFileBytes,
                        @Value("${UPLOAD_MAX_BATCH:10}") int maxBatch,
                        @Value("${UPLOAD_PER_MINUTE:20}") int maxPerMinute,
                        @Value("${DEMO_ENABLED:false}") boolean demoEnabled) {
        if (maxFileBytes < 1 || maxBatch < 1 || maxPerMinute < 1) {
            throw new IllegalArgumentException("照片上传限制必须大于 0");
        }
        this.maxFileBytes = maxFileBytes;
        this.maxBatch = maxBatch;
        this.maxPerMinute = maxPerMinute;
        this.demoEnabled = demoEnabled;
    }

    @JsonProperty("allowedTypes")
    public List<String> allowedTypes() {
        return List.of("image/jpeg", "image/png");
    }
}
