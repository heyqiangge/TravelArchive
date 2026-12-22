package cn.travelarchive.photo;

import cn.travelarchive.common.Rows;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"UPLOAD_MAX_BYTES=1024", "UPLOAD_MAX_BATCH=2", "UPLOAD_PER_MINUTE=6"})
@AutoConfigureMockMvc
class AuthPhotoApiTest {
    static final String AUTH = "/api/v1/auth";
    static final String TRIPS = "/api/v1/trips/";
    static final String COOKIE = "XSRF-TOKEN";
    static final String HEADER = "X-XSRF-TOKEN";

    @TempDir static Path directory;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired Rows rows;
    @Autowired PasswordEncoder encoder;

    @DynamicPropertySource
    static void uploadRoot(DynamicPropertyRegistry registry) {
        registry.add("UPLOAD_DIR", () -> directory.toAbsolutePath().toString());
    }

    record Actor(long id, String email, MockHttpSession session, Cookie token) {}

    private JsonNode body(MvcResult result) throws Exception {
        return json.readTree(result.getResponse().getContentAsByteArray());
    }

    private Cookie bootstrap() throws Exception {
        return mvc.perform(get(AUTH + "/csrf")).andExpect(status().isOk())
            .andExpect(jsonPath("$.maxFileBytes").value(1024))
            .andExpect(jsonPath("$.maxBatch").value(2))
            .andExpect(jsonPath("$.maxPerMinute").value(6))
            .andExpect(jsonPath("$.allowedTypes[0]").value("image/jpeg"))
            .andExpect(jsonPath("$.demoEnabled").isBoolean())
            .andExpect(cookie().httpOnly(COOKIE, false))
            .andReturn().getResponse().getCookie(COOKIE);
    }

    private Actor register() throws Exception {
        Cookie token = bootstrap();
        String address = UUID.randomUUID() + "@example.test";
        var result = mvc.perform(post(AUTH + "/register").cookie(token).header(HEADER, token.getValue())
            .contentType(APPLICATION_JSON).content("""
                {"email":"%s","password":"testing123","displayName":"林海"}
                """.formatted(address.toUpperCase())))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.email").value(address))
            .andExpect(jsonPath("$.password").doesNotExist())
            .andExpect(jsonPath("$.passwordHash").doesNotExist()).andReturn();
        Cookie rotated = result.getResponse().getCookie(COOKIE);
        assertThat(rotated.getValue()).isNotEqualTo(token.getValue());
        return new Actor(body(result).get("id").asLong(), address,
            (MockHttpSession) result.getRequest().getSession(false), rotated);
    }

