import { noStartGuide } from "./no-start.mjs";
import { jerkingGuide } from "./jerking.mjs";
import { tiresGuide } from "./tires.mjs";
import { oilFiltersGuide } from "./oil-filters.mjs";
import { wrongFuelTowingGuide } from "./wrong-fuel-towing.mjs";
import { replacementVehicleGuide } from "./replacement-vehicle.mjs";
import { insuranceRepairsGuide } from "./insurance-repairs.mjs";
import { timingServiceGuide } from "./timing-service.mjs";
import { autoGlassGuide } from "./auto-glass.mjs";
import { airConditioningGuide } from "./air-conditioning.mjs";
import { stkGuide } from "./stk.mjs";
import { requestFlowGuide } from "./booking.mjs";
import { pricingPartsGuide } from "./pricing-parts.mjs";

export const guideRegistry = Object.freeze({
  pricingParts: Object.freeze({
    ...pricingPartsGuide,
    description: "Ceny práce, vlastní díly, díly servisu a smíšené dodání materiálu.",
    serviceIds: Object.freeze([]),
  }),
  requestFlow: Object.freeze({
    ...requestFlowGuide,
    description: "Sběr údajů pro objednání do servisu, změny žádosti, termín, kontakt a potvrzení odeslání.",
    serviceIds: Object.freeze([]),
  }),
  stk: Object.freeze({
    ...stkGuide,
    description: "Příprava vozidla na STK, zajištění STK, emise a ceny těchto služeb.",
    serviceIds: Object.freeze(["stk"]),
  }),
  airConditioning: Object.freeze({
    ...airConditioningGuide,
    description:
      "Klimatizace nechladí, chladí slabě, zapáchá, kontrola, plnění chladiva, dezinfekce a cena.",
    serviceIds: Object.freeze(["air_conditioning"]),
  }),
  autoGlass: Object.freeze({
    ...autoGlassGuide,
    description:
      "Poškození autoskla, oprava praskliny, výměna čelního skla, cena a kamera za sklem.",
    serviceIds: Object.freeze(["auto_glass"]),
  }),
  timingService: Object.freeze({
    ...timingServiceGuide,
    description:
      "Rozvody motoru: řemen, řetěz, interval výměny, poslední výměna, vodní pumpa, rozsah práce a cena.",
    serviceIds: Object.freeze(["timing_service"]),
  }),
  insuranceRepairs: Object.freeze({
    ...insuranceRepairsGuide,
    description:
      "Oprava po pojistné události, povinné ručení, havarijní pojištění, poškození vozidla a postup s pojišťovnou.",
    serviceIds: Object.freeze(["insurance_repairs"]),
  }),
  replacementVehicle: Object.freeze({
    ...replacementVehicleGuide,
    description:
      "Dotazy na náhradní vůz během opravy a přání uvést zájem o něj v žádosti.",
    serviceIds: Object.freeze([]),
  }),
  wrongFuelTowing: Object.freeze({
    ...wrongFuelTowingGuide,
    description:
      "Nesprávně natankované palivo, například benzín místo nafty nebo nafta místo benzínu; nabídka odtahu, dotazy na odtahovou službu a předání jejího kontaktu.",
    serviceIds: Object.freeze(["towing"]),
  }),
  oilFilters: Object.freeze({
    ...oilFiltersGuide,
    description:
      "Výměna motorového oleje a olejového, vzduchového, kabinového, palivového nebo LPG filtru; rozsah práce, dodání materiálu, porovnání cen a potřebné údaje motoru.",
    serviceIds: Object.freeze(["oil_filters"]),
  }),
  tires: Object.freeze({
    ...tiresGuide,
    description:
      "Přezutí pneumatik, výměna kompletních kol a související dotazy na počet kol, rozměr ráfků a cenu.",
    serviceIds: Object.freeze(["tires"]),
  }),
  jerkingDuringAcceleration: Object.freeze({
    ...jerkingGuide,
    description:
      "Cukání nebo škubání vozidla při zrychlování, přidávání plynu či rozjezdu.",
    serviceIds: Object.freeze([]),
  }),
  noStart: Object.freeze({
    ...noStartGuide,
    description:
      "Vozidlo nejde nastartovat nebo uvést do stavu připraveného k jízdě.",
    serviceIds: Object.freeze([]),
  }),
});

export function normalizeGuideIds(value, registry = guideRegistry) {
  if (!Array.isArray(value)) return [];

  return [...new Set(value.filter(
    id => typeof id === "string" && Object.hasOwn(registry, id),
  ))].sort();
}

export function readActiveGuideIds(state = {}, registry = guideRegistry) {
  if (Array.isArray(state.activeGuides)) {
    return normalizeGuideIds(state.activeGuides, registry);
  }

  return normalizeGuideIds([state.activeGuide], registry);
}

export function requiredGuideIds(operations, registry = guideRegistry) {
  const services = new Set(
    (Array.isArray(operations) ? operations : [])
      .filter(operation => typeof operation === "string")
      .map(operation => operation.split(":")[0]),
  );

  return normalizeGuideIds(
    Object.entries(registry)
      .filter(([, guide]) =>
        guide.serviceIds?.some(id => services.has(id)))
      .map(([id]) => id),
    registry,
  );
}
