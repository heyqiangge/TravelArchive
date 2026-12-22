package cn.travelarchive.trip;

import cn.travelarchive.auth.CurrentUser;
import cn.travelarchive.common.Rows;
import cn.travelarchive.common.TripAccess;
import cn.travelarchive.trip.Rules.Range;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;

import static cn.travelarchive.common.ApiException.*;
import static cn.travelarchive.trip.Ordering.DESTINATIONS;

@Service
@Transactional
class TripService {
    private final Rows rows;
    private final TripAccess access;
    private final TravelQueries queries;
    private final Set<String> currencies;
    private final ZoneId zone;

    TripService(Rows rows, TripAccess access, TravelQueries queries,
                @Value("${travel.currencies}") Set<String> currencies,
                @Value("${travel.zone}") String zone) {
        this.rows = rows;
        this.access = access;
        this.queries = queries;
        this.currencies = currencies;
        this.zone = ZoneId.of(zone);
    }

    Map<String,Object> save(Long trip, Map<String,Object> patch) {
        var existing = trip == null ? Map.<String,Object>of() : access.require(trip);
        if (patch.containsKey("status")) throw invalid("status","请通过状态操作修改旅行状态");
        if (trip != null) checkVersion(existing,new Fields(patch).id("version"));
        Fields f = Fields.patch(existing,patch);
        var range = Range.of(f);
        String title = f.required("title",120);
        String summary = f.text("summary",500);
        var amount = f.money("budgetAmount",false);
        var currency = f.choice("budgetCurrency",currencies,"CNY");
        if (trip == null) {
            trip = rows.insert("""
                    INSERT INTO trips(user_id,title,summary,start_date,end_date,budget_amount,budget_currency)
                    VALUES(?,?,?,?,?,?,?)
                    """,CurrentUser.id(),title,summary,range.start(),range.end(),amount,currency);
        } else {
            if (!range.equals(Range.of(existing))) {
                // A blank shell left behind by moving/deleting the last item
                // carries no user content. A day with a theme or note is preserved.
                rows.jdbc().update("""
                        DELETE d FROM trip_days d LEFT JOIN itinerary_items i ON i.trip_day_id=d.id
                        WHERE d.trip_id=? AND d.trip_date NOT BETWEEN ? AND ?
                          AND d.title IS NULL AND d.note IS NULL AND i.id IS NULL
                        """,trip,range.start(),range.end());
                var events = rows.list("""
                        SELECT 'ITINERARY' AS type,id,trip_date AS date FROM trip_days WHERE trip_id=?
                        UNION ALL SELECT 'ENTRY',id,entry_date FROM travel_entries WHERE trip_id=? AND deleted_at IS NULL
                        UNION ALL SELECT 'EXPENSE',id,expense_date FROM expenses WHERE trip_id=? AND deleted_at IS NULL
                        """,trip,trip,trip);
                var places = queries.destinations(trip);
                if (patch.containsKey("destinations")) {
                    var old = places.stream().collect(Collectors.toMap(d -> (long)d.get("id"),d -> d));
                    places = f.destinations().stream().filter(d -> d.get("id") != null)
                            .map(d -> Fields.patch(old.getOrDefault(new Fields(d).id("id"),Map.of()),d).fields()).toList();
                }
                for (var place : places) {
                    for (String key : List.of("startDate","endDate")) {
                        LocalDate date = new Fields(place).date(key,false);
                        if (date != null) events.add(Map.of("type","DESTINATION_STAY","id",place.get("id"),"date",date));
                    }
                }
                range.checkConflicts(events);
            }
            rows.jdbc().update("""
                    UPDATE trips SET title=?,summary=?,start_date=?,end_date=?,budget_amount=?,budget_currency=?,
                      version=version+1 WHERE id=? AND user_id=? AND deleted_at IS NULL
                    """,title,summary,range.start(),range.end(),amount,currency,trip,CurrentUser.id());
        }
        if (patch.containsKey("destinations")) {
            var desired = f.destinations();
            Rules.keepDestination((String)existing.get("status"),desired.size());
            syncDestinations(trip,range,desired);
        }
        return queries.detail(trip);
    }

