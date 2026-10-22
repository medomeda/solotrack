import { describe, expect, it } from "vitest";

import { resolveAuthRedirect } from "@/lib/auth-redirect";

describe("resolveAuthRedirect", () => {
  describe("sans cookie de session", () => {
    it.each(["/connexion", "/inscription", "/non-autorise"])("laisse passer la route publique %s", (pathname) => {
      expect(resolveAuthRedirect({ pathname, hasSessionCookie: false })).toBeNull();
    });

    it.each(["/", "/contacts", "/contacts/abc", "/pipeline", "/parametres"])(
      "redirige %s vers /connexion",
      (pathname) => {
        expect(resolveAuthRedirect({ pathname, hasSessionCookie: false })).toBe("/connexion");
      },
    );

    it("n'est pas dupé par un préfixe ou un slash final", () => {
      expect(resolveAuthRedirect({ pathname: "/connexion/", hasSessionCookie: false })).toBeNull();
      expect(resolveAuthRedirect({ pathname: "/connexion-admin", hasSessionCookie: false })).toBe("/connexion");
    });
  });

  describe("avec cookie de session", () => {
    it.each(["/connexion", "/inscription"])("redirige %s vers /contacts", (pathname) => {
      expect(resolveAuthRedirect({ pathname, hasSessionCookie: true })).toBe("/contacts");
    });

    it.each(["/contacts", "/pipeline", "/non-autorise"])("laisse passer %s", (pathname) => {
      expect(resolveAuthRedirect({ pathname, hasSessionCookie: true })).toBeNull();
    });
  });
});
