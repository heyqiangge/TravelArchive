package cn.travelarchive.trip;

import cn.travelarchive.common.Rows;
import cn.travelarchive.common.TripAccess;
import cn.travelarchive.trip.Rules.Range;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

import static cn.travelarchive.common.ApiException.notFound;

@Service
@Transactional
class JournalService {
    private final Rows rows;
    private final TripAccess access;
    private final TravelQueries queries;
    private final Set<String> currencies;

    JournalService(Rows rows, TripAccess access, TravelQueries queries,
                   @Value("${travel.currencies}") Set<String> currencies) {
        this.rows = rows;
        this.access = access;
        this.queries = queries;
        this.currencies = currencies;
    }

    Map<String,Object> saveEntry(long trip,Long id,Map<String,Object> input) {
        var range = Range.of(access.require(trip));
        var f = Fields.patch(id == null ? Map.of() : queries.entry(trip,id),input);
        var item = f.id("itineraryItemId");
        if (item != null) rows.one("""
                SELECT i.id FROM itinerary_items i JOIN trip_days d ON d.id=i.trip_day_id
                WHERE d.trip_id=? AND i.id=?
                """,trip,item);
        var date = f.date("entryDate",true);
        range.check(date,"entryDate");
        var occurred = f.occurredAt(date);
        var title = f.required("title",160);
        var body = f.text("body",10000);
        var location = f.text("locationName",200);
        var coord = f.coordinates();
        if (id == null) {
            id = rows.insert("""
                    INSERT INTO travel_entries(itinerary_item_id,entry_date,occurred_at,title,body,location_name,
                        latitude,longitude,trip_id) VALUES(?,?,?,?,?,?,?,?,?)
                    """,item,date,occurred,title,body,location,coord.latitude(),coord.longitude(),trip);
        } else {
            rows.jdbc().update("""
                    UPDATE travel_entries SET itinerary_item_id=?,entry_date=?,occurred_at=?,title=?,body=?,
                        location_name=?,latitude=?,longitude=? WHERE trip_id=? AND id=? AND deleted_at IS NULL
                    """,item,date,occurred,title,body,location,coord.latitude(),coord.longitude(),trip,id);
        }
        access.touch(trip);
        return queries.entry(trip,id);
    }

    void deleteEntry(long trip,long id) {
        access.require(trip);
        int changed = rows.jdbc().update("""
                UPDATE travel_entries SET deleted_at=CURRENT_TIMESTAMP(6)
                WHERE trip_id=? AND id=? AND deleted_at IS NULL
                """,trip,id);
        if (changed == 0) throw notFound();
        rows.jdbc().update("UPDATE photos SET entry_id=NULL WHERE trip_id=? AND entry_id=?",trip,id);
        rows.jdbc().update("UPDATE expenses SET entry_id=NULL WHERE trip_id=? AND entry_id=?",trip,id);
        access.touch(trip);
    }

    private Map<String,Object> expense(long trip,long id) {
        return rows.one("SELECT * FROM expenses WHERE trip_id=? AND id=? AND deleted_at IS NULL",trip,id);
    }

    Map<String,Object> saveExpense(long trip,Long id,Map<String,Object> input) {
        var range = Range.of(access.require(trip));
        var f = Fields.patch(id == null ? Map.of() : expense(trip,id),input);
        var date = f.date("expenseDate",true);
        range.check(date,"expenseDate");
        var entry = f.id("entryId");
        if (entry != null) queries.entry(trip,entry);
        var amount = f.money("amount",true);
        var category = f.choice("category",Rules.CATEGORIES,null);
        var currency = f.choice("currency",currencies,"CNY");
        var note = f.text("note",500);
        if (id == null) {
            id = rows.insert("""
                    INSERT INTO expenses(entry_id,expense_date,category,amount,currency,note,trip_id)
                    VALUES(?,?,?,?,?,?,?)
                    """,entry,date,category,amount,currency,note,trip);
        } else {
            rows.jdbc().update("""
                    UPDATE expenses SET entry_id=?,expense_date=?,category=?,amount=?,currency=?,note=?
                    WHERE trip_id=? AND id=? AND deleted_at IS NULL
                    """,entry,date,category,amount,currency,note,trip,id);
        }
        access.touch(trip);
        return expense(trip,id);
    }

    void deleteExpense(long trip,long id) {
        access.require(trip);
        int changed = rows.jdbc().update("""
                UPDATE expenses SET deleted_at=CURRENT_TIMESTAMP(6)
                WHERE trip_id=? AND id=? AND deleted_at IS NULL
                """,trip,id);
        if (changed == 0) throw notFound();
        access.touch(trip);
    }
}
