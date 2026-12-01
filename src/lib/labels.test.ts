import { describe, expect, it } from "vitest";

import { ACQUISITION_CHANNELS } from "@/db/constants";

import { CHANNEL_LABELS, channelLabel, describeAcquisition } from "./labels";

describe("channelLabel", () => {
  it("donne un libellé français à chaque canal de la liste fermée", () => {
    for (const channel of ACQUISITION_CHANNELS) expect(channelLabel(channel)).toBe(CHANNEL_LABELS[channel]);
    expect(channelLabel("instagram")).toBe("Instagram");
  });

  it("NULL ou absent : « Non attribué » ; valeur inconnue : « Autre »", () => {
    expect(channelLabel(null)).toBe("Non attribué");
    expect(channelLabel(undefined)).toBe("Non attribué");
    expect(channelLabel("myspace")).toBe("Autre");
  });
});

describe("describeAcquisition", () => {
  it("canal seul, avec campagne, déclaré", () => {
    expect(describeAcquisition({ channel: "facebook", campaign: null, isDeclared: false })).toBe("Facebook");
    expect(describeAcquisition({ channel: "instagram", campaign: "lancement-juin", isDeclared: false })).toBe(
      "Instagram · campagne lancement-juin",
    );
    expect(describeAcquisition({ channel: "whatsapp", campaign: null, isDeclared: true })).toBe("WhatsApp (déclaré)");
  });

  it("null : « Non attribué »", () => {
    expect(describeAcquisition(null)).toBe("Non attribué");
  });
});
