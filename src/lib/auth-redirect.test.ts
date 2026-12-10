import { describe, expect, it } from "vitest";

import { resolveProxyDecision } from "@/lib/auth-redirect";

const NEXT = { type: "next" };
const toLogin = { type: "redirect", path: "/connexion" };
const toHome = { type: "redirect", path: "/tableau-de-bord" };

describe("resolveProxyDecision", () => {
  describe("pages sans cookie de session", () => {
    it.each(["/connexion", "/inscription", "/non-autorise"])("laisse passer la route publique %s", (pathname) => {
      expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual(NEXT);
    });

    it.each(["/", "/contacts", "/contacts/abc", "/pipeline", "/parametres"])(
      "redirige %s vers /connexion",
      (pathname) => {
        expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual(toLogin);
      },
    );

    it("n'est pas dupé par un préfixe ou un slash final", () => {
      expect(resolveProxyDecision({ pathname: "/connexion/", hasSessionCookie: false })).toEqual(NEXT);
      expect(resolveProxyDecision({ pathname: "/connexion-admin", hasSessionCookie: false })).toEqual(toLogin);
    });
  });

  describe("pages avec cookie de session", () => {
    it.each(["/connexion", "/inscription"])("redirige %s vers /contacts", (pathname) => {
      expect(resolveProxyDecision({ pathname, hasSessionCookie: true })).toEqual(toHome);
    });

    it.each(["/contacts", "/pipeline", "/non-autorise"])("laisse passer %s", (pathname) => {
      expect(resolveProxyDecision({ pathname, hasSessionCookie: true })).toEqual(NEXT);
    });
  });

  describe("appels /api/*", () => {
    it.each(["/api/contacts", "/api/contacts/"])("répond 401 sans cookie pour %s (pas de redirection)", (pathname) => {
      expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual({ type: "unauthorized" });
    });

    it("laisse passer un appel /api/* avec cookie", () => {
      expect(resolveProxyDecision({ pathname: "/api/contacts", hasSessionCookie: true })).toEqual(NEXT);
    });

    it("ne laisse passer aucune route /api/* sans cookie, webhooks compris (exception à ajouter avec la Phase 6)", () => {
      expect(resolveProxyDecision({ pathname: "/api/webhooks/stripe", hasSessionCookie: false })).toEqual({
        type: "unauthorized",
      });
    });

    it("ne confond pas /apiary avec l'API", () => {
      expect(resolveProxyDecision({ pathname: "/apiary", hasSessionCookie: false })).toEqual(toLogin);
    });
  });

  describe("pages et routes publiques des lead magnets (Phase 2)", () => {
    it.each(["/q/talent-impact", "/api/public/q/talent-impact", "/api/public/q/talent-impact/logo"])(
      "laisse passer %s sans cookie",
      (pathname) => {
        expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual(NEXT);
      },
    );

    it("ne redirige pas /q/x avec cookie", () => {
      expect(resolveProxyDecision({ pathname: "/q/x", hasSessionCookie: true })).toEqual(NEXT);
    });

    it.each(["/qx", "/quiz", "/q"])("protège toujours la page %s", (pathname) => {
      expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual(toLogin);
    });

    it.each(["/api/publicx", "/api/public-q", "/api/public", "/api/contacts"])(
      "répond toujours 401 sans cookie pour %s",
      (pathname) => {
        expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual({ type: "unauthorized" });
      },
    );
  });

  describe("envoi d'e-mails (Phase 3, ADR 008) : chemins exacts exemptés", () => {
    const unauthorized = { type: "unauthorized" };

    it.each(["/api/webhooks/resend", "/api/cron/email-dispatch", "/api/public/email/unsubscribe/abc"])(
      "laisse passer %s sans cookie (la route fait son propre contrôle)",
      (pathname) => {
        expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual(NEXT);
      },
    );

    it.each([
      "/api/webhooks/resend/",
      "/api/webhooks/resend/extra",
      "/api/webhooks/resendx",
      "/api/webhooks/stripe",
      "/api/webhooks",
      "/api/cron/autre",
      "/api/cron/email-dispatch/x",
      "/api/cron",
      "/api/cron/email-dispatchx",
    ])("répond toujours 401 sans cookie pour le chemin voisin %s", (pathname) => {
      expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual(unauthorized);
    });

    it("laisse passer la page de désinscription sans cookie, avec ou sans session", () => {
      expect(resolveProxyDecision({ pathname: "/desinscription/v1.abc.def", hasSessionCookie: false })).toEqual(NEXT);
      expect(resolveProxyDecision({ pathname: "/desinscription/v1.abc.def", hasSessionCookie: true })).toEqual(NEXT);
    });

    it.each(["/desinscription", "/desinscriptions/abc", "/desinscription-x/abc", "/parametres/expediteur"])(
      "protège toujours la page voisine %s",
      (pathname) => {
        expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual(toLogin);
      },
    );
  });

  describe("sondes de santé (ADR 010 §6) : chemins exacts exemptés", () => {
    it.each(["/api/health", "/api/ready"])("laisse passer %s sans cookie", (pathname) => {
      expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual(NEXT);
    });

    it.each(["/api/health/", "/api/health/x", "/api/healthz", "/api/ready/x", "/api/readyz"])(
      "répond toujours 401 sans cookie pour le chemin voisin %s",
      (pathname) => {
        expect(resolveProxyDecision({ pathname, hasSessionCookie: false })).toEqual({ type: "unauthorized" });
      },
    );
  });
});
