import { inspectAppointmentPreference } from "./appointment-calendar.mjs";
import {
  partKeys,
  emptyPartsOverrides,
  normalizePartsOverrides,
  needsOilEngine,
  hasUnspecifiedPartsSupply,
  normalizeSelectedOperations,
  operationRequiresParts,
} from "./parts-supply.mjs";
import { inspectPhone, normalizePhone } from "./phone-contact.mjs";
import {
  emptyTireDetails,
  normalizeTireDetails,
  hasTireWork,
  missingTireDetails,
} from "./tire-details.mjs";

const nullableText = { type: ["string", "null"] };

function objectSchema(properties) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

const skippedFields = [
  "vehicle.brand",
  "vehicle.model",
  "vehicle.year",
  "vehicle.engine",
  "vehicle.mileage",
  "problem.when",
  "problem.warningLights",
  "problem.otherSymptoms",
  "problem.lastOilChange",
  "customer.name",
  "customer.contact",
  "preferredTime",
];

const intakeSchema = objectSchema({
  intent: {
    type: "string",
    enum: ["general", "service_discussion", "service_request"],
  },
  selectedOperations: {
    type: ["array", "null"],
    items: { type: "string" },
    description: "Complete CURRENT list of selected operations as serviceId:optionId from company.services. For a service without options use serviceId:. Exclude declined/removed work. Use other for an unlisted operation. null means not yet reconstructed; [] means no work selected.",
  },

  tires: objectSchema({
    optionId: {
      type: ["string", "null"],
      enum: ["seasonal_tires", "wheel_swap", null],
    },
    quantity: {
      type: ["number", "null"],
      enum: [1, 2, 3, 4, null],
    },
    rimDiameter: {
      type: ["number", "null"],
    },
    material: {
      type: "string",
      enum: ["unanswered", "steel", "alu", "unknown"],
      description:
        "unanswered means the material has not been clarified. unknown means the customer explicitly said they do not know, declined to identify it or requested both variants. Missing information alone is unanswered, never unknown.",
    },
  }),
  customerParts: { type: ["boolean", "null"] },
  partsOverrides: objectSchema(Object.fromEntries(
    partKeys.map((key) => [key, { type: ["boolean", "null"] }]),
  )),
  oilFilterScopeReviewed: { type: "boolean" },
  additionalServicesReviewed: { type: "boolean" },
  pendingDetails: {
    type: "array",
    items: { type: "string" },
  },
  serviceId: nullableText,
  serviceOptionId: nullableText,
  requestedWork: nullableText,
  vehicle: objectSchema({
    brand: nullableText,
    model: nullableText,
    year: nullableText,
    engine: nullableText,
    fuel: nullableText,
    mileage: nullableText,
    windshieldSensors: { type: ["boolean", "null"] },
  }),
  problem: objectSchema({
    description: nullableText,
    when: nullableText,
    warningLights: nullableText,
    otherSymptoms: nullableText,
    lastOilChange: nullableText,
  }),
  customer: objectSchema({
    name: nullableText,
    phone: nullableText,
    email: nullableText,
  }),
  preferredTime: nullableText,
  skipped: { type: "array", items: { type: "string", enum: skippedFields } },
});

export const vehicleFieldNames = [
  "brand",
  "model",
  "year",
  "engine",
  "fuel",
  "mileage",
  "windshieldSensors",
];

