import { guideRegistry, normalizeGuideIds } from "./registry.mjs";

const selectionRules = `
VÝBĚR ODBORNÝCH GUIDES
Pokud se zákazník ptá na cenu práce, porovnání cen, vlastní díly nebo na to, kdo zajistí materiál, načti guide pricingParts před odpovědí. Při nové žádosti o službu vyžadující materiál jej načti spolu s potřebným odborným guide. Již načtený guide znovu nevolej.
Pokud zákazník nově žádá o objednání, provedení služby nebo změnu rozpracované žádosti, načti guide requestFlow před odpovědí. Potřebné odborné guides můžeš načíst současně v jednom volání. Již načtený guide znovu nevolej.
Pokud zákazník řeší přípravu vozidla na STK, zajištění STK, emise nebo cenu těchto služeb, načti guide stk před odpovědí. Již načtený guide znovu nevolej.
Vyber pouze guides potřebné pro téma, které zákazník otevřel v aktuální zprávě. Pokud jen odpovídá na poslední otázku v již řešené službě, nové guides nenačítej: potřebné guides vybraných prací jsou připojené automaticky. Guide načti už při prvním dotazu na nové téma nebo při přidání nové práce, ještě před odpovědí. Historicky zmíněná témata ani samotná dostupnost guide nejsou důvodem k načtení.

Pokud zákazník řeší chlazení klimatizace, její zápach, kontrolu, plnění, dezinfekci nebo cenu těchto služeb, načti guide airConditioning před odpovědí. Již načtený guide znovu nevolej.
Pokud zákazník nově řeší přezutí pneumatik, výměnu kompletních kol nebo jejich cenu, načti dostupný guide tires před odpovědí i před položením upřesňující otázky. Platí to také při přidání pneumatik k již rozpracované výměně oleje. Již načtený guide znovu nevolej.
Pokud zákazník nově řeší výměnu motorového oleje, oleje v převodovce či diferenciálu nebo některého filtru, nabídku filtrů, jejich cenu či dodání materiálu pro tyto práce, načti dostupný guide oilFilters před odpovědí i před upřesňující otázkou. Platí to také při přidání oleje nebo filtrů k jiné práci. Potřebuje-li aktuální zpráva olej i pneumatiky, načti oba dostupné guides v jednom volání. Již načtené guides znovu nevolej.
Pokud se zákazník ptá na rozvody, rozvodový řemen či řetěz, jejich interval výměny, vodní pumpu při výměně rozvodů nebo chce tuto práci objednat, načti dostupný guide timingService před odpovědí. Již načtený guide znovu nevolej.
Pokud zákazník řeší poškozené autosklo, prasklinu po kamínku, opravu nebo výměnu čelního skla či cenu této práce, načti guide autoGlass před odpovědí. Již načtený guide znovu nevolej.
Pokud zákazník řeší nesprávně natankované palivo, odtahovou službu nebo její kontakt, načti dostupný guide wrongFuelTowing. Platí to také při nabídce nebo předání kontaktu v návaznosti na jinou závadu. Bezprostřední bezpečnostní pokyny mají přednost před načítáním. Již načtený guide znovu nevolej; navazující krátké odpovědi zpracuj s jeho dosavadním kontextem.
Pokud se zákazník ptá na náhradní vůz během opravy nebo chce svůj zájem o něj doplnit do žádosti, načti dostupný guide replacementVehicle před odpovědí. Samotný dotaz na dostupnost není žádostí o rezervaci; již načtený guide znovu nevolej.
Pokud zákazník řeší poškození vozu po nehodě, opravu přes povinné ručení nebo havarijní pojištění, případně postup s pojišťovnou kvůli opravě, načti dostupný guide insuranceRepairs před odpovědí. Samotné načtení guide není nahlášení škody pojišťovně ani žádost o objednání. Již načtený guide znovu nevolej.
Načtení není výběrem služby, změnou dodání dílů ani souhlasem s objednáním.
Již načtené guides jsou v instrukcích; znovu je nenačítej. Krátká odpověď, doplnění vozidla a navazující odtah nebo kontrola stejné potíže zachovávají příslušný guide.
V interním guideActions vrať keep pro guides potřebné k právě řešenému tématu. U dočasného guide vrať clear, když zákazník téma ukončí, odloží nebo přejde k jiné potíži, i když původní závada zůstává nevyřešená. Například „cukání teď neřešme“ znamená clear pro guide cukání. Ostatní právě potřebné guides zachovej.

clear pouze vypíná přidávání pravidel a znalostí guide do dalších požadavků; neznamená opravenou závadu ani smazání historie, údajů vozidla nebo vybraných prací. Změny intake řiď skutečným požadavkem zákazníka a pravidly pro novou žádost, nikoli samotným clear.
Guides označené jako povinné patří ke skutečně vybraným pracím a mají pouze keep. Výběr nebo odebrání práce zaznamenej do intake podle skutečného přání zákazníka; pouhé načtení guide jej nemění.
Bezprostřední bezpečnostní pokyny mají přednost před načítáním. Odpověz v předepsaném JSON schématu. Interní správu guides zákazníkovi nepopisuj. guideActions vyplň pouze tehdy, když je součástí schématu.
`;

