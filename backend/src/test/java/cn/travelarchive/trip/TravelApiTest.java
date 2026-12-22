package cn.travelarchive.trip;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class TravelApiTest {
    private static final String ROOT = "/api/v1/trips";
    private static final String TOKEN = "XSRF-TOKEN";
    private static final String HEADER = "X-XSRF-TOKEN";
    private static final String DAY = "2099-02-10";
    private static final String END = "2099-02-11";
    private static final Map<String,Object> TRIP = Map.of(
            "title","海边两日","startDate",DAY,"endDate",END,
            "destinations",List.of(Map.of("name","青岛"),Map.of("name","崂山")));
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    private record Client(MockHttpSession session,Cookie cookie) {}

    private Client register() throws Exception {
        Cookie token = mvc.perform(get("/api/v1/auth/csrf")).andReturn().getResponse().getCookie(TOKEN);
        var response = mvc.perform(post("/api/v1/auth/register").cookie(token).header(HEADER,token.getValue())
                .contentType(APPLICATION_JSON).content(json.writeValueAsBytes(Map.of("displayName","小田",
                        "email", UUID.randomUUID()+"@example.test","password","test-12345"))))
                .andExpect(status().isCreated()).andReturn();
        return new Client((MockHttpSession)response.getRequest().getSession(false),response.getResponse().getCookie(TOKEN));
    }

    private JsonNode call(Client c, MockHttpServletRequestBuilder request, Object body, int expected) throws Exception {
        request.session(c.session()).cookie(c.cookie()).header(HEADER,c.cookie().getValue());
        if (body != null) request.contentType(APPLICATION_JSON).content(json.writeValueAsBytes(body));
        var result = mvc.perform(request).andExpect(status().is(expected)).andReturn();
        if (expected == 204) return null;
        var value = json.readTree(result.getResponse().getContentAsByteArray());
        if (expected >= 400) {
            assertTrue(value.hasNonNull("traceId"));
            assertTrue(value.hasNonNull("message"));
        }
        return value;
    }

    private String create(Client c) throws Exception {
        return ROOT+"/"+call(c,post(ROOT),TRIP,201).get("id").asLong();
    }

    @Test
    void creationAndReorderAreAtomicAndVersionChecked() throws Exception {
        var c = register();
        call(c,post(ROOT),Map.of("title","无效","startDate",DAY,"endDate",END,
                "destinations",List.of(Map.of("name","有效"),Map.of("name",""))),400);
        assertEquals(0,call(c,get(ROOT),null,200).get("total").asInt());
        var trip = create(c);
        var data = call(c,get(trip),null,200);
        var a = data.at("/destinations/0/id").asLong();
        var b = data.at("/destinations/1/id").asLong();
        var version = data.get("version").asLong();
        call(c,put(trip+"/destinations/order"),Map.of("ids",List.of(a,a)),400);
        var sorted = call(c,put(trip+"/destinations/order"),Map.of("ids",List.of(b,a)),200);
        assertEquals("崂山",sorted.at("/0/name").asText());
        assertEquals(1, sorted.at("/1/sequenceNo").asInt());
        call(c,delete(trip+"?version="+version),null,409);
        call(c,patch(trip),Map.of("title","不应保存","destinations",List.of(Map.of("id",a),Map.of("id",a))),400);
        assertEquals("海边两日",call(c,get(trip),null,200).get("title").asText());
        call(c,patch(trip),Map.of("destinations",List.of(Map.of("id",a,"name","老城"),Map.of("name","威海"))),200);
        assertEquals(1,call(c,get(ROOT).param("q","威海"),null,200).get("total").asInt());
        call(c,post(trip+"/transitions"),Map.of("action","COMPLETE"),409);
        call(c,post(trip+"/transitions"),Map.of("action","PLAN"),200);
        call(c,delete(trip+"/destinations/"+a),null,204);
        call(c,patch(trip),Map.of("destinations",List.of()),409);
        long last = call(c,get(trip+"/destinations"),null,200).at("/0/id").asLong();
        call(c,delete(trip+"/destinations/"+last),null,409);
        call(c,post(trip+"/transitions"),Map.of("action","START"),200);
        call(c,delete(trip+"/destinations/"+last),null,204);
        call(c,post(trip+"/transitions"),Map.of("action","COMPLETE"),409);
        var done = call(c,post(trip+"/transitions"),Map.of("action","COMPLETE","confirmed",true),200);
        assertEquals("COMPLETED",done.get("status").asText());
        call(c,post(trip+"/transitions"),Map.of("action","REOPEN"),409);
        call(c,post(trip+"/transitions"),Map.of("action","REOPEN","confirmed",true),200);
    }

    @Test
    void planningRecordsExpensesAndArchivalRemainConsistent() throws Exception {
        var c = register();
        var trip = create(c);
        String day = trip+"/days/"+DAY;
        call(c,put(day),Map.of("title","海边"),200);
        call(c,put(day),Map.of("title","海边一日"),200);
        call(c,post(day+"/items"),Map.of("title","日出","startTime","09:00","endTime","08:00"),400);
        long a = call(c,post(day+"/items"),Map.of("title","日出","status","DONE"),201).get("id").asLong();
        long b = call(c,post(day+"/items"),Map.of("title","午餐","status","SKIPPED"),201).get("id").asLong();
        var days = call(c,put(day+"/items/order"),Map.of("ids",List.of(b,a)),200);
        assertEquals(1,days.size());
        assertEquals("午餐",days.at("/0/items/0/title").asText());
        call(c,put(day+"/items/order"),Map.of("ids",List.of(a)),400);
        long linked = call(c,post(trip+"/entries"),
                Map.of("entryDate",DAY,"title","看日出","itineraryItemId",a,"occurredAt",DAY+"T07:12"),201).get("id").asLong();
        long free = call(c,post(trip+"/entries"),Map.of("entryDate",END,"title","听海"),201).get("id").asLong();
        call(c,delete(trip+"/items/"+a),null,409);
        long charge = call(c,post(trip+"/expenses"),
                Map.of("expenseDate",END,"amount",19.98,"category","FOOD","entryId",linked),201).get("id").asLong();
        call(c,post(trip+"/expenses"),Map.of("expenseDate",END,"amount",2,"currency","USD","category","OTHER"),201);
        var archive = call(c,get(trip+"/archive"),null,200);
        assertEquals(1,archive.get("discoveryCount").asInt());
        assertEquals(100,archive.get("completionRate").asInt());
        assertEquals(2,archive.get("entries").size());
        assertEquals(19.98,archive.at("/totals/CNY").asDouble());
        assertEquals(2,archive.at("/totals/USD").asInt());
        var conflicts = call(c,patch(trip),Map.of("endDate",DAY),400).get("conflicts");
        assertEquals(3,conflicts.size());
        assertEquals(END,call(c,get(trip),null,200).get("endDate").asText());
        call(c,delete(trip+"/entries/"+linked),null,204);
        call(c,delete(trip+"/entries/"+free),null,204);
        call(c,delete(trip+"/items/"+a),null,204);
        call(c,patch(trip+"/expenses/"+charge),Map.of("amount","21.45"),200);
        var updated = call(c,get(trip+"/archive"),null,200);
        assertTrue(updated.at("/expenses/0/entryId").isNull());
        assertTrue(updated.get("completionRate").isNull());
        assertEquals(0,updated.get("discoveryCount").asInt());
        assertEquals(21.45,updated.at("/totals/CNY").asDouble());
        call(c,delete(trip+"/expenses/"+charge),null,204);
        assertFalse(call(c,get(trip+"/expenses"),null,200).get("totals").has("CNY"));
    }

    @Test
    void shrinkingTripRejectsAnOutOfRangeStayAndPreservesTheOriginalTrip() throws Exception {
        var c = register();
        String trip = create(c);
        var places = call(c,get(trip+"/destinations"),null,200);
        long a = places.get(0).get("id").asLong();
        long b = places.get(1).get("id").asLong();
        call(c,patch(trip+"/destinations/"+a),Map.of("startDate",DAY,"endDate",END),200);
        var before = call(c,get(trip),null,200);
        var rejected = call(c,patch(trip),Map.of(
                "title","不应保存","endDate",DAY,"version",before.get("version").asLong(),
                "destinations",List.of(Map.of("id",b),Map.of("id",a,"name","改名"))),400);
        assertEquals("DATE_CONFLICT",rejected.get("code").asText());
        assertEquals(1,rejected.get("conflicts").size());
        assertEquals("DESTINATION_STAY",rejected.at("/conflicts/0/type").asText());
        assertEquals(a,rejected.at("/conflicts/0/id").asLong());
        assertEquals(END,rejected.at("/conflicts/0/date").asText());
        assertEquals(before,call(c,get(trip),null,200));

        // The same edit may shorten the trip and the stay together.
        var updated = call(c,patch(trip),Map.of(
                "endDate",DAY,"version",before.get("version").asLong(),
                "destinations",List.of(Map.of("id",a,"endDate",DAY),Map.of("id",b))),200);
        assertEquals(DAY,updated.get("endDate").asText());
        assertEquals(DAY,updated.at("/destinations/0/endDate").asText());
    }

    @Test
    void shrinkingAllowsEmptyDaysButNeverDropsNotes() throws Exception {
        var c = register();
        String trip = create(c);
        String day = trip+"/days/"+END;
        long id = call(c,post(day+"/items"),Map.of("title","泡温泉"),201).get("id").asLong();
        call(c,patch(trip),Map.of("endDate",DAY),400);
        call(c,patch(trip+"/items/"+id),Map.of("tripDate",DAY),200);
        call(c,put(day),Map.of("note","返程"),200);
        call(c,patch(trip),Map.of("endDate",DAY),400);
        call(c,put(day),Map.of(),200);
        call(c,patch(trip),Map.of("endDate",DAY),200);
        var days = call(c,get(trip+"/days"),null,200);
        assertEquals(1,days.size());
        assertEquals(DAY,days.at("/0/tripDate").asText());
    }

    @Test
    void crossOwnerCrossTripAndDeletedParentsAreHidden() throws Exception {
        var a = register();
        var b = register();
        String first = create(a);
        String second = create(a);
        String other = create(b);
        var id = call(a,post(first+"/days/"+DAY+"/items"),Map.of("title","日出"),201).get("id").asLong();
        var reference = Map.of("entryDate",DAY,"title","看日出","itineraryItemId",id);
        call(a,post(second+"/entries"),reference,404);
        call(b,post(other+"/entries"),reference,404);
        call(b,get(first),null,404);
        call(b,patch(first),Map.of("title","越权修改"),404);
        call(b,delete(first),null,404);
        call(b,get(first+"/archive"),null,404);
        call(b,get(first+"/days"),null,404);
        call(b,patch(first+"/items/"+id),Map.of("title","越权"),404);
        call(b,delete(first+"/items/"+id),null,404);
        call(a,delete(first),null,204);
        for (String resource : List.of("","/days","/entries","/destinations","/expenses","/archive"))
            call(a,get(first+resource),null,404);
        call(a,post(first+"/entries"),reference,404);
        call(a,delete(first+"/items/"+id),null,404);
        assertEquals(1,call(a,get(ROOT),null,200).get("total").asInt());
    }
}
