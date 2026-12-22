package cn.travelarchive;

import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;

public class TestDatabaseGuard implements ApplicationContextInitializer<ConfigurableApplicationContext> {
    @Override
    public void initialize(ConfigurableApplicationContext context) {
        String url = context.getEnvironment().getProperty("spring.datasource.url", "");
        if (!url.matches("jdbc:mysql://[^/?]+/travel_test([?].*)?")) {
            throw new IllegalStateException("仅允许连接 travel_test 测试库，请 source scripts/env.sh test");
        }
    }
}