    private ResultActions send(Actor actor, MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.session(actor.session()).cookie(actor.token())
            .header(HEADER, actor.token().getValue()));
    }

    private long trip(Actor actor) {
        return rows.insert("""
            INSERT INTO trips (user_id,title,start_date,end_date) VALUES (?, '相册测试', '2028-01-01', '2028-01-02')
            """, actor.id());
    }

    private MockMultipartFile image(String format) throws Exception {
        var output = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 3, BufferedImage.TYPE_INT_RGB), format, output);
        return new MockMultipartFile("files", "sample." + format, "image/" + format, output.toByteArray());
    }

    @Test
    void accountLifecycleUsesBcryptAndChecksCsrfOnAllWrites() throws Exception {
        mvc.perform(get(AUTH + "/me")).andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.traceId").isString());
        mvc.perform(post(AUTH + "/login").contentType(APPLICATION_JSON).content("{}"))
            .andExpect(status().isForbidden());
        var owner = register();
        String hash = rows.jdbc().queryForObject("SELECT password_hash FROM users WHERE id=?", String.class, owner.id());
        assertThat(encoder.matches("testing123", hash)).isTrue();
        send(owner, get(AUTH + "/me")).andExpect(jsonPath("$.id").value(owner.id()));

        mvc.perform(patch(AUTH + "/me").session(owner.session()).cookie(owner.token())
            .contentType(APPLICATION_JSON).content("{\"displayName\":\"缺少请求头\"}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.traceId").isString());
        send(owner, patch(AUTH + "/me").contentType(APPLICATION_JSON).content("{\"displayName\":\"山茶\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.displayName").value("山茶"));
        send(owner, post(AUTH + "/register").contentType(APPLICATION_JSON).content("""
            {"email":"%s","password":"another-password","displayName":"重复"}
            """.formatted(owner.email()))).andExpect(status().isConflict())
            .andExpect(jsonPath("$.fieldErrors.email").isString());
        send(owner, post(AUTH + "/logout")).andExpect(status().isNoContent())
            .andExpect(cookie().maxAge(COOKIE, 0)).andExpect(cookie().maxAge("JSESSIONID", 0));
        assertThat(owner.session().isInvalid()).isTrue();

        var token = bootstrap();
        String credentials = "{\"email\":\"" + owner.email() + "\",\"password\":\"%s\"}";
        mvc.perform(post(AUTH + "/login").cookie(token).header(HEADER, token.getValue())
            .contentType(APPLICATION_JSON).content(credentials.formatted("wrong-password")))
            .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.message").value("邮箱或密码不正确"));
        var relogin = mvc.perform(post(AUTH + "/login").cookie(token).header(HEADER, token.getValue())
            .contentType(APPLICATION_JSON).content(credentials.formatted("testing123")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.displayName").value("山茶")).andReturn();
        assertThat(relogin.getResponse().getCookie(COOKIE).getValue()).isNotEqualTo(token.getValue());
    }

    @Test
    void uploadsArePrivateAndDeletingCoverResetsOnlyTheMatchingReference() throws Exception {
        var owner = register();
        var other = register();
        long trip = trip(owner);
        String base = TRIPS + trip;
        var jpg = image("jpeg");
        var result = send(owner, multipart(base + "/photos").file(jpg).file(image("png")))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.items.length()").value(2))
            .andExpect(jsonPath("$.items[0].width").value(2))
            .andExpect(jsonPath("$.items[0].height").value(3))
            .andExpect(jsonPath("$.items[0].storageKey").doesNotExist()).andReturn();
        long cover = body(result).at("/items/0/id").asLong();
        long ordinary = body(result).at("/items/1/id").asLong();
        String photo = base + "/photos/" + cover;
        String contentUrl = photo + "/content";
        String storageKey = rows.jdbc().queryForObject("SELECT storage_key FROM photos WHERE id=?", String.class, cover);
        assertThat(storageKey).isNotEqualTo(jpg.getOriginalFilename());
        assertThat(directory.resolve(storageKey)).exists();

        mvc.perform(get(contentUrl)).andExpect(status().isUnauthorized());
        send(other, get(contentUrl)).andExpect(status().isNotFound());
        send(other, delete(photo)).andExpect(status().isNotFound());
        send(other, patch(photo).contentType(APPLICATION_JSON).content("{\"caption\":\"匿名\"}"))
            .andExpect(status().isNotFound());
        send(owner, get(contentUrl)).andExpect(status().isOk()).andExpect(content().bytes(jpg.getBytes()))
            .andExpect(content().contentType("image/jpeg")).andExpect(header().string("Cache-Control", "no-store"));
        send(owner, patch(photo).contentType(APPLICATION_JSON).content("{\"caption\":\"秋天\"}"))
            .andExpect(jsonPath("$.caption").value("秋天"));
        send(owner, put(base + "/cover").contentType(APPLICATION_JSON).content("{\"photoId\":" + cover + "}"))
            .andExpect(status().isNoContent());
        send(owner, delete(base + "/photos/" + ordinary)).andExpect(status().isNoContent());
        String query = "SELECT cover_photo_id FROM trips WHERE id=?";
        assertThat(rows.jdbc().queryForObject(query, Long.class, trip)).isEqualTo(cover);
        send(owner, delete(photo)).andExpect(status().isNoContent());
        assertThat(rows.jdbc().queryForObject(query, Long.class, trip)).isNull();
        assertThat(directory.resolve(storageKey)).doesNotExist();
        send(owner, get(contentUrl)).andExpect(status().isNotFound());
    }

    @Test
    void photoLinksMustBeLocalAndActiveAndSoftDeletingParentRevokesContent() throws Exception {
        var owner = register();
        long trip = trip(owner);
        long other = trip(owner);
        long entry = rows.insert("""
            INSERT INTO travel_entries (trip_id,entry_date,title) VALUES (?, '2028-01-01', '晨光')
            """, trip);
        String base = TRIPS + trip;
        String entryParam = Long.toString(entry);
        send(owner, multipart(TRIPS + other + "/photos").file(image("png")).param("entryId", entryParam))
            .andExpect(status().isNotFound());
        var result = send(owner, multipart(base + "/photos").file(image("png")).param("entryId", entryParam))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.items[0].entryId").value(entry)).andReturn();
        long id = body(result).at("/items/0/id").asLong();
        String payload = "{\"photoId\":" + id + "}";
        send(owner, put(TRIPS + other + "/cover").contentType(APPLICATION_JSON).content(payload))
            .andExpect(status().isNotFound());
        send(owner, put(base + "/cover").contentType(APPLICATION_JSON).content(payload))
            .andExpect(status().isBadRequest());
        rows.jdbc().update("UPDATE trips SET deleted_at=UTC_TIMESTAMP() WHERE id=?", trip);
        send(owner, get(base + "/photos/" + id + "/content")).andExpect(status().isNotFound());
        send(owner, multipart(base + "/photos").file(image("png"))).andExpect(status().isNotFound());
        assertThat(rows.jdbc().queryForObject("SELECT count(*) FROM photos WHERE id=?", Long.class, id)).isOne();
    }

    @Test
    void deletingEntryKeepsThePhotoAndExpenseInTheTripWithoutDanglingLinks() throws Exception {
        var owner = register();
        String base = TRIPS + trip(owner);
        var entryResult = send(owner, post(base + "/entries").contentType(APPLICATION_JSON).content("""
            {"title":"湖畔午餐","entryDate":"2028-01-01"}
            """)).andExpect(status().isCreated()).andReturn();
        long entry = body(entryResult).get("id").asLong();
        var original = image("png");
        var upload = send(owner, multipart(base + "/photos").file(original).param("entryId", Long.toString(entry)))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.items[0].entryId").value(entry)).andReturn();
        long photo = body(upload).at("/items/0/id").asLong();
        var expenseResult = send(owner, post(base + "/expenses").contentType(APPLICATION_JSON).content("""
            {"expenseDate":"2028-01-01","category":"FOOD","amount":"38.50","currency":"CNY","entryId":%d}
            """.formatted(entry))).andExpect(status().isCreated())
            .andExpect(jsonPath("$.entryId").value(entry)).andReturn();
        long expense = body(expenseResult).get("id").asLong();

        send(owner, delete(base + "/entries/" + entry)).andExpect(status().isNoContent());
        send(owner, get(base + "/entries/" + entry)).andExpect(status().isNotFound());
        var archive = body(send(owner, get(base + "/archive")).andExpect(status().isOk()).andReturn());
        assertThat(archive.get("entries").size()).isZero();
        assertThat(archive.get("discoveryCount").asInt()).isZero();
        assertThat(archive.get("photos").size()).isOne();
        assertThat(archive.at("/photos/0/id").asLong()).isEqualTo(photo);
        assertThat(archive.at("/photos/0/entryId").isNull()).isTrue();
        assertThat(archive.get("expenses").size()).isOne();
        assertThat(archive.at("/expenses/0/id").asLong()).isEqualTo(expense);
        assertThat(archive.at("/expenses/0/entryId").isNull()).isTrue();
        assertThat(archive.at("/totals/CNY").decimalValue()).isEqualByComparingTo("38.50");
        send(owner, get(base + "/photos/" + photo + "/content"))
            .andExpect(status().isOk()).andExpect(content().bytes(original.getBytes()));
    }

    @Test
    void rejectsInvalidContentLimitsAndRollsBackPartiallyWrittenBatches() throws Exception {
        var owner = register();
        long trip = trip(owner);
        String upload = TRIPS + trip + "/photos";
        var png = image("png");
        var disguised = new MockMultipartFile("files", "fake.jpg", "image/jpeg", png.getBytes());
        var corrupt = new MockMultipartFile("files", "fake.png", "image/png", new byte[]{3, 5, 7});
        var large = new MockMultipartFile("files", "large.png", "image/png", new byte[1025]);
        long before;
        try (var files = Files.list(directory)) { before = files.count(); }
        send(owner, multipart(upload).file(png).file(disguised)).andExpect(status().isUnsupportedMediaType());
        assertThat(rows.jdbc().queryForObject("SELECT count(*) FROM photos WHERE trip_id=?", Long.class, trip)).isZero();
        try (var files = Files.list(directory)) { assertThat(files.count()).isEqualTo(before); }
        send(owner, multipart(upload).file(corrupt)).andExpect(status().isUnsupportedMediaType());
        send(owner, multipart(upload).file(large)).andExpect(status().isPayloadTooLarge());
        send(owner, multipart(upload).file(png).file(png).file(png)).andExpect(status().isBadRequest());
        send(owner, multipart(upload).file(png).file(png)).andExpect(status().isCreated());
        send(owner, multipart(upload).file(png)).andExpect(status().isTooManyRequests());
    }
}