    private static void checkVersion(Map<String,Object> parent,Long version) {
        if (version != null && !version.equals(parent.get("version"))) throw conflict("内容已更新，请刷新后重试");
    }

    void delete(long trip, Long version) {
        checkVersion(access.require(trip),version);
        rows.jdbc().update("""
                UPDATE trips SET deleted_at=CURRENT_TIMESTAMP(6),version=version+1
                WHERE id=? AND user_id=? AND deleted_at IS NULL
                """,trip,CurrentUser.id());
    }

    Map<String,Object> transition(long trip,String action,boolean confirmed) {
        var parent = access.require(trip);
        String next = Rules.transition((String)parent.get("status"),action,Range.of(parent),
                LocalDate.now(zone),!DESTINATIONS.ids(rows,trip).isEmpty(),confirmed);
        rows.jdbc().update("""
                UPDATE trips SET status=?,version=version+1 WHERE id=? AND user_id=? AND deleted_at IS NULL
                """,next,trip,CurrentUser.id());
        return queries.detail(trip);
    }

    private void syncDestinations(long trip, Range range, List<Map<String,Object>> desired) {
        var existing = queries.destinations(trip).stream().collect(Collectors.toMap(d -> (long)d.get("id"),d -> d));
        DESTINATIONS.lift(rows,trip,Math.max(desired.size(),existing.size()));
        for (int i=0; i<desired.size(); i++) {
            var input = desired.get(i);
            Long id = new Fields(input).id("id");
            if (id != null && !existing.containsKey(id)) throw invalid("destinations","目的地无效或重复");
            Fields f = id == null ? new Fields(input) : Fields.patch(existing.remove(id),input);
            writeDestination(trip,range,id,i,f);
        }
        for (long id : existing.keySet()) rows.jdbc().update("DELETE FROM trip_destinations WHERE id=? AND trip_id=?",id,trip);
    }

    Map<String,Object> saveDestination(long trip,Long id,Map<String,Object> patch) {
        var parent = access.require(trip);
        var existing = id == null ? Map.<String,Object>of() : rows.one(
                "SELECT * FROM trip_destinations WHERE id=? AND trip_id=?",id,trip);
        int index = id == null ? DESTINATIONS.ids(rows,trip).size() : (int)existing.get("sequenceNo");
        long saved = writeDestination(trip,Range.of(parent),id,index,Fields.patch(existing,patch));
        access.touch(trip);
        return rows.one("SELECT * FROM trip_destinations WHERE id=? AND trip_id=?",saved,trip);
    }

    private long writeDestination(long trip,Range range,Long id,int index,Fields f) {
        var start = f.date("startDate",false);
        var end = f.date("endDate",false);
        range.checkStay(start,end);
        var coord = f.coordinates();
        String name = f.required("name",120);
        String country = f.text("countryRegion",120);
        if (id == null) return rows.insert("""
                INSERT INTO trip_destinations(name,country_region,start_date,end_date,latitude,longitude,sequence_no,trip_id)
                VALUES(?,?,?,?,?,?,?,?)
                """,name,country,start,end,coord.latitude(),coord.longitude(),index,trip);
        rows.jdbc().update("""
                UPDATE trip_destinations SET name=?,country_region=?,start_date=?,end_date=?,latitude=?,longitude=?,sequence_no=?
                WHERE id=? AND trip_id=?
                """,name,country,start,end,coord.latitude(),coord.longitude(),index,id,trip);
        return id;
    }

    void deleteDestination(long trip,long id) {
        var parent = access.require(trip);
        var remaining = DESTINATIONS.ids(rows,trip);
        if (!remaining.remove(id)) throw notFound();
        Rules.keepDestination((String)parent.get("status"),remaining.size());
        rows.jdbc().update("DELETE FROM trip_destinations WHERE id=? AND trip_id=?",id,trip);
        DESTINATIONS.renumber(rows,trip,remaining);
        access.touch(trip);
    }

    List<Map<String,Object>> reorder(long trip,List<Long> ids) {
        access.require(trip);
        Rules.checkOrder(ids,DESTINATIONS.ids(rows,trip));
        DESTINATIONS.renumber(rows,trip,ids);
        access.touch(trip);
        return queries.destinations(trip);
    }
}
