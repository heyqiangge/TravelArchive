package cn.travelarchive.auth;

import cn.travelarchive.photo.UploadPolicy;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
class AuthController {
    record Registration(
        @NotBlank(message="请输入邮箱") @Email(message="邮箱格式不正确") @Size(max=190, message="邮箱过长") String email,
        @NotBlank(message="请输入密码") String password,
        @NotBlank(message="请输入显示名") @Size(max=60, message="显示名最多 60 个字符") String displayName) {}
    record Credentials(
        @NotBlank(message="请输入邮箱") @Size(max=190, message="邮箱过长") String email,
        @NotBlank(message="请输入密码") String password) {}
    record Rename(@NotBlank(message="请输入显示名") @Size(max=60, message="显示名最多 60 个字符") String displayName) {}

    private final AccountService accounts;
    private final CookieCsrfTokenRepository csrf;
    private final HttpSessionSecurityContextRepository sessions;
    record ClientSettings(@JsonUnwrapped UploadPolicy upload, String businessZone, List<String> currencies) {}
    private final ClientSettings settings;
    private final boolean secure;

    AuthController(AccountService accounts, CookieCsrfTokenRepository csrf,
                   HttpSessionSecurityContextRepository sessions, UploadPolicy policy,
                   @Value("${travel.zone}") String zone,
                   @Value("${travel.currencies}") List<String> currencies,
                   @Value("${COOKIE_SECURE:false}") boolean secure) {
        this.accounts = accounts;
        this.csrf = csrf;
        this.sessions = sessions;
        this.settings = new ClientSettings(policy, zone, List.copyOf(currencies));
        this.secure = secure;
    }

    @GetMapping("/csrf")
    ClientSettings bootstrap(HttpServletRequest request, HttpServletResponse response) {
        csrf.saveToken(csrf.generateToken(request), request, response);
        return settings;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    AccountService.Account register(@Valid @RequestBody Registration data,
                                    HttpServletRequest request, HttpServletResponse response) {
        var account = accounts.register(data.email(), data.password(), data.displayName());
        return signIn(account, request, response);
    }

    @PostMapping("/login")
    AccountService.Account login(@Valid @RequestBody Credentials data,
                                 HttpServletRequest request, HttpServletResponse response) {
        return signIn(accounts.login(data.email(), data.password()), request, response);
    }

    private AccountService.Account signIn(AccountService.Account account, HttpServletRequest request,
                                          HttpServletResponse response) {
        if (request.getSession(false) != null) request.changeSessionId();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
            Long.toString(account.id()), null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        SecurityContextHolder.setContext(context);
        sessions.saveContext(context, request, response);
        csrf.saveToken(csrf.generateToken(request), request, response);
        return account;
    }

    @GetMapping("/me")
    AccountService.Account me() {
        return accounts.get(CurrentUser.id());
    }

    @PatchMapping("/me")
    AccountService.Account rename(@Valid @RequestBody Rename data) {
        return accounts.rename(data.displayName());
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request, HttpServletResponse response) {
        var handler = new SecurityContextLogoutHandler();
        handler.setSecurityContextRepository(sessions);
        handler.logout(request, response, SecurityContextHolder.getContext().getAuthentication());
        csrf.saveToken(null, request, response);
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from("JSESSIONID", "")
            .path("/").sameSite("Lax").httpOnly(true).secure(secure).maxAge(0).build().toString());
    }
}
