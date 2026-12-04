import { expect, it } from "vitest";
import { verificarRedeBanco } from "../../../scripts/verificar-rede-deploy.mjs";

const redePrivada = {
  services: { db: { networks: { privada: null } } },
  networks: { privada: { internal: true } },
};

it("P0-9: exige banco na rede interna do Docker e sem portas publicadas", () => {
  expect(verificarRedeBanco(redePrivada)).toEqual([]);
  expect(verificarRedeBanco({})).toContain("O serviço db precisa existir.");
  for (const config of [
    {
      ...redePrivada,
      services: {
        db: { ...redePrivada.services.db, ports: [{ published: "5432" }] },
      },
    },
    {
      ...redePrivada,
      services: { db: { ...redePrivada.services.db, network_mode: "host" } },
    },
    { ...redePrivada, networks: { privada: { internal: false } } },
  ])
    expect(verificarRedeBanco(config)).not.toEqual([]);
});