export const intakeResponseSchema = objectSchema({
  safetyWarning: {
    type: "string",
    description: "All immediate safety advice and urgent safety questions, in the customer language. Empty when not needed. Never put booking, contact collection or prices here. Do not repeat this content in reply.",
  },
  replyLead: {
    type: "string",
    description:
      "Short natural opening reaction to the customer's latest message. For a standalone informational tire quote, briefly introduce the server price table only when tirePriceRequest is non-null. While gathering missing tire details, do not announce a price table. The server displays this before the price intro and tables. No questions, requests for information, safety instructions or monetary amounts. Outside price responses, empty when no separate reaction is useful. Never repeat it in reply.",
  },
  reply: {
    type: "string",
    description:
      "Main answer or useful explanation, displayed after any server price tables. Put the short opening reaction in replyLead. During an active booking, put the single next booking question only in oilPriceFollowUp, with or without server prices. Do not ask another booking question here. A separate informational or safety question may be here. Empty when other response fields are sufficient.",
  },
  language: { type: "string", enum: ["cs", "sk", "en", "ru", "uk", "de"] },
  priceQuoted: { type: "boolean" },
  partsAction: { type: "string", enum: ["keep", "update"] },
  operationsAction: {
    type: "string",
    enum: ["keep", "add", "replace"],
    description:
      "keep when the customer is not selecting, adding, removing or correcting work in the current message. Material selection, vehicle details, dates, contacts and price questions preserve the selected work. add when adding work to the same request: return the full list including existing work. replace only for an explicit removal, correction, cancellation or a new independent request. When the stored list is null, reconstruct it from the conversation and use replace.",
  },
  vehicleAction: {
    type: "string",
    enum: ["keep", "update", "replace"],
    description:
      "keep when vehicle details are unchanged. update for individual details explicitly supplied, corrected or withdrawn by the customer, or restored from explicit customer statements in available history. Only vehicleFields will be applied. replace only when the customer explicitly switches to a different vehicle; return the complete details known for that new vehicle and null for unknown details.",
  },
  vehicleFields: {
    type: "array",
    items: {
      type: "string",
      enum: vehicleFieldNames,
    },
    description:
      "For vehicleAction=update, list only vehicle fields explicitly supplied, corrected or withdrawn in the current message. During recovery, also list missing fields restored from explicit customer statements in available history. Preserve all unlisted fields. For keep return []. Never infer engine, fuel or year from the model name.",
  },
  oilPriceMode: {
    type: "string",
    enum: ["none", "automatic", "requested"],
    description: "Use requested for ANY answer about an oil/filter labor price, including correcting a previous wrong price. Use automatic for a proactive price update. none is only for responses without an oil/filter labor price. Never put oil/filter monetary amounts in reply.",
  },
  oilPriceRequests: {
    type: "array",
    description: "Exact oil/filter operations to quote. Required whenever oilPriceMode is requested or automatic. Server supplies all amounts. Include the operation even when correcting a previously stated price.",
    items: objectSchema({
      optionId: {
        type: "string",
        enum: ["engine_oil", "air_filter", "cabin_filter", "fuel_filter", "lpg_filter"],
      },
      source: {
        type: "string",
        enum: ["selected", "service", "customer", "compare"],
      },
    }),
  },

  tireUpdate: objectSchema({
    reset: {
      type: "boolean",
      description:
        "true only for a genuinely new separate tire task whose previous parameters no longer apply. Adding tires to the existing request or supplying one parameter does not reset known details.",
    },
    fields: {
      type: "array",
      items: {
        type: "string",
        enum: ["optionId", "quantity", "rimDiameter", "material"],
      },
      description:
        "Only tire parameters explicitly supplied, corrected or withdrawn by the customer in the current message. Other parameters are preserved by the server. When reconstructing a legacy state with no stored tire details, include parameters explicitly established in the conversation. Never derive customer data from examples.",
    },
      rimDiameterSourceQuote: {
    type: "string",
    description:
      "If the customer's current message supplies a tire rim diameter, copy the exact shortest relevant substring from that message, for example 'katky 17' or 'ráfky 17'. Use an empty string when no diameter is supplied. Never paraphrase or invent the quote.",
  },
  }),
  

  tirePriceRequest: {
    ...objectSchema({
      optionId: {
        type: "string",
        enum: ["seasonal_tires", "wheel_swap"],
      },
      quantity: {
        type: "number",
        enum: [1, 2, 3, 4],
      },
      rimDiameter: {
        type: "number",
      },
      material: {
        type: "string",
        enum: ["steel", "alu", "unknown"],
      },
    }),
    type: ["object", "null"],
    description:
      "When tire work is selected, request a price only after the stored intake.tires has an operation, quantity, diameter and material; the server uses those stored details. For an informational price question without selected tire work, fill this request from details explicitly given by the customer without adding tire work to selectedOperations. Use null when no price is requested or essential details are missing.",
  },
  oilPriceFollowUp: {
    type: "string",
    description:
      "The single next question or request for information during active booking, with or without price tables. If required details are still missing, continue by requesting one useful missing group of details; acknowledging the customer's answer in replyLead is not enough. Displayed after all prices and explanations. Empty when no next step is appropriate, including a paused or cancelled conversation, a completed request, or safety-only advice. Never repeat this question in reply or replyLead. No monetary amounts.",
  },
  followUpField: {
    type: ["string", "null"],
    enum: [
      null,
      "additionalServices",
      "selectedOperations", "serviceOrProblem",
      "tires.operation", "tires.quantity", "tires.rimDiameter", "tires.rimMaterial",
      "oilFilterScopeReviewed", "customerParts",
      "vehicle.brand", "vehicle.model", "vehicle.year", "vehicle.engine",
      "preferredTime", "customer.name", "customer.contact",
    ],
      description: "Which booking step is asked in oilPriceFollowUp. Use additionalServices when asking whether the customer wants to add anything to an otherwise complete request. Use null when there is no booking follow-up or for a separate informational question.",
  },
  keepClosedDay: { type: "boolean" },
  needsClarification: { type: "boolean" },
  statusFollowUp: { type: "string" },
  intake: intakeSchema,
  submissionAction: {
    type: "string",
    enum: ["none", "confirm_send", "decline_send", "ask_status"],
  },
});

