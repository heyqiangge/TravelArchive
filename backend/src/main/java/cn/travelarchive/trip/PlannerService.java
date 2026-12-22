package cn.travelarchive.trip;

import cn.travelarchive.common.Rows;
import cn.travelarchive.common.TripAccess;
import cn.travelarchive.trip.Rules.Range;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

import static cn.travelarchive.common.ApiException.*;
import static cn.travelarchive.trip.Ordering.ITEMS;

@Service
@Transactional
class PlannerService {
    private final Rows rows;
    private final TripAccess access;
    private final TravelQueries queries;

    PlannerService(Rows rows, TripAccess access, TravelQueries queries) {
        this.rows = rows;
        this.access = access;
        this.queries = queries;
    }

    private long dayId(long trip, LocalDate date) {
        rows.jdbc().update("""
                INSERT INTO trip_days (trip_id,trip_date) VALUES(?,?)
                ON DUPLICATE KEY UPDATE id=id
                """,trip,date);
        return rows.jdbc().queryForObject("SELECT id FROM trip_days WHERE trip_id=? AND trip_date=?",Long.class,trip,date);
    }

    Map<String,Object> day(long trip,LocalDate date,Fields data) {
        Range.of(access.require(trip)).check(date,"tripDate");
        long day = dayId(trip,date);
        rows.jdbc().update("UPDATE trip_days SET title=?,note=? WHERE id=? AND trip_id=?",
                data.text("title",120),data.text("note",1000),day,trip);
        access.touch(trip);
        return rows.one("SELECT * FROM trip_days WHERE id=? AND trip_id=?",day,trip);
    }

    private Map<String,Object> get(long trip,long id) {
        return rows.one("""
                SELECT i.*,d.trip_date FROM itinerary_items i JOIN trip_days d ON d.id=i.trip_day_id
                WHERE d.trip_id=? AND i.id=?
                """,trip,id);
    }

    Map<String,Object> saveItem(long trip,Long id,LocalDate dayDate,Map<String,Object> input) {
        var range = Range.of(access.require(trip));
        var existing = id == null ? Map.<String,Object>of() : get(trip,id);
        var f = Fields.patch(existing,input);
        var date = id == null ? dayDate : f.date("tripDate",true);
        range.check(date,"tripDate");
        var title = f.required("title",160);
        var description = f.text("description",1000);
        var location = f.text("locationName",200);
        var start = f.time("startTime");
        var end = f.time("endTime");
        Rules.checkTimes(start,end);
        var status = f.choice("status",Rules.ITEMS,"PLANNED");
        var coords = f.coordinates();
        long day = dayId(trip,date);
        if (id == null) {
            id = rows.insert("""
                    INSERT INTO itinerary_items(trip_day_id,title,description,location_name,start_time,end_time,
                        status,latitude,longitude,sequence_no) VALUES(?,?,?,?,?,?,?,?,?,?)
                    """,day,title,description,location,start,end,status,coords.latitude(),coords.longitude(),
                    ITEMS.ids(rows,day).size());
        } else {
            long source = (long)existing.get("tripDayId");
            int sequence = source == day ? (int)existing.get("sequenceNo") : ITEMS.ids(rows,day).size();
            rows.jdbc().update("""
                    UPDATE itinerary_items SET trip_day_id=?,title=?,description=?,location_name=?,start_time=?,
                        end_time=?,status=?,latitude=?,longitude=?,sequence_no=? WHERE id=? AND trip_day_id=?
                    """,day,title,description,location,start,end,status,coords.latitude(),coords.longitude(),
                    sequence,id,source);
            if (source != day) ITEMS.renumber(rows,source,ITEMS.ids(rows,source));
        }
        access.touch(trip);
        return get(trip,id);
    }

    void deleteItem(long trip,long id) {
        access.require(trip);
        long day = (long)get(trip,id).get("tripDayId");
        if (rows.jdbc().queryForObject("""
                SELECT COUNT(*) FROM travel_entries WHERE trip_id=? AND itinerary_item_id=? AND deleted_at IS NULL
                """,Long.class,trip,id)>0) throw conflict("请先解除关联记录，再删除行程项");
        rows.jdbc().update("""
                UPDATE travel_entries SET itinerary_item_id=NULL
                WHERE trip_id=? AND itinerary_item_id=? AND deleted_at IS NOT NULL
                """,trip,id);
        rows.jdbc().update("DELETE FROM itinerary_items WHERE id=? AND trip_day_id=?",id,day);
        ITEMS.renumber(rows,day,ITEMS.ids(rows,day));
        access.touch(trip);
    }

    List<Map<String,Object>> reorder(long trip,LocalDate date,List<Long> ids) {
        Range.of(access.require(trip)).check(date,"tripDate");
        long day = (long)rows.one("SELECT id FROM trip_days WHERE trip_id=? AND trip_date=?",trip,date).get("id");
        Rules.checkOrder(ids,ITEMS.ids(rows,day));
        ITEMS.renumber(rows,day,ids);
        access.touch(trip);
        return queries.days(trip);
    }
}
