package cn.travelarchive.photo;

import cn.travelarchive.common.ApiException;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Locale;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

@Component
class PhotoFiles {
    private static final Logger log = LoggerFactory.getLogger(PhotoFiles.class);
    private final Path root;
    private final UploadPolicy policy;

    PhotoFiles(@Value("${UPLOAD_DIR:./uploads}") String directory, UploadPolicy policy) {
        root = Path.of(directory).toAbsolutePath().normalize();
        this.policy = policy;
    }

    record Image(String name, String mimeType, long size, int width, int height) {}

    Image inspect(MultipartFile file) {
        if (file.getSize() > policy.maxFileBytes()) {
            throw new ApiException(413, "FILE_TOO_LARGE", "文件超过单张大小限制");
        }
        String name = file.getOriginalFilename();
        if (name == null || name.isBlank() || name.length() > 255 || name.chars().anyMatch(Character::isISOControl)) {
            throw ApiException.invalid("files", "照片文件名无效或超过 255 个字符");
        }
        String lower = name.toLowerCase(Locale.ROOT);
        String mime;
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) mime = "image/jpeg";
        else if (lower.endsWith(".png")) mime = "image/png";
        else throw unsupported();
        if (file.isEmpty() || !mime.equalsIgnoreCase(file.getContentType())) throw unsupported();

        try (var raw = file.getInputStream(); var input = new MemoryCacheImageInputStream(raw)) {
            var candidates = ImageIO.getImageReaders(input);
            if (!candidates.hasNext()) throw unsupported();
            ImageReader reader = candidates.next();
            try {
                if (!mime.equalsIgnoreCase("image/" + reader.getFormatName())) throw unsupported();
                reader.setInput(input, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width < 1 || height < 1 || width > 16384 || height > 16384 || (long) width * height > 60_000_000) {
                    throw new ApiException(413, "IMAGE_TOO_LARGE", "照片尺寸超过限制，请降低分辨率后再试");
                }
                // Decode a subsampled image to reject header-only files without
                // allocating a full-resolution bitmap for every camera image.
                int sample = Math.max(1, Math.max(width, height) / 1024);
                var params = reader.getDefaultReadParam();
                params.setSourceSubsampling(sample, sample, 0, 0);
                reader.read(0, params).flush();
                return new Image(name, mime, file.getSize(), width, height);
            } finally {
                reader.dispose();
            }
        } catch (IOException | IllegalArgumentException ex) {
            throw unsupported();
        }
    }

    private static ApiException unsupported() {
        return new ApiException(415, "INVALID_IMAGE", "请上传内容、类型与扩展名一致的 JPEG 或 PNG 照片");
    }

    String write(MultipartFile file) {
        String key = UUID.randomUUID().toString();
        Path path = path(key);
        try {
            Files.createDirectories(root);
            try (var in = file.getInputStream();
                 var out = Files.newOutputStream(path, StandardOpenOption.CREATE_NEW)) {
                // A later file or database constraint may fail the whole transaction.
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override public void afterCompletion(int status) {
                        if (status == STATUS_ROLLED_BACK) remove(key);
                        if (status == STATUS_UNKNOWN) log.warn("请核对照片文件的事务状态 {}", key);
                    }
                });
                in.transferTo(out);
            }
            return key;
        } catch (IOException ex) {
            log.error("写入照片文件失败 {}", key, ex);
            throw new ApiException(503, "STORAGE_ERROR", "照片保存失败，请稍后重试");
        }
    }

    Resource read(String key) {
        var file = new FileSystemResource(path(key));
        if (!file.isReadable()) throw ApiException.notFound();
        return file;
    }

    void removeAfterCommit(String key) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void afterCommit() {
                remove(key);
            }
        });
    }

    private void remove(String key) {
        try {
            Files.deleteIfExists(path(key));
        } catch (IOException | RuntimeException ex) {
            log.warn("请手动清理未删除的照片文件 {}", key, ex);
        }
    }

    private Path path(String key) {
        Path target = root.resolve(key).normalize();
        if (!root.equals(target.getParent()) || Files.isSymbolicLink(target)) throw ApiException.notFound();
        return target;
    }
}