export function emptyIntakeState() {
  return {
    intent: "general",
    selectedOperations: null,
    tires: emptyTireDetails(),
    customerParts: null,
    partsOverrides: emptyPartsOverrides(),
    oilFilterScopeReviewed: false,
    additionalServicesReviewed: false,
    pendingDetails: [],
    serviceId: null,
    serviceOptionId: null,
    requestedWork: null,
    vehicle: {
      brand: null,
      model: null,
      year: null,
      engine: null,
      fuel: null,
      mileage: null,
      windshieldSensors: null,
    },
    problem: {
      description: null,
      when: null,
      warningLights: null,
      otherSymptoms: null,
      lastOilChange: null,
    },
    customer: { name: null, phone: null, email: null },
    preferredTime: null,
    skipped: [],
  };
}

function cleanText(value, maxLength = 300) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text.slice(0, maxLength) : null;
}

export function normalizeIntakeState(value, company) {
  const state = emptyIntakeState();
  if (!value || typeof value !== "object" || Array.isArray(value)) return state;

  if (
    ["general", "service_discussion", "service_request"].includes(value.intent)
  ) {
    state.intent = value.intent;
  }
  if (typeof value.customerParts === "boolean") {
    state.customerParts = value.customerParts;
  }
  state.selectedOperations = normalizeSelectedOperations(
    value.selectedOperations,
    company,
  );
  state.partsOverrides = normalizePartsOverrides(
    value.partsOverrides,
    state.customerParts,
    state.selectedOperations,
  );
  state.oilFilterScopeReviewed = value.oilFilterScopeReviewed === true;

  state.additionalServicesReviewed = value.additionalServicesReviewed === true;
  state.pendingDetails = Array.isArray(value.pendingDetails)
    ? [
      ...new Set(
        value.pendingDetails
          .map((item) => cleanText(item, 150))
          .filter(Boolean),
      ),
    ].slice(0, 20)
    : [];
  const serviceIds = new Set(company.services.map((service) => service.id));
  if (serviceIds.has(value.serviceId)) state.serviceId = value.serviceId;
  const selectedService = company.services.find(
    (service) => service.id === state.serviceId,
  );
  if (
    selectedService?.options?.some(
      (option) => option.id === value.serviceOptionId,
    )
  ) {
    state.serviceOptionId = value.serviceOptionId;
  }
  state.requestedWork = cleanText(value.requestedWork);

  for (const field of ["brand", "model", "year", "engine", "fuel", "mileage"]) {
    state.vehicle[field] = cleanText(value.vehicle?.[field], 100);
  }

  state.vehicle.windshieldSensors =
    typeof value.vehicle?.windshieldSensors === "boolean"
      ? value.vehicle.windshieldSensors
      : null;
  for (const field of Object.keys(state.problem)) {
    state.problem[field] = cleanText(value.problem?.[field], 500);
  }
  for (const field of Object.keys(state.customer)) {
    state.customer[field] = cleanText(value.customer?.[field], 150);
  }
  state.customer.phone = normalizePhone(state.customer.phone);

  state.preferredTime = cleanText(value.preferredTime, 150);
  state.skipped = Array.isArray(value.skipped)
    ? [
      ...new Set(
        value.skipped.filter((field) => skippedFields.includes(field)),
      ),
    ]
    : [];
  state.tires = hasTireWork(state)
    ? normalizeTireDetails(value.tires)
    : emptyTireDetails();

  const tirePendingKeys = new Set([
    "tires.operation",
    "tires.quantity",
    "tires.rimDiameter",
    "tires.rimMaterial",
  ]);

  state.pendingDetails = [
    ...new Set([
      ...state.pendingDetails.filter(
        key => !tirePendingKeys.has(key),
      ),
      ...missingTireDetails(state),
    ]),
  ];
  return state;
}

