package cn.travelarchive.common;

import java.util.List;
import java.util.Map;

public class ApiException extends RuntimeException {
    public final int status;
    public final String code;
    public final Map<String, String> fieldErrors;
    public final List<Map<String, Object>> conflicts;

    public ApiException(int status, String code, String message) {
        this(status, code, message, Map.of());
    }

    public ApiException(int status, String code, String message, Map<String, String> fields) {
        this(status, code, message, fields, List.of());
    }

    public ApiException(int status, String code, String message, Map<String, String> fields,
                        List<Map<String, Object>> conflicts) {
        super(message);
        this.status = status;
        this.code = code;
        this.fieldErrors = fields;
        this.conflicts = conflicts;
    }

    public static ApiException notFound() {
        return new ApiException(404, "NOT_FOUND", "内容不存在或无权访问");
    }

    public static ApiException invalid(String field, String message) {
        return new ApiException(400, "VALIDATION_ERROR", message, Map.of(field, message));
    }

    public static ApiException conflict(String message) {
        return new ApiException(409, "CONFLICT", message);
    }
}