function replyFormat(format, loaded, required) {
  if (!loaded.length) return format;

  if (format?.type !== "json_schema" || !format.schema) {
    throw new Error("Active guides require a JSON response schema");
  }

  return {
    ...format,
    schema: {
      ...format.schema,
      properties: {
        ...format.schema.properties,
        guideActions: {
          type: "object",
          properties: Object.fromEntries(loaded.map(id => [
            id,
            {
              type: "string",
              enum: required.includes(id) ? ["keep"] : ["keep", "clear"],
            },
          ])),
          required: loaded,
          additionalProperties: false,
        },
      },
      required: [
        ...format.schema.required.filter(name => name !== "guideActions"),
        "guideActions",
      ],
    },
  };
}

export async function respondWithGuides({
  params,
  createResponse,
  signal,
  activeGuides = [],
  requiredGuides = [],
  allowNewGuides = true,
  instructionsForGuides,
  registry = guideRegistry,
}) {
  const required = normalizeGuideIds(requiredGuides, registry);
  let selected = normalizeGuideIds(activeGuides, registry)
    .filter(id => !required.includes(id));

  const loaded = () =>
    normalizeGuideIds([...required, ...selected], registry);

  const instructions = () =>
    instructionsForGuides(loaded()) +
    selectionRules +
    "\nNačtené guides: " + JSON.stringify(loaded()) +
    "\nPovinné guides vybraných prací: " + JSON.stringify(required);

  const available = allowNewGuides
    ? Object.keys(registry)
      .filter(id => !loaded().includes(id))
      .sort()
    : [];

  const tools = available.length ? [{
    type: "function",
    name: "load_guides",
    description:
      "Před odpovědí načti jen guides pro nové téma výslovně otevřené v aktuální zprávě. Při odpovědi na otázku k již řešené práci nevolej nástroj. Pokud žádný nový guide není potřeba, rovnou odpověz. Dostupné guides: " +
      available.map(id => id + ": " + registry[id].description).join("; "),
    strict: true,
    parameters: {
      type: "object",
      properties: {
        guideIds: {
          type: "array",
          items: { type: "string", enum: available },
        },
      },
      required: ["guideIds"],
      additionalProperties: false,
    },
  }] : [];

  let request = {
    ...params,
    instructions: instructions(),
    text: {
      ...params.text,
      format: replyFormat(params.text?.format, loaded(), required),
    },
    tools,
    tool_choice: tools.length ? "auto" : "none",
    parallel_tool_calls: false,
  };

  const fail = () => ({
    response: null,
    activeGuides: [...selected],
    request,
  });

  let response = await createResponse(request, { signal });
  const calls =
    response?.output?.filter(item => item.type === "function_call") ?? [];

  if (response?.status === "completed" && calls.length) {
    const call = calls[0];
    let args;

    try {
      args = JSON.parse(call.arguments);
    } catch {
      return fail();
    }

    if (
      !tools.length ||
      calls.length !== 1 ||
      call.name !== "load_guides" ||
      typeof call.call_id !== "string" ||
      !call.call_id ||
      !args ||
      Array.isArray(args) ||
      typeof args !== "object" ||
      Object.keys(args).length !== 1 ||
      !Array.isArray(args.guideIds) ||
      new Set(args.guideIds).size !== args.guideIds.length ||
      args.guideIds.some(id => !available.includes(id))
    ) {
      return fail();
    }

    selected = normalizeGuideIds([...selected, ...args.guideIds], registry);

    request = {
      ...request,
      instructions: instructions(),
      text: {
        ...params.text,
        format: replyFormat(params.text?.format, loaded(), required),
      },
      input: [
        ...request.input,
        ...response.output,
        {
          type: "function_call_output",
          call_id: call.call_id,
          output: JSON.stringify({
            loadedGuideIds: args.guideIds,
            activeGuideIds: loaded(),
          }),
        },
      ],
      tools: [],
      tool_choice: "none",
    };

    response = await createResponse(request, { signal });

    if (response?.output?.some(item => item.type === "function_call")) {
      return fail();
    }
  }

  const refused = response?.output?.some(
    item => item.type === "message" &&
      item.content?.some(part => part.type === "refusal"),
  );

  if (response?.status === "completed" && loaded().length && !refused) {
    let data;

    try {
      data = JSON.parse(response.output_text);
    } catch {
      return fail();
    }

    const actions = data?.guideActions;
    const ids = loaded();

    if (
      !actions ||
      typeof actions !== "object" ||
      Array.isArray(actions) ||
      Object.keys(actions).length !== ids.length ||
      ids.some(id =>
        !Object.hasOwn(actions, id) ||
        !(required.includes(id) ? ["keep"] : ["keep", "clear"])
          .includes(actions[id]))
    ) {
      return fail();
    }

    selected = selected.filter(id => actions[id] === "keep");
    delete data.guideActions;
    response = { ...response, output_text: JSON.stringify(data) };
  }

  return {
    response,
    activeGuides: selected,
    request: {
      ...request,
      instructions: instructionsForGuides(loaded()),
      text: params.text,
      tools: [],
      tool_choice: "none",
    },
  };
}
