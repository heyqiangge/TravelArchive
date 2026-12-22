package cn.travelarchive.auth;

import cn.travelarchive.common.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class AccountService {
    record Account(long id, String email, String displayName) {}

    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final AuthenticationManager authentication;

    AccountService(JdbcTemplate jdbc, PasswordEncoder encoder, AuthenticationManager authentication) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.authentication = authentication;
    }

    @Transactional
    Account register(String email, String password, String displayName) {
        String address = email.strip().toLowerCase(Locale.ROOT);
        if (password.codePointCount(0, password.length()) < 8
                || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            String message = "密码至少 8 个字符，最多 72 个 UTF-8 字节";
            throw new ApiException(400, "INVALID_PASSWORD", message, Map.of("password", message));
        }
        try {
            jdbc.update("INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)",
                        address, encoder.encode(password), displayName.strip());
        } catch (DuplicateKeyException ex) {
            String message = "该邮箱已注册，请直接登录";
            throw new ApiException(409, "EMAIL_TAKEN", message, Map.of("email", message));
        }
        return get(jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, address));
    }

    Account login(String email, String password) {
        try {
            if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
                throw new BadCredentialsException("无效凭据");
            }
            var token = UsernamePasswordAuthenticationToken.unauthenticated(
                email.strip().toLowerCase(Locale.ROOT), password);
            return get(Long.parseLong(authentication.authenticate(token).getName()));
        } catch (BadCredentialsException ex) {
            throw new ApiException(401, "BAD_CREDENTIALS", "邮箱或密码不正确");
        }
    }

    Account get(long id) {
        return jdbc.query("SELECT id, email, display_name FROM users WHERE id = ?",
            (rs, i) -> new Account(rs.getLong("id"), rs.getString("email"), rs.getString("display_name")),
            id).stream().findFirst().orElseThrow(() ->
                new ApiException(401, "UNAUTHENTICATED", "请重新登录"));
    }

    @Transactional
    Account rename(String displayName) {
        long id = CurrentUser.id();
        jdbc.update("UPDATE users SET display_name = ? WHERE id = ?", displayName.strip(), id);
        return get(id);
    }
}
