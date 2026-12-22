package cn.travelarchive.trip;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/trips")
@Tag(name="旅行、行程及档案")
class TravelController {
    private final TravelQueries read;
    private final TripService trips;
    private final PlannerService planner;
    private final JournalService journal;

    TravelController(TravelQueries read, TripService trips, PlannerService planner, JournalService journal) {
        this.read = read;
        this.trips = trips;
        this.planner = planner;
        this.journal = journal;
    }

    @Operation(summary = "当前用户的旅行列表")
    @GetMapping
    Map<String,Object> list(@RequestParam(defaultValue="") String status,
                            @RequestParam(defaultValue="") String q,
                            @RequestParam(defaultValue="1") int page,
                            @RequestParam(defaultValue="20") int size) {
        return read.list(status,q.strip(),page,size);
    }

    @Operation(summary = "软删除旅行")
    @DeleteMapping("/{trip}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteTrip(@PathVariable long trip, @RequestParam(required=false) Long version) {
        trips.delete(trip,version);
    }

    @Operation(summary = "切换状态", description = "action 为 PLAN、START、COMPLETE 或 REOPEN。提前完成或重新开启须 confirmed=true。")
    @PostMapping("/{trip}/transitions")
    Map<String,Object> transition(@PathVariable long trip,@RequestBody Map<String,Object> body) {
        return trips.transition(trip,new Fields(body).required("action",16),Boolean.TRUE.equals(body.get("confirmed")));
    }

    @Operation(summary = "按日期查询旅行记录")
    @GetMapping("/{trip}/entries")
    List<Map<String,Object>> entries(@PathVariable long trip,@RequestParam(required=false) LocalDate from,
                                     @RequestParam(required=false) LocalDate to) {
        return read.entries(trip,from,to);
    }

    @Operation(summary = "创建旅行草稿")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Map<String,Object> createTrip(
            @RequestBody @Schema(example = "{\"title\":\"江南漫步\",\"startDate\":\"2027-03-03\",\"endDate\":\"2027-03-08\",\"summary\":\"春日旅行\",\"budgetAmount\":2000,\"budgetCurrency\":\"CNY\",\"destinations\":[{\"name\":\"杭州\"}]}")
            Map<String,Object> body) {
        return trips.save(null,body);
    }

    @Operation(summary = "旅行详情")
    @GetMapping("/{trip}")
    Map<String,Object> getTrip(@PathVariable long trip) {
        return read.detail(trip);
    }

    @Operation(summary = "编辑旅行及目的地")
    @PatchMapping("/{trip}")
    Map<String,Object> updateTrip(@PathVariable long trip,
            @RequestBody @Schema(example = "{\"title\":\"江南漫步\",\"startDate\":\"2027-03-03\",\"endDate\":\"2027-03-08\",\"summary\":\"春日旅行\",\"budgetAmount\":2000,\"budgetCurrency\":\"CNY\",\"destinations\":[{\"name\":\"杭州\"}]}")
            Map<String,Object> body) {
        return trips.save(trip,body);
    }

    @Operation(summary = "档案聚合")
    @GetMapping("/{trip}/archive")
    Map<String,Object> archive(@PathVariable long trip) {
        return read.archive(trip);
    }

    @Operation(summary = "有序目的地")
    @GetMapping("/{trip}/destinations")
    List<Map<String,Object>> getDestinations(@PathVariable long trip) {
        return read.destinations(trip);
    }

    @Operation(summary = "添加目的地")
    @PostMapping("/{trip}/destinations")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String,Object> addDestination(@PathVariable long trip,
            @RequestBody @Schema(example = "{\"name\":\"杭州\",\"countryRegion\":\"中国\",\"startDate\":null,\"endDate\":null,\"latitude\":30.274,\"longitude\":120.155}")
            Map<String,Object> body) {
        return trips.saveDestination(trip,null,body);
    }

    @Operation(summary = "编辑目的地")
    @PatchMapping("/{trip}/destinations/{id}")
    Map<String,Object> editDestination(@PathVariable long trip, @PathVariable long id,
            @RequestBody @Schema(example = "{\"name\":\"杭州\",\"countryRegion\":\"中国\",\"startDate\":null,\"endDate\":null,\"latitude\":30.274,\"longitude\":120.155}")
            Map<String,Object> body) {
        return trips.saveDestination(trip,id,body);
    }

    @Operation(summary = "删除目的地")
    @DeleteMapping("/{trip}/destinations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteDestination(@PathVariable long trip, @PathVariable long id) {
        trips.deleteDestination(trip,id);
    }

    @Operation(summary = "调整完整目的地顺序")
    @PutMapping("/{trip}/destinations/order")
    List<Map<String,Object>> orderDestinations(@PathVariable long trip,
            @RequestBody @Schema(example = "{\"ids\":[2,1]}")
            Map<String,Object> body) {
        return trips.reorder(trip,new Fields(body).ids());
    }

    @Operation(summary = "读取每日计划")
    @GetMapping("/{trip}/days")
    List<Map<String,Object>> getDays(@PathVariable long trip) {
        return read.days(trip);
    }

