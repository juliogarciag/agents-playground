/**
 * Simple HTTP server to handle Apple Music authentication
 * Opens a browser for the user to authenticate and returns the token
 */

import { file } from "bun";
import { createDeveloperToken } from "./apple/devtoken";
import * as p from "@clack/prompts";
import { tokenCache } from "./token-cache";

/**
 * Starts an authentication server and opens the browser
 * Returns a promise that resolves when the user authenticates
 */
export async function getAuthToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    const port = 3456;
    let tokenReceived = false;
    let timeoutId: Timer | null = null;

    const server = Bun.serve({
      port,
      async fetch(req) {
        const url = new URL(req.url);

        // Serve the authentication page
        if (url.pathname === "/") {
          const html = await file("./get-user-token-local.html").text();
          return new Response(html, {
            headers: { "Content-Type": "text/html" },
          });
        }

        // Provide developer token endpoint
        if (url.pathname === "/api/dev-token") {
          try {
            const devToken = await createDeveloperToken();
            return new Response(JSON.stringify({ token: devToken }), {
              headers: { "Content-Type": "application/json" },
            });
          } catch (error) {
            return new Response(
              JSON.stringify({
                error: "Failed to generate developer token",
              }),
              {
                status: 500,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
        }

        // Handle token submission
        if (url.pathname === "/token" && req.method === "POST") {
          try {
            const body = (await req.json()) as { token: string };
            const token = body.token;

            if (token) {
              tokenReceived = true;

              // Store token in cache (valid for 1 year)
              tokenCache.set("apple_music_user_token", token, 365);

              // Clear the timeout
              if (timeoutId) {
                clearTimeout(timeoutId);
              }

              // Stop the server and resolve after a short delay to allow the response to be sent
              setTimeout(() => {
                server.stop();
                resolve(token);
              }, 200);

              return new Response(JSON.stringify({ success: true }), {
                headers: { "Content-Type": "application/json" },
              });
            } else {
              return new Response(
                JSON.stringify({ success: false, error: "No token provided" }),
                {
                  status: 400,
                  headers: { "Content-Type": "application/json" },
                },
              );
            }
          } catch (error) {
            return new Response(
              JSON.stringify({ success: false, error: "Invalid request" }),
              {
                status: 400,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
        }

        return new Response("Not Found", { status: 404 });
      },
    });

    p.note(
      `Opening your browser for authentication...\nServer: http://localhost:${port}`,
      "🔐 Apple Music Login",
    );

    // Open browser
    const openCommand =
      process.platform === "darwin"
        ? "open"
        : process.platform === "win32"
          ? "start"
          : "xdg-open";

    Bun.spawn([openCommand, `http://localhost:${port}`], {
      stdout: "ignore",
      stderr: "ignore",
    });

    // Timeout after 5 minutes
    timeoutId = setTimeout(
      () => {
        if (!tokenReceived) {
          server.stop();
          reject(new Error("Authentication timeout. Please try again."));
        }
      },
      5 * 60 * 1000,
    );
  });
}

/**
 * Gets the user token from cache or authentication server
 */
export async function getUserToken(): Promise<string> {
  try {
    // Check cache first
    const cachedToken = tokenCache.get("apple_music_user_token");
    if (cachedToken) {
      return cachedToken;
    }

    // If not cached, authenticate
    const token = await getAuthToken();
    return token;
  } catch (error) {
    throw new Error(
      `Failed to get user token: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * Clear cached token (useful for re-authentication)
 */
export function clearUserToken(): void {
  tokenCache.delete("apple_music_user_token");
}
