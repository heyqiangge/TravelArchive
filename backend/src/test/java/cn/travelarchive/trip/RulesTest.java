package cn.travelarchive.trip;

import cn.travelarchive.common.ApiException;
import cn.travelarchive.trip.Rules.Range;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class RulesTest {
    private final LocalDate today = LocalDate.of(2026,12,20);
    private final Range range = new Range(today.plusDays(1),today.plusDays(3));

    @ParameterizedTest
    @CsvSource({"DRAFT,PLAN,PLANNED", "PLANNED,START,ONGOING", "ONGOING,COMPLETE,COMPLETED",
                "COMPLETED,REOPEN,ONGOING"})
    void onlyPermittedNextActionSucceeds(String state, String action, String expected) {
        assertEquals(expected, Rules.transition(state,action,range,today,true,true));
        for (String candidate : List.of("PLAN","START","COMPLETE","REOPEN","ARCHIVE"))
            if (!candidate.equals(action))
                assertThrows(ApiException.class, () -> Rules.transition(state,candidate,range,today,true,true));
    }

    @Test
    void planChecksBothDateAndDestinations() {
        assertThrows(ApiException.class, () -> Rules.transition("DRAFT","PLAN",range,today,false,false));
        assertThrows(ApiException.class, () -> Rules.transition("DRAFT","PLAN",range,range.end(),true,false));
        assertEquals("PLANNED", Rules.transition("DRAFT","PLAN",range,range.start(),true,false));
    }

    @Test
    void startMayBeEarlyButCompletingEarlyAndReopeningNeedConfirmation() {
        assertEquals("ONGOING",Rules.transition("PLANNED","START",range,today,true,false));
        assertThrows(ApiException.class, () -> Rules.transition("ONGOING","COMPLETE",range,today,true,false));
        assertThrows(ApiException.class, () -> Rules.transition("COMPLETED","REOPEN",range,today,true,false));
        assertEquals("COMPLETED",Rules.transition("ONGOING","COMPLETE",range,range.end(),true,false));
    }

    @Test
    void intervalsRespectTripBoundsAndClockOrder() {
        assertThrows(ApiException.class, () -> new Range(today,today.minusDays(1)));
        assertThrows(ApiException.class, () -> range.check(today,"tripDate"));
        assertThrows(ApiException.class, () -> range.checkStay(null,today));
        assertThrows(ApiException.class, () -> range.checkStay(range.end(),range.start()));
        assertThrows(ApiException.class, () -> Rules.checkTimes(LocalTime.NOON,LocalTime.NOON));
        assertThrows(ApiException.class, () -> Rules.checkTimes(LocalTime.NOON,LocalTime.MIN));
        range.checkStay(range.start(),range.end());
        range.checkStay(null,null);
        Rules.checkTimes(LocalTime.NOON,null);
        assertThrows(ApiException.class, () -> new Fields(Map.of("occurredAt","2026-12-21T10:00")).occurredAt(today));
    }

    @Test
    void shrinkingListsOnlyOffendingRows() {
        Map<String,Object> outside = Map.of("date",today,"type","EXPENSE","id",3L);
        Map<String,Object> inside = Map.of("date",range.end(),"type","ENTRY","id",4L);
        var ex = assertThrows(ApiException.class, () -> range.checkConflicts(List.of(outside,inside)));
        assertEquals(List.of(outside),ex.conflicts);
    }

    @Test
    void coordinatePairsAndBounds() {
        assertThrows(ApiException.class, () -> new Fields(Map.of("latitude",20)).coordinates());
        assertThrows(ApiException.class, () -> new Fields(Map.of("latitude",91,"longitude",110)).coordinates());
        assertThrows(ApiException.class, () -> new Fields(Map.of("latitude",20,"longitude",-181)).coordinates());
        assertThrows(ApiException.class, () -> new Fields(Map.of("latitude",20.1111111,"longitude",120)).coordinates());
        assertEquals(BigDecimal.valueOf(-90),new Fields(Map.of("latitude",-90,"longitude",180)).coordinates().latitude());
    }

    @Test
    void moneyCannotRoundSilently() {
        for (String value : List.of("-0.01","12.999","10000000000","1e5","NaN",""))
            assertThrows(ApiException.class, () -> new Fields(Map.of("amount",value)).money("amount",true));
        assertEquals(new BigDecimal("0.00"),new Fields(Map.of("amount","0.00")).money("amount",true));
        assertThrows(ApiException.class, () -> new Fields(Map.of("currency","ZZZ")).choice("currency",Set.of("CNY"),"CNY"));
    }

    @Test
    void totalsAreExactAndSeparateByCurrency() {
        var result = Rules.totals(List.of(
                Map.of("amount",new BigDecimal("0.10"),"currency","CNY"),
                Map.of("amount",new BigDecimal("0.20"),"currency","CNY"),
                Map.of("amount",new BigDecimal("9.80"),"currency","USD")));
        assertEquals(Map.of("CNY",new BigDecimal("0.30"),"USD",new BigDecimal("9.80")),result);
    }

    @Test
    void ratiosExcludeSkippedPlansAndDetectUnplannedEntries() {
        var result = Rules.statistics(List.of(Map.of("status","DONE"),Map.of("status","PLANNED"),
                Map.of("status","SKIPPED")),List.of(Map.of("itineraryItemId",2L),Map.of()));
        assertEquals(50L,result.get("completionRate"));
        assertEquals(1L,result.get("discoveryCount"));
        assertNull(Rules.statistics(List.of(Map.of("status","SKIPPED")),List.of()).get("completionRate"));
    }

    @Test
    void orderRequiresEveryIdExactlyOnce() {
        List<Long> actual = List.of(2L,4L);
        Rules.checkOrder(List.of(4L,2L),actual);
        assertThrows(ApiException.class, () -> Rules.checkOrder(List.of(4L,4L),actual));
        assertThrows(ApiException.class, () -> Rules.checkOrder(List.of(4L,3L),actual));
        assertThrows(ApiException.class, () -> Rules.checkOrder(List.of(4L),actual));
    }
}
