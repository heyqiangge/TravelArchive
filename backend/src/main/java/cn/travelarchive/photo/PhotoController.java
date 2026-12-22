package cn.travelarchive.photo;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/trips/{tripId}")
class PhotoController {
    record Caption(@JsonProperty(required = true) @Size(max=300, message="照片说明最多 300 个字符") String caption) {}
    record Cover(@JsonProperty(required = true) Long photoId) {}

    private final PhotoService photos;

    PhotoController(PhotoService photos) {
        this.photos = photos;
    }

    @PostMapping(path="/photos", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, List<Map<String, Object>>> upload(@PathVariable long tripId,
            @RequestParam(required=false) Long entryId, @RequestPart("files") List<MultipartFile> files) {
        return Map.of("items", photos.upload(tripId, entryId, files));
    }

    @GetMapping("/photos/{id}/content")
    ResponseEntity<Resource> content(@PathVariable long tripId, @PathVariable long id) {
        var image = photos.content(tripId, id);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(image.mimeType()))
            .cacheControl(CacheControl.noStore()).body(image.file());
    }

    @PatchMapping("/photos/{id}")
    Map<String, Object> caption(@PathVariable long tripId, @PathVariable long id, @Valid @RequestBody Caption body) {
        return photos.caption(tripId, id, body.caption());
    }

    @DeleteMapping("/photos/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable long tripId, @PathVariable long id) {
        photos.delete(tripId, id);
    }

    @PutMapping("/cover")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cover(@PathVariable long tripId, @RequestBody Cover body) {
        photos.cover(tripId, body.photoId());
    }
}
