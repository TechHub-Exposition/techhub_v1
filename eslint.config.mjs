import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

/**
 * Modular monolith boundaries (src/modules/<name>):
 *  - app      may import modules (public index only), lib
 *  - module   may import its own files, other modules' public index, lib
 *  - lib      may import lib only (shared kernel: no domain logic, no module imports)
 * Importing anything inside another module except its index.ts is an error.
 */
const boundariesConfig = {
  files: ["src/**/*.{ts,tsx}"],
  // Next.js root-level conventions (middleware, instrumentation) sit outside the elements.
  ignores: ["src/*.ts"],
  plugins: { boundaries },
  settings: {
    "import/resolver": { typescript: { alwaysTryTypes: true } },
    "boundaries/include": ["src/**/*"],
    "boundaries/elements": [
      { type: "app", pattern: "src/app" },
      { type: "module", pattern: "src/modules/*", capture: ["moduleName"] },
      { type: "lib", pattern: "src/lib" },
    ],
  },
  rules: {
    "boundaries/dependencies": [
      2,
      {
        default: "disallow",
        policies: [
          {
            from: { element: { type: "app" } },
            allow: [
              { to: { element: { type: "app" } } },
              { to: { element: { type: "lib" } } },
              { to: { element: { type: "module", fileInternalPath: "index.ts" } } },
            ],
          },
          {
            from: { element: { type: "module" } },
            allow: [
              { to: { element: { type: "lib" } } },
              { to: { element: { type: "module", captured: { moduleName: "{{ from.element.captured.moduleName }}" } } } },
              { to: { element: { type: "module", fileInternalPath: "index.ts" } } },
            ],
          },
          {
            from: { element: { type: "lib" } },
            allow: [{ to: { element: { type: "lib" } } }],
          },
        ],
        message:
          "Module boundary: {{ from.element.type }} may not import this file. Import other modules only through their index.ts; lib may not import modules or app.",
      },
    ],
    "boundaries/no-unknown-files": 2,
  },
};

const securityRules = {
  files: ["src/**/*.{ts,tsx}"],
  rules: {
    // Threat model 2.1 / SEC-8: never render user data as HTML.
    "react/no-danger": "error",
    "no-restricted-syntax": [
      "error",
      {
        selector: "MemberExpression[object.property.name='env'][property.name=/SERVICE_ROLE|SECRET_KEY/]",
        message: "The Supabase service-role/secret key must not be used in request-handling code (SEC-5).",
      },
      {
        selector: "MemberExpression[property.name='getSession']",
        message: "Use supabase.auth.getClaims() (verifies the JWT) instead of getSession() (threat model 2.2).",
      },
    ],
    "no-restricted-imports": [
      "error",
      {
        paths: [{ name: "rehype-raw", message: "rehype-raw renders raw HTML from user markdown (SEC-8)." }],
      },
    ],
  },
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  boundariesConfig,
  securityRules,
  globalIgnores([".next/**", ".open-next/**", ".wrangler/**", "out/**", "build/**", "next-env.d.ts", "cloudflare-env.d.ts"]),
]);
