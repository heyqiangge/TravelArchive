package cn.travelarchive.trip;

import cn.travelarchive.common.ApiException;

import java.math.BigDecimal;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;

import static cn.travelarchive.common.ApiException.invalid;

/** Typed access to JSON patch fields. Missing keys retain their old values;
 * explicit JSON null clears an optional value. SQL writes use explicit field lists.
 */
record Fields(Map<String,Object> fields) {
    static Fields patch(Map<String,Object> existing, Map<String,Object> update) {
        var result = new HashMap<>(existing);
        result.putAll(update);
        return new Fields(result);
    }

    String text(String key, int max) {
        Object value = fields.get(key);
        if (value == null) return null;
        if (!(value instanceof String s)) throw invalid(key, "请填写文本");
        if (s.strip().length() > max) throw invalid(key, "最多填写 " + max + " 个字符");
        return s.isBlank() ? null : s.strip();
    }

    String required(String key, int max) {
        String s = text(key, max);
        if (s == null) throw invalid(key, "请填写必填项");
        return s;
    }

    String choice(String key, Set<String> values, String fallback) {
        var value = fields.containsKey(key) ? required(key, 32) : fallback;
        if (value == null || !values.contains(value)) throw invalid(key, "选项不在允许范围内");
        return value;
    }

    Long id(String key) {
        return fields.get(key) == null ? null : positive(key, fields.get(key));
    }

    static long positive(String key, Object value) {
        if ((value instanceof Long || value instanceof Integer) && ((Number)value).longValue() > 0)
            return ((Number)value).longValue();
        throw invalid(key, "ID 必须是正整数");
    }

    List<Long> ids() {
        if (!(fields.get("ids") instanceof List<?> ids)) throw invalid("ids","请提交完整的排序列表");
        return ids.stream().map(o -> positive("ids",o)).toList();
    }

    @SuppressWarnings("unchecked")
    List<Map<String,Object>> destinations() {
        if (!(fields.get("destinations") instanceof List<?> list)
                || list.stream().anyMatch(v -> !(v instanceof Map<?,?>)))
            throw invalid("destinations","请提交正确的目的地列表");
        return (List<Map<String,Object>>) list;
    }

    LocalDate date(String key, boolean required) {
        var value = fields.get(key);
        if (!required && (value == null || "".equals(value))) return null;
        try {
            var date = LocalDate.parse(String.valueOf(value));
            if (date.getYear() >= 1000 && date.getYear() <= 9999) return date;
        } catch (DateTimeParseException ignored) {}
        throw invalid(key, "请输入有效日期");
    }

    LocalTime time(String key) {
        String time = text(key, 5);
        if (time == null) return null;
        try {
            return LocalTime.parse(time);
        } catch (DateTimeParseException ex) {
            throw invalid(key, "请使用 24 小时制时刻");
        }
    }

    LocalDateTime occurredAt(LocalDate date) {
        String value = text("occurredAt", 19);
        if (value == null) return null;
        try {
            var actual = LocalDateTime.parse(value);
            if (!actual.toLocalDate().equals(date))
                throw invalid("occurredAt", "发生时间须与记录日期一致");
            return actual;
        } catch (DateTimeParseException ex) {
            throw invalid("occurredAt", "发生时间格式不正确");
        }
    }

    private BigDecimal decimal(String key, int scale, BigDecimal min, BigDecimal max) {
        Object raw = fields.get(key);
        if (raw == null || "".equals(raw)) return null;
        if ((raw instanceof Number || raw instanceof String) && raw.toString().matches("-?[0-9]+([.][0-9]+)?")) {
            BigDecimal d = new BigDecimal(raw.toString());
            if (d.scale() <= scale && d.compareTo(min)>=0 && d.compareTo(max)<=0) return d;
        }
        throw invalid(key, "请填写 " + min + " 到 " + max + " 之间、最多 " + scale + " 位小数的数值");
    }

    BigDecimal money(String key, boolean required) {
        var d = decimal(key, 2, BigDecimal.ZERO, new BigDecimal("9999999999.99"));
        if (required && d == null) throw invalid(key, "请填写金额");
        return d;
    }

    Coordinates coordinates() {
        var lat = decimal("latitude",6,BigDecimal.valueOf(-90),BigDecimal.valueOf(90));
        var lon = decimal("longitude",6,BigDecimal.valueOf(-180),BigDecimal.valueOf(180));
        if ((lat == null) != (lon == null))
            throw invalid(lat == null ? "latitude" : "longitude", "经纬度需要一起填写");
        return new Coordinates(lat,lon);
    }

    record Coordinates(BigDecimal latitude, BigDecimal longitude) {}
}
