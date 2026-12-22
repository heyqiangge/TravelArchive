package cn.travelarchive.photo;

import cn.travelarchive.auth.CurrentUser;
import cn.travelarchive.common.ApiException;
import cn.travelarchive.common.Rows;
import cn.travelarchive.common.TripAccess;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@Transactional
class PhotoService {
    private final Rows rows;
    private final TripAccess trips;
    private final UploadPolicy policy;
    private final UploadQuota quota;
    private final PhotoFiles storage;

    PhotoService(Rows rows, TripAccess trips, UploadPolicy policy, UploadQuota quota, PhotoFiles storage) {
        this.rows = rows;
        this.trips = trips;
        this.policy = policy;
        this.quota = quota;
        this.storage = storage;
    }

    List<Map<String, Object>> upload(long tripId, Long entryId, List<MultipartFile> files) {
        trips.require(tripId);
        if (entryId != null) {
            rows.one("SELECT id FROM travel_entries WHERE trip_id=? AND id=? AND deleted_at IS NULL", tripId, entryId);
        }
        if (files == null || files.isEmpty() || files.size() > policy.maxBatch()) {
            throw ApiException.invalid("files", "一次请选择 1 至 " + policy.maxBatch() + " 张照片");
        }
        quota.reserve(CurrentUser.id(), files.size(), System.nanoTime());

        List<Map<String, Object>> results = new ArrayList<>();
        for (MultipartFile file : files) {
            var image = storage.inspect(file);
            String key = storage.write(file);
            long id = rows.insert("""
                INSERT INTO photos
                    (trip_id, entry_id, storage_key, original_name, mime_type, size_bytes, width, height)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, tripId, entryId, key, image.name(), image.mimeType(), image.size(), image.width(), image.height());
            results.add(metadata(tripId, id));
        }
        trips.touch(tripId);
        return results;
    }

    private Map<String, Object> metadata(long tripId, long id) {
        return rows.one("""
            SELECT id, trip_id, entry_id, original_name, mime_type, size_bytes, width, height,
                   caption, created_at, updated_at
            FROM photos WHERE trip_id=? AND id=?
            """, tripId, id);
    }

    Map<String, Object> caption(long tripId, long id, String caption) {
        trips.require(tripId);
        rows.jdbc().update("UPDATE photos SET caption=? WHERE trip_id=? AND id=?",
            caption == null ? null : caption.strip(), tripId, id);
        var result = metadata(tripId, id);
        trips.touch(tripId);
        return result;
    }

    void cover(long tripId, Long id) {
        trips.require(tripId);
        if (id != null && metadata(tripId, id).get("entryId") != null) {
            throw ApiException.invalid("photoId", "请选择未关联记录的相册照片作为封面");
        }
        rows.jdbc().update("UPDATE trips SET cover_photo_id=? WHERE id=? AND user_id=? AND deleted_at IS NULL",
            id, tripId, CurrentUser.id());
        trips.touch(tripId);
    }

    record Content(String mimeType, Resource file) {}

    @Transactional(readOnly = true)
    Content content(long tripId, long id) {
        return rows.jdbc().query("""
            SELECT p.storage_key, p.mime_type
            FROM photos p JOIN trips t ON t.id=p.trip_id
            WHERE t.user_id=? AND t.deleted_at IS NULL AND t.id=? AND p.id=?
            """, (rs, i) -> new Content(rs.getString("mime_type"), storage.read(rs.getString("storage_key"))),
            CurrentUser.id(), tripId, id).stream().findFirst().orElseThrow(ApiException::notFound);
    }

    void delete(long tripId, long id) {
        trips.require(tripId);
        String key = rows.jdbc().query("SELECT storage_key FROM photos WHERE trip_id=? AND id=?",
            (rs, i) -> rs.getString(1), tripId, id).stream().findFirst().orElseThrow(ApiException::notFound);
        rows.jdbc().update("""
            UPDATE trips SET cover_photo_id=NULL
            WHERE id=? AND user_id=? AND deleted_at IS NULL AND cover_photo_id=?
            """, tripId, CurrentUser.id(), id);
        rows.jdbc().update("DELETE FROM photos WHERE trip_id=? AND id=?", tripId, id);
        trips.touch(tripId);
        storage.removeAfterCommit(key);
    }
}