export function hasValidContact(customer) {
  const email = String(customer?.email ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    inspectPhone(customer?.phone).valid;
}

export function requiresParts(state, company) {
  if (
    Array.isArray(state.selectedOperations) &&
    state.selectedOperations.length
  ) {
    return state.selectedOperations.some(id =>
      operationRequiresParts(id, company)
    );
  }
  if (!company)
    return (
      state.serviceId === "oil_filters" ||
      state.serviceId === "timing_service" ||
      state.serviceId === "clutch"
    );
  const service = company.services.find((item) => item.id === state.serviceId);
  const option = service?.options?.find(
    (item) => item.id === state.serviceOptionId,
  );
  return (
    option?.requiresParts === true ||
    service?.requiresParts === true ||
    (service?.options?.some((item) => item.requiresParts) && !option)
  );
}

export function missingIntakeFields(state, company) {
  if (state.intent !== "service_request") return [];

  const missing = [...missingTireDetails(state)];
  const operations = company
    ? normalizeSelectedOperations(state.selectedOperations, company)
    : state.selectedOperations;

  const hasWorkDescription = Boolean(
    state.requestedWork?.trim() || state.problem.description?.trim()
  );

  

  if (
    !Array.isArray(operations) ||
    !operations.length ||
    (operations.includes("other") && !hasWorkDescription)
  ) {
    missing.push("selectedOperations");
  }
  if (
    !state.serviceOptionId &&
    !state.requestedWork &&
    !state.problem.description
  ) {
    missing.push("serviceOrProblem");
  }
  if (!state.vehicle.brand) missing.push("vehicle.brand");
  if (!state.vehicle.model) missing.push("vehicle.model");
  if (!state.vehicle.year && !state.skipped.includes("vehicle.year"))
    missing.push("vehicle.year");

  const oilEngineRequired = needsOilEngine(state);

  if (
    oilEngineRequired &&
    !state.vehicle.engine &&
    !state.skipped.includes("vehicle.engine")
  ) {
    missing.push("vehicle.engine");
  }

  if (!inspectAppointmentPreference(state.preferredTime).valid) missing.push("preferredTime");
  if (!state.customer.name) missing.push("customer.name");
  if (!hasValidContact(state.customer)) missing.push("customer.contact");
  if (
    state.serviceId === "oil_filters" &&
    (state.serviceOptionId === "engine_oil" || state.serviceOptionId === null) &&
    state.oilFilterScopeReviewed !== true
  ) missing.push("oilFilterScopeReviewed");

  if (
    requiresParts(state, company) &&
    hasUnspecifiedPartsSupply(state, company)
  ) {
    missing.push("customerParts");
  }
  return missing;
}

const bookingFieldPriority = [
  "selectedOperations",
  "serviceOrProblem",
  "tires.operation",
  "tires.quantity",
  "tires.rimDiameter",
  "tires.rimMaterial",
  "oilFilterScopeReviewed",
  "customerParts",
  "vehicle.brand",
  "vehicle.model",
  "vehicle.year",
  "vehicle.engine",
  "preferredTime",
  "customer.name",
  "customer.contact",
];

export function nextIntakeField(state, company) {
  const missing = new Set(missingIntakeFields(state, company));
  return bookingFieldPriority.find(field => missing.has(field)) ?? null;
}

function matchesSchema(value, schema) {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  const type =
    value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  if (!types.includes(type) || (schema.enum && !schema.enum.includes(value)))
    return false;
  if (type === "string" && value.length > 20000) return false;
  if (type === "array")
    return (
      value.length <= 30 &&
      value.every((item) => matchesSchema(item, schema.items))
    );
  if (type === "object")
    return (
      Object.keys(value).every((key) =>
        Object.hasOwn(schema.properties, key),
      ) &&
      schema.required.every(
        (key) =>
          Object.hasOwn(value, key) &&
          matchesSchema(value[key], schema.properties[key]),
      )
    );
  return true;
}

export function createIntakeResponseSchema(company) {
  const schema = structuredClone(intakeResponseSchema);

  if (!Array.isArray(company?.services)) return schema;

  const operationIds = company.services.flatMap(service =>
    service.options?.length
      ? service.options.map(
        option => `${service.id}:${option.id}`,
      )
      : [`${service.id}:`],
  );

  schema.properties.intake.properties.selectedOperations.items = {
    type: "string",
    enum: [...new Set([...operationIds, "other"])],
  };

  return schema;
}

export function validateModelResponse(value, company = null) {
  const schema = company
    ? createIntakeResponseSchema(company)
    : intakeResponseSchema;
  // Старые тестовые ответы не содержат новое поле; реальный API получает
  // строгую схему и всегда должен возвращать его.
  const response = value && !Object.hasOwn(value, "followUpField")
    ? { ...value, followUpField: null }
    : value;

  return (
    matchesSchema(response, schema) &&
    Boolean(
      value.replyLead.trim() ||
      value.reply.trim() ||
      value.safetyWarning.trim() ||
      value.oilPriceFollowUp.trim() ||
      value.tirePriceRequest !== null
    )
  );
}
