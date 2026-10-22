import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  name: "BLM Consulting",
  version: packageJson.version,
  copyright: `© ${currentYear}, BLM Consulting.`,
  meta: {
    title: "BLM Consulting : CRM",
    description: "Plateforme de gestion des contacts et du parcours commercial pour coachs et formateurs.",
  },
};
