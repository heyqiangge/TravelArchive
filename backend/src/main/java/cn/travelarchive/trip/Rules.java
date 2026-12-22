package cn.travelarchive.trip;

import cn.travelarchive.common.ApiException;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;

import static cn.travelarchive.common.ApiException.*;

final class Rules {
    static final Set<String> STATES = Set.of("DRAFT","PLANNED","ONGOING","COMPLETED");
    static final Set<String> ITEMS = Set.of("PLANNED","DONE","SKIPPED");
    static final Set<String> CATEGORIES = Set.of("FOOD","TRANSPORT","LODGING","ACTIVITY","SHOPPING","OTHER");

    record Range(LocalDate start, LocalDate end) {
        Range {
            if (start.isAfter(end)) throw invalid("endDate", "结束日期不能早于开始日期");
        }

        static Range of(Fields f) {
            return new Range(f.date("startDate",true),f.date("endDate",true));
        }

        static Range of(Map<String,Object> trip) {
            return of(new Fields(trip));
        }

        boolean contains(LocalDate date) { return !date.isBefore(start) && !date.isAfter(end); }

        void check(LocalDate date, String key) {
            if (!contains(date)) throw invalid(key,"所选日期不在旅行日期范围内");
        }

        void checkStay(LocalDate first, LocalDate last) {
            if (first == null && last == null) return;
            if (first == null || last == null)
                throw invalid(first == null ? "startDate" : "endDate","请同时填写停留的起止日期");
            check(first,"startDate");
            check(last,"endDate");
            if (first.isAfter(last)) throw invalid("endDate","停留结束日期不能早于开始日期");
        }

        void checkConflicts(List<Map<String,Object>> rows) {
            var conflicts = rows.stream().filter(row -> !contains((LocalDate) row.get("date"))).toList();
            if (!conflicts.isEmpty())
                throw new ApiException(400, "DATE_CONFLICT", "已有内容超出新日期范围，请先调整",
                        Map.of(), conflicts);
        }
    }

    static void checkTimes(LocalTime start, LocalTime end) {
        if (start != null && end != null && !start.isBefore(end))
            throw invalid("endTime", "行程结束时间应晚于开始时间");
    }

    static String transition(String status, String action, Range range, LocalDate today,
                             boolean hasDestinations, boolean confirmed) {
        String expected = switch (status) {
            case "DRAFT" -> "PLAN";
            case "PLANNED" -> "START";
            case "ONGOING" -> "COMPLETE";
            case "COMPLETED" -> "REOPEN";
            default -> throw conflict("旅行状态异常");
        };
        if (!expected.equals(action)) throw conflict("当前旅行状态不支持该操作，请刷新");
        return switch (action) {
            case "PLAN" -> {
                if (!hasDestinations) throw invalid("destinations", "请至少添加一个目的地");
                if (range.start().isBefore(today)) throw invalid("startDate","开始日期不能早于今天");
                yield "PLANNED";
            }
            case "START" -> "ONGOING";
            case "COMPLETE" -> {
                if (today.isBefore(range.end()) && !confirmed) throw conflict("请确认提前完成旅行");
                yield "COMPLETED";
            }
            default -> {
                if (!confirmed) throw conflict("请确认重新开启旅行");
                yield "ONGOING";
            }
        };
    }

    static void keepDestination(String status, int size) {
        if (size == 0 && "PLANNED".equals(status))
            throw conflict("待出发的旅行至少保留一个目的地，请先新增目的地再删除");
    }

    static void checkOrder(List<Long> supplied, List<Long> existing) {
        if (supplied.size() != existing.size() || !new HashSet<>(supplied).equals(new HashSet<>(existing)))
            throw invalid("ids","排序需包含当前全部项目，不能遗漏或重复");
    }

    static Map<String,BigDecimal> totals(List<Map<String,Object>> expenses) {
        Map<String,BigDecimal> sums = new TreeMap<>();
        expenses.forEach(e -> sums.merge((String)e.get("currency"), (BigDecimal)e.get("amount"), BigDecimal::add));
        return sums;
    }

    // Both inputs have already been scoped to this trip and filtered for soft deletions.
    static Map<String,Object> statistics(List<Map<String,Object>> items, List<Map<String,Object>> entries) {
        long done = items.stream().filter(i -> "DONE".equals(i.get("status"))).count();
        long planned = items.stream().filter(i -> !"SKIPPED".equals(i.get("status"))).count();
        long discoveries = entries.stream().filter(e -> e.get("itineraryItemId") == null).count();
        var stats = new LinkedHashMap<String,Object>();
        stats.put("doneCount", done);
        stats.put("plannedCount", planned);
        stats.put("discoveryCount", discoveries);
        stats.put("completionRate", planned == 0 ? null : Math.round(done * 100.0 / planned));
        return stats;
    }
}
