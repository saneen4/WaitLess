package com.waitless.backend;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.Filter;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

@SpringBootTest
@Transactional
class ServiceListingApiTests {

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    @Qualifier("springSecurityFilterChain")
    private Filter springSecurityFilterChain;

    private MockMvc mockMvc;

    @BeforeEach
    void setup() {
        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
                .addFilters(springSecurityFilterChain)
                .build();
    }

    private String fetchCsrfToken(MockHttpSession session) throws Exception {
        MvcResult res = mockMvc.perform(get("/api/auth/csrf").session(session))
                .andExpect(status().isOk())
                .andReturn();
        String body = res.getResponse().getContentAsString();
        return body.replaceAll(".*\"token\"\\s*:\\s*\"([^\"]+)\".*", "$1");
    }

    @Test
    void publicServicesEndpointReturnsOkJsonArray() throws Exception {
        mockMvc.perform(get("/api/services"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray());
    }

    @Test
    void unauthenticatedWaitTimeUpdateIsRejected() throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrfToken(session);
        mockMvc.perform(patch("/api/services/1/wait-time")
                .session(session)
                .header("X-CSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"waitingTimeMinutes\": 15}"))
                .andExpect(status().is4xxClientError());
    }

    @Test
    void providerCanCreateClinicUpdateClearWaitAndDeleteAccount() throws Exception {
        String email = "test-" + UUID.randomUUID() + "@waitless.local";
        MockHttpSession session = new MockHttpSession();
        String csrf = fetchCsrfToken(session);

        mockMvc.perform(post("/api/auth/register")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"" + email + "\", \"password\": \"WaitLessPass123\"}"))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/auth/login")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"" + email + "\", \"password\": \"WaitLessPass123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(true));

        csrf = fetchCsrfToken(session);
        MvcResult created = mockMvc.perform(post("/api/services")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {
                          "name": "Test Care Clinic",
                          "category": "Clinic",
                          "location": "Okhla",
                          "openNow": null,
                          "waitingTimeMinutes": null,
                          "doctorCount": null,
                          "active": true,
                          "facilities": [],
                          "queueGroups": []
                        }
                        """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Test Care Clinic"))
                .andReturn();

        long serviceId = JsonPath.parse(created.getResponse().getContentAsString()).read("$.id", Long.class);

        mockMvc.perform(patch("/api/services/" + serviceId + "/open-status")
                .param("openNow", "true")
                .session(session)
                .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openNow").value(true));

        mockMvc.perform(patch("/api/services/" + serviceId + "/clinic-details")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {
                          "doctorCount": 3,
                          "waitingTimeMinutes": 15,
                          "doctors": [
                            {"name": "Dr. Ayesha Khan", "specialization": "General Physician"},
                            {"name": "Dr. Rohit Verma", "specialization": "Pediatrician"}
                          ]
                        }
                        """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.doctorCount").value(3))
                .andExpect(jsonPath("$.waitingTimeMinutes").value(15))
                .andExpect(jsonPath("$.doctors.length()").value(2))
                .andExpect(jsonPath("$.doctors[0].name").value("Dr. Ayesha Khan"))
                .andExpect(jsonPath("$.doctors[0].specialization").value("General Physician"))
                .andExpect(jsonPath("$.doctors[1].name").value("Dr. Rohit Verma"));

        // Updating without doctors field preserves existing doctors
        mockMvc.perform(patch("/api/services/" + serviceId + "/clinic-details")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"doctorCount\": 2, \"waitingTimeMinutes\": 10}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.doctorCount").value(2))
                .andExpect(jsonPath("$.doctors.length()").value(2));

        // Verify public /api/services exposes doctor roster
        mockMvc.perform(get("/api/services"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + serviceId + ")].doctors[*].name")
                        .value(org.hamcrest.Matchers.hasItem("Dr. Ayesha Khan")));

