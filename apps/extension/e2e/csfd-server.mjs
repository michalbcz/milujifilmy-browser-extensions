import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Stands in for www.csfd.cz with a throwaway certificate (needs `openssl`).
 * @param {(url: URL) => string | Promise<string>} respond
 */
export async function startCsfdServer(respond) {
  const dir = mkdtempSync(join(tmpdir(), "mf-csfd-"));
  const [key, cert] = [join(dir, "key.pem"), join(dir, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=www.csfd.cz", "-keyout", key, "-out", cert], { stdio: "ignore" });
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, async (request, response) => {
    const url = new URL(request.url ?? "/", "https://www.csfd.cz");
    if (url.pathname === "/favicon.ico") return response.writeHead(404).end();
    const body = await respond(url);
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
  });
  rmSync(dir, { recursive: true, force: true });
  await new Promise((done) => server.listen(0, "127.0.0.1", () => done(undefined)));
  const address = server.address();
  return { port: typeof address === "object" && address ? address.port : 0, close: () => { server.closeAllConnections(); server.close(); } };
}
