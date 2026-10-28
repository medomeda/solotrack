import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  name: "BLM Consulting",
  version: packageJson.version,
  copyright: `© ${currentYear}, BLM Consulting.`,
  meta: {
    title: "BLM Consulting",
    description:
      "Plateforme tout-en-un pour coachs et formateurs : contacts, Parcours, e-mails, rendez-vous et formations.",
  },
};
