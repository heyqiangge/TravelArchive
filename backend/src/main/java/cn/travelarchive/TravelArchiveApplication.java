package cn.travelarchive;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.info.Info;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@SpringBootApplication
@RestController
@OpenAPIDefinition(info = @Info(title = "旅迹 Travel Archive", version = "v1",
        description = "私人旅行档案 API。先请求 /api/v1/auth/csrf，写操作使用 X-XSRF-TOKEN 请求头。"))
public class TravelArchiveApplication {
    public static void main(String[] args) {
        SpringApplication.run(TravelArchiveApplication.class, args);
    }

    @GetMapping("/api/v1/health")
    public Map<String, String> health() {
        return Map.of("status", "UP");
    }
}
