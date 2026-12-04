import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { verificarRedeBanco } from "../../../scripts/verificar-rede-deploy.mjs";

it("P0-9: o Compose mantém banco e arquivos privados e verifica os serviços", () => {
  const raiz = new URL("../../../", import.meta.url);
  const resultado = execFileSync(
    "docker",
    [
      "compose",
      "--env-file",
      ".env.example",
      "-f",
      "docker-compose.prod.yml",
      "config",
      "--format",
      "json",
    ],
    {
      cwd: fileURLToPath(raiz),
      encoding: "utf8",
      timeout: 15_000,
      env: {
        ...process.env,
        APP_ENV: "homologacao",
        APP_URL: "https://curciol.example.invalid",
        DATABASE_URL: "postgresql://ficticio:valor-ficticio@db/ensaio",
        POSTGRES_DB: "ensaio",
        POSTGRES_USER: "ficticio",
        POSTGRES_PASSWORD: "valor-ficticio",
        APP_ENCRYPTION_KEY: "valor-ficticio",
        SESSION_SECRET: "valor-ficticio",
        DOKPLOY_REDE_PROXY: "proxy-ficticio",
        TRUST_PROXY: "0",
        DESTINOS_TESTE: "",
        PUBLICACOES_API_URL: "",
        PUBLICACOES_API_TOKEN: "",
      },
    },
  );

  const compose = JSON.parse(resultado);
  expect(Object.keys(compose.services).sort()).toEqual(["db", "web", "worker"]);
  expect(verificarRedeBanco(compose)).toEqual([]);
  expect(compose.services.db.volumes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: "volume",
        source: "pgdata",
        target: "/var/lib/postgresql/data",
      }),
    ]),
  );
  expect(compose.services.db.healthcheck.test.join(" ")).toContain(
    "pg_isready",
  );
  for (const nome of ["web", "worker"]) {
    const servico = compose.services[nome];
    expect(servico.ports ?? []).toEqual([]);
    expect(servico.depends_on.db.condition).toBe("service_healthy");
    expect(servico.volumes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "volume",
          source: "files",
          target: servico.environment.FILES_DIR,
        }),
      ]),
    );
    const dockerfile = readFileSync(
      new URL(servico.build.dockerfile, raiz),
      "utf8",
    );
    expect(dockerfile).toMatch(/^HEALTHCHECK\b/m);
  }
}, 20_000);

it("a imagem do worker inclui todos os módulos publicados de integrações", () => {
  const raiz = new URL("../../../", import.meta.url);
  const manifesto = JSON.parse(
    readFileSync(new URL("packages/integrations/package.json", raiz), "utf8"),
  );
  const dockerfile = readFileSync(
    new URL("docker/Dockerfile.worker", raiz),
    "utf8",
  );
  const diretorios = new Set(
    Object.values(manifesto.exports).map((caminho) => caminho.split("/")[1]),
  );
  diretorios.add("http");
  for (const diretorio of diretorios) {
    expect(dockerfile).toContain(
      `COPY --from=build /workspace/packages/integrations/${diretorio} ./packages/integrations/${diretorio}`,
    );
  }
});

it("a imagem web empacota o servidor standalone e os assets sem reinstalação", () => {
  const dockerfile = readFileSync(
    new URL("../../../docker/Dockerfile.web", import.meta.url),
    "utf8",
  );
  expect(dockerfile).toContain("apps/web/.next/standalone/.");
  expect(dockerfile).toContain("apps/web/.next/static");
  expect(dockerfile).toContain("cp -a apps/web/public");
  expect(dockerfile).not.toMatch(/\bpnpm\b[^\n]*\bdeploy\b/);
});
