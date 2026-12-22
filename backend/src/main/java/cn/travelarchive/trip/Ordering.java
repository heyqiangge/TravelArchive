package cn.travelarchive.trip;

import cn.travelarchive.common.Rows;
import java.util.List;

enum Ordering {
    DESTINATIONS("trip_destinations","trip_id"),
    ITEMS("itinerary_items","trip_day_id");

    private final String table;
    private final String parent;

    Ordering(String table, String parentColumn) {
        this.table = table;
        this.parent = parentColumn;
    }

    List<Long> ids(Rows rows,long owner) {
        return rows.jdbc().queryForList("SELECT id FROM "+table+" WHERE "+parent+"=? ORDER BY sequence_no",
                Long.class,owner);
    }

    // Move all rows above the final range before swapping unique sequence numbers.
    void lift(Rows rows,long owner,int count) {
        rows.jdbc().update("UPDATE "+table+" SET sequence_no=sequence_no+? WHERE "+parent+"=?",count+1,owner);
    }

    void renumber(Rows rows,long owner,List<Long> ids) {
        lift(rows,owner,ids.size());
        for (int i=0; i<ids.size(); i++)
            rows.jdbc().update("UPDATE "+table+" SET sequence_no=? WHERE "+parent+"=? AND id=?",i,owner,ids.get(i));
    }
}
