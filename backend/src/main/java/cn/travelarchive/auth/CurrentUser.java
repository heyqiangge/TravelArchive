package cn.travelarchive.auth;

import cn.travelarchive.common.ApiException;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

public final class CurrentUser {
    private CurrentUser() {}

    /** The principal is the database id, set only by the server at login. */
    public static long id() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            throw new ApiException(401, "UNAUTHENTICATED", "请先登录");
        }
        return Long.parseLong(auth.getName());
    }
}
