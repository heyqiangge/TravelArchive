package cn.travelarchive.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;

import java.util.*;

@RestControllerAdvice
public class ApiErrors {
    private static final Logger log = LoggerFactory.getLogger(ApiErrors.class);

    @ExceptionHandler(ApiException.class)
    ResponseEntity<Map<String, Object>> error(ApiException ex) {
        String trace = UUID.randomUUID().toString();
        if (ex.status >= 500) log.error("traceId={} code={}", trace, ex.code);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("code", ex.code);
        result.put("message", ex.getMessage());
        if (!ex.fieldErrors.isEmpty()) result.put("fieldErrors", ex.fieldErrors);
        if (!ex.conflicts.isEmpty()) result.put("conflicts", ex.conflicts);
        result.put("traceId", trace);
        return ResponseEntity.status(ex.status).body(result);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<?> validation(MethodArgumentNotValidException ex) {
        Map<String, String> fields = new LinkedHashMap<>();
        ex.getFieldErrors().forEach(e -> fields.putIfAbsent(e.getField(), e.getDefaultMessage()));
        return error(new ApiException(400, "VALIDATION_ERROR",
                fields.values().stream().findFirst().orElse("请检查输入"), fields));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<?> large() {
        return error(new ApiException(413, "TOO_LARGE", "上传文件过大，请减小文件后重试"));
    }

    @ExceptionHandler({DataIntegrityViolationException.class, ConcurrencyFailureException.class})
    ResponseEntity<?> conflict() {
        return error(ApiException.conflict("数据冲突，请刷新后重试"));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
                       MultipartException.class})
    ResponseEntity<?> malformed() {
        return error(new ApiException(400, "INVALID_REQUEST", "请检查请求格式和参数类型"));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<?> unknown(Exception ex) {
        if (ex instanceof ErrorResponse e && e.getStatusCode().is4xxClientError()) {
            int status = e.getStatusCode().value();
            return error(status == 404 ? ApiException.notFound() :
                    new ApiException(status, "BAD_REQUEST", "请求方式、参数或文件格式不正确"));
        }
        var response = error(new ApiException(500, "SERVER_ERROR", "服务暂时不可用，请稍后重试"));
        // Omit exception messages and input data from logs.
        log.error("traceId={} error={} at {}", response.getBody().get("traceId"),
                ex.getClass().getSimpleName(), Arrays.stream(ex.getStackTrace())
                        .filter(f -> f.getClassName().startsWith("cn.travelarchive")).findFirst().orElse(null));
        return response;
    }
}
