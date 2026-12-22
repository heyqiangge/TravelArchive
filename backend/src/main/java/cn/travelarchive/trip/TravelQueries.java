package cn.travelarchive.trip;

import cn.travelarchive.auth.CurrentUser;
import cn.travelarchive.common.Rows;
import cn.travelarchive.common.TripAccess;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

import static cn.travelarchive.common.ApiException.invalid;

@Service
@Transactional(readOnly=true)
class TravelQueries {
    private final Rows rows;
    private final TripAccess access;

    TravelQueries(Rows rows, TripAccess access) {
        this.rows = rows;
        this.access = access;
    }

    Map<String,Object> list(String status, String q, int page, int size) {
        if (page < 1 || size < 1 || size > 100) throw invalid("page","页码从 1 起，每页 1–100 项");
        if (!status.isEmpty() && !Rules.STATES.contains(status)) throw invalid("status","旅行状态无效");
        String condition = """
                FROM trips t WHERE t.user_id=? AND t.deleted_at IS NULL AND (?='' OR t.status=?)
                AND (?='' OR LOCATE(?, t.title)>0 OR LOCATE(?, t.summary)>0 OR EXISTS
                    (SELECT 1 FROM trip_destinations d WHERE d.trip_id=t.id AND LOCATE(?, d.name)>0))
                """;
        long uid = CurrentUser.id();
        long total = rows.jdbc().queryForObject("SELECT COUNT(*) " + condition, Long.class,
                uid,status,status,q,q,q,q);
        var items = rows.list("""
                SELECT t.*,
                  (SELECT COUNT(*) FROM travel_entries e WHERE e.trip_id=t.id AND e.deleted_at IS NULL) entry_count,
                  (SELECT COUNT(*) FROM photos p WHERE p.trip_id=t.id) photo_count
                """ + condition + " ORDER BY t.start_date DESC,t.id DESC LIMIT ? OFFSET ?",
                uid,status,status,q,q,q,q,size, (long)(page-1)*size);
        if (!items.isEmpty()) {
            var ids = items.stream().map(t -> t.get("id")).toArray();
            var places = rows.list("SELECT * FROM trip_destinations WHERE trip_id IN (" +
                    String.join(",",Collections.nCopies(ids.length,"?")) +
                    ") ORDER BY trip_id,sequence_no",ids).stream().collect(Collectors.groupingBy(d -> d.get("tripId")));
            items.forEach(t -> t.put("destinations",places.getOrDefault(t.get("id"),List.of())));
        }
        return Map.of("items", items, "page", page, "size", size, "total", total);
    }

    Map<String,Object> detail(long trip) {
        var row = access.require(trip);
        row.put("destinations", destinationRows(trip));
        return row;
    }

    List<Map<String,Object>> destinations(long trip) {
        access.require(trip);
        return destinationRows(trip);
    }

    private List<Map<String,Object>> destinationRows(long trip) {
        return rows.list("SELECT * FROM trip_destinations WHERE trip_id=? ORDER BY sequence_no",trip);
    }

    List<Map<String,Object>> days(long trip) {
        access.require(trip);
        return dayRows(trip, itemRows(trip));
    }

    private List<Map<String,Object>> itemRows(long trip) {
        return rows.list("""
                SELECT i.*, d.trip_date FROM itinerary_items i JOIN trip_days d ON d.id=i.trip_day_id
                WHERE d.trip_id=? ORDER BY d.trip_date, i.sequence_no
                """,trip);
    }

    private List<Map<String,Object>> dayRows(long trip, List<Map<String,Object>> items) {
        var days = rows.list("SELECT * FROM trip_days WHERE trip_id=? ORDER BY trip_date",trip);
        var byDay = items.stream().collect(Collectors.groupingBy(i -> i.get("tripDayId")));
        days.forEach(d -> d.put("items",byDay.getOrDefault(d.get("id"),List.of())));
        return days;
    }

    Map<String,Object> entry(long trip, long id) {
        access.require(trip);
        return rows.one("SELECT * FROM travel_entries WHERE id=? AND trip_id=? AND deleted_at IS NULL",id,trip);
    }

    List<Map<String,Object>> entries(long trip, LocalDate from, LocalDate to) {
        access.require(trip);
        if (from != null && to != null && from.isAfter(to)) throw invalid("to","筛选结束日期不能早于开始日期");
        return entryRows(trip,from,to);
    }

    private List<Map<String,Object>> entryRows(long trip, LocalDate from, LocalDate to) {
        return rows.list("""
                SELECT * FROM travel_entries WHERE trip_id=? AND deleted_at IS NULL
                  AND (? IS NULL OR entry_date>=?) AND (? IS NULL OR entry_date<=?)
                ORDER BY entry_date, COALESCE(occurred_at,created_at), created_at, id
                """, trip,from,from,to,to);
    }

    Map<String,Object> expenses(long trip) {
        access.require(trip);
        var expenses = expenseRows(trip);
        return Map.of("items",expenses,"totals",Rules.totals(expenses));
    }

    private List<Map<String,Object>> expenseRows(long trip) {
        return rows.list("""
                SELECT * FROM expenses WHERE trip_id=? AND deleted_at IS NULL ORDER BY expense_date,id
                """,trip);
    }

    Map<String,Object> archive(long trip) {
        var parent = access.require(trip);
        var items = itemRows(trip);
        var entries = entryRows(trip,null,null);
        var expenses = expenseRows(trip);
        var result = Rules.statistics(items,entries);
        var destinations = destinationRows(trip);
        parent.put("destinations",destinations);
        parent.put("entryCount",entries.size());
        result.put("trip",parent);
        result.put("destinations",destinations);
        result.put("days",dayRows(trip,items));
        result.put("entries",entries);
        var photos = rows.list("""
                SELECT id,trip_id,entry_id,original_name,mime_type,size_bytes,width,height,caption,created_at,updated_at
                FROM photos WHERE trip_id=? ORDER BY created_at,id
                """,trip);
        result.put("photos",photos);
        parent.put("photoCount",photos.size());
        result.put("expenses",expenses);
        result.put("totals",Rules.totals(expenses));
        return result;
    }
}
