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
});