    @Operation(summary = "保存每日主题及备注")
    @PutMapping("/{trip}/days/{date}")
    Map<String,Object> saveDay(@PathVariable long trip, @PathVariable LocalDate date,
            @RequestBody @Schema(example = "{\"title\":\"西湖\",\"note\":\"湖畔徒步\"}")
            Map<String,Object> body) {
        return planner.day(trip,date,new Fields(body));
    }

    @Operation(summary = "添加计划行程")
    @PostMapping("/{trip}/days/{date}/items")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String,Object> addItem(@PathVariable long trip, @PathVariable LocalDate date,
            @RequestBody @Schema(example = "{\"title\":\"西湖游船\",\"startTime\":\"09:00\",\"endTime\":\"10:00\",\"locationName\":\"杭州\",\"description\":\"备雨具\",\"status\":\"PLANNED\"}")
            Map<String,Object> body) {
        return planner.saveItem(trip,null,date,body);
    }

    @Operation(summary = "编辑计划行程")
    @PatchMapping("/{trip}/items/{id}")
    Map<String,Object> editItem(@PathVariable long trip, @PathVariable long id,
            @RequestBody @Schema(example = "{\"title\":\"西湖游船\",\"startTime\":\"09:00\",\"endTime\":\"10:00\",\"locationName\":\"杭州\",\"description\":\"备雨具\",\"status\":\"PLANNED\"}")
            Map<String,Object> body) {
        return planner.saveItem(trip,id,null,body);
    }

    @Operation(summary = "删除无关联的行程")
    @DeleteMapping("/{trip}/items/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteItem(@PathVariable long trip, @PathVariable long id) {
        planner.deleteItem(trip,id);
    }

    @Operation(summary = "调整当日行程顺序")
    @PutMapping("/{trip}/days/{date}/items/order")
    List<Map<String,Object>> orderItems(@PathVariable long trip, @PathVariable LocalDate date,
            @RequestBody @Schema(example = "{\"ids\":[2,1]}")
            Map<String,Object> body) {
        return planner.reorder(trip,date,new Fields(body).ids());
    }

    @Operation(summary = "读取旅行记录")
    @GetMapping("/{trip}/entries/{id}")
    Map<String,Object> entry(@PathVariable long trip, @PathVariable long id) {
        return read.entry(trip,id);
    }

    @Operation(summary = "添加旅行记录")
    @PostMapping("/{trip}/entries")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String,Object> addEntry(@PathVariable long trip,
            @RequestBody @Schema(example = "{\"entryDate\":\"2027-03-03\",\"occurredAt\":\"2027-03-03T09:32\",\"title\":\"雨中泛舟\",\"body\":\"薄雾\",\"locationName\":\"杭州\",\"itineraryItemId\":null}")
            Map<String,Object> body) {
        return journal.saveEntry(trip,null,body);
    }

    @Operation(summary = "编辑旅行记录")
    @PatchMapping("/{trip}/entries/{id}")
    Map<String,Object> editEntry(@PathVariable long trip, @PathVariable long id,
            @RequestBody @Schema(example = "{\"entryDate\":\"2027-03-03\",\"occurredAt\":\"2027-03-03T09:32\",\"title\":\"雨中泛舟\",\"body\":\"薄雾\",\"locationName\":\"杭州\",\"itineraryItemId\":null}")
            Map<String,Object> body) {
        return journal.saveEntry(trip,id,body);
    }

    @Operation(summary = "删除记录并保留照片与消费")
    @DeleteMapping("/{trip}/entries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteEntry(@PathVariable long trip, @PathVariable long id) {
        journal.deleteEntry(trip,id);
    }

    @Operation(summary = "消费及分币种合计")
    @GetMapping("/{trip}/expenses")
    Map<String,Object> getExpenses(@PathVariable long trip) {
        return read.expenses(trip);
    }

    @Operation(summary = "添加消费")
    @PostMapping("/{trip}/expenses")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String,Object> addExpense(@PathVariable long trip,
            @RequestBody @Schema(example = "{\"expenseDate\":\"2027-03-03\",\"amount\":30,\"currency\":\"CNY\",\"category\":\"FOOD\",\"note\":\"午饭\",\"entryId\":null}")
            Map<String,Object> body) {
        return journal.saveExpense(trip,null,body);
    }

    @Operation(summary = "编辑消费")
    @PatchMapping("/{trip}/expenses/{id}")
    Map<String,Object> editExpense(@PathVariable long trip, @PathVariable long id,
            @RequestBody @Schema(example = "{\"expenseDate\":\"2027-03-03\",\"amount\":30,\"currency\":\"CNY\",\"category\":\"FOOD\",\"note\":\"午饭\",\"entryId\":null}")
            Map<String,Object> body) {
        return journal.saveExpense(trip,id,body);
    }

    @Operation(summary = "删除消费")
    @DeleteMapping("/{trip}/expenses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteExpense(@PathVariable long trip, @PathVariable long id) {
        journal.deleteExpense(trip,id);
    }
}
