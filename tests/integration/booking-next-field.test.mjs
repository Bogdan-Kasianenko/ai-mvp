import test from "node:test";
import assert from "node:assert/strict";
import { createTestCompany } from "../fixtures/company.mjs";
import { createModelResponse } from "../fixtures/model-response.mjs";
import { withGuideActions } from "../helpers/model-response.mjs";
import { emptyIntakeState } from "../../intake.mjs";
import { getReply } from "../../service.mjs";

test("after engine input the server replaces a premature contact question with the missing date", async () => {
  const company = createTestCompany();
  const initial = emptyIntakeState();
  Object.assign(initial, {
    intent: "service_request",
    selectedOperations: ["oil_filters:engine_oil"],
    serviceId: "oil_filters",
    serviceOptionId: "engine_oil",
    requestedWork: "Výměna motorového oleje a olejového filtru",
    oilFilterScopeReviewed: true,
    customerParts: false,
  });
  Object.assign(initial.vehicle, {
    brand: "Suzuki", model: "Swift", year: "2018",
  });
  const proposed = structuredClone(initial);
  proposed.vehicle.engine = "1,3 l";
  proposed.vehicle.fuel = "benzín";
  const wrong = createModelResponse(proposed, {
    vehicleAction: "update", vehicleFields: ["engine", "fuel"],
    reply: "Dobře, poznamenám si objem motoru a benzín.",
    oilPriceFollowUp: "Jak se jmenujete a jaký máte telefon?",
    followUpField: "customer.contact",
  });
  const corrected = createModelResponse(proposed, {
    ...wrong,
    oilPriceFollowUp: "Jaký termín by Vám vyhovoval?",
    followUpField: "preferredTime",
  });
  let calls = 0;
  const result = await getReply(
    "1,3 benzín", company, [], initial, undefined, false,
    async request => ({
      status: "completed",
      output_text: JSON.stringify(withGuideActions(
        request, ++calls === 1 ? wrong : corrected,
      )),
    }),
  );
  assert.equal(calls, 2);
  assert.equal(result.kind, "reply");
  assert.equal(result.intake.vehicle.engine, "1,3 l");
  assert.match(result.text, /Jaký termín/);
  assert.doesNotMatch(result.text, /Jak se jmenujete/);
});