        // Verify blank name with specialization returns 400
        mockMvc.perform(patch("/api/services/" + serviceId + "/clinic-details")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"doctorCount\": 2, \"waitingTimeMinutes\": 10, \"doctors\": [{\"name\": \" \", \"specialization\": \"Cardiology\"}]}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/services/" + serviceId + "/wait-time")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"waitingTimeMinutes\": null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.waitingTimeMinutes").doesNotExist());

        mockMvc.perform(patch("/api/services/" + serviceId + "/wait-time")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"waitingTimeMinutes\": 300}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/services/" + serviceId + "/camera-crowd-apply")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"peopleCount\": 4, \"waitingTimeMinutes\": 20}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.queueCount").value(4))
                .andExpect(jsonPath("$.waitingTimeMinutes").value(20));

        MockMultipartFile invalidFile = new MockMultipartFile(
                "file",
                "notes.txt",
                MediaType.TEXT_PLAIN_VALUE,
                "not an image".getBytes(StandardCharsets.UTF_8));
        mockMvc.perform(multipart("/api/services/" + serviceId + "/camera-crowd-detect")
                .file(invalidFile)
                .session(session)
                .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isBadRequest());

        BufferedImage tinyImage = new BufferedImage(64, 64, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream jpegOut = new ByteArrayOutputStream();
        ImageIO.write(tinyImage, "jpg", jpegOut);
        MockMultipartFile validPhoto = new MockMultipartFile(
                "file",
                "crowd.jpg",
                MediaType.IMAGE_JPEG_VALUE,
                jpegOut.toByteArray());
        mockMvc.perform(multipart("/api/services/" + serviceId + "/camera-crowd-detect")
                .file(validPhoto)
                .session(session)
                .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.detectedPeople").value(0))
                .andExpect(jsonPath("$.annotatedImageDataUrl").isString());

        mockMvc.perform(patch("/api/services/" + serviceId + "/crowd-camera")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"imageDataUrl\": \"not-a-valid-image\"}"))
                .andExpect(status().isBadRequest());

        String sampleDataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/";
        mockMvc.perform(patch("/api/services/" + serviceId + "/crowd-camera")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"imageDataUrl\": \"" + sampleDataUrl + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.crowdCameraImage").value(sampleDataUrl));

        String realJpegDataUrl = "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(jpegOut.toByteArray());
        mockMvc.perform(patch("/api/services/" + serviceId + "/crowd-camera")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"imageDataUrl\": \"" + realJpegDataUrl + "\", \"blurFaces\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.facesBlurred").value(true))
                .andExpect(jsonPath("$.blurredPeople").value(0))
                .andExpect(jsonPath("$.crowdCameraImage").isString());

        mockMvc.perform(patch("/api/services/" + serviceId + "/crowd-camera")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"imageDataUrl\": null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.crowdCameraImage").doesNotExist());

        mockMvc.perform(delete("/api/auth/account")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\": \"WaitLessPass123\"}"))
                .andExpect(status().isNoContent());
    }

    @Test
    void closingBarberShopResetsLiveDetailsToDefaults() throws Exception {
        String email = "barber-" + UUID.randomUUID() + "@waitless.local";
        MockHttpSession session = new MockHttpSession();
        String csrf = fetchCsrfToken(session);

        mockMvc.perform(post("/api/auth/register")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"" + email + "\", \"password\": \"WaitLessPass123\"}"))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/auth/login")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"" + email + "\", \"password\": \"WaitLessPass123\"}"))
                .andExpect(status().isOk());

        csrf = fetchCsrfToken(session);
        MvcResult created = mockMvc.perform(post("/api/services")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {
                          "name": "Test Trim Barber",
                          "category": "Barber Shop",
                          "location": "Okhla",
                          "openNow": null,
                          "waitingTimeMinutes": null,
                          "active": true,
                          "facilities": [],
                          "queueGroups": [{"partySize": 1, "groupCount": 0}]
                        }
                        """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.facilities[0].totalUnits").value(1))
                .andExpect(jsonPath("$.facilities[0].availableUnits").value(1))
                .andReturn();

        long serviceId = JsonPath.parse(created.getResponse().getContentAsString()).read("$.id", Long.class);

        mockMvc.perform(patch("/api/services/" + serviceId + "/open-status")
                .param("openNow", "true")
                .session(session)
                .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isOk());

        mockMvc.perform(put("/api/services/" + serviceId)
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {
                          "name": "Test Trim Barber",
                          "category": "Barber Shop",
                          "location": "Okhla",
                          "waitingTimeMinutes": 25,
                          "active": true,
                          "facilities": [{"label": "barbers", "capacityPerUnit": 1, "totalUnits": 1, "availableUnits": 0, "canCombine": false}],
                          "queueGroups": [{"partySize": 1, "groupCount": 3}]
                        }
                        """))
                .andExpect(status().isOk());

        String sampleDataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/";
        mockMvc.perform(patch("/api/services/" + serviceId + "/crowd-camera")
                .session(session)
                .header("X-CSRF-TOKEN", csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"imageDataUrl\": \"" + sampleDataUrl + "\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/services/" + serviceId + "/open-status")
                .param("openNow", "false")
                .session(session)
                .header("X-CSRF-TOKEN", csrf))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openNow").value(false));

        mockMvc.perform(get("/api/services/mine").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].openNow").value(false))
                .andExpect(jsonPath("$[0].waitingTimeMinutes").doesNotExist())
                .andExpect(jsonPath("$[0].crowdCameraImage").doesNotExist())
                .andExpect(jsonPath("$[0].facilities[0].availableUnits").value(1));
    }
}
