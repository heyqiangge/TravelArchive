package cn.travelarchive.common;

import cn.travelarchive.auth.CurrentUser;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.util.Map;

@Component
public class TripAccess {
    private final Rows rows;

    public TripAccess(Rows rows) { this.rows = rows; }

    // Every writer locks the same parent before reading or changing its children.
    public Map<String, Object> require(long tripId) {
        String lock = TransactionSynchronizationManager.isCurrentTransactionReadOnly() ? "" : " FOR UPDATE";
        return rows.one("SELECT * FROM trips WHERE id=? AND user_id=? AND deleted_at IS NULL" + lock,
                tripId, CurrentUser.id());
    }

    public void touch(long tripId) {
        int changed = rows.jdbc().update("""
                UPDATE trips SET version=version+1
                WHERE id=? AND user_id=? AND deleted_at IS NULL
                """, tripId, CurrentUser.id());
        if (changed == 0) throw ApiException.notFound();
    }
}
