/**
 * Placeholder OpenAPI schema types until FastAPI is running.
 * Regenerate from the live backend schema via: `pnpm gen:api`
 */
export interface paths {
  "/health": {
    get: {
      responses: {
        200: {
          content: {
            "application/json": Record<string, unknown>;
          };
        };
      };
    };
  };
}
