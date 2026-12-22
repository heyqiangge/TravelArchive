package cn.travelarchive.common;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;

import java.sql.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Pattern;

@Repository
public class Rows {
    private static final Pattern UNDERSCORE = Pattern.compile("_([a-z])");
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm");
    private static final DateTimeFormatter OCCURRED = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm");
    private final JdbcTemplate jdbc;

    public Rows(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    // Spring can proxy @Repository. A method delegates to the initialized target.
    public JdbcTemplate jdbc() { return jdbc; }

    // All column/table names in SQL come from server constants. All data is bound.
    public long insert(String sql, Object... args) {
        var key = new GeneratedKeyHolder();
        jdbc.update(c -> {
            var statement = c.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            for (int i = 0; i < args.length; i++) statement.setObject(i + 1, args[i]);
            return statement;
        }, key);
        return Objects.requireNonNull(key.getKey()).longValue();
    }

    public Map<String,Object> one(String sql, Object... args) {
        return list(sql, args).stream().findFirst().orElseThrow(ApiException::notFound);
    }

    public List<Map<String,Object>> list(String sql, Object... args) {
        return jdbc.query(sql, (rs, n) -> map(rs), args);
    }

    private static Map<String,Object> map(ResultSet rs) throws SQLException {
        Map<String,Object> row = new LinkedHashMap<>();
        var meta = rs.getMetaData();
        for (int col = 1; col <= meta.getColumnCount(); col++) {
            String label = meta.getColumnLabel(col);
            if (label.equals("storage_key") || label.equals("user_id") || label.equals("deleted_at")) continue;
            String name = UNDERSCORE.matcher(label)
                    .replaceAll(m -> m.group(1).toUpperCase(Locale.ROOT));
            Object value = switch (meta.getColumnType(col)) {
                case Types.DATE -> rs.getObject(col, LocalDate.class);
                case Types.TIME -> rs.getObject(col, LocalTime.class);
                case Types.TIMESTAMP -> rs.getObject(col, LocalDateTime.class);
                default -> rs.getObject(col);
            };
            if (value instanceof LocalTime t) value = t.format(CLOCK);
            if (name.equals("occurredAt") && value instanceof LocalDateTime t)
                value = t.format(OCCURRED);
            row.put(name, value);
        }
        return row;
    }
}
